import {
  conta,
  contrato,
  contratoConfig,
  contratoPessoa,
  extrato,
  financeiroConfiguracao,
  lancamento,
  lancamentoProfissional,
  lancamentoProfissionalAjuste,
  levantamentoFinanceiro,
  processo,
  processoVinculo,
  requisicaoPagamento,
  requisicaoPagamentoCliente,
  requisicaoPagamentoEtapa3,
  repasseColaborador as repasse,
  pessoa,
  usuario,
  tipoPagamento,
  tiposRequisicaoPagamento,
} from "@curciol/db/schema";
import { relatorioTabela } from "@curciol/documents/tabela";
import {
  dataISOEmSP,
  formatarBR,
  horaEmSP,
  somarDiasEmSP,
} from "@curciol/shared/datas";
import { ErroNegocio } from "@curciol/shared/erros";
import { Money } from "@curciol/shared/money";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  isNotNull,
  isNull,
  lte,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { exigir, temPermissao } from "../autorizacao.ts";
import type { Contexto } from "../contexto.ts";
import {
  obterDocumento,
  numerarDocumentos,
  obterParcelas,
  obterTipoConta,
  travarConta,
  validarCategoria,
  type Conta,
  type TransacaoFinanceira,
} from "../financeiro/conta.persistencia.ts";
import type { Parcela } from "../financeiro/conta.regras.ts";
import {
  carimbo,
  contaTemPagamento,
  criarContaComParcela,
  excluirContaGerada,
} from "./levantamento-contas.ts";
import {
  conflitoLevantamento,
  invalidoLevantamento,
} from "./levantamento-contexto.ts";

const zero = Money.of("0");

export function calcularValorRepasse(entrada: {
  valorProfissional: string;
  valorParcela: string;
  valorRecebido: string;
  recebidoSemRepasse: string | null;
  totalAjustes: string;
  totalRepassado: string;
  quitacao: boolean;
}) {
  const valor = Money.of(entrada.valorProfissional);
  const parcela = Money.of(entrada.valorParcela);
  const semRepasse = Money.of(entrada.recebidoSemRepasse ?? "0");
  if (!entrada.quitacao) {
    if (parcela.compare(zero) <= 0) return zero.toString();
    const parcial = valor.times(entrada.valorRecebido).div(parcela).round();
    return parcial.compare(zero) > 0 ? parcial.toString() : zero.toString();
  }
  const proporcao =
    parcela.compare(zero) > 0 && semRepasse.compare(zero) > 0
      ? parcela.minus(semRepasse).div(parcela)
      : Money.of("1");
  if (proporcao.compare(zero) <= 0) return zero.toString();
  const restante = valor
    .plus(entrada.totalAjustes)
    .times(proporcao)
    .round()
    .minus(entrada.totalRepassado);
  return restante.compare(zero) > 0 ? restante.toString() : zero.toString();
}

export function vencimentoRepasse(
  data: string,
  tipo: "DIAS" | "ULTIMO_DIA_MES",
  dias: number,
) {
  if (tipo === "DIAS")
    return dataISOEmSP(somarDiasEmSP(data, Math.max(0, dias)));
  const [ano, mes] = dataISOEmSP(data).split("-").map(Number);
  const fim = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return data.slice(0, 8) + String(fim).padStart(2, "0");
}

