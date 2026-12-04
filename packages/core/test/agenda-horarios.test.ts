import { and, eq } from "drizzle-orm";
import { expect, it } from "vitest";
import {
  agenda,
  agendaExcecao,
  agendamento,
  agendamentoHistorico,
  bloqueio,
  compromisso,
  compromissoHistorico,
  convidado,
  convidadoCompromisso,
  estadoAgenda,
  tipoCompromisso,
  usuario,
} from "../../db/src/schema/index.ts";
import { semearAgenda } from "../../db/src/seed/agenda.ts";
import { criarCliente, criarEscritorio, criarProfissional } from "../../db/test/fixtures.ts";
import { dbTeste } from "../../db/test/setup.ts";
import { lerCalendario } from "../src/agenda/leitura.service.ts";
import {
  exigirLivre,
  exigirLivreCompromisso,
  exigirPodeSairDeCancelado,
  normalizarPeriodo,
  planejarBloqueio,
  planejarExcecao,
  sobrepoe,
  subtrairPeriodos,
  trechosDeAtendimento,
} from "../src/agenda/conflito.service.ts";
import {
  diasDisponiveis,
  horariosDisponiveis,
  selecionarHorario,
} from "../src/agenda/horarios.service.ts";

const segunda = "2026-11-23";
const sabado = "2026-11-28";
const instante = (hora: string, dia = segunda) => new Date(dia + "T" + hora + "-03:00");
const periodo = (inicio: string, fim: string, dia = segunda) => ({
  inicio: instante(inicio, dia), fim: instante(fim, dia),
});

async function preparar(codigo: string) {
  const { id: escritorioId } = await criarEscritorio(dbTeste, { codigo });
  const profissional = await criarProfissional(dbTeste, escritorioId);
  const cliente = await criarCliente(dbTeste, escritorioId);
  await dbTeste.transaction((tx) => semearAgenda(tx, escritorioId));
  const [tipo] = await dbTeste.insert(tipoCompromisso).values({
    escritorioId, nome: "Audiência",
  }).returning();
  const expediente = {
    escritorioId,
    profissionalId: profissional.id,
    dias: [1, 2, 3, 4, 5],
    horarioInicial: "09:00",
    horarioFinal: "18:00",
    horarioInicioIntervalo: "12:00",
    horarioFimIntervalo: "13:00",
  };
  const [principal, convidada] = await dbTeste.insert(agenda).values([
    { ...expediente, nome: "Principal" },
    { ...expediente, nome: "Convidada" },
  ]).returning();
  const ctx = { db: dbTeste, escritorioId: Number(escritorioId) };
  async function agendar(
    quando: ReturnType<typeof periodo>,
    campos: { agendaId?: bigint; codigo?: "agendado" | "confirmado" |
      "em_atendimento" | "atendido" | "cancelado" | "nao_compareceu" } = {},
  ) {
    const [estado] = await dbTeste.select().from(estadoAgenda).where(and(
      eq(estadoAgenda.escritorioId, escritorioId),
      eq(estadoAgenda.codigo, campos.codigo ?? "agendado"),
    ));
    const [criado] = await dbTeste.insert(agendamento).values({
      escritorioId, agendaId: campos.agendaId ?? principal.id,
      clienteId: cliente.id, estadoAgendaId: estado.id,
      dtInicial: quando.inicio, dtFinal: quando.fim,
    }).returning();
    return criado.id;
  }
  async function bloquear(quando: ReturnType<typeof periodo>) {
    await dbTeste.insert(bloqueio).values({
      escritorioId, agendaId: principal.id, dtInicio: quando.inicio, dtFinal: quando.fim,
    });
  }
  async function comprometer(quando: ReturnType<typeof periodo>, agendaId = principal.id) {
    const [criado] = await dbTeste.insert(compromisso).values({
      escritorioId, agendaId, tipoCompromissoId: tipo.id,
      dtInicio: quando.inicio, dtFinal: quando.fim,
    }).returning();
    return criado.id;
  }
  async function liberar(quando: ReturnType<typeof periodo>, agendaId = principal.id) {
    await dbTeste.insert(agendaExcecao).values({
      escritorioId, agendaId, dtInicio: quando.inicio, dtFinal: quando.fim,
      observacao: "Expediente extraordinário",
    });
  }
  return { ctx, escritorioId, principal, convidada, cliente, tipo, agendar, bloquear, comprometer, liberar };
}

