import { z } from "zod";
import { idPessoa } from "./pessoas.ts";

export const cadastrosGerais = {
  especialidades: {
    titulo: "Especialidades",
    singular: "especialidade",
    coluna: "descricao",
    novo: "Nova especialidade",
  },
  "tipos-de-profissional": {
    titulo: "Tipos de profissional",
    singular: "tipo de profissional",
    coluna: "nome",
    novo: "Novo tipo de profissional",
  },
  "classificacao-clientes": {
    titulo: "Classificação de clientes",
    singular: "classificação de clientes",
    coluna: "nome",
    novo: "Nova classificação",
  },
  "classificacao-parte-contraria": {
    titulo: "Classificação de parte contrária",
    singular: "classificação de parte contrária",
    coluna: "nome",
    novo: "Nova classificação",
  },
  parceiros: {
    titulo: "Parceiros",
    singular: "parceiro",
    coluna: "nome",
    novo: "Novo parceiro",
  },
  cidades: {
    titulo: "Cidades",
    singular: "cidade",
    coluna: "nome",
    novo: "Nova cidade",
  },
  estados: {
    titulo: "Estados",
    singular: "estado",
    coluna: "nome",
    novo: "Novo estado",
  },
  ceps: { titulo: "CEPs", singular: "CEP", coluna: "cep", novo: "Novo CEP" },
} as const;

export type SecaoCadastro = keyof typeof cadastrosGerais;
export function secaoCadastro(valor: unknown): valor is SecaoCadastro {
  return typeof valor === "string" && Object.hasOwn(cadastrosGerais, valor);
}

export const programaCadastro = (secao: SecaoCadastro) =>
  "configuracoes-geral-" + secao;

const nome = z.string().trim().min(1, "Informe o nome.").max(255);
const opcional = z.string().trim().max(500).optional();
const percentual = z
  .union([
    z.literal(""),
    z
      .string()
      .regex(
        /^(?:100(?:[.,]0{1,8})?|\d{1,2}(?:[.,]\d{1,8})?)$/,
        "Informe um percentual de 0 a 100 com até oito casas decimais.",
      ),
  ])
  .optional();

export const schemaCadastroGeral = z.discriminatedUnion("secao", [
  z.strictObject({ secao: z.literal("especialidades"), descricao: nome }),
  z.strictObject({
    secao: z.literal("tipos-de-profissional"),
    nome,
    exigeRegistro: z.boolean(),
  }),
  z.strictObject({ secao: z.literal("classificacao-clientes"), nome }),
  z.strictObject({ secao: z.literal("classificacao-parte-contraria"), nome }),
  z.strictObject({
    secao: z.literal("parceiros"),
    nome,
    percentual,
    pessoaId: z.union([idPessoa, z.literal("")]).optional(),
  }),
  z.strictObject({
    secao: z.literal("estados"),
    nome,
    sigla: z
      .string()
      .trim()
      .regex(/^[A-Za-z]{2}$/, "Informe duas letras."),
    codigoIbge: z.string().regex(/^\d{2}$/, "Informe dois dígitos do IBGE."),
  }),
  z.strictObject({
    secao: z.literal("cidades"),
    nome,
    estadoId: idPessoa,
    codigoIbge: z.string().regex(/^\d{7}$/, "Informe sete dígitos do IBGE."),
  }),
  z.strictObject({
    secao: z.literal("ceps"),
    cep: z.string().regex(/^\d{5}-?\d{3}$/, "Informe oito dígitos."),
    cidadeId: idPessoa,
    rua: opcional,
    bairro: opcional,
  }),
]);
export type CadastroGeral = z.infer<typeof schemaCadastroGeral>;
