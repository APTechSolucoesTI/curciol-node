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
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import {
  bytea,
  colunasAuditoria,
  escritorioId,
  exclusaoLogica,
  identidade,
  referenciaLocal,
} from "./_comum.ts";
import { procedimento } from "./agenda.ts";
import { atendimento } from "./atendimento.ts";
import { contrato } from "./contratos.ts";
import { arquivo, escritorio } from "./plataforma.ts";
import { area } from "./processos.ts";
import { usuario } from "./usuario.ts";

const id = (nome: string) => bigint(nome, { mode: "bigint" });
const instante = (nome: string) => timestamp(nome, { withTimezone: true });
const escritorioLocal = () => escritorioId().references(() => escritorio.id);
const obrigatorio = (nome: string) => boolean(nome).notNull().default(false);

export const conversaoDocumento = pgTable(
  "conversao_documento",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    solicitanteId: id("solicitante_id")
      .notNull()
      .references(() => usuario.id),
    estado: text("estado", { enum: ["pendente", "pronto", "falhou"] })
      .notNull()
      .default("pendente"),
    entrada: bytea("entrada"),
    pdf: bytea("pdf"),
    ...colunasAuditoria(),
  },
  (t) => [
    index("conversao_documento_fila_idx").on(
      t.escritorioId,
      t.estado,
      t.criadoEm,
      t.id,
    ),
    index("conversao_documento_solicitante_idx").on(t.solicitanteId),
    index("conversao_documento_expirar_idx").on(t.escritorioId, t.criadoEm),
    check(
      "conversao_documento_estado_ck",
      sql`
    (${t.estado} = 'pendente' and ${t.entrada} is not null and ${t.pdf} is null)
    or (${t.estado} = 'pronto' and ${t.entrada} is null and ${t.pdf} is not null)
    or (${t.estado} = 'falhou' and ${t.entrada} is null and ${t.pdf} is null)
  `,
    ),
  ],
);

export const tipoModeloDocumento = pgTable(
  "tipo_modelo_documento",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    nome: varchar("nome", { length: 255 }).notNull(),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    index("tipo_modelo_documento_nome_idx").on(t.escritorioId, t.nome),
  ],
);

export const modeloDocumento = pgTable(
  "modelo_documento",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    nome: text("nome").notNull(),
    ativo: boolean("ativo").notNull().default(true),
    tipoModeloDocumentoId: id("tipo_modelo_documento_id").notNull(),
    clausulaPagamento: integer("clausula_pagamento"),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    referenciaLocal(
      "modelo_documento_tipo_fk",
      t,
      t.tipoModeloDocumentoId,
      tipoModeloDocumento,
    ),
    index("modelo_documento_tipo_idx").on(
      t.escritorioId,
      t.tipoModeloDocumentoId,
    ),
    index("modelo_documento_ativo_nome_idx").on(
      t.escritorioId,
      t.ativo,
      t.nome,
    ),
  ],
);

export const modeloDocTipoAplicacao = pgTable(
  "modelo_doc_tipo_aplicacao",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    nome: varchar("nome", { length: 255 }).notNull(),
    codigo: text("codigo", {
      enum: ["financeiro", "atendimento", "contrato", "processo", "gerar"],
    }).notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    unique("modelo_doc_tipo_aplicacao_codigo_uk").on(t.escritorioId, t.codigo),
    check(
      "modelo_doc_tipo_aplicacao_codigo_ck",
      sql`${t.codigo} in ('financeiro', 'atendimento', 'contrato', 'processo', 'gerar')`,
    ),
  ],
);

export const modeloDocAplicacao = pgTable(
  "modelo_doc_aplicacao",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    modeloDocumentoId: id("modelo_documento_id").notNull(),
    tipoAplicacaoId: id("tipo_aplicacao_id").notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal(
      "modelo_doc_aplicacao_modelo_fk",
      t,
      t.modeloDocumentoId,
      modeloDocumento,
    ),
    referenciaLocal(
      "modelo_doc_aplicacao_tipo_fk",
      t,
      t.tipoAplicacaoId,
      modeloDocTipoAplicacao,
    ),
    unique("modelo_doc_aplicacao_vinculo_uk").on(
      t.escritorioId,
      t.modeloDocumentoId,
      t.tipoAplicacaoId,
    ),
    index("modelo_doc_aplicacao_tipo_idx").on(
      t.escritorioId,
      t.tipoAplicacaoId,
    ),
  ],
);

function varianteModelo() {
  return {
    id: identidade(),
    escritorioId: escritorioLocal(),
    modeloDocumentoId: id("modelo_documento_id").notNull(),
    arquivoDocxId: uuid("arquivo_docx_id").notNull(),
    objeto: obrigatorio("objeto"),
    informacoesPagamento: obrigatorio("informacoes_pagamento"),
    ...colunasAuditoria(),
  };
}

