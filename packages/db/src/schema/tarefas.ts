import { sql } from "drizzle-orm";
import {
  bigint, boolean, check, date, foreignKey, index, integer, pgTable,
  text, timestamp, unique, uniqueIndex, varchar, type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { colunasAuditoria, escritorioId, exclusaoLogica, identidade, referenciaLocal } from "./_comum.ts";
import { usuarioEscritorio } from "./acesso.ts";
import { pessoa } from "./pessoas.ts";
import { escritorio } from "./plataforma.ts";
import { processo } from "./processos.ts";
import { andamento, publicacao } from "./publicacoes.ts";

const id = (nome: string) => bigint(nome, { mode: "bigint" });
const instante = (nome: string) => timestamp(nome, { withTimezone: true });
const unidade = () => escritorioId().references(() => escritorio.id);
const referenciaUsuario = (nome: string, unidade: AnyPgColumn, usuario: AnyPgColumn) =>
  foreignKey({
    name: nome,
    columns: [usuario, unidade],
    foreignColumns: [usuarioEscritorio.usuarioId, usuarioEscritorio.escritorioId],
  });

export const tarefaStatus = pgTable("tarefa_status", {
  id: identidade(),
  escritorioId: unidade(),
  nome: varchar("nome", { length: 255 }).notNull(),
  kanban: integer("kanban").notNull(),
  cor: varchar("cor", { length: 7 }).notNull(),
  inicial: boolean("inicial").notNull().default(false),
  fim: boolean("fim").notNull().default(false),
  cancelado: boolean("cancelado").notNull().default(false),
  ...colunasAuditoria(),
}, (t) => [
  unique().on(t.escritorioId, t.id),
  uniqueIndex("tarefa_status_inicial_uidx").on(t.escritorioId).where(sql`${t.inicial}`),
  uniqueIndex("tarefa_status_cancelado_uidx").on(t.escritorioId).where(sql`${t.cancelado}`),
  index("tarefa_status_kanban_idx").on(t.escritorioId, t.kanban, t.id),
  check("tarefa_status_kanban_ck", sql`${t.kanban} between 1 and 2000`),
  check("tarefa_status_cor_ck", sql`${t.cor} ~ '^#[0-9A-Fa-f]{6}$'`),
  check("tarefa_status_flags_ck", sql`(not ${t.cancelado} or ${t.fim}) and (not ${t.inicial} or not ${t.fim})`),
]);

export const tarefaConfiguracao = pgTable("tarefa_configuracao", {
  id: identidade(),
  escritorioId: unidade(),
  temDtvalidacao: boolean("tem_dtvalidacao").notNull().default(false),
  dtvalidacaoObrigatoria: boolean("dtvalidacao_obrigatoria").notNull().default(false),
  ...colunasAuditoria(),
}, (t) => [
  unique().on(t.escritorioId, t.id),
  unique("tarefa_configuracao_escritorio_uk").on(t.escritorioId),
  check("tarefa_configuracao_validacao_ck", sql`not ${t.dtvalidacaoObrigatoria} or ${t.temDtvalidacao}`),
]);

export const tarefaUsuarioMaster = pgTable("tarefa_usuario_master", {
  id: identidade(),
  escritorioId: unidade(),
  tarefaConfiguracaoId: id("tarefa_configuracao_id").notNull(),
  usuarioMasterId: id("usuario_master_id").notNull(),
  ...colunasAuditoria(),
}, (t) => [
  referenciaLocal("tarefa_master_configuracao_fk", t, t.tarefaConfiguracaoId, tarefaConfiguracao),
  referenciaUsuario("tarefa_master_usuario_fk", t.escritorioId, t.usuarioMasterId).onDelete("cascade"),
  unique("tarefa_master_usuario_uk").on(t.escritorioId, t.usuarioMasterId),
  index("tarefa_master_configuracao_idx").on(t.escritorioId, t.tarefaConfiguracaoId),
]);

export const tarefa = pgTable("tarefa", {
  id: identidade(),
  escritorioId: unidade(),
  titulo: varchar("titulo", { length: 1000 }).notNull(),
  tarefaStatusId: id("tarefa_status_id").notNull(),
  usuarioDestinatarioId: id("usuario_destinatario_id").notNull(),
  publicacaoId: id("publicacao_id"),
  processoId: id("processo_id"),
  andamentoId: id("andamento_id"),
  dataDisponibilizacao: instante("data_disponibilizacao").notNull().defaultNow(),
  prazoValidacao: date("prazo_validacao"),
  prazoEntrega: date("prazo_entrega").notNull(),
  dataEntrega: instante("data_entrega"),
  observacao: text("observacao"),
  arquivado: boolean("arquivado").notNull().default(false),
  prazoProcessual: boolean("prazo_processual").notNull().default(false),
  excluidoEm: exclusaoLogica(),
  ...colunasAuditoria(),
}, (t) => [
  unique().on(t.escritorioId, t.id),
  referenciaLocal("tarefa_status_fk", t, t.tarefaStatusId, tarefaStatus),
  referenciaUsuario("tarefa_destinatario_fk", t.escritorioId, t.usuarioDestinatarioId),
  referenciaLocal("tarefa_publicacao_fk", t, t.publicacaoId, publicacao),
  referenciaLocal("tarefa_processo_fk", t, t.processoId, processo),
  referenciaLocal("tarefa_andamento_fk", t, t.andamentoId, andamento),
  index("tarefa_destinatario_prazo_idx").on(t.escritorioId, t.usuarioDestinatarioId, t.arquivado, t.prazoEntrega, t.id),
  index("tarefa_prazo_idx").on(t.escritorioId, t.prazoEntrega, t.id),
  index("tarefa_status_prazos_idx").on(t.escritorioId, t.tarefaStatusId, t.prazoValidacao, t.prazoEntrega, t.id),
  index("tarefa_criador_idx").on(t.escritorioId, t.criadoPor),
  index("tarefa_publicacao_idx").on(t.escritorioId, t.publicacaoId),
  index("tarefa_processo_idx").on(t.escritorioId, t.processoId),
  index("tarefa_andamento_idx").on(t.escritorioId, t.andamentoId),
  index("tarefa_titulo_trgm_idx").using("gin", t.titulo.op("gin_trgm_ops")),
]);

export const tarefaCliente = pgTable("tarefa_cliente", {
  id: identidade(),
  escritorioId: unidade(),
  tarefaId: id("tarefa_id").notNull(),
  clienteId: id("cliente_id").notNull(),
  ...colunasAuditoria(),
}, (t) => [
  referenciaLocal("tarefa_cliente_tarefa_fk", t, t.tarefaId, tarefa).onDelete("cascade"),
  referenciaLocal("tarefa_cliente_pessoa_fk", t, t.clienteId, pessoa),
  unique("tarefa_cliente_uk").on(t.escritorioId, t.tarefaId, t.clienteId),
  index("tarefa_cliente_pessoa_idx").on(t.escritorioId, t.clienteId),
]);

export const tarefaComentario = pgTable("tarefa_comentario", {
  id: identidade(),
  escritorioId: unidade(),
  tarefaId: id("tarefa_id").notNull(),
  texto: text("texto").notNull(),
  ...colunasAuditoria(),
}, (t) => [
  referenciaLocal("tarefa_comentario_tarefa_fk", t, t.tarefaId, tarefa).onDelete("cascade"),
  index("tarefa_comentario_tarefa_idx").on(t.escritorioId, t.tarefaId, t.criadoEm, t.id),
]);

export const tarefaHorasTrabalhadas = pgTable("tarefa_horas_trabalhadas", {
  id: identidade(),
  escritorioId: unidade(),
  tarefaId: id("tarefa_id").notNull(),
  dataInicio: instante("data_inicio").notNull(),
  dataFim: instante("data_fim"),
  observacao: text("observacao"),
  ...colunasAuditoria(),
}, (t) => [
  referenciaLocal("tarefa_horas_tarefa_fk", t, t.tarefaId, tarefa).onDelete("cascade"),
  index("tarefa_horas_tarefa_idx").on(t.escritorioId, t.tarefaId, t.dataInicio, t.id),
  check("tarefa_horas_intervalo_ck", sql`${t.dataFim} >= ${t.dataInicio}`),
]);

export const tarefaMovimentacao = pgTable("tarefa_movimentacao", {
  id: identidade(),
  escritorioId: unidade(),
  tarefaId: id("tarefa_id").notNull(),
  descricao: text("descricao").notNull(),
  dataMovimentacao: instante("data_movimentacao").notNull().defaultNow(),
  ...colunasAuditoria(),
}, (t) => [
  referenciaLocal("tarefa_movimentacao_tarefa_fk", t, t.tarefaId, tarefa).onDelete("cascade"),
  index("tarefa_movimentacao_tarefa_idx").on(t.escritorioId, t.tarefaId, t.dataMovimentacao, t.id),
]);

export const tarefaVinculo = pgTable("tarefa_vinculo", {
  id: identidade(),
  escritorioId: unidade(),
  tarefaId: id("tarefa_id").notNull(),
  subtarefaId: id("subtarefa_id").notNull(),
  ...colunasAuditoria(),
}, (t) => [
  referenciaLocal("tarefa_vinculo_pai_fk", t, t.tarefaId, tarefa).onDelete("cascade"),
  referenciaLocal("tarefa_vinculo_subtarefa_fk", t, t.subtarefaId, tarefa).onDelete("cascade"),
  unique("tarefa_vinculo_subtarefa_uk").on(t.escritorioId, t.subtarefaId),
  index("tarefa_vinculo_pai_idx").on(t.escritorioId, t.tarefaId, t.subtarefaId),
  check("tarefa_vinculo_distinto_ck", sql`${t.tarefaId} <> ${t.subtarefaId}`),
]);

export const preferenciaSistema = pgTable("preferencia_sistema", {
  id: identidade(),
  escritorioId: unidade(),
  usuarioId: id("usuario_id").notNull(),
  zoom: integer("zoom").notNull().default(100),
  menuFixado: boolean("menu_fixado").notNull().default(false),
  ...colunasAuditoria(),
}, (t) => [
  referenciaUsuario("preferencia_sistema_usuario_fk", t.escritorioId, t.usuarioId).onDelete("cascade"),
  unique("preferencia_sistema_usuario_uk").on(t.escritorioId, t.usuarioId),
]);
