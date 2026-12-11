import { temPermissao } from "@curciol/core/autorizacao";
import { schemaEscritorio } from "@curciol/shared/escritorio";
import type { ResolverSessao } from "@curciol/core/contexto";
import {
  baixarLogoEscritorio,
  criarEscritorio,
  editarEscritorio,
  enviarLogoEscritorio,
  inativarEscritorio,
  lerEscritorio,
  listarEscritorios,
  verificarEscritorioAtivo,
} from "@curciol/core/escritorio";
import { z } from "zod";
import { lerArquivoFormulario } from "./arquivos";
import { paginacao, rota } from "./rota";

type Params = { id: string };
export type RotaEscritorio = (
  request: Request,
  recursos: { params: Promise<Params> },
) => Promise<Response>;
const textoColuna = z.string().trim().max(120).optional();
const consulta = paginacao(z.object({
  nome: textoColuna,
  cnpj: textoColuna,
  codigo: textoColuna,
  email: textoColuna,
}), [
  "nome",
  "cnpj",
  "codigo",
  "email",
]).refine(({ q }) => !q || q.length <= 120, {
  path: ["q"],
  message: "Busca muito longa",
});
const identificador = async (recursos?: { params: Promise<Params> }) =>
  (await recursos?.params)?.id ?? "";

export function criarApiEscritorios(resolverSessao?: ResolverSessao) {
  return {
    listar: rota(
      { resolverSessao, permissao: "escritorios:ver", entrada: consulta },
      async (ctx, filtros) => ({
        ...(await listarEscritorios(ctx, filtros)),
        acoes: {
          criar: temPermissao(ctx, "escritorios:criar"),
          editar: temPermissao(ctx, "escritorios:editar"),
          excluir: temPermissao(ctx, "escritorios:excluir"),
        },
      }),
    ),
    criar: rota(
      {
        resolverSessao,
        permissao: "escritorios:criar",
        entrada: schemaEscritorio,
      },
      async (ctx, entrada) => {
        const dados = await criarEscritorio(ctx, entrada);
        return Response.json(dados, { status: 201 });
      },
    ),
    ler: rota<undefined, Params>(
      { resolverSessao, permissao: "escritorios:ver" },
      async (ctx, _, __, recursos) => {
        return lerEscritorio(ctx, await identificador(recursos));
      },
    ),
    editar: rota<typeof schemaEscritorio, Params>(
      {
        resolverSessao,
        permissao: "escritorios:editar",
        entrada: schemaEscritorio,
      },
      async (ctx, entrada, _, recursos) => {
        return editarEscritorio(ctx, await identificador(recursos), entrada);
      },
    ),
    inativar: rota<undefined, Params>(
      { resolverSessao, permissao: "escritorios:excluir" },
      async (ctx, _, __, recursos) => {
        await inativarEscritorio(ctx, await identificador(recursos));
      },
    ),
    enviarLogo: rota<undefined, Params>(
      { resolverSessao, permissao: "escritorios:editar" },
      async (ctx, _, request, recursos) => {
        const id = await identificador(recursos);
        await verificarEscritorioAtivo(ctx, id);
        return enviarLogoEscritorio(
          ctx,
          id,
          await lerArquivoFormulario(request),
        );
      },
    ),
    baixarLogo: rota<undefined, Params>(
      { resolverSessao, permissao: "escritorios:ver" },
      async (ctx, _, __, recursos) => {
        return baixarLogoEscritorio(ctx, await identificador(recursos));
      },
    ),
  };
}
