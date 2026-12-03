import {
  categoriaConta,
  conta,
  extrato,
  lancamento,
  lotePagamento,
  lotePagamentoItem,
  lotePagamentoItemHistorico,
  pessoa,
  tipoDocumentoFinanceiro,
  tipoPagamento,
} from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { Money } from "@curciol/shared/money";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { registrarAuditoria } from "../auditoria.ts";
import type { Contexto } from "../contexto.ts";
import {
  exigirCaixaAtiva,
  recalcularSaldos,
  travarCaixas,
  validarDataCompensacao,
} from "./conta-caixa.service.ts";
import {
  obterTipoConta,
  type Conta,
  type TipoConta,
  type TransacaoFinanceira,
} from "./conta.persistencia.ts";
import {
  conflito,
  hojeFinanceiro,
  invalido,
  normalizarVencimento,
  somarValores,
  valorMonetario,
  zero,
  type Parcela,
} from "./conta.regras.ts";
import {
  atualizarCompensacao,
  exigirMotivo,
  travarExtratos,
  validarHistorico,
  type Movimento,
} from "./extrato.service.ts";
import { exigirAcaoFinanceira } from "./permissoes-financeiras.ts";
import {
  auditarContaBaixa,
  gravarBaixa,
  reverterBaixa,
  valorDevido,
} from "./quitacao.service.ts";

type Lote = typeof lotePagamento.$inferSelect;
type Tela = { contasIds: bigint[]; tipo: TipoConta };
type QuitacaoLote = Tela & {
  contaCaixaId: bigint;
  tipoPagamentoId: bigint;
  dataBaixa: string;
  compensado?: boolean;
  historico?: string;
};

const prazoDesfazerMs = 30 * 60_000;
const ultimaAcao =
  "Só dá para desfazer a sua última ação em lote nesta tela, até 30 minutos depois dela.";

function filtroLote(escritorioId: bigint, id: bigint) {
  return and(
    eq(lotePagamento.escritorioId, escritorioId),
    eq(lotePagamento.id, id),
  );
}

function selecionarIds(ids: bigint[]) {
  const distintos = [...new Set(ids)];
  if (!distintos.length) invalido("Selecione as contas.");
  return distintos;
}

