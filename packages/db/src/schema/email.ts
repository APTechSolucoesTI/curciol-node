import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import {
  colunasAuditoria,
  escritorioId,
  identidade,
  referenciaLocal,
} from "./_comum.ts";
import { usuarioEscritorio } from "./acesso.ts";
import { arquivo, escritorio, mensagemSaida } from "./plataforma.ts";

const id = (nome: string) => bigint(nome, { mode: "bigint" });
const unidade = () => escritorioId().references(() => escritorio.id);
const instante = (nome: string) => timestamp(nome, { withTimezone: true });
const email = (nome: string) => varchar(nome, { length: 320 });

export const emailAssinatura = pgTable(
  "email_assinatura",
  {
    id: identidade(),
    escritorioId: unidade(),
    emailRemetente: email("email_remetente").notNull(),
    ativa: boolean("ativa").default(true).notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique("email_assinatura_local_uk").on(t.escritorioId, t.id),
    unique("email_assinatura_remetente_uk").on(
      t.escritorioId,
      t.emailRemetente,
    ),
    check(
      "email_assinatura_remetente_ck",
      sql`${t.emailRemetente} <> '' and ${t.emailRemetente} = lower(btrim(${t.emailRemetente}))`,
    ),
  ],
);

// A assinatura do remetente permanece a mesma; cada upload acrescenta uma versão.
export const emailAssinaturaVersao = pgTable(
  "email_assinatura_versao",
  {
    id: identidade(),
    escritorioId: unidade(),
    assinaturaId: id("assinatura_id").notNull(),
    arquivoId: uuid("arquivo_id"),
    nomeOriginal: varchar("nome_original", { length: 255 }).notNull(),
    tipo: varchar("tipo", { length: 10, enum: ["HTML", "IMAGEM"] }).notNull(),
    html: text("html").notNull(),
    padrao: boolean("padrao").default(true).notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique("email_assinatura_versao_local_uk").on(t.escritorioId, t.id),
    referenciaLocal(
      "email_assinatura_versao_assinatura_fk",
      t,
      t.assinaturaId,
      emailAssinatura,
    ),
    referenciaLocal(
      "email_assinatura_versao_arquivo_fk",
      t,
      t.arquivoId,
      arquivo,
    ),
    index("email_assinatura_versao_assinatura_idx").on(
      t.escritorioId,
      t.assinaturaId,
      t.id,
    ),
    index("email_assinatura_versao_arquivo_idx").on(
      t.escritorioId,
      t.arquivoId,
    ),
    check(
      "email_assinatura_versao_tipo_ck",
      sql`${t.tipo} in ('HTML', 'IMAGEM')`,
    ),
  ],
);

export const emailAnexo = pgTable(
  "email_anexo",
  {
    id: identidade(),
    escritorioId: unidade(),
    arquivoId: uuid("arquivo_id").notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique("email_anexo_arquivo_uk").on(t.escritorioId, t.arquivoId),
    referenciaLocal("email_anexo_arquivo_fk", t, t.arquivoId, arquivo),
  ],
);

export const emailEnvio = pgTable(
  "email_envio",
  {
    id: identidade(),
    escritorioId: unidade(),
    mensagemSaidaId: id("mensagem_saida_id").notNull(),
    destino: email("destino").notNull(),
    tentativa: integer("tentativa").notNull(),
    status: text("status", {
      enum: ["enviado", "falhou", "rejeitado"],
    }).notNull(),
    erro: text("erro"),
    ...colunasAuditoria(),
  },
  (t) => [
    unique("email_envio_tentativa_uk").on(
      t.escritorioId,
      t.mensagemSaidaId,
      t.destino,
      t.tentativa,
    ),
    referenciaLocal(
      "email_envio_saida_fk",
      t,
      t.mensagemSaidaId,
      mensagemSaida,
    ),
    check(
      "email_envio_status_ck",
      sql`${t.status} in ('enviado', 'falhou', 'rejeitado')`,
    ),
    check("email_envio_tentativa_ck", sql`${t.tentativa} >= 0`),
  ],
);

export const apmailUsuario = pgTable(
  "apmail_usuario",
  {
    id: identidade(),
    escritorioId: unidade(),
    usuarioId: id("usuario_id").notNull(),
    email: email("email"),
    avisos: boolean("avisos").default(true).notNull(),
    situacao: boolean("situacao"),
    conferidoEm: instante("conferido_em"),
    caixas: jsonb("caixas").$type<string[]>().default([]).notNull(),
    caixasEm: instante("caixas_em"),
    ...colunasAuditoria(),
  },
  (t) => [
    unique("apmail_usuario_escritorio_uk").on(t.escritorioId, t.usuarioId),
    foreignKey({
      name: "apmail_usuario_vinculo_fk",
      columns: [t.usuarioId, t.escritorioId],
      foreignColumns: [
        usuarioEscritorio.usuarioId,
        usuarioEscritorio.escritorioId,
      ],
    }).onDelete("cascade"),
    check("apmail_usuario_caixas_ck", sql`jsonb_typeof(${t.caixas}) = 'array'`),
  ],
);