it("02/RN-AG-008 02/RN-AG-014: consulta compromisso histórico pela agenda convidada sem bloquear o horário", async () => {
  const f = await preparar("agenda-compromisso-arquivado");
  const outro = await preparar("agenda-compromisso-arquivado-outro");
  const [operador] = await dbTeste.insert(usuario).values({
    nome: "Profissional fictício",
    login: "agenda-compromisso-arquivado",
    senhaHash: "fixture",
    pessoaId: f.convidada.profissionalId,
  }).returning();
  const [historico] = await dbTeste.insert(compromissoHistorico).values({
    escritorioId: f.escritorioId,
    agendaId: f.principal.id,
    tipoCompromissoId: f.tipo.id,
    dtInicio: segunda + " 14:00:00",
    dtFinal: segunda + " 13:00:00",
    convidados: [{ agenda_id: String(f.convidada.id) }],
  }).returning();
  await dbTeste.insert(compromissoHistorico).values({
    escritorioId: outro.escritorioId,
    agendaId: outro.principal.id,
    tipoCompromissoId: outro.tipo.id,
    dtInicio: segunda + " 14:00:00",
    dtFinal: segunda + " 13:00:00",
    convidados: [{ agenda_id: String(f.convidada.id) }],
  });
  const ctx = {
    ...f.ctx,
    agora: instante("10:00:00"),
    requestId: "agenda-compromisso-arquivado",
    permissoes: new Set<string>(),
    usuario: { id: Number(operador.id), isAdmin: false, isSocio: false, nome: operador.nome },
  };
  const resultado = await lerCalendario(ctx, {
    inicio: segunda,
    fim: segunda,
    agendas: [String(f.convidada.id)],
    page: 1,
    pageSize: 10,
    sort: "inicio",
    dir: "asc",
  });
  expect(resultado.compromissos).toEqual([]);
  expect(resultado.compromissosHistoricos).toMatchObject([
    { id: historico.id, dtInicio: segunda + " 14:00:00", dtFinal: segunda + " 13:00:00" },
  ]);
  await expect(exigirLivreCompromisso(f.ctx, {
    agendaId: f.convidada.id, ...periodo("13:45:00", "14:15:00"),
  })).resolves.toBeUndefined();
});

it("02/RN-AG-008 02/RN-AG-080: consulta reservas históricas no período e agenda autorizados", async () => {
  const f = await preparar("agenda-reserva-historica");
  const outro = await preparar("agenda-reserva-historica-outro");
  const [operador] = await dbTeste.insert(usuario).values({
    nome: "Profissional fictício",
    login: "agenda-reserva-historica",
    senhaHash: "fixture",
    pessoaId: f.principal.profissionalId,
  }).returning();
  const [estado] = await dbTeste.select().from(estadoAgenda).where(and(
    eq(estadoAgenda.escritorioId, f.escritorioId),
    eq(estadoAgenda.codigo, "agendado"),
  ));
  const base = {
    escritorioId: f.escritorioId, agendaId: f.principal.id,
    clienteId: f.cliente.id, estadoAgendaId: estado.id,
    dtInicial: segunda + " 14:00:00", dtFinal: segunda + " 13:00:00",
    original: {}, estados: [], procedimentos: [], convidados: [],
  };
  const [reserva] = await dbTeste.insert(agendamentoHistorico).values([
    base, { ...base, agendaId: f.convidada.id },
  ]).returning();
  const ctx = {
    ...f.ctx,
    agora: instante("10:00:00"),
    requestId: "agenda-reserva-historica",
    permissoes: new Set<string>(),
    usuario: { id: Number(operador.id), isAdmin: false, isSocio: false, nome: operador.nome },
  };
  const filtros = {
    inicio: segunda, fim: segunda, agendas: [String(f.principal.id)],
    page: 1, pageSize: 10, sort: "inicio", dir: "asc",
  } as const;
  const consulta = { ...filtros, agendas: [...filtros.agendas] };
  const resultado = await lerCalendario(ctx, consulta);
  expect(resultado.itens).toEqual([]);
  expect(resultado.reservasHistoricas).toMatchObject([
    { id: reserva.id, dtInicio: base.dtInicial, dtFinal: base.dtFinal },
  ]);
  expect((await lerCalendario(ctx, { ...consulta, horaInicio: "15:00" })).reservasHistoricas).toEqual([]);
  await expect(lerCalendario(ctx, { ...consulta, agendas: [String(outro.principal.id)] }))
    .rejects.toMatchObject({ status: 404 });
  await expect(exigirLivreCompromisso(f.ctx, {
    agendaId: f.principal.id, ...periodo("13:45:00", "14:15:00"),
  })).resolves.toBeUndefined();
});

