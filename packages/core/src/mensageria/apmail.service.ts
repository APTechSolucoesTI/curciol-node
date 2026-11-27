import { createHash } from "node:crypto";
import type { Banco } from "@curciol/db";
import {
  apmailConversa,
  apmailConsulta,
  apmailConversaEmail,
  apmailMensagem,
  apmailSincronizacao,
  apmailUsuario,
  escritorio,
  escritorioIntegracao,
  pessoa,
  pessoaContato,
  usuario,
  usuarioEscritorio,
} from "@curciol/db/schema";
import {
  criarApmailHttp,
  ErroApmail,
  type Apmail,
  type MensagemApmail,
  type NotificacoesApmail,
} from "@curciol/integrations/apmail";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, asc, eq, exists, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { z } from "zod";
import { buscarDestinatariosAdmin } from "../acesso/destinatarios-admin.ts";
import { cifrar, decifrar } from "../cripto.ts";
export { limparCorpoApmail, caminhoCaixaApmail } from "./apmail-html.ts";

const emailValido = z.email().max(255);
const configuracao = z.object({
  baseUrl: z.url({ protocol: /^https?$/ }),
  emailIntegracao: z.string().nullish(),
  historicoSomenteEmails: z.array(z.string()).optional(),
});
type HistoricoApmail = {
  db: Banco;
  escritorioId: bigint;
  usuarioId: bigint;
  pessoaId: bigint;
};
type EscopoUsuario = Omit<HistoricoApmail, "pessoaId">;
type Transacao = Parameters<Parameters<Banco["transaction"]>[0]>[0];
type CriarClienteApmail = typeof criarApmailHttp;
type Secao = "incremental" | "reconciliacao";
const diaMs = 24 * 60 * 60 * 1000;

function normalizarEmail(valor: string | null | undefined) {
  const resultado = emailValido.safeParse(valor?.trim().toLowerCase());
  return resultado.success ? resultado.data : null;
}

function enderecos(emails: (string | null | undefined)[]) {
  return [...new Set(emails.map(normalizarEmail).filter((email) => email !== null))];
}

async function buscarIntegracao(db: Banco | Transacao, escritorioId: bigint) {
  const [integracao] = await db
    .select({ config: escritorioIntegracao.config, segredo: escritorioIntegracao.segredoCifrado })
    .from(escritorioIntegracao)
    .innerJoin(escritorio, eq(escritorio.id, escritorioIntegracao.escritorioId))
    .where(and(
      eq(escritorioIntegracao.escritorioId, escritorioId),
      eq(escritorioIntegracao.tipo, "apmail"),
      isNull(escritorio.excluidoEm),
    ));
  return integracao;
}

export async function configuracaoApmail(db: Banco | Transacao, escritorioId: bigint) {
  const integracao = await buscarIntegracao(db, escritorioId);
  if (!integracao) return null;
  try {
    const dados = configuracao.parse(integracao.config);
    const token = decifrar(integracao.segredo).trim();
    if (!token) return null;
    return { ...dados, token };
  } catch {
    return null;
  }
}

export async function salvarConfiguracaoApmail(
  db: Banco,
  escritorioId: bigint,
  entrada: { baseUrl: string; emailIntegracao?: string; token?: string },
) {
  const base = new URL(entrada.baseUrl);
  if (!["https:", "http:"].includes(base.protocol) || base.username || base.password || base.search || base.hash)
    throw new ErroNegocio("apmail_url", "URL do APMail inválida.", 422);
  await db.transaction(async (tx) => {
    await bloquearApmail(tx, escritorioId);
    const anterior = await configuracaoApmail(tx, escritorioId);
    const token = entrada.token?.trim() || anterior?.token;
    if (!token) throw new ErroNegocio("apmail_token", "Informe o token do APMail.", 422);
    const config = {
      baseUrl: base.href.replace(/\/+$/u, ""),
      emailIntegracao: entrada.emailIntegracao?.toLowerCase() || null,
      historicoSomenteEmails: anterior?.historicoSomenteEmails,
    };
    const segredoCifrado = cifrar(token);
    await tx.insert(escritorioIntegracao).values({
      escritorioId, tipo: "apmail", config, segredoCifrado,
    }).onConflictDoUpdate({
      target: [escritorioIntegracao.escritorioId, escritorioIntegracao.tipo],
      set: { config, segredoCifrado },
    });
    if (anterior && (anterior.token !== token || anterior.baseUrl !== config.baseUrl)) {
      await tx.update(apmailUsuario).set({ caixas: [], caixasEm: null, situacao: null, conferidoEm: null })
        .where(eq(apmailUsuario.escritorioId, escritorioId));
      await tx.delete(apmailConsulta).where(eq(apmailConsulta.escritorioId, escritorioId));
    }
  });
}

