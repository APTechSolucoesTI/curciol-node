import {
  requisicaoPagamentoEtapa2,
  requisicaoPagamentoEtapa3,
} from "@curciol/db/schema";
import { dataISOEmSP } from "@curciol/shared/datas";
import { Money } from "@curciol/shared/money";
import { and, asc, eq } from "drizzle-orm";
import type { Contexto } from "../contexto.ts";
import { dataCivilLevantamento } from "../levantamentos/calculo.ts";
import {
  autorProcessual,
  lerProcesso,
  type TxProcessual,
} from "./dados-processo.ts";
import {
  conflito,
  dataCivil,
  invalida,
  moeda,
  naoEncontrado,
  type Credor,
  type DependenciasRequisicao,
  type Pagamento,
  type Requisicao,
} from "./requisicao-dados.ts";

const descontos = [
  "descontoPrevidenciario",
  "descontoAssistencial",
  "descontoIrrf",
] as const;
const nomesDescontos = {
  descontoPrevidenciario: "desconto previdenciário",
  descontoAssistencial: "desconto assistencial",
  descontoIrrf: "desconto de IRRF",
};
type CamposMle = Pick<
  Pagamento,
  "valorBrutoDepositado" | "valorMle" | (typeof descontos)[number]
>;

export function calcularMle(
  entrada: Partial<CamposMle>,
  anterior?: Partial<CamposMle>,
) {
  const bruto = moeda(
    entrada.valorBrutoDepositado === undefined
      ? anterior?.valorBrutoDepositado
      : entrada.valorBrutoDepositado,
    "valor bruto depositado",
  );
  const liquido = moeda(
    entrada.valorMle === undefined ? anterior?.valorMle : entrada.valorMle,
    "valor do MLE",
  );
  const valores = {
    descontoPrevidenciario: null as string | null,
    descontoAssistencial: null as string | null,
    descontoIrrf: null as string | null,
  };
  for (const campo of descontos)
    valores[campo] = moeda(
      entrada[campo] === undefined ? anterior?.[campo] : entrada[campo],
      nomesDescontos[campo],
    );
  const informados = Object.values(valores).filter(
    (valor): valor is string => valor !== null,
  );
  if (bruto === null || Money.of(bruto).isZero()) {
    if (informados.length)
      throw invalida(
        "Informe o valor bruto depositado para lançar os descontos.",
      );
    return { ...valores, valorBrutoDepositado: bruto, valorMle: liquido };
  }
  if (
    !informados.length &&
    descontos.every((campo) => entrada[campo] === undefined) &&
    anterior?.valorMle &&
    anterior?.valorBrutoDepositado &&
    Money.of(bruto).equals(anterior.valorBrutoDepositado)
  ) {
    return {
      ...valores,
      valorBrutoDepositado: bruto,
      valorMle: Money.of(anterior.valorMle).toString(),
    };
  }
  const soma = informados.reduce(
    (total, valor) => total.plus(valor),
    Money.of("0"),
  );
  if (soma.compare(bruto) > 0)
    throw invalida(
      `Os descontos (${soma.toFormatoBR()}) não podem passar do valor bruto depositado (${Money.of(bruto).toFormatoBR()}).`,
    );
  return {
    ...valores,
    valorBrutoDepositado: bruto,
    valorMle: Money.of(bruto).minus(soma).toString(),
  };
}

type Expedicao = typeof requisicaoPagamentoEtapa2.$inferSelect;
export type EntradaExpedicao = Partial<
  Pick<
    Expedicao,
    | "processoFilhoId"
    | "protocoloDepreNumero"
    | "protocoloDepreData"
    | "numeroOrdem"
    | "dataDeferimentoExpedicaoRequisitorio"
  >
>;
export type EntradaPagamento = Partial<
  Pick<
    Pagamento,
    | "processoFilhoId"
    | "contaIndicadaMle"
    | "dataDeposito"
    | "dataPedidoMle"
    | "dataDeferimentoMle"
    | "possuiSaldo"
    | "saldoBruto"
    | "dataBaseSaldo"
  > &
    CamposMle
> & { id?: bigint; novo?: boolean };

export function filtroPagamentos(credor: Credor) {
  return and(
    eq(requisicaoPagamentoEtapa3.escritorioId, credor.escritorioId),
    eq(requisicaoPagamentoEtapa3.requisicaoPagamentoClienteId, credor.id),
  );
}

export function listarPagamentos(tx: TxProcessual, credor: Credor) {
  return tx
    .select()
    .from(requisicaoPagamentoEtapa3)
    .where(filtroPagamentos(credor))
    .orderBy(
      asc(requisicaoPagamentoEtapa3.numeroCiclo),
      asc(requisicaoPagamentoEtapa3.id),
    );
}

