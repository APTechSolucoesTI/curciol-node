import { and, asc, eq } from "drizzle-orm";
import { emailEnvio, mensagem, mensagemSaida } from "@curciol/db/schema";
import { afterEach, expect, it, vi } from "vitest";
import { criarEscritorio } from "../../db/test/fixtures";
import { dbTeste } from "../../db/test/setup";
import { podeEnviar } from "../src/mensageria/ambiente";
import {
  despacharMensagens,
  enfileirarMensagem,
} from "../src/mensageria/outbox";

afterEach(() => vi.unstubAllEnvs());

async function criarMensagem() {
  const office = await criarEscritorio(dbTeste);
  const id = await dbTeste.transaction((tx) =>
    enfileirarMensagem(tx, {
      escritorioId: Number(office.id),
      canal: "email",
      destino: "cliente@example.test",
      payload: { assunto: "Teste" },
      origem: { tipo: "teste", id: 3n },
    }),
  );
  return { id, escritorioId: office.id };
}

async function consultar({
  id,
  escritorioId,
}: Awaited<ReturnType<typeof criarMensagem>>) {
  const [registro] = await dbTeste.query.mensagemSaida.findMany({
    where: (t, { and }) => and(eq(t.id, id), eq(t.escritorioId, escritorioId)),
  });
  return registro;
}

it("13/RN-PERF-006: dois despachantes em paralelo não enviam duas vezes", async () => {
  vi.stubEnv("APP_ENV", "producao");
  const mensagem = await criarMensagem();
  const email = vi.fn(async () => {});
  await Promise.all([
    despacharMensagens({ db: dbTeste, email }),
    despacharMensagens({ db: dbTeste, email }),
  ]);
  expect(email).toHaveBeenCalledTimes(1);
  expect((await consultar(mensagem)).status).toBe("enviado");
});

it("13/RN-PERF-006: uma falha de persistência preserva os envios concluídos antes dela", async () => {
  vi.stubEnv("APP_ENV", "producao");
  const primeira = await criarMensagem();
  const { escritorioId } = primeira;
  const [origem] = await dbTeste
    .insert(mensagem)
    .values({
      escritorioId,
      tipoMensagem: "WHATSAPP",
      destino: "5511999990000",
    })
    .returning({ id: mensagem.id });
  const segunda = await dbTeste.transaction((tx) =>
    enfileirarMensagem(tx, {
      escritorioId,
      canal: "whatsapp",
      destino: "5511999990000",
      origem: { tipo: "mensagem", id: origem.id },
      payload: { texto: "Mensagem fictícia" },
    }),
  );
  const email = vi.fn(async () => {});
  const whatsapp = vi.fn(async () => ({
    status: 200,
    mensagemId: "ficticia",
    ticketId: 9223372036854775808n,
  }));
  await expect(
    despacharMensagens({ db: dbTeste, escritorioId, email, whatsapp }),
  ).rejects.toThrow();
  expect(email).toHaveBeenCalledTimes(1);
  expect(whatsapp).toHaveBeenCalledTimes(1);
  expect(await consultar(primeira)).toMatchObject({
    status: "enviado",
    tentativas: 1,
  });
  expect(await consultar({ id: segunda, escritorioId })).toMatchObject({
    status: "pendente",
    tentativas: 0,
  });
  const aceito = vi.fn(async () => ({
    status: 200,
    mensagemId: "ficticia",
    ticketId: 42n,
  }));
  await expect(
    despacharMensagens({ db: dbTeste, escritorioId, email, whatsapp: aceito }),
  ).resolves.toMatchObject({ enviadas: 1 });
  expect(email).toHaveBeenCalledTimes(1);
  expect(aceito.mock.calls).toHaveLength(1);
});

it("08/RN-AMB-001 e 11/RN-INF-001: só produção explícita permite qualquer destino", () => {
  vi.stubEnv("APP_ENV", undefined);
  vi.stubEnv("DESTINOS_TESTE", "");
  expect(podeEnviar("cliente@example.test", "email")).toBe(false);
  vi.stubEnv("APP_ENV", "producao");
  expect(podeEnviar("cliente@example.test", "email")).toBe(true);
});

