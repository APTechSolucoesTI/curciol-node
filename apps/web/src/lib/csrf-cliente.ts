import { CABECALHO_CSRF, COOKIE_CSRF } from "./api/csrf-nomes";

export function cabecalhoCsrf(): Record<string, string> {
  const prefixo = COOKIE_CSRF + "=";
  const cookie = document.cookie
    .split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith(prefixo));
  return cookie ? { [CABECALHO_CSRF]: cookie.slice(prefixo.length) } : {};
}
