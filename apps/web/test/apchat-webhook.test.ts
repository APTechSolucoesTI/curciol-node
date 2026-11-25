import { randomBytes } from "node:crypto";
import { apchatWebhookEvento, escritorioIntegracao } from "@curciol/db/schema";
import { cifrar } from "@curciol/core/cripto";
import { asc, eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { criarEscritorio } from "../../../packages/db/test/fixtures.ts";
import { dbTeste } from "../../../packages/db/test/setup.ts";
import { criarWebhookApchat } from "../src/lib/api/apchat-webhook.ts";

const url = "https://curciol.example.test/api/webhooks/apchat";
const ip = "192.0.2.17";
const agora = () => new Date("2026-11-25T12:00:00Z");

beforeEach(() => {
  vi.stubEnv("APP_ENCRYPTION_KEY", randomBytes(32).toString("hex"));
  vi.stubEnv("TRUST_PROXY", "1");
  vi.stubEnv("APP_ENV", "homologacao");
});
afterEach(() => vi.unstubAllEnvs());

async function configurar(
  codigo: string,
  ipsWebhook: string[] = [],
  chave = randomBytes(32).toString("hex"),
) {
  const { id } = await criarEscritorio(dbTeste, { codigo });
  await dbTeste.insert(escritorioIntegracao).values({
    escritorioId: id,
    tipo: "apchat",
    config: { urlApi: "https://apchat.example.test/ficticio" },
    segredoCifrado: cifrar(
      JSON.stringify({
        token: "credencial-ficticia",
        chaveWebhook: chave,
        ipsWebhook,
      }),
    ),
  });
  return { id, chave };
}

function pedido(
  corpo: unknown,
  {
    chave,
    endereco = ip,
    legado = false,
    bruto = false,
  }: {
    chave?: string;
    endereco?: string;
    legado?: boolean;
    bruto?: boolean;
  } = {},
) {
  const destino = new URL(url);
  const headers = new Headers({
    "content-type": "application/json",
    "x-real-ip": endereco,
  });
  if (chave) {
    if (legado) destino.searchParams.set("chave", chave);
    else headers.set("x-apchat-key", chave);
  }
  return new Request(destino, {
    method: "POST",
    headers,
    body: bruto ? String(corpo) : JSON.stringify(corpo),
  });
}

it("13/RN-SEG-013: autentica o webhook por chave e aceita somente IPs confiáveis do escritório", async () => {
  const a = await configurar("webhook-auth", [ip]);
  const receber = criarWebhookApchat(() => dbTeste, agora);
  const corpo = {
    method: "message",
    ticket: { id: 42 },
    msg: { fromMe: false },
  };
  expect((await receber(pedido(corpo))).status).toBe(401);
  expect((await receber(pedido(corpo, { chave: "z".repeat(64) }))).status).toBe(
    401,
  );
  expect(
    (await receber(pedido(corpo, { chave: a.chave, endereco: "192.0.2.88" })))
      .status,
  ).toBe(403);
  vi.stubEnv("TRUST_PROXY", "0");
  expect((await receber(pedido(corpo, { chave: a.chave }))).status).toBe(403);
  vi.stubEnv("TRUST_PROXY", "1");
  const resposta = await receber(
    pedido(corpo, { chave: a.chave, legado: true }),
  );
  expect(resposta.status).toBe(200);
  expect(await resposta.json()).toEqual({ ok: true });
  expect((await receber(pedido(corpo, { chave: a.chave }))).status).toBe(200);
  expect(
    await dbTeste
      .select()
      .from(apchatWebhookEvento)
      .where(eq(apchatWebhookEvento.escritorioId, a.id)),
  ).toHaveLength(1);
  await configurar("webhook-chave-duplicada", [], a.chave);
  expect((await receber(pedido(corpo, { chave: a.chave }))).status).toBe(401);
});

it("13/RN-SEG-013: exige IP em produção e recusa evento fora da janela de cinco minutos", async () => {
  vi.stubEnv("APP_ENV", "producao");
  const semIps = await configurar("webhook-producao-sem-ips");
  const comIps = await configurar("webhook-producao-com-ips", [ip]);
  const receber = criarWebhookApchat(() => dbTeste, agora);
  const evento = { eventId: "horario-ficticio", method: "message" };
  expect((await receber(pedido(evento, { chave: semIps.chave }))).status).toBe(
    403,
  );
  const antigo = { ...evento, timestamp: "2026-11-25T11:54:59Z" };
  expect((await receber(pedido(antigo, { chave: comIps.chave }))).status).toBe(
    400,
  );
  const futuro = { ...evento, timestamp: "2026-11-25T12:05:01Z" };
  expect((await receber(pedido(futuro, { chave: comIps.chave }))).status).toBe(
    400,
  );
  const noLimite = {
    ...evento,
    timestamp: Date.parse("2026-11-25T11:55:00Z") / 1000,
  };
  expect(
    (await receber(pedido(noLimite, { chave: comIps.chave }))).status,
  ).toBe(200);
  expect(await dbTeste.select().from(apchatWebhookEvento)).toHaveLength(1);
});

it("deduplica o evento por escritório e registra os metadados de cada tipo", async () => {
  const a = await configurar("webhook-eventos-a");
  const b = await configurar("webhook-eventos-b");
  const receber = criarWebhookApchat(() => dbTeste, agora);
  const base = { ticket: { id: "42" }, escritorioId: String(b.id) };
  const eventos = [
    {
      ...base,
      eventId: "evento-1",
      method: "message",
      msg: { fromMe: false, body: "Texto fictício" },
    },
    { ...base, eventId: "evento-2", method: "message", msg: { fromMe: 1 } },
    { ...base, eventId: "evento-3", method: "message_send_uazapi" },
    { ...base, eventId: "evento-4", method: "ticket_updated" },
  ];
  for (const evento of eventos) {
    expect((await receber(pedido(evento, { chave: a.chave }))).status).toBe(
      200,
    );
  }
  expect(
    (
      await receber(
        pedido({ ...eventos[0], msg: { fromMe: true } }, { chave: a.chave }),
      )
    ).status,
  ).toBe(200);
  expect((await receber(pedido(eventos[0], { chave: b.chave }))).status).toBe(
    200,
  );
  const aRegistrados = await dbTeste
    .select()
    .from(apchatWebhookEvento)
    .where(eq(apchatWebhookEvento.escritorioId, a.id))
    .orderBy(asc(apchatWebhookEvento.id));
  expect(aRegistrados).toMatchObject([
    { metodo: "message", ticketId: 42n, deMim: false },
    { metodo: "message", ticketId: 42n, deMim: true },
    { metodo: "message_send_uazapi", ticketId: 42n, deMim: true },
    { metodo: "ticket_updated", ticketId: 42n, deMim: null },
  ]);
  expect(
    await dbTeste
      .select()
      .from(apchatWebhookEvento)
      .where(eq(apchatWebhookEvento.escritorioId, b.id)),
  ).toHaveLength(1);
});

it("rejeita método indevido, JSON inválido e corpos acima de 1 MiB", async () => {
  const a = await configurar("webhook-corpo");
  const receber = criarWebhookApchat(() => dbTeste, agora);
  expect((await receber(new Request(url))).status).toBe(405);
  expect(
    (await receber(pedido("{", { chave: a.chave, bruto: true }))).status,
  ).toBe(400);
  expect(
    (
      await receber(
        pedido(
          { method: "message", msg: { body: "x".repeat(1_048_576) } },
          {
            chave: a.chave,
          },
        ),
      )
    ).status,
  ).toBe(413);
  expect(await dbTeste.select().from(apchatWebhookEvento)).toEqual([]);
});

it("limita 300 pedidos por IP e abre uma nova janela no minuto seguinte", async () => {
  let tempo = agora();
  const receber = criarWebhookApchat(
    () => dbTeste,
    () => tempo,
  );
  const semChave = () => receber(pedido({ method: "message" }));
  const resultados = await Promise.all(Array.from({ length: 301 }, semChave));
  expect(resultados.filter(({ status }) => status === 401)).toHaveLength(300);
  expect(resultados.filter(({ status }) => status === 429)).toHaveLength(1);
  expect(
    (await receber(pedido({ method: "message" }, { endereco: "192.0.2.88" })))
      .status,
  ).toBe(401);
  tempo = new Date(tempo.getTime() + 60_000);
  expect((await semChave()).status).toBe(401);
}, 15_000);
