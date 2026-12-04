import type { ResolverSessao } from "@curciol/core/contexto";
import {
  lerPreferenciaLista,
  salvarPreferenciaLista,
} from "@curciol/core/preferencias";
import { ErroNegocio } from "@curciol/shared/erros";
import {
  listKeySchema,
  preferenciaListaSchema,
} from "@curciol/shared/preferencias";
import { rota } from "./rota";

async function chaveDaLista(params?: Promise<{ listKey: string }>) {
  const { listKey } = (await params) ?? {};
  const chave = listKeySchema.safeParse(listKey);
  if (!chave.success)
    throw new ErroNegocio(
      "lista_invalida",
      "Identificador de lista inválido",
      400,
    );
  return chave.data;
}

export function criarLeituraDePreferencia(resolverSessao?: ResolverSessao) {
  return rota<undefined, { listKey: string }>(
    { permissao: null, resolverSessao },
    async (ctx, _, __, recursos) =>
      lerPreferenciaLista(ctx, await chaveDaLista(recursos?.params)),
  );
}

export function criarGravacaoDePreferencia(resolverSessao?: ResolverSessao) {
  return rota<typeof preferenciaListaSchema, { listKey: string }>(
    { permissao: null, entrada: preferenciaListaSchema, resolverSessao },
    async (ctx, config, _, recursos) =>
      salvarPreferenciaLista(ctx, await chaveDaLista(recursos?.params), config),
  );
}