it("08/RN-AMB-002: homologação sem lista bloqueia o envio", async () => {
  vi.stubEnv("APP_ENV", "homologacao");
  vi.stubEnv("DESTINOS_TESTE", "");
  const mensagem = await criarMensagem();
  const email = vi.fn(async () => {});
  await despacharMensagens({ db: dbTeste, email });
  expect(email).not.toHaveBeenCalled();
  expect((await consultar(mensagem)).status).toBe("bloqueado_ambiente");
  expect(podeEnviar("cliente@example.test", "email")).toBe(false);
});

it("08/RN-AMB-003: fora de produção usa apenas destinos da lista", () => {
  vi.stubEnv("APP_ENV", "desenvolvimento");
  vi.stubEnv("DESTINOS_TESTE", "+55 (11) 99999-0000; equipe@example.test");
  expect(podeEnviar("11999990000", "whatsapp")).toBe(true);
  expect(podeEnviar("equipe@example.test", "email")).toBe(true);
  expect(podeEnviar("contato@example.test", "email")).toBe(false);
});

it("o prefixo internacional explícito não equivale a um telefone brasileiro", () => {
  vi.stubEnv("APP_ENV", "homologacao");
  vi.stubEnv("DESTINOS_TESTE", "+1 202 555 0100");
  expect(podeEnviar("+1 202 555 0100", "whatsapp")).toBe(true);
  expect(podeEnviar("+55 12 0255 50100", "whatsapp")).toBe(false);
});

it("13/RN-ARQ-003: aplica 1, 5, 15 e 60 min e fecha a fila na quinta falha", async () => {
  vi.stubEnv("APP_ENV", "producao");
  const mensagem = await criarMensagem();
  const email = vi.fn(async () => {
    throw new Error("falha simulada");
  });
  const atrasos = [1, 5, 15, 60];
  let agora = new Date(Date.now() + 60_000);
  for (let indice = 0; indice < atrasos.length; indice++) {
    await despacharMensagens({ db: dbTeste, email, agora });
    const registro = await consultar(mensagem);
    expect(registro.status).toBe("pendente");
    expect(registro.tentativas).toBe(indice + 1);
    expect(registro.proximaTentativaEm.getTime()).toBe(
      agora.getTime() + atrasos[indice] * 60_000,
    );
    agora = registro.proximaTentativaEm;
  }
  await despacharMensagens({ db: dbTeste, email, agora });
  expect(await consultar(mensagem)).toMatchObject({
    status: "falhou",
    tentativas: 5,
  });
  expect(email).toHaveBeenCalledTimes(5);
});

it("09/RN-EML-004: registra bloqueio de ambiente após uma tentativa SMTP falha", async () => {
  vi.stubEnv("APP_ENV", "producao");
  const { id, escritorioId } = await criarMensagem();
  const email = vi.fn(async () => {
    throw new Error("Falha fictícia");
  });
  const agora = new Date(Date.now() + 60_000);
  await despacharMensagens({ db: dbTeste, escritorioId, email, agora });
  vi.stubEnv("APP_ENV", "homologacao");
  vi.stubEnv("DESTINOS_TESTE", "");
  await despacharMensagens({
    db: dbTeste,
    escritorioId,
    email,
    agora: new Date(agora.getTime() + 60_000),
  });
  expect(email).toHaveBeenCalledTimes(1);
  expect(await consultar({ id, escritorioId })).toMatchObject({
    status: "bloqueado_ambiente",
    tentativas: 1,
  });
  const historico = await dbTeste
    .select({ status: emailEnvio.status, tentativa: emailEnvio.tentativa })
    .from(emailEnvio)
    .where(
      and(
        eq(emailEnvio.escritorioId, escritorioId),
        eq(emailEnvio.mensagemSaidaId, id),
      ),
    )
    .orderBy(asc(emailEnvio.id));
  expect(historico).toEqual([
    { status: "falhou", tentativa: 1 },
    { status: "rejeitado", tentativa: 0 },
  ]);
});
