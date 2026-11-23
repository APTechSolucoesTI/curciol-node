import { adicionarMeses, formatarBR } from "@curciol/shared/datas";
import { ErroNegocio } from "@curciol/shared/erros";
import { Money, normalizarMoedaTexto } from "@curciol/shared/money";
import type { lancamento } from "@curciol/db/schema";

export type Parcela = typeof lancamento.$inferSelect;
export type ParcelaEditavel = {
  id?: bigint;
  valor: string;
  vencimento: string;
  tipoPagamentoId: bigint;
};
export type PlanoParcelas =
  | (Omit<ParcelaEditavel, "id"> & {
      forma: "simples";
      repetirAteFimDoAno?: boolean;
    })
  | {
      forma: "parcelada";
      total: string;
      quantidade: number;
      vencimento?: string;
      tipoPagamentoId?: bigint;
    }
  | (Omit<ParcelaEditavel, "id"> & { forma: "recorrente"; quantidade: number });

export type ProfissionalConta = {
  pessoaId: bigint;
  percentual: string;
  valor: string;
};

const limiteMoeda = "999999999999.99";
export const zero = Money.of("0");

export function invalido(mensagem: string): never {
  throw new ErroNegocio("dados_financeiros_invalidos", mensagem, 422);
}

export function conflito(mensagem: string): never {
  throw new ErroNegocio("conflito_financeiro", mensagem, 409);
}

export function exigirContaContratoEditavel(contratoId: bigint | null, parcelas: Pick<Parcela, "contratoParcelaId">[]) {
  if (contratoId !== null && parcelas.some(({ contratoParcelaId }) => contratoParcelaId !== null))
    conflito("Use Desfazer financeiro na aba Pagamentos do contrato para alterar esta conta.");
}

export function moedaFinanceira(entrada: string): Money {
  const valor = normalizarMoedaTexto(entrada);
  return valor === null
    ? invalido("Informe um valor monetário válido.")
    : Money.of(valor);
}

export function valorMonetario(valor: Money): string {
  if (valor.compare(limiteMoeda) > 0 || valor.compare("-" + limiteMoeda) < 0) {
    invalido("O valor excede o limite monetário.");
  }
  return valor.toString();
}

function valorPositivo(valor: string): Money {
  if (!valor?.trim()) invalido("Valor não foi preenchido");
  const dinheiro = moedaFinanceira(valor);
  if (dinheiro.compare(zero) <= 0) invalido("Informe um valor maior que zero.");
  valorMonetario(dinheiro);
  return dinheiro;
}

export function normalizarVencimento(entrada: string): string {
  const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(entrada);
  const iso = br ? [br[3], br[2], br[1]].join("-") : entrada;
  if (!/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(iso)) {
    invalido("Informe uma data de vencimento válida.");
  }
  try {
    return adicionarMeses(iso, 0);
  } catch (erro) {
    if (!(erro instanceof RangeError)) throw erro;
    return invalido("Informe uma data de vencimento válida.");
  }
}

export function hojeFinanceiro(agora: Date): string {
  return normalizarVencimento(formatarBR(agora));
}

export function parcelaAberta(parcela: Parcela) {
  return parcela.dtPagamento === null && parcela.canceladoEm === null;
}

export function comPagamentoParcial(parcela: Parcela) {
  return (
    parcelaAberta(parcela) &&
    parcela.saldo !== null &&
    Money.of(parcela.saldo).compare(parcela.valor) < 0
  );
}

export function somarValores(valores: string[]): Money {
  return valores.reduce((total, valor) => total.plus(valor), zero);
}

export function validarLinha(linha: ParcelaEditavel): ParcelaEditavel {
  if (!linha.valor?.trim()) invalido("Informe o valor da parcela.");
  if (!linha.vencimento?.trim())
    invalido("Informe a data de vencimento da parcela.");
  if (!linha.tipoPagamentoId)
    invalido("Informe o tipo de pagamento da parcela.");
  return {
    id: linha.id,
    valor: valorMonetario(valorPositivo(linha.valor)),
    vencimento: normalizarVencimento(linha.vencimento),
    tipoPagamentoId: linha.tipoPagamentoId,
  };
}

