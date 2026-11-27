import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import {
  colunasAuditoria,
  escritorioId,
  exclusaoLogica,
  identidade,
  referenciaLocal,
} from "./_comum.ts";
import { usuario } from "./acesso.ts";
import { agendamento } from "./agenda.ts";
import { emailAssinatura, emailAssinaturaVersao } from "./email.ts";
import { pessoa } from "./pessoas.ts";
import { arquivo, escritorio } from "./plataforma.ts";

const id = (nome: string) => bigint(nome, { mode: "bigint" });
const unidade = () => escritorioId().references(() => escritorio.id);
const instante = (nome: string) => timestamp(nome, { withTimezone: true });
const canais = ["WHATSAPP", "EMAIL"] as const;
export const categoriasTemplate = [
  "CONFIRMACAO",
  "CONFIRMADO",
  "CANCELAMENTO",
  "LEMBRETE",
  "OUTROS",
] as const;
const respostas = [
  "SIM",
  "NAO",
  "ATENDENTE",
  "SUBSTITUIDA",
  "ENCERRADA",
] as const;
const agendadas = ["PENDENTE", "ENVIADA", "CANCELADA", "FALHOU"] as const;

// PENDENCIA PEND-063: o transporte usa as credenciais cifradas de escritorio_integracao.
export const whatsappConfig = pgTable(
  "whatsapp_config",
  {
    id: identidade(),
    escritorioId: unidade(),
    telefone: varchar("telefone", { length: 20 }),
    ativo: boolean("ativo").default(false).notNull(),
    ...colunasAuditoria(),
  },
  (t) => [unique("whatsapp_config_escritorio_uk").on(t.escritorioId)],
);

export const templateEscritorio = pgTable(
  "template_escritorio",
  {
    id: identidade(),
    escritorioId: unidade(),
    chave: text("chave").notNull(),
    descricao: text("descricao").notNull(),
    observacao: text("observacao"),
    habilitado: boolean("habilitado").default(true).notNull(),
    template: text("template"),
    titulo: text("titulo"),
    tipoTemplate: varchar("tipo_template", {
      length: 20,
      enum: canais,
    }).notNull(),
    readonly: boolean("readonly").default(false).notNull(),
    categoria: varchar("categoria", { length: 20, enum: categoriasTemplate }),
    respostasConfirmar: text("respostas_confirmar"),
    respostasCancelar: text("respostas_cancelar"),
    ignorarMaiusculas: boolean("ignorar_maiusculas").default(true).notNull(),
    templateConfirmadoId: id("template_confirmado_id"),
    templateCanceladoId: id("template_cancelado_id"),
    assinaturaModo: varchar("assinatura_modo", {
      length: 20,
      enum: ["PADRAO", "OUTRA", "NENHUMA"],
    })
      .default("PADRAO")
      .notNull(),
    assinaturaId: id("assinatura_id"),
    assinaturaVersaoId: id("assinatura_versao_id"),
    botaoConfirmarTexto: varchar("botao_confirmar_texto", {
      length: 60,
    }).default("Confirmar presença"),
    botaoConfirmarCor: varchar("botao_confirmar_cor", { length: 7 }).default(
      "#2e7d32",
    ),
    botaoCancelarTexto: varchar("botao_cancelar_texto", { length: 60 }).default(
      "Cancelar agendamento",
    ),
    botaoCancelarCor: varchar("botao_cancelar_cor", { length: 7 }).default(
      "#c62828",
    ),
    origem: varchar("origem", { length: 10, enum: ["CURCIOL", "META"] })
      .default("CURCIOL")
      .notNull(),
    metaNome: varchar("meta_nome", { length: 512 }),
    metaIdioma: varchar("meta_idioma", { length: 20 }),
    metaId: varchar("meta_id", { length: 64 }),
    metaWabaId: varchar("meta_waba_id", { length: 64 }),
    metaStatus: varchar("meta_status", { length: 30 }),
    metaCategoria: varchar("meta_categoria", { length: 30 }),
    metaFormato: varchar("meta_formato", {
      length: 20,
      enum: ["NAMED", "POSITIONAL"],
    }),
    metaComponentes: jsonb("meta_componentes").$type<unknown[]>(),
    metaSincronizadoEm: instante("meta_sincronizado_em"),
    rodape: varchar("rodape", { length: 60 }),
    botoes: text("botoes"),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique("template_escritorio_id_uk").on(t.escritorioId, t.id),
    unique("template_escritorio_chave_uk").on(t.escritorioId, t.chave),
    uniqueIndex("template_escritorio_meta_unico")
      .on(t.escritorioId, t.metaWabaId, t.metaNome, t.metaIdioma)
      .where(sql`${t.origem} = 'META' and ${t.excluidoEm} is null`),
    index("template_escritorio_canal_categoria_idx").on(
      t.escritorioId,
      t.tipoTemplate,
      t.categoria,
    ),
    referenciaLocal(
      "template_confirmado_local_fk",
      t,
      t.templateConfirmadoId,
      t,
    ),
    referenciaLocal("template_cancelado_local_fk", t, t.templateCanceladoId, t),
    index("template_confirmado_local_idx").on(
      t.escritorioId,
      t.templateConfirmadoId,
    ),
    index("template_cancelado_local_idx").on(
      t.escritorioId,
      t.templateCanceladoId,
    ),
    referenciaLocal(
      "template_assinatura_local_fk",
      t,
      t.assinaturaId,
      emailAssinatura,
    ),
    index("template_assinatura_local_idx").on(t.escritorioId, t.assinaturaId),
    referenciaLocal("template_assinatura_versao_fk", t, t.assinaturaVersaoId, emailAssinaturaVersao),
    index("template_assinatura_versao_idx").on(t.escritorioId, t.assinaturaVersaoId),
    check(
      "template_assinatura_modo_ck",
      sql`${t.assinaturaModo} in ('PADRAO', 'OUTRA', 'NENHUMA')`,
    ),
    check("template_canal_ck", sql`${t.tipoTemplate} in ('WHATSAPP', 'EMAIL')`),
    check(
      "template_categoria_ck",
      sql`${t.categoria} in ('CONFIRMACAO', 'CONFIRMADO', 'CANCELAMENTO', 'LEMBRETE', 'OUTROS')`,
    ),
    check("template_origem_ck", sql`${t.origem} in ('CURCIOL', 'META')`),
    check(
      "template_meta_formato_ck",
      sql`${t.metaFormato} in ('NAMED', 'POSITIONAL')`,
    ),
  ],
);

