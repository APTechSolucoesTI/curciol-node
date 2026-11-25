import { randomBytes } from "node:crypto";
import { escritorioIntegracao } from "@curciol/db/schema";
import { ApchatApiFake } from "@curciol/integrations/apchat";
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
