import type { Banco } from "@curciol/db";
import {
  grupo,
  grupoPrograma,
  programa,
  usuario,
  usuarioEscritorio,
  usuarioGrupo,
  usuarioPrograma,
} from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, eq, inArray } from "drizzle-orm";
import { registrarAuditoria } from "../auditoria.ts";
import { exigir } from "../autorizacao.ts";
import type { Contexto } from "../contexto.ts";
import { revogarSessoesUsuario } from "./sessao.service.ts";
import { revogarTokens, type TransacaoAcesso } from "./token.service.ts";

type AcoesPrograma = { programaId: bigint; acoes: string[] };
type BancoAcesso = Banco | TransacaoAcesso;

export { carregarPermissoes } from "./consultar-permissoes.ts";

function exigirAdmin(ctx: Contexto) {
  if (!ctx.usuario.isAdmin)
    throw new ErroNegocio(
      "sem_permissao",
      "Somente um administrador pode editar permissões",
      403,
    );
}

async function alvoDoEscritorio(
  db: BancoAcesso,
  ctx: Contexto,
  alvo: bigint,
  bloquear = false,
) {
  const consulta = db
    .select({ id: usuario.id })
    .from(usuario)
    .innerJoin(usuarioEscritorio, eq(usuarioEscritorio.usuarioId, usuario.id))
    .where(
      and(
        eq(usuario.id, alvo),
        eq(usuarioEscritorio.escritorioId, BigInt(ctx.escritorioId)),
      ),
    );
  const [conta] = await (bloquear
    ? consulta.for("update", { of: usuario })
    : consulta);
  if (!conta)
    throw new ErroNegocio(
      "usuario_nao_encontrado",
      "Usuário não encontrado neste escritório",
      404,
    );
}

export async function exigirAlteracaoUsuario(
  ctx: Contexto,
  alvo: bigint | number,
  transacao?: TransacaoAcesso,
): Promise<void> {
  exigir(ctx, "admin-usuarios:editar");
  const id = BigInt(alvo);
  const db = transacao ?? ctx.db;
  await alvoDoEscritorio(db, ctx, id, Boolean(transacao));
  if (ctx.usuario.isAdmin) return;
  const [admin] = await db
    .select({ id: grupo.id })
    .from(usuarioGrupo)
    .innerJoin(grupo, eq(grupo.id, usuarioGrupo.grupoId))
    .where(and(eq(usuarioGrupo.usuarioId, id), eq(grupo.codigo, "admin")));
  if (admin)
    throw new ErroNegocio(
      "conta_admin",
      "Somente um administrador pode alterar uma conta de administrador",
      403,
    );
}

function exigirOutroUsuario(ctx: Contexto, id: bigint) {
  exigirAdmin(ctx);
  if (id === BigInt(ctx.usuario.id))
    throw new ErroNegocio(
      "permissao_propria",
      "Você não pode alterar as próprias permissões",
      403,
    );
}

async function validarAcoes(tx: TransacaoAcesso, entradas: AcoesPrograma[]) {
  const ids = entradas.map(({ programaId }) => programaId);
  if (new Set(ids).size !== ids.length)
    throw new ErroNegocio(
      "programas_repetidos",
      "Informe cada programa uma única vez",
      400,
    );
  if (!entradas.length) return [];
  const disponiveis = await tx
    .select()
    .from(programa)
    .where(inArray(programa.id, ids));
  const porPrograma = new Map(
    disponiveis.map(({ id, acoes }) => [id, new Set(acoes)]),
  );
  const registros: AcoesPrograma[] = [];
  for (const entrada of entradas) {
    const acoes = [...new Set(entrada.acoes)];
    const permitidas = porPrograma.get(entrada.programaId);
    if (!permitidas || !acoes.every((acao) => permitidas.has(acao)))
      throw new ErroNegocio(
        "acao_invalida",
        "Ação indisponível para este programa",
        400,
      );
    if (acoes.length) registros.push({ ...entrada, acoes });
  }
  return registros;
}

