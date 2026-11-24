import {
  conta,
  levantamentoFinanceiro as ficha,
  requisicaoPagamentoCliente,
} from "@curciol/db/schema";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { Contexto } from "../contexto.ts";
import type {
  Conta,
  TransacaoFinanceira,
} from "../financeiro/conta.persistencia.ts";
import { aplicarQuitacao } from "../processos/requisicao-quitacao.ts";

export async function conferirFinanceiroLevantamento(
  tx: TransacaoFinanceira,
  escritorioId: bigint,
  pagamentosIds: bigint[],
) {
  if (!pagamentosIds.length) return [];
  return tx
    .select({
      pagamentoId: ficha.requisicaoPagamentoEtapa3Id,
      contaQuitada: sql<boolean>`coalesce(${conta.quitada}, false)`,
    })
    .from(ficha)
    .leftJoin(
      conta,
      and(
        eq(conta.escritorioId, escritorioId),
        eq(conta.id, ficha.contaReceberId),
      ),
    )
    .where(
      and(
        eq(ficha.escritorioId, escritorioId),
        inArray(ficha.requisicaoPagamentoEtapa3Id, pagamentosIds),
      ),
    );
}

export async function atualizarRequisicaoDaContaLevantamento(
  tx: TransacaoFinanceira,
  ctx: Contexto,
  recebivel: Conta,
) {
  const t = requisicaoPagamentoCliente;
  const [credor] = await tx
    .select({ credor: t })
    .from(ficha)
    .innerJoin(
      t,
      and(
        eq(t.escritorioId, recebivel.escritorioId),
        eq(t.id, ficha.requisicaoPagamentoClienteId),
      ),
    )
    .where(
      and(
        eq(ficha.escritorioId, recebivel.escritorioId),
        eq(ficha.contaReceberId, recebivel.id),
      ),
    )
    .for("update", { of: t });
  if (!credor) return false;
  await aplicarQuitacao(tx, ctx, credor.credor, {
    conferirFinanceiro: conferirFinanceiroLevantamento,
  });
  return true;
}