it("02/RN-AG-001 02/RN-AG-002 02/RN-AG-006: normaliza minutos, permite encostar e subtrai todas as exceções", () => {
  const a = normalizarPeriodo(periodo("10:00:29", "10:30:59"));
  const b = normalizarPeriodo(periodo("10:30:00", "11:00:00"));
  expect(a).toEqual(normalizarPeriodo(periodo("10:00:00", "10:30:00")));
  expect(sobrepoe(a, b)).toBe(false);
  expect(() => normalizarPeriodo(periodo("10:30:01", "10:30:59"))).toThrow(
    "O fim do horário tem que ser depois do início.",
  );
  expect(subtrairPeriodos(
    normalizarPeriodo(periodo("09:00:00", "12:00:00")),
    [a, b],
  )).toEqual([
    normalizarPeriodo(periodo("09:00:00", "10:00:00")),
    normalizarPeriodo(periodo("11:00:00", "12:00:00")),
  ]);
});

it("02/RN-AG-003 02/RN-AG-004 02/RN-AG-016: segue a ordem de validação e separa o intervalo", async () => {
  const f = await preparar("agenda-validacao-horas");
  const validar = (inicio: string, fim: string, dia = segunda) =>
    exigirLivre(f.ctx, { agendaId: f.principal.id, ...periodo(inicio, fim, dia) });
  await f.agendar(periodo("10:00:00", "10:30:00"));
  await f.bloquear(periodo("10:00:00", "11:30:00"));
  await f.comprometer(periodo("10:00:00", "10:30:00"));
  await expect(validar("08:55:00", "10:15:00")).rejects.toMatchObject({ codigo: "fora_atendimento" });
  await expect(validar("10:00:00", "10:15:00")).rejects.toMatchObject({ codigo: "conflito_agendamento" });
  await expect(validar("10:30:00", "11:00:00")).rejects.toMatchObject({ codigo: "conflito_bloqueio" });
  await expect(validar("11:30:00", "12:00:00")).resolves.toBeUndefined();
  await expect(validar("11:30:00", "12:15:00")).rejects.toMatchObject({ codigo: "intervalo_agenda" });
  await expect(validar("17:45:00", "18:15:00")).rejects.toMatchObject({ codigo: "fora_atendimento" });
  await expect(validar("10:00:00", "10:30:00", sabado)).rejects.toMatchObject({ codigo: "dia_sem_atendimento" });
  expect(trechosDeAtendimento(f.principal, normalizarPeriodo(periodo("11:30:00", "13:30:00"))))
    .toEqual([
      normalizarPeriodo(periodo("11:30:00", "12:00:00")),
      normalizarPeriodo(periodo("13:00:00", "13:30:00")),
    ]);
});

it("02/RN-AG-005 02/RN-AG-007 02/RN-AG-008 02/RN-AG-014: choque só admite outros agendamentos e considera os estados que ocupam", async () => {
  const f = await preparar("agenda-tipos-ocupacao");
  await dbTeste.update(agenda).set({ permiteChoqueHorario: true }).where(and(
    eq(agenda.escritorioId, f.escritorioId), eq(agenda.id, f.principal.id),
  ));
  await f.agendar(periodo("10:00:00", "10:30:00"), { codigo: "atendido" });
  await f.bloquear(periodo("11:00:00", "12:00:00"));
  await f.comprometer(periodo("13:00:00", "13:30:00"));
  await f.liberar(periodo("13:00:00", "13:30:00"));
  const entrada = (inicio: string, fim: string, agendaId = f.principal.id) => ({
    agendaId, ...periodo(inicio, fim),
  });
  await expect(exigirLivre(f.ctx, entrada("10:00:00", "10:30:00"))).resolves.toBeUndefined();
  await expect(exigirLivreCompromisso(f.ctx, entrada("10:00:00", "10:30:00"))).rejects.toMatchObject({ codigo: "conflito_agendamento" });
  await expect(exigirLivre(f.ctx, entrada("11:00:00", "11:30:00"))).rejects.toMatchObject({ codigo: "conflito_bloqueio" });
  await expect(exigirLivre(f.ctx, entrada("13:00:00", "13:30:00"))).rejects.toMatchObject({ codigo: "conflito_compromisso" });
  for (const codigo of ["cancelado", "nao_compareceu"] as const) {
    await f.agendar(periodo("10:00:00", "10:30:00"), { agendaId: f.convidada.id, codigo });
  }
  await expect(exigirLivre(f.ctx, entrada("10:00:00", "10:30:00", f.convidada.id))).resolves.toBeUndefined();
});

