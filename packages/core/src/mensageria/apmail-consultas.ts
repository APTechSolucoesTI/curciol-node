import type { Banco } from "@curciol/db";
import { apmailConsulta, apmailUsuario, usuario, usuarioEscritorio } from "@curciol/db/schema";
import { criarApmailHttp, ErroApmail, type NotificacoesApmail } from "@curciol/integrations/apmail";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, asc, eq, gte, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { z } from "zod";
import { buscarDestinatariosAdmin } from "../acesso/destinatarios-admin.ts";
import type { Contexto } from "../contexto.ts";
import { caminhoCaixaApmail } from "./apmail-html.ts";
import { bloquearApmail, configuracaoApmail, obterConversaApmail, usuarioApmail } from "./apmail.service.ts";

type Operacao = typeof apmailConsulta.$inferSelect.operacao;
type Resultado = Record<string, unknown>;
type Transacao = Parameters<Parameters<Banco["transaction"]>[0]>[0];
export type EnvelopeApmail = {
  situacao: "ok" | "sem_integracao" | "desligado" | "sem_email" | "nao_liberado" | "indisponivel";
  pendentes?: number;
  naoLidos?: number;
  caixas?: { id: string; nome: string; email: string | null; pendentes: number; naoLidos: number }[];
};

const emailValido = z.email().max(255);
const normalizar = (email: string | null) => {
  const dado = emailValido.safeParse(email?.trim().toLowerCase());
  return dado.success ? dado.data : null;
};

export async function usuariosApmail(db: Banco | Transacao, escritorioId: bigint) {
  const linhas = await db.select({
    id: usuario.id, nome: usuario.nome, login: usuario.login, email: usuario.email,
    emailApmail: apmailUsuario.email, avisos: apmailUsuario.avisos,
    situacao: apmailUsuario.situacao, conferidoEm: apmailUsuario.conferidoEm,
  }).from(usuarioEscritorio)
    .innerJoin(usuario, eq(usuario.id, usuarioEscritorio.usuarioId))
    .leftJoin(apmailUsuario, and(eq(apmailUsuario.usuarioId, usuario.id), eq(apmailUsuario.escritorioId, escritorioId)))
    .where(and(eq(usuarioEscritorio.escritorioId, escritorioId), eq(usuario.ativo, true)))
    .orderBy(asc(usuario.id));
  return linhas.map((linha) => ({ ...linha, avisos: linha.avisos !== false }));
}

export async function salvarUsuariosApmail(ctx: Contexto, entradas: { id: bigint; email: string; avisos: boolean }[]) {
  const escritorioId = BigInt(ctx.escritorioId);
  await ctx.db.transaction(async (tx) => {
    await bloquearApmail(tx, escritorioId);
    const atuais = new Map((await usuariosApmail(tx, escritorioId)).map((linha) => [linha.id, linha]));
    for (const { id, email, avisos } of entradas) {
      const atual = atuais.get(id);
      if (!atual) throw new ErroNegocio("apmail_usuario", "Usuário não encontrado.", 404);
      const normalizado = normalizar(email);
      if (email.trim() && !normalizado)
        throw new ErroNegocio("apmail_email", "O e-mail do APMail informado não é válido.", 422);
      const novo = normalizado === normalizar(atual.email) ? null : normalizado;
      const mudou = atual.emailApmail !== novo;
      await tx.insert(apmailUsuario).values({ escritorioId, usuarioId: id, email: novo, avisos })
        .onConflictDoUpdate({
          target: [apmailUsuario.escritorioId, apmailUsuario.usuarioId],
          set: {
            email: novo, avisos,
            ...(mudou ? { caixas: [], caixasEm: null, situacao: null, conferidoEm: null } : {}),
          },
        });
    }
    for (const { id } of entradas)
      await tx.delete(apmailConsulta).where(and(
        eq(apmailConsulta.escritorioId, escritorioId), eq(apmailConsulta.usuarioId, id),
      ));
  });
}

