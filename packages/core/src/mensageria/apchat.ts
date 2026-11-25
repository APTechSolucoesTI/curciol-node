import type { Banco } from "@curciol/db";
import { escritorioIntegracao } from "@curciol/db/schema";
import {
  ApchatApiHttp,
  contaWaba,
  type ApchatApi,
  type ApchatBanco,
  type RetornoEnvioApchat,
} from "@curciol/integrations/apchat";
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
import {
  criarBancoApchat,
  exigirCanalWaba,
  ticketParaBotoes,
} from "./apchat-canal.ts";
import type { AdaptadorSaida } from "./outbox.ts";

type Transacao = Parameters<Parameters<Banco["transaction"]>[0]>[0];

// PENDENCIA PEND-065: a configuração e o envelope cifrado pertencem ao escritório ativo.
export async function carregarConfiguracaoApchat(
  db: Banco | Transacao,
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
  abrirBanco: (
    configuracao: ConfiguracaoApchat,
  ) => ApchatBanco = criarBancoApchat,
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
    if (dados.tipo !== "template" && dados.tipo !== "botoes")
      return metadadosEnvio(
        await api.enviarTexto({ ...sessao, body: dados.texto }),
      );
    const banco = abrirBanco(configuracao);
    try {
      if (dados.tipo === "template") {
        const conta = contaWaba(await exigirCanalWaba(banco));
        if (conta.waba_id !== dados.wabaId)
          throw new ErroNegocio(
            "meta_conta",
            "Importe os templates da conta atual da Meta.",
            422,
          );
        if (
          dados.textoSemBotoes &&
          (await ticketParaBotoes(banco, number, new Date(), conta)) == null
        )
          return {
            ...metadadosEnvio(
              await api.enviarTexto({ ...sessao, body: dados.textoSemBotoes }),
            ),
            textoSemBotoes: dados.textoSemBotoes,
          };
        return metadadosEnvio(
          await api.enviarTemplate({ ...sessao, template: dados.template }),
        );
      }
      const ticketId = await ticketParaBotoes(banco, number, new Date());
      if (ticketId == null)
        return {
          ...metadadosEnvio(
            await api.enviarTexto({ ...sessao, body: dados.texto }),
          ),
          textoSemBotoes: dados.texto,
        };
      return metadadosEnvio(
        await api.enviarBotoes({
          ...sessao,
          message: dados.texto,
          ticketId,
          botoes: dados.botoes,
        }),
        ticketId,
      );
    } finally {
      await banco.fechar();
    }
  };
}

function metadadosEnvio(retorno: RetornoEnvioApchat, ticket?: number) {
  const objeto = (valor: unknown) =>
    valor && typeof valor === "object" && !Array.isArray(valor)
      ? (valor as Record<string, unknown>)
      : {};
  const textoId = (valor: unknown) =>
    typeof valor === "string" && valor.trim()
      ? valor
      : typeof valor === "number" && Number.isSafeInteger(valor) && valor > 0
        ? String(valor)
        : null;
  const d = retorno.dados;
  const data = objeto(d.data);
  const wamid = Array.isArray(data.messages)
    ? objeto(data.messages[0]).id
    : null;
  const mensagemId =
    [wamid, data.id, data.messageId, d.messageId, objeto(d.message).id]
      .map(textoId)
      .find(Boolean) ?? null;
  const ticketRecebido = [data.ticketId, d.ticketId, ticket]
    .map(textoId)
    .find(
      (valor) =>
        valor &&
        /^[1-9]\d{0,18}$/u.test(valor) &&
        BigInt(valor) <= 9223372036854775807n,
    );
  return {
    status: retorno.status,
    mensagemId,
    ticketId: ticketRecebido ? BigInt(ticketRecebido) : null,
  };
}