function emailsDoHistorico(valores?: string[]) {
  return valores?.length ? new Set(enderecos(valores)) : null;
}

export async function bloquearApmail(tx: Transacao, escritorioId: bigint) {
  await tx.select({ id: escritorio.id }).from(escritorio)
    .where(eq(escritorio.id, escritorioId)).for("no key update");
}

export async function usuarioApmail({ db, escritorioId, usuarioId }: Omit<EscopoUsuario, "db"> & { db: Banco | Transacao }) {
  const [dados] = await db.select({
    email: usuario.email,
    emailApmail: apmailUsuario.email,
    avisos: apmailUsuario.avisos,
    caixas: apmailUsuario.caixas,
    caixasEm: apmailUsuario.caixasEm,
  })
    .from(usuarioEscritorio)
    .innerJoin(usuario, eq(usuario.id, usuarioEscritorio.usuarioId))
    .innerJoin(escritorio, eq(escritorio.id, usuarioEscritorio.escritorioId))
    .leftJoin(apmailUsuario, and(
      eq(apmailUsuario.usuarioId, usuarioEscritorio.usuarioId),
      eq(apmailUsuario.escritorioId, usuarioEscritorio.escritorioId),
    ))
    .where(and(
      eq(usuarioEscritorio.escritorioId, escritorioId),
      eq(usuario.id, usuarioId),
      eq(usuario.ativo, true),
      isNull(escritorio.excluidoEm),
    ));
  if (!dados) return null;
  return {
    ...dados,
    email: normalizarEmail(dados.emailApmail?.trim() ? dados.emailApmail : dados.email),
    caixas: dados.caixas ?? [],
  };
}

export async function atualizarCaixasApmail(
  escopo: EscopoUsuario & { agora: Date; criarCliente?: CriarClienteApmail },
) {
  const { db, escritorioId, usuarioId, agora, criarCliente = criarApmailHttp } = escopo;
  const anterior = await usuarioApmail(escopo);
  if (!anterior) return [];
  if (anterior.caixasEm && agora.getTime() - anterior.caixasEm.getTime() < 60000) return anterior.caixas;
  const config = await configuracaoApmail(db, escritorioId);
  if (!config || !anterior.email) return anterior.caixas;
  let caixas: NotificacoesApmail["mailboxes"];
  try {
    caixas = (await criarCliente(config).notificacoes(anterior.email)).mailboxes;
  } catch (erro) {
    if (!(erro instanceof ErroApmail) || (erro.status !== 400 && erro.status !== 404)) {
      return anterior.caixas;
    }
    caixas = [];
  }
  const atuais = [...new Set(caixas.map(({ id }) => id))];
  const valores = { caixas: atuais, caixasEm: agora, atualizadoEm: agora };
  const [gravado] = await db.insert(apmailUsuario)
    .values({ escritorioId, usuarioId, ...valores })
    .onConflictDoUpdate({
      target: [apmailUsuario.escritorioId, apmailUsuario.usuarioId],
      set: valores,
      setWhere: and(
        sql`${apmailUsuario.email} is not distinct from ${anterior.emailApmail}`,
        or(isNull(apmailUsuario.caixasEm), lte(apmailUsuario.caixasEm, agora)),
      ),
    }).returning({ caixas: apmailUsuario.caixas });
  return gravado?.caixas ?? (await usuarioApmail(escopo))?.caixas ?? [];
}

async function emailDeIntegracao(
  db: Banco,
  escritorioId: bigint,
  preferido?: string | null,
) {
  if (preferido?.trim()) return normalizarEmail(preferido);
  const [grupo] = await buscarDestinatariosAdmin(db, escritorioId);
  for (const id of grupo?.usuarioIds ?? []) {
    const dados = await usuarioApmail({ db, escritorioId, usuarioId: BigInt(id) });
    if (dados?.email) return dados.email;
  }
  return null;
}

