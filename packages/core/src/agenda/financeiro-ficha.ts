import { agendamentoFinanceiro } from "@curciol/db/schema";
import { and, eq, isNull } from "drizzle-orm";
import type { TransacaoFinanceira } from "../financeiro/conta.persistencia.ts";

export async function fichaAtiva(
  tx: TransacaoFinanceira,
  escritorioId: bigint,
  id: bigint,
) {
  const [ficha] = await tx
    .select()
    .from(agendamentoFinanceiro)
    .where(
      and(
        eq(agendamentoFinanceiro.escritorioId, escritorioId),
        eq(agendamentoFinanceiro.agendamentoId, id),
        isNull(agendamentoFinanceiro.excluidoEm),
      ),
    );
  return ficha;
}
