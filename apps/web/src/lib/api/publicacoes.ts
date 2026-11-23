import type { ResolverSessao } from "@curciol/core/contexto";
import { estadoSincronizacao, sincronizar } from "@curciol/core/publicacoes";
import { periodoPublicacoes } from "@curciol/shared/publicacoes";
import { rota } from "./rota";

export function criarApiSincronizacao(
  resolverSessao?: ResolverSessao,
  adaptadores?: Parameters<typeof sincronizar>[2],
) {
  return {
    GET: rota(
      { permissao: "publicacoes:ver", resolverSessao },
      estadoSincronizacao,
    ),
    POST: rota(
      {
        permissao: "publicacoes:sincronizar",
        entrada: periodoPublicacoes,
        resolverSessao,
      },
      (ctx, periodo) => sincronizar(ctx, periodo, adaptadores),
    ),
  };
}

export const apiSincronizacao = criarApiSincronizacao();