export function dividirParcelaParaRepasse(
  valor: string,
  profissionais: readonly { pessoaId: bigint; percentual: string }[],
  pessoaResiduo?: bigint | null,
) {
  const total = Money.of(valor).round();
  const ativos = profissionais.filter(
    ({ pessoaId, percentual }) =>
      pessoaId > 0n && Money.of(percentual).compare(zero) > 0,
  );
  if (!ativos.length) return [];
  const soma = ativos.reduce(
    (montante, { percentual }) => montante.plus(percentual),
    zero,
  );
  const valores = ativos.map(({ percentual }) =>
    total.times(percentual).div("100").round(),
  );
  if (soma.compare("99.99") >= 0 && soma.compare("100.01") <= 0) {
    const marcado = ativos.findIndex(
      ({ pessoaId }) => pessoaId === pessoaResiduo,
    );
    const indice = marcado >= 0 ? marcado : ativos.length - 1;
    valores[indice] = valores[indice].plus(
      total.minus(
        valores.reduce((montante, cota) => montante.plus(cota), zero),
      ),
    );
  }
  if (valores.some((valor) => valor.compare(zero) < 0))
    conflitoLevantamento("Não foi possível distribuir os centavos do repasse.");
  return ativos.map(({ pessoaId, percentual }, i) => ({
    pessoaId,
    percentual,
    valor: valores[i].toString(),
  }));
}

type Recebimento = typeof extrato.$inferSelect;

