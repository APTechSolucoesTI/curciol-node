export type CanalMensagem = "whatsapp" | "email";

function normalizar(destino: string, canal: CanalMensagem): string | undefined {
  const texto = destino.trim();
  if (canal === "email")
    return /^[^\s@]+@[^\s@]+$/.test(texto) ? texto.toLowerCase() : undefined;
  if (!/^\+?[\d ().-]+$/.test(texto)) return;
  const digitos = texto.replace(/\D/g, "");
  if (texto.startsWith("+"))
    return /^[1-9]\d{7,14}$/.test(digitos) ? digitos : undefined;
  if (digitos.length === 10 || digitos.length === 11) return "55" + digitos;
  return digitos.length >= 12 && digitos.length <= 15 ? digitos : undefined;
}

export function listaDestinosTeste(): string[] {
  return (process.env.DESTINOS_TESTE ?? "")
    .split(/[,;\r\n]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export function podeEnviar(destino: string, canal: CanalMensagem): boolean {
  if (process.env.APP_ENV === "producao") return true;
  const normalizado = normalizar(destino, canal);
  return Boolean(
    normalizado &&
    listaDestinosTeste().some(
      (item) => normalizar(item, canal) === normalizado,
    ),
  );
}
