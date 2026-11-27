import { preferenciaSistema } from "@curciol/db/schema";
import { and, eq } from "drizzle-orm";
import type { Contexto } from "../contexto.ts";

type Preferencia = Pick<
  typeof preferenciaSistema.$inferSelect,
  "zoom" | "menuFixado"
>;
const campos = {
  zoom: preferenciaSistema.zoom,
  menuFixado: preferenciaSistema.menuFixado,
};
type UsuarioNoEscritorio = Pick<Contexto, "db" | "usuario" | "escritorioId">;

export async function lerPreferenciaSistema(
  ctx: UsuarioNoEscritorio,
): Promise<Preferencia> {
  const escritorioId = BigInt(ctx.escritorioId);
  const usuarioId = BigInt(ctx.usuario.id);
  const [item] = await ctx.db
    .select(campos)
    .from(preferenciaSistema)
    .where(
      and(
        eq(preferenciaSistema.escritorioId, escritorioId),
        eq(preferenciaSistema.usuarioId, usuarioId),
      ),
    );
  if (item) return item;
  await ctx.db
    .insert(preferenciaSistema)
    .values({ escritorioId, usuarioId, criadoPor: usuarioId })
    .onConflictDoNothing();
  const [atual] = await ctx.db
    .select(campos)
    .from(preferenciaSistema)
    .where(
      and(
        eq(preferenciaSistema.escritorioId, escritorioId),
        eq(preferenciaSistema.usuarioId, usuarioId),
      ),
    );
  return atual;
}

export async function salvarPreferenciaSistema(
  ctx: Contexto,
  entrada: Preferencia,
) {
  const usuarioId = BigInt(ctx.usuario.id);
  const [item] = await ctx.db
    .insert(preferenciaSistema)
    .values({
      ...entrada,
      escritorioId: BigInt(ctx.escritorioId),
      usuarioId,
      criadoPor: usuarioId,
      criadoEm: ctx.agora,
    })
    .onConflictDoUpdate({
      target: [preferenciaSistema.escritorioId, preferenciaSistema.usuarioId],
      set: { ...entrada, atualizadoPor: usuarioId, atualizadoEm: ctx.agora },
    })
    .returning(campos);
  return item;
}
