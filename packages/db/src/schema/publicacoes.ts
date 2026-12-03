import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";
import {
  colunasAuditoria,
  escritorioId,
  exclusaoLogica,
  identidade,
  referenciaLocal,
} from "./_comum.ts";
import { pessoa } from "./pessoas.ts";
import { escritorio } from "./plataforma.ts";
import { configBuscaPrazo } from "./prazos.ts";
import { processo } from "./processos.ts";

const id = (nome: string) => bigint(nome, { mode: "bigint" });
const instante = (nome: string) => timestamp(nome, { withTimezone: true });
const escritorioLocal = () => escritorioId().references(() => escritorio.id);

export const publicacaoEtapa = pgTable(
  "publicacao_etapa",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    etapaNome: text("etapa_nome").notNull(),
    ordemPrioridade: integer("ordem_prioridade"),
    detalhamento: text("detalhamento"),
    descricao: text("descricao"),
    cor: text("cor"),
    judicial: boolean("judicial").notNull().default(false),
    extrajudicial: boolean("extrajudicial").notNull().default(false),
    ocultaCliente: boolean("oculta_cliente").notNull().default(false),
    aberturaExtrajudicial: boolean("abertura_extrajudicial")
      .notNull()
      .default(false),
    aberturaJudicial: boolean("abertura_judicial").notNull().default(false),
    padrao: boolean("padrao").notNull().default(false),
    padraoPreProcesso: boolean("padrao_pre_processo").notNull().default(false),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    uniqueIndex("publicacao_etapa_prioridade_uidx")
      .on(t.escritorioId, t.ordemPrioridade)
      .where(sql`${t.excluidoEm} is null`),
    uniqueIndex("publicacao_etapa_cor_uidx")
      .on(t.escritorioId, t.cor)
      .where(sql`${t.excluidoEm} is null`),
    uniqueIndex("publicacao_etapa_padrao_uidx")
      .on(t.escritorioId)
      .where(sql`${t.padrao} and ${t.excluidoEm} is null`),
    uniqueIndex("publicacao_etapa_padrao_judicial_uidx")
      .on(t.escritorioId)
      .where(
        sql`${t.padraoPreProcesso} and ${t.judicial} and ${t.excluidoEm} is null`,
      ),
    uniqueIndex("publicacao_etapa_padrao_extrajudicial_uidx")
      .on(t.escritorioId)
      .where(
        sql`${t.padraoPreProcesso} and ${t.extrajudicial} and ${t.excluidoEm} is null`,
      ),
  ],
);

export const etapaPalavrasChaves = pgTable(
  "etapa_palavras_chaves",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    publicacaoEtapaId: id("publicacao_etapa_id").notNull(),
    palavraChave: text("palavra_chave").notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal(
      "palavra_chave_etapa_fk",
      t,
      t.publicacaoEtapaId,
      publicacaoEtapa,
    ),
    index("palavra_chave_etapa_idx").on(t.escritorioId, t.publicacaoEtapaId),
  ],
);

export const tipoAndamento = pgTable(
  "tipo_andamento",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    nome: varchar("nome", { length: 255 }).notNull(),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [unique().on(t.escritorioId, t.id)],
);

export const andamento = pgTable(
  "andamento",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    processoId: id("processo_id").notNull(),
    tipoAndamentoId: id("tipo_andamento_id").notNull(),
    dataAndamento: instante("data_andamento"),
    titulo: text("titulo").notNull(),
    texto: text("texto"),
    publicacaoEtapaId: id("publicacao_etapa_id"),
    etapaVerificada: boolean("etapa_verificada").notNull().default(false),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    referenciaLocal("andamento_processo_fk", t, t.processoId, processo),
    referenciaLocal("andamento_tipo_fk", t, t.tipoAndamentoId, tipoAndamento),
    referenciaLocal(
      "andamento_etapa_fk",
      t,
      t.publicacaoEtapaId,
      publicacaoEtapa,
    ),
    index("andamento_processo_idx").on(
      t.escritorioId,
      t.processoId,
      t.dataAndamento.desc(),
      t.id.desc(),
    ),
    index("andamento_tipo_idx").on(t.escritorioId, t.tipoAndamentoId),
    index("andamento_etapa_idx").on(t.escritorioId, t.publicacaoEtapaId),
  ],
);

