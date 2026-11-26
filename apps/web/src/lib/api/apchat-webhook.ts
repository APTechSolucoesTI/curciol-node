import {
  autorizarWebhookApchat,
  limitarWebhookApchat,
  normalizarIpWebhook,
  registrarEventoWebhookApchat,
} from "@curciol/core/apchat/webhook";
import { log } from "@curciol/core/log";
import { ErroNegocio } from "@curciol/shared/erros";
import { eventoWebhookApchat } from "@curciol/shared/mensageria";
import { obterBancoAcesso } from "./sessao";

const maxBytes = 1024 * 1024;

async function lerEvento(request: Request) {
  const grandeDemais = () =>
    new ErroNegocio(
      "apchat_webhook_tamanho",
      "O corpo do webhook excede o limite.",
      413,
    );
  if (Number(request.headers.get("content-length")) > maxBytes)
    throw grandeDemais();
  const leitor = request.body?.getReader();
  if (!leitor)
    throw new ErroNegocio("apchat_webhook_json", "Evento inválido.", 400);
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let corpo = "";
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await leitor.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        await leitor.cancel().catch(() => {});
        throw grandeDemais();
      }
      corpo += decoder.decode(value, { stream: true });
    }
    corpo += decoder.decode();
    const json: unknown = JSON.parse(corpo);
    const resultado = eventoWebhookApchat.safeParse(json);
    if (!resultado.success) throw new Error("Evento inválido.");
    return { evento: resultado.data, corpo };
  } catch (erro) {
    if (erro instanceof ErroNegocio) throw erro;
    throw new ErroNegocio("apchat_webhook_json", "Evento inválido.", 400);
  } finally {
    leitor.releaseLock();
  }
}

function responder(status: number) {
  return Response.json(
    { ok: status === 200 },
    {
      status,
      headers: {
        "cache-control": "no-store",
        ...(status === 405 ? { allow: "POST" } : {}),
      },
    },
  );
}

export function criarWebhookApchat(
  obterBanco = obterBancoAcesso,
  relogio = () => new Date(),
) {
  return async (request: Request) => {
    if (request.method !== "POST") return responder(405);
    const db = obterBanco();
    if (!db) return responder(500);
    const ip =
      process.env.TRUST_PROXY === "1"
        ? normalizarIpWebhook(request.headers.get("x-real-ip"))
        : null;
    const agora = relogio();
    try {
      await limitarWebhookApchat(db, ip, agora);
      // PENDENCIA PEND-067: a query é usada pelo webhook legado.
      const chave =
        request.headers.get("x-apchat-key") ??
        new URL(request.url).searchParams.get("chave");
      const escritorioId = await autorizarWebhookApchat(db, chave, ip);
      const { evento, corpo } = await lerEvento(request);
      await registrarEventoWebhookApchat(
        db,
        escritorioId,
        ip,
        evento,
        corpo,
        agora,
      );
      return responder(200);
    } catch (erro) {
      if (erro instanceof ErroNegocio) return responder(erro.status);
      log.error("Falha ao receber o webhook do APChat");
      return responder(500);
    }
  };
}
