import { and, eq } from "drizzle-orm";
import { afterEach, expect, it, vi } from "vitest";
import {
  agenda,
  agendamento,
  agendamentoProcedimento,
  atendimento,
  auditoria,
  convidado,
  estadoAgendamento,
  estadoAgenda,
  escritorioIntegracao,
  mensagem,
  mensagemAgendada,
  mensagemSaida,
  notificacao,
  pessoa,
  parceiro,
  procedimento,
  procedimentoPreco,
  templateEscritorio,
  usuario,
  usuarioEscritorio,
} from "../../db/src/schema/index.ts";
import { semearAgenda } from "../../db/src/seed/agenda.ts";
import { semearTemplatesPadrao } from "@curciol/db/seed/templates";
import { ApchatBancoFake } from "@curciol/integrations/apchat";
import { criarCliente, criarEscritorio, criarProfissional } from "../../db/test/fixtures.ts";
import { dbTeste } from "../../db/test/setup.ts";
import {
  alterarEstadoAgendamento,
  criarAgendamento,
  editarAgendamento,
  excluirAgendamento,
} from "../src/agenda/agendamento.service.ts";
import { datasDaRepeticao } from "../src/agenda/repeticao.ts";
import type { Contexto } from "../src/contexto.ts";
import { numerosAguardandoApchat, processarRespostasApchat } from "../src/mensageria/respostas-apchat.service.ts";
import { agendarLembreteWhatsapp, processarLembretesWhatsapp } from "../src/mensageria/lembrete.service.ts";
import { despacharMensagens, enfileirarMensagem } from "../src/mensageria/outbox.ts";
import { enfileirarWhatsappAgendamento } from "../src/mensageria/mensagem.service.ts";

function horario(dia: string, hora = "10") {
  return {
    inicio: new Date(dia + "T" + hora + ":00:00-03:00"),
    fim: new Date(dia + "T" + hora + ":30:00-03:00"),
  };
}

afterEach(() => vi.unstubAllEnvs());

it("02/RN-AG-050: a criação de um agendamento autorizado grava a confirmação e a saída no mesmo escopo", async () => {
  vi.stubEnv("APP_ENV", "producao");
  const { ctx, dados, escritorioId } = await preparar("confirmacao-apchat");
  await dbTeste.transaction((tx) => semearTemplatesPadrao(tx, escritorioId));
  await dbTeste.insert(escritorioIntegracao).values({
    escritorioId, tipo: "apchat", config: {}, segredoCifrado: Buffer.from("fixture"),
  });
  await dbTeste.update(pessoa).set({
    aceitaReceberMensagensWhatsapp: true, telefone: "(19) 99876-5432",
  }).where(eq(pessoa.id, dados.clienteId));
  const { criados: [reserva] } = await criarAgendamento(ctx, dados);
  const [registro] = await dbTeste.select().from(mensagem).where(eq(mensagem.escritorioId, escritorioId));
  expect(registro).toMatchObject({ agendamentoId: reserva.id, escritorioId, destino: "5519998765432", entrega: null });
  const [saida] = await dbTeste.select().from(mensagemSaida).where(eq(mensagemSaida.escritorioId, escritorioId));
  expect(saida).toMatchObject({ escritorioId, origemId: registro.id, status: "pendente" });
});