// PENDENCIA PEND-064: o histórico atende também aos envios avulsos de e-mail.
export const mensagem = pgTable(
  "mensagem",
  {
    id: identidade(),
    escritorioId: unidade(),
    agendamentoId: id("agendamento_id"),
    templateEscritorioId: id("template_escritorio_id"),
    usuarioId: id("usuario_id").references(() => usuario.id),
    titulo: text("titulo"),
    template: text("template"),
    enviadoEm: instante("enviado_em").defaultNow().notNull(),
    tipoMensagem: varchar("tipo_mensagem", {
      length: 20,
      enum: canais,
    }).notNull(),
    destino: varchar("destino", { length: 320 }).notNull(),
    retorno: text("retorno"),
    resposta: varchar("resposta", { length: 20, enum: respostas }),
    respostaTexto: varchar("resposta_texto", { length: 2000 }),
    respondidoEm: instante("respondido_em"),
    respostaObs: text("resposta_obs"),
    assinaturaId: id("assinatura_id"),
    entrega: varchar("entrega", { length: 1, enum: ["A", "E", "N"] }),
    entregaEm: instante("entrega_em"),
    apchatMensagemId: text("apchat_mensagem_id"),
    apchatTicketId: id("apchat_ticket_id"),
    ...colunasAuditoria(),
  },
  (t) => [
    unique("mensagem_local_id_uk").on(t.escritorioId, t.id),
    referenciaLocal(
      "mensagem_assinatura_local_fk",
      t,
      t.assinaturaId,
      emailAssinaturaVersao,
    ),
    index("mensagem_assinatura_local_idx").on(t.escritorioId, t.assinaturaId),
    index("mensagem_usuario_idx").on(t.usuarioId),
    index("mensagem_template_local_idx").on(
      t.escritorioId,
      t.templateEscritorioId,
    ),
    referenciaLocal(
      "mensagem_agendamento_local_fk",
      t,
      t.agendamentoId,
      agendamento,
    ),
    referenciaLocal(
      "mensagem_template_local_fk",
      t,
      t.templateEscritorioId,
      templateEscritorio,
    ),
    index("mensagem_agendamento_idx").on(
      t.escritorioId,
      t.agendamentoId,
      t.enviadoEm,
    ),
    index("mensagem_apchat_ticket_idx")
      .on(t.escritorioId, t.apchatTicketId)
      .where(sql`${t.apchatTicketId} is not null`),
    index("mensagem_aguardando_entrega_idx")
      .on(t.escritorioId, t.enviadoEm)
      .where(sql`${t.entrega} = 'A'`),
    index("mensagem_esperando_resposta_idx")
      .on(t.escritorioId, t.enviadoEm)
      .where(sql`${t.resposta} is null`),
    check("mensagem_canal_ck", sql`${t.tipoMensagem} in ('WHATSAPP', 'EMAIL')`),
    check("mensagem_entrega_ck", sql`${t.entrega} in ('A', 'E', 'N')`),
    check(
      "mensagem_resposta_ck",
      sql`${t.resposta} in ('SIM', 'NAO', 'ATENDENTE', 'SUBSTITUIDA', 'ENCERRADA')`,
    ),
  ],
);

