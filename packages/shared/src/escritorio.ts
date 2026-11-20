import { normalizarTelefone } from "./telefone.ts";
import { z } from "zod";

export function formatarCnpj(cnpj: string): string {
  return cnpj.replace(
    /^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,
    "$1.$2.$3/$4-$5",
  );
}

export function cnpjValido(cnpj: string): boolean {
  if (!/^\d{14}$/.test(cnpj) || /^(\d)\1{13}$/.test(cnpj)) return false;
  const digito = (posicao: 12 | 13) => {
    const base = Array.from(cnpj.slice(0, posicao), Number).reverse();
    const soma = base.reduce(
      (total, algarismo, indice) => total + algarismo * (2 + (indice % 8)),
      0,
    );
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  return digito(12) === Number(cnpj[12]) && digito(13) === Number(cnpj[13]);
}

const texto = (max: number) =>
  z.string().trim().min(1, "Campo obrigatório").max(max);
const opcional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((valor) => valor || null);
const digitos = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .regex(/^[\d ()./+-]+$/, "Informe somente números ou a máscara do campo")
    .transform((valor) => valor.replace(/\D/g, ""));

export const schemaEscritorio = z.object({
  codigo: texto(80).regex(
    /^[a-z0-9][a-z0-9-]*$/i,
    "Use letras, números e hífens",
  ),
  nome: texto(160),
  cnpj: digitos(24).refine(cnpjValido, "Informe um CNPJ válido"),
  telefone: digitos(32).refine(
    (valor) => valor.length >= 10 && valor.length <= 15,
    "Informe um telefone válido",
  ),
  email: z.email().max(254),
  cep: digitos(16).refine(
    (valor) => valor.length === 8,
    "Informe um CEP de oito dígitos",
  ),
  cidadeId: z
    .string()
    .regex(/^[1-9]\d{0,18}$/, "Informe o código da cidade")
    .transform(BigInt)
    .refine((id) => id <= 9223372036854775807n, "Código da cidade inválido"),
  bairro: texto(160),
  endereco: texto(200),
  numero: opcional(24),
  complemento: opcional(160),
  urlSistema: opcional(2000).refine((valor) => {
    if (!valor) return true;
    try {
      const url = new URL(valor);
      return (
        ["http:", "https:"].includes(url.protocol) &&
        !url.username &&
        !url.password
      );
    } catch {
      return false;
    }
  }, "Informe um endereço HTTP ou HTTPS"),
  cronAvisoWhatsapp: z
    .string()
    .trim()
    .max(32)
    .refine(
      (valor) => !valor || Boolean(normalizarTelefone(valor)),
      "Informe um número de WhatsApp válido",
    )
    .transform((valor) => normalizarTelefone(valor) ?? null)
    .optional(),
});