it("encerra confirmações e envios pendentes quando o cliente do agendamento muda", async () => {
  vi.stubEnv("APP_ENV", "producao");
  const { ctx, dados, escritorioId } = await preparar("apchat-troca-cliente");
  await dbTeste.transaction((tx) => semearTemplatesPadrao(tx, escritorioId));
  await dbTeste.insert(escritorioIntegracao).values({
    escritorioId, tipo: "apchat", config: {}, segredoCifrado: Buffer.from("fixture"),
  });
  const novoCliente = await criarCliente(dbTeste, escritorioId);
  await dbTeste.update(pessoa).set({
    aceitaReceberMensagensWhatsapp: true, telefone: "(19) 99876-5432",
  }).where(eq(pessoa.id, dados.clienteId));
  await dbTeste.update(pessoa).set({
    aceitaReceberMensagensWhatsapp: true, telefone: "(19) 99875-5555",
  }).where(eq(pessoa.id, novoCliente.id));
  const { criados: [reserva] } = await criarAgendamento(ctx, dados);
  const [pendente] = await dbTeste.select().from(mensagem)
    .where(eq(mensagem.escritorioId, escritorioId));
  const [enviada] = await dbTeste.insert(mensagem).values({
    escritorioId, agendamentoId: reserva.id,
    templateEscritorioId: pendente.templateEscritorioId,
    tipoMensagem: "WHATSAPP", destino: pendente.destino,
    entrega: "A", enviadoEm: ctx.agora,
  }).returning();
  const agora = new Date("2026-11-22T15:04:00Z");
  await editarAgendamento({ ...ctx, agora }, reserva.id, { clienteId: novoCliente.id });

  const enviar = vi.fn(async () => {});
  await despacharMensagens({
    db: dbTeste, escritorioId, agora: new Date("2099-01-01T00:00:00Z"), whatsapp: enviar,
  });
  const banco = new ApchatBancoFake();
  const consultar = vi.spyOn(banco, "conversaDepois").mockResolvedValue([
    { id: 21, fromMe: false, body: "sim", createdAt: "2026-11-22T15:05:00Z" },
  ]);
  await processarRespostasApchat(dbTeste, escritorioId, banco, {
    agora: new Date("2026-11-22T15:06:00Z"), requestId: ctx.requestId,
  });
  expect(enviar).not.toHaveBeenCalled();
  expect(consultar).not.toHaveBeenCalled();
  expect(await dbTeste.select().from(atendimento)
    .where(eq(atendimento.escritorioId, escritorioId))).toHaveLength(0);
  const registros = await dbTeste.select().from(mensagem)
    .where(eq(mensagem.escritorioId, escritorioId));
  expect(registros).toHaveLength(2);
  expect(registros).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: pendente.id, resposta: "ENCERRADA" }),
    expect.objectContaining({ id: enviada.id, resposta: "ENCERRADA" }),
  ]));
});

it("02/RN-AG-051 08/RN-LB-001 08/RN-LB-002 08/RN-LB-003: valida, enfileira sem duplicar e cancela lembretes antigos", async () => {
  vi.stubEnv("APP_ENV", "producao");
  const { ctx, dados, escritorioId } = await preparar("lembrete-apchat");
  await dbTeste.transaction((tx) => semearTemplatesPadrao(tx, escritorioId));
  await dbTeste.update(pessoa).set({
    aceitaReceberMensagensWhatsapp: true, telefone: "(19) 99876-5432",
  }).where(eq(pessoa.id, dados.clienteId));
  const { criados: [reserva] } = await criarAgendamento(ctx, dados);
  const [template] = await dbTeste.select().from(templateEscritorio).where(and(
    eq(templateEscritorio.escritorioId, escritorioId),
    eq(templateEscritorio.chave, "WHATSAPP_LEMBRETE_CONSULTA"),
  ));
  const enviarEm = new Date("2026-11-23T11:00:00Z");
  const entrada = { agendamentoId: reserva.id, templateId: template.id, enviarEm };
  await expect(agendarLembreteWhatsapp(ctx, entrada)).rejects.toMatchObject({ status: 422 });
  await alterarEstadoAgendamento(ctx, reserva.id, "confirmar");
  await expect(agendarLembreteWhatsapp(ctx, { ...entrada, enviarEm: reserva.dtInicial })).rejects.toMatchObject({ status: 422 });
  const lembrete = await agendarLembreteWhatsapp(ctx, entrada);
  expect(lembrete).toMatchObject({ situacao: "PENDENTE", destino: "5519998765432" });
  const agora = new Date("2026-11-23T11:00:00Z");
  const processar = () => processarLembretesWhatsapp({ ...ctx, agora });
  await processar();
  await processar();
  expect(await dbTeste.select().from(mensagemSaida)).toHaveLength(1);
  await dbTeste.update(mensagemSaida).set({ proximaTentativaEm: agora })
    .where(eq(mensagemSaida.escritorioId, escritorioId));
  await despacharMensagens({ db: dbTeste, escritorioId, agora, whatsapp: async () => {} });
  await processar();
  const [enviado] = await dbTeste.select().from(mensagemAgendada).where(eq(mensagemAgendada.id, lembrete.id));
  expect(enviado.situacao).toBe("ENVIADA");
  const outro = await agendarLembreteWhatsapp(ctx, entrada);
  await alterarEstadoAgendamento(ctx, reserva.id, "cancelar_confirmacao", { observacao: "Rever horário" });
  await alterarEstadoAgendamento(ctx, reserva.id, "confirmar");
  const [cancelado] = await dbTeste.select().from(mensagemAgendada).where(eq(mensagemAgendada.id, outro.id));
  expect(cancelado.situacao).toBe("CANCELADA");
  const falhando = await agendarLembreteWhatsapp(ctx, entrada);
  await dbTeste.update(templateEscritorio).set({ habilitado: false }).where(eq(templateEscritorio.id, template.id));
  for (let tentativa = 0; tentativa < 6; tentativa++) await processar();
  const [falhou] = await dbTeste.select().from(mensagemAgendada).where(eq(mensagemAgendada.id, falhando.id));
  expect(falhou).toMatchObject({ situacao: "FALHOU", tentativas: 5 });
  expect(await dbTeste.select().from(notificacao)).toMatchObject([{ escritorioId, usuarioId: BigInt(ctx.usuario.id) }]);
});

