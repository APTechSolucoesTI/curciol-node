import type { Banco } from "@curciol/db";
import {
  apchatUsuario,
  escritorio,
  usuario,
  usuarioEscritorio,
} from "@curciol/db/schema";
import type { ApchatBanco, LinhaApchat } from "@curciol/integrations/apchat";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, asc, eq, isNotNull, isNull } from "drizzle-orm";
import { registrarAuditoria } from "../auditoria.ts";
import type { Contexto } from "../contexto.ts";
import { idApchat, opcaoApchatLigada } from "./apchat-visibilidade.service.ts";

const vinculos = apchatUsuario;
type Transacao = Parameters<Parameters<Banco["transaction"]>[0]>[0];
type Vinculo = typeof vinculos.$inferSelect;
type OrigemAtendentes = Pick<ApchatBanco, "atendentes">;

function servidorAtual(registro: Vinculo, servidor: string) {
  const gravado = registro.apchatServidor?.trim().toLowerCase();
  return !gravado || gravado === servidor.toLowerCase();
}

function nomeComparavel(nome: unknown) {
  return typeof nome === "string"
    ? nome
        .normalize("NFD")
        .replace(/\p{M}/gu, "")
        .trim()
        .replace(/\s+/gu, " ")
        .toLowerCase()
    : "";
}