async function bloqueioEnvelopeApmail(ctx: Contexto): Promise<EnvelopeApmail | null> {
  const escritorioId = BigInt(ctx.escritorioId);
  const usuarioId = BigInt(ctx.usuario.id);
  const vinculo = await usuarioApmail({ db: ctx.db, escritorioId, usuarioId });
  if (vinculo?.avisos === false) return { situacao: "desligado" };
  if (!await configuracaoApmail(ctx.db, escritorioId)) return { situacao: "sem_integracao" };
  return vinculo?.email ? null : { situacao: "sem_email" };
}

export async function lerEnvelopeApmail(ctx: Contexto): Promise<EnvelopeApmail> {
  const bloqueio = await bloqueioEnvelopeApmail(ctx);
  if (bloqueio) return bloqueio;
  const escritorioId = BigInt(ctx.escritorioId);
  const usuarioId = BigInt(ctx.usuario.id);
  const [registro] = await ctx.db.select({ resultado: apmailConsulta.resultado })
    .from(apmailConsulta).where(and(
      eq(apmailConsulta.escritorioId, escritorioId), eq(apmailConsulta.usuarioId, usuarioId),
      eq(apmailConsulta.operacao, "envelope"), eq(apmailConsulta.alvo, ""),
      gte(apmailConsulta.criadoEm, new Date(ctx.agora.getTime() - 300000)),
    ));
  if (registro?.resultado) return registro.resultado as EnvelopeApmail;
  return { situacao: "indisponivel" };
}

export async function solicitarConsultaApmail(ctx: Contexto, operacao: Operacao, alvo = "", fresco = false) {
  if (operacao === "envelope") {
    const bloqueio = await bloqueioEnvelopeApmail(ctx);
    if (bloqueio) return bloqueio;
  }
  const escritorioId = BigInt(ctx.escritorioId);
  const usuarioId = BigInt(ctx.usuario.id);
  const filtro = and(
    eq(apmailConsulta.escritorioId, escritorioId), eq(apmailConsulta.usuarioId, usuarioId),
    eq(apmailConsulta.operacao, operacao), eq(apmailConsulta.alvo, alvo),
  );
  const [registro] = await ctx.db.select().from(apmailConsulta).where(filtro);
  const idade = registro?.concluidaEm ? ctx.agora.getTime() - registro.concluidaEm.getTime() : Infinity;
  const janela = registro?.resultado?.situacao === "nao_liberado" ? 300000 : fresco ? 3000 : 10000;
  if (operacao === "envelope" && registro?.resultado && idade < janela) return registro.resultado;
  const expirado = new Date(ctx.agora.getTime() - 15000);
  await ctx.db.insert(apmailConsulta).values({ escritorioId, usuarioId, operacao, alvo, criadoEm: ctx.agora })
    .onConflictDoUpdate({
      target: [apmailConsulta.escritorioId, apmailConsulta.usuarioId, apmailConsulta.operacao, apmailConsulta.alvo],
      set: { concluidaEm: null, criadoEm: ctx.agora, ...(operacao === "envelope" ? {} : { resultado: null }) },
      setWhere: or(sql`${apmailConsulta.concluidaEm} is not null`, lt(apmailConsulta.criadoEm, expirado)),
    });
  return aguardarConsulta(ctx.db, filtro);
}

async function aguardarConsulta(db: Banco, filtro: ReturnType<typeof and>) {
  const limite = Date.now() + 11500;
  while (Date.now() < limite) {
    const [dado] = await db.select({ resultado: apmailConsulta.resultado, concluidaEm: apmailConsulta.concluidaEm })
      .from(apmailConsulta).where(filtro);
    if (dado?.concluidaEm && dado.resultado) return dado.resultado;
    await new Promise((resolver) => setTimeout(resolver, 250));
  }
  return { situacao: "indisponivel" };
}