async function preparar(codigo: string) {
  const { id: escritorioId } = await criarEscritorio(dbTeste, { codigo });
  const profissional = await criarProfissional(dbTeste, escritorioId);
  const cliente = await criarCliente(dbTeste, escritorioId);
  await dbTeste.transaction((tx) => semearAgenda(tx, escritorioId));
  const [operador] = await dbTeste.insert(usuario).values({
    nome: "Operador", login: codigo, senhaHash: "fixture", pessoaId: profissional.id,
  }).returning();
  await dbTeste.insert(usuarioEscritorio).values({ escritorioId, usuarioId: operador.id });
  const [principal, segundaAgenda] = await dbTeste.insert(agenda).values([
    { escritorioId, profissionalId: profissional.id, nome: "Principal" },
    { escritorioId, profissionalId: profissional.id, nome: "Convidada" },
  ]).returning();
  const ctx: Contexto = {
    db: dbTeste, escritorioId: Number(escritorioId),
    usuario: { id: Number(operador.id), nome: "Operador", isAdmin: false, isSocio: false },
    permissoes: new Set(["agendamentos-agenda:criar", "agendamentos-agenda:editar"]),
    agora: new Date("2026-11-22T15:00:00Z"), requestId: codigo,
  };
  const dados = { agendaId: principal.id, clienteId: cliente.id, ...horario("2026-11-23") };
  return { ctx, escritorioId, dados, principal, segundaAgenda };
}

async function prepararLembreteWhatsapp(codigo: string) {
  const { ctx, dados, escritorioId } = await preparar(codigo);
  await dbTeste.transaction((tx) => semearTemplatesPadrao(tx, escritorioId));
  await dbTeste.update(pessoa).set({
    aceitaReceberMensagensWhatsapp: true, telefone: "(19) 99876-5432",
  }).where(eq(pessoa.id, dados.clienteId));
  const { criados: [reserva] } = await criarAgendamento(ctx, dados);
  await alterarEstadoAgendamento(ctx, reserva.id, "confirmar");
  const [template] = await dbTeste.select().from(templateEscritorio).where(and(
    eq(templateEscritorio.escritorioId, escritorioId),
    eq(templateEscritorio.chave, "WHATSAPP_LEMBRETE_CONSULTA"),
  ));
  return {
    ctx, dados, escritorioId, reserva,
    entrada: { agendamentoId: reserva.id, templateId: template.id,
      enviarEm: new Date("2026-11-23T11:00:00Z") },
  };
}