function filtroExpedicao(credor: Credor) {
  return and(
    eq(requisicaoPagamentoEtapa2.escritorioId, credor.escritorioId),
    eq(requisicaoPagamentoEtapa2.requisicaoPagamentoClienteId, credor.id),
  );
}

export async function gravarExpedicao(
  tx: TxProcessual,
  ctx: Contexto,
  credor: Credor,
  entrada?: EntradaExpedicao,
) {
  const [antes] = await tx
    .select()
    .from(requisicaoPagamentoEtapa2)
    .where(filtroExpedicao(credor));
  if (
    !entrada ||
    !Object.values(entrada).some(
      (valor) => valor !== undefined && (antes || valor),
    )
  )
    return antes ?? null;
  const base = { ...antes, ...entrada };
  if (base.processoFilhoId === undefined)
    throw invalida(
      "Informe o processo vinculado dos dados de expedição do requisitório.",
    );
  await lerProcesso(tx, credor.escritorioId, base.processoFilhoId);
  const dados = {
    processoFilhoId: base.processoFilhoId,
    protocoloDepreNumero: base.protocoloDepreNumero?.trim() || null,
    protocoloDepreData: dataCivil(
      base.protocoloDepreData ?? null,
      "a data do protocolo DEPRE",
    ),
    numeroOrdem: base.numeroOrdem?.trim() || null,
    dataDeferimentoExpedicaoRequisitorio: dataCivil(
      base.dataDeferimentoExpedicaoRequisitorio ?? null,
      "o deferimento da expedição",
    ),
  };
  if (dados.numeroOrdem && dados.numeroOrdem.length > 100)
    throw invalida("Informe um número de ordem com até 100 caracteres.");
  const [registro] = antes
    ? await tx
        .update(requisicaoPagamentoEtapa2)
        .set({
          ...dados,
          atualizadoEm: ctx.agora,
          atualizadoPor: autorProcessual(ctx),
        })
        .where(filtroExpedicao(credor))
        .returning()
    : await tx
        .insert(requisicaoPagamentoEtapa2)
        .values({
          ...dados,
          escritorioId: credor.escritorioId,
          requisicaoPagamentoClienteId: credor.id,
          criadoEm: ctx.agora,
          criadoPor: autorProcessual(ctx),
        })
        .returning();
  return registro;
}

export async function exigirPagamentoSemFinanceiro(
  tx: TxProcessual,
  credor: Credor,
  ids: bigint[],
  deps: Pick<DependenciasRequisicao, "conferirFinanceiro">,
) {
  if (
    ids.length &&
    (await deps.conferirFinanceiro(tx, credor.escritorioId, ids)).length
  )
    throw conflito(
      "Este pagamento tem financeiro gerado. Desfaça o financeiro antes de alterar ou excluir o pagamento.",
    );
}

const valoresConciliados = ["valorBrutoDepositado", "valorMle", ...descontos] as const;

function conflitoDadosConciliados(): never {
  throw conflito(
    "Este pagamento já tem o financeiro gerado: data do depósito, valor bruto, descontos, valor do MLE e processo não podem ser alterados. Desfaça o financeiro antes de alterar.",
  );
}

function mesmoValorConciliado(atual: string | null, proposto: string | null) {
  if (atual === null || proposto === null) return atual === proposto;
  const texto = proposto.trim();
  const normalizado = texto.includes(",") && /^\d{1,3}(?:\.\d{3})+,\d+$/u.test(texto)
    ? texto.replaceAll(".", "").replace(",", ".")
    : texto.replace(",", ".");
  return /^\d+(?:\.\d+)?$/u.test(normalizado) &&
    Money.of(normalizado).round().equals(atual);
}

function preservarDadosConciliados(atual: Pagamento, entrada?: EntradaPagamento) {
  const enviados = { ...entrada };
  if (enviados.processoFilhoId !== undefined && enviados.processoFilhoId !== atual.processoFilhoId)
    conflitoDadosConciliados();
  if (enviados.dataDeposito !== undefined) {
    if (enviados.dataDeposito !== null &&
      dataCivilLevantamento(enviados.dataDeposito) !== atual.dataDeposito)
      conflitoDadosConciliados();
    if (enviados.dataDeposito === null && atual.dataDeposito !== null)
      conflitoDadosConciliados();
    enviados.dataDeposito = atual.dataDeposito;
  }
  for (const campo of valoresConciliados) {
    const enviado = enviados[campo];
    if (enviado === undefined) continue;
    if (!mesmoValorConciliado(atual[campo], enviado)) conflitoDadosConciliados();
    delete enviados[campo];
  }
  return enviados;
}

