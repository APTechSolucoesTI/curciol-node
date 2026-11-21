import { grupo, usuarioEscritorio, usuarioGrupo } from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, eq } from "drizzle-orm";
import { exigir } from "../autorizacao.ts";
import type { Contexto } from "../contexto.ts";
import type { TransacaoFinanceira } from "./conta.persistencia.ts";

type AcaoSensivel = "desquitar" | "excluir" | "descompensar";

export async function exigirAcaoFinanceira(
  tx: TransacaoFinanceira,
  ctx: Contexto,
  acao: AcaoSensivel,
) {
  exigir(ctx, "financeiro:" + acao);
  if (ctx.usuario.isAdmin || ctx.usuario.isSocio) return;
  const [habilitado] = await tx
    .select({ grupoId: grupo.id })
    .from(usuarioEscritorio)
    .innerJoin(
      usuarioGrupo,
      eq(usuarioGrupo.usuarioId, usuarioEscritorio.usuarioId),
    )
    .innerJoin(grupo, eq(grupo.id, usuarioGrupo.grupoId))
    .where(
      and(
        eq(usuarioEscritorio.escritorioId, BigInt(ctx.escritorioId)),
        eq(usuarioEscritorio.usuarioId, BigInt(ctx.usuario.id)),
        eq(grupo.codigo, "financeiro"),
      ),
    );
  if (!habilitado) {
    throw new ErroNegocio(
      "sem_permissao",
      "Você não tem permissão para esta ação",
      403,
    );
  }
}
