import { dataISOEmSP } from "@curciol/shared/datas";
import { ErroNegocio } from "@curciol/shared/erros";
import { Money } from "@curciol/shared/money";

export type ParticipanteDoLevantamento = {
  pessoaId: bigint;
  fracao: string;
  recebeResiduo: boolean;
};

export type EntradaCalculoLevantamento = {
  regra: string;
  brutoDepositado: string;
  valorMle: string;
  valorLevantado: string;
  dataDeposito?: string | null;
  dataLevantamento?: string | null;
  hoje: string;
  pctHonorarios?: string | null;
  pctNf?: string | null;
  participantes: readonly ParticipanteDoLevantamento[];
};

function invalido(mensagem: string): never {
  throw new ErroNegocio("levantamento_invalido", mensagem, 422);
}

export function dataCivilLevantamento(valor?: string | null) {
  const texto = valor?.trim().match(/^\d{4}-\d{2}-\d{2}(?=$|[ T])/u)?.[0];
  if (!texto) return null;
  try {
    return dataISOEmSP(texto) === texto ? texto : null;
  } catch (erro) {
    if (!(erro instanceof RangeError)) throw erro;
    return null;
  }
}

function conferirPercentual(valor: string, mensagem: string) {
  if (!/^[+-]?\d+(?:\.\d+)?$/u.test(valor)) invalido(mensagem);
  const percentual = Money.of(valor);
  if (percentual.compare("0") < 0 || percentual.compare("100") > 0)
    invalido(mensagem);
  return percentual;
}

const erroCentavos = "Não foi possível distribuir os centavos do repasse.";

export function dividirHonorariosLevantamento(
  liquido: Money,
  participantes: readonly ParticipanteDoLevantamento[],
) {
  const total = liquido.round();
  if (total.isZero()) return [];
  if (total.compare("0") < 0) invalido(erroCentavos);
  if (!participantes.length)
    invalido("Escolha a parceria para dividir os honorários.");

  const cotas = participantes.map(({ pessoaId, fracao, recebeResiduo }) => ({
    pessoaId,
    recebeResiduo,
    percentual: Money.of(fracao).times("100").toString(8),
    valor: total.times(fracao).round(),
    ajusteCentavos: Money.of("0"),
  }));
  const soma = cotas.reduce(
    (acumulado, cota) => acumulado.plus(cota.valor),
    Money.of("0"),
  );
  const diferenca = total.minus(soma);
  if (!diferenca.isZero()) {
    const marcados = cotas.filter(({ recebeResiduo }) => recebeResiduo);
    if (marcados.length !== 1)
      invalido(
        "A parceria deve ter um participante marcado para receber a diferença de centavos.",
      );
    const [marcado] = marcados;
    marcado.valor = marcado.valor.plus(diferenca);
    marcado.ajusteCentavos = diferenca;
  }
  if (cotas.some(({ valor }) => valor.compare("0") < 0)) invalido(erroCentavos);
  return cotas
    .filter(({ valor }) => !valor.isZero())
    .map(({ pessoaId, percentual, valor, ajusteCentavos }) => ({
      pessoaId,
      percentual,
      valor: valor.toString(),
      ajusteCentavos: ajusteCentavos.toString(),
    }));
}

export function calcularLevantamento(entrada: EntradaCalculoLevantamento) {
  const brutoDepositado = Money.of(entrada.brutoDepositado).round();
  const valorMle = Money.of(entrada.valorMle).round();
  const valorLevantado = Money.of(entrada.valorLevantado).round();

  const deposito = dataCivilLevantamento(entrada.dataDeposito);
  if (!deposito) invalido("Informe a data do depósito.");
  const custoNf = entrada.pctNf?.trim();
  if (!custoNf) invalido("Informe o % de custo de NF (entre 0 e 100).");
  if (valorMle.compare(brutoDepositado) > 0)
    invalido("O valor do MLE não pode ser maior que o bruto depositado.");
  if (valorMle.compare("0") <= 0) invalido("O pagamento não tem valor do MLE.");
  if (valorLevantado.compare("0") <= 0) invalido("Informe o valor levantado.");
  const dataLevantamento = dataCivilLevantamento(entrada.dataLevantamento);
  if (!dataLevantamento || dataLevantamento < deposito)
    invalido(
      "A data do levantamento não pode ser anterior à data do depósito.",
    );
  const hoje = dataCivilLevantamento(entrada.hoje);
  if (!hoje) invalido("Informe a data de referência do cálculo.");
  if (dataLevantamento > hoje)
    invalido("A data do levantamento não pode ser futura.");
  const pctNf = conferirPercentual(
    custoNf,
    "O % de custo de NF deve estar entre 0 e 100.",
  );

  const descontos = brutoDepositado.minus(valorMle);
  const regra = entrada.regra;
  let u: Money;
  let pctHonorarios: Money | null = null;
  switch (regra) {
    case "CLIENTE_E_HONORARIOS":
      pctHonorarios = conferirPercentual(
        entrada.pctHonorarios?.trim() ?? "",
        "Informe o % de honorários (entre 0 e 100).",
      );
      u = brutoDepositado.times(pctHonorarios).div("100");
      break;
    case "SOMENTE_HONORARIOS":
      u = valorMle;
      break;
    case "SOMENTE_CLIENTE":
      u = Money.of("0");
      break;
    default:
      invalido("Beneficiário do crédito sem regra de cálculo válida.");
  }

  const v = brutoDepositado.minus(descontos).minus(u);
  if (v.compare("-0.000001") < 0)
    invalido(
      "Os honorários ultrapassam o valor do cliente (verifique o % de honorários e os descontos).",
    );
  const w = u.plus(v);
  const aa = valorLevantado.times(u).div(w).round();
  const z = valorLevantado.minus(aa).round();
  const ac = aa.times(pctNf).div("100").round();
  const ad = aa.minus(ac).round();

  return {
    regra,
    dataDeposito: deposito,
    dataLevantamento,
    brutoDepositado: brutoDepositado.toString(),
    valorMle: valorMle.toString(),
    valorLevantado: valorLevantado.toString(),
    descontos: descontos.toString(),
    pctHonorarios: pctHonorarios?.toString(8) ?? null,
    pctNf: pctNf.toString(8),
    u: u.toString(4),
    v: v.toString(4),
    w: w.toString(4),
    z: z.toString(),
    aa: aa.toString(),
    ac: ac.toString(),
    ad: ad.toString(),
    repasses: dividirHonorariosLevantamento(ad, entrada.participantes),
  };
}
