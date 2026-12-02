import { z } from "zod";
import { formatarCnpj } from "./escritorio.ts";

export function formatarDocumentoPessoa(valor: string) {
  const numero = valor.replace(/\D/g, "");
  return numero.length === 14
    ? formatarCnpj(numero)
    : numero.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
}

export function formatarCepPessoa(valor: string) {
  return valor.replace(/\D/g, "").replace(/^(\d{5})(\d{3})$/, "$1-$2");
}

export const papeisPessoa = {
  clientes: {
    papel: "cliente",
    programa: "pessoas.clientes",
    plural: "Clientes",
    singular: "cliente",
  },
  parceiros: {
    papel: "parceiro",
    programa: "pessoas.parceiros",
    plural: "Parceiros",
    singular: "parceiro",
  },
  "representantes-legais": {
    papel: "representante_legal",
    programa: "pessoas.representantes",
    plural: "Representantes legais",
    singular: "representante legal",
  },
  "parte-contraria": {
    papel: "contraparte",
    programa: "pessoas.contraparte",
    plural: "Partes contrárias",
    singular: "parte contrária",
  },
  profissionais: {
    papel: "profissional",
    programa: "pessoas.profissionais",
    plural: "Profissionais",
    singular: "profissional",
  },
  fornecedores: {
    papel: "fornecedor",
    programa: "pessoas.fornecedores",
    plural: "Fornecedores",
    singular: "fornecedor",
  },
} as const;

export type SecaoPessoa = keyof typeof papeisPessoa;

export function secaoPessoa(valor: unknown): valor is SecaoPessoa {
  return typeof valor === "string" && Object.hasOwn(papeisPessoa, valor);
}

export const idPessoa = z
  .string()
  .regex(/^[1-9]\d{0,18}$/)
  .refine(
    (valor) => valor.length < 19 || valor <= "9223372036854775807",
    "Código inválido.",
  );

const texto = (limite: number) => z.string().max(limite).nullable().optional();
const idOpcional = z
  .union([idPessoa, z.literal("")])
  .nullable()
  .optional();
const data = z
  .union([z.iso.date(), z.literal("")])
  .nullable()
  .optional();

const contato = z.strictObject({
  id: idPessoa.optional(),
  nome: texto(255),
  descricao: texto(255),
  telefone: texto(40),
  email: z
    .union([z.email().max(255), z.literal("")])
    .nullable()
    .optional(),
  principal: z.boolean().optional(),
  confirmarNome: z.enum(["usar_dono", "manter"]).optional(),
});

export const cepPessoaValido = /^\d{5}-?\d{3}$/;

export const enderecoPessoa = z
  .strictObject({
    id: idPessoa.optional(),
    cidadeId: idPessoa,
    cep: z.string().max(10),
    rua: z.string().trim().min(1, "Informe a rua.").max(500),
    bairro: z.string().trim().min(1, "Informe o bairro.").max(500),
    numero: z.string().trim().min(1, "Informe o número.").max(100),
    complemento: texto(500),
    principal: z.boolean(),
  })
  .refine(({ id, cep }) => id !== undefined || cepPessoaValido.test(cep), {
    path: ["cep"],
    message: "Informe os 8 números do CEP.",
  });

export const schemaPessoa = z.strictObject({
  nome: z.string().trim().min(1, "Informe o nome.").max(255),
  tipo: z.enum(["PF", "PJ"]).optional(),
  cpfCnpj: texto(20),
  rgIe: texto(32),
  orgaoEmissor: texto(20),
  telefone: texto(40),
  email: z
    .union([z.email().max(255), z.literal("")])
    .nullable()
    .optional(),
  aceitaReceberMensagensWhatsapp: z.boolean().optional(),
  confirmarRetiradaConsentimento: z.boolean().optional(),
  dtNascimentoAbertura: data,
  dtFalecimento: data,
  sexoId: idOpcional,
  nacionalidadeId: idOpcional,
  estadoCivilId: idOpcional,
  profissao: texto(255),
  nit: texto(255),
  ctps: texto(255),
  situacaoProfissionalId: idOpcional,
  orgao: texto(255),
  unidade: texto(255),
  observacao: texto(10000),
  tratamento: texto(100),
  tipoProfissionalId: idOpcional,
  registroProfissional: texto(255),
  orgaoRegistroProfissional: texto(30),
  usuarioId: z.union([idPessoa, z.literal("")]).optional(),
  corProfissional: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .optional(),
  especialidadesIds: z.array(idPessoa).max(100).optional(),
  classificacoesIds: z.array(idPessoa).max(100).optional(),
  representantes: z
    .array(
      z.strictObject({
        representanteId: idPessoa,
        descricao: z.string().trim().min(1, "Informe a descrição.").max(255),
        principal: z.boolean(),
      }),
    )
    .max(100)
    .optional(),
  enderecos: z.array(enderecoPessoa).max(100).optional(),
  contatos: z.array(contato).max(100).optional(),
  contatoDigitado: contato.optional(),
  escolhaEmailPrincipal: z.enum(["levar", "manter"]).optional(),
  confirmarTrocaTelefone: z.boolean().optional(),
});

export type FormularioPessoaDados = z.input<typeof schemaPessoa>;

export const consultaPessoa = z.strictObject({
  tipo: z.enum(["cep", "cnpj", "telefone", "homonimo"]),
  valor: z.string().trim().min(1).max(255),
  id: idPessoa.optional(),
});
export const arquivoPessoa = z.enum(["foto", "assinatura"]);
export type TipoArquivoPessoa = z.infer<typeof arquivoPessoa>;
