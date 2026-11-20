import { preferenciaLista } from "@curciol/db/schema";
import {
  preferenciaListaSchema,
  type PreferenciaLista,
} from "@curciol/shared/preferencias";
import { and, eq } from "drizzle-orm";
import type { Contexto } from "../contexto";

export async function lerPreferenciaLista(
  ctx: Contexto,
  listKey: string,
): Promise<PreferenciaLista | null> {
  const [registro] = await ctx.db
    .select({ config: preferenciaLista.config })
    .from(preferenciaLista)
    .where(
      and(
        eq(preferenciaLista.usuarioId, BigInt(ctx.usuario.id)),
        eq(preferenciaLista.listKey, listKey),
      ),
    )
    .limit(1);
  if (!registro) return null;
  return preferenciaListaSchema.safeParse(registro.config).data ?? null;
}

export async function salvarPreferenciaLista(
  ctx: Contexto,
  listKey: string,
  config: PreferenciaLista,
): Promise<void> {
  await ctx.db
    .insert(preferenciaLista)
    .values({ usuarioId: BigInt(ctx.usuario.id), listKey, config })
    .onConflictDoUpdate({
      target: [preferenciaLista.usuarioId, preferenciaLista.listKey],
      set: { config },
    });
}
