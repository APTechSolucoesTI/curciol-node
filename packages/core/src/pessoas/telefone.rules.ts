import { ErroNegocio } from "@curciol/shared/erros";

export function normalizarTelefonePessoa(valor: string | null | undefined) {
  if (!valor?.trim()) return null;
  let numero = valor.replace(/\D/g, "").replace(/^0+/, "");
  if ((numero.length === 12 || numero.length === 13) && numero.startsWith("55"))
    numero = numero.slice(2);
  return /^[1-9]{2}(?:\d{8}|9\d{8})$/.test(numero) ? numero : null;
}

export function exigirTelefonePessoa(valor: string | null | undefined) {
  const numero = normalizarTelefonePessoa(valor);
  if (valor?.trim() && !numero)
    throw new ErroNegocio(
      "telefone_invalido",
      "Telefone inválido. Informe o DDD e o número (celular com 11 dígitos, começando com 9).",
      400,
    );
  return numero;
}

export function formatarTelefonePessoa(valor: string) {
  const numero = valor.replace(/\D/g, "");
  return numero.replace(/^(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3");
}

export function mesmoTelefoneComNonoDigito(a: string, b: string) {
  if (a === b) return true;
  const [curto, longo] = a.length <= b.length ? [a, b] : [b, a];
  return (
    curto.length === 10 &&
    longo.length === 11 &&
    longo[2] === "9" &&
    curto === longo.slice(0, 2) + longo.slice(3)
  );
}