function consolidar(dados: NotificacoesApmail): EnvelopeApmail {
  return {
    situacao: "ok", pendentes: dados.totals?.pending ?? dados.pending ?? 0,
    naoLidos: dados.totals?.unread ?? dados.unread ?? 0,
    caixas: dados.mailboxes.map((caixa) => ({
      id: caixa.id, nome: caixa.name ?? "Caixa de e-mail", email: caixa.email ?? null,
      pendentes: caixa.pending ?? 0, naoLidos: caixa.unread ?? 0,
    })).sort((a, b) => b.pendentes - a.pendentes || b.naoLidos - a.naoLidos || a.nome.localeCompare(b.nome, "pt-BR")),
  };
}

export async function processarConsultasApmail(db: Banco, agora: Date, criarCliente = criarApmailHttp) {
  const corte = new Date(agora.getTime() - 15000);
  const pendentes = await db.select().from(apmailConsulta)
    .where(and(isNull(apmailConsulta.concluidaEm), gte(apmailConsulta.criadoEm, corte)))
    .orderBy(asc(apmailConsulta.criadoEm)).limit(20);
  await Promise.all(pendentes.map(async (registro) => {
    let resultado: Resultado;
    try {
      resultado = await consultar(db, registro, agora, criarCliente);
    } catch {
      resultado = { situacao: "indisponivel" };
    }
    await db.update(apmailConsulta).set({ resultado, concluidaEm: new Date() })
      .where(consultaPendente(registro));
  }));
  return pendentes.length;
}

function consultaPendente(registro: typeof apmailConsulta.$inferSelect) {
  return and(
    eq(apmailConsulta.escritorioId, registro.escritorioId),
    eq(apmailConsulta.id, registro.id),
    eq(apmailConsulta.criadoEm, registro.criadoEm),
    isNull(apmailConsulta.concluidaEm),
  );
}

async function consultarPedidoAtivo(tx: Transacao, registro: typeof apmailConsulta.$inferSelect) {
  const [pendente] = await tx.select({ id: apmailConsulta.id })
    .from(apmailConsulta).where(consultaPendente(registro));
  return Boolean(pendente);
}

export async function limparConsultasApmail(db: Banco, agora: Date) {
  await db.delete(apmailConsulta).where(or(
    lt(apmailConsulta.criadoEm, new Date(agora.getTime() - 3600000)),
    and(isNotNull(apmailConsulta.concluidaEm), lt(apmailConsulta.concluidaEm, new Date(agora.getTime() - 3600000))),
  ));
}

