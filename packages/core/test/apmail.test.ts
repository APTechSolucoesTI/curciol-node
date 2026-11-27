import { randomBytes } from "node:crypto";
import {
  apmailConversaEmail,
  apmailSincronizacao,
  apmailUsuario,
  escritorioIntegracao,
  grupo,
  pessoaContato,
  usuario,
  usuarioEscritorio,
  usuarioGrupo,
} from "@curciol/db/schema";
import { eq } from "drizzle-orm";
import { afterEach, expect, it, vi } from "vitest";
import {
  criarEscritorio,
  criarPessoa,
  garantirUsuarioTeste,
} from "../../db/test/fixtures.ts";
import { dbTeste } from "../../db/test/setup.ts";
import {
  ApmailFake,
  criarApmailHttp,
  criarLimitadorApmail,
  ErroApmail,
  type MensagemApmail,
} from "../../integrations/apmail/index.ts";
import { cifrar } from "../src/cripto.ts";
import {
  atualizarCaixasApmail,
  listarConversasApmail,
  obterConversaApmail,
  sincronizarEscritorioApmail,
} from "../src/mensageria/apmail.service.ts";

const threadId = "448dbe10-e6f2-4b5e-901d-266f223aedab";
const caixaId = "3154e13e-5314-46b2-9a60-e660c0fe9677";
const idAntiga = "5ab299dc-cf85-4ad3-a893-b79cc15653b7";
const idNova = "53a6d0e5-28dd-4521-90cb-1b0e8b9a855b";
const agora = new Date("2026-11-26T17:00:00.000Z");

afterEach(() => vi.unstubAllEnvs());

it("09/RN-APM-010: limita por token a 300 consultas em qualquer janela de um minuto", () => {
  let tempo = 0;
  const limitador = criarLimitadorApmail(() => tempo);
  for (let i = 0; i < 300; i++) {
    expect(limitador.consumir("credencial-ficticia")).toBe(0);
    tempo += 10;
  }
  expect(limitador.consumir("credencial-ficticia")).toBe(57000);
  expect(limitador.consumir("outra-credencial-ficticia")).toBe(0);
  tempo = 59999;
  expect(limitador.consumir("credencial-ficticia")).toBe(1);
  tempo++;
  expect(limitador.consumir("credencial-ficticia")).toBe(0);
  expect(limitador.consumir("credencial-ficticia")).toBe(10);
});

it("09/RN-APM-010: consulta os três endpoints e aplica Retry-After sem expor a resposta", async () => {
  let tempo = agora.getTime();
  const transportar = vi.fn(async (_url: URL, _pedido: unknown) => ({
    status: 200,
    corpo: JSON.stringify({ success: true, data: { items: [], mailboxes: [] } }),
    retryAfter: undefined as string | undefined,
  }));
  const cliente = criarApmailHttp({
    baseUrl: "https://apmail.example.test/",
    token: "credencial-ficticia",
    transporte: transportar,
    limitador: criarLimitadorApmail(() => tempo),
    agora: () => tempo,
  });
  await cliente.notificacoes("ana+teste@example.test");
  await cliente.mensagens("ana+teste@example.test", "cursor +");
  await cliente.conversa("ana+teste@example.test", threadId.toUpperCase());
  expect(transportar.mock.calls.map(([url]) => url.pathname)).toEqual([
    "/api/integrations/notifications",
    "/api/integrations/messages",
    "/api/integrations/threads/" + threadId,
  ]);
  const [url, pedido] = transportar.mock.calls[1]!;
  expect(Object.fromEntries(url.searchParams)).toEqual({
    email: "ana+teste@example.test",
    direction: "all",
    limit: "100",
    cursor: "cursor +",
  });
  expect(pedido).toMatchObject({
    metodo: "GET",
    tempoConexaoMs: 5000,
    tempoTotalMs: 8000,
    cabecalhos: { Accept: "application/json", Authorization: "Bearer credencial-ficticia" },
  });
  transportar.mockResolvedValueOnce({
    status: 429,
    corpo: "dado que não deve aparecer no erro",
    retryAfter: "120",
  });
  await expect(cliente.mensagens("ana@example.test")).rejects.toMatchObject({
    status: 429,
    retryAfter: 120,
    message: "Limite de consultas do APMail atingido; tente de novo em instantes.",
  });
  await expect(cliente.notificacoes("ana@example.test")).rejects.toMatchObject({ status: 429 });
  expect(transportar).toHaveBeenCalledTimes(4);
  tempo += 120000;
  await expect(cliente.notificacoes("ana@example.test")).resolves.toMatchObject({ mailboxes: [] });
  await expect(cliente.conversa("ana@example.test", "inválido")).rejects.toMatchObject({ status: 400 });
  expect(transportar).toHaveBeenCalledTimes(5);
});

