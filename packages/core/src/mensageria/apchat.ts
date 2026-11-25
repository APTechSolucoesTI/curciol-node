import type { Banco } from "@curciol/db";
import { escritorioIntegracao } from "@curciol/db/schema";
import { ApchatApiHttp, type ApchatApi } from "@curciol/integrations/apchat";
import { ErroNegocio } from "@curciol/shared/erros";
import {
  configCifradaApchat,
  configPublicaApchat,
  payloadSaidaWhatsapp,
  type ConfiguracaoApchat,
} from "@curciol/shared/mensageria";
import { normalizarTelefone } from "@curciol/shared/telefone";
import { and, eq } from "drizzle-orm";
import { decifrar } from "../cripto.ts";
import { podeEnviar } from "./ambiente.ts";
import type { AdaptadorSaida } from "./outbox.ts";

// PENDENCIA PEND-065: a configuração e o envelope cifrado pertencem ao escritório ativo.
export async function carregarConfiguracaoApchat(
  db: Banco,
  escritorioId: bigint,
): Promise<ConfiguracaoApchat | null> {
  const [registro] = await db
    .select({
      config: escritorioIntegracao.config,
      segredo: escritorioIntegracao.segredoCifrado,
    })
    .from(escritorioIntegracao)
    .where(
      and(
        eq(escritorioIntegracao.escritorioId, escritorioId),
        eq(escritorioIntegracao.tipo, "apchat"),
      ),
    );
  if (!registro) return null;

  try {
    const publica = configPublicaApchat.parse(registro.config);
    const segredo = configCifradaApchat.parse(
      JSON.parse(decifrar(registro.segredo)),
    );
    return { ...publica, ...segredo };
  } catch {
    throw new ErroNegocio(
      "apchat_configuracao_invalida",
      "Confira a configuração do APChat deste escritório.",
      422,
    );
  }
}

export function criarAdaptadorWhatsapp(
  db: Banco,
  criarApi: (configuracao: ConfiguracaoApchat) => ApchatApi = ({
    urlApi,
    token,
  }) => new ApchatApiHttp({ url: urlApi, token }),
): AdaptadorSaida {
  return async ({ escritorioId, destino, payload, idempotencyKey }) => {
    const number = normalizarTelefone(destino);
    const entrada = payloadSaidaWhatsapp.safeParse(payload);
    if (!number || !entrada.success || !podeEnviar(destino, "whatsapp"))
      throw new ErroNegocio(
        "apchat_envio_invalido",
        "Mensagem ou destino de WhatsApp inválido neste ambiente.",
        422,
      );

    const configuracao = await carregarConfiguracaoApchat(db, escritorioId);
    if (!configuracao)
      throw new ErroNegocio(
        "apchat_sem_configuracao",
        "O APChat não foi configurado para este escritório.",
        422,
      );

    const dados = entrada.data;
    const sessao = {
      number,
      externalKey: dados.mensagemId
        ? "curciol-mensagem-" + dados.mensagemId
        : idempotencyKey,
    };
    const api = criarApi(configuracao);
    if (dados.tipo === "template") {
      await api.enviarTemplate({ ...sessao, template: dados.template });
    } else if (dados.tipo === "botoes") {
      await api.enviarBotoes({
        ...sessao,
        message: dados.texto,
        ticketId: dados.ticketId,
        botoes: dados.botoes,
      });
    } else {
      await api.enviarTexto({ ...sessao, body: dados.texto });
    }
  };
}
