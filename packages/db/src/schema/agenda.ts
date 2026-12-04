import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  time,
  timestamp,
  unique,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";
import {
  colunasAuditoria,
  dinheiro,
  escritorioId,
  exclusaoLogica,
  identidade,
  referenciaLocal,
} from "./_comum.ts";
import { conta, contaCaixa, lancamento } from "./financeiro.ts";
import { parceriaLevantamento } from "./parceria-levantamento.ts";
import { especialidade, parceiro, pessoa } from "./pessoas.ts";
import { escritorio } from "./plataforma.ts";
import { usuario } from "./usuario.ts";

const id = (nome: string) => bigint(nome, { mode: "bigint" });
const escritorioLocal = () => escritorioId().references(() => escritorio.id);
const instante = (nome: string) => timestamp(nome, { withTimezone: true });

export const codigoEstadoAgenda = pgEnum("codigo_estado_agenda", [
  "agendado",
  "cancelado",
  "nao_compareceu",
  "atendido",
  "em_atendimento",
  "confirmado",
]);

export const procedimento = pgTable(
  "procedimento",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    codigo: varchar("codigo", { length: 40 }),
    nome: text("nome").notNull(),
    cor: varchar("cor", { length: 10 }).notNull(),
    ativo: boolean("ativo").default(true).notNull(),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [unique().on(t.escritorioId, t.id), unique().on(t.escritorioId, t.codigo)],
);

export const procedimentoPreco = pgTable(
  "procedimento_preco",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    procedimentoId: id("procedimento_id").notNull(),
    parceiroId: id("parceiro_id").notNull(),
    valor: dinheiro("valor").notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal("procedimento_preco_procedimento_fk", t, t.procedimentoId, procedimento),
    referenciaLocal("procedimento_preco_parceiro_fk", t, t.parceiroId, parceiro),
    index("procedimento_preco_ordem_idx").on(t.escritorioId, t.procedimentoId, t.parceiroId, t.id),
    index("procedimento_preco_parceiro_idx").on(t.escritorioId, t.parceiroId),
    check("procedimento_preco_valor_ck", sql`${t.valor} >= 0`),
  ],
);

export const estadoAgenda = pgTable(
  "estado_agenda",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    codigo: codigoEstadoAgenda("codigo").notNull(),
    nome: text("nome").notNull(),
    cor: varchar("cor", { length: 10 }).notNull(),
    inicial: boolean("inicial").default(false).notNull(),
    final: boolean("final").default(false).notNull(),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [unique().on(t.escritorioId, t.id), unique().on(t.escritorioId, t.codigo)],
);

export const agenda = pgTable(
  "agenda",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    profissionalId: id("profissional_id").notNull(),
    procedimentoId: id("procedimento_id"),
    nome: text("nome").notNull(),
    horarioInicial: time("horario_inicial").default("08:00").notNull(),
    horarioFinal: time("horario_final").default("18:00").notNull(),
    horarioInicioIntervalo: time("horario_inicio_intervalo"),
    horarioFimIntervalo: time("horario_fim_intervalo"),
    duracao: integer("duracao").default(30).notNull(),
    dias: integer("dias").array().default(sql`'{}'::integer[]`).notNull(),
    cor: varchar("cor", { length: 10 }),
    aceitaAgendamentoOnline: boolean("aceita_agendamento_online").default(false).notNull(),
    permiteChoqueHorario: boolean("permite_choque_horario").default(false).notNull(),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    referenciaLocal("agenda_profissional_fk", t, t.profissionalId, pessoa),
    referenciaLocal("agenda_procedimento_fk", t, t.procedimentoId, procedimento),
    index("agenda_profissional_idx").on(t.escritorioId, t.profissionalId),
    index("agenda_procedimento_idx").on(t.escritorioId, t.procedimentoId),
    check("agenda_expediente_ck", sql`${t.horarioInicial} < ${t.horarioFinal}
        and ${t.duracao} between 1 and 1440`),
    check(
      "agenda_intervalo_ck",
      sql`(${t.horarioInicioIntervalo} is null and ${t.horarioFimIntervalo} is null)
        or (${t.horarioInicioIntervalo} is not null and ${t.horarioFimIntervalo} is not null
          and ${t.horarioInicial} <= ${t.horarioInicioIntervalo}
          and ${t.horarioInicioIntervalo} < ${t.horarioFimIntervalo}
          and ${t.horarioFimIntervalo} <= ${t.horarioFinal})`,
    ),
    check("agenda_dias_ck", sql`${t.dias} <@ array[0, 1, 2, 3, 4, 5, 6]`),
  ],
);