const dadosPessoaFisica = () => ({
  nacionalidade: obrigatorio("nacionalidade"),
  estadoCivil: obrigatorio("estado_civil"),
  profissao: obrigatorio("profissao"),
  rg: obrigatorio("rg"),
  cpf: obrigatorio("cpf"),
  endereco: obrigatorio("endereco"),
  dataNascimento: obrigatorio("data_nascimento"),
});

const dadosRepresentante = () => ({
  nacionalidadeRep: obrigatorio("nacionalidade_rep"),
  estadoCivilRep: obrigatorio("estado_civil_rep"),
  profissaoRep: obrigatorio("profissao_rep"),
  rgRep: obrigatorio("rg_rep"),
  cpfRep: obrigatorio("cpf_rep"),
  enderecoRep: obrigatorio("endereco_rep"),
  dataNascimentoRep: obrigatorio("data_nascimento_rep"),
});

export const modeloDocumentoPf = pgTable(
  "modelo_documento_pf",
  {
    ...varianteModelo(),
    ...dadosPessoaFisica(),
  },
  (t) => [
    unique("modelo_documento_pf_modelo_uk").on(
      t.escritorioId,
      t.modeloDocumentoId,
    ),
    referenciaLocal(
      "modelo_documento_pf_modelo_fk",
      t,
      t.modeloDocumentoId,
      modeloDocumento,
    ),
    referenciaLocal(
      "modelo_documento_pf_arquivo_fk",
      t,
      t.arquivoDocxId,
      arquivo,
    ),
    index("modelo_documento_pf_arquivo_idx").on(
      t.escritorioId,
      t.arquivoDocxId,
    ),
  ],
);

export const modeloDocumentoPj = pgTable(
  "modelo_documento_pj",
  {
    ...varianteModelo(),
    cnpj: obrigatorio("cnpj"),
    endereco: obrigatorio("endereco"),
    dataAbertura: obrigatorio("data_abertura"),
    ...dadosRepresentante(),
  },
  (t) => [
    unique("modelo_documento_pj_modelo_uk").on(
      t.escritorioId,
      t.modeloDocumentoId,
    ),
    referenciaLocal(
      "modelo_documento_pj_modelo_fk",
      t,
      t.modeloDocumentoId,
      modeloDocumento,
    ),
    referenciaLocal(
      "modelo_documento_pj_arquivo_fk",
      t,
      t.arquivoDocxId,
      arquivo,
    ),
    index("modelo_documento_pj_arquivo_idx").on(
      t.escritorioId,
      t.arquivoDocxId,
    ),
  ],
);

export const modeloDocumentoPfrep = pgTable(
  "modelo_documento_pfrep",
  {
    ...varianteModelo(),
    ...dadosPessoaFisica(),
    ...dadosRepresentante(),
  },
  (t) => [
    unique("modelo_documento_pfrep_modelo_uk").on(
      t.escritorioId,
      t.modeloDocumentoId,
    ),
    referenciaLocal(
      "modelo_documento_pfrep_modelo_fk",
      t,
      t.modeloDocumentoId,
      modeloDocumento,
    ),
    referenciaLocal(
      "modelo_documento_pfrep_arquivo_fk",
      t,
      t.arquivoDocxId,
      arquivo,
    ),
    index("modelo_documento_pfrep_arquivo_idx").on(
      t.escritorioId,
      t.arquivoDocxId,
    ),
  ],
);

export const modeloDocumentoMisto = pgTable(
  "modelo_documento_misto",
  {
    ...varianteModelo(),
    pfCpf: obrigatorio("pf_cpf"),
    pfRg: obrigatorio("pf_rg"),
    pfDataNascimento: obrigatorio("pf_data_nascimento"),
    pfNacionalidade: obrigatorio("pf_nacionalidade"),
    pfEstadoCivil: obrigatorio("pf_estado_civil"),
    pfProfissao: obrigatorio("pf_profissao"),
    pfEndereco: obrigatorio("pf_endereco"),
    pjCnpj: obrigatorio("pj_cnpj"),
    pjDataAbertura: obrigatorio("pj_data_abertura"),
    pjEndereco: obrigatorio("pj_endereco"),
    pjRepCpf: obrigatorio("pj_rep_cpf"),
    pjRepRg: obrigatorio("pj_rep_rg"),
    pjRepDataNascimento: obrigatorio("pj_rep_data_nascimento"),
    pjRepNacionalidade: obrigatorio("pj_rep_nacionalidade"),
    pjRepEstadoCivil: obrigatorio("pj_rep_estado_civil"),
    pjRepProfissao: obrigatorio("pj_rep_profissao"),
    pjRepEndereco: obrigatorio("pj_rep_endereco"),
  },
  (t) => [
    unique("modelo_documento_misto_modelo_uk").on(
      t.escritorioId,
      t.modeloDocumentoId,
    ),
    referenciaLocal(
      "modelo_documento_misto_modelo_fk",
      t,
      t.modeloDocumentoId,
      modeloDocumento,
    ),
    referenciaLocal(
      "modelo_documento_misto_arquivo_fk",
      t,
      t.arquivoDocxId,
      arquivo,
    ),
    index("modelo_documento_misto_arquivo_idx").on(
      t.escritorioId,
      t.arquivoDocxId,
    ),
  ],
);

