import {
  grupo,
  grupoPrograma,
  programa,
  usuario,
  usuarioEscritorio,
  usuarioGrupo,
  usuarioPrograma,
} from "@curciol/db/schema";
import type { OperacaoAdministracao } from "@curciol/shared/administracao";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, asc, eq, inArray } from "drizzle-orm";
import { registrarAuditoria } from "../auditoria.ts";
import { exigir } from "../autorizacao.ts";
import type { Contexto } from "../contexto.ts";
import {
  alterarGruposUsuario,
  alterarPermissoesGrupo,
  alterarPermissoesUsuario,
  exigirAlteracaoUsuario,
} from "./permissoes.service.ts";
import { solicitarRedefinicao } from "./redefinicao.service.ts";
import {
  definirNovaSenha,
  hashSenha,
  validarNovaSenha,
} from "./senha.service.ts";
import {
  listarEscritoriosDoUsuario,
  revogarSessoesUsuario,
} from "./sessao.service.ts";
import { revogarTokens } from "./token.service.ts";

const camposUsuario = {
  id: usuario.id,
  nome: usuario.nome,
  login: usuario.login,
  email: usuario.email,
  ativo: usuario.ativo,
  totpAtivo: usuario.totpAtivo,
};
const inexistente = () =>
  new ErroNegocio(
    "usuario_nao_encontrado",
    "Usuário não encontrado neste escritório",
    404,
  );
const semPermissao = () =>
  new ErroNegocio(
    "sem_permissao",
    "Você não tem permissão para esta operação",
    403,
  );

function ajusteUnicidade(e: unknown): never {
  const causa = e instanceof Error ? e.cause : undefined;
  if (
    causa &&
    typeof causa === "object" &&
    "code" in causa &&
    causa.code === "23505"
  )
    throw new ErroNegocio(
      "cadastro_duplicado",
      "O login ou e-mail já está cadastrado",
      409,
    );
  throw e;
}

export async function lerPerfil(ctx: Contexto) {
  const [registro] = await ctx.db
    .select(camposUsuario)
    .from(usuario)
    .where(eq(usuario.id, BigInt(ctx.usuario.id)));
  if (!registro) throw inexistente();
  return registro;
}

export async function editarPerfil(
  ctx: Contexto,
  dados: { nome: string; email: string },
) {
  try {
    await ctx.db.transaction(async (tx) => {
      const id = BigInt(ctx.usuario.id);
      const [antes] = await tx
        .select(camposUsuario)
        .from(usuario)
        .where(eq(usuario.id, id))
        .for("update");
      if (!antes) throw inexistente();
      const [depois] = await tx
        .update(usuario)
        .set({
          nome: dados.nome,
          email: dados.email || null,
          atualizadoEm: ctx.agora,
          atualizadoPor: id,
        })
        .where(eq(usuario.id, id))
        .returning(camposUsuario);
      await registrarAuditoria(tx, ctx, {
        entidade: "usuario",
        entidadeId: id,
        acao: "alterar",
        antes,
        depois,
      });
    });
  } catch (e) {
    ajusteUnicidade(e);
  }
}

export async function usuarioDoEscritorio(ctx: Contexto, id: bigint) {
  const [conta] = await ctx.db
    .select(camposUsuario)
    .from(usuario)
    .innerJoin(usuarioEscritorio, eq(usuarioEscritorio.usuarioId, usuario.id))
    .where(
      and(
        eq(usuario.id, id),
        eq(usuarioEscritorio.escritorioId, BigInt(ctx.escritorioId)),
      ),
    );
  if (!conta) throw inexistente();
  return conta;
}

