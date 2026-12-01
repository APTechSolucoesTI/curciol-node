import { createHash } from "node:crypto";
import type { ResolverSessao } from "@curciol/core/contexto";
import { lerEnvelopeApmail } from "@curciol/core/apmail/consultas";
import { consultarTopoApchat } from "@curciol/core/apchat/topo";
import {
  consultarTopo,
  marcarNotificacaoLida,
} from "@curciol/core/notificacoes";
import { rota } from "./rota";

export function criarTopo(
  resolverSessao?: ResolverSessao,
  consultarApchat = consultarTopoApchat,
) {
  return rota({ permissao: null, resolverSessao }, async (ctx, _, request) => {
    const [notificacoes, apchat, apmail] = await Promise.all([
      consultarTopo(ctx),
      consultarApchat(ctx).catch(() => null),
      lerEnvelopeApmail(ctx).catch(() => null),
    ]);
    const topo = { ...notificacoes, ...(apchat ? { apchat } : {}),
      ...(apmail ? { apmail: { ...apmail, escritorioId: ctx.escritorioId } } : {}) };
    const etag =
      '"' +
      createHash("sha256")
        .update(JSON.stringify([ctx.escritorioId, ctx.usuario.id, topo]))
        .digest("base64url") +
      '"';
    const tags = (request.headers.get("if-none-match") ?? "")
      .split(",")
      .map((tag) => tag.trim().replace(/^W\//, ""));
    const headers = { ETag: etag };
    if (tags.includes(etag) || tags.includes("*"))
      return new Response(null, { status: 304, headers });
    return Response.json(topo, { headers });
  });
}

export function criarMarcacaoDeLeitura(resolverSessao?: ResolverSessao) {
  return rota<undefined, { id: string }>(
    { permissao: null, resolverSessao },
    async (ctx, _, __, recursos) => {
      const { id } = (await recursos?.params) ?? { id: "" };
      await marcarNotificacaoLida(ctx, id);
    },
  );
}