function mensagem(id: string, hora: string): MensagemApmail {
  return {
    id,
    threadId,
    subject: "Assunto " + hora,
    messageAt: "2026-11-25T" + hora + ":00Z",
    from: { name: "Cliente", email: "CLIENTE@example.test" },
    to: [{ email: "caixa@example.test" }],
    mailbox: { id: caixaId, name: "Atendimento", email: "caixa@example.test" },
    body: { text: "Mensagem " + hora },
    attachments: [
      { contentType: "image/png", contentId: "imagem" },
      { filename: "convite.ics" },
      { contentType: "message/delivery-status" },
      { contentType: "application/pdf" },
    ],
  };
}

it("09/RN-APM-001 09/RN-APM-010 09/RN-APM-011 09/RN-APM-012 09/RN-APM-013 09/RN-APM-030 09/RN-APM-031 09/RN-APM-032: sincroniza e exibe a conversa em ordem apenas para a caixa e o escritório autorizados", async () => {
  vi.stubEnv("APP_ENCRYPTION_KEY", randomBytes(32).toString("hex"));
  const db = dbTeste;
  const { id: escritorioId } = await criarEscritorio(db);
  const { id: outroEscritorio } = await criarEscritorio(db, { codigo: "apmail-outro" });
  const usuarioId = 1n;
  await garantirUsuarioTeste(db, Number(usuarioId));
  await db.insert(usuarioEscritorio).values([{ escritorioId, usuarioId }, { escritorioId: outroEscritorio, usuarioId }]);
  const { id: pessoaId } = await criarPessoa(db, escritorioId, { nome: "Cliente do histórico" });
  const { id: outraPessoa } = await criarPessoa(db, outroEscritorio, { nome: "Cliente do outro escritório" });
  await db.insert(pessoaContato).values({ escritorioId, pessoaId, email: "cliente@example.test" });
  await db.insert(escritorioIntegracao).values({
    escritorioId,
    tipo: "apmail",
    config: { baseUrl: "https://apmail.example.test", emailIntegracao: "SINCRONIA@example.test" },
    segredoCifrado: cifrar("credencial-ficticia"),
  });
  await db.insert(apmailUsuario).values({
    escritorioId, usuarioId, caixas: [caixaId], caixasEm: agora,
  });
  const antiga = mensagem(idAntiga, "10:00");
  const nova = {
    ...mensagem(idNova, "14:00"),
    assignedToUser: { name: "Analista" },
    sentByUser: { name: "Atendente" },
  };
  const recente = mensagem("448dbe10-e6f2-4b5e-901d-266f223aedac", "15:00");
  let novaImportacao = false;
  const fake = new ApmailFake({
    mensagens: (_email, cursor) => cursor
      ? { items: novaImportacao ? [recente] : [], hasMore: false }
      : { items: [nova, antiga], nextCursor: "dia-25", hasMore: false },
    conversa: () => ({
      items: novaImportacao ? [recente, nova, { ...antiga, body: null }] : [nova, antiga],
      hasMore: false,
    }),
  });
  const criarCliente = vi.fn(() => fake);
  const sincronizar = (id: bigint, data: Date) => sincronizarEscritorioApmail({
    db, escritorioId: id, agora: data, criarCliente,
  });
  await expect(sincronizar(escritorioId, agora)).resolves.toMatchObject({ conversas: 1, mensagens: 2, erro: null });
  expect(fake.chamadas[0]).toMatchObject({ email: "sincronia@example.test" });
  expect(fake.chamadas.filter((c) => c.operacao === "conversa")).toHaveLength(1);
  await sincronizar(outroEscritorio, agora);
  expect(criarCliente).toHaveBeenCalledTimes(1);

  const escopo = { db, escritorioId, usuarioId, pessoaId };
  const [conversa] = await listarConversasApmail(escopo);
  expect(conversa).toMatchObject({ assunto: "Assunto 10:00", responsavelNome: "Analista", qtdMensagens: 2 });
  const detalhe = await obterConversaApmail({ ...escopo, conversaId: conversa!.id });
  expect(detalhe.profissionais).toEqual(["Analista", "Atendente"]);
  expect(detalhe.mensagens.map((m) => [m.apmailId, m.qtdAnexos, m.qtdImagensCorpo, m.temConvite])).toEqual([
    [idAntiga, 1, 1, true],
    [idNova, 1, 1, true],
  ]);
  expect(await db.select().from(apmailConversaEmail).where(eq(apmailConversaEmail.escritorioId, escritorioId))).toMatchObject([
    { email: "cliente@example.test" },
  ]);
  const estados = await db.select().from(apmailSincronizacao).where(eq(apmailSincronizacao.escritorioId, escritorioId));
  expect(estados).toEqual(expect.arrayContaining([
    expect.objectContaining({ cursor: "dia-25", concluidaEm: null }),
    expect.objectContaining({ cursor: null, concluidaEm: agora }),
  ]));
  novaImportacao = true;
  await expect(sincronizar(escritorioId, new Date(agora.getTime() + 300000))).resolves.toMatchObject({ erro: null });
  const atualizada = await obterConversaApmail({ ...escopo, conversaId: conversa!.id });
  expect(atualizada.conversa.qtdMensagens).toBe(3);
  expect(atualizada.mensagens[0]?.corpoTexto).toBe("Mensagem 10:00");
  await expect(listarConversasApmail({ ...escopo, escritorioId: outroEscritorio, pessoaId: outraPessoa })).resolves.toEqual([]);
  await db.update(apmailUsuario).set({ caixas: [] }).where(eq(apmailUsuario.escritorioId, escritorioId));
  await expect(obterConversaApmail({ ...escopo, conversaId: conversa!.id })).rejects.toMatchObject({ status: 403 });
  await expect(obterConversaApmail({ ...escopo, escritorioId: outroEscritorio, pessoaId: outraPessoa, conversaId: conversa!.id })).rejects.toMatchObject({ status: 404 });
});