export const agendaProfissional = pgTable(
  "agenda_profissional",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    agendaId: id("agenda_id").notNull(),
    profissionalId: id("profissional_id").notNull(),
    manipulaAtendimento: boolean("manipula_atendimento").default(false).notNull(),
  },
  (t) => [
    referenciaLocal("agenda_relacionada_agenda_fk", t, t.agendaId, agenda),
    referenciaLocal("agenda_relacionada_profissional_fk", t, t.profissionalId, pessoa),
    unique("agenda_profissional_vinculo_uq").on(t.escritorioId, t.agendaId, t.profissionalId),
    index("agenda_relacionada_profissional_idx").on(t.escritorioId, t.profissionalId),
  ],
);

export const agendaExcecao = pgTable(
  "agenda_excecao",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    agendaId: id("agenda_id").notNull(),
    dtInicio: instante("dt_inicio").notNull(),
    dtFinal: instante("dt_final").notNull(),
    observacao: text("observacao").notNull(),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal("agenda_excecao_agenda_fk", t, t.agendaId, agenda).onDelete("cascade"),
    index("agenda_excecao_periodo_idx").on(t.escritorioId, t.agendaId, t.dtInicio, t.dtFinal),
    check("agenda_excecao_periodo_ck", sql`${t.dtFinal} > ${t.dtInicio}`),
  ],
);

export const bloqueio = pgTable(
  "bloqueio",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    agendaId: id("agenda_id").notNull(),
    dtInicio: instante("dt_inicio").notNull(),
    dtFinal: instante("dt_final").notNull(),
    observacao: text("observacao"),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal("bloqueio_agenda_fk", t, t.agendaId, agenda),
    index("bloqueio_periodo_idx").on(t.escritorioId, t.agendaId, t.dtInicio, t.dtFinal),
    check("bloqueio_periodo_ck", sql`${t.dtFinal} > ${t.dtInicio}`),
  ],
);

export const bloqueioHistorico = pgTable(
  "bloqueio_historico",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    agendaId: id("agenda_id").notNull(),
    dtInicio: timestamp("dt_inicio", { mode: "string" }).notNull(),
    dtFinal: timestamp("dt_final", { mode: "string" }).notNull(),
    original: jsonb("original").notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal("bloqueio_hist_agenda_fk", t, t.agendaId, agenda),
    index("bloqueio_hist_periodo_idx").on(t.escritorioId, t.agendaId, t.dtInicio),
    check("bloqueio_hist_periodo_ck", sql`${t.dtFinal} <= ${t.dtInicio}`),
  ],
);

export const tipoCompromisso = pgTable(
  "tipo_compromisso",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    nome: text("nome").notNull(),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
  ],
);

export const compromisso = pgTable(
  "compromisso",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    agendaId: id("agenda_id").notNull(),
    tipoCompromissoId: id("tipo_compromisso_id").notNull(),
    dtInicio: instante("dt_inicio").notNull(),
    dtFinal: instante("dt_final").notNull(),
    observacao: text("observacao"),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    referenciaLocal("compromisso_agenda_fk", t, t.agendaId, agenda),
    referenciaLocal("compromisso_tipo_fk", t, t.tipoCompromissoId, tipoCompromisso),
    index("compromisso_periodo_idx").on(t.escritorioId, t.agendaId, t.dtInicio, t.dtFinal),
    index("compromisso_tipo_idx").on(t.escritorioId, t.tipoCompromissoId),
    check("compromisso_periodo_ck", sql`${t.dtFinal} > ${t.dtInicio}`),
  ],
);

export const compromissoHistorico = pgTable(
  "compromisso_historico",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    agendaId: id("agenda_id").notNull(),
    tipoCompromissoId: id("tipo_compromisso_id").notNull(),
    dtInicio: timestamp("dt_inicio", { mode: "string" }).notNull(),
    dtFinal: timestamp("dt_final", { mode: "string" }).notNull(),
    observacao: text("observacao"),
    convidados: jsonb("convidados").notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal("compromisso_hist_agenda_fk", t, t.agendaId, agenda),
    referenciaLocal("compromisso_hist_tipo_fk", t, t.tipoCompromissoId, tipoCompromisso),
    index("compromisso_hist_agenda_idx").on(t.escritorioId, t.agendaId, t.dtInicio),
    index("compromisso_hist_tipo_idx").on(t.escritorioId, t.tipoCompromissoId),
    check("compromisso_hist_periodo_ck", sql`${t.dtFinal} <= ${t.dtInicio}`),
  ],
);