it("02/RN-AG-009: agendas convidadas ocupam horário na consulta e são validadas na criação", async () => {
  const f = await preparar("agenda-convidados");
  const agendamentoId = await f.agendar(periodo("10:00:00", "10:30:00"));
  await dbTeste.insert(convidado).values({
    escritorioId: f.escritorioId, agendamentoId, agendaId: f.convidada.id,
  });
  const compromissoId = await f.comprometer(periodo("15:00:00", "16:00:00"), f.convidada.id);
  await dbTeste.insert(convidadoCompromisso).values({
    escritorioId: f.escritorioId, compromissoId, agendaId: f.principal.id,
  });
  await expect(exigirLivre(f.ctx, {
    agendaId: f.convidada.id, ...periodo("10:00:00", "10:30:00"),
  })).rejects.toMatchObject({ codigo: "conflito_agendamento" });
  await expect(exigirLivre(f.ctx, {
    agendaId: f.principal.id,
    convidados: [f.principal.id, f.convidada.id, f.convidada.id],
    ignorarId: agendamentoId,
    ...periodo("10:00:00", "10:30:00"),
  })).resolves.toBeUndefined();
  await expect(exigirLivre(f.ctx, {
    agendaId: f.principal.id, ...periodo("15:00:00", "15:30:00"),
  })).rejects.toMatchObject({ codigo: "conflito_compromisso" });
  await expect(exigirLivre(f.ctx, {
    agendaId: f.principal.id, convidados: [f.convidada.id], ...periodo("16:00:00", "16:30:00"),
  })).resolves.toBeUndefined();
});

it("02/RN-AG-010 02/RN-AG-011: monta slots em São Paulo a partir de todas as faixas, admite a emenda e volta após meia-noite", async () => {
  const f = await preparar("agenda-slots");
  await f.agendar(periodo("10:00:00", "10:30:00"));
  await f.liberar(periodo("19:00:00", "20:00:00", sabado));
  await f.liberar(periodo("18:00:00", "19:00:00"));
  await f.liberar(periodo("17:45:00", "18:15:00"), f.convidada.id);
  const ver = (dia: string, convidados: bigint[] = [], apenasPrimeiro = false) =>
    horariosDisponiveis(f.ctx, { agendaId: f.principal.id, dia, convidados, apenasPrimeiro });
  expect((await ver(segunda)).slice(0, 6)).toEqual([
    "09:00", "09:30", "10:30", "11:00", "11:30", "13:00",
  ]);
  expect(await ver(sabado)).toEqual(["19:00", "19:30"]);
  expect(await ver(segunda, [f.convidada.id])).toContain("17:45");
  expect(await ver(segunda, [], true)).toEqual(["09:00"]);
  expect(selecionarHorario(sabado, ["23:00", "23:30"], 30)).toEqual({
    inicio: instante("23:00:00", sabado), fim: instante("00:00:00", "2026-11-29"),
  });
  expect(() => selecionarHorario(sabado, ["19:00", "20:00"], 30))
    .toThrow("Selecione apenas horários sequenciais!");
});

it("02/RN-AG-015: exceções liberam bloqueios parciais e preservam conflitos com outros marcados", async () => {
  const f = await preparar("agenda-excecoes");
  await f.bloquear(periodo("13:00:00", "14:00:00"));
  await f.liberar(periodo("13:00:00", "13:30:00"));
  const validar = (inicio: string, fim: string) =>
    exigirLivre(f.ctx, { agendaId: f.principal.id, ...periodo(inicio, fim) });
  await expect(validar("13:00:00", "13:30:00")).resolves.toBeUndefined();
  await expect(validar("13:00:00", "13:45:00")).rejects.toMatchObject({ codigo: "conflito_bloqueio" });
  await f.agendar(periodo("13:00:00", "13:30:00"));
  await expect(validar("13:00:00", "13:30:00")).rejects.toMatchObject({ codigo: "conflito_agendamento" });
});

