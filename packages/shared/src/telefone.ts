export function normalizarTelefone(telefone: string): string | undefined {
  const texto = telefone.trim();
  if (!/^\+?[\d ().-]+$/.test(texto)) return;
  const digitos = texto.replace(/\D/g, "");
  if (texto.startsWith("+"))
    return /^[1-9]\d{7,14}$/.test(digitos) ? digitos : undefined;
  if (digitos.length === 10 || digitos.length === 11) return "55" + digitos;
  return digitos.length >= 12 && digitos.length <= 15 ? digitos : undefined;
}

export function formatarTelefonePessoa(valor: string) {
  const numero = valor.replace(/\D/g, "");
  return numero.replace(/^(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3");
}
