import { normalizarTelefone } from "@curciol/shared/telefone";

export type CanalMensagem = "whatsapp" | "email";

function normalizar(destino: string, canal: CanalMensagem): string | undefined {
  if (canal === "whatsapp") return normalizarTelefone(destino);
  const texto = destino.trim();
  return /^[^\s@]+@[^\s@]+$/.test(texto) ? texto.toLowerCase() : undefined;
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
