import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import {
  colunasAuditoria,
  dinheiro,
  escritorioId,
  exclusaoLogica,
  identidade,
  percentual,
} from "./_comum.ts";
import { cidade } from "./geografia.ts";
import { arquivo, escritorio } from "./plataforma.ts";

const id = (nome: string) => bigint(nome, { mode: "bigint" });

function escritorioLocal() {
  return escritorioId().references(() => escritorio.id);
}

function referenciaLocal(
  nome: string,
  origem: { escritorioId: AnyPgColumn },
  coluna: AnyPgColumn,
  destino: { escritorioId: AnyPgColumn; id: AnyPgColumn },
) {
  return foreignKey({
    name: nome,
    columns: [origem.escritorioId, coluna],
    foreignColumns: [destino.escritorioId, destino.id],
  });
}

export const nacionalidade = pgTable("nacionalidade", {
  id: identidade(),
  nome: varchar("nome", { length: 30 }).notNull().unique(),
});

export const sexo = pgTable("sexo", {
  id: identidade(),
  nome: varchar("nome", { length: 30 }).notNull().unique(),
});

export const estadoCivil = pgTable("estado_civil", {
  id: identidade(),
  nome: varchar("nome", { length: 30 }).notNull().unique(),
});

export const tipoPessoa = pgTable(
  "tipo_pessoa",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    nome: varchar("nome", { length: 20 }).notNull(),
    sigla: varchar("sigla", { length: 2 }).notNull(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    unique().on(t.escritorioId, t.sigla),
  ],
);

export const pessoaPapelTipo = pgTable(
  "pessoa_papel_tipo",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    codigo: text("codigo").notNull(),
    nome: text("nome").notNull(),
    cor: varchar("cor", { length: 10 }).notNull().default("#ffffff"),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    unique().on(t.escritorioId, t.codigo),
  ],
);

export const tipoProfissional = pgTable(
  "tipo_profissional",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    nome: varchar("nome", { length: 255 }).notNull(),
    exigeRegistro: boolean("exige_registro").notNull().default(false),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    unique().on(t.escritorioId, t.nome),
  ],
);

export const situacaoProfissional = pgTable(
  "situacao_profissional",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    nome: varchar("nome", { length: 255 }).notNull(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    unique().on(t.escritorioId, t.nome),
  ],
);

export const especialidade = pgTable(
  "especialidade",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    descricao: text("descricao").notNull(),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    unique().on(t.escritorioId, t.descricao),
  ],
);

export const classificacoes = pgTable(
  "classificacoes",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    codigo: text("codigo"),
    nome: varchar("nome", { length: 255 }).notNull(),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    unique().on(t.escritorioId, t.codigo),
    unique().on(t.escritorioId, t.nome),
  ],
);

export const classificacoesContraparteDados = pgTable(
  "classificacoes_contraparte_dados",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    nome: varchar("nome", { length: 255 }).notNull(),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    unique().on(t.escritorioId, t.nome),
  ],
);