it("08/RN-LB-002: saídas em retentativa não atrasam lembretes prontos para a fila", async () => {
  vi.stubEnv("APP_ENV", "producao");
  const { ctx, escritorioId, entrada } = await prepararLembreteWhatsapp("apchat-lote-lembrete");
  const antigo = await agendarLembreteWhatsapp(ctx, entrada);
  await processarLembretesWhatsapp({ ...ctx, escritorioId, agora: entrada.enviarEm });
  const [enfileirado] = await dbTeste.select().from(mensagemAgendada)
    .where(and(eq(mensagemAgendada.escritorioId, escritorioId), eq(mensagemAgendada.id, antigo.id)));
  expect(enfileirado.mensagemId).not.toBeNull();
  const novo = await agendarLembreteWhatsapp(ctx, {
    ...entrada, enviarEm: new Date("2026-11-23T11:01:00Z"),
  });
  await dbTeste.insert(mensagemAgendada).values(Array.from({ length: 49 }, () => ({
    escritorioId, agendamentoId: entrada.agendamentoId,
    mensagemId: enfileirado.mensagemId, tipoMensagem: "WHATSAPP" as const,
    destino: antigo.destino, texto: antigo.texto, enviarEm: entrada.enviarEm,
  })));
  await processarLembretesWhatsapp({ ...ctx, escritorioId, agora: novo.enviarEm });
  const [pronto] = await dbTeste.select().from(mensagemAgendada)
    .where(and(eq(mensagemAgendada.escritorioId, escritorioId), eq(mensagemAgendada.id, novo.id)));
  expect(pronto.mensagemId).not.toBeNull();
});

it.each(["horário passou", "telefone mudou", "agendamento foi reagendado"])(
  "08/RN-LB-002: não despacha lembrete enfileirado quando %s",
  async (caso) => {
    vi.stubEnv("APP_ENV", "producao");
    const { ctx, dados, escritorioId, entrada, reserva } = await prepararLembreteWhatsapp("apchat-lembrete-vencido");
    await agendarLembreteWhatsapp(ctx, entrada);
    await processarLembretesWhatsapp({ ...ctx, escritorioId, agora: entrada.enviarEm });
    if (caso === "telefone mudou")
      await dbTeste.update(pessoa).set({ telefone: "(19) 99875-5555" })
        .where(and(eq(pessoa.escritorioId, escritorioId), eq(pessoa.id, dados.clienteId)));
    if (caso === "agendamento foi reagendado")
      await editarAgendamento({ ...ctx, agora: entrada.enviarEm }, reserva.id, horario("2026-11-23", "11"));
    const agora = caso === "horário passou"
      ? new Date("2026-11-23T13:01:00Z")
      : new Date("2026-11-23T11:02:00Z");
    await dbTeste.update(mensagemSaida).set({ proximaTentativaEm: agora })
      .where(eq(mensagemSaida.escritorioId, escritorioId));
    const whatsapp = vi.fn(async () => {});
    await despacharMensagens({ db: dbTeste, escritorioId, agora, whatsapp });
    expect(whatsapp).not.toHaveBeenCalled();
    const [saida] = await dbTeste.select().from(mensagemSaida)
      .where(eq(mensagemSaida.escritorioId, escritorioId));
    expect(saida.status).toBe("falhou");
  },
);

it("08/RN-LB-002: mantém o agendamento estável durante a confirmação do envio", async () => {
  vi.stubEnv("APP_ENV", "producao");
  const { ctx, escritorioId, entrada, reserva } = await prepararLembreteWhatsapp("apchat-trava-envio");
  await enfileirarWhatsappAgendamento(dbTeste, escritorioId, {
    agendamentoId: entrada.agendamentoId,
    templateId: entrada.templateId,
    usuarioId: BigInt(ctx.usuario.id),
  }, { agora: entrada.enviarEm });
  await dbTeste.update(mensagemSaida).set({ proximaTentativaEm: entrada.enviarEm })
    .where(eq(mensagemSaida.escritorioId, escritorioId));
  const concorrente = vi.fn(async () => dbTeste.transaction((tx) => tx
    .select({ id: agendamento.id })
    .from(agendamento)
    .where(and(eq(agendamento.escritorioId, escritorioId), eq(agendamento.id, reserva.id)))
    .for("update", { skipLocked: true })));
  let livres: Awaited<ReturnType<typeof concorrente>> = [];
  const whatsapp = async () => {
    livres = await concorrente();
    return { status: 200, mensagemId: "ficticia", ticketId: 42n };
  };
  await expect(despacharMensagens({ db: dbTeste, escritorioId, agora: entrada.enviarEm, whatsapp }))
    .resolves.toMatchObject({ enviadas: 1 });
  expect(concorrente).toHaveBeenCalledOnce();
  expect(livres).toEqual([]);
});