export async function gerarRepassesPorRecebimento(
  tx: TransacaoFinanceira,
  ctx: Contexto,
  recebivel: Conta,
  parcela: Parcela,
  movimento: Recebimento,
  quitacao: boolean,
  levantamentoId?: bigint | null,
) {
  if (parcela.anteriorPublicacao) return [];
  const escritorioId = BigInt(ctx.escritorioId);
  const rateio = lancamentoProfissional;
  const a = lancamentoProfissionalAjuste;
  const [configContrato] = await tx
    .select({ pessoaId: contratoConfig.pessoaEscritorioId })
    .from(contratoConfig)
    .where(eq(contratoConfig.escritorioId, escritorioId));
  const registros = await tx
    .select({
      pessoaId: rateio.pessoaId,
      valor: rateio.valor,
      percentual: rateio.percentual,
      totalAjustes: sql<string>`coalesce(sum(case when ${a.tipo} = 'acrescimo' then ${a.valor} else -${a.valor} end), 0)`,
    })
    .from(rateio)
    .leftJoin(
      a,
      and(
        eq(a.escritorioId, escritorioId),
        eq(a.lancamentoProfissionalId, rateio.id),
        isNull(a.estornadoEm),
      ),
    )
    .where(
      and(
        eq(rateio.escritorioId, escritorioId),
        eq(rateio.lancamentoId, parcela.id),
      ),
    )
    .groupBy(rateio.id)
    .orderBy(asc(rateio.id));
  const profissionais = registros.filter(
    ({ pessoaId, valor }) =>
      pessoaId !== configContrato?.pessoaId &&
      Money.of(valor ?? "0").compare(zero) > 0,
  );
  if (!profissionais.length) return [];
  const anteriores = await tx
    .select({
      pessoaId: repasse.pessoaId,
      valor: repasse.valor,
      recebimento: repasse.extratoRecebimentoId,
    })
    .from(repasse)
    .where(
      and(
        eq(repasse.escritorioId, escritorioId),
        eq(repasse.lancamentoReceberId, parcela.id),
      ),
    );
  const aPagar = profissionais.flatMap((profissional) => {
    const jaRepassado = anteriores.filter(
      ({ pessoaId }) => pessoaId === profissional.pessoaId,
    );
    if (jaRepassado.some(({ recebimento }) => recebimento === movimento.id))
      return [];
    const valor = calcularValorRepasse({
      valorProfissional: profissional.valor ?? "0",
      valorParcela: parcela.valor,
      valorRecebido: movimento.entradaValor,
      recebidoSemRepasse: parcela.recebidoSemRepasse,
      totalAjustes: profissional.totalAjustes,
      totalRepassado: jaRepassado
        .reduce((total, item) => total.plus(item.valor), zero)
        .toString(),
      quitacao,
    });
    return Money.of(valor).isZero() ? [] : [{ ...profissional, valor }];
  });
  if (!aPagar.length) return [];
  const [config] = await tx
    .select()
    .from(financeiroConfiguracao)
    .where(eq(financeiroConfiguracao.escritorioId, escritorioId));
  if (!config?.repasseCategoriaContaId || !config.repasseTipoDocumentoId)
    invalidoLevantamento(
      "Configure a categoria e o documento padrão do repasse em Configurações › Financeiro.",
    );
  const [transferencia] = await tx
    .select({ id: tipoPagamento.id })
    .from(tipoPagamento)
    .where(
      and(
        eq(tipoPagamento.escritorioId, escritorioId),
        eq(tipoPagamento.codigo, "transferencia"),
        isNull(tipoPagamento.excluidoEm),
      ),
    );
  if (!transferencia)
    invalidoLevantamento(
      "Configure o tipo de pagamento Transferência para gerar o repasse.",
    );
  const categoriaContaId = await validarCategoria(
    tx,
    escritorioId,
    config.repasseCategoriaContaId,
    "pagar",
  );
  const documento = await obterDocumento(
    tx,
    escritorioId,
    "pagar",
    config.repasseTipoDocumentoId,
  );
  const tipoContaId = await obterTipoConta(tx, escritorioId, "pagar");
  const data =
    movimento.dataBaixa ?? parcela.dtPagamento ?? movimento.dataLancamento;
  const vencimento = vencimentoRepasse(
    data,
    config.repasseVencimentoTipo,
    config.repasseDiasVencimento,
  );
  const complemento =
    recebivel.totalParcelas > 1
      ? ` - parcela ${parcela.parcela}/${recebivel.totalParcelas}`
      : "";
  const [financeiro] =
    levantamentoId === undefined && recebivel.requisicaoPagamentoId !== null
      ? await tx
          .select({ id: levantamentoFinanceiro.id })
          .from(levantamentoFinanceiro)
          .where(
            and(
              eq(levantamentoFinanceiro.escritorioId, escritorioId),
              eq(levantamentoFinanceiro.contaReceberId, recebivel.id),
            ),
          )
          .orderBy(desc(levantamentoFinanceiro.id))
          .limit(1)
      : [];
  const saidas = [];
  const numeros = documento.geraCodigo
    ? await numerarDocumentos(tx, documento, undefined, aPagar.length)
    : [];
  for (const [ordem, profissional] of aPagar.entries()) {
    const { conta, parcela: pagarParcela } = await criarContaComParcela(
      tx,
      ctx,
      {
        pessoaId: profissional.pessoaId,
        categoriaContaId,
        tipoContaId,
        tipoDocumentoFinanceiroId: documento.id,
        numeroDocumento: numeros[ordem] ?? null,
        contaOrigemId: recebivel.id,
        dataBaixaOrigem: data,
        dataEmissao: data,
        descricao: ("Repasse - " + recebivel.descricao + complemento).slice(
          0,
          500,
        ),
        totalConta: profissional.valor,
        contratoId: recebivel.contratoId,
        processoId: recebivel.processoId,
        requisicaoPagamentoId: recebivel.requisicaoPagamentoId,
        agendamentoId: recebivel.agendamentoId,
        atendimentoId: recebivel.atendimentoId,
      },
      transferencia.id,
      vencimento,
    );
    const [linha] = await tx
      .insert(repasse)
      .values({
        ...carimbo(ctx),
        pessoaId: profissional.pessoaId,
        levantamentoFinanceiroId: levantamentoId ?? financeiro?.id ?? null,
        percentual: profissional.percentual ?? "0",
        contaPagarId: conta.id,
        lancamentoPagarId: pagarParcela.id,
        contaReceberId: recebivel.id,
        lancamentoReceberId: parcela.id,
        extratoRecebimentoId: movimento.id,
        valor: profissional.valor,
        valorRecebido: movimento.entradaValor,
        dataRecebimento: data,
      })
      .returning();
    saidas.push(linha);
  }
  return saidas;
}