it("09/RN-APM-010 09/RN-APM-011: retoma o cursor da última página concluída e repete a reconciliação após um dia", async () => {
  vi.stubEnv("APP_ENCRYPTION_KEY", randomBytes(32).toString("hex"));
  const db = dbTeste;
  const { id: escritorioId } = await criarEscritorio(db);
  const usuarioId = 1n;
  await garantirUsuarioTeste(db, Number(usuarioId));
  const [admin] = await db.insert(grupo).values({ nome: "Administrador", codigo: "admin" }).returning();
  await db.insert(usuarioGrupo).values({ usuarioId, grupoId: admin!.id });
  await db.insert(usuarioEscritorio).values({ escritorioId, usuarioId });
  await db.insert(apmailUsuario).values({ escritorioId, usuarioId, email: "ADMIN@example.test" });
  await db.insert(escritorioIntegracao).values({
    escritorioId, tipo: "apmail",
    config: { baseUrl: "https://apmail.example.test" },
    segredoCifrado: cifrar("credencial-ficticia"),
  });

  let indisponivel = true;
  const fake = new ApmailFake({
    mensagens: (_email, cursor) => {
      if (!cursor) return { items: [], nextCursor: "primeira", hasMore: true };
      if (indisponivel) throw new ErroApmail(429, 60);
      return { items: [], nextCursor: "fim", hasMore: false };
    },
  });
  const sincronizar = (minutos: number) => sincronizarEscritorioApmail({
    db, escritorioId, agora: new Date(agora.getTime() + minutos * 60000), criarCliente: () => fake,
  });
  await expect(sincronizar(0)).resolves.toMatchObject({ erro: expect.stringContaining("Limite") });
  const estado = () => db.select().from(apmailSincronizacao).where(eq(apmailSincronizacao.escritorioId, escritorioId));
  expect(await estado()).toMatchObject([{ cursor: "primeira", ultimoErro: expect.any(String) }]);
  expect(fake.chamadas.map(({ email, cursor }) => [email, cursor])).toEqual([
    ["admin@example.test", undefined], ["admin@example.test", "primeira"],
  ]);
  indisponivel = false;
  fake.chamadas.length = 0;
  await expect(sincronizar(5)).resolves.toMatchObject({ erro: null });
  expect(fake.chamadas.map(({ cursor }) => cursor)).toEqual(["primeira", undefined, "primeira"]);
  expect(await estado()).toEqual(expect.arrayContaining([
    expect.objectContaining({ cursor: "fim", ultimoErro: null, concluidaEm: null }),
    expect.objectContaining({ cursor: null, ultimoErro: null, concluidaEm: new Date(agora.getTime() + 300000) }),
  ]));
  fake.chamadas.length = 0;
  await sincronizar(10);
  expect(fake.chamadas.map(({ cursor }) => cursor)).toEqual(["fim"]);
  fake.chamadas.length = 0;
  await sincronizar(1445);
  expect(fake.chamadas.map(({ cursor }) => cursor)).toEqual(["fim", undefined, "primeira"]);
});