export const agendamentoHistorico = pgTable(
  "agendamento_historico",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    agendaId: id("agenda_id").notNull(),
    clienteId: id("cliente_id").notNull(),
    estadoAgendaId: id("estado_agenda_id").notNull(),
    dtInicial: timestamp("dt_inicial", { mode: "string" }).notNull(),
    dtFinal: timestamp("dt_final", { mode: "string" }).notNull(),
    original: jsonb("original").notNull(),
    estados: jsonb("estados").notNull(),
    procedimentos: jsonb("procedimentos").notNull(),
    convidados: jsonb("convidados").notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    referenciaLocal("agendamento_hist_agenda_fk", t, t.agendaId, agenda),
    referenciaLocal("agendamento_hist_cliente_fk", t, t.clienteId, pessoa),
    referenciaLocal("agendamento_hist_estado_fk", t, t.estadoAgendaId, estadoAgenda),
    index("agendamento_hist_periodo_idx").on(t.escritorioId, t.agendaId, t.dtInicial),
    index("agendamento_hist_cliente_idx").on(t.escritorioId, t.clienteId),
    index("agendamento_hist_estado_idx").on(t.escritorioId, t.estadoAgendaId),
    check("agendamento_hist_periodo_ck", sql`${t.dtFinal} <= ${t.dtInicial}`),
  ],
);

export const agendamento = pgTable(
  "agendamento",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    agendaId: id("agenda_id").notNull(),
    clienteId: id("cliente_id").notNull(),
    estadoAgendaId: id("estado_agenda_id").notNull(),
    especialidadeId: id("especialidade_id"),
    agendamentoOriginalId: id("agendamento_original_id"),
    dtInicial: instante("dt_inicial").notNull(),
    dtFinal: instante("dt_final").notNull(),
    observacao: text("observacao"),
    online: boolean("online").default(false).notNull(),
    linkReuniao: text("link_reuniao"),
    parceriaLevantamentoId: id("parceria_levantamento_id"),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    referenciaLocal("agendamento_agenda_fk", t, t.agendaId, agenda),
    referenciaLocal("agendamento_cliente_fk", t, t.clienteId, pessoa),
    referenciaLocal("agendamento_estado_fk", t, t.estadoAgendaId, estadoAgenda),
    referenciaLocal("agendamento_especialidade_fk", t, t.especialidadeId, especialidade),
    referenciaLocal("agendamento_parceria_fk", t, t.parceriaLevantamentoId, parceriaLevantamento),
    referenciaLocal("agendamento_original_fk", t, t.agendamentoOriginalId, t),
    index("agendamento_periodo_idx").on(t.escritorioId, t.agendaId, t.dtInicial, t.dtFinal),
    index("agendamento_cliente_idx").on(t.escritorioId, t.clienteId),
    index("agendamento_estado_idx").on(t.escritorioId, t.estadoAgendaId),
    index("agendamento_especialidade_idx").on(t.escritorioId, t.especialidadeId),
    index("agendamento_original_idx").on(t.escritorioId, t.agendamentoOriginalId),
    index("agendamento_parceria_idx").on(t.escritorioId, t.parceriaLevantamentoId),
    check("agendamento_periodo_ck", sql`${t.dtFinal} > ${t.dtInicial}`),
  ],
);

export const estadoAgendamento = pgTable(
  "estado_agendamento",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    agendamentoId: id("agendamento_id").notNull(),
    estadoAgendaId: id("estado_agenda_id").notNull(),
    usuarioId: id("usuario_id").references(() => usuario.id),
    atribuidoEm: instante("atribuido_em").defaultNow().notNull(),
    observacao: text("observacao"),
    evento: varchar("evento", { length: 30 }),
  },
  (t) => [
    referenciaLocal("estado_agendamento_registro_fk", t, t.agendamentoId, agendamento),
    referenciaLocal("estado_agendamento_estado_fk", t, t.estadoAgendaId, estadoAgenda),
    index("estado_agendamento_historico_idx").on(t.escritorioId, t.agendamentoId, t.atribuidoEm, t.id),
    index("estado_agendamento_estado_idx").on(t.escritorioId, t.estadoAgendaId),
    index("estado_agendamento_usuario_idx").on(t.usuarioId),
  ],
);

export const convidado = pgTable(
  "convidado",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    agendamentoId: id("agendamento_id").notNull(),
    agendaId: id("agenda_id").notNull(),
  },
  (t) => [
    referenciaLocal("convidado_agendamento_fk", t, t.agendamentoId, agendamento),
    referenciaLocal("convidado_agenda_fk", t, t.agendaId, agenda),
    unique().on(t.escritorioId, t.agendamentoId, t.agendaId),
    index("convidado_agenda_idx").on(t.escritorioId, t.agendaId),
  ],
);

