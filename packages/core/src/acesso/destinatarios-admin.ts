import type { Banco } from "@curciol/db";
import {
  escritorio,
  grupo,
  usuario,
  usuarioEscritorio,
  usuarioGrupo,
} from "@curciol/db/schema";
import { and, asc, eq, isNull } from "drizzle-orm";

export async function buscarDestinatariosAdmin(db: Banco, escritorioId?: bigint) {
  const linhas = await db
    .select({ escritorioId: escritorio.id, usuarioId: usuario.id })
    .from(usuarioGrupo)
    .innerJoin(grupo, eq(grupo.id, usuarioGrupo.grupoId))
    .innerJoin(usuario, eq(usuario.id, usuarioGrupo.usuarioId))
    .innerJoin(usuarioEscritorio, eq(usuarioEscritorio.usuarioId, usuario.id))
    .innerJoin(escritorio, eq(escritorio.id, usuarioEscritorio.escritorioId))
    .where(
      and(
        eq(grupo.codigo, "admin"),
        eq(usuario.ativo, true),
        isNull(escritorio.excluidoEm),
        escritorioId === undefined ? undefined : eq(escritorio.id, escritorioId),
      ),
    )
    .orderBy(asc(escritorio.id), asc(usuario.id));
  const porEscritorio = new Map<number, number[]>();
  for (const { escritorioId, usuarioId } of linhas) {
    const id = Number(escritorioId);
    const usuarios = porEscritorio.get(id) ?? [];
    usuarios.push(Number(usuarioId));
    porEscritorio.set(id, usuarios);
  }
  return [...porEscritorio].map(([escritorioId, usuarioIds]) => ({
    escritorioId,
    usuarioIds,
  }));
}