function recortar(valor: string | null | undefined, limite = 1000) {
  return valor?.trim().replaceAll("\0", "").slice(0, limite) || null;
}

function instante(valor: string | null | undefined) {
  const data = valor ? new Date(valor) : null;
  return data && Number.isFinite(data.getTime()) ? data : null;
}

function destinatarios(valores: MensagemApmail["to"]) {
  return (valores ?? []).flatMap(({ name, email }) => {
    const valido = normalizarEmail(email);
    const nome = recortar(name);
    return valido ? [{ email: valido, ...(nome ? { nome } : {}) }] : [];
  });
}

function contarAnexos(mensagem: MensagemApmail) {
  let qtdAnexos = 0;
  let qtdImagensCorpo = 0;
  let temConvite = false;
  for (const anexo of mensagem.attachments ?? []) {
    const tipo = anexo.contentType?.split(";")[0]?.trim().toLowerCase();
    if (tipo?.startsWith("image/") && (anexo.inline || anexo.contentId)) {
      qtdImagensCorpo++;
    } else if (tipo === "text/calendar" || tipo === "application/ics" || /\.ics$/iu.test(anexo.filename ?? "")) {
      temConvite = true;
    } else if (tipo !== "message/disposition-notification" && tipo !== "message/delivery-status") {
      qtdAnexos++;
    }
  }
  return {
    qtdAnexos: mensagem.attachments ? qtdAnexos : mensagem.attachmentCount ?? 0,
    qtdImagensCorpo,
    temConvite,
  };
}

function cursorSeguinte(
  pagina: { nextCursor?: string | null; hasMore: boolean },
  visitados: Set<string>,
) {
  const proximo = pagina.nextCursor ?? undefined;
  if (pagina.hasMore && (!proximo || visitados.has(proximo))) {
    throw new ErroApmail(200, undefined, "O APMail retornou um cursor inválido.");
  }
  return proximo;
}

async function lerThread(cliente: Apmail, email: string, threadId: string) {
  const mensagens = new Map<string, MensagemApmail>();
  const visitados = new Set<string>();
  let cursor: string | undefined;
  for (let pagina = 0; pagina < 40; pagina++) {
    if (cursor) visitados.add(cursor);
    const resultado = await cliente.conversa(email, threadId, cursor);
    if (resultado.items.some((item) => item.threadId !== threadId)) {
      throw new ErroApmail(200);
    }
    for (const item of resultado.items) mensagens.set(item.id, item);
    cursor = cursorSeguinte(resultado, visitados);
    if (!resultado.hasMore) return [...mensagens.values()];
  }
  throw new ErroApmail(200, undefined, "A conversa do APMail excedeu 40 páginas.");
}