export function gerarParcelas(
  plano: PlanoParcelas,
  preservadas: Parcela[],
  padrao: { hoje: string; boletoId?: bigint },
): ParcelaEditavel[] {
  if (plano.forma === "simples") {
    if (preservadas.some(comPagamentoParcial)) {
      conflito(
        "Desquite o pagamento parcial antes de alterar a conta para Simples.",
      );
    }
    if (preservadas.length > 0)
      conflito("Não é possível alterar parcelas quitadas.");
    if (!plano.valor || !plano.vencimento || !plano.tipoPagamentoId) {
      invalido(
        "Valor, data de vencimento e tipo de pagamento são obrigatórios",
      );
    }
    return [validarLinha(plano)];
  }
  const quantidade = plano.quantidade;
  if (
    !Number.isSafeInteger(quantidade) ||
    quantidade < 1 ||
    quantidade > 1200
  ) {
    invalido(
      plano.forma === "recorrente"
        ? "Informe um total de 1 a 1200 repetições."
        : "Informe um total de 1 a 1200 parcelas.",
    );
  }
  const abertas = quantidade - preservadas.length;
  if (abertas <= 0)
    conflito(
      "Não é possível alterar parcelas quitadas. Aumente o número de parcelas.",
    );
  const tipoPagamentoId = plano.tipoPagamentoId ?? padrao.boletoId;
  const vencimentoBase = plano.vencimento || padrao.hoje;
  if (
    plano.forma === "recorrente" &&
    (!plano.valor || !plano.vencimento || !plano.tipoPagamentoId)
  ) {
    invalido(
      "Valor, data de vencimento e tipo de pagamento são obrigatórios para gerar recorrências.",
    );
  }
  if (!tipoPagamentoId) invalido("Informe o tipo de pagamento da parcela.");
  const base = normalizarVencimento(vencimentoBase);
  let valores: Money[];
  if (plano.forma === "parcelada") {
    const totalAberto = valorPositivo(plano.total).minus(
      somarValores(preservadas.map((p) => p.valorTotal)),
    );
    if (totalAberto.compare(zero) < 0)
      conflito(
        "O total informado é menor que o valor das parcelas já quitadas.",
      );
    valores = totalAberto.dividirEmParcelas(abertas, "ultima");
  } else {
    const valor = valorPositivo(plano.valor);
    valores = Array.from({ length: abertas }, () => valor);
  }
  return valores.map((valor, i) => {
    const meses = plano.forma === "recorrente" ? preservadas.length + i : i;
    return {
      valor: valorMonetario(valor),
      vencimento: normalizarVencimento(adicionarMeses(base, meses)),
      tipoPagamentoId,
    };
  });
}

export function desdobrarAteFimDoAno(parcela: ParcelaEditavel) {
  const mes = Number(parcela.vencimento.slice(5, 7));
  return Array.from({ length: 13 - mes }, (_, i) => ({
    ...parcela,
    vencimento: adicionarMeses(parcela.vencimento, i),
  }));
}

export function validarDivisao(
  profissionais: ProfissionalConta[],
  total: Money,
  permitirZero = false,
) {
  if (profissionais.length === 0)
    invalido("Informe pelo menos um profissional.");
  if (
    new Set(profissionais.map((p) => p.pessoaId)).size !== profissionais.length
  ) {
    invalido("O mesmo profissional foi informado mais de uma vez.");
  }
  const divisoes = profissionais.map(({ pessoaId, percentual, valor }) => {
    const texto = percentual.trim().replace(",", ".");
    if (!/^\d{1,3}(?:\.\d{1,8})?$/.test(texto))
      invalido("Informe um percentual válido.");
    const proporcao = Money.of(texto);
    if (!permitirZero && proporcao.compare(zero) <= 0)
      invalido("Informe o percentual do profissional.");
    if (proporcao.compare("100") > 0)
      invalido("O percentual de um profissional não pode passar de 100%.");
    if (!valor?.trim()) invalido("Informe o valor do profissional.");
    const montante = permitirZero ? moedaFinanceira(valor) : valorPositivo(valor);
    if (montante.compare(zero) < 0) invalido("O valor do profissional não pode ser negativo.");
    return {
      pessoaId,
      percentual: texto,
      valor: valorMonetario(montante),
    };
  });
  const somaPct = somarValores(divisoes.map((p) => p.percentual));
  if (somaPct.compare("99.99") < 0 || somaPct.compare("100.01") > 0) {
    invalido(
      "A soma dos percentuais dos profissionais deve ser exatamente 100%.",
    );
  }
  const somaMontante = somarValores(divisoes.map((p) => p.valor));
  if (
    somaMontante.compare(total.minus("0.01")) < 0 ||
    somaMontante.compare(total.plus("0.01")) > 0
  ) {
    invalido(
      "A soma dos valores dos profissionais deve ser exatamente igual ao total da conta.",
    );
  }
  return divisoes;
}

export function ratearParcela(
  valorTotal: string,
  percentuais: string[],
): Money[] {
  const total = Money.of(valorTotal);
  const anteriores = percentuais
    .slice(0, -1)
    .map((pct) => total.times(pct).div("100").round());
  const final = anteriores.reduce((resto, valor) => resto.minus(valor), total);
  if (final.compare(zero) < 0) return total.ratear(percentuais, "ultima");
  return [...anteriores, final];
}

export function distribuirProfissionaisIgualmente(
  valor: string,
  pessoas: bigint[],
): ProfissionalConta[] {
  if (pessoas.length === 0) return [];
  const pesos = pessoas.map(() => "1");
  const montantes = valorPositivo(valor).ratear(pesos, "ultima");
  const percentuais = Money.of("100").ratear(pesos, "ultima");
  return pessoas.map((pessoaId, i) => ({
    pessoaId,
    valor: montantes[i].toString(),
    percentual: percentuais[i].toString(),
  }));
}
