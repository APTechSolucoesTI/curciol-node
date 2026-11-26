import {
  agenda,
  agendamento,
  estadoAgenda,
  estadoAgendamento,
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
  listarTemplatesEnvio,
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

it("08/RN-WA-001 08/RN-WA-002 08/RN-WA-004 08/RN-WA-005 08/RN-WA-006 08/RN-WA-007 08/RN-WA-012 08/RN-WA-013 08/RN-WA-014 08/RN-BT-004 08/RN-BT-005 08/RN-BT-006: autoriza destino, preserva o template e registra envio e lembrete", async () => {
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
  await dbTeste
    .update(pessoa)
    .set({ aceitaReceberMensagensWhatsapp: true })
    .where(eq(pessoa.id, cliente.id));
  await dbTeste
    .update(templateEscritorio)
    .set({ botoes: null })
    .where(eq(templateEscritorio.id, template.id));
  const manual = (textoManual: string) =>
    enfileirarWhatsappAgendamento(
      dbTeste,
      escritorio.id,
      {
        agendamentoId: registro.id,
        templateId: template.id,
        textoManual,
      },
      { agora },
    );
  await expect(manual("Pode responder simplesmente.")).rejects.toMatchObject({
    codigo: "whatsapp_resposta_manual",
  });
  await expect(manual("Responda NÃO, {{cliente}}.")).resolves.toMatchObject({
    templateEscritorioId: template.id,
    template: "Responda NÃO, Maria.",
  });
  await dbTeste
    .update(templateEscritorio)
    .set({ origem: "META" })
    .where(eq(templateEscritorio.id, template.id));
  await expect(manual("Responda SIM.")).rejects.toMatchObject({
    codigo: "whatsapp_texto_meta",
  });
  await dbTeste
    .update(templateEscritorio)
    .set({ origem: "CURCIOL" })
    .where(eq(templateEscritorio.id, template.id));
  vi.stubEnv("APP_ENV", "homologacao");
  vi.stubEnv("DESTINOS_TESTE", "5519999990000");
  await expect(enviar(cliente.telefone!)).resolves.toMatchObject({
    destino: "5519999990000",
  });
  vi.stubEnv("DESTINOS_TESTE", "");
  await expect(enviar(cliente.telefone!)).rejects.toMatchObject({
    status: 422,
  });
  vi.stubEnv("APP_ENV", "producao");

  const [confirmado] = await dbTeste
    .insert(estadoAgenda)
    .values({
      escritorioId: escritorio.id,
      codigo: "confirmado",
      nome: "Confirmado",
      cor: "verde",
    })
    .returning();
  await dbTeste
    .update(agendamento)
    .set({ estadoAgendaId: confirmado.id })
    .where(eq(agendamento.id, registro.id));
  const [lembrete] = await listarTemplatesEnvio(
    dbTeste,
    escritorio.id,
    "WHATSAPP",
    "confirmado",
  );
  await enfileirarWhatsappAgendamento(
    dbTeste,
    escritorio.id,
    { agendamentoId: registro.id, templateId: lembrete.id },
    { agora },
  );
  const adaptador = vi.fn(async () => ({
    status: 200,
    mensagemId: null,
    ticketId: null,
  }));
  await despacharMensagens({ db: dbTeste, whatsapp: adaptador });
  expect(await dbTeste.select().from(estadoAgendamento)).toMatchObject([
    { evento: "LEMBRETE_ENVIADO", observacao: "WhatsApp para (19) 99876-5432" },
  ]);
});

it("08/RN-WA-003: oferece somente templates habilitados do canal, em ordem de cadastro", async () => {
  const { id } = await criarEscritorio(dbTeste);
  const outro = await criarEscritorio(dbTeste, {
    codigo: "outro-modelos-envio",
  });
  const modelos = await dbTeste
    .insert(templateEscritorio)
    .values([
      {
        escritorioId: id,
        chave: "CONSULTA",
        descricao: "Consulta",
        tipoTemplate: "EMAIL",
      },
      {
        escritorioId: id,
        chave: "EMAIL_CREDENCIAIS",
        descricao: "Oculto",
        tipoTemplate: "EMAIL",
      },
      {
        escritorioId: id,
        chave: "FICHA",
        descricao: "Ficha",
        tipoTemplate: "EMAIL",
      },
      {
        escritorioId: id,
        chave: "LEMBRETE",
        descricao: "Inativo",
        tipoTemplate: "EMAIL",
        habilitado: false,
      },
      {
        escritorioId: id,
        chave: "WHATSAPP",
        descricao: "WhatsApp",
        tipoTemplate: "WHATSAPP",
      },
      {
        escritorioId: outro.id,
        chave: "CONSULTA",
        descricao: "Outro",
        tipoTemplate: "EMAIL",
      },
    ])
    .returning();
  const lista = await listarTemplatesEnvio(dbTeste, id, "EMAIL");
  expect(lista.map(({ id }) => id)).toEqual([modelos[0].id, modelos[2].id]);
});
