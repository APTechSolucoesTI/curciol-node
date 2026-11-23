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
  unique,
  varchar,
} from "drizzle-orm/pg-core";
import {
  colunasAuditoria,
  dinheiro,
  escritorioId,
  exclusaoLogica,
  identidade,
  percentual,
  referenciaLocal,
} from "./_comum.ts";
import { pessoa } from "./pessoas.ts";
import { escritorio } from "./plataforma.ts";
import {
  area,
  assunto,
  envolvimento,
  processo,
  tipoProcesso,
} from "./processos.ts";

const id = (nome: string) => bigint(nome, { mode: "bigint" });
const escritorioLocal = () => escritorioId().references(() => escritorio.id);

const cadastro = () => ({
  id: identidade(),
  escritorioId: escritorioLocal(),
  nome: varchar("nome", { length: 255 }).notNull(),
  excluidoEm: exclusaoLogica(),
  ...colunasAuditoria(),
});

export const contratoStatus = pgTable(
  "contrato_status",
  {
    ...cadastro(),
    codigo: text("codigo", { enum: ["gerado", "assinado", "cancelado"] }),
    cor: varchar("cor", { length: 10 }),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    unique("contrato_status_codigo_uk").on(t.escritorioId, t.codigo),
    index("contrato_status_nome_idx").on(t.escritorioId, t.nome),
    check(
      "contrato_status_codigo_ck",
      sql`${t.codigo} in ('gerado', 'assinado', 'cancelado')`,
    ),
  ],
);

export const contrato = pgTable(
  "contrato",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    numero: varchar("numero", { length: 30 }).notNull(),
    objeto: text("objeto").notNull(),
    tipoProcessoId: id("tipo_processo_id"),
    areaId: id("area_id"),
    assuntoId: id("assunto_id"),
    envolvimentoId: id("envolvimento_id"),
    contratoStatusId: id("contrato_status_id"),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    unique("contrato_numero_uk").on(t.escritorioId, t.numero),
    referenciaLocal(
      "contrato_tipo_processo_fk",
      t,
      t.tipoProcessoId,
      tipoProcesso,
    ),
    referenciaLocal("contrato_area_fk", t, t.areaId, area),
    referenciaLocal("contrato_assunto_fk", t, t.assuntoId, assunto),
    referenciaLocal(
      "contrato_envolvimento_fk",
      t,
      t.envolvimentoId,
      envolvimento,
    ),
    referenciaLocal(
      "contrato_status_fk",
      t,
      t.contratoStatusId,
      contratoStatus,
    ),
    index("contrato_tipo_processo_idx").on(t.escritorioId, t.tipoProcessoId),
    index("contrato_area_idx").on(t.escritorioId, t.areaId),
    index("contrato_assunto_idx").on(t.escritorioId, t.assuntoId),
    index("contrato_envolvimento_idx").on(t.escritorioId, t.envolvimentoId),
    index("contrato_status_idx").on(t.escritorioId, t.contratoStatusId),
    index("contrato_criado_idx").on(t.escritorioId, t.criadoEm, t.id),
  ],
);

export const contratoConfig = pgTable(
  "contrato_config",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    clausulaPagamento: integer("clausula_pagamento").notNull(),
    pessoaEscritorioId: id("pessoa_escritorio_id"),
    ...colunasAuditoria(),
  },
  (t) => [
    unique("contrato_config_escritorio_uk").on(t.escritorioId),
    referenciaLocal(
      "contrato_config_pessoa_fk",
      t,
      t.pessoaEscritorioId,
      pessoa,
    ),
    index("contrato_config_pessoa_idx").on(
      t.escritorioId,
      t.pessoaEscritorioId,
    ),
    check("contrato_config_clausula_ck", sql`${t.clausulaPagamento} > 0`),
  ],
);

export const clones = pgTable(
  "clones",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    qtd: integer("qtd").notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique("clones_escritorio_uk").on(t.escritorioId),
    check("clones_qtd_ck", sql`${t.qtd} >= 0`),
  ],
);