async function gravarConversa(
  db: Banco,
  escritorioId: bigint,
  threadId: string,
  mensagens: MensagemApmail[],
  agora: Date,
  filtro: Set<string> | null,
) {
  const ordenadas = mensagens.map((mensagem) => ({
    mensagem,
    data: instante(mensagem.messageAt),
  })).sort((a, b) =>
    (a.data?.getTime() ?? Infinity) - (b.data?.getTime() ?? Infinity) ||
    a.mensagem.id.localeCompare(b.mensagem.id),
  );
  const primeira = ordenadas[0];
  const ultima = ordenadas.at(-1);
  if (!primeira || !ultima) return false;
  const caixas = new Set(enderecos(mensagens.map((entrada) => entrada.mailbox?.email)));
  const participantes = enderecos(mensagens.flatMap((entrada) => [
    entrada.from?.email,
    ...(entrada.to ?? []).map((pessoa) => pessoa.email),
    ...(entrada.cc ?? []).map((pessoa) => pessoa.email),
  ])).filter((email) => !caixas.has(email));
  if (filtro && !participantes.some((email) => filtro.has(email))) return false;
  const atual = ultima.mensagem;
  const dados = {
    assunto: recortar(primeira.mensagem.subject) ?? recortar(atual.subject),
    caixaId: atual.mailbox?.id ?? null,
    caixaNome: recortar(atual.mailbox?.name),
    caixaEmail: normalizarEmail(atual.mailbox?.email),
    inicioEm: primeira.data,
    fimEm: ordenadas.filter((entrada) => entrada.data !== null).at(-1)?.data ?? null,
    responsavelNome: recortar(atual.assignedToUser?.name),
    responsavelEmail: normalizarEmail(atual.assignedToUser?.email),
    situacao: recortar(atual.status, 30),
    qtdMensagens: mensagens.length,
    atualizadoEm: agora,
  };
  await db.transaction(async (tx) => {
    const [conversa] = await tx.insert(apmailConversa)
      .values({ ...dados, escritorioId, threadId })
      .onConflictDoUpdate({
        target: [apmailConversa.escritorioId, apmailConversa.threadId],
        set: dados,
      }).returning({ id: apmailConversa.id });
    const conversaId = conversa!.id;
    // Mantém a transação inteira e limita a quantidade de parâmetros de cada INSERT.
    for (let inicio = 0; inicio < ordenadas.length; inicio += 100) {
      const lote = ordenadas.slice(inicio, inicio + 100).map(({ mensagem, data }) => ({
        escritorioId,
        conversaId,
        apmailId: mensagem.id,
        direcao: mensagem.direction === "outbound" ? "outbound" as const : "inbound" as const,
        assunto: recortar(mensagem.subject),
        deNome: recortar(mensagem.from?.name),
        deEmail: normalizarEmail(mensagem.from?.email),
        para: destinatarios(mensagem.to),
        cc: destinatarios(mensagem.cc),
        mensagemEm: data,
        enviadoPorNome: recortar(mensagem.sentByUser?.name),
        enviadoPorEmail: normalizarEmail(mensagem.sentByUser?.email),
        corpoHtml: (mensagem.body?.sanitizedHtml || mensagem.body?.html)?.replaceAll("\0", "") ?? null,
        corpoTexto: mensagem.body?.text?.replaceAll("\0", "") ?? null,
        ...contarAnexos(mensagem),
        importadoEm: agora,
        atualizadoEm: agora,
      }));
      const gravadas = await tx.insert(apmailMensagem).values(lote).onConflictDoUpdate({
        target: [apmailMensagem.escritorioId, apmailMensagem.apmailId],
        set: {
          direcao: sql`excluded.direcao`,
          assunto: sql`excluded.assunto`,
          deNome: sql`excluded.de_nome`,
          deEmail: sql`excluded.de_email`,
          para: sql`excluded.para`,
          cc: sql`excluded.cc`,
          mensagemEm: sql`excluded.mensagem_em`,
          enviadoPorNome: sql`excluded.enviado_por_nome`,
          enviadoPorEmail: sql`excluded.enviado_por_email`,
          corpoHtml: sql`coalesce(excluded.corpo_html, ${apmailMensagem.corpoHtml})`,
          corpoTexto: sql`coalesce(excluded.corpo_texto, ${apmailMensagem.corpoTexto})`,
          qtdAnexos: sql`excluded.qtd_anexos`,
          qtdImagensCorpo: sql`excluded.qtd_imagens_corpo`,
          temConvite: sql`excluded.tem_convite`,
          importadoEm: agora,
          atualizadoEm: agora,
        },
        setWhere: eq(apmailMensagem.conversaId, conversaId),
      }).returning({ id: apmailMensagem.id });
      if (gravadas.length !== lote.length) {
        throw new ErroApmail(200, undefined, "O APMail vinculou uma mensagem a duas conversas.");
      }
    }
    await tx.delete(apmailConversaEmail).where(and(
      eq(apmailConversaEmail.escritorioId, escritorioId),
      eq(apmailConversaEmail.conversaId, conversaId),
    ));
    for (let inicio = 0; inicio < participantes.length; inicio += 1000) {
      await tx.insert(apmailConversaEmail).values(participantes.slice(inicio, inicio + 1000)
        .map((email) => ({ escritorioId, conversaId, email })));
    }
  });
  return true;
}