it("02/RN-AG-080: limita horários e conflitos às agendas do escritório da sessão", async () => {
  const a = await preparar("agenda-isolamento-a");
  const b = await preparar("agenda-isolamento-b");
  await expect(horariosDisponiveis(a.ctx, {
    agendaId: b.principal.id, dia: segunda,
  })).rejects.toMatchObject({ status: 404 });
  await expect(exigirLivre(a.ctx, {
    agendaId: a.principal.id, convidados: [b.convidada.id], ...periodo("09:00:00", "09:30:00"),
  })).rejects.toMatchObject({ status: 404 });
});

it("02/RN-AG-010: lista até 30 dias, deixa o fim de semana para trás e aplica duração mínima", async () => {
  const f = await preparar("agenda-dias");
  const dias = await diasDisponiveis(f.ctx, { agendaId: f.principal.id, dia: sabado });
  expect(dias).toHaveLength(30);
  expect(dias.slice(0, 2)).toEqual(["2026-11-30", "2026-12-01"]);
  expect(selecionarHorario(segunda, ["09:00", "09:05"], 1)).toEqual(periodo("09:00:00", "09:10:00"));
});

it("02/RN-AG-015 02/RN-AG-017 02/RN-AG-018: valida, estende e identifica bloqueios e exceções", async () => {
  const f = await preparar("agenda-planejar-periodo");
  const entrada = (inicio: string, fim: string, observacao = "Motivo") => ({
    agendaId: f.principal.id, ...periodo(inicio, fim), observacao,
  });
  await expect(planejarExcecao(f.ctx, entrada("09:00:00", "10:00:00")))
    .rejects.toMatchObject({ codigo: "excecao_sem_restricao" });
  await expect(planejarBloqueio(f.ctx, entrada("12:00:00", "13:00:00")))
    .rejects.toMatchObject({ codigo: "bloqueio_fora_atendimento" });
  await expect(planejarBloqueio(f.ctx, entrada("11:30:00", "12:30:00")))
    .resolves.toMatchObject({ tipo: "criar", cruzaSemAtendimento: true });
  await dbTeste.insert(bloqueio).values({
    escritorioId: f.escritorioId, agendaId: f.principal.id,
    dtInicio: instante("13:00:00"), dtFinal: instante("13:30:00"), observacao: "Motivo",
  });
  await expect(planejarBloqueio(f.ctx, entrada("13:15:00", "13:25:00")))
    .resolves.toMatchObject({ tipo: "ja_existe" });
  await expect(planejarBloqueio(f.ctx, entrada("13:15:00", "13:45:00", "Extensão")))
    .resolves.toMatchObject({ tipo: "estender", ...periodo("13:00:00", "13:45:00"), observacao: "Motivo / Extensão" });
  await f.agendar(periodo("13:35:00", "13:45:00"));
  await expect(planejarBloqueio(f.ctx, entrada("13:15:00", "13:45:00")))
    .rejects.toMatchObject({
      codigo: "bloqueio_horario_ocupado",
      message: expect.stringContaining("23/11/2026 das 13:35 às 13:45 ("),
    });
  await expect(planejarExcecao(f.ctx, entrada("13:15:00", "13:45:00")))
    .resolves.toMatchObject({ tipo: "criar" });
});

it("02/RN-AG-019: um cancelado só volta sob bloqueio quando existe exceção suficiente", async () => {
  const f = await preparar("agenda-reativar");
  const intervalo = periodo("13:30:00", "14:00:00");
  const entrada = { agendaId: f.principal.id, ...intervalo };
  await f.bloquear(intervalo);
  await expect(exigirPodeSairDeCancelado(f.ctx, entrada)).rejects.toMatchObject({ codigo: "reativacao_bloqueada" });
  await f.liberar(intervalo);
  await expect(exigirPodeSairDeCancelado(f.ctx, entrada)).resolves.toBeUndefined();
});