export const mensagemAgendada = pgTable(
  "mensagem_agendada",
  {
    id: identidade(),
    escritorioId: unidade(),
    agendamentoId: id("agendamento_id").notNull(),
    templateEscritorioId: id("template_escritorio_id"),
    mensagemId: id("mensagem_id"),
    usuarioId: id("usuario_id").references(() => usuario.id),
    tipoMensagem: varchar("tipo_mensagem", {
      length: 20,
      enum: canais,
    }).notNull(),
    destino: varchar("destino", { length: 320 }).notNull(),
    titulo: text("titulo"),
    texto: text("texto").notNull(),
    enviarEm: instante("enviar_em").notNull(),
    situacao: varchar("situacao", { length: 20, enum: agendadas })
      .default("PENDENTE")
      .notNull(),
    tentativas: integer("tentativas").default(0).notNull(),
    motivo: text("motivo"),
    processadoEm: instante("processado_em"),
    assinaturaId: id("assinatura_id"),
    ...colunasAuditoria(),
  },
  (t) => [
    unique("mensagem_agendada_id_uk").on(t.escritorioId, t.id),
    referenciaLocal(
      "mensagem_agendada_assinatura_local_fk",
      t,
      t.assinaturaId,
      emailAssinaturaVersao,
    ),
    index("mensagem_agendada_assinatura_local_idx").on(
      t.escritorioId,
      t.assinaturaId,
    ),
    index("mensagem_agendada_usuario_idx").on(t.usuarioId),
    index("mensagem_agendada_template_local_idx").on(
      t.escritorioId,
      t.templateEscritorioId,
    ),
    index("mensagem_agendada_envio_local_idx").on(t.escritorioId, t.mensagemId),
    referenciaLocal(
      "mensagem_agendada_agenda_local_fk",
      t,
      t.agendamentoId,
      agendamento,
    ).onDelete("cascade"),
    referenciaLocal(
      "mensagem_agendada_template_local_fk",
      t,
      t.templateEscritorioId,
      templateEscritorio,
    ),
    referenciaLocal(
      "mensagem_agendada_envio_local_fk",
      t,
      t.mensagemId,
      mensagem,
    ),
    index("mensagem_agendada_agendamento_idx").on(
      t.escritorioId,
      t.agendamentoId,
    ),
    index("mensagem_agendada_pendente_idx")
      .on(t.escritorioId, t.enviarEm)
      .where(sql`${t.situacao} = 'PENDENTE'`),
    check(
      "mensagem_agendada_canal_ck",
      sql`${t.tipoMensagem} in ('WHATSAPP', 'EMAIL')`,
    ),
    check(
      "mensagem_agendada_situacao_ck",
      sql`${t.situacao} in ('PENDENTE', 'ENVIADA', 'CANCELADA', 'FALHOU')`,
    ),
    check("mensagem_agendada_tentativas_ck", sql`${t.tentativas} >= 0`),
  ],
);

export const templateAcao = pgTable(
  "template_acao",
  {
    id: identidade(),
    escritorioId: unidade(),
    templateEscritorioId: id("template_escritorio_id").notNull(),
    url: text("url"),
    label: text("label"),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal(
      "template_acao_template_local_fk",
      t,
      t.templateEscritorioId,
      templateEscritorio,
    ).onDelete("cascade"),
    index("template_acao_template_idx").on(
      t.escritorioId,
      t.templateEscritorioId,
    ),
  ],
);

export const mensagemAcao = pgTable(
  "mensagem_acao",
  {
    id: identidade(),
    escritorioId: unidade(),
    mensagemId: id("mensagem_id").notNull(),
    url: text("url"),
    label: text("label"),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal(
      "mensagem_acao_envio_local_fk",
      t,
      t.mensagemId,
      mensagem,
    ).onDelete("cascade"),
    index("mensagem_acao_envio_idx").on(t.escritorioId, t.mensagemId),
  ],
);

