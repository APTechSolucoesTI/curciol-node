import {
  agenda,
  agendamento,
  estadoAgenda,
  mensagem,
  mensagemSaida,
  pessoa,
  templateEscritorio,
} from "@curciol/db/schema";
import { ApchatBancoFake } from "@curciol/integrations/apchat";
import { eq } from "drizzle-orm";
import { afterEach, expect, it, vi } from "vitest";
import { criarEscritorio, criarPessoa } from "../../db/test/fixtures.ts";
import { dbTeste } from "../../db/test/setup.ts";
import {
  enfileirarWhatsappAgendamento,
  normalizarNumeroWhatsapp,
} from "../src/mensageria/mensagem.service.ts";
import { semearTemplatesPadrao } from "@curciol/db/seed/templates";
import { despacharMensagens } from "../src/mensageria/outbox.ts";

afterEach(() => vi.unstubAllEnvs());

it("08/RN-WA-008 08/RN-WA-009: valida DDD e algarismo móvel e conserva a forma canônica", () => {
  expect(normalizarNumeroWhatsapp("(19) 99876-5432")).toBe("5519998765432");
  expect(normalizarNumeroWhatsapp("019 3333-4444")).toBe("551933334444");
  expect(normalizarNumeroWhatsapp("551998765432")).toBe("5519998765432");
  expect(normalizarNumeroWhatsapp("(19) 89876-5432")).toBeUndefined();
});

it("08/RN-WA-001 08/RN-WA-002 08/RN-WA-006 08/RN-WA-012 08/RN-WA-013 08/RN-BT-004 08/RN-BT-005 08/RN-BT-006: autoriza destino e põe no outbox texto ou botões conforme a janela oficial", async () => {
  vi.stubEnv("APP_ENV", "producao");
  const escritorio = await criarEscritorio(dbTeste);
  await dbTeste.transaction((tx) => semearTemplatesPadrao(tx, escritorio.id));
  const cliente = await criarPessoa(dbTeste, escritorio.id, {
    nome: "Maria",
    telefone: "(19) 99876-5432",
  });
  const [estado] = await dbTeste
    .insert(estadoAgenda)
    .values({
      escritorioId: escritorio.id,
      codigo: "agendado",
      nome: "Agendado",
      cor: "azul",
    })
    .returning();
  const [horario] = await dbTeste
    .insert(agenda)
    .values({
      escritorioId: escritorio.id,
      profissionalId: cliente.id,
      nome: "Agenda de teste",
    })
    .returning();
  const [registro] = await dbTeste
    .insert(agendamento)
    .values({
      escritorioId: escritorio.id,
      agendaId: horario.id,
      clienteId: cliente.id,
      estadoAgendaId: estado.id,
      dtInicial: new Date("2026-11-25T17:00:00Z"),
      dtFinal: new Date("2026-11-25T18:00:00Z"),
    })
    .returning();
  const [template] = await dbTeste
    .update(templateEscritorio)
    .set({ botoes: "Sim\nNão" })
    .where(eq(templateEscritorio.chave, "WHATSAPP_CONFIRMACAO_AGENDAMENTO"))
    .returning();
  const banco = new ApchatBancoFake();
  const canal = {
    canal_id: 70,
    tipo: "waba",
    waba_id: "12345",
    token: "ficticio",
    versao: null,
  };
  banco.programar("wabaDaIntegracao", [{ ...canal, tipo: "nao-oficial" }]);
  banco.programar("ultimoTicket", [{ id: 99 }]);
  const agora = new Date("2026-11-25T12:00:00Z");
  const enviar = (destino?: string) =>
    enfileirarWhatsappAgendamento(
      dbTeste,
      escritorio.id,
      {
        agendamentoId: registro.id,
        templateId: template.id,
        destino,
      },
      { agora, bancoApchat: banco },
    );
  await expect(enviar()).rejects.toMatchObject({ status: 422 });
  await dbTeste
    .update(pessoa)
    .set({ aceitaReceberMensagensWhatsapp: true })
    .where(eq(pessoa.id, cliente.id));
  await expect(enviar("(19) 99876-0000")).rejects.toMatchObject({
    status: 422,
  });
  await expect(enviar()).rejects.toMatchObject({ status: 422 });
  expect(await dbTeste.select().from(mensagemSaida)).toEqual([]);
  banco.programar("wabaDaIntegracao", [canal]);
  banco.programar("mensagemClienteRecente", []);
  const semBotoes = await enviar();
  banco.programar("mensagemClienteRecente", [{ recente: true }]);
  const comBotoes = await enviar();
  expect(semBotoes.template).toContain("25/11/2026 14:00");
  expect(semBotoes.template).not.toContain("[Sim]");
  expect(comBotoes.template).toContain("[Sim]  [Não]");
  const fila = await dbTeste.select().from(mensagemSaida);
  expect(fila.map(({ payload, destino }) => ({ payload, destino }))).toEqual(
    expect.arrayContaining([
      {
        destino: "5519998765432",
        payload: expect.objectContaining({
          tipo: "texto",
          mensagemId: String(semBotoes.id),
        }),
      },
      {
        destino: "5519998765432",
        payload: expect.objectContaining({
          tipo: "botoes",
          botoes: ["Sim", "Não"],
          ticketId: 99,
          mensagemId: String(comBotoes.id),
        }),
      },
    ]),
  );
  expect(await dbTeste.select().from(mensagem)).toHaveLength(2);
  expect(
    banco.consultas.find(
      ({ operacao }) => operacao === "mensagemClienteRecente",
    )?.parametros,
  ).toEqual([
    ["5519998765432", "551998765432"],
    70,
    "2026-11-24T12:00:00.000Z",
    "2026-11-25T12:00:00.000Z",
  ]);
  await dbTeste
    .update(pessoa)
    .set({ aceitaReceberMensagensWhatsapp: false })
    .where(eq(pessoa.id, cliente.id));
  const whatsapp = vi.fn(async () => {});
  await despacharMensagens({ db: dbTeste, whatsapp });
  expect(whatsapp).not.toHaveBeenCalled();
  expect(
    (await dbTeste.select().from(mensagemSaida)).map(({ status }) => status),
  ).toEqual(["falhou", "falhou"]);
});