it("08/RN-LB-002: revalida a hora quando um envio anterior demora", async () => {
  vi.stubEnv("APP_ENV", "producao");
  const { ctx, escritorioId, entrada, reserva } = await prepararLembreteWhatsapp("apchat-tempo-lote");
  await agendarLembreteWhatsapp(ctx, entrada);
  await processarLembretesWhatsapp({ ...ctx, escritorioId, agora: entrada.enviarEm });
  const agora = new Date(reserva.dtInicial.getTime() - 1_000);
  await dbTeste.update(mensagemSaida).set({ proximaTentativaEm: agora })
    .where(eq(mensagemSaida.escritorioId, escritorioId));
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    vi.setSystemTime(new Date(agora.getTime() - 1_000));
    await dbTeste.transaction((tx) => enfileirarMensagem(tx, {
      escritorioId, canal: "email", destino: "operador@example.test", payload: {},
    }));
    vi.setSystemTime(agora);
    const email = vi.fn(async () => { vi.setSystemTime(reserva.dtInicial); });
    const whatsapp = vi.fn(async () => {});
    await despacharMensagens({ db: dbTeste, escritorioId, agora, email, whatsapp });
    expect(email).toHaveBeenCalledOnce();
    expect(whatsapp).not.toHaveBeenCalled();
  } finally {
    vi.useRealTimers();
  }
});

it("02/RN-AG-022 02/RN-AG-069: duas criações concorrentes gravam uma marcação, um histórico e uma auditoria", async () => {
  const f = await preparar("agendamento-concorrente");
  const tentativas = await Promise.allSettled([
    criarAgendamento(f.ctx, f.dados), criarAgendamento(f.ctx, f.dados),
  ]);
  expect(tentativas.filter((v) => v.status === "fulfilled")).toHaveLength(1);
  expect(tentativas).toContainEqual({ status: "rejected", reason: expect.objectContaining({ status: 409 }) });
  const registros = await dbTeste.select().from(agendamento).where(eq(agendamento.escritorioId, f.escritorioId));
  expect(registros).toHaveLength(1);
  const historico = await dbTeste.select().from(estadoAgendamento).where(eq(estadoAgendamento.escritorioId, f.escritorioId));
  expect(historico).toHaveLength(1);
  expect(historico[0]).toMatchObject({ agendamentoId: registros[0].id, usuarioId: BigInt(f.ctx.usuario.id) });
  const eventos = await dbTeste.select().from(auditoria).where(eq(auditoria.escritorioId, f.escritorioId));
  expect(eventos).toHaveLength(1);
});