export const templateEscritorioAnexo = pgTable(
  "template_escritorio_anexo",
  {
    id: identidade(),
    escritorioId: unidade(),
    templateEscritorioId: id("template_escritorio_id").notNull(),
    arquivoId: uuid("arquivo_id").notNull(),
    ordem: integer("ordem").default(0).notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique("template_anexo_local_uk").on(
      t.escritorioId,
      t.templateEscritorioId,
      t.arquivoId,
    ),
    referenciaLocal(
      "template_anexo_template_local_fk",
      t,
      t.templateEscritorioId,
      templateEscritorio,
    ).onDelete("cascade"),
    referenciaLocal("template_anexo_arquivo_local_fk", t, t.arquivoId, arquivo),
    index("template_anexo_arquivo_local_idx").on(t.escritorioId, t.arquivoId),
  ],
);

export const mensagemAnexo = pgTable(
  "mensagem_anexo",
  {
    id: identidade(),
    escritorioId: unidade(),
    mensagemId: id("mensagem_id").notNull(),
    arquivoId: uuid("arquivo_id").notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique("mensagem_anexo_local_uk").on(
      t.escritorioId,
      t.mensagemId,
      t.arquivoId,
    ),
    referenciaLocal(
      "mensagem_anexo_envio_local_fk",
      t,
      t.mensagemId,
      mensagem,
    ).onDelete("cascade"),
    referenciaLocal("mensagem_anexo_arquivo_local_fk", t, t.arquivoId, arquivo),
    index("mensagem_anexo_arquivo_local_idx").on(t.escritorioId, t.arquivoId),
  ],
);

export const mensagemAgendadaAnexo = pgTable(
  "mensagem_agendada_anexo",
  {
    id: identidade(),
    escritorioId: unidade(),
    mensagemAgendadaId: id("mensagem_agendada_id").notNull(),
    arquivoId: uuid("arquivo_id").notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique("mensagem_agendada_anexo_local_uk").on(
      t.escritorioId,
      t.mensagemAgendadaId,
      t.arquivoId,
    ),
    index("mensagem_agendada_anexo_arquivo_local_idx").on(
      t.escritorioId,
      t.arquivoId,
    ),
    referenciaLocal(
      "mensagem_agendada_anexo_msg_local_fk",
      t,
      t.mensagemAgendadaId,
      mensagemAgendada,
    ).onDelete("cascade"),
    referenciaLocal(
      "mensagem_agendada_anexo_arquivo_local_fk",
      t,
      t.arquivoId,
      arquivo,
    ),
  ],
);

export const apchatUsuario = pgTable(
  "apchat_usuario",
  {
    id: identidade(),
    escritorioId: unidade(),
    usuarioId: id("usuario_id")
      .notNull()
      .references(() => usuario.id),
    apchatUsuarioId: id("apchat_usuario_id"),
    apchatServidor: varchar("apchat_servidor", { length: 255 }),
    avisos: boolean("avisos").default(true).notNull(),
    mostrarAbertos: boolean("mostrar_abertos").default(false).notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique("apchat_usuario_local_uk").on(t.escritorioId, t.usuarioId),
    index("apchat_usuario_usuario_idx").on(t.usuarioId),
    uniqueIndex("apchat_usuario_atendente_uk")
      .on(
        t.escritorioId,
        sql`coalesce(${t.apchatServidor}, '')`,
        t.apchatUsuarioId,
      )
      .where(sql`${t.apchatUsuarioId} is not null`),
  ],
);