function emailComparavel(email: unknown) {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

function atendenteAtivo(entrada: LinhaApchat) {
  return opcaoApchatLigada(entrada.inactive) ? null : idApchat(entrada.id);
}

function usuariosDoEscritorio(tx: Transacao, escritorioId: bigint) {
  return tx
    .select({ id: usuario.id, nome: usuario.nome, email: usuario.email })
    .from(usuarioEscritorio)
    .innerJoin(usuario, eq(usuario.id, usuarioEscritorio.usuarioId))
    .where(
      and(
        eq(usuarioEscritorio.escritorioId, escritorioId),
        eq(usuario.ativo, true),
      ),
    )
    .orderBy(asc(usuario.id));
}

function lerVinculos(tx: Banco | Transacao, escritorioId: bigint) {
  return tx
    .select()
    .from(vinculos)
    .where(eq(vinculos.escritorioId, escritorioId));
}

async function bloquearEscritorio(tx: Transacao, escritorioId: bigint) {
  const [encontrado] = await tx
    .select({ id: escritorio.id })
    .from(escritorio)
    .where(and(eq(escritorio.id, escritorioId), isNull(escritorio.excluidoEm)))
    .for("no key update");
  if (!encontrado)
    throw new ErroNegocio(
      "escritorio_nao_encontrado",
      "Escritório não encontrado.",
      404,
    );
}

async function gravar(
  tx: Transacao,
  escritorioId: bigint,
  usuarioId: bigint,
  servidor: string,
  apchatUsuarioId: bigint | null,
  agora: Date,
) {
  const [registro] = await tx
    .insert(vinculos)
    .values({
      escritorioId,
      usuarioId,
      apchatUsuarioId,
      apchatServidor: servidor.toLowerCase(),
      criadoEm: agora,
    })
    .onConflictDoUpdate({
      target: [vinculos.escritorioId, vinculos.usuarioId],
      set: {
        apchatUsuarioId,
        apchatServidor: servidor.toLowerCase(),
        atualizadoEm: agora,
      },
    })
    .returning();
  return registro;
}

export async function lerVinculoApchat(
  db: Banco,
  escritorioId: bigint,
  usuarioId: bigint,
  servidor: string,
) {
  const [registro] = await db
    .select()
    .from(vinculos)
    .where(
      and(
        eq(vinculos.escritorioId, escritorioId),
        eq(vinculos.usuarioId, usuarioId),
      ),
    );
  return registro
    ? {
        ...registro,
        apchatUsuarioId: servidorAtual(registro, servidor)
          ? registro.apchatUsuarioId
          : null,
      }
    : null;
}

export async function ligarAutomaticamenteApchat(
  db: Banco,
  escritorioId: bigint,
  servidor: string,
  banco: OrigemAtendentes,
  agora = new Date(),
) {
  const atendentes = (await banco.atendentes())
    .flatMap((atendente) => {
      const id = atendenteAtivo(atendente);
      return id == null
        ? []
        : [
            {
              ...atendente,
              id,
              nome: nomeComparavel(atendente.name),
              email: emailComparavel(atendente.email),
            },
          ];
    })
    .sort((a, b) => a.id - b.id);
  return db.transaction(async (tx) => {
    await bloquearEscritorio(tx, escritorioId);
    const existentes = (await lerVinculos(tx, escritorioId)).filter((linha) =>
      servidorAtual(linha, servidor),
    );
    const ocupados = new Set(
      existentes.map(({ apchatUsuarioId }) => apchatUsuarioId),
    );
    const configurados = new Set(existentes.map(({ usuarioId }) => usuarioId));
    const livres = (await usuariosDoEscritorio(tx, escritorioId)).filter(
      ({ id }) => !configurados.has(id),
    );
    let ligados = 0;
    for (const atendente of atendentes) {
      const id = BigInt(atendente.id);
      if (ocupados.has(id)) continue;
      let candidatos = atendente.email
        ? livres.filter(
            ({ email }) => emailComparavel(email) === atendente.email,
          )
        : [];
      if (!candidatos.length && atendente.nome) {
        candidatos = livres.filter(
          ({ nome }) => nomeComparavel(nome) === atendente.nome,
        );
        if (!candidatos.length && !atendente.nome.includes(" "))
          candidatos = livres.filter(
            ({ nome }) => nomeComparavel(nome).split(" ")[0] === atendente.nome,
          );
      }
      if (candidatos.length !== 1) continue;
      const [escolhido] = candidatos;
      await gravar(tx, escritorioId, escolhido.id, servidor, id, agora);
      livres.splice(livres.indexOf(escolhido), 1);
      ocupados.add(id);
      ligados++;
    }
    return ligados;
  });
}

export async function ligarAtendenteApchat(
  ctx: Contexto,
  servidor: string,
  usuarioId: bigint,
  atendenteId: number | null,
  banco: OrigemAtendentes,
) {
  if (!ctx.usuario.isAdmin)
    throw new ErroNegocio(
      "sem_permissao",
      "Somente administradores gerenciam estes vínculos.",
      403,
    );
  if (
    atendenteId != null &&
    !(await banco.atendentes()).some(
      (registro) => atendenteAtivo(registro) === atendenteId,
    )
  )
    throw new ErroNegocio(
      "apchat_atendente_nao_encontrado",
      "Atendente do APChat não encontrado.",
      404,
    );
  const escritorioId = BigInt(ctx.escritorioId);
  return ctx.db.transaction(async (tx) => {
    await bloquearEscritorio(tx, escritorioId);
    const membros = await usuariosDoEscritorio(tx, escritorioId);
    if (!membros.some(({ id }) => id === usuarioId))
      throw new ErroNegocio(
        "usuario_nao_encontrado",
        "Usuário deste escritório não encontrado.",
        404,
      );
    const idConta = atendenteId == null ? null : BigInt(atendenteId);
    const linhas = await lerVinculos(tx, escritorioId);
    const ocupado =
      idConta == null
        ? undefined
        : linhas.find(
            (linha) =>
              linha.usuarioId !== usuarioId &&
              linha.apchatUsuarioId === idConta &&
              servidorAtual(linha, servidor),
          );
    if (ocupado) {
      const nome =
        membros.find(({ id }) => id === ocupado.usuarioId)?.nome ??
        "outro usuário";
      throw new ErroNegocio(
        "apchat_atendente_ocupado",
        "Este atendente do APChat já está ligado a " + nome + ".",
        409,
      );
    }
    const antes = linhas.find((linha) => linha.usuarioId === usuarioId);
    const atual = await gravar(
      tx,
      escritorioId,
      usuarioId,
      servidor,
      idConta,
      ctx.agora,
    );
    await registrarAuditoria(tx, ctx, {
      entidade: "apchat_usuario",
      entidadeId: atual.id,
      acao: antes ? "alterar" : "criar",
      antes,
      depois: atual,
    });
    return atual;
  });
}

export async function preferenciasApchat(
  ctx: Contexto,
  mostrarAbertos: boolean,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const usuarioId = BigInt(ctx.usuario.id);
  const [registro] = await ctx.db
    .update(vinculos)
    .set({ mostrarAbertos, atualizadoEm: ctx.agora })
    .where(
      and(
        eq(vinculos.escritorioId, escritorioId),
        eq(vinculos.usuarioId, usuarioId),
        isNotNull(vinculos.apchatUsuarioId),
      ),
    )
    .returning({ mostrarAbertos: vinculos.mostrarAbertos });
  if (!registro)
    throw new ErroNegocio(
      "sem_permissao",
      "Seu usuário precisa estar vinculado a um atendente do APChat.",
      403,
    );
  return registro;
}