it("02/RN-AG-052 08/RN-RS-001 08/RN-RS-002 08/RN-RS-003 08/RN-RS-004 08/RN-RS-007 08/RN-RS-010 08/RN-RS-011 08/RN-RS-012: a primeira resposta entre dois contatos cria atendimento uma vez", async () => {
  vi.stubEnv("APP_ENV", "producao");
  const { ctx, dados, escritorioId } = await preparar("respostas-apchat");
  const { criados: [reserva] } = await criarAgendamento(ctx, dados);
  await dbTeste.transaction((tx) => semearTemplatesPadrao(tx, escritorioId));
  const [template] = await dbTeste.select().from(templateEscritorio).where(and(
    eq(templateEscritorio.escritorioId, escritorioId),
    eq(templateEscritorio.chave, "WHATSAPP_CONFIRMACAO_AGENDAMENTO"),
  ));
  const numeros = ["5519998765432", "5519998755555"];
  await dbTeste.update(pessoa).set({ aceitaReceberMensagensWhatsapp: true }).where(eq(pessoa.id, dados.clienteId));
  await dbTeste.insert(mensagem).values(numeros.map((destino) => ({
    escritorioId, agendamentoId: reserva.id, templateEscritorioId: template.id,
    usuarioId: BigInt(ctx.usuario.id), tipoMensagem: "WHATSAPP" as const,
    destino, entrega: "A" as const, enviadoEm: ctx.agora, template: "Confirma?",
  })));
  const [antiga] = await dbTeste.insert(mensagem).values({
    escritorioId, agendamentoId: reserva.id, templateEscritorioId: template.id,
    tipoMensagem: "WHATSAPP", destino: numeros[0], entrega: "A",
    enviadoEm: new Date(ctx.agora.getTime() - 60_000),
  }).returning();
  const banco = new ApchatBancoFake();
  const ler = vi.spyOn(banco, "conversaDepois").mockImplementation(async ([numero]) =>
    numero === numeros[0]
      ? [{ id: 25, fromMe: false, body: "não", createdAt: "2026-11-22T15:03:00Z" }]
      : [{ id: 21, fromMe: false, body: "sim", createdAt: "2026-11-22T15:01:00Z" }],
  );
  const agora = new Date("2026-11-22T15:04:00Z");
  expect(await numerosAguardandoApchat(dbTeste, escritorioId)).toEqual(expect.arrayContaining([numeros[0], "551998765432"]));
  ler.mockRejectedValueOnce(new Error("Falha fictícia de leitura"));
  await expect(processarRespostasApchat(dbTeste, escritorioId, banco, { agora, requestId: ctx.requestId })).rejects.toThrow();
  expect(await dbTeste.select().from(atendimento)).toHaveLength(0);
  ler.mockClear();
  await processarRespostasApchat(dbTeste, escritorioId, banco, { agora, requestId: ctx.requestId });
  await processarRespostasApchat(dbTeste, escritorioId, banco, { agora, requestId: ctx.requestId });
  expect(ler).toHaveBeenCalledTimes(2);
  expect(ler).toHaveBeenCalledWith([numeros[0], "551998765432"], ctx.agora.toISOString(), 50);
  const [estado] = await dbTeste.select({ codigo: estadoAgenda.codigo }).from(agendamento)
    .innerJoin(estadoAgenda, eq(agendamento.estadoAgendaId, estadoAgenda.id))
    .where(eq(agendamento.id, reserva.id));
  expect(estado.codigo).toBe("confirmado");
  expect(await dbTeste.select().from(atendimento)).toHaveLength(1);
  const confirmacoes = await dbTeste.select().from(mensagem).where(eq(mensagem.templateEscritorioId, template.id));
  expect(confirmacoes).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: antiga.id, resposta: "SUBSTITUIDA" }),
    expect.objectContaining({ destino: numeros[0], resposta: "SUBSTITUIDA" }),
    expect.objectContaining({ destino: numeros[1], resposta: "SIM", respondidoEm: new Date("2026-11-22T15:01:00Z") }),
  ]));
  const [automatica] = await dbTeste.select().from(mensagemSaida).where(eq(mensagemSaida.escritorioId, escritorioId));
  expect(automatica).toMatchObject({ destino: numeros[1], status: "pendente" });
  const [foraDaJanela] = await dbTeste.insert(mensagem).values({
    escritorioId, agendamentoId: reserva.id, templateEscritorioId: template.id,
    tipoMensagem: "WHATSAPP", destino: numeros[0], entrega: "A", enviadoEm: ctx.agora,
  }).returning();
  await processarRespostasApchat(dbTeste, escritorioId, banco, { agora, requestId: ctx.requestId });
  const [encerrada] = await dbTeste.select().from(mensagem).where(eq(mensagem.id, foraDaJanela.id));
  expect(encerrada.resposta).toBe("ENCERRADA");
});

it("02/RN-AG-012 D-04 e D-06: repete as datas livres, relata conflito e leva convidados", async () => {
  const f = await preparar("agendamento-repetido");
  await criarAgendamento(f.ctx, {
    ...f.dados, agendaId: f.segundaAgenda.id, ...horario("2026-11-24"),
  });
  const resultado = await criarAgendamento(f.ctx, {
    ...f.dados, convidados: [f.segundaAgenda.id],
    repeticao: { tipo: "TD", quantidade: 2 },
  });
  expect(resultado.criados).toHaveLength(2);
  expect(resultado.pulados).toEqual([
    { data: "2026-11-24", motivo: expect.stringContaining("Já existe um agendamento") },
  ]);
  const [original, repetido] = resultado.criados;
  expect(repetido).toMatchObject({ agendamentoOriginalId: original.id, dtInicial: horario("2026-11-25").inicio });
  const convidados = await dbTeste.select().from(convidado).where(eq(convidado.escritorioId, f.escritorioId));
  expect(convidados.map(({ agendamentoId, agendaId }) => [agendamentoId, agendaId])).toEqual([
    [original.id, f.segundaAgenda.id], [repetido.id, f.segundaAgenda.id],
  ]);
});