export const apchatContatoLog = pgTable(
  "apchat_contato_log",
  {
    id: identidade(),
    escritorioId: unidade(),
    pessoaId: id("pessoa_id").notNull(),
    origem: varchar("origem", {
      length: 30,
      enum: [
        "CADASTRO_CLIENTE",
        "SINCRONIZAR_TODOS",
        "FILA",
        "CONTATOS_SEM_VINCULO",
        "CONCILIACAO",
      ],
    }).notNull(),
    operacao: varchar("operacao", {
      length: 20,
      enum: ["CREATE", "UPDATE", "NENHUMA", "TRANSFERENCIA"],
    }).notNull(),
    situacao: varchar("situacao", {
      length: 20,
      enum: ["SUCESSO", "PENDENTE", "ERRO", "IGNORADO"],
    }).notNull(),
    numero: varchar("numero", { length: 20 }),
    numeroAnterior: varchar("numero_anterior", { length: 20 }),
    apchatContatoId: id("apchat_contato_id"),
    httpStatus: integer("http_status"),
    mensagem: varchar("mensagem", { length: 2000 }),
    usuarioId: id("usuario_id").references(() => usuario.id),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal(
      "apchat_contato_log_pessoa_local_fk",
      t,
      t.pessoaId,
      pessoa,
    ),
    index("apchat_contato_log_pessoa_idx").on(
      t.escritorioId,
      t.pessoaId,
      t.id.desc(),
    ),
    index("apchat_contato_log_usuario_idx").on(t.usuarioId),
    check(
      "apchat_contato_log_origem_ck",
      sql`${t.origem} in ('CADASTRO_CLIENTE', 'SINCRONIZAR_TODOS', 'FILA', 'CONTATOS_SEM_VINCULO', 'CONCILIACAO')`,
    ),
    check(
      "apchat_contato_log_operacao_ck",
      sql`${t.operacao} in ('CREATE', 'UPDATE', 'NENHUMA', 'TRANSFERENCIA')`,
    ),
    check(
      "apchat_contato_log_situacao_ck",
      sql`${t.situacao} in ('SUCESSO', 'PENDENTE', 'ERRO', 'IGNORADO')`,
    ),
  ],
);

export const apchatContatoIgnorado = pgTable(
  "apchat_contato_ignorado",
  {
    id: identidade(),
    escritorioId: unidade(),
    contatoId: id("contato_id").notNull(),
    numero: varchar("numero", { length: 20 }),
    nome: varchar("nome", { length: 255 }),
    usuarioId: id("usuario_id").references(() => usuario.id),
    ...colunasAuditoria(),
  },
  (t) => [
    unique("apchat_contato_ignorado_local_uk").on(t.escritorioId, t.contatoId),
    index("apchat_contato_ignorado_usuario_idx").on(t.usuarioId),
  ],
);

export const apchatFila = pgTable(
  "apchat_fila",
  {
    id: identidade(),
    escritorioId: unidade(),
    motivo: varchar("motivo", {
      length: 20,
      enum: ["ENVIO", "TRANSFERENCIA"],
    }).notNull(),
    numero: varchar("numero", { length: 20 }).notNull(),
    pessoaId: id("pessoa_id"),
    contatoAntigoId: id("contato_antigo_id"),
    numeroAntigo: varchar("numero_antigo", { length: 20 }),
    tentativas: integer("tentativas").default(0).notNull(),
    maxTentativas: integer("max_tentativas").default(24).notNull(),
    proximaTentativa: instante("proxima_tentativa").defaultNow().notNull(),
    encerradoEm: instante("encerrado_em"),
    ultimoErro: varchar("ultimo_erro", { length: 2000 }),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal("apchat_fila_pessoa_local_fk", t, t.pessoaId, pessoa),
    index("apchat_fila_pessoa_local_idx").on(t.escritorioId, t.pessoaId),
    uniqueIndex("apchat_fila_pendente_uk")
      .on(
        t.escritorioId,
        t.motivo,
        t.numero,
        sql`coalesce(${t.contatoAntigoId}, 0)`,
      )
      .where(sql`${t.encerradoEm} is null`),
    index("apchat_fila_proxima_idx")
      .on(t.escritorioId, t.proximaTentativa)
      .where(sql`${t.encerradoEm} is null`),
    check(
      "apchat_fila_motivo_ck",
      sql`${t.motivo} in ('ENVIO', 'TRANSFERENCIA')`,
    ),
    check(
      "apchat_fila_tentativas_ck",
      sql`${t.maxTentativas} between 1 and 24 and ${t.tentativas} between 0 and ${t.maxTentativas}`,
    ),
  ],
);

export const apchatWebhookEvento = pgTable(
  "apchat_webhook_evento",
  {
    id: identidade(),
    escritorioId: unidade(),
    eventoId: text("evento_id").notNull(),
    recebidoEm: instante("recebido_em").defaultNow().notNull(),
    ip: text("ip"),
    metodo: text("metodo").notNull(),
    ticketId: id("ticket_id"),
    deMim: boolean("de_mim"),
    ...colunasAuditoria(),
  },
  (t) => [
    unique("apchat_webhook_evento_local_uk").on(t.escritorioId, t.eventoId),
    index("apchat_webhook_evento_recebido_idx").on(
      t.escritorioId,
      t.recebidoEm,
    ),
    index("apchat_webhook_evento_ticket_idx")
      .on(t.escritorioId, t.id.desc())
      .where(sql`${t.ticketId} is not null`),
    check(
      "apchat_webhook_evento_identificador_ck",
      sql`length(${t.eventoId}) > 0`,
    ),
  ],
);
