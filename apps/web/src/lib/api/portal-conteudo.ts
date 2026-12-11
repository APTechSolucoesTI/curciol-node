import {
  baixarDocumentoPortal,
  listarAgendamentosPortal,
  listarDocumentosPortal,
  listarProcessosPortal,
  listarTimelinePortal,
  obterAgendamentoPortal,
  obterProcessoPortal,
} from "@curciol/core/portal";
import type { ResolverSessao } from "@curciol/core/contexto";
import { ErroNegocio } from "@curciol/shared/erros";
import {
  idPortalSchema,
  listaAgendamentosPortalSchema,
  listaDocumentosPortalSchema,
  listaProcessosPortalSchema,
  paginaPortalSchema,
} from "@curciol/shared/portal";
import { z } from "zod";
import { resolverPortal } from "./portal-sessao";
import { queryDa, rota } from "./rota";
import { obterBancoAcesso, resolverSessao } from "./sessao";

const processos = z.literal("processos");
const agendamentos = z.literal("agendamentos");
const documentos = z.literal("documentos");
const caminhoPortal = z.union([
  z.tuple([processos]),
  z.tuple([processos, idPortalSchema]),
  z.tuple([processos, idPortalSchema, z.literal("timeline")]),
  z.tuple([agendamentos]),
  z.tuple([agendamentos, idPortalSchema]),
  z.tuple([documentos]),
  z.tuple([documentos, idPortalSchema, z.literal("download")]),
]);

const consultaSemFiltros = z.strictObject({});

function validarConsulta<S extends z.ZodType>(
  schema: S,
  query: Record<string, string | string[]>,
): z.output<S> {
  const resultado = schema.safeParse(query);
  if (!resultado.success)
    throw new ErroNegocio("entrada_invalida", "Consulta inválida.", 400);
  return resultado.data;
}

export function criarApiPortalConteudo({
  obterBanco = obterBancoAcesso,
  resolverEquipe = resolverSessao,
  agora,
}: {
  obterBanco?: typeof obterBancoAcesso;
  resolverEquipe?: ResolverSessao;
  agora?: () => Date;
} = {}) {
  const GET = rota<undefined, { caminho?: string[] }, true>(
    { permissao: null, publica: true },
    async (ctx, _, request, recursos) => {
      const sessao = await resolverPortal(
        request,
        agora?.() ?? ctx.agora,
        obterBanco,
      );
      if (!sessao) {
        if (await resolverEquipe(request))
          throw new ErroNegocio(
            "portal_sem_permissao",
            "Acesso reservado à sessão do cliente.",
            403,
          );
        throw new ErroNegocio(
          "sem_sessao",
          "Sessão do portal necessária.",
          401,
        );
      }
      const rotaPortal = caminhoPortal.safeParse(
        (await recursos?.params)?.caminho ?? [],
      );
      if (!rotaPortal.success)
        throw new ErroNegocio(
          "portal_recurso_indisponivel",
          "Recurso do portal não encontrado.",
          404,
        );
      const [recurso, id, acao] = rotaPortal.data;
      const query = queryDa(request);
      // Os parâmetros legados de titular são ignorados. O titular vem da sessão.
      delete query.key;
      delete query.cliente_id;
      delete query.pessoa_id;
      switch (recurso) {
        case "processos":
          if (id === undefined)
            return listarProcessosPortal(
              sessao,
              validarConsulta(listaProcessosPortalSchema, query),
            );
          if (acao === "timeline")
            return listarTimelinePortal(
              sessao,
              id,
              validarConsulta(paginaPortalSchema, query),
            );
          validarConsulta(consultaSemFiltros, query);
          return obterProcessoPortal(sessao, id);
        case "agendamentos":
          if (id === undefined)
            return listarAgendamentosPortal(
              sessao,
              validarConsulta(listaAgendamentosPortalSchema, query),
            );
          validarConsulta(consultaSemFiltros, query);
          return obterAgendamentoPortal(sessao, id);
        case "documentos":
          if (id === undefined)
            return listarDocumentosPortal(
              sessao,
              validarConsulta(listaDocumentosPortalSchema, query),
            );
          validarConsulta(consultaSemFiltros, query);
          return baixarDocumentoPortal(sessao, id);
      }
    },
  );
  return { GET };
}
