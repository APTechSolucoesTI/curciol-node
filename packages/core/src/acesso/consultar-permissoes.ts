import type { Banco } from "@curciol/db";
import {
  escritorio,
  grupoPrograma,
  programa,
  usuario,
  usuarioEscritorio,
  usuarioGrupo,
  usuarioPrograma,
} from "@curciol/db/schema";
import { and, eq, exists, isNull } from "drizzle-orm";
import type { TransacaoAcesso } from "./token.service.ts";

type BancoAcesso = Banco | TransacaoAcesso;

export async function carregarPermissoes(
  db: BancoAcesso,
  usuarioId: bigint | number,
  escritorioId: bigint | number,
): Promise<Set<string>> {
  const pessoa = BigInt(usuarioId);
  const office = BigInt(escritorioId);
  const vinculado = exists(
    db
      .select({ usuario: usuarioEscritorio.usuarioId })
      .from(usuarioEscritorio)
      .innerJoin(usuario, eq(usuario.id, usuarioEscritorio.usuarioId))
      .innerJoin(escritorio, eq(escritorio.id, usuarioEscritorio.escritorioId))
      .where(
        and(
          eq(usuarioEscritorio.usuarioId, pessoa),
          eq(usuarioEscritorio.escritorioId, office),
          eq(usuario.ativo, true),
          isNull(escritorio.excluidoEm),
        ),
      ),
  );
  const campos = { codigo: programa.codigo, disponiveis: programa.acoes };
  const concedidas = db
    .select({ ...campos, acoes: grupoPrograma.acoes })
    .from(grupoPrograma)
    .innerJoin(usuarioGrupo, eq(usuarioGrupo.grupoId, grupoPrograma.grupoId))
    .innerJoin(programa, eq(programa.id, grupoPrograma.programaId))
    .where(and(eq(usuarioGrupo.usuarioId, pessoa), vinculado))
    .unionAll(
      db
        .select({ ...campos, acoes: usuarioPrograma.acoes })
        .from(usuarioPrograma)
        .innerJoin(programa, eq(programa.id, usuarioPrograma.programaId))
        .where(and(eq(usuarioPrograma.usuarioId, pessoa), vinculado)),
    );
  const permissoes = new Set<string>();
  for (const { codigo, disponiveis, acoes } of await concedidas)
    for (const acao of acoes)
      if (disponiveis.includes(acao)) permissoes.add(codigo + ":" + acao);
  return permissoes;
}