export async function sincronizarEscritorioApmail({
  db,
  escritorioId,
  agora,
  criarCliente = criarApmailHttp,
}: {
  db: Banco;
  escritorioId: bigint;
  agora: Date;
  criarCliente?: CriarClienteApmail;
}) {
  const total = { conversas: 0, mensagens: 0, ignoradas: 0, erro: null as string | null };
  const config = await configuracaoApmail(db, escritorioId);
  const email = config && await emailDeIntegracao(db, escritorioId, config.emailIntegracao);
  if (!config || !email) {
    total.erro = "APMail sem token ou sem usuário de integração no escritório.";
    return total;
  }
  const filtro = emailsDoHistorico(config.historicoSomenteEmails);
  const processadas = new Set<string>();
  let cliente: Apmail | undefined;

  for (const secao of ["incremental", "reconciliacao"] satisfies Secao[]) {
    const chave = createHash("sha256")
      .update(JSON.stringify([escritorioId.toString(), config.baseUrl, config.token, email, secao]))
      .digest("hex");
    const [estado] = await db.select().from(apmailSincronizacao).where(and(
      eq(apmailSincronizacao.escritorioId, escritorioId),
      eq(apmailSincronizacao.chave, chave),
    ));
    const reconciliacao = secao === "reconciliacao";
    if (estado?.concluidaEm && agora.getTime() - estado.concluidaEm.getTime() < diaMs) continue;
    let cursor = estado?.cursor ?? undefined;
    const gravarEstado = async (valores: { cursor?: string | null; concluidaEm?: Date | null; ultimoErro: string | null }) => {
      const registro = { ...valores, ultimaRodadaEm: agora, atualizadoEm: agora };
      await db.insert(apmailSincronizacao)
        .values({ escritorioId, chave, ...registro })
        .onConflictDoUpdate({ target: [apmailSincronizacao.escritorioId, apmailSincronizacao.chave], set: registro });
    };
    try {
      cliente ??= criarCliente({ baseUrl: config.baseUrl, token: config.token });
      const visitados = new Set<string>();
      for (let pagina = 0; pagina < 20; pagina++) {
        if (cursor) visitados.add(cursor);
        const resultado = await cliente.mensagens(email, cursor);
        const proximo = cursorSeguinte(resultado, visitados);
        const porThread = new Map<string, string[]>();
        for (const item of resultado.items) {
          const ids = porThread.get(item.threadId) ?? [];
          ids.push(item.id);
          porThread.set(item.threadId, ids);
        }
        const ids = [...new Set(resultado.items.map((item) => item.id))];
        const conhecidas = ids.length ? await db.select({
          id: apmailMensagem.apmailId,
          threadId: apmailConversa.threadId,
        })
          .from(apmailMensagem)
          .innerJoin(apmailConversa, and(
            eq(apmailConversa.escritorioId, apmailMensagem.escritorioId),
            eq(apmailConversa.id, apmailMensagem.conversaId),
          ))
          .where(and(eq(apmailMensagem.escritorioId, escritorioId), inArray(apmailMensagem.apmailId, ids))) : [];
        const salvas = new Map(conhecidas.map(({ id, threadId }) => [id, threadId]));
        for (const [threadId, idsDaPagina] of porThread) {
          if (idsDaPagina.every((id) => salvas.get(id) === threadId)) continue;
          const mensagens = await lerThread(cliente, email, threadId);
          const recebidos = new Set(mensagens.map(({ id }) => id));
          if (!idsDaPagina.every((id) => salvas.get(id) === threadId || recebidos.has(id))) {
            throw new ErroApmail(200, undefined, "O APMail retornou uma conversa incompleta.");
          }
          if (await gravarConversa(db, escritorioId, threadId, mensagens, agora, filtro)) {
            if (!processadas.has(threadId)) total.conversas++;
            total.mensagens += mensagens.length;
          } else if (!processadas.has(threadId)) total.ignoradas++;
          processadas.add(threadId);
        }
        cursor = proximo ?? cursor;
        const concluida = reconciliacao && !resultado.hasMore;
        await gravarEstado({
          cursor: concluida ? null : cursor ?? null,
          concluidaEm: concluida ? agora : null,
          ultimoErro: null,
        });
        if (!resultado.hasMore) break;
      }
    } catch (erro) {
      total.erro = erro instanceof ErroApmail ? erro.message : "Não foi possível sincronizar o APMail.";
      await gravarEstado({ ultimoErro: total.erro, concluidaEm: null });
      break;
    }
  }
  return total;
}