export async function opcoesAdministracao(
  ctx: Contexto,
  secao: "usuarios" | "grupos",
  id?: number,
) {
  if (secao === "grupos" && !ctx.usuario.isAdmin) throw semPermissao();
  exigir(ctx, secao === "grupos" ? "admin-grupos:ver" : "admin-usuarios:ver");
  if (secao === "usuarios" && id) await exigirAlteracaoUsuario(ctx, id);
  const escritorios =
    secao === "usuarios"
      ? await listarEscritoriosDoUsuario(ctx.db, BigInt(ctx.usuario.id))
      : [];
  const grupos =
    secao === "usuarios"
      ? await ctx.db
          .select({ id: grupo.id, nome: grupo.nome })
          .from(grupo)
          .orderBy(asc(grupo.nome))
      : [];
  const programas = await ctx.db
    .select()
    .from(programa)
    .orderBy(asc(programa.modulo), asc(programa.nome));
  if (!id) return { escritorios, grupos, programas };
  if (secao === "grupos") {
    const [registro] = await ctx.db
      .select()
      .from(grupo)
      .where(eq(grupo.id, BigInt(id)));
    if (!registro)
      throw new ErroNegocio(
        "grupo_nao_encontrado",
        "Grupo não encontrado",
        404,
      );
    return {
      escritorios,
      grupos,
      programas,
      registro,
      permissoes: await ctx.db
        .select()
        .from(grupoPrograma)
        .where(eq(grupoPrograma.grupoId, BigInt(id))),
    };
  }
  const registro = await usuarioDoEscritorio(ctx, BigInt(id));
  const ids = escritorios.map((o) => o.id);
  const unidades = ids.length
    ? await ctx.db
        .select({
          id: usuarioEscritorio.escritorioId,
          padrao: usuarioEscritorio.padrao,
        })
        .from(usuarioEscritorio)
        .where(
          and(
            eq(usuarioEscritorio.usuarioId, BigInt(id)),
            inArray(usuarioEscritorio.escritorioId, ids),
          ),
        )
    : [];
  const papeis = await ctx.db
    .select({ id: usuarioGrupo.grupoId })
    .from(usuarioGrupo)
    .where(eq(usuarioGrupo.usuarioId, BigInt(id)));
  const permissoes = await ctx.db
    .select()
    .from(usuarioPrograma)
    .where(eq(usuarioPrograma.usuarioId, BigInt(id)));
  return {
    escritorios,
    grupos,
    programas,
    registro,
    unidades,
    papeis,
    permissoes,
  };
}

type SalvarUsuario = Extract<OperacaoAdministracao, { operacao: "usuario" }>;
type SalvarGrupo = Extract<OperacaoAdministracao, { operacao: "grupo" }>;
const acoes = (entradas: SalvarGrupo["permissoes"]) =>
  entradas.map(({ programaId, acoes }) => ({
    programaId: BigInt(programaId),
    acoes,
  }));

export async function salvarUsuario(ctx: Contexto, dados: SalvarUsuario) {
  exigir(ctx, dados.id ? "admin-usuarios:editar" : "admin-usuarios:criar");
  if (dados.id) await exigirAlteracaoUsuario(ctx, dados.id);
  if (!dados.id && !ctx.usuario.isAdmin) throw semPermissao();
  const proprio = ctx.usuario.id === dados.id;
  if (!dados.id || dados.senha) validarNovaSenha(dados.senha);
  if (proprio && dados.senha) throw semPermissao();
  try {
    return await ctx.db.transaction(async (tx) => {
      const ator = BigInt(ctx.usuario.id);
      const office = BigInt(ctx.escritorioId);
      const valores = {
        nome: dados.nome,
        login: dados.login,
        email: dados.email || null,
        atualizadoEm: ctx.agora,
        atualizadoPor: ator,
      };
      let id: bigint;
      let antes: unknown;
      if (dados.id) {
        id = BigInt(dados.id);
        await exigirAlteracaoUsuario(ctx, id, tx);
        const [atual] = await tx
          .select(camposUsuario)
          .from(usuario)
          .innerJoin(
            usuarioEscritorio,
            eq(usuarioEscritorio.usuarioId, usuario.id),
          )
          .where(
            and(eq(usuario.id, id), eq(usuarioEscritorio.escritorioId, office)),
          )
          .for("update", { of: usuario });
        if (!atual) throw inexistente();
        antes = atual;
        await tx.update(usuario).set(valores).where(eq(usuario.id, id));
        if (dados.senha) await definirNovaSenha(tx, id, dados.senha, ctx.agora);
      } else {
        const [novo] = await tx
          .insert(usuario)
          .values({
            ...valores,
            senhaHash: await hashSenha(dados.senha),
            criadoPor: ator,
            criadoEm: ctx.agora,
          })
          .returning({ id: usuario.id });
        id = novo.id;
        await tx
          .insert(usuarioEscritorio)
          .values({ usuarioId: id, escritorioId: office });
      }

      if (ctx.usuario.isAdmin && !proprio) {
        const permitidos = (await listarEscritoriosDoUsuario(tx, ator)).map(
          (o) => o.id,
        );
        const escolhidos = [...new Set(dados.escritorios.map(BigInt))];
        if (
          !escolhidos.includes(office) ||
          escolhidos.some((u) => !permitidos.includes(u)) ||
          (dados.escritorioPadrao !== undefined &&
            !escolhidos.includes(BigInt(dados.escritorioPadrao)))
        )
          throw new ErroNegocio(
            "escritorio_sem_vinculo",
            "Mantenha o escritório ativo no cadastro e selecione apenas escritórios disponíveis",
            403,
          );
        await alterarGruposUsuario(ctx, id, dados.grupos, tx);
        await alterarPermissoesUsuario(ctx, id, acoes(dados.permissoes), tx);
        await tx.delete(usuarioEscritorio).where(
          and(
            eq(usuarioEscritorio.usuarioId, id),
            inArray(
              usuarioEscritorio.escritorioId,
              permitidos.filter((u) => !escolhidos.includes(u)),
            ),
          ),
        );
        await tx
          .insert(usuarioEscritorio)
          .values(
            escolhidos.map((escritorioId) => ({ usuarioId: id, escritorioId })),
          )
          .onConflictDoNothing();
        if (dados.escritorioPadrao !== undefined) {
          const [padraoAtual] = await tx
            .select({ id: usuarioEscritorio.escritorioId })
            .from(usuarioEscritorio)
            .where(
              and(
                eq(usuarioEscritorio.usuarioId, id),
                eq(usuarioEscritorio.padrao, true),
              ),
            );
          if (padraoAtual && !permitidos.includes(padraoAtual.id))
            throw semPermissao();
          await tx
            .update(usuarioEscritorio)
            .set({ padrao: false })
            .where(
              and(
                eq(usuarioEscritorio.usuarioId, id),
                eq(usuarioEscritorio.padrao, true),
              ),
            );
          await tx
            .update(usuarioEscritorio)
            .set({ padrao: true })
            .where(
              and(
                eq(usuarioEscritorio.usuarioId, id),
                eq(
                  usuarioEscritorio.escritorioId,
                  BigInt(dados.escritorioPadrao),
                ),
              ),
            );
        }
      }
      await registrarAuditoria(tx, ctx, {
        entidade: "usuario",
        entidadeId: id,
        acao: dados.id ? "alterar" : "criar",
        antes,
        depois: valores,
      });
      return { id };
    });
  } catch (e) {
    ajusteUnicidade(e);
  }
}