it("02/RN-AG-013 02/RN-AG-069 D-05: recusa criação passada, confirma mudança passada e grava o horário antigo", async () => {
  const f = await preparar("agendamento-edicao");
  const passado = horario("2026-11-20");
  await expect(criarAgendamento(f.ctx, { ...f.dados, ...passado })).rejects.toMatchObject({ status: 422 });
  const { criados: [criado] } = await criarAgendamento(f.ctx, f.dados);
  await expect(editarAgendamento(f.ctx, criado.id, passado)).rejects.toMatchObject({ status: 422 });
  await expect(editarAgendamento(f.ctx, criado.id, { ...passado, confirmarPassado: true }))
    .resolves.toMatchObject({ dtInicial: passado.inicio, dtFinal: passado.fim });
  await expect(editarAgendamento(f.ctx, criado.id, { observacao: "Edição sem alterar horário" }))
    .resolves.toMatchObject({ observacao: "Edição sem alterar horário" });
  const eventos = await dbTeste.select().from(estadoAgendamento).where(and(
    eq(estadoAgendamento.escritorioId, f.escritorioId), eq(estadoAgendamento.evento, "HORARIO"),
  ));
  expect(eventos).toHaveLength(1);
  expect(eventos[0].observacao).toContain("23/11/2026 10:00");
  expect(eventos[0].observacao).toContain("20/11/2026 10:00");
});

it("02/RN-AG-023 02/RN-AG-024 02/RN-AG-025 02/RN-AG-026 13/RN-ARQ-003: valida a origem de transições e grava o histórico", async () => {
  const f = await preparar("agendamento-estados");
  const { criados: [criado] } = await criarAgendamento(f.ctx, f.dados);
  await expect(alterarEstadoAgendamento(f.ctx, criado.id, "nao_compareceu")).rejects.toMatchObject({ status: 409 });
  await expect(alterarEstadoAgendamento(f.ctx, criado.id, "confirmar")).resolves.toMatchObject({ estado: "confirmado" });
  await expect(alterarEstadoAgendamento(f.ctx, criado.id, "cancelar")).rejects.toMatchObject({ status: 409 });
  await expect(alterarEstadoAgendamento(f.ctx, criado.id, "cancelar_confirmacao")).rejects.toMatchObject({ status: 422 });
  await expect(alterarEstadoAgendamento(f.ctx, criado.id, "cancelar_confirmacao", { observacao: "Cliente pediu alteração" }))
    .resolves.toMatchObject({ estado: "agendado" });
  const eventos = await dbTeste.select().from(estadoAgendamento).where(and(
    eq(estadoAgendamento.escritorioId, f.escritorioId),
    eq(estadoAgendamento.evento, "CONFIRMACAO_CANCELADA"),
  ));
  expect(eventos).toHaveLength(1);
  expect(eventos[0]).toMatchObject({ observacao: "Cliente pediu alteração" });
  await alterarEstadoAgendamento(f.ctx, criado.id, "confirmar");
  await expect(alterarEstadoAgendamento(f.ctx, criado.id, "nao_compareceu")).resolves.toMatchObject({ estado: "nao_compareceu" });
});

it("02/RN-AG-080 D-10: recusa agenda alheia ao profissional, mesmo no escritório ativo", async () => {
  const f = await preparar("agendamento-acesso");
  const profissional = await criarProfissional(dbTeste, f.escritorioId);
  const [alheia] = await dbTeste.insert(agenda).values({
    escritorioId: f.escritorioId, profissionalId: profissional.id, nome: "Agenda alheia",
  }).returning();
  await expect(criarAgendamento(f.ctx, { ...f.dados, agendaId: alheia.id })).rejects.toMatchObject({ status: 404 });
});

it("02/RN-AG-012: conta dias úteis, semana, última segunda do mês e 29/02 anual", () => {
  expect(datasDaRepeticao("2026-11-27", { tipo: "TDU", quantidade: 2 }))
    .toEqual(["2026-11-30", "2026-12-01"]);
  expect(datasDaRepeticao("2026-11-23", { tipo: "S", ate: "2026-12-07" }))
    .toEqual(["2026-11-30", "2026-12-07"]);
  expect(datasDaRepeticao("2026-11-30", { tipo: "M", quantidade: 2 }))
    .toEqual(["2026-12-28", "2027-01-25"]);
  expect(datasDaRepeticao("2024-02-29", { tipo: "A", quantidade: 4 }))
    .toEqual(["2025-02-28", "2026-02-28", "2027-02-28", "2028-02-29"]);
});