export const jornal = pgTable(
  "jornal",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    nome: varchar("nome", { length: 255 }).notNull(),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    uniqueIndex("jornal_nome_uidx")
      .on(t.escritorioId, t.nome)
      .where(sql`${t.excluidoEm} is null`),
  ],
);

export const publicacao = pgTable(
  "publicacao",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    numeroArquivo: text("numero_arquivo"),
    numeroPublicacao: text("numero_publicacao"),
    titulo: text("titulo"),
    texto: text("texto"),
    cabecalho: text("cabecalho"),
    rodape: text("rodape"),
    processoId: id("processo_id"),
    numeroProcesso: text("numero_processo"),
    numeroProcessoPrincipal: text("numero_processo_principal"),
    jornalId: id("jornal_id"),
    dataTratamento: instante("data_tratamento"),
    dataDisponibilizacao: date("data_disponibilizacao"),
    termoRefData: text("termo_ref_data"),
    prazo: date("prazo"),
    confirmaPrazo: boolean("confirma_prazo").notNull().default(false),
    dataEntrega: date("data_entrega"),
    publicacaoEtapaId: id("publicacao_etapa_id"),
    etapaVerificada: boolean("etapa_verificada").notNull().default(false),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    referenciaLocal("publicacao_processo_fk", t, t.processoId, processo),
    referenciaLocal("publicacao_jornal_fk", t, t.jornalId, jornal),
    referenciaLocal(
      "publicacao_etapa_fk",
      t,
      t.publicacaoEtapaId,
      publicacaoEtapa,
    ),
    index("publicacao_processo_idx").on(t.escritorioId, t.processoId),
    index("publicacao_jornal_idx").on(t.escritorioId, t.jornalId),
    index("publicacao_etapa_idx").on(t.escritorioId, t.publicacaoEtapaId),
    index("publicacao_numero_processo_idx").on(
      t.escritorioId,
      t.numeroProcesso,
    ),
    index("publicacao_numero_principal_idx").on(
      t.escritorioId,
      t.numeroProcessoPrincipal,
    ),
    index("publicacao_keyset_idx").on(
      t.escritorioId,
      t.dataDisponibilizacao.desc().nullsLast(),
      t.id.desc(),
    ),
    uniqueIndex("publicacao_origem_uidx")
      .on(
        t.escritorioId,
        t.numeroPublicacao,
        t.numeroArquivo,
        sql`coalesce(${t.numeroProcesso}, '')`,
      )
      .where(
        sql`${t.numeroPublicacao} is not null and ${t.numeroArquivo} is not null`,
      ),
  ],
);

export const processoPublicacoes = pgTable(
  "processo_publicacoes",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    processoId: id("processo_id").notNull(),
    publicacaoId: id("publicacao_id"),
    andamentoId: id("andamento_id"),
    publicacaoEtapaId: id("publicacao_etapa_id").notNull(),
    dateLog: instante("date_log"),
    complemento: text("complemento"),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal(
      "processo_publicacoes_processo_fk",
      t,
      t.processoId,
      processo,
    ),
    referenciaLocal(
      "processo_publicacoes_publicacao_fk",
      t,
      t.publicacaoId,
      publicacao,
    ),
    referenciaLocal(
      "processo_publicacoes_andamento_fk",
      t,
      t.andamentoId,
      andamento,
    ),
    referenciaLocal(
      "processo_publicacoes_etapa_fk",
      t,
      t.publicacaoEtapaId,
      publicacaoEtapa,
    ),
    index("processo_publicacoes_timeline_idx").on(
      t.escritorioId,
      t.processoId,
      t.dateLog.desc(),
      t.id.desc(),
    ),
    index("processo_publicacoes_etapa_idx").on(
      t.escritorioId,
      t.publicacaoEtapaId,
    ),
    unique().on(t.escritorioId, t.publicacaoId),
    unique().on(t.escritorioId, t.andamentoId),
    check(
      "processo_publicacoes_origem_ck",
      sql`num_nonnulls(${t.publicacaoId}, ${t.andamentoId}) = 1`,
    ),
  ],
);