export const apmailConversa = pgTable(
  "apmail_conversa",
  {
    id: identidade(),
    escritorioId: unidade(),
    threadId: uuid("thread_id").notNull(),
    assunto: text("assunto"),
    caixaId: uuid("caixa_id"),
    caixaNome: text("caixa_nome"),
    caixaEmail: email("caixa_email"),
    inicioEm: instante("inicio_em"),
    fimEm: instante("fim_em"),
    responsavelNome: text("responsavel_nome"),
    responsavelEmail: email("responsavel_email"),
    situacao: varchar("situacao", { length: 30 }),
    qtdMensagens: integer("qtd_mensagens").default(0).notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique("apmail_conversa_local_uk").on(t.escritorioId, t.id),
    unique("apmail_conversa_thread_uk").on(t.escritorioId, t.threadId),
    index("apmail_conversa_caixa_fim_idx").on(
      t.escritorioId,
      t.caixaId,
      t.fimEm,
      t.id,
    ),
    check("apmail_conversa_qtd_ck", sql`${t.qtdMensagens} >= 0`),
  ],
);

export const apmailConversaEmail = pgTable(
  "apmail_conversa_email",
  {
    escritorioId: unidade(),
    conversaId: id("conversa_id").notNull(),
    email: email("email").notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    primaryKey({ columns: [t.escritorioId, t.conversaId, t.email] }),
    referenciaLocal(
      "apmail_conversa_email_conversa_fk",
      t,
      t.conversaId,
      apmailConversa,
    ).onDelete("cascade"),
    index("apmail_conversa_email_endereco_idx").on(t.escritorioId, t.email),
    check(
      "apmail_conversa_email_endereco_ck",
      sql`${t.email} <> '' and ${t.email} = lower(btrim(${t.email}))`,
    ),
  ],
);

type EnderecoApmail = { email: string; nome?: string };

export const apmailMensagem = pgTable(
  "apmail_mensagem",
  {
    id: identidade(),
    escritorioId: unidade(),
    apmailId: uuid("apmail_id").notNull(),
    conversaId: id("conversa_id").notNull(),
    direcao: text("direcao", { enum: ["inbound", "outbound"] }).notNull(),
    assunto: text("assunto"),
    deNome: text("de_nome"),
    deEmail: email("de_email"),
    para: jsonb("para").$type<EnderecoApmail[]>().default([]).notNull(),
    cc: jsonb("cc").$type<EnderecoApmail[]>().default([]).notNull(),
    mensagemEm: instante("mensagem_em"),
    enviadoPorNome: text("enviado_por_nome"),
    enviadoPorEmail: email("enviado_por_email"),
    corpoHtml: text("corpo_html"),
    corpoTexto: text("corpo_texto"),
    qtdAnexos: integer("qtd_anexos").default(0).notNull(),
    qtdImagensCorpo: integer("qtd_imagens_corpo").default(0).notNull(),
    temConvite: boolean("tem_convite").default(false).notNull(),
    importadoEm: instante("importado_em").defaultNow().notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique("apmail_mensagem_apmail_uk").on(t.escritorioId, t.apmailId),
    referenciaLocal(
      "apmail_mensagem_conversa_fk",
      t,
      t.conversaId,
      apmailConversa,
    ).onDelete("cascade"),
    index("apmail_mensagem_cronologia_idx").on(
      t.escritorioId,
      t.conversaId,
      t.mensagemEm,
      t.id,
    ),
    check(
      "apmail_mensagem_direcao_ck",
      sql`${t.direcao} in ('inbound', 'outbound')`,
    ),
    check(
      "apmail_mensagem_qtd_ck",
      sql`${t.qtdAnexos} >= 0 and ${t.qtdImagensCorpo} >= 0`,
    ),
  ],
);

export const apmailSincronizacao = pgTable(
  "apmail_sincronizacao",
  {
    escritorioId: unidade(),
    chave: varchar("chave", { length: 64 }).notNull(),
    cursor: text("cursor"),
    ultimaRodadaEm: instante("ultima_rodada_em"),
    ultimoErro: varchar("ultimo_erro", { length: 500 }),
    concluidaEm: instante("concluida_em"),
    ...colunasAuditoria(),
  },
  (t) => [primaryKey({ columns: [t.escritorioId, t.chave] })],
);

export const apmailConsulta = pgTable("apmail_consulta", {
  id: uuid("id").defaultRandom().primaryKey(),
  escritorioId: unidade(),
  usuarioId: id("usuario_id").notNull(),
  operacao: text("operacao", { enum: ["envelope", "caixa", "mensagem", "teste", "conferir", "ligar"] }).notNull(),
  alvo: text("alvo").default("").notNull(),
  resultado: jsonb("resultado").$type<Record<string, unknown>>(),
  concluidaEm: instante("concluida_em"),
  ...colunasAuditoria(),
}, (t) => [
  foreignKey({
    name: "apmail_consulta_usuario_fk",
    columns: [t.usuarioId, t.escritorioId],
    foreignColumns: [usuarioEscritorio.usuarioId, usuarioEscritorio.escritorioId],
  }).onDelete("cascade"),
  index("apmail_consulta_pendente_idx").on(t.criadoEm).where(sql`${t.concluidaEm} is null`),
  index("apmail_consulta_usuario_idx").on(t.escritorioId, t.usuarioId, t.operacao, t.criadoEm),
  unique("apmail_consulta_aguardando_uk").on(t.escritorioId, t.usuarioId, t.operacao, t.alvo),
]);
