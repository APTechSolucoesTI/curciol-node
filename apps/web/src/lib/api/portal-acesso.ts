import { csrfDaSessao } from "@curciol/core/acesso";
import type { ResolverSessao } from "@curciol/core/contexto";
import { log } from "@curciol/core/log";
import {
  aceitarRepresentacaoPortal,
  definirSenhaPortal,
  enviarPrimeiroAcesso,
  escritorioPorCodigoPortal,
  loginPortal,
  logoutPortal,
  solicitarRedefinicaoPortal,
} from "@curciol/core/portal";
import { ErroNegocio } from "@curciol/shared/erros";
import {
  idPortalSchema,
  portalEnviarSchema,
  portalLoginSchema,
  portalRecuperarSchema,
  portalSenhaSchema,
  portalTokenSchema,
} from "@curciol/shared/portal";
import { z } from "zod";
import { gravarCookie, ipDeOrigem } from "./acesso";
import { exigirCsrf, exigirOrigem } from "./csrf";
import { COOKIE_CSRF_PORTAL } from "./csrf-nomes";
import { COOKIE_PORTAL } from "./portal-sessao";
import { rota } from "./rota";
import { obterBancoAcesso, tokenDaRequisicao } from "./sessao";

function cookiesPortal(token = "") {
  const resposta = new Response(null, { status: 204 });
  const validade = 12 * 60 * 60;
  gravarCookie(resposta, COOKIE_PORTAL, token, true, validade);
  gravarCookie(
    resposta,
    COOKIE_CSRF_PORTAL,
    token ? csrfDaSessao(token) : "",
    false,
    validade,
  );
  return resposta;
}

function origemPortal(request: Request) {
  exigirOrigem(request);
  return {
    ip: ipDeOrigem(request),
    ua: request.headers.get("user-agent") ?? "",
  };
}

export function criarApiAcessoPortal(obterBanco = obterBancoAcesso) {
  function banco() {
    const db = obterBanco();
    if (!db) throw new Error("Banco indisponível para autenticação do portal.");
    return db;
  }

  return {
    entrar: rota(
      { permissao: null, publica: true, entrada: portalLoginSchema },
      async ({ agora }, { escritorio, documento, senha }, request) => {
        const origem = origemPortal(request);
        const db = banco();
        const escritorioId = await escritorioPorCodigoPortal(db, escritorio);
        const { token } = await loginPortal(
          db,
          { ...origem, escritorioId, documento, senha },
          agora,
        );
        return cookiesPortal(token);
      },
    ),
    solicitar: rota(
      { permissao: null, publica: true, entrada: portalRecuperarSchema },
      async ({ agora, requestId }, { escritorio, documento }, request) => {
        exigirOrigem(request);
        try {
          const db = banco();
          const escritorioId = await escritorioPorCodigoPortal(db, escritorio);
          await solicitarRedefinicaoPortal(
            db,
            { escritorioId, documento, ip: ipDeOrigem(request) },
            agora,
          );
        } catch (erro) {
          log.error(
            {
              requestId,
              classe: erro instanceof Error ? erro.name : typeof erro,
            },
            "Falha ao solicitar redefinição no portal",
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
    definir: rota(
      { permissao: null, publica: true, entrada: portalSenhaSchema },
      async ({ agora }, entrada, request) => {
        exigirOrigem(request);
        await definirSenhaPortal(banco(), entrada, agora);
      },
    ),
    representar: rota(
      { permissao: null, publica: true, entrada: z.strictObject({ token: portalTokenSchema }) },
      async ({ agora }, { token }, request) => {
        const origem = origemPortal(request);
        const acesso = await aceitarRepresentacaoPortal(
          banco(),
          { ...origem, token },
          agora,
        );
        return cookiesPortal(acesso.token);
      },
    ),
    sair: rota({ permissao: null, publica: true }, async ({ agora }, _, request) => {
      const token = tokenDaRequisicao(request, COOKIE_PORTAL);
      if (!token)
        throw new ErroNegocio(
          "sem_sessao",
          "Sessão do portal necessária.",
          401,
        );
      exigirCsrf(request, csrfDaSessao(token), COOKIE_CSRF_PORTAL);
      await logoutPortal(banco(), token, agora);
      return cookiesPortal();
    }),
  };
}

export function criarEnvioAcessoPortal(resolverSessao?: ResolverSessao) {
  return rota<typeof portalEnviarSchema, { id: string }>(
    {
      permissao: "pessoas.clientes:enviar-acesso-portal",
      entrada: portalEnviarSchema,
      resolverSessao,
    },
    async (ctx, entrada, _, recursos) => {
      const id = idPortalSchema.safeParse((await recursos?.params)?.id);
      if (!id.success)
        throw new ErroNegocio(
          "portal_cliente_nao_encontrado",
          "Cliente não encontrado.",
          404,
        );
      await enviarPrimeiroAcesso(ctx, { ...entrada, pessoaId: id.data });
      return Response.json(
        { mensagem: "Link de acesso enfileirado." },
        { status: 202 },
      );
    },
  );
}