export const contratoPessoa = pgTable(
  "contrato_pessoa",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    contratoId: id("contrato_id").notNull(),
    clienteId: id("cliente_id").notNull(),
    percentual: percentual("percentual"),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal("contrato_pessoa_contrato_fk", t, t.contratoId, contrato),
    referenciaLocal("contrato_pessoa_cliente_fk", t, t.clienteId, pessoa),
    // O financeiro não solidário valida vínculos repetidos do legado.
    index("contrato_pessoa_contrato_idx").on(
      t.escritorioId,
      t.contratoId,
      t.clienteId,
    ),
    index("contrato_pessoa_cliente_idx").on(t.escritorioId, t.clienteId),
    check(
      "contrato_pessoa_percentual_ck",
      sql`${t.percentual} between 0 and 100`,
    ),
  ],
);

export const contratoProcesso = pgTable(
  "contrato_processo",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    contratoId: id("contrato_id").notNull(),
    processoId: id("processo_id").notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal("contrato_processo_contrato_fk", t, t.contratoId, contrato),
    referenciaLocal("contrato_processo_processo_fk", t, t.processoId, processo),
    unique("contrato_processo_vinculo_uk").on(
      t.escritorioId,
      t.contratoId,
      t.processoId,
    ),
    index("contrato_processo_processo_idx").on(t.escritorioId, t.processoId),
  ],
);

export const contratoRepresentante = pgTable(
  "contrato_representante",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    contratoId: id("contrato_id").notNull(),
    representanteId: id("representante_id").notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal(
      "contrato_representante_contrato_fk",
      t,
      t.contratoId,
      contrato,
    ),
    referenciaLocal(
      "contrato_representante_pessoa_fk",
      t,
      t.representanteId,
      pessoa,
    ),
    unique("contrato_representante_vinculo_uk").on(
      t.escritorioId,
      t.contratoId,
      t.representanteId,
    ),
    index("contrato_representante_pessoa_idx").on(
      t.escritorioId,
      t.representanteId,
    ),
  ],
);

export const contratoRepasse = pgTable(
  "contrato_repasse",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    contratoId: id("contrato_id").notNull(),
    pessoaId: id("pessoa_id").notNull(),
    percentual: percentual("percentual"),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal("contrato_repasse_contrato_fk", t, t.contratoId, contrato),
    referenciaLocal("contrato_repasse_pessoa_fk", t, t.pessoaId, pessoa),
    unique("contrato_repasse_vinculo_uk").on(
      t.escritorioId,
      t.contratoId,
      t.pessoaId,
    ),
    index("contrato_repasse_pessoa_idx").on(t.escritorioId, t.pessoaId),
    check(
      "contrato_repasse_percentual_ck",
      sql`${t.percentual} between 0 and 100`,
    ),
  ],
);

