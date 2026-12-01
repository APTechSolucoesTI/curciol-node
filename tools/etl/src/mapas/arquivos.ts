import type { TransactionSql } from "postgres";
import type { CopiaTabela } from "../copiar-tabela.ts";

export const modelosComArquivo = [
  "modelo_documento_pf",
  "modelo_documento_pj",
  "modelo_documento_pfrep",
  "modelo_documento_misto",
] as const;
export const documentosComArquivo = [
  "documento",
  "contrato_documento",
] as const;
export const anexosDeMensagem = [
  "template_escritorio_anexo",
  "mensagem_anexo",
  "mensagem_agendada_anexo",
] as const;

type ReferenciaArquivo = {
  tabela: string;
  fonte: string;
  coluna: string;
  tipo?: "docx" | "pdf" | "imagem";
  obrigatorio?: boolean;
  nomeOriginal?: string;
};

export const referenciasArquivos: readonly ReferenciaArquivo[] = [
  {
    tabela: "pessoa",
    fonte: "foto",
    coluna: "foto_arquivo_id",
    tipo: "imagem",
  },
  {
    tabela: "pessoa",
    fonte: "assinatura",
    coluna: "assinatura_arquivo_id",
    tipo: "imagem",
  },
  {
    tabela: "escritorio",
    fonte: "logo_documento",
    coluna: "logo_documento",
    tipo: "imagem",
  },
  {
    tabela: "anexo",
    fonte: "arquivo",
    coluna: "arquivo_id",
    obrigatorio: true,
  },
  {
    tabela: "email_anexo",
    fonte: "caminho",
    coluna: "arquivo_id",
    obrigatorio: true,
    nomeOriginal: "nome_original",
  },
  ...[...modelosComArquivo, ...documentosComArquivo].map(
    (tabela): ReferenciaArquivo => ({
      tabela,
      fonte: "filename",
      coluna: "arquivo_docx_id",
      tipo: "docx",
      obrigatorio: true,
    }),
  ),
];

function mapearArquivo(
  tx: TransactionSql,
  escritorio: string | undefined,
  tabela: string,
  coluna: string,
  legadoId = tx`l.id`,
) {
  return tx`(select m.arquivo_id from etl.arquivo_legado m where m.escritorio_id = ${escritorio!}::bigint
    and m.tabela = ${tabela} and m.legacy_id = ${legadoId} and m.campo = ${coluna})`;
}

export const copiasComArquivo: readonly CopiaTabela[] = [
  ...[
    "tipo_modelo_documento",
    "modelo_documento",
    "modelo_doc_aplicacao",
    "documento_base_contrato",
    "padrao_atendimento_documento",
    "padrao_atend_modelo_doc",
  ].map((origem) => ({ origem })),
  ...[...modelosComArquivo, ...documentosComArquivo].map(
    (origem): CopiaTabela => ({
      origem,
      substituir: {
        arquivo_docx_id: (tx, escritorio) =>
          mapearArquivo(tx, escritorio, origem, "arquivo_docx_id"),
        arquivo_pdf_id: (tx, escritorio) =>
          mapearArquivo(tx, escritorio, origem, "arquivo_pdf_id"),
      },
      filtrar: (tx, escritorio) =>
        tx`${mapearArquivo(tx, escritorio, origem, "arquivo_docx_id")} is not null`,
    }),
  ),
  ...["anexo", "email_anexo"].map((origem): CopiaTabela => ({
    origem,
    substituir: {
      arquivo_id: (tx, escritorio) =>
        mapearArquivo(tx, escritorio, origem, "arquivo_id"),
      criado_por: (tx) =>
        origem === "email_anexo" ? tx`l.system_user_id` : tx`l.criacao_user_id`,
    },
    filtrar: (tx, escritorio) =>
      tx`${mapearArquivo(tx, escritorio, origem, "arquivo_id")} is not null`,
  })),
  ...anexosDeMensagem.map((origem): CopiaTabela => ({
    origem,
    substituir: {
      arquivo_id: (tx, escritorio) =>
        mapearArquivo(
          tx,
          escritorio,
          "email_anexo",
          "arquivo_id",
          tx`l.email_anexo_id`,
        ),
    },
  })),
];
