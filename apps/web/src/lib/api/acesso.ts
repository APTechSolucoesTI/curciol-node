import { isIP } from "node:net";
import {
  confirmarTotp,
  csrfDaSessao,
  escolherEscritorio,
  iniciarTotp,
  login,
  logout,
  redefinirSenha,
  resolverSessaoEquipe,
  solicitarRedefinicao,
  trocarEscritorio,
} from "@curciol/core/acesso";
import { log } from "@curciol/core/log";
import {
  schemaConfirmarTotp,
  schemaEscolherEscritorio,
  schemaLogin,
  schemaRedefinirSenha,
  schemaSolicitarRedefinicao,
} from "@curciol/shared/acesso";
import type { ContextoPublico } from "@curciol/core/contexto";
import { ErroNegocio } from "@curciol/shared/erros";
import { exigirCsrf, exigirOrigem } from "./csrf";
import { COOKIE_CSRF } from "./csrf-nomes";
import { rota } from "./rota";
import { COOKIE_SESSAO, obterBancoAcesso, tokenDaRequisicao } from "./sessao";

const COOKIE_TOTP = "curciol_totp";

export function gravarCookie(
  resposta: Response,
  nome: string,
  valor: string,
  httpOnly: boolean,
  maxAge?: number,
) {
  const validade = valor ? maxAge : 0;
  resposta.headers.append(
    "Set-Cookie",
    nome +
      "=" +
      valor +
      "; Path=/; Secure; SameSite=Lax" +
      (httpOnly ? "; HttpOnly" : "") +
      (validade === undefined ? "" : "; Max-Age=" + validade),
  );
}

function cookiesDaSessao(
  resposta: Response,
  token = "",
  configuracao = "",
): Response {
  const csrf = token || configuracao;
  gravarCookie(resposta, COOKIE_SESSAO, token, true);
  gravarCookie(
    resposta,
    COOKIE_CSRF,
    csrf ? csrfDaSessao(csrf) : "",
    false,
    configuracao ? 600 : undefined,
  );
  gravarCookie(resposta, COOKIE_TOTP, configuracao, true, 600);
  return resposta;
}

export function ipDeOrigem(request: Request): string {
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

  async function autorizarTotp(request: Request, contexto: ContextoPublico) {
    const restrito = tokenDaRequisicao(request, COOKIE_TOTP);
    if (restrito) {
      exigirCsrf(request, csrfDaSessao(restrito));
      return { db: banco(), token: restrito, agora: contexto.agora };
    }
    const token = autorizarMutacao(request);
    const sessao = await resolverSessaoEquipe(banco(), token, contexto.agora);
    if (!sessao) throw new ErroNegocio("sem_sessao", "Sessão necessária", 401);
    return { ...sessao, ...contexto };
  }

  return {
    entrar: rota(
      { permissao: null, publica: true, entrada: schemaLogin },
      async ({ agora }, entrada, request) => {
        exigirOrigem(request);
        const { sessaoToken, configuracaoTotpToken, ...resultado } =
          await login(
            banco(),
            {
              ...entrada,
              ip: ipDeOrigem(request),
              ua: request.headers.get("user-agent") ?? "",
            },
            agora,
          );
        const resposta = Response.json(resultado);
        return sessaoToken || configuracaoTotpToken
          ? cookiesDaSessao(resposta, sessaoToken, configuracaoTotpToken)
          : resposta;
      },
    ),
    escritorio: rota(
      { permissao: null, publica: true, entrada: schemaEscolherEscritorio },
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
    sair: rota({ permissao: null, publica: true }, async ({ agora }, _, request) => {
      const token = autorizarMutacao(request);
      await logout({ db: banco(), token, agora });
      return cookiesDaSessao(new Response(null, { status: 204 }));
    }),
    totpIniciar: rota({ permissao: null, publica: true }, async (ctx, _, request) => {
      const uri = await iniciarTotp(await autorizarTotp(request, ctx));
      return { uri };
    }),
    totpConfirmar: rota(
      { permissao: null, publica: true, entrada: schemaConfirmarTotp },
      async (ctx, { codigo }, request) => {
        await confirmarTotp(await autorizarTotp(request, ctx), codigo);
        return cookiesDaSessao(new Response(null, { status: 204 }));
      },
    ),
    solicitarRedefinicao: rota(
      { permissao: null, publica: true, entrada: schemaSolicitarRedefinicao },
      async ({ agora, requestId }, { identificador }, request) => {
        exigirOrigem(request);
        try {
          await solicitarRedefinicao(banco(), identificador, agora);
        } catch (erro) {
          log.error(
            {
              requestId,
              classe: erro instanceof Error ? erro.name : typeof erro,
            },
            "Falha ao enfileirar redefinição de senha",
          );
        }
        return Response.json(
          {
            mensagem:
              "Se a conta estiver apta, enviaremos um link de redefinição.",
          },
          { status: 202 },
        );
      },
    ),
    redefinirSenha: rota(
      { permissao: null, publica: true, entrada: schemaRedefinirSenha },
      async ({ agora }, { token, senha }, request) => {
        exigirOrigem(request);
        await redefinirSenha(banco(), token, senha, agora);
        return cookiesDaSessao(new Response(null, { status: 204 }));
      },
    ),
  };
}
