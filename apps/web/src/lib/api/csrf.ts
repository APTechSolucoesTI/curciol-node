import { timingSafeEqual } from "node:crypto";
import { ErroNegocio } from "@curciol/shared/erros";
import { CABECALHO_CSRF, COOKIE_CSRF } from "./csrf-nomes";

export const metodosSeguros = new Set(["GET", "HEAD", "OPTIONS"]);

export function cookieDaRequisicao(
  request: Request,
  nome: string,
): string | undefined {
  const prefixo = nome + "=";
  const cookies = request.headers.get("cookie")?.split(";") ?? [];
  const valores = cookies
    .map((cookie) => cookie.trim())
    .filter((cookie) => cookie.startsWith(prefixo));
  if (valores.length === 1) return valores[0].slice(prefixo.length);
}

function mesmoToken(token: string, esperado: string): boolean {
  const bytes = Buffer.from(token);
  const referencia = Buffer.from(esperado);
  return (
    bytes.length === referencia.length && timingSafeEqual(bytes, referencia)
  );
}

function csrfInvalido() {
  return new ErroNegocio(
    "csrf_invalido",
    "Não foi possível validar a origem da ação",
    403,
  );
}

export function exigirOrigem(request: Request) {
  const appUrl = process.env.APP_URL;
  const origem = appUrl
    ? new URL(appUrl).origin
    : process.env.NODE_ENV !== "production"
      ? new URL(request.url).origin
      : undefined;
  if (!origem || request.headers.get("origin") !== origem) throw csrfInvalido();
}

export function exigirCsrf(
  request: Request,
  esperado?: string,
  nomeCookie = COOKIE_CSRF,
) {
  if (metodosSeguros.has(request.method)) return;
  exigirOrigem(request);
  const token = request.headers.get(CABECALHO_CSRF);
  const cookie = cookieDaRequisicao(request, nomeCookie);
  if (
    !token ||
    !cookie ||
    !esperado ||
    !mesmoToken(token, esperado) ||
    !mesmoToken(cookie, esperado)
  )
    throw csrfInvalido();
}