it("09/RN-APM-002 09/RN-APM-031: conserva as caixas durante falhas e revoga a visibilidade se o e-mail não estiver liberado", async () => {
  vi.stubEnv("APP_ENCRYPTION_KEY", randomBytes(32).toString("hex"));
  const db = dbTeste;
  const { id: escritorioId } = await criarEscritorio(db);
  const usuarioId = 1n;
  await garantirUsuarioTeste(db, Number(usuarioId));
  await db.update(usuario).set({ email: " PESSOAL@example.test " }).where(eq(usuario.id, usuarioId));
  await db.insert(usuarioEscritorio).values({ escritorioId, usuarioId });
  await db.insert(escritorioIntegracao).values({
    escritorioId, tipo: "apmail",
    config: { baseUrl: "https://apmail.example.test" },
    segredoCifrado: cifrar("credencial-ficticia"),
  });
  let resposta: 200 | 503 | 404 = 200;
  const fake = new ApmailFake({
    notificacoes: () => {
      if (resposta !== 200) throw new ErroApmail(resposta);
      return { mailboxes: [{ id: caixaId }] };
    },
  });
  const consultar = (segundos: number) => atualizarCaixasApmail({
    db, escritorioId, usuarioId, agora: new Date(agora.getTime() + segundos * 1000),
    criarCliente: () => fake,
  });
  await expect(consultar(0)).resolves.toEqual([caixaId]);
  await expect(consultar(59)).resolves.toEqual([caixaId]);
  expect(fake.chamadas).toEqual([{ operacao: "notificacoes", email: "pessoal@example.test" }]);
  resposta = 503;
  await expect(consultar(60)).resolves.toEqual([caixaId]);
  resposta = 404;
  await expect(consultar(61)).resolves.toEqual([]);
  const [vinculo] = await db.select().from(apmailUsuario).where(eq(apmailUsuario.escritorioId, escritorioId));
  expect(vinculo).toMatchObject({ caixas: [], avisos: true, caixasEm: new Date(agora.getTime() + 61000) });
});