export const pessoa = pgTable(
  "pessoa",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    tipoPessoaId: id("tipo_pessoa_id").notNull(),
    nome: varchar("nome", { length: 255 }).notNull(),
    nomeBusca: varchar("nome_busca", { length: 255 }),
    email: varchar("email", { length: 255 }),
    telefone: varchar("telefone", { length: 20 }),
    aceitaReceberMensagensWhatsapp: boolean("aceita_receber_mensagens_whatsapp")
      .notNull()
      .default(false),
    dtNascimentoAbertura: date("dt_nascimento_abertura"),
    dtFalecimento: date("dt_falecimento"),
    cpfCnpj: varchar("cpf_cnpj", { length: 14 }),
    rgIe: varchar("rg_ie", { length: 16 }),
    orgaoEmissor: varchar("orgao_emissor", { length: 20 }),
    sexoId: id("sexo_id").references(() => sexo.id),
    nacionalidadeId: id("nacionalidade_id").references(() => nacionalidade.id),
    estadoCivilId: id("estado_civil_id").references(() => estadoCivil.id),
    profissao: text("profissao"),
    nit: varchar("nit", { length: 255 }),
    ctps: varchar("ctps", { length: 255 }),
    situacaoProfissionalId: id("situacao_profissional_id"),
    orgao: varchar("orgao", { length: 255 }),
    unidade: varchar("unidade", { length: 255 }),
    observacao: text("observacao"),
    assinaturaArquivoId: uuid("assinatura_arquivo_id"),
    tratamento: text("tratamento"),
    tipoProfissionalId: id("tipo_profissional_id"),
    orgaoRegistroProfissional: varchar("orgao_registro_profissional", {
      length: 30,
    }),
    registroProfissional: varchar("registro_profissional", { length: 255 }),
    fotoArquivoId: uuid("foto_arquivo_id"),
    idapchat: id("idapchat"),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    referenciaLocal("pessoa_tipo_fk", t, t.tipoPessoaId, tipoPessoa),
    referenciaLocal(
      "pessoa_assinatura_arquivo_fk",
      t,
      t.assinaturaArquivoId,
      arquivo,
    ),
    referenciaLocal("pessoa_foto_arquivo_fk", t, t.fotoArquivoId, arquivo),
    referenciaLocal(
      "pessoa_tipo_profissional_fk",
      t,
      t.tipoProfissionalId,
      tipoProfissional,
    ),
    referenciaLocal(
      "pessoa_situacao_profissional_fk",
      t,
      t.situacaoProfissionalId,
      situacaoProfissional,
    ),
    uniqueIndex("pessoa_cpf_cnpj_ativo_uidx")
      .on(t.escritorioId, t.cpfCnpj)
      .where(sql`${t.excluidoEm} is null and ${t.cpfCnpj} is not null`),
    check("pessoa_cpf_cnpj_digitos_ck", sql`${t.cpfCnpj} ~ '^[0-9]+$'`),
    check("pessoa_nome_ck", sql`btrim(${t.nome}) <> ''`),
    index("pessoa_nome_busca_idx").on(t.escritorioId, t.nomeBusca),
    index("pessoa_registro_profissional_idx").on(
      t.escritorioId,
      t.registroProfissional,
    ),
    index("pessoa_rg_ie_idx").on(t.escritorioId, t.rgIe),
    index("pessoa_idapchat_idx").on(t.escritorioId, t.idapchat),
    index("pessoa_tipo_idx").on(t.escritorioId, t.tipoPessoaId),
    index("pessoa_tipo_profissional_idx").on(
      t.escritorioId,
      t.tipoProfissionalId,
    ),
    index("pessoa_situacao_profissional_idx").on(
      t.escritorioId,
      t.situacaoProfissionalId,
    ),
    index("pessoa_sexo_idx").on(t.sexoId),
    index("pessoa_nacionalidade_idx").on(t.nacionalidadeId),
    index("pessoa_estado_civil_idx").on(t.estadoCivilId),
    index("pessoa_assinatura_arquivo_idx").on(
      t.escritorioId,
      t.assinaturaArquivoId,
    ),
    index("pessoa_foto_arquivo_idx").on(t.escritorioId, t.fotoArquivoId),
  ],
);

