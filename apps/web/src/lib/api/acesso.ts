import { isIP } from "node:net";
import {
  csrfDaSessao,
  escolherEscritorio,
  login,
  logout,
  resolverSessaoEquipe,
  trocarEscritorio,
} from "@curciol/core/acesso";
import { schemaEscolherEscritorio, schemaLogin } from "@curciol/shared/acesso";
import { ErroNegocio } from "@curciol/shared/erros";
import { exigirCsrf, exigirOrigem } from "./csrf";
import { COOKIE_CSRF } from "./csrf-nomes";
import { rota } from "./rota";
import { COOKIE_SESSAO, obterBancoAcesso, tokenDaRequisicao } from "./sessao";

function cookiesDaSessao(resposta: Response, token = ""): Response {
  const atributos =
    "; Path=/; Secure; SameSite=Lax" + (token ? "" : "; Max-Age=0");
  resposta.headers.append(
    "Set-Cookie",
    COOKIE_SESSAO + "=" + token + atributos + "; HttpOnly",
  );
  resposta.headers.append(
    "Set-Cookie",
    COOKIE_CSRF + "=" + (token ? csrfDaSessao(token) : "") + atributos,
  );
  return resposta;
}

function ipDeOrigem(request: Request): string {
  const ip =
    process.env.TRUST_PROXY === "1"
      ? request.headers.get("x-real-ip")?.trim()
      : undefined;
  if (ip && isIP(ip)) return ip;
  return process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1";
}

function autorizarMutacao(request: Request) {
  const token = tokenDaRequisicao(request);
  if (!token) throw new ErroNegocio("sem_sessao", "Sessão necessária", 401);
  exigirCsrf(request, csrfDaSessao(token));
  return token;
}

export function criarAcessoApi(obterBanco = obterBancoAcesso) {
  function banco() {
    const db = obterBanco();
    if (!db) throw new Error("Banco indisponível para autenticação.");
    return db;
  }

  return {
    entrar: rota(
      { publica: true, entrada: schemaLogin },
      async ({ agora }, entrada, request) => {
        exigirOrigem(request);
        const { sessaoToken, ...resultado } = await login(
          banco(),
          {
            ...entrada,
            ip: ipDeOrigem(request),
            ua: request.headers.get("user-agent") ?? "",
          },
          agora,
        );
        const resposta = Response.json(resultado);
        return sessaoToken ? cookiesDaSessao(resposta, sessaoToken) : resposta;
      },
    ),
    escritorio: rota(
      { publica: true, entrada: schemaEscolherEscritorio },
      async ({ agora }, { id }, request) => {
        const token = autorizarMutacao(request);
        const db = banco();
        const contexto = await resolverSessaoEquipe(db, token, agora);
        const renovado = contexto
          ? await trocarEscritorio({ ...contexto, token, agora }, id)
          : await escolherEscritorio({ db, token, agora }, id);
        return cookiesDaSessao(Response.json({ escritorioId: id }), renovado);
      },
    ),
    sair: rota({ publica: true }, async ({ agora }, _, request) => {
      const token = autorizarMutacao(request);
      await logout({ db: banco(), token, agora });
      return cookiesDaSessao(new Response(null, { status: 204 }));
    }),
  };
}