export async function alterarPermissoesGrupo(
  ctx: Contexto,
  alvo: bigint | number,
  entradas: AcoesPrograma[],
  transacao?: TransacaoAcesso,
): Promise<void> {
  exigirAdmin(ctx);
  const id = BigInt(alvo);
  const gravar = async (tx: TransacaoAcesso) => {
    const [registro] = await tx
      .select({ id: grupo.id })
      .from(grupo)
      .where(eq(grupo.id, id))
      .for("update");
    if (!registro)
      throw new ErroNegocio(
        "grupo_nao_encontrado",
        "Grupo não encontrado",
        404,
      );
    const proximas = await validarAcoes(tx, entradas);
    const anteriores = await tx
      .delete(grupoPrograma)
      .where(eq(grupoPrograma.grupoId, id))
      .returning();
    if (proximas.length)
      await tx.insert(grupoPrograma).values(
        proximas.map(({ programaId, acoes }) => ({
          grupoId: id,
          programaId,
          acoes,
        })),
      );
    await registrarAuditoria(tx, ctx, {
      entidade: "grupo_programa",
      entidadeId: id,
      acao: "alterar",
      antes: anteriores,
      depois: proximas,
    });
  };
  if (transacao) await gravar(transacao);
  else await ctx.db.transaction(gravar);
}

export async function alterarGruposUsuario(
  ctx: Contexto,
  alvo: bigint | number,
  grupos: (bigint | number)[],
  transacao?: TransacaoAcesso,
): Promise<void> {
  const id = BigInt(alvo);
  exigirOutroUsuario(ctx, id);
  const ids = [...new Set(grupos.map(BigInt))];
  const gravar = async (tx: TransacaoAcesso) => {
    await alvoDoEscritorio(tx, ctx, id, true);
    const anteriores = await tx
      .select({ grupoId: usuarioGrupo.grupoId })
      .from(usuarioGrupo)
      .where(eq(usuarioGrupo.usuarioId, id));
    if (
      ids.length === anteriores.length &&
      anteriores.every(({ grupoId }) => ids.includes(grupoId))
    )
      return;
    if (ids.length) {
      const disponiveis = await tx
        .select({ id: grupo.id })
        .from(grupo)
        .where(inArray(grupo.id, ids));
      if (disponiveis.length !== ids.length)
        throw new ErroNegocio(
          "grupo_nao_encontrado",
          "Grupo não encontrado",
          404,
        );
    }
    await tx.delete(usuarioGrupo).where(eq(usuarioGrupo.usuarioId, id));
    if (ids.length)
      await tx
        .insert(usuarioGrupo)
        .values(ids.map((grupoId) => ({ usuarioId: id, grupoId })));
    await revogarTokens(tx, id, ctx.agora, ["configurar_totp"]);
    await revogarSessoesUsuario(tx, id, ctx.agora);
    await registrarAuditoria(tx, ctx, {
      entidade: "usuario_grupo",
      entidadeId: id,
      acao: "alterar",
      antes: anteriores,
      depois: ids,
    });
  };
  if (transacao) await gravar(transacao);
  else await ctx.db.transaction(gravar);
}

export async function alterarPermissoesUsuario(
  ctx: Contexto,
  alvo: bigint | number,
  entradas: AcoesPrograma[],
  transacao?: TransacaoAcesso,
): Promise<void> {
  const id = BigInt(alvo);
  exigirOutroUsuario(ctx, id);
  const gravar = async (tx: TransacaoAcesso) => {
    await alvoDoEscritorio(tx, ctx, id, true);
    const proximas = await validarAcoes(tx, entradas);
    const anteriores = await tx
      .delete(usuarioPrograma)
      .where(eq(usuarioPrograma.usuarioId, id))
      .returning();
    if (proximas.length)
      await tx.insert(usuarioPrograma).values(
        proximas.map(({ programaId, acoes }) => ({
          usuarioId: id,
          programaId,
          acoes,
        })),
      );
    await registrarAuditoria(tx, ctx, {
      entidade: "usuario_programa",
      entidadeId: id,
      acao: "alterar",
      antes: anteriores,
      depois: proximas,
    });
  };
  if (transacao) await gravar(transacao);
  else await ctx.db.transaction(gravar);
}