export const pessoaContato = pgTable(
  "pessoa_contato",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    pessoaId: id("pessoa_id").notNull(),
    descricao: varchar("descricao", { length: 255 }),
    telefone: varchar("telefone", { length: 20 }),
    email: varchar("email", { length: 255 }),
    principal: boolean("principal").notNull().default(false),
    nome: varchar("nome", { length: 255 }),
    representanteId: id("representante_id"),
    idapchat: id("idapchat"),
    ...colunasAuditoria(),
  },
  (t) => {
    const digitosTelefone = sql`regexp_replace(${t.telefone}, '[^0-9]', '', 'g')`;
    return [
      referenciaLocal("pessoa_contato_pessoa_fk", t, t.pessoaId, pessoa),
      referenciaLocal(
        "pessoa_contato_representante_fk",
        t,
        t.representanteId,
        pessoa,
      ),
      uniqueIndex("pessoa_contato_principal_uidx")
        .on(t.escritorioId, t.pessoaId)
        .where(sql`${t.principal}`),
      uniqueIndex("pessoa_contato_telefone_principal_uidx")
        .on(t.escritorioId, digitosTelefone)
        .where(sql`${t.principal} and ${digitosTelefone} <> ''`),
      index("pessoa_contato_pessoa_idx").on(t.escritorioId, t.pessoaId),
      index("pessoa_contato_representante_idx").on(
        t.escritorioId,
        t.representanteId,
      ),
      index("pessoa_contato_idapchat_idx").on(t.escritorioId, t.idapchat),
    ];
  },
);

export const pessoaEndereco = pgTable(
  "pessoa_endereco",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    pessoaId: id("pessoa_id").notNull(),
    cidadeId: id("cidade_id")
      .notNull()
      .references(() => cidade.id),
    cep: varchar("cep", { length: 8 }).notNull(),
    rua: varchar("rua", { length: 500 }).notNull(),
    bairro: varchar("bairro", { length: 500 }).notNull(),
    numero: varchar("numero", { length: 100 }).notNull(),
    complemento: varchar("complemento", { length: 500 }),
    principal: boolean("principal").notNull().default(false),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal("pessoa_endereco_pessoa_fk", t, t.pessoaId, pessoa),
    check("pessoa_endereco_cep_ck", sql`${t.cep} ~ '^[0-9]{8}$'`),
    index("pessoa_endereco_pessoa_idx").on(t.escritorioId, t.pessoaId),
    index("pessoa_endereco_cidade_idx").on(t.cidadeId),
  ],
);

export const pessoaGrupo = pgTable(
  "pessoa_grupo",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    pessoaId: id("pessoa_id").notNull(),
    grupoId: id("grupo_id").notNull(),
    cor: varchar("cor", { length: 10 }).notNull().default("#ffffff"),
  },
  (t) => [
    referenciaLocal("pessoa_grupo_pessoa_fk", t, t.pessoaId, pessoa),
    referenciaLocal("pessoa_grupo_papel_fk", t, t.grupoId, pessoaPapelTipo),
    unique().on(t.escritorioId, t.pessoaId, t.grupoId),
    index("pessoa_grupo_papel_idx").on(t.escritorioId, t.grupoId),
  ],
);

export const pessoaEspecialidade = pgTable(
  "pessoa_especialidade",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    pessoaId: id("pessoa_id").notNull(),
    especialidadeId: id("especialidade_id").notNull(),
  },
  (t) => [
    referenciaLocal("pessoa_especialidade_pessoa_fk", t, t.pessoaId, pessoa),
    referenciaLocal(
      "pessoa_especialidade_tipo_fk",
      t,
      t.especialidadeId,
      especialidade,
    ),
    unique("pessoa_especialidade_vinculo_unique").on(
      t.escritorioId,
      t.pessoaId,
      t.especialidadeId,
    ),
    index("pessoa_especialidade_tipo_idx").on(
      t.escritorioId,
      t.especialidadeId,
    ),
  ],
);

export const pessoaRepresentantesLegais = pgTable(
  "pessoa_representantes_legais",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    pessoaJuridicaId: id("pessoa_juridica_id").notNull(),
    representanteId: id("representante_id").notNull(),
    descricao: varchar("descricao", { length: 255 }).notNull(),
    principal: boolean("principal").notNull().default(false),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal(
      "pessoa_representante_representado_fk",
      t,
      t.pessoaJuridicaId,
      pessoa,
    ),
    referenciaLocal(
      "pessoa_representante_representante_fk",
      t,
      t.representanteId,
      pessoa,
    ),
    unique("pessoa_representante_vinculo_unique").on(
      t.escritorioId,
      t.pessoaJuridicaId,
      t.representanteId,
    ),
    index("pessoa_representante_vinculo_idx").on(
      t.escritorioId,
      t.representanteId,
    ),
  ],
);