it("02/RN-AG-027 02/RN-AG-040: confirma cadastros incompletos e exige os campos ao iniciar atendimento", async () => {
  const f = await preparar("agendamento-cadastro-incompleto");
  const { criados: [criado] } = await criarAgendamento(f.ctx, f.dados);
  await alterarEstadoAgendamento(f.ctx, criado.id, "confirmar");
  await expect(alterarEstadoAgendamento(f.ctx, criado.id, "iniciar"))
    .rejects.toMatchObject({ status: 422, message: expect.stringContaining("Cadastro do cliente incompleto") });
});

it("02/RN-AG-030 02/RN-AG-031 02/RN-AG-068: calcula o total em centavos e preserva o histórico na exclusão lógica", async () => {
  const f = await preparar("agendamento-procedimento-preco");
  const [particular, posterior] = await dbTeste.insert(parceiro).values([
    { escritorioId: f.escritorioId, nome: "Particular" },
    { escritorioId: f.escritorioId, nome: "Outro parceiro" },
  ]).returning();
  const [servico] = await dbTeste.select().from(procedimento).where(and(
    eq(procedimento.escritorioId, f.escritorioId), eq(procedimento.codigo, "CONSULTA"),
  ));
  await dbTeste.insert(procedimentoPreco).values([
    { escritorioId: f.escritorioId, procedimentoId: servico.id, parceiroId: posterior.id, valor: "400.00" },
    { escritorioId: f.escritorioId, procedimentoId: servico.id, parceiroId: particular.id, valor: "300.00" },
  ]);
  const { criados: [criado] } = await criarAgendamento(f.ctx, {
    ...f.dados, procedimentos: [{ procedimentoId: servico.id, quantidade: "1.5000" }],
  });
  const [item] = await dbTeste.select().from(agendamentoProcedimento).where(and(
    eq(agendamentoProcedimento.escritorioId, f.escritorioId), eq(agendamentoProcedimento.agendamentoId, criado.id),
  ));
  expect(item).toMatchObject({ parceiroId: particular.id, valor: "300.00", valorTotal: "450.00" });
  await excluirAgendamento(f.ctx, criado.id);
  await expect(editarAgendamento(f.ctx, criado.id, { observacao: "Excluído" })).rejects.toMatchObject({ status: 404 });
  const historico = await dbTeste.select().from(estadoAgendamento).where(eq(estadoAgendamento.escritorioId, f.escritorioId));
  expect(historico).toHaveLength(1);
});

it("aceita link HTTPS manual para agenda online e mascara o link na auditoria", async () => {
  const f = await preparar("agendamento-link-reuniao");
  await dbTeste.update(agenda).set({ aceitaAgendamentoOnline: true }).where(and(
    eq(agenda.escritorioId, f.escritorioId), eq(agenda.id, f.principal.id),
  ));
  await expect(criarAgendamento(f.ctx, { ...f.dados, online: true, linkReuniao: "http://reuniao.example.test" }))
    .rejects.toMatchObject({ status: 422 });
  const { criados: [criado] } = await criarAgendamento(f.ctx, {
    ...f.dados, online: true, linkReuniao: "https://reuniao.example.test/consulta?t=privado",
  });
  expect(criado.linkReuniao).toBe("https://reuniao.example.test/consulta?t=privado");
  const [evento] = await dbTeste.select().from(auditoria).where(eq(auditoria.escritorioId, f.escritorioId));
  expect(evento.depois).toMatchObject({ linkReuniao: "[Redacted]" });
});

it("02/RN-AG-069: encadeia os valores da auditoria de edições concorrentes", async () => {
  const f = await preparar("agendamento-edicao-concorrente");
  const { criados: [criado] } = await criarAgendamento(f.ctx, f.dados);
  await Promise.all([
    editarAgendamento(f.ctx, criado.id, { observacao: "Primeira edição" }),
    editarAgendamento(f.ctx, criado.id, { observacao: "Segunda edição" }),
  ]);
  const eventos = await dbTeste.select().from(auditoria).where(and(
    eq(auditoria.escritorioId, f.escritorioId), eq(auditoria.acao, "alterar"),
  )).orderBy(auditoria.id);
  expect(eventos).toHaveLength(2);
  expect(eventos[0].antes).toMatchObject({ observacao: null });
  expect(eventos[1].antes).toMatchObject(eventos[0].depois as object);
});
