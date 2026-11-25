import { randomBytes } from "node:crypto";
import { escritorioIntegracao, mensagem } from "@curciol/db/schema";
import { ApchatApiFake, ApchatBancoFake } from "@curciol/integrations/apchat";
import { afterEach, expect, it, vi } from "vitest";
import { criarEscritorio } from "../../db/test/fixtures.ts";
import { dbTeste } from "../../db/test/setup.ts";
import { cifrar } from "../src/cripto.ts";
import { criarAdaptadorWhatsapp } from "../src/mensageria/apchat.ts";
import {
  despacharMensagens,
  enfileirarMensagem,
} from "../src/mensageria/outbox.ts";

afterEach(() => vi.unstubAllEnvs());

it("08/RN-WA-013: a saída WhatsApp resolve a configuração cifrada por escritório e usa chave estável", async () => {
  vi.stubEnv("APP_ENCRYPTION_KEY", randomBytes(32).toString("hex"));
  vi.stubEnv("APP_ENV", "homologacao");
  vi.stubEnv("DESTINOS_TESTE", "+55 (11) 99999-0000");
  const a = await criarEscritorio(dbTeste, { codigo: "apchat-saida-a" });
  const b = await criarEscritorio(dbTeste, { codigo: "apchat-saida-b" });
  const token = "credencial-de-teste";
  const urlApi = "https://api.example.test/integracao";
  await dbTeste.insert(escritorioIntegracao).values({
    escritorioId: a.id,
    tipo: "apchat",
    config: { urlApi },
    segredoCifrado: cifrar(JSON.stringify({ token })),
  });
  const fake = new ApchatApiFake();
  const criarApi = vi.fn(() => fake);
  const whatsapp = criarAdaptadorWhatsapp(dbTeste, criarApi);
  const id = await dbTeste.transaction((tx) =>
    enfileirarMensagem(tx, {
      escritorioId: Number(a.id),
      canal: "whatsapp",
      destino: "(11) 99999-0000",
      payload: { texto: "Mensagem fictícia" },
    }),
  );
  await expect(
    despacharMensagens({ db: dbTeste, whatsapp }),
  ).resolves.toMatchObject({ enviadas: 1, falhas: 0 });
  expect(criarApi).toHaveBeenCalledExactlyOnceWith({ urlApi, token });
  expect(fake.requisicoes).toEqual([
    {
      caminho: "",
      dados: {
        number: "5511999990000",
        body: "Mensagem fictícia",
        externalKey: "curciol-outbox-" + id,
        isClosed: true,
      },
    },
  ]);
  await expect(
    whatsapp({
      escritorioId: b.id,
      destino: "5511999990000",
      payload: { texto: "Outra unidade" },
      idempotencyKey: "outra",
    }),
  ).rejects.toThrow(/escritório/i);
  expect(criarApi).toHaveBeenCalledTimes(1);
  const tentativa = {
    escritorioId: a.id,
    destino: "5511999990000",
    payload: { texto: "Mensagem registrada", mensagemId: "25" },
    idempotencyKey: "curciol-outbox-26",
  };
  fake.programar(new Error("Conexão fictícia interrompida"));
  await expect(whatsapp(tentativa)).rejects.toMatchObject({ status: 0 });
  await whatsapp(tentativa);
  expect(
    fake.requisicoes.slice(1).map(({ dados }) => dados.externalKey),
  ).toEqual(["curciol-mensagem-25", "curciol-mensagem-25"]);
});

it("08/RN-BT-005 08/RN-BT-006 08/RN-WA-013: revalida a janela no despacho e confirma entrega no histórico", async () => {
  vi.stubEnv("APP_ENCRYPTION_KEY", randomBytes(32).toString("hex"));
  vi.stubEnv("APP_ENV", "producao");
  const { id: escritorioId } = await criarEscritorio(dbTeste);
  await dbTeste.insert(escritorioIntegracao).values({
    escritorioId,
    tipo: "apchat",
    config: { urlApi: "https://api.example.test/integracao" },
    segredoCifrado: cifrar(JSON.stringify({ token: "ficticio" })),
  });
  const [registro] = await dbTeste
    .insert(mensagem)
    .values({
      escritorioId,
      tipoMensagem: "WHATSAPP",
      destino: "5511999990000",
      template: "Olá\n\n[Sim]  [Não]",
    })
    .returning();
  await dbTeste.transaction((tx) =>
    enfileirarMensagem(tx, {
      escritorioId: Number(escritorioId),
      canal: "whatsapp",
      destino: registro.destino,
      origem: { tipo: "mensagem", id: registro.id },
      payload: {
        tipo: "botoes",
        mensagemId: String(registro.id),
        texto: "Olá",
        botoes: ["Sim", "Não"],
        ticketId: 42,
      },
    }),
  );
  const api = new ApchatApiFake();
  api.programar({
    status: 200,
    corpo: JSON.stringify({
      data: { messageId: "wamid.ficticio", ticketId: 42 },
    }),
  });
  const banco = new ApchatBancoFake();
  banco.programar("wabaDaIntegracao", [{ canal_id: 70, tipo: "waba" }]);
  banco.programar("ultimoTicket", [{ id: 42 }]);
  banco.programar("mensagemClienteRecente", []);
  const whatsapp = criarAdaptadorWhatsapp(
    dbTeste,
    () => api,
    () => banco,
  );
  await expect(
    despacharMensagens({ db: dbTeste, whatsapp }),
  ).resolves.toMatchObject({ enviadas: 1 });
  expect(api.requisicoes[0]).toMatchObject({
    caminho: "",
    dados: { body: "Olá" },
  });
  const [atual] = await dbTeste.select().from(mensagem);
  expect(atual).toMatchObject({
    template: "Olá",
    entrega: "A",
    apchatMensagemId: "wamid.ficticio",
    apchatTicketId: 42n,
  });
  banco.programar("wabaDaIntegracao", [
    {
      canal_id: 70,
      tipo: "waba",
      waba_id: "12345",
      token: "ficticio",
    },
  ]);
  await dbTeste.transaction((tx) =>
    enfileirarMensagem(tx, {
      escritorioId,
      canal: "whatsapp",
      destino: registro.destino,
      payload: {
        tipo: "template",
        wabaId: "12345",
        textoSemBotoes: "Consulta",
        template: { name: "consulta", language: { code: "pt_BR" } },
      },
    }),
  );
  await expect(
    despacharMensagens({ db: dbTeste, whatsapp }),
  ).resolves.toMatchObject({ enviadas: 1 });
  expect(api.requisicoes[1]).toMatchObject({
    caminho: "",
    dados: { body: "Consulta" },
  });
});