function travarAcoesDaTela(
  tx: TransacaoFinanceira,
  ctx: Contexto,
  tipo: TipoConta,
) {
  const chave = [
    "lote_financeiro",
    ctx.escritorioId,
    ctx.usuario.id,
    tipo,
  ].join(":");
  return tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${chave}, 0))`,
  );
}

async function selecionarContas(
  tx: TransacaoFinanceira,
  escritorioId: bigint,
  ids: bigint[],
  travar = true,
) {
  const consulta = tx
    .select()
    .from(conta)
    .where(and(eq(conta.escritorioId, escritorioId), inArray(conta.id, ids)))
    .orderBy(asc(conta.id));
  const contas = await (travar ? consulta.for("update") : consulta);
  if (contas.length !== ids.length)
    throw new ErroNegocio("conta_nao_encontrada", "Conta não encontrada.", 404);
  return contas;
}

async function selecionarProximas(
  tx: TransacaoFinanceira,
  escritorioId: bigint,
  ids: bigint[],
) {
  return tx
    .selectDistinctOn([lancamento.contaId])
    .from(lancamento)
    .where(
      and(
        eq(lancamento.escritorioId, escritorioId),
        inArray(lancamento.contaId, ids),
        isNull(lancamento.dtPagamento),
        isNull(lancamento.canceladoEm),
      ),
    )
    .orderBy(
      asc(lancamento.contaId),
      asc(lancamento.parcela),
      asc(lancamento.id),
    );
}

function validarContas(contas: Conta[], tipoId: bigint) {
  if (contas.some((c) => c.tipoContaId !== tipoId))
    invalido("Selecione contas desta tela.");
  if (contas.some((c) => c.canceladoEm !== null))
    conflito("Uma das contas selecionadas está cancelada.");
}

async function salvarLote(
  tx: TransacaoFinanceira,
  ctx: Contexto,
  campos: Omit<
    typeof lotePagamento.$inferInsert,
    "escritorioId" | "criadoEm" | "criadoPor"
  >,
  contas: Conta[],
) {
  const pessoas = new Set(contas.map((c) => c.pessoaId));
  const [lote] = await tx
    .insert(lotePagamento)
    .values({
      ...campos,
      pessoaId: pessoas.size === 1 ? contas[0].pessoaId : null,
      escritorioId: BigInt(ctx.escritorioId),
      criadoEm: ctx.agora,
      criadoPor: BigInt(ctx.usuario.id),
    })
    .returning();
  return lote;
}

function valorDoMovimento(movimento: Movimento) {
  return Money.of(movimento.entradaValor).plus(movimento.saidaValor);
}

async function registrarItens(
  tx: TransacaoFinanceira,
  ctx: Contexto,
  lote: Lote,
  movimentos: Movimento[],
) {
  await tx.insert(lotePagamentoItem).values(
    movimentos.map((m) => ({
      escritorioId: lote.escritorioId,
      lotePagamentoId: lote.id,
      lancamentoId: m.lancamentoId!,
      extratoId: m.id,
      valor: valorDoMovimento(m).toString(),
      criadoEm: ctx.agora,
      criadoPor: BigInt(ctx.usuario.id),
    })),
  );
  await registrarAuditoria(tx, ctx, {
    entidade: "lote_pagamento",
    entidadeId: lote.id,
    acao: "criar",
    depois: lote,
  });
  return lote;
}

async function carregarIdentificacao(
  tx: TransacaoFinanceira,
  escritorioId: bigint,
  ids: bigint[],
) {
  const registros = await tx
    .select({
      id: conta.id,
      categoria: categoriaConta.nome,
      pessoa: pessoa.nome,
      documento: tipoDocumentoFinanceiro.nome,
    })
    .from(conta)
    .innerJoin(
      categoriaConta,
      and(
        eq(categoriaConta.escritorioId, escritorioId),
        eq(categoriaConta.id, conta.categoriaContaId),
      ),
    )
    .innerJoin(
      pessoa,
      and(eq(pessoa.escritorioId, escritorioId), eq(pessoa.id, conta.pessoaId)),
    )
    .innerJoin(
      tipoDocumentoFinanceiro,
      and(
        eq(tipoDocumentoFinanceiro.escritorioId, escritorioId),
        eq(tipoDocumentoFinanceiro.id, conta.tipoDocumentoFinanceiroId),
      ),
    )
    .where(and(eq(conta.escritorioId, escritorioId), inArray(conta.id, ids)));
  return new Map(registros.map((c) => [c.id, c]));
}

export async function quitarEmLote(ctx: Contexto, dados: QuitacaoLote) {
  const escritorioId = BigInt(ctx.escritorioId);
  const ids = selecionarIds(dados.contasIds);
  return ctx.db.transaction(async (tx) => {
    const antes = await selecionarProximas(tx, escritorioId, ids);
    await travarAcoesDaTela(tx, ctx, dados.tipo);
    const contas = await selecionarContas(tx, escritorioId, ids);
    if (!antes.length)
      conflito("Nenhuma das contas selecionadas tem parcela em aberto.");
    const tipoContaId = await obterTipoConta(tx, escritorioId, dados.tipo);
    validarContas(contas, tipoContaId);
    const candidatas = await selecionarProximas(tx, escritorioId, ids);
    if (
      antes.length !== candidatas.length ||
      antes.some(
        (p, i) =>
          p.id !== candidatas[i].id ||
          !valorDevido(p).equals(valorDevido(candidatas[i])),
      )
    ) {
      conflito("Uma parcela foi alterada enquanto isso. Atualize a lista.");
    }
    const proximas = await tx
      .select()
      .from(lancamento)
      .where(
        and(
          eq(lancamento.escritorioId, escritorioId),
          inArray(
            lancamento.id,
            candidatas.map((p) => p.id),
          ),
        ),
      )
      .orderBy(asc(lancamento.contaId))
      .for("update");
    const porId = new Map(contas.map((c) => [c.id, c]));
    for (const p of proximas) {
      if (
        !Money.of(p.acrescimo ?? "0").isZero() ||
        !Money.of(p.desconto ?? "0").isZero()
      ) {
        invalido(
          "Quite individualmente a parcela " +
            p.parcela +
            " de " +
            porId.get(p.contaId)!.descricao +
            ".",
        );
      }
    }
    const dataPagamento = normalizarVencimento(dados.dataBaixa);
    if (dataPagamento > hojeFinanceiro(ctx.agora))
      invalido("A data do pagamento não pode ser futura.");
    if (!dados.contaCaixaId) invalido("Escolha a conta-caixa.");
    const caixas = await travarCaixas(tx, escritorioId, [dados.contaCaixaId]);
    const caixa = caixas.get(dados.contaCaixaId)!;
    exigirCaixaAtiva(caixa);
    const dataCompensacao = dados.compensado
      ? validarDataCompensacao(ctx, caixa, dataPagamento, dataPagamento)
      : null;
    if (!dados.tipoPagamentoId) invalido("Escolha o tipo de pagamento.");
    const [pagamento] = await tx
      .select()
      .from(tipoPagamento)
      .where(
        and(
          eq(tipoPagamento.escritorioId, escritorioId),
          eq(tipoPagamento.id, dados.tipoPagamentoId),
          eq(tipoPagamento.ativo, true),
          isNull(tipoPagamento.excluidoEm),
        ),
      );
    if (!pagamento) invalido("Tipo de pagamento inválido.");
    if (pagamento.codigo === "cheque")
      invalido(
        "Pagamento em cheque precisa do número de cada cheque. Quite essas contas individualmente.",
      );
    const identificacao = await carregarIdentificacao(tx, escritorioId, ids);
    const historico = validarHistorico(dados.historico);
    const lote = await salvarLote(
      tx,
      ctx,
      {
        tipoContaId,
        dataPagamento,
        contaCaixaId: caixa.id,
        tipoPagamentoId: pagamento.id,
        quantidade: proximas.length,
        total: valorMonetario(
          proximas.reduce((total, p) => total.plus(valorDevido(p)), zero),
        ),
        historico,
        acao: "quitar",
        compensado: dataCompensacao !== null,
      },
      proximas.map((p) => porId.get(p.contaId)!),
    );
    const movimentos: Movimento[] = [];
    for (const parcela of proximas) {
      const atual = porId.get(parcela.contaId)!;
      const campos = identificacao.get(atual.id)!;
      const operacao = dados.tipo === "receber" ? "RECEBIMENTO" : "PAGAMENTO";
      const texto = [
        operacao,
        campos.categoria,
        campos.pessoa,
        "REF. " + campos.documento + " #" + (atual.numeroDocumento ?? ""),
        "PARCELA " +
          parcela.parcela +
          "/" +
          atual.totalParcelas +
          ". LOTE Nº " +
          lote.id,
      ].join(" - ");
      const { movimento } = await gravarBaixa(tx, ctx, atual, parcela, {
        dados,
        tipo: dados.tipo,
        contaCaixaId: caixa.id,
        dataBaixa: dataPagamento,
        dataCompensacao,
        cheque: { chequeBancoId: null, chequeNumero: null },
        ajuste: [],
        valores: {
          movimentado: valorDevido(parcela),
          total: Money.of(parcela.valorTotal),
          acrescimo: zero,
          desconto: zero,
          saldo: zero,
        },
        historico: (historico ? texto + " - " + historico : texto).slice(
          0,
          3000,
        ),
        parcial: false,
        lotePagamentoId: lote.id,
      });
      movimentos.push(movimento);
      await auditarContaBaixa(tx, ctx, atual);
    }
    await recalcularSaldos(tx, ctx, caixas);
    return registrarItens(tx, ctx, lote, movimentos);
  });
}

export async function compensarEmLote(
  ctx: Contexto,
  dados: Tela & { data: string },
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const ids = selecionarIds(dados.contasIds);
  const data = normalizarVencimento(dados.data);
  if (data > hojeFinanceiro(ctx.agora))
    invalido("A data de compensação não pode ser superior à data de hoje.");
  return ctx.db.transaction(async (tx) => {
    await travarAcoesDaTela(tx, ctx, dados.tipo);
    const contas = await selecionarContas(tx, escritorioId, ids);
    const tipoContaId = await obterTipoConta(tx, escritorioId, dados.tipo);
    validarContas(contas, tipoContaId);
    const registros = await tx
      .select({ id: extrato.id, contaId: lancamento.contaId })
      .from(extrato)
      .innerJoin(
        lancamento,
        and(
          eq(lancamento.escritorioId, escritorioId),
          eq(lancamento.id, extrato.lancamentoId),
          inArray(lancamento.contaId, ids),
          isNull(lancamento.canceladoEm),
        ),
      )
      .where(
        and(
          eq(extrato.escritorioId, escritorioId),
          eq(extrato.compensado, false),
          isNull(extrato.canceladoEm),
          isNull(extrato.estornoDeId),
        ),
      );
    if (!registros.length)
      conflito("Nenhuma das contas selecionadas tem pagamento a compensar.");
    const { movimentos, caixas } = await travarExtratos(
      tx,
      ctx,
      registros.map((r) => r.id),
    );
    const alterados = await atualizarCompensacao(tx, ctx, movimentos, caixas, {
      data,
      aceitarCaixaInativa: true,
    });
    const contasComMovimento = new Set(registros.map((r) => r.contaId));
    const lote = await salvarLote(
      tx,
      ctx,
      {
        tipoContaId,
        dataPagamento: data,
        quantidade: alterados.length,
        acao: "compensar",
        total: valorMonetario(
          alterados.reduce((total, m) => total.plus(valorDoMovimento(m)), zero),
        ),
        compensado: true,
      },
      contas.filter((c) => contasComMovimento.has(c.id)),
    );
    return registrarItens(tx, ctx, lote, alterados);
  });
}

async function buscarUltimoLote(
  tx: TransacaoFinanceira,
  ctx: Contexto,
  tipoContaId: bigint,
  travar = false,
) {
  const query = tx
    .select()
    .from(lotePagamento)
    .where(
      and(
        eq(lotePagamento.escritorioId, BigInt(ctx.escritorioId)),
        eq(lotePagamento.tipoContaId, tipoContaId),
        eq(lotePagamento.criadoPor, BigInt(ctx.usuario.id)),
        isNull(lotePagamento.desfeitoEm),
        isNull(lotePagamento.canceladoEm),
      ),
    )
    .orderBy(desc(lotePagamento.criadoEm), desc(lotePagamento.id))
    .limit(1);
  const [lote] = await (travar ? query.for("update") : query);
  if (!lote) return null;
  const minutosRestantes = Math.ceil(
    (lote.criadoEm.getTime() + prazoDesfazerMs - ctx.agora.getTime()) / 60_000,
  );
  return minutosRestantes > 0 ? { lote, minutosRestantes } : null;
}

export async function obterUltimoLoteDesfazivel(
  ctx: Contexto,
  tipo: TipoConta,
) {
  return ctx.db.transaction(async (tx) => {
    const tipoId = await obterTipoConta(tx, BigInt(ctx.escritorioId), tipo);
    return buscarUltimoLote(tx, ctx, tipoId);
  });
}

export async function desfazerLote(
  ctx: Contexto,
  tipo: TipoConta,
  id: bigint,
  justificativa: string,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  return ctx.db.transaction(async (tx) => {
    await travarAcoesDaTela(tx, ctx, tipo);
    const [alvo] = await tx
      .select({ id: lotePagamento.id })
      .from(lotePagamento)
      .where(filtroLote(escritorioId, id));
    if (!alvo)
      throw new ErroNegocio("lote_nao_encontrado", "Lote não encontrado.", 404);
    const tipoId = await obterTipoConta(tx, escritorioId, tipo);
    const ultimo = await buscarUltimoLote(tx, ctx, tipoId, true);
    if (!ultimo || ultimo.lote.id !== id) conflito(ultimaAcao);
    const { lote } = ultimo;
    await exigirAcaoFinanceira(
      tx,
      ctx,
      lote.acao === "quitar" ? "desquitar" : "descompensar",
    );
    const motivo = exigirMotivo(justificativa);
    const itens = await tx
      .select({ item: lotePagamentoItem, parcela: lancamento })
      .from(lotePagamentoItem)
      .innerJoin(
        lancamento,
        and(
          eq(lancamento.escritorioId, escritorioId),
          eq(lancamento.id, lotePagamentoItem.lancamentoId),
        ),
      )
      .where(
        and(
          eq(lotePagamentoItem.escritorioId, escritorioId),
          eq(lotePagamentoItem.lotePagamentoId, id),
        ),
      );
    if (itens.length === 0 || itens.length !== lote.quantidade)
      conflito("O lote não contém todos os seus lançamentos.");
    const contas = await selecionarContas(tx, escritorioId, [
      ...new Set(itens.map(({ parcela }) => parcela.contaId)),
    ]);
    const { movimentos, caixas } = await travarExtratos(
      tx,
      ctx,
      itens.map(({ item }) => item.extratoId),
    );
    if (lote.acao === "compensar") {
      if (
        movimentos.some(
          (m) =>
            !m.compensado ||
            m.dataCompensacao !== lote.dataPagamento ||
            m.canceladoEm ||
            m.estornoDeId !== null,
        )
      ) {
        conflito(
          "Uma linha do lote foi alterada depois. O lote não pode ser desfeito.",
        );
      }
      await atualizarCompensacao(tx, ctx, movimentos, caixas, { motivo });
    } else {
      const parcelas = await tx
        .select()
        .from(lancamento)
        .where(
          and(
            eq(lancamento.escritorioId, escritorioId),
            inArray(
              lancamento.id,
              itens.map(({ item }) => item.lancamentoId),
            ),
          ),
        )
        .for("update");
      const porId = new Map(parcelas.map((p) => [p.id, p]));
      const porMovimento = new Map(movimentos.map((m) => [m.id, m]));
      const validos: [Parcela, Movimento][] = [];
      for (const { item } of itens) {
        const parcela = porId.get(item.lancamentoId);
        const movimento = porMovimento.get(item.extratoId);
        if (
          !parcela ||
          !movimento ||
          parcela.extratoId !== item.extratoId ||
          parcela.dtPagamento !== lote.dataPagamento ||
          movimento.lancamentoId !== parcela.id ||
          movimento.canceladoEm ||
          movimento.estornoDeId !== null ||
          !valorDoMovimento(movimento).equals(item.valor)
        )
          conflito(
            "Uma conta do lote foi alterada depois. O lote não pode ser desfeito.",
          );
        if (
          movimento.compensado !== lote.compensado ||
          movimento.dataCompensacao !==
            (lote.compensado ? lote.dataPagamento : null)
        ) {
          conflito(
            "A compensação de um pagamento do lote mudou depois da quitação.",
          );
        }
        validos.push([parcela, movimento]);
      }
      for (const [parcela, movimento] of validos)
        await reverterBaixa(tx, ctx, parcela, movimento, motivo);
      for (const atual of contas) await auditarContaBaixa(tx, ctx, atual);
      await recalcularSaldos(tx, ctx, caixas);
    }
    const [feito] = await tx
      .update(lotePagamento)
      .set({
        desfeitoEm: ctx.agora,
        desfeitoPor: BigInt(ctx.usuario.id),
        atualizadoEm: ctx.agora,
        atualizadoPor: BigInt(ctx.usuario.id),
      })
      .where(filtroLote(escritorioId, id))
      .returning();
    await registrarAuditoria(tx, ctx, {
      entidade: "lote_pagamento",
      entidadeId: lote.id,
      acao: "estornar",
      antes: lote,
      depois: { ...feito, motivo },
    });
    return feito;
  });
}

export async function obterPreviaQuitacaoEmLote(ctx: Contexto, dados: Tela) {
  const escritorioId = BigInt(ctx.escritorioId);
  const ids = selecionarIds(dados.contasIds);
  return ctx.db.transaction(async (tx) => {
    const contas = await selecionarContas(tx, escritorioId, ids, false);
    validarContas(contas, await obterTipoConta(tx, escritorioId, dados.tipo));
    const parcelas = await selecionarProximas(tx, escritorioId, ids);
    const comAberta = new Set(parcelas.map((p) => p.contaId));
    const caixas = new Set(
      contas.filter((c) => comAberta.has(c.id)).map((c) => c.contaCaixaId),
    );
    const tipos = new Set(parcelas.map((p) => p.tipoPagamentoId));
    const pagamentos = await tx
      .select()
      .from(tipoPagamento)
      .where(
        and(
          eq(tipoPagamento.escritorioId, escritorioId),
          eq(tipoPagamento.ativo, true),
          isNull(tipoPagamento.excluidoEm),
        ),
      );
    const padrao =
      tipos.size === 1
        ? pagamentos.find((p) => tipos.has(p.id) && p.codigo !== "cheque")
        : null;
    return {
      quantidade: parcelas.length,
      total: parcelas
        .reduce((total, p) => total.plus(valorDevido(p)), zero)
        .toString(),
      contaCaixaId: caixas.size === 1 ? [...caixas][0] : null,
      tipoPagamentoId:
        padrao?.id ??
        pagamentos.find((p) => p.codigo === "transferencia")?.id ??
        null,
      dataBaixa: hojeFinanceiro(ctx.agora),
    };
  });
}

function resumirMovimentos(linhas: Movimento[]) {
  const compensadas = linhas.filter((m) => m.compensado).length;
  const todas = linhas.length > 0 && compensadas === linhas.length;
  return {
    quantidade: linhas.length,
    entradaValor: somarValores(linhas.map((m) => m.entradaValor)).toString(),
    saidaValor: somarValores(linhas.map((m) => m.saidaValor)).toString(),
    situacao: todas
      ? ("S" as const)
      : compensadas
        ? ("P" as const)
        : ("N" as const),
    dataCompensacao: todas
      ? (linhas
          .flatMap((m) => m.dataCompensacao ?? [])
          .sort()
          .at(-1) ?? null)
      : null,
  };
}

export function agruparMovimentosDeLote(
  movimentos: Movimento[],
  lotes: Pick<Lote, "id" | "historico">[],
) {
  const porLote = new Map<bigint, Movimento[]>();
  const historicos = new Map(lotes.map((l) => [l.id, l.historico]));
  const avulsos: Movimento[][] = [];
  for (const movimento of movimentos) {
    const id = movimento.lotePagamentoId;
    if (id === null) {
      avulsos.push([movimento]);
      continue;
    }
    const grupo = porLote.get(id);
    if (grupo) grupo.push(movimento);
    else porLote.set(id, [movimento]);
  }
  const linhas = [...avulsos, ...porLote.values()].map((grupo) => {
    const representante = grupo.reduce((menor, m) =>
      m.id < menor.id ? m : menor,
    );
    const id = representante.lotePagamentoId;
    const texto = id === null ? null : historicos.get(id);
    return {
      ...representante,
      ...resumirMovimentos(grupo),
      historico:
        id === null
          ? representante.historico
          : "LOTE Nº " + id + (texto ? " - " + texto : ""),
    };
  });
  return linhas.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export async function obterLoteExtrato(
  ctx: Contexto,
  id: bigint,
  pessoaId?: bigint,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const [lote] = await ctx.db
    .select()
    .from(lotePagamento)
    .where(filtroLote(escritorioId, id));
  if (!lote)
    throw new ErroNegocio("lote_nao_encontrado", "Lote não encontrado.", 404);
  const todas = await ctx.db
    .select({
      movimento: extrato,
      contaId: conta.id,
      pessoaId: conta.pessoaId,
      pessoa: pessoa.nome,
      parcela: lancamento.parcela,
    })
    .from(lotePagamentoItem)
    .innerJoin(
      extrato,
      and(
        eq(extrato.escritorioId, escritorioId),
        eq(extrato.id, lotePagamentoItem.extratoId),
      ),
    )
    .innerJoin(
      lancamento,
      and(
        eq(lancamento.escritorioId, escritorioId),
        eq(lancamento.id, lotePagamentoItem.lancamentoId),
      ),
    )
    .innerJoin(
      conta,
      and(
        eq(conta.escritorioId, escritorioId),
        eq(conta.id, lancamento.contaId),
      ),
    )
    .innerJoin(
      pessoa,
      and(eq(pessoa.escritorioId, escritorioId), eq(pessoa.id, conta.pessoaId)),
    )
    .where(
      and(
        eq(lotePagamentoItem.escritorioId, escritorioId),
        eq(lotePagamentoItem.lotePagamentoId, id),
      ),
    )
    .orderBy(asc(extrato.id));
  const linhas =
    pessoaId === undefined
      ? todas
      : todas.filter((linha) => linha.pessoaId === pessoaId);
  const itensHistoricos =
    pessoaId === undefined
      ? await ctx.db
          .select({
            id: lotePagamentoItemHistorico.id,
            lancamentoId: lotePagamentoItemHistorico.lancamentoId,
            extratoId: lotePagamentoItemHistorico.extratoId,
            valor: lotePagamentoItemHistorico.valor,
          })
          .from(lotePagamentoItemHistorico)
          .where(
            and(
              eq(lotePagamentoItemHistorico.escritorioId, escritorioId),
              eq(lotePagamentoItemHistorico.lotePagamentoId, id),
            ),
          )
          .orderBy(asc(lotePagamentoItemHistorico.id))
      : [];
  return {
    lote,
    linhas,
    itensHistoricos,
    resumo: resumirMovimentos(todas.map((linha) => linha.movimento)),
  };
}

export type LoteExtratoView = Awaited<ReturnType<typeof obterLoteExtrato>>;
