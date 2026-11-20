import { ErroNegocio } from "@curciol/shared/erros";
import { cnpjValido, formatarCnpj } from "@curciol/shared/escritorio";

export type TipoDocumentoPessoa = "PF" | "PJ";
type DadosDocumentoPessoa = {
  cpfCnpj?: string | null;
  rgIe?: string | null;
  tipo?: TipoDocumentoPessoa;
  novo?: boolean;
};

function cpfValido(cpf: string) {
  if (/^(\d)\1{10}$/.test(cpf)) return false;
  for (const posicao of [9, 10]) {
    const soma = Array.from(cpf.slice(0, posicao), Number).reduce(
      (total, digito, i) => total + digito * (posicao + 1 - i),
      0,
    );
    if (((soma * 10) % 11) % 10 !== Number(cpf[posicao])) return false;
  }
  return true;
}

export function formatarDocumentoPessoa(numero: string): string {
  return numero.length === 14
    ? formatarCnpj(numero)
    : numero.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
}

export function normalizarRgIe(valor: string, tipo: TipoDocumentoPessoa) {
  const texto = valor.trim();
  if (!texto) return null;
  if (tipo === "PJ") return texto;
  return texto.replace(/[.\s/-]/g, "").toUpperCase();
}

function documentoInvalido(mensagem: string): never {
  throw new ErroNegocio("documento_invalido", mensagem, 400);
}

export function validarDocumentoPessoa(dados: DadosDocumentoPessoa) {
  const informado = dados.cpfCnpj?.trim() ?? "";
  const numero = informado.replace(/\D/g, "");
  if (informado && numero.length !== 11 && numero.length !== 14)
    documentoInvalido(
      "CPF/CNPJ inválido: informe 11 dígitos (CPF) ou 14 dígitos (CNPJ).",
    );

  const tipo = dados.tipo ?? (numero.length === 14 ? "PJ" : "PF");
  if (numero && tipo === "PF" && (numero.length !== 11 || !cpfValido(numero)))
    documentoInvalido("CPF inválido: confira os números digitados.");
  if (numero && tipo === "PJ" && !cnpjValido(numero))
    documentoInvalido("CNPJ inválido: confira os números digitados.");

  const rgIe = normalizarRgIe(dados.rgIe ?? "", tipo);
  if (
    tipo === "PF" &&
    rgIe &&
    (!/^[A-Z]{0,2}\d{5,13}[0-9A-Z]?$/.test(rgIe) || !/[1-9]/.test(rgIe))
  )
    documentoInvalido("RG/CIN inválido: confira os números digitados.");
  if ((rgIe?.length ?? 0) > 16)
    documentoInvalido("Informe até 16 caracteres para a inscrição estadual.");
  if (dados.novo && !numero && (tipo === "PJ" || !rgIe))
    documentoInvalido(
      tipo === "PJ" ? "Informe o CNPJ." : "Informe o CPF ou o RG/CIN.",
    );

  return {
    tipo,
    cpfCnpj: numero || null,
    documentoFormatado: numero ? formatarDocumentoPessoa(numero) : null,
    rgIe,
  };
}