export async function sincronizarEscritoriosApmail(
  db: Banco,
  agora: Date,
  criarCliente = criarApmailHttp,
) {
  const escritorios = await db.select({ id: escritorio.id }).from(escritorio)
    .innerJoin(escritorioIntegracao, and(
      eq(escritorio.id, escritorioIntegracao.escritorioId),
      eq(escritorioIntegracao.tipo, "apmail"),
    ))
    .where(isNull(escritorio.excluidoEm))
    .orderBy(asc(escritorio.id));
  let falhas = 0;
  for (const { id } of escritorios) {
    const resultado = await sincronizarEscritorioApmail({ db, escritorioId: id, agora, criarCliente });
    if (resultado.erro) falhas++;
  }
  return falhas;
}

async function emailsDaPessoa({ db, escritorioId, pessoaId }: HistoricoApmail) {
  const [registro] = await db.select({ email: pessoa.email }).from(pessoa).where(and(
    eq(pessoa.escritorioId, escritorioId),
    eq(pessoa.id, pessoaId),
    isNull(pessoa.excluidoEm),
  ));
  if (!registro) throw new ErroNegocio("pessoa_nao_encontrada", "Pessoa não encontrada.", 404);
  const contatos = await db.select({ email: pessoaContato.email }).from(pessoaContato).where(and(
    eq(pessoaContato.escritorioId, escritorioId),
    eq(pessoaContato.pessoaId, pessoaId),
  ));
  const integracao = await buscarIntegracao(db, escritorioId);
  const config = configuracao.safeParse(integracao?.config);
  const filtro = emailsDoHistorico(config.data?.historicoSomenteEmails);
  const emails = enderecos([registro.email, ...contatos.map(({ email }) => email)]);
  return filtro ? emails.filter((email) => filtro.has(email)) : emails;
}

function conversaDaPessoa(db: Banco, escritorioId: bigint, emails: string[]) {
  return exists(db.select({ id: apmailConversaEmail.conversaId }).from(apmailConversaEmail)
    .where(and(
      eq(apmailConversaEmail.escritorioId, escritorioId),
      eq(apmailConversaEmail.conversaId, apmailConversa.id),
      inArray(apmailConversaEmail.email, emails),
    )));
}

export async function filtroConversasApmail(escopo: HistoricoApmail) {
  const { db, escritorioId } = escopo;
  const emails = await emailsDaPessoa(escopo);
  const vinculo = await usuarioApmail(escopo);
  if (!emails.length || !vinculo?.caixas.length) return sql`false`;
  return and(
    eq(apmailConversa.escritorioId, escritorioId),
    inArray(apmailConversa.caixaId, vinculo.caixas),
    conversaDaPessoa(db, escritorioId, emails),
  );
}

export async function listarConversasApmail(escopo: HistoricoApmail) {
  return escopo.db.select().from(apmailConversa).where(await filtroConversasApmail(escopo))
    .orderBy(sql`${apmailConversa.inicioEm} desc nulls last`, sql`${apmailConversa.id} desc`)
    .limit(500);
}

export async function obterConversaApmail(escopo: HistoricoApmail & { conversaId: bigint }) {
  const { db, escritorioId, conversaId } = escopo;
  const emails = await emailsDaPessoa(escopo);
  const [conversa] = await db.select().from(apmailConversa).where(and(
    eq(apmailConversa.escritorioId, escritorioId),
    eq(apmailConversa.id, conversaId),
    conversaDaPessoa(db, escritorioId, emails),
  ));
  if (!conversa) throw new ErroNegocio("conversa_nao_encontrada", "Esta conversa de e-mail não é deste cliente.", 404);
  const vinculo = await usuarioApmail(escopo);
  if (!conversa.caixaId || !vinculo?.caixas.includes(conversa.caixaId)) {
    throw new ErroNegocio("apmail_caixa_restrita", "Você não tem acesso, no APMail, à caixa desta conversa de e-mail.", 403);
  }
  const mensagens = await db.select().from(apmailMensagem).where(and(
    eq(apmailMensagem.escritorioId, escritorioId),
    eq(apmailMensagem.conversaId, conversaId),
  )).orderBy(asc(apmailMensagem.mensagemEm), asc(apmailMensagem.apmailId));
  const profissionais = [...new Set([
    conversa.responsavelNome, ...mensagens.map(({ enviadoPorNome }) => enviadoPorNome),
  ].filter((nome) => nome !== null))];
  return { conversa, mensagens, profissionais };
}