export const classificacoesCliente = pgTable(
  "classificacoes_cliente",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    pessoaId: id("pessoa_id").notNull(),
    classificacoesId: id("classificacoes_id").notNull(),
  },
  (t) => [
    referenciaLocal("classificacoes_cliente_pessoa_fk", t, t.pessoaId, pessoa),
    referenciaLocal(
      "classificacoes_cliente_tipo_fk",
      t,
      t.classificacoesId,
      classificacoes,
    ),
    unique("classificacoes_cliente_vinculo_unique").on(
      t.escritorioId,
      t.pessoaId,
      t.classificacoesId,
    ),
    index("classificacoes_cliente_tipo_idx").on(
      t.escritorioId,
      t.classificacoesId,
    ),
  ],
);

export const contraparte = pgTable(
  "contraparte",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    processoId: id("processo_id").notNull(),
    pessoaId: id("pessoa_id").notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal("contraparte_pessoa_fk", t, t.pessoaId, pessoa),
    unique().on(t.escritorioId, t.id),
    unique().on(t.escritorioId, t.processoId, t.pessoaId),
    index("contraparte_pessoa_idx").on(t.escritorioId, t.pessoaId),
  ],
);

export const classificacoesContraparte = pgTable(
  "classificacoes_contraparte",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    contraparteId: id("contraparte_id"),
    pessoaId: id("pessoa_id").notNull(),
    classificacoesContraparteDadosId: id(
      "classificacoes_contraparte_dados_id",
    ).notNull(),
  },
  (t) => [
    referenciaLocal(
      "classificacoes_contraparte_pessoa_fk",
      t,
      t.pessoaId,
      pessoa,
    ),
    referenciaLocal(
      "classificacoes_contraparte_classificacao_fk",
      t,
      t.classificacoesContraparteDadosId,
      classificacoesContraparteDados,
    ),
    referenciaLocal(
      "classificacoes_contraparte_vinculo_fk",
      t,
      t.contraparteId,
      contraparte,
    ),
    unique("classificacoes_contraparte_vinculo_unique")
      .on(
        t.escritorioId,
        t.pessoaId,
        t.classificacoesContraparteDadosId,
        t.contraparteId,
      )
      .nullsNotDistinct(),
    index("classificacoes_contraparte_tipo_idx").on(
      t.escritorioId,
      t.classificacoesContraparteDadosId,
    ),
    index("classificacoes_contraparte_vinculo_idx").on(
      t.escritorioId,
      t.contraparteId,
    ),
  ],
);

export const parceiro = pgTable(
  "parceiro",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    nome: text("nome").notNull(),
    percentual: percentual("percentual"),
    pessoaId: id("pessoa_id"),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal("parceiro_pessoa_fk", t, t.pessoaId, pessoa),
    unique().on(t.escritorioId, t.id),
    index("parceiro_pessoa_idx").on(t.escritorioId, t.pessoaId),
  ],
);

export const escritorioParceiro = pgTable(
  "escritorio_parceiro",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    parceiroId: id("parceiro_id").notNull(),
  },
  (t) => [
    referenciaLocal(
      "escritorio_parceiro_parceiro_fk",
      t,
      t.parceiroId,
      parceiro,
    ),
    unique().on(t.escritorioId, t.parceiroId),
  ],
);

export const contaProfissional = pgTable(
  "conta_profissional",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    contaId: id("conta_id").notNull(),
    pessoaId: id("pessoa_id").notNull(),
    percentual: percentual("percentual"),
    valor: dinheiro("valor"),
    ordem: integer("ordem"),
  },
  (t) => [
    referenciaLocal("conta_profissional_pessoa_fk", t, t.pessoaId, pessoa),
    index("conta_profissional_conta_idx").on(t.escritorioId, t.contaId),
    index("conta_profissional_pessoa_idx").on(t.escritorioId, t.pessoaId),
  ],
);