export const documentoBaseContrato = pgTable(
  "documento_base_contrato",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    areaId: id("area_id"),
    modeloDocumentoId: id("modelo_documento_id").notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal("documento_base_contrato_area_fk", t, t.areaId, area),
    referenciaLocal(
      "documento_base_contrato_modelo_fk",
      t,
      t.modeloDocumentoId,
      modeloDocumento,
    ),
    unique("documento_base_contrato_vinculo_uk").on(
      t.escritorioId,
      t.areaId,
      t.modeloDocumentoId,
    ),
    index("documento_base_contrato_modelo_idx").on(
      t.escritorioId,
      t.modeloDocumentoId,
    ),
  ],
);

function documentoGerado() {
  return {
    id: identidade(),
    escritorioId: escritorioLocal(),
    arquivoDocxId: uuid("arquivo_docx_id").notNull(),
    // PENDENCIA PEND-048: o histórico legado pode ter somente o DOCX.
    arquivoPdfId: uuid("arquivo_pdf_id"),
    dtPreenchimento: instante("dt_preenchimento").notNull().defaultNow(),
    dtValidade: date("dt_validade"),
    autenticador: text("autenticador"),
    invalidadoEm: instante("invalidado_em"),
    invalidadoPor: id("invalidado_por"),
    ...colunasAuditoria(),
  };
}

export const contratoDocumento = pgTable(
  "contrato_documento",
  {
    ...documentoGerado(),
    contratoId: id("contrato_id").notNull(),
    modeloDocumentoId: id("modelo_documento_id").notNull(),
  },
  (t) => [
    referenciaLocal(
      "contrato_documento_contrato_fk",
      t,
      t.contratoId,
      contrato,
    ),
    referenciaLocal(
      "contrato_documento_modelo_fk",
      t,
      t.modeloDocumentoId,
      modeloDocumento,
    ),
    referenciaLocal("contrato_documento_docx_fk", t, t.arquivoDocxId, arquivo),
    referenciaLocal("contrato_documento_pdf_fk", t, t.arquivoPdfId, arquivo),
    index("contrato_documento_contrato_idx").on(
      t.escritorioId,
      t.contratoId,
      t.dtPreenchimento,
      t.id,
    ),
    index("contrato_documento_modelo_idx").on(
      t.escritorioId,
      t.modeloDocumentoId,
    ),
    index("contrato_documento_docx_idx").on(t.escritorioId, t.arquivoDocxId),
    index("contrato_documento_pdf_idx").on(t.escritorioId, t.arquivoPdfId),
  ],
);

export const documento = pgTable(
  "documento",
  {
    ...documentoGerado(),
    atendimentoId: id("atendimento_id"),
    modeloDocumentoId: id("modelo_documento_id"),
    procedimentoId: id("procedimento_id"),
    observacao: text("observacao"),
    medicoAssistente: text("medico_assistente"),
  },
  (t) => [
    referenciaLocal(
      "documento_atendimento_fk",
      t,
      t.atendimentoId,
      atendimento,
    ),
    referenciaLocal(
      "documento_modelo_fk",
      t,
      t.modeloDocumentoId,
      modeloDocumento,
    ),
    referenciaLocal(
      "documento_procedimento_fk",
      t,
      t.procedimentoId,
      procedimento,
    ),
    referenciaLocal("documento_docx_fk", t, t.arquivoDocxId, arquivo),
    referenciaLocal("documento_pdf_fk", t, t.arquivoPdfId, arquivo),
    index("documento_atendimento_idx").on(
      t.escritorioId,
      t.atendimentoId,
      t.dtPreenchimento,
      t.id,
    ),
    index("documento_modelo_idx").on(t.escritorioId, t.modeloDocumentoId),
    index("documento_procedimento_idx").on(t.escritorioId, t.procedimentoId),
    index("documento_docx_idx").on(t.escritorioId, t.arquivoDocxId),
    index("documento_pdf_idx").on(t.escritorioId, t.arquivoPdfId),
    index("documento_autor_idx").on(
      t.escritorioId,
      t.criadoPor,
      t.dtPreenchimento,
      t.id,
    ),
  ],
);
