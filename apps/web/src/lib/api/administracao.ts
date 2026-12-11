import {
  derrubarSessao,
  editarPerfil,
  executarAcaoUsuario,
  lerPerfil,
  listarAdministracao,
  opcoesAdministracao,
  salvarGrupo,
  salvarUsuario,
  trocarSenha,
} from "@curciol/core/acesso";
import type { ResolverSessao } from "@curciol/core/contexto";
import {
  schemaAdministracao,
  schemaPerfil,
  schemaTrocarSenha,
  filtrosColunaAdmin,
  secaoAdmin,
  secoesAdmin,
} from "@curciol/shared/administracao";
import { ErroNegocio } from "@curciol/shared/erros";
import { z } from "zod";
import { paginacao, rota } from "./rota";

const consulta = paginacao(
  z.object({
    ...Object.fromEntries(
      Object.entries(filtrosColunaAdmin.shape).map(([coluna, schema]) => ["f_" + coluna, schema]),
    ),
    entidade: z.string().max(160).optional(),
    usuarioId: z
      .string()
      .regex(/^[1-9]\d{0,14}$/)
      .transform(Number)
      .optional(),
    de: z.iso.date().optional(),
    ate: z.iso.date().optional(),
    ativo: z.enum(["sim", "nao"]).optional(),
  }),
  [...new Set(Object.values(secoesAdmin).flatMap((info) => info.colunas))],
);
const opcoes = z.strictObject({
  id: z
    .string()
    .regex(/^[1-9]\d{0,14}$/)
    .transform(Number)
    .optional(),
});

export function criarAdministracaoApi(resolverSessao?: ResolverSessao) {
  return {
    listar: rota<typeof consulta, { secao: string }>(
      { permissao: null, resolverSessao, entrada: consulta },
      async (ctx, q, _, recursos) => {
        const secao = (await recursos?.params)?.secao ?? "";
        if (!secaoAdmin(secao))
          throw new ErroNegocio("secao_invalida", "Página não encontrada", 404);
        if (
          q.sort &&
          !(secoesAdmin[secao].colunas as readonly string[]).includes(q.sort)
        )
          throw new ErroNegocio(
            "ordenacao_invalida",
            "Coluna indisponível",
            400,
          );
        const filtros = filtrosColunaAdmin.parse(Object.fromEntries(
          Object.entries(q).filter(([chave]) => chave.startsWith("f_"))
            .map(([chave, valor]) => [chave.slice(2), valor]),
        ));
        if (
          Object.keys(filtros).some(
            (coluna) =>
              !(secoesAdmin[secao].colunas as readonly string[]).includes(
                coluna,
              ),
          )
        )
          throw new ErroNegocio("filtro_invalido", "Coluna indisponível", 400);
        return listarAdministracao(ctx, secao, { ...q, filtros });
      },
    ),
    opcoes: rota<typeof opcoes, { secao: string }>(
      { permissao: null, resolverSessao, entrada: opcoes },
      async (ctx, { id }, _, recursos) => {
        const secao = (await recursos?.params)?.secao;
        if (secao !== "usuarios" && secao !== "grupos")
          throw new ErroNegocio("secao_invalida", "Página não encontrada", 404);
        return opcoesAdministracao(ctx, secao, id);
      },
    ),
    gravar: rota(
      { permissao: null, resolverSessao, entrada: schemaAdministracao },
      async (ctx, dados) => {
        switch (dados.operacao) {
          case "usuario":
            return salvarUsuario(ctx, dados);
          case "grupo":
            return salvarGrupo(ctx, dados);
          case "derrubar_sessao":
            return derrubarSessao(ctx, dados.id);
          default:
            return executarAcaoUsuario(ctx, dados);
        }
      },
    ),
    perfil: rota({ permissao: null, resolverSessao }, async (ctx) =>
      lerPerfil(ctx),
    ),
    editarPerfil: rota(
      { permissao: null, resolverSessao, entrada: schemaPerfil },
      async (ctx, dados) => editarPerfil(ctx, dados),
    ),
    trocarSenha: rota(
      { permissao: null, resolverSessao, entrada: schemaTrocarSenha },
      async (ctx, dados) => trocarSenha(ctx, dados),
    ),
  };
}