export async function removerRepassesDoRecebimento(
  tx: TransacaoFinanceira,
  ctx: Contexto,
  movimento: Recebimento,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const escopo = and(
    eq(repasse.escritorioId, escritorioId),
    eq(repasse.extratoRecebimentoId, movimento.id),
  );
  const linhas = await tx
    .select()
    .from(repasse)
    .where(escopo)
    .orderBy(asc(repasse.contaPagarId))
    .for("update");
  for (const linha of linhas) {
    const saida = await travarConta(tx, escritorioId, linha.contaPagarId);
    const parcelas = await obterParcelas(tx, saida);
    if (await contaTemPagamento(tx, escritorioId, parcelas))
      conflitoLevantamento(
        "Um repasse a colaborador já foi pago. Estorne o pagamento ao colaborador antes.",
      );
    await tx
      .delete(repasse)
      .where(
        and(eq(repasse.escritorioId, escritorioId), eq(repasse.id, linha.id)),
      );
    await excluirContaGerada(tx, ctx, saida, parcelas);
  }
}

export type PesquisaRepasses = {
  page?: number;
  pageSize?: number;
  pessoaId?: bigint;
  contratoId?: bigint;
  levantamentoId?: bigint;
  processoId?: bigint;
  situacao?: "a_pagar" | "pago";
  periodo?: "recebimento" | "vencimento" | "pagamento";
  de?: string;
  ate?: string;
  q?: string;
  origem?: string;
  pessoaNome?: string;
  recebimentoDe?: string;
  recebimentoAte?: string;
  vencimentoDe?: string;
  vencimentoAte?: string;
  pagamentoDe?: string;
  pagamentoAte?: string;
  valor?: string;
  sort?: string;
  dir?: "asc" | "desc";
};
const pagar = alias(conta, "repasse_pagar");
const receber = alias(conta, "repasse_receber");
const parcelaPagar = alias(lancamento, "repasse_parcela");
const baixa = alias(extrato, "repasse_extrato_pagamento");
const credor = alias(pessoa, "repasse_credor");
const devedor = alias(pessoa, "repasse_devedor");
const pagReceber = alias(lancamento, "repasse_parcela_receber");
const lf = levantamentoFinanceiro;
const rpc = requisicaoPagamentoCliente;
const rp = requisicaoPagamento;
const etapa = requisicaoPagamentoEtapa3;
const tipoReq = tiposRequisicaoPagamento;
const textoOrigem = sql<string>`concat_ws(' · ',
  coalesce(${credor.nome},
    (select p.nome from ${contratoPessoa} cp join ${pessoa} p on p.escritorio_id = cp.escritorio_id and p.id = cp.cliente_id
     where cp.escritorio_id = ${repasse.escritorioId} and cp.contrato_id = ${receber.contratoId} order by cp.id limit 1),
    ${devedor.nome}),
  case when ${processo.id} is not null then 'Processo ' || coalesce(${processo.numeroCnjNumero}, ${processo.numeroOutro}, ${processo.id}::text) end,
  case
    when ${tipoReq.id} is not null then 'Requisição ' || ${tipoReq.nome} ||
      coalesce(' (depósito de ' || to_char(${etapa.dataDeposito}, 'DD/MM/YYYY') || ')', '')
    when ${contrato.id} is not null then 'Contrato ' || ${contrato.numero} || ' - parcela ' || ${pagReceber.parcela} || '/' || ${receber.totalParcelas}
    when ${receber.agendamentoId} is not null then 'Agendamento nº ' || ${receber.agendamentoId}
    else ${receber.descricao} || case when ${receber.totalParcelas} > 1 then ' - parcela ' || ${pagReceber.parcela} || '/' || ${receber.totalParcelas} else '' end
  end)`;

export async function pessoaVisivelNosRepasses(ctx: Contexto) {
  exigir(ctx, "repasses:ver");
  const escritorioId = BigInt(ctx.escritorioId);
  if (temPermissao(ctx, "repasses:ver_todos"))
    return undefined;
  const [vinculo] = await ctx.db
    .select({ pessoaId: pessoa.id })
    .from(usuario)
    .innerJoin(
      pessoa,
      and(
        eq(pessoa.escritorioId, escritorioId),
        eq(pessoa.id, usuario.pessoaId),
      ),
    )
    .where(eq(usuario.id, BigInt(ctx.usuario.id)));
  return vinculo?.pessoaId ?? null;
}