export const contratoPagamentoOpcao = pgTable(
  "contrato_pagamento_opcao",
  {
    ...cadastro(),
    recebeValor: boolean("recebe_valor").notNull().default(false),
    recebeData: boolean("recebe_data").notNull().default(false),
    recebeEvento: boolean("recebe_evento").notNull().default(false),
    recebeIndexador: boolean("recebe_indexador").notNull().default(false),
    descricao1: text("descricao1").notNull(),
    descricaon: text("descricaon").notNull(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    index("contrato_pagamento_opcao_nome_idx").on(t.escritorioId, t.nome),
  ],
);

export const contratoPagamentoEvento = pgTable(
  "contrato_pagamento_evento",
  cadastro(),
  (t) => [
    unique().on(t.escritorioId, t.id),
    index("contrato_pagamento_evento_nome_idx").on(t.escritorioId, t.nome),
  ],
);

export const contratoPagamentoIndexador = pgTable(
  "contrato_pagamento_indexador",
  cadastro(),
  (t) => [
    unique().on(t.escritorioId, t.id),
    index("contrato_pagamento_indexador_nome_idx").on(t.escritorioId, t.nome),
  ],
);

export const unidadeIndexador = pgTable(
  "unidade_indexador",
  {
    ...cadastro(),
    extenso: text("extenso"),
    simbolo: varchar("simbolo", { length: 10 }),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    index("unidade_indexador_nome_idx").on(t.escritorioId, t.nome),
  ],
);

export const statusContratoPagamento = pgTable(
  "status_contrato_pagamento",
  {
    ...cadastro(),
    codigo: text("codigo", {
      enum: ["aberto", "gerado_com_saldo", "gerado"],
    }).notNull(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    unique("status_contrato_pagamento_codigo_uk").on(t.escritorioId, t.codigo),
    check(
      "status_contrato_pagamento_codigo_ck",
      sql`${t.codigo} in ('aberto', 'gerado_com_saldo', 'gerado')`,
    ),
  ],
);

export const contratoPagamentoParcela = pgTable(
  "contrato_pagamento_parcela",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    contratoId: id("contrato_id").notNull(),
    contratoOpcaoPagamentoId: id("contrato_opcao_pagamento_id").notNull(),
    valor: dinheiro("valor"),
    dataPagamento: date("data_pagamento"),
    contratoEventoId: id("contrato_evento_id"),
    complementoIndexador: varchar("complemento_indexador", { length: 255 }),
    unidadeIndexadorId: id("unidade_indexador_id"),
    contratoIndexadorId: id("contrato_indexador_id"),
    numeroParcelas: integer("numero_parcelas"),
    descritivo: text("descritivo"),
    descritivoEditado: boolean("descritivo_editado").notNull().default(false),
    saldo: dinheiro("saldo"),
    statusContratoPagamentoId: id("status_contrato_pagamento_id"),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    referenciaLocal(
      "contrato_pagamento_parcela_contrato_fk",
      t,
      t.contratoId,
      contrato,
    ),
    referenciaLocal(
      "contrato_pagamento_parcela_opcao_fk",
      t,
      t.contratoOpcaoPagamentoId,
      contratoPagamentoOpcao,
    ),
    referenciaLocal(
      "contrato_pagamento_parcela_evento_fk",
      t,
      t.contratoEventoId,
      contratoPagamentoEvento,
    ),
    referenciaLocal(
      "contrato_pagamento_parcela_unidade_fk",
      t,
      t.unidadeIndexadorId,
      unidadeIndexador,
    ),
    referenciaLocal(
      "contrato_pagamento_parcela_indexador_fk",
      t,
      t.contratoIndexadorId,
      contratoPagamentoIndexador,
    ),
    referenciaLocal(
      "contrato_pagamento_parcela_status_fk",
      t,
      t.statusContratoPagamentoId,
      statusContratoPagamento,
    ),
    index("contrato_pagamento_parcela_contrato_idx").on(
      t.escritorioId,
      t.contratoId,
    ),
    index("contrato_pagamento_parcela_opcao_idx").on(
      t.escritorioId,
      t.contratoOpcaoPagamentoId,
    ),
    index("contrato_pagamento_parcela_evento_idx").on(
      t.escritorioId,
      t.contratoEventoId,
    ),
    index("contrato_pagamento_parcela_unidade_idx").on(
      t.escritorioId,
      t.unidadeIndexadorId,
    ),
    index("contrato_pagamento_parcela_indexador_idx").on(
      t.escritorioId,
      t.contratoIndexadorId,
    ),
    index("contrato_pagamento_parcela_status_idx").on(
      t.escritorioId,
      t.statusContratoPagamentoId,
    ),
    check(
      "contrato_pagamento_parcela_quantidade_ck",
      sql`${t.numeroParcelas} between 1 and 2000`,
    ),
    check(
      "contrato_pagamento_parcela_valores_ck",
      sql`${t.valor} >= 0 and ${t.saldo} >= 0`,
    ),
  ],
);
