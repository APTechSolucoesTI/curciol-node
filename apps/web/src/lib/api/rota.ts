import { randomUUID } from "node:crypto";
import { exigir } from "@curciol/core/autorizacao";
import type {
  Contexto,
  ContextoPublico,
  ResolverSessao,
} from "@curciol/core/contexto";
import { log } from "@curciol/core/log";
import { ErroNegocio } from "@curciol/shared/erros";
import { z } from "zod";
import { exigirCsrf, metodosSeguros } from "./csrf";
import { camposInvalidos, responder } from "./respostas";
import { resolverSessao } from "./sessao";

type MetodoParams = Record<string, string | string[] | undefined>;
type RotaParams<P extends MetodoParams> = { params: Promise<P> };
type Entrada<S> = S extends z.ZodType ? z.output<S> : undefined;
type ContextoRota<Publica> = Publica extends true ? ContextoPublico : Contexto;

export function queryDa(request: Request): Record<string, string | string[]> {
  const valores = new URL(request.url).searchParams;
  return Object.fromEntries(
    Array.from(new Set(valores.keys()), (chave) => {
      const itens = valores.getAll(chave);
      return [chave, itens.length === 1 ? itens[0] : itens];
    }),
  );
}

export function rota<
  S extends z.ZodType | undefined = undefined,
  P extends MetodoParams = MetodoParams,
  Publica extends boolean = false,
>(
  opcoes: {
    // Use null quando a rota é pública ou a autorização é definida pelo serviço.
    permissao: Publica extends true ? null : string | null;
    entrada?: S;
    publica?: Publica;
    resolverSessao?: ResolverSessao;
  },
  handler: (
    ctx: ContextoRota<Publica>,
    entrada: Entrada<S>,
    request: Request,
    recursos?: RotaParams<P>,
  ) => Promise<unknown>,
) {
  if (opcoes.permissao === undefined || opcoes.permissao === "")
    throw new Error("Declare a permissão da rota.");
  return async (
    request: Request,
    recursos?: RotaParams<P>,
  ): Promise<Response> => {
    const requestId = randomUUID();
    const contextoPublico = { requestId, agora: new Date() };

    try {
      let contexto: Contexto | ContextoPublico = contextoPublico;
      if (!opcoes.publica) {
        const sessao = await (opcoes.resolverSessao ?? resolverSessao)(request);
        if (!sessao)
          throw new ErroNegocio("sem_sessao", "Sessão necessária", 401);
        const { db, usuario, escritorioId, permissoes } = sessao;
        contexto = {
          db,
          usuario,
          escritorioId,
          permissoes,
          sessaoReferencia: sessao.sessaoReferencia,
          financeiroRequisicao: sessao.financeiroRequisicao,
          ...contextoPublico,
        };
        if (opcoes.permissao) exigir(contexto, opcoes.permissao);
        exigirCsrf(request, sessao.csrfToken);
      }

      let entrada: unknown;
      if (opcoes.entrada) {
        const schema =
          opcoes.entrada instanceof z.ZodObject
            ? opcoes.entrada.strict()
            : opcoes.entrada;
        let conteudo: unknown;
        try {
          conteudo = metodosSeguros.has(request.method)
            ? queryDa(request)
            : await request.json();
        } catch {
          throw new ErroNegocio("entrada_invalida", "Entrada inválida", 400);
        }
        const resultado = await schema.safeParseAsync(conteudo);
        if (!resultado.success) {
          return responder(
            {
              erro: {
                codigo: "entrada_invalida",
                mensagem: "Entrada inválida",
                campos: camposInvalidos(resultado.error),
              },
            },
            requestId,
            400,
          );
        }
        entrada = resultado.data;
      }

      return responder(
        await handler(
          contexto as ContextoRota<Publica>,
          entrada as Entrada<S>,
          request,
          recursos,
        ),
        requestId,
      );
    } catch (erro) {
      if (erro instanceof ErroNegocio) {
        return responder(
          { erro: { codigo: erro.codigo, mensagem: erro.message } },
          requestId,
          erro.status,
        );
      }
      log.error(
        {
          requestId,
          classe: erro instanceof Error ? erro.constructor.name : typeof erro,
        },
        "Erro inesperado na API",
      );
      return responder(
        { erro: { codigo: "interno", mensagem: "Erro inesperado", requestId } },
        requestId,
        500,
      );
    }
  };
}

const inteiro = z
  .union([z.number(), z.string().regex(/^\d+$/).transform(Number)])
  .pipe(z.int());

export function paginacao<F extends z.ZodRawShape>(
  schemaFiltros: z.ZodObject<F>,
  colunasOrdenaveis: readonly string[],
) {
  return schemaFiltros
    .extend({
      page: inteiro.pipe(z.int().min(1)).default(1),
      pageSize: inteiro.pipe(z.literal([10, 20, 30, 50, 100])).default(20),
      sort: z.enum(colunasOrdenaveis).optional(),
      dir: z.enum(["asc", "desc"]).optional(),
      q: z.string().optional(),
    })
    .strict();
}