async function filtroVisibilidadeRepasse(ctx: Contexto) {
  const pessoaId = await pessoaVisivelNosRepasses(ctx);
  return and(eq(repasse.escritorioId, BigInt(ctx.escritorioId)),
    pessoaId === null ? sql`false` : pessoaId === undefined ? undefined : eq(repasse.pessoaId, pessoaId),
  );
}

function consultarRepasses(ctx: Contexto) {
  const esc = BigInt(ctx.escritorioId);
  return ctx.db
    .select(dadosRepasse)
    .from(repasse)
    .innerJoin(
      pessoa,
      and(eq(pessoa.escritorioId, esc), eq(pessoa.id, repasse.pessoaId)),
    )
    .innerJoin(
      pagar,
      and(eq(pagar.escritorioId, esc), eq(pagar.id, repasse.contaPagarId)),
    )
    .innerJoin(
      receber,
      and(
        eq(receber.escritorioId, esc),
        eq(receber.id, repasse.contaReceberId),
      ),
    )
    .leftJoin(
      parcelaPagar,
      and(
        eq(parcelaPagar.escritorioId, esc),
        eq(parcelaPagar.id, repasse.lancamentoPagarId),
      ),
    )
    .leftJoin(
      baixa,
      and(eq(baixa.escritorioId, esc), eq(baixa.id, parcelaPagar.extratoId)),
    )
    .leftJoin(
      pagReceber,
      and(
        eq(pagReceber.escritorioId, esc),
        eq(pagReceber.id, repasse.lancamentoReceberId),
      ),
    )
    .leftJoin(
      lf,
      and(
        eq(lf.escritorioId, esc),
        eq(lf.id, repasse.levantamentoFinanceiroId),
      ),
    )
    .leftJoin(
      rpc,
      and(
        eq(rpc.escritorioId, esc),
        eq(rpc.id, lf.requisicaoPagamentoClienteId),
      ),
    )
    .leftJoin(
      credor,
      and(eq(credor.escritorioId, esc), eq(credor.id, rpc.pessoaId)),
    )
    .leftJoin(
      devedor,
      and(eq(devedor.escritorioId, esc), eq(devedor.id, receber.pessoaId)),
    )
    .leftJoin(
      processo,
      and(eq(processo.escritorioId, esc), eq(processo.id, receber.processoId)),
    )
    .leftJoin(
      contrato,
      and(eq(contrato.escritorioId, esc), eq(contrato.id, receber.contratoId)),
    )
    .leftJoin(
      etapa,
      and(
        eq(etapa.escritorioId, esc),
        eq(etapa.id, lf.requisicaoPagamentoEtapa3Id),
      ),
    )
    .leftJoin(
      rp,
      and(eq(rp.escritorioId, esc), eq(rp.id, receber.requisicaoPagamentoId)),
    )
    .leftJoin(
      tipoReq,
      and(
        eq(tipoReq.escritorioId, esc),
        eq(tipoReq.id, rp.tiposRequisicaoPagamentoId),
      ),
    );
}

const dadosRepasse = {
  id: repasse.id,
  pessoaId: repasse.pessoaId,
  pessoaNome: pessoa.nome,
  valor: repasse.valor,
  percentual: repasse.percentual,
  contaPagarId: repasse.contaPagarId,
  contaReceberId: repasse.contaReceberId,
  vencimento: parcelaPagar.dtVencimento,
  recebimento: repasse.dataRecebimento,
  pagamento: parcelaPagar.dtPagamento,
  compensado: baixa.compensado,
  origem: textoOrigem.as("origem"),
  processoId: receber.processoId,
  contratoId: receber.contratoId,
  contratoNumero: sql<string | null>`${contrato.numero}::text`.as("contrato_numero"),
};

function contem(
  campo: typeof pessoa.nome | SQL | typeof textoOrigem,
  valor?: string,
) {
  if (!valor?.trim()) return undefined;
  const termo = valor
    .trim()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
  return sql`strpos(translate(lower(normalize(${campo}, NFC)), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn'), ${termo}) > 0`;
}