export async function gravarPagamento(
  tx: TxProcessual,
  ctx: Contexto,
  requisicao: Requisicao,
  credor: Credor,
  mle: boolean,
  entrada: EntradaPagamento | undefined,
  deps: Pick<DependenciasRequisicao, "conferirFinanceiro">,
) {
  const pagamentos = await listarPagamentos(tx, credor);
  const ultimo = pagamentos.at(-1);
  if (!entrada && (!mle || ultimo)) return null;
  const entradaId = entrada?.id;
  const atual =
    entradaId !== undefined
      ? pagamentos.find((p) => p.id === entradaId)
      : mle || (!entrada?.novo && !ultimo?.dataDeposito)
        ? ultimo
        : undefined;
  if (entradaId !== undefined && !atual)
    throw naoEncontrado("Pagamento da requisição não encontrado.");
  if (!mle && !atual && ultimo?.dataDeposito && !entrada?.novo) return null;
  if (mle && entrada?.novo)
    throw invalida("O pagamento de MLE usa o primeiro ciclo.");
  const conciliado = atual &&
    (await deps.conferirFinanceiro(tx, credor.escritorioId, [atual.id])).length > 0
      ? atual
      : null;
  if (conciliado) entrada = preservarDadosConciliados(conciliado, entrada);
  const base = { ...atual, ...entrada };
  const processoFilhoId = mle ? requisicao.processoId : base.processoFilhoId;
  if (!processoFilhoId)
    throw invalida("Informe o processo vinculado do pagamento/MLE.");
  await lerProcesso(tx, credor.escritorioId, processoFilhoId);
  const dataDeposito = dataCivil(
    mle ? credor.dataBase : (base.dataDeposito ?? null),
    "a data do depósito",
  );
  const possuiSaldo = !mle && Boolean(dataDeposito && base.possuiSaldo);
  const saldoBruto = possuiSaldo
    ? moeda(base.saldoBruto, "saldo bruto remanescente")
    : null;
  if (possuiSaldo && (saldoBruto === null || Money.of(saldoBruto).isZero()))
    throw invalida("Quando sobrar saldo, informe o Saldo bruto remanescente.");
  const calculo = calcularMle(
    mle ? { ...entrada, valorMle: credor.valor } : (entrada ?? {}),
    atual,
  );
  const campos = {
    ...calculo,
    processoFilhoId,
    dataDeposito,
    possuiSaldo,
    saldoBruto,
    dataPedidoMle: dataCivil(
      mle && credor.dataRequerimento
        ? dataISOEmSP(credor.dataRequerimento)
        : (base.dataPedidoMle ?? null),
      "o pedido de MLE",
    ),
    dataDeferimentoMle: dataCivil(
      base.dataDeferimentoMle ?? null,
      "o deferimento de MLE",
    ),
    dataBaseSaldo: possuiSaldo
      ? dataCivil(base.dataBaseSaldo ?? null, "a data base do saldo")
      : null,
    contaIndicadaMle:
      (mle ? credor.contaIndicadaMle : base.contaIndicadaMle)?.trim() || null,
  };
  if (conciliado && (
    campos.processoFilhoId !== conciliado.processoFilhoId ||
    campos.dataDeposito !== conciliado.dataDeposito ||
    valoresConciliados.some((campo) => campos[campo] !== conciliado[campo])
  )) conflitoDadosConciliados();
  if (campos.contaIndicadaMle && campos.contaIndicadaMle.length > 255)
    throw invalida("A conta indicada deve ter até 255 caracteres.");
  const [registro] = atual
    ? await tx
        .update(requisicaoPagamentoEtapa3)
        .set({
          ...campos,
          atualizadoEm: ctx.agora,
          atualizadoPor: autorProcessual(ctx),
        })
        .where(
          and(
            filtroPagamentos(credor),
            eq(requisicaoPagamentoEtapa3.id, atual.id),
          ),
        )
        .returning()
    : await tx
        .insert(requisicaoPagamentoEtapa3)
        .values({
          ...campos,
          escritorioId: credor.escritorioId,
          requisicaoPagamentoClienteId: credor.id,
          numeroCiclo:
            Math.max(0, ...pagamentos.map((p) => p.numeroCiclo ?? 0)) + 1,
          criadoEm: ctx.agora,
          criadoPor: autorProcessual(ctx),
        })
        .returning();
  return registro;
}