async function consultar(
  db: Banco,
  registro: typeof apmailConsulta.$inferSelect,
  agora: Date,
  criarCliente: typeof criarApmailHttp,
): Promise<Resultado> {
  const { escritorioId, usuarioId, operacao, alvo } = registro;
  const escopo = { db, escritorioId, usuarioId };
  const configuracao = await configuracaoApmail(db, escritorioId);
  if (!configuracao) return { situacao: "sem_integracao" };
  const vinculo = await usuarioApmail(escopo);
  if (!vinculo) return { situacao: "sem_email" };
  if ((operacao === "envelope" || operacao === "caixa") && vinculo.avisos === false)
    return { situacao: "desligado" };
  const cliente = criarCliente(configuracao);
  if (operacao === "ligar" || operacao === "conferir") {
    const [admin] = await buscarDestinatariosAdmin(db, escritorioId);
    if (!admin?.usuarioIds.includes(Number(usuarioId))) return { situacao: "indisponivel" };
    const resultados: { usuarioId: bigint; email: string | null; situacao: boolean; original: string | null }[] = [];
    for (const linha of await usuariosApmail(db, escritorioId)) {
      const candidatos = operacao === "ligar"
        ? [linha.emailApmail, linha.email, linha.login]
        : [linha.emailApmail ?? linha.email];
      let aceito: string | null = null;
      for (const email of new Set(candidatos.map(normalizar))) {
        if (!email) continue;
        try {
          await cliente.notificacoes(email);
          aceito = email;
          break;
        } catch (erro) {
          if (!(erro instanceof ErroApmail) || ![400, 404].includes(erro.status)) throw erro;
        }
      }
      resultados.push({ usuarioId: linha.id, original: linha.emailApmail, email: operacao === "ligar" && aceito
        ? aceito === normalizar(linha.email) ? null : aceito
        : linha.emailApmail, situacao: Boolean(aceito) });
    }
    const confirmado = await db.transaction(async (tx) => {
      await bloquearApmail(tx, escritorioId);
      if (!await consultarPedidoAtivo(tx, registro)) return false;
      const atuais = new Map((await usuariosApmail(tx, escritorioId)).map((linha) => [linha.id, linha.emailApmail]));
      for (const { original, ...dados } of resultados) {
        if (!atuais.has(dados.usuarioId) || atuais.get(dados.usuarioId) !== original) continue;
        await tx.insert(apmailUsuario).values({ escritorioId, ...dados, conferidoEm: agora })
          .onConflictDoUpdate({
            target: [apmailUsuario.escritorioId, apmailUsuario.usuarioId],
            set: { email: dados.email, situacao: dados.situacao, conferidoEm: agora, caixas: [], caixasEm: null },
          });
      }
      await tx.delete(apmailConsulta).where(and(eq(apmailConsulta.escritorioId, escritorioId), eq(apmailConsulta.operacao, "envelope")));
      return true;
    });
    if (!confirmado) return { situacao: "indisponivel" };
    return { situacao: "ok", reconhecidos: resultados.filter(({ situacao }) => situacao).length, total: resultados.length };
  }
  if (!vinculo.email) return { situacao: "sem_email" };
  let dados: NotificacoesApmail;
  try {
    dados = await cliente.notificacoes(vinculo.email);
  } catch (erro) {
    if (erro instanceof ErroApmail && [400, 404].includes(erro.status)) {
      await gravarCaixas(db, registro, agora, vinculo.email, []);
      return { situacao: "nao_liberado" };
    }
    if (operacao === "envelope" && erro instanceof ErroApmail && erro.status === 429 && registro.resultado?.situacao === "ok")
      return registro.resultado;
    return { situacao: "indisponivel" };
  }
  if (!await gravarCaixas(db, registro, agora, vinculo.email, dados.mailboxes.map(({ id }) => id)))
    return { situacao: "indisponivel" };
  if (operacao === "caixa") {
    const caixa = dados.mailboxes.find(({ id }) => id === alvo);
    const caminho = caminhoCaixaApmail(caixa?.url);
    return caminho === "/" ? { situacao: "nao_liberado" } : { situacao: "ok", url: "web+apmail://abrir?caminho=" + encodeURIComponent(caminho) };
  }
  if (operacao === "mensagem") {
    const [pessoaId, conversaId] = alvo.split("/").map(BigInt);
    const conversa = await obterConversaApmail({ ...escopo, pessoaId, conversaId });
    const mensagem = conversa.mensagens.at(-1);
    return mensagem ? { situacao: "ok", url: "web+apmail://mensagem/" + mensagem.apmailId } : { situacao: "nao_liberado" };
  }
  return { ...consolidar(dados), ...(operacao === "teste" ? { email: vinculo.email } : {}) };
}

async function gravarCaixas(db: Banco, registro: typeof apmailConsulta.$inferSelect, agora: Date, email: string, caixas: string[]) {
  const { escritorioId, usuarioId } = registro;
  const dados = { caixas: [...new Set(caixas)], caixasEm: agora };
  return db.transaction(async (tx) => {
    await bloquearApmail(tx, escritorioId);
    if (!await consultarPedidoAtivo(tx, registro)) return false;
    const vinculo = await usuarioApmail({ db: tx, escritorioId, usuarioId });
    if (vinculo?.email !== email) return false;
    await tx.insert(apmailUsuario).values({ escritorioId, usuarioId, ...dados })
      .onConflictDoUpdate({ target: [apmailUsuario.escritorioId, apmailUsuario.usuarioId], set: dados });
    return true;
  });
}