function familiaDoRepasse(escritorioId: bigint, processoId: bigint) {
  return sql`${receber.processoId} in (
    with recursive familia(id) as (
      select p.id from ${processo} p where p.escritorio_id = ${escritorioId} and p.id = ${processoId}
      union
      select v.processo_incidente_id from ${processoVinculo} v join familia f on f.id = v.processo_principal_id
      where v.escritorio_id = ${escritorioId}
    )
    select id from familia
  )`;
}

async function filtroRepasses(ctx: Contexto, pesquisa: PesquisaRepasses) {
  const visibilidade = await filtroVisibilidadeRepasse(ctx);
  const data =
    pesquisa.periodo === "vencimento"
      ? parcelaPagar.dtVencimento
      : pesquisa.periodo === "pagamento"
        ? parcelaPagar.dtPagamento
        : repasse.dataRecebimento;
  return and(
    visibilidade,
    isNull(pagar.canceladoEm),
    pesquisa.levantamentoId ? eq(repasse.levantamentoFinanceiroId, pesquisa.levantamentoId) : undefined,
    pesquisa.pessoaId ? eq(repasse.pessoaId, pesquisa.pessoaId) : undefined,
    pesquisa.contratoId
      ? eq(receber.contratoId, pesquisa.contratoId)
      : undefined,
    pesquisa.processoId
      ? familiaDoRepasse(BigInt(ctx.escritorioId), pesquisa.processoId)
      : undefined,
    pesquisa.situacao === "a_pagar"
      ? isNull(parcelaPagar.dtPagamento)
      : undefined,
    pesquisa.situacao === "pago"
      ? isNotNull(parcelaPagar.dtPagamento)
      : undefined,
    pesquisa.de ? gte(data, pesquisa.de) : undefined,
    pesquisa.ate ? lte(data, pesquisa.ate) : undefined,
    pesquisa.recebimentoDe ? gte(repasse.dataRecebimento, pesquisa.recebimentoDe) : undefined,
    pesquisa.recebimentoAte ? lte(repasse.dataRecebimento, pesquisa.recebimentoAte) : undefined,
    pesquisa.vencimentoDe ? gte(parcelaPagar.dtVencimento, pesquisa.vencimentoDe) : undefined,
    pesquisa.vencimentoAte ? lte(parcelaPagar.dtVencimento, pesquisa.vencimentoAte) : undefined,
    pesquisa.pagamentoDe ? gte(parcelaPagar.dtPagamento, pesquisa.pagamentoDe) : undefined,
    pesquisa.pagamentoAte ? lte(parcelaPagar.dtPagamento, pesquisa.pagamentoAte) : undefined,
    pesquisa.valor ? eq(repasse.valor, pesquisa.valor) : undefined,
    contem(textoOrigem, pesquisa.origem),
    contem(pessoa.nome, pesquisa.pessoaNome),
    or(contem(pessoa.nome, pesquisa.q), contem(textoOrigem, pesquisa.q)),
  );
}

function repassesFiltrados(ctx: Contexto, filtro: SQL | undefined) {
  return consultarRepasses(ctx).where(filtro).as("repasses_filtrados");
}

function agregados(base: ReturnType<typeof repassesFiltrados>) {
  return {
    quantidade: count(),
    aPagar: sql<string>`coalesce(sum(${base.valor}) filter (where ${base.pagamento} is null), 0)`,
    pago: sql<string>`coalesce(sum(${base.valor}) filter (where ${base.pagamento} is not null), 0)`,
  };
}

function formatarTotais<T extends { aPagar: string; pago: string }>(totais: T) {
  return {
    ...totais,
    aPagar: Money.of(totais.aPagar).toString(),
    pago: Money.of(totais.pago).toString(),
  };
}

