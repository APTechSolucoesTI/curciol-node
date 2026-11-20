import { eq } from "drizzle-orm";
import { mensagemSaida } from "@curciol/db/schema";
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

it("aplica 1, 5, 15 e 60 min e fecha a fila na quinta falha", async () => {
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
