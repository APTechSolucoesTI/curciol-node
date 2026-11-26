import { randomBytes } from "node:crypto";
import {
  apchatUsuario,
  apchatFila,
  escritorio,
  escritorioIntegracao,
} from "@curciol/db/schema";
import { ApchatApiHttp, type ApchatApi } from "@curciol/integrations/apchat";
import { ErroNegocio } from "@curciol/shared/erros";
import type { ConfiguracaoApchat } from "@curciol/shared/mensageria";
import { and, eq, isNull } from "drizzle-orm";
import { registrarAuditoria } from "../auditoria.ts";
import type { Contexto } from "../contexto.ts";
import { cifrar } from "../cripto.ts";
import { carregarConfiguracaoApchat } from "./apchat.ts";

const tabela = escritorioIntegracao;
const filtro = (id: bigint) =>
  and(eq(tabela.escritorioId, id), eq(tabela.tipo, "apchat"));

function exigirAdmin(ctx: Contexto) {
  if (!ctx.usuario.isAdmin)
    throw new ErroNegocio(
      "sem_permissao",
      "Somente administradores configuram o APChat.",
      403,
    );
}

export async function estadoConfiguracaoApchat(ctx: Contexto) {
  exigirAdmin(ctx);
  const [integracao] = await ctx.db
    .select({ tipo: tabela.tipo })
    .from(tabela)
    .where(filtro(BigInt(ctx.escritorioId)));
  return { configurado: Boolean(integracao) };
}

export async function salvarConfiguracaoApchat(
  ctx: Contexto,
  dados: Partial<ConfiguracaoApchat>,
) {
  exigirAdmin(ctx);
  const escritorioId = BigInt(ctx.escritorioId);
  return ctx.db.transaction(async (tx) => {
    const [unidade] = await tx
      .select({ id: escritorio.id })
      .from(escritorio)
      .where(
        and(eq(escritorio.id, escritorioId), isNull(escritorio.excluidoEm)),
      )
      .for("no key update");
    if (!unidade)
      throw new ErroNegocio(
        "escritorio_nao_encontrado",
        "Escritório não encontrado.",
        404,
      );
    const [registro] = await tx
      .select({ tipo: tabela.tipo })
      .from(tabela)
      .where(filtro(escritorioId));
    const anterior = await carregarConfiguracaoApchat(tx, escritorioId).catch(
      (erro: unknown) => {
        if (dados.urlApi && dados.token && erro instanceof ErroNegocio)
          return null;
        throw erro;
      },
    );
    const {
      urlApi,
      urlTela,
      token,
      chaveWebhook,
      ipsWebhook,
      urlBanco,
      historicoSomenteNumeros,
    } = { ...anterior, ...dados };
    if (!urlApi || !token)
      throw new ErroNegocio(
        "apchat_configuracao_incompleta",
        "Informe a URL da API e o token do APChat.",
        422,
      );
    if (
      process.env.APP_ENV === "producao" &&
      new URL(urlApi).protocol !== "https:"
    )
      throw new ErroNegocio(
        "apchat_url_insegura",
        "Use uma URL HTTPS para a integração em produção.",
        422,
      );
    const segredoCifrado = cifrar(
      JSON.stringify({
        token,
        chaveWebhook: chaveWebhook ?? randomBytes(32).toString("hex"),
        ipsWebhook,
        urlBanco,
        historicoSomenteNumeros,
      }),
    );
    await tx
      .insert(tabela)
      .values({
        escritorioId,
        tipo: "apchat",
        config: { urlApi, urlTela },
        segredoCifrado,
      })
      .onConflictDoUpdate({
        target: [tabela.escritorioId, tabela.tipo],
        set: { config: { urlApi, urlTela }, segredoCifrado },
      });
    const mudouOrigem =
      Boolean(registro) &&
      (anterior?.urlApi !== urlApi ||
        anterior?.token !== token ||
        anterior?.urlBanco !== urlBanco);
    if (mudouOrigem) {
      await tx
        .update(apchatUsuario)
        .set({
          apchatUsuarioId: null,
          apchatServidor: null,
          atualizadoEm: ctx.agora,
        })
        .where(eq(apchatUsuario.escritorioId, escritorioId));
      await tx
        .update(apchatFila)
        .set({
          encerradoEm: ctx.agora,
          atualizadoEm: ctx.agora,
          ultimoErro: "A origem do APChat mudou.",
        })
        .where(
          and(
            eq(apchatFila.escritorioId, escritorioId),
            eq(apchatFila.motivo, "TRANSFERENCIA"),
            isNull(apchatFila.encerradoEm),
          ),
        );
    }
    await registrarAuditoria(tx, ctx, {
      entidade: "escritorio_integracao",
      entidadeId: escritorioId,
      acao: registro ? "alterar" : "criar",
      depois: {
        tipo: "apchat",
        configurado: true,
        ...(mudouOrigem && { atendentesDesvinculados: true }),
      },
    });
    return { configurado: true };
  });
}

export async function testarConfiguracaoApchat(
  ctx: Contexto,
  criarApi: (
    configuracao: ConfiguracaoApchat,
  ) => Pick<ApchatApi, "testarConexao"> = ({ urlApi, token }) =>
    new ApchatApiHttp({ url: urlApi, token }),
) {
  exigirAdmin(ctx);
  const config = await carregarConfiguracaoApchat(
    ctx.db,
    BigInt(ctx.escritorioId),
  );
  if (!config)
    throw new ErroNegocio(
      "apchat_sem_configuracao",
      "Configure o APChat deste escritório.",
      422,
    );
  return { conectado: await criarApi(config).testarConexao() };
}
