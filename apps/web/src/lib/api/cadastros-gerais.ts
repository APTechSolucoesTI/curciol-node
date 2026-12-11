import { exigir, temPermissao } from "@curciol/core/autorizacao";
import type { Contexto, ResolverSessao } from "@curciol/core/contexto";
import {
  inativarCadastroGeral,
  lerCadastroGeral,
  listarCadastrosGerais,
  opcoesCadastrosGerais,
  salvarCadastroGeral,
} from "@curciol/core/cadastros-gerais";
import {
  programaCadastro,
  schemaCadastroGeral,
  secaoCadastro,
} from "@curciol/shared/cadastros-gerais";
import { ErroNegocio } from "@curciol/shared/erros";
import { idPessoa } from "@curciol/shared/pessoas";
import { z } from "zod";
import { responder } from "./respostas";
import { paginacao, rota } from "./rota";

type Params = { secao: string; id?: string };
type Chamada = { params: Promise<Params> } | undefined;
const textoColuna = z.string().trim().max(120).optional();
const filtros = paginacao(z.strictObject({
  id: idPessoa.optional(),
  nome: textoColuna,
  descricao: textoColuna,
  exigeRegistro: z.enum(["true", "false"]).optional(),
  pessoaId: idPessoa.optional(),
  percentual: textoColuna,
  sigla: textoColuna,
  codigoIbge: textoColuna,
  estadoId: z.string().transform((s) => s.split(",")).pipe(z.array(idPessoa).min(1).max(100)).optional(),
  cidadeId: textoColuna,
  cep: textoColuna,
  rua: textoColuna,
  bairro: textoColuna,
}), [
  "nome",
  "id",
  "descricao",
  "cep",
  "exigeRegistro", "pessoaId", "percentual", "sigla", "codigoIbge", "estadoId", "cidadeId", "rua", "bairro",
]).refine(({ q }) => !q || q.length <= 120, {
  path: ["q"],
  message: "Busca muito longa.",
});
const opcoes = z.strictObject({ q: z.string().max(120).default("") });

async function autorizar(
  ctx: Contexto,
  chamada: Chamada,
  acao: "ver" | "criar" | "editar" | "excluir",
) {
  const params = await chamada?.params;
  if (!secaoCadastro(params?.secao))
    throw new ErroNegocio(
      "secao_nao_encontrada",
      "Catálogo não encontrado.",
      404,
    );
  const programa = programaCadastro(params.secao);
  exigir(ctx, programa + ":" + acao);
  return { secao: params.secao, id: params.id, programa };
}
function codigo(valor?: string) {
  const id = idPessoa.safeParse(valor);
  if (!id.success)
    throw new ErroNegocio(
      "cadastro_nao_encontrado",
      "Cadastro não encontrado.",
      404,
    );
  return BigInt(id.data);
}
function conferirSecao(recebida: string, caminho: string) {
  if (recebida !== caminho)
    throw new ErroNegocio(
      "secao_invalida",
      "Os dados informados pertencem a outro catálogo.",
      400,
    );
}

export function criarApiCadastrosGerais(resolverSessao?: ResolverSessao) {
  return {
    listar: rota<typeof filtros, Params>(
      { permissao: null, resolverSessao, entrada: filtros },
      async (ctx, q, _, recursos) => {
        const { secao, programa } = await autorizar(ctx, recursos, "ver");
        return {
          ...(await listarCadastrosGerais(ctx, secao, q)),
          acoes: {
            criar: temPermissao(ctx, programa + ":criar"),
            editar: temPermissao(ctx, programa + ":editar"),
            excluir: temPermissao(ctx, programa + ":excluir"),
          },
        };
      },
    ),
    criar: rota<typeof schemaCadastroGeral, Params>(
      { permissao: null, resolverSessao, entrada: schemaCadastroGeral },
      async (ctx, entrada, _, recursos) => {
        const { secao } = await autorizar(ctx, recursos, "criar");
        conferirSecao(entrada.secao, secao);
        return responder(
          await salvarCadastroGeral(ctx, entrada),
          ctx.requestId,
          201,
        );
      },
    ),
    ler: rota<undefined, Params>(
      { permissao: null, resolverSessao },
      async (ctx, _, __, recursos) => {
        const { secao, id } = await autorizar(ctx, recursos, "ver");
        return lerCadastroGeral(ctx, secao, codigo(id));
      },
    ),
    editar: rota<typeof schemaCadastroGeral, Params>(
      { permissao: null, resolverSessao, entrada: schemaCadastroGeral },
      async (ctx, entrada, _, recursos) => {
        const { secao, id } = await autorizar(ctx, recursos, "editar");
        conferirSecao(entrada.secao, secao);
        return salvarCadastroGeral(ctx, entrada, codigo(id));
      },
    ),
    inativar: rota<undefined, Params>(
      { permissao: null, resolverSessao },
      async (ctx, _, __, recursos) => {
        const { secao, id } = await autorizar(ctx, recursos, "excluir");
        return inativarCadastroGeral(ctx, secao, codigo(id));
      },
    ),
    opcoes: rota<typeof opcoes, Params>(
      { permissao: null, resolverSessao, entrada: opcoes },
      async (ctx, entrada, _, recursos) => {
        const { secao } = await autorizar(ctx, recursos, "ver");
        return opcoesCadastrosGerais(ctx, secao, entrada.q);
      },
    ),
  };
}
export const apiCadastrosGerais = criarApiCadastrosGerais();