export const processoPublicacoesHistorico = pgTable(
  "processo_publicacoes_historico",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    processoId: id("processo_id").notNull(),
    publicacaoId: id("publicacao_id"),
    andamentoId: id("andamento_id"),
    publicacaoEtapaId: id("publicacao_etapa_id").notNull(),
    dateLog: instante("date_log"),
    complemento: text("complemento"),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal("proc_pub_hist_processo_fk", t, t.processoId, processo),
    referenciaLocal("proc_pub_hist_publicacao_fk", t, t.publicacaoId, publicacao),
    referenciaLocal("proc_pub_hist_andamento_fk", t, t.andamentoId, andamento),
    referenciaLocal(
      "proc_pub_hist_etapa_fk",
      t,
      t.publicacaoEtapaId,
      publicacaoEtapa,
    ),
    index("proc_pub_hist_processo_idx").on(
      t.escritorioId,
      t.processoId,
      t.dateLog.desc(),
      t.id.desc(),
    ),
    index("proc_pub_hist_publicacao_idx").on(t.escritorioId, t.publicacaoId),
    index("proc_pub_hist_andamento_idx").on(t.escritorioId, t.andamentoId),
    index("proc_pub_hist_etapa_idx").on(t.escritorioId, t.publicacaoEtapaId),
    check(
      "proc_pub_hist_origem_ck",
      sql`num_nonnulls(${t.publicacaoId}, ${t.andamentoId}) = 1`,
    ),
  ],
);

export const publicacaoMovimentacao = pgTable(
  "publicacao_movimentacao",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    publicacaoId: id("publicacao_id").notNull(),
    descricao: text("descricao").notNull(),
    processoId: id("processo_id"),
    tarefaId: id("tarefa_id"),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal(
      "publicacao_movimentacao_publicacao_fk",
      t,
      t.publicacaoId,
      publicacao,
    ),
    referenciaLocal(
      "publicacao_movimentacao_processo_fk",
      t,
      t.processoId,
      processo,
    ),
    index("publicacao_movimentacao_publicacao_idx").on(
      t.escritorioId,
      t.publicacaoId,
      t.criadoEm.desc(),
      t.id.desc(),
    ),
    index("publicacao_movimentacao_processo_idx").on(
      t.escritorioId,
      t.processoId,
    ),
    index("publicacao_movimentacao_tarefa_idx").on(t.escritorioId, t.tarefaId),
  ],
);

export const publicacaoProfissional = pgTable(
  "publicacao_profissional",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    publicacaoId: id("publicacao_id").notNull(),
    profissionalId: id("profissional_id").notNull(),
    codigoRelacionamento: text("codigo_relacionamento"),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal(
      "publicacao_profissional_publicacao_fk",
      t,
      t.publicacaoId,
      publicacao,
    ),
    referenciaLocal(
      "publicacao_profissional_profissional_fk",
      t,
      t.profissionalId,
      pessoa,
    ),
    unique("publicacao_profissional_origem_unique")
      .on(
        t.escritorioId,
        t.publicacaoId,
        t.profissionalId,
        t.codigoRelacionamento,
      )
      .nullsNotDistinct(),
    index("publicacao_profissional_profissional_idx").on(
      t.escritorioId,
      t.profissionalId,
    ),
  ],
);

export const publicacaoSugestaoPrazo = pgTable(
  "publicacao_sugestao_prazo",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    publicacaoId: id("publicacao_id").notNull(),
    configBuscaPrazoId: id("config_busca_prazo_id").notNull(),
    resultadoBusca: text("resultado_busca").notNull(),
    gatilho: text("gatilho"),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal(
      "publicacao_sugestao_publicacao_fk",
      t,
      t.publicacaoId,
      publicacao,
    ),
    referenciaLocal(
      "publicacao_sugestao_config_fk",
      t,
      t.configBuscaPrazoId,
      configBuscaPrazo,
    ),
    index("publicacao_sugestao_publicacao_idx").on(
      t.escritorioId,
      t.publicacaoId,
      t.id,
    ),
    index("publicacao_sugestao_config_idx").on(
      t.escritorioId,
      t.configBuscaPrazoId,
    ),
  ],
);