export async function listarRepasses(
  ctx: Contexto,
  pesquisa: PesquisaRepasses = {},
) {
  const { page = 1, pageSize = 20 } = pesquisa;
  const base = repassesFiltrados(ctx, await filtroRepasses(ctx, pesquisa));
  const campos = { pessoaNome: base.pessoaNome, recebimento: base.recebimento, vencimento: base.vencimento, pagamento: base.pagamento, dataPagamento: base.pagamento, situacao: sql`${base.pagamento} is not null`, valor: base.valor, origem: base.origem, processo: base.processoId, contrato: base.contratoId };
  const campo = campos[pesquisa.sort as keyof typeof campos] ?? base.recebimento;
  const ordem = pesquisa.dir === "asc" ? asc(campo) : desc(campo);
  const [itens, [total], porPessoa] = await Promise.all([
    ctx.db
      .select()
      .from(base)
      .orderBy(ordem, desc(base.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    ctx.db.select(agregados(base)).from(base),
    ctx.db.select({ pessoaId: base.pessoaId, nome: base.pessoaNome, ...agregados(base) }).from(base)
      .groupBy(base.pessoaId, base.pessoaNome).orderBy(asc(base.pessoaNome), asc(base.pessoaId)),
  ]);
  return {
    itens,
    total: total.quantidade,
    resumo: formatarTotais(total),
    porPessoa: porPessoa.map(formatarTotais),
    page,
    pageSize,
  };
}

export async function lerRepasse(ctx: Contexto, id: bigint) {
  const visibilidade = await filtroVisibilidadeRepasse(ctx);
  const [registro] = await consultarRepasses(ctx).where(
    and(visibilidade, eq(repasse.id, id), isNull(pagar.canceladoEm)),
  );
  if (!registro)
    throw new ErroNegocio(
      "repasse_nao_encontrado",
      "Repasse não encontrado.",
      404,
    );
  return registro;
}

export async function opcoesRepasses(
  ctx: Contexto,
  tipo: "pessoas" | "contratos" | "processos",
  busca?: string,
) {
  const base = repassesFiltrados(ctx, await filtroRepasses(ctx, {}));
  if (tipo === "processos") {
    const esc = BigInt(ctx.escritorioId);
    const numero = sql<string>`coalesce(${processo.numeroCnjNumero}, ${processo.numeroOutro}, ${processo.id}::text)`;
    const origens = ctx.db.select({ id: base.processoId }).from(base).where(isNotNull(base.processoId));
    return ctx.db.select({ id: processo.id, nome: numero }).from(processo).where(and(
      eq(processo.escritorioId, esc),
      contem(numero, busca),
      sql`${processo.id} in (
        with recursive cadeia(id) as (
          ${origens}
          union
          select v.processo_principal_id from ${processoVinculo} v
          join cadeia c on v.processo_incidente_id = c.id
          where v.escritorio_id = ${esc}
        )
        select id from cadeia
      )`,
    )).orderBy(asc(numero), asc(processo.id)).limit(30);
  }
  const id = tipo === "pessoas" ? base.pessoaId : base.contratoId;
  const nome = tipo === "pessoas" ? base.pessoaNome : base.contratoNumero;
  return ctx.db.selectDistinct({ id, nome }).from(base).where(and(
    isNotNull(id), isNotNull(nome), contem(sql`${nome}`, busca),
  )).orderBy(asc(nome), asc(id)).limit(30);
}

export async function dadosRelatorioRepasses(
  ctx: Contexto,
  pesquisa: PesquisaRepasses = {},
) {
  const base = repassesFiltrados(ctx, await filtroRepasses(ctx, pesquisa));
  const itens = await ctx.db.select().from(base).orderBy(
    asc(base.pessoaNome), asc(base.pessoaId), desc(base.recebimento), desc(base.id),
  );
  const totalInicial = () => ({ quantidade: 0, aPagar: zero, pago: zero });
  const total = totalInicial();
  const grupos = new Map<bigint, ReturnType<typeof totalInicial> & { pessoaId: bigint; nome: string }>();
  for (const item of itens) {
    const grupo = grupos.get(item.pessoaId) ?? {
      pessoaId: item.pessoaId, nome: item.pessoaNome.normalize("NFC"), ...totalInicial(),
    };
    const campo = item.pagamento ? "pago" : "aPagar";
    grupo[campo] = grupo[campo].plus(item.valor);
    total[campo] = total[campo].plus(item.valor);
    grupo.quantidade++;
    total.quantidade++;
    grupos.set(item.pessoaId, grupo);
  }
  const serializar = <T extends ReturnType<typeof totalInicial>>(dados: T) => ({
    ...dados, aPagar: dados.aPagar.toString(), pago: dados.pago.toString(),
  });
  return {
    itens,
    grupos: Array.from(grupos.values(), serializar),
    total: serializar(total),
  };
}

function linhaTotais(rotulo: string, total: { aPagar: string; pago: string }) {
  const aberto = Money.of(total.aPagar);
  const pago = Money.of(total.pago);
  return [
    rotulo,
    "",
    "",
    "",
    aberto.plus(pago).toFormatoBR(),
    `A pagar ${aberto.toFormatoBR()} · Pago ${pago.toFormatoBR()}`,
  ];
}

export async function gerarRelatorioRepasses(
  ctx: Contexto,
  formato: "pdf" | "xlsx",
  pesquisa: PesquisaRepasses = {},
) {
  exigir(ctx, "repasses:exportar");
  const { itens, grupos, total } = await dadosRelatorioRepasses(ctx, pesquisa);
  const resultados = new Map<bigint, typeof itens>();
  for (const item of itens) {
    const grupo = resultados.get(item.pessoaId);
    if (grupo) grupo.push(item);
    else resultados.set(item.pessoaId, [item]);
  }
  const detalhes = [
    pesquisa.situacao === "pago"
      ? "Pagos"
      : pesquisa.situacao === "a_pagar"
        ? "A pagar"
        : null,
    pesquisa.pessoaId
      ? `Colaborador: ${grupos[0]?.nome ?? pesquisa.pessoaId}`
      : null,
    pesquisa.processoId ? `Processo: ${pesquisa.processoId} (e filhos)` : null,
    pesquisa.contratoId ? `Contrato: ${pesquisa.contratoId}` : null,
    pesquisa.de ? `De ${formatarBR(pesquisa.de)}` : null,
    pesquisa.ate ? `Até ${formatarBR(pesquisa.ate)}` : null,
  ].filter(Boolean);
  const marcador = detalhes.length
    ? detalhes.join(" · ")
    : "Todos os repasses visíveis";
  const emitido = `Emitido em ${formatarBR(ctx.agora)} ${horaEmSP(ctx.agora)}`;
  const linhas = grupos.flatMap((grupo) => [
    ...(resultados.get(grupo.pessoaId) ?? []).map((item) => [
      item.pessoaNome.normalize("NFC"),
      formatarBR(item.recebimento),
      item.origem.normalize("NFC"),
      item.vencimento ? formatarBR(item.vencimento) : "—",
      Money.of(item.valor).toFormatoBR(),
      item.pagamento
        ? `Pago em ${formatarBR(item.pagamento)}${item.compensado ? " - compensado" : ""}`
        : "A pagar",
    ]),
    linhaTotais("Subtotal " + grupo.nome.normalize("NFC"), grupo),
  ]);
  return relatorioTabela(
    formato,
    {
      titulo: "Repasses a colaboradores",
      nome: "repasses-colaboradores",
      colunas: [
        "Colaborador",
        "Recebido em",
        "Origem",
        "Vencimento",
        "Valor",
        "Situação",
      ],
      larguras: [125, 71, "*", 71, 72, 165],
    },
    [
      [marcador, "", "", "", "", emitido],
      ...linhas,
      ...(linhas.length
        ? []
        : [
            [
              "Nenhum repasse encontrado com os filtros informados.",
              "",
              "",
              "",
              "",
              "",
            ],
          ]),
      linhaTotais("Total geral", total),
    ],
  );
}