export async function salvarGrupo(ctx: Contexto, dados: SalvarGrupo) {
  if (!ctx.usuario.isAdmin) throw semPermissao();
  return ctx.db.transaction(async (tx) => {
    const valores = { nome: dados.nome, descricao: dados.descricao || null };
    const id = dados.id ? BigInt(dados.id) : null;
    const [antes] = id
      ? await tx.select().from(grupo).where(eq(grupo.id, id)).for("update")
      : [];
    if (id && !antes)
      throw new ErroNegocio(
        "grupo_nao_encontrado",
        "Grupo não encontrado",
        404,
      );
    const [registro] = id
      ? await tx.update(grupo).set(valores).where(eq(grupo.id, id)).returning()
      : await tx.insert(grupo).values(valores).returning();
    await alterarPermissoesGrupo(ctx, registro.id, acoes(dados.permissoes), tx);
    await registrarAuditoria(tx, ctx, {
      entidade: "grupo",
      entidadeId: registro.id,
      acao: id ? "alterar" : "criar",
      antes,
      depois: registro,
    });
    return { id: registro.id };
  });
}

type AcaoUsuario = Extract<
  OperacaoAdministracao,
  { operacao: "estado_usuario" | "redefinir_usuario" | "desativar_totp" }
>;
export async function executarAcaoUsuario(ctx: Contexto, dados: AcaoUsuario) {
  await exigirAlteracaoUsuario(ctx, dados.id);
  if (
    ctx.usuario.id === dados.id ||
    (dados.operacao === "desativar_totp" && !ctx.usuario.isAdmin)
  )
    throw semPermissao();
  const id = BigInt(dados.id);
  if (dados.operacao === "redefinir_usuario") {
    const conta = await usuarioDoEscritorio(ctx, id);
    if (!conta.email)
      throw new ErroNegocio(
        "email_ausente",
        "Cadastre o e-mail do usuário primeiro",
        422,
      );
    await solicitarRedefinicao(ctx.db, conta.email, ctx.agora);
    return;
  }
  await ctx.db.transaction(async (tx) => {
    await exigirAlteracaoUsuario(ctx, id, tx);
    const [antes] = await tx
      .select(camposUsuario)
      .from(usuario)
      .innerJoin(usuarioEscritorio, eq(usuarioEscritorio.usuarioId, usuario.id))
      .where(
        and(
          eq(usuario.id, id),
          eq(usuarioEscritorio.escritorioId, BigInt(ctx.escritorioId)),
        ),
      )
      .for("update", { of: usuario });
    if (!antes) throw inexistente();
    const alteracao =
      dados.operacao === "estado_usuario"
        ? { ativo: dados.ativo }
        : { totpAtivo: false, totpSegredoCifrado: null, totpUltimoPasso: null };
    const [depois] = await tx
      .update(usuario)
      .set({
        ...alteracao,
        atualizadoEm: ctx.agora,
        atualizadoPor: BigInt(ctx.usuario.id),
      })
      .where(eq(usuario.id, id))
      .returning(camposUsuario);
    await revogarTokens(tx, id, ctx.agora);
    await revogarSessoesUsuario(tx, id, ctx.agora);
    await registrarAuditoria(tx, ctx, {
      entidade: "usuario",
      entidadeId: id,
      acao: "alterar",
      antes,
      depois,
    });
  });
}
