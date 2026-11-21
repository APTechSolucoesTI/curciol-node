import { and, eq } from "drizzle-orm";
import { expect, it } from "vitest";
import {
  agenda,
  agendamento,
  agendamentoProcedimento,
  auditoria,
  convidado,
  estadoAgendamento,
  parceiro,
  procedimento,
  procedimentoPreco,
  usuario,
  usuarioEscritorio,
} from "../../db/src/schema/index.ts";
import { semearAgenda } from "../../db/src/seed/agenda.ts";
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

function horario(dia: string, hora = "10") {
  return {
    inicio: new Date(dia + "T" + hora + ":00:00-03:00"),
    fim: new Date(dia + "T" + hora + ":30:00-03:00"),
  };
}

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

it("02/RN-AG-023 02/RN-AG-024 02/RN-AG-025 02/RN-AG-026: valida a origem de transições e grava o histórico", async () => {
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
