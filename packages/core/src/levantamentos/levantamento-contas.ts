import {
  conta,
  contaProfissional,
  extrato,
  lancamento,
  lancamentoProfissional,
  lancamentoProfissionalAjuste,
  lotePagamentoItem,
} from "@curciol/db/schema";
import { Money } from "@curciol/shared/money";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { registrarAuditoria } from "../auditoria.ts";
import type { Contexto } from "../contexto.ts";
import {
  filtroConta,
  type TransacaoFinanceira,
} from "../financeiro/conta.persistencia.ts";
import type { Parcela } from "../financeiro/conta.regras.ts";

export function carimbo(ctx: Contexto) {
  return {
    escritorioId: BigInt(ctx.escritorioId),
    criadoPor: BigInt(ctx.usuario.id),
    criadoEm: ctx.agora,
  };
}

export async function criarContaComParcela(
  tx: TransacaoFinanceira,
  ctx: Contexto,
  dados: Omit<typeof conta.$inferInsert, "escritorioId">,
  tipoPagamentoId: bigint,
  vencimento: string,
) {
  const [nova] = await tx
    .insert(conta)
    .values({
      ...dados,
      ...carimbo(ctx),
      tipoLancamento: "simples",
      totalParcelas: 1,
      proximoVencimentoLancamento: vencimento,
    })
    .returning();
  const [parcela] = await tx
    .insert(lancamento)
    .values({
      ...carimbo(ctx),
      contaId: nova.id,
      tipoPagamentoId,
      dtVencimento: vencimento,
      valor: nova.totalConta,
      valorTotal: nova.totalConta,
    })
    .returning();
  await registrarAuditoria(tx, ctx, {
    entidade: "conta",
    entidadeId: nova.id,
    acao: "criar",
    depois: nova,
  });
  return { conta: nova, parcela };
}

export async function contaTemPagamento(
  tx: TransacaoFinanceira,
  escritorioId: bigint,
  parcelas: Parcela[],
) {
  if (!parcelas.length) return false;
  if (
    parcelas.some(
      (parcela) =>
        parcela.dtPagamento !== null ||
        parcela.extratoId !== null ||
        (parcela.saldo !== null &&
          !Money.of(parcela.saldo).equals(parcela.valor)),
    )
  )
    return true;
  const [movimento] = await tx
    .select({ id: extrato.id })
    .from(extrato)
    .where(
      and(
        eq(extrato.escritorioId, escritorioId),
        inArray(
          extrato.lancamentoId,
          parcelas.map(({ id }) => id),
        ),
        isNull(extrato.canceladoEm),
        isNull(extrato.estornoDeId),
      ),
    )
    .limit(1);
  return Boolean(movimento);
}

export async function excluirContaGerada(
  tx: TransacaoFinanceira,
  ctx: Contexto,
  contaGerada: typeof conta.$inferSelect,
  parcelas: Parcela[],
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const ids = parcelas.map(({ id }) => id);
  if (ids.length) {
    const [historicoEmLote] = await tx
      .select({ id: lotePagamentoItem.id })
      .from(lotePagamentoItem)
      .where(
        and(
          eq(lotePagamentoItem.escritorioId, escritorioId),
          inArray(lotePagamentoItem.lancamentoId, ids),
        ),
      )
      .limit(1);
    if (historicoEmLote) {
      const cancelamento = {
        canceladoEm: ctx.agora,
        atualizadoEm: ctx.agora,
        atualizadoPor: BigInt(ctx.usuario.id),
      };
      await tx
        .update(lancamento)
        .set(cancelamento)
        .where(
          and(
            eq(lancamento.escritorioId, escritorioId),
            inArray(lancamento.id, ids),
          ),
        );
      const [cancelada] = await tx
        .update(conta)
        .set({ ...cancelamento, contaOrigemId: null })
        .where(filtroConta(escritorioId, contaGerada.id))
        .returning();
      await registrarAuditoria(tx, ctx, {
        entidade: "conta",
        entidadeId: contaGerada.id,
        acao: "alterar",
        antes: contaGerada,
        depois: cancelada,
      });
      return;
    }
    await tx
      .update(extrato)
      .set({ lancamentoId: null })
      .where(
        and(
          eq(extrato.escritorioId, escritorioId),
          inArray(extrato.lancamentoId, ids),
        ),
      );
    const rateios = tx
      .select({ id: lancamentoProfissional.id })
      .from(lancamentoProfissional)
      .where(
        and(
          eq(lancamentoProfissional.escritorioId, escritorioId),
          inArray(lancamentoProfissional.lancamentoId, ids),
        ),
      );
    await tx
      .delete(lancamentoProfissionalAjuste)
      .where(
        and(
          eq(lancamentoProfissionalAjuste.escritorioId, escritorioId),
          inArray(
            lancamentoProfissionalAjuste.lancamentoProfissionalId,
            rateios,
          ),
        ),
      );
    await tx
      .delete(lancamentoProfissional)
      .where(
        and(
          eq(lancamentoProfissional.escritorioId, escritorioId),
          inArray(lancamentoProfissional.lancamentoId, ids),
        ),
      );
    await tx
      .delete(lancamento)
      .where(
        and(
          eq(lancamento.escritorioId, escritorioId),
          inArray(lancamento.id, ids),
        ),
      );
  }
  await tx
    .delete(contaProfissional)
    .where(
      and(
        eq(contaProfissional.escritorioId, escritorioId),
        eq(contaProfissional.contaId, contaGerada.id),
      ),
    );
  await tx.delete(conta).where(filtroConta(escritorioId, contaGerada.id));
  await registrarAuditoria(tx, ctx, {
    entidade: "conta",
    entidadeId: contaGerada.id,
    acao: "excluir",
    antes: contaGerada,
  });
}