export const convidadoCompromisso = pgTable(
  "convidado_compromisso",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    compromissoId: id("compromisso_id").notNull(),
    agendaId: id("agenda_id").notNull(),
  },
  (t) => [
    referenciaLocal("convidado_compromisso_registro_fk", t, t.compromissoId, compromisso),
    referenciaLocal("convidado_compromisso_agenda_fk", t, t.agendaId, agenda),
    unique("convidado_compromisso_vinculo_uq").on(t.escritorioId, t.compromissoId, t.agendaId),
    index("convidado_compromisso_agenda_idx").on(t.escritorioId, t.agendaId),
  ],
);

export const agendamentoProcedimento = pgTable(
  "agendamento_procedimento",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    agendamentoId: id("agendamento_id").notNull(),
    procedimentoId: id("procedimento_id").notNull(),
    parceiroId: id("parceiro_id").notNull(),
    quantidade: numeric("quantidade", { precision: 14, scale: 4 }).notNull(),
    valor: dinheiro("valor").notNull(),
    valorTotal: dinheiro("valor_total").notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal("agendamento_procedimento_registro_fk", t, t.agendamentoId, agendamento),
    referenciaLocal("agendamento_procedimento_catalogo_fk", t, t.procedimentoId, procedimento),
    referenciaLocal("agendamento_procedimento_parceiro_fk", t, t.parceiroId, parceiro),
    index("agendamento_procedimento_registro_idx").on(t.escritorioId, t.agendamentoId),
    index("agendamento_procedimento_catalogo_idx").on(t.escritorioId, t.procedimentoId),
    index("agendamento_procedimento_parceiro_idx").on(t.escritorioId, t.parceiroId),
    check("agendamento_procedimento_valor_ck", sql`${t.quantidade} > 0 and ${t.valor} >= 0 and ${t.valorTotal} >= 0`),
  ],
);

export const agendamentoProcedimentoHistorico = pgTable(
  "agendamento_procedimento_historico",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    agendamentoId: id("agendamento_id").notNull(),
    procedimentoId: id("procedimento_id").notNull(),
    original: jsonb("original").notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal("agendamento_proc_hist_reserva_fk", t, t.agendamentoId, agendamento),
    referenciaLocal("agendamento_proc_hist_catalogo_fk", t, t.procedimentoId, procedimento),
    index("agendamento_proc_hist_reserva_idx").on(t.escritorioId, t.agendamentoId),
    index("agendamento_proc_hist_catalogo_idx").on(t.escritorioId, t.procedimentoId),
  ],
);

export const agendamentoFinanceiro = pgTable(
  "agendamento_financeiro",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    agendamentoId: id("agendamento_id").notNull(),
    contaReceberId: id("conta_receber_id").notNull(),
    lancamentoId: id("lancamento_id").notNull(),
    contaCaixaId: id("conta_caixa_id").notNull(),
    parceriaLevantamentoId: id("parceria_levantamento_id"),
    valor: dinheiro("valor").notNull(),
    quitadoAoGerar: boolean("quitado_ao_gerar").default(false).notNull(),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal("agendamento_financeiro_registro_fk", t, t.agendamentoId, agendamento),
    referenciaLocal("agendamento_financeiro_conta_fk", t, t.contaReceberId, conta),
    referenciaLocal("agendamento_financeiro_lancamento_fk", t, t.lancamentoId, lancamento),
    referenciaLocal("agendamento_financeiro_caixa_fk", t, t.contaCaixaId, contaCaixa),
    referenciaLocal("agendamento_financeiro_parceria_fk", t, t.parceriaLevantamentoId, parceriaLevantamento),
    index("agendamento_financeiro_registro_idx").on(t.escritorioId, t.agendamentoId),
    uniqueIndex("agendamento_financeiro_ativo_uq").on(t.escritorioId, t.agendamentoId).where(sql`${t.excluidoEm} is null`),
    index("agendamento_financeiro_conta_idx").on(t.escritorioId, t.contaReceberId),
    index("agendamento_financeiro_lancamento_idx").on(t.escritorioId, t.lancamentoId),
    index("agendamento_financeiro_caixa_idx").on(t.escritorioId, t.contaCaixaId),
    index("agendamento_financeiro_parceria_idx").on(t.escritorioId, t.parceriaLevantamentoId),
    check("agendamento_financeiro_valor_ck", sql`${t.valor} > 0`),
  ],
);
