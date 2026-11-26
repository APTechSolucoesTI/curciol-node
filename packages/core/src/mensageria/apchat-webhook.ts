import { createHash, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import type { Banco } from "@curciol/db";
import {
  apchatWebhookEvento,
  escritorio,
  escritorioIntegracao,
  limiteApchatWebhook,
} from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import {
  configCifradaApchat,
  type EventoWebhookApchat,
} from "@curciol/shared/mensageria";
import { and, eq, isNull, sql } from "drizzle-orm";
import { decifrar } from "../cripto.ts";

const porMinuto = 300;
const credencialWebhook = configCifradaApchat.pick({
  chaveWebhook: true,
  ipsWebhook: true,
});
const resumo = (texto: string) => createHash("sha256").update(texto).digest();

export function normalizarIpWebhook(ip?: string | null): string | null {
  const texto = ip?.trim();
  if (!texto) return null;
  const tipo = isIP(texto);
  if (tipo === 4) return texto;
  if (tipo === 6 && !texto.includes("%"))
    return new URL("http://[" + texto + "]").hostname.slice(1, -1);
  return null;
}

export async function limitarWebhookApchat(
  db: Banco,
  ip: string | null,
  agora: Date,
) {
  const chave = resumo(ip ?? "origem-compartilhada").toString("hex");
  const janela = new Date(Math.floor(agora.getTime() / 60_000) * 60_000);
  const t = limiteApchatWebhook;
  const [contador] = await db
    .insert(t)
    .values({ chave, janela, tentativas: 1 })
    .onConflictDoUpdate({
      target: t.chave,
      set: {
        janela: sql`greatest(${t.janela}, excluded.janela)`,
        tentativas: sql`case when ${t.janela} < excluded.janela then 1
        else least(${t.tentativas} + 1, ${porMinuto + 1}) end`,
      },
    })
    .returning({ tentativas: t.tentativas });
  if (contador.tentativas > porMinuto)
    throw new ErroNegocio(
      "apchat_webhook_limite",
      "Limite do webhook atingido.",
      429,
    );
}

// PENDENCIA PEND-067: a chave do provedor identifica o escritório antes de haver uma sessão.
export async function autorizarWebhookApchat(
  db: Banco,
  chaveEnviada: string | null,
  ip: string | null,
): Promise<bigint> {
  const chave = chaveEnviada?.trim();
  const recusar = () =>
    new ErroNegocio("apchat_webhook_chave", "Chave do webhook inválida.", 401);
  if (!chave || chave.length < 32 || chave.length > 512) throw recusar();
  const procurada = resumo(chave);
  const configuracoes = await db
    .select({
      escritorioId: escritorioIntegracao.escritorioId,
      segredo: escritorioIntegracao.segredoCifrado,
    })
    .from(escritorioIntegracao)
    .innerJoin(escritorio, eq(escritorio.id, escritorioIntegracao.escritorioId))
    .where(
      and(
        eq(escritorioIntegracao.tipo, "apchat"),
        isNull(escritorio.excluidoEm),
      ),
    );

  const correspondencias: { escritorioId: bigint; ips: string[] }[] = [];
  for (const configuracao of configuracoes) {
    try {
      const credencial = credencialWebhook.parse(
        JSON.parse(decifrar(configuracao.segredo)),
      );
      if (
        credencial.chaveWebhook &&
        timingSafeEqual(procurada, resumo(credencial.chaveWebhook))
      )
        correspondencias.push({
          escritorioId: configuracao.escritorioId,
          ips: credencial.ipsWebhook ?? [],
        });
    } catch {
      // Uma configuração inválida não impede que outros escritórios recebam eventos.
    }
  }
  if (correspondencias.length !== 1) throw recusar();
  const [configuracao] = correspondencias;
  if (
    (process.env.APP_ENV === "producao" || configuracao.ips.length > 0) &&
    (!ip ||
      !configuracao.ips.some(
        (permitido) => normalizarIpWebhook(permitido) === ip,
      ))
  )
    throw new ErroNegocio(
      "apchat_webhook_ip",
      "Origem do webhook não autorizada.",
      403,
    );
  return configuracao.escritorioId;
}

function idDoTicket(valor: unknown): bigint | null {
  if (typeof valor === "number" && (!Number.isSafeInteger(valor) || valor < 0))
    return null;
  if (typeof valor !== "string" && typeof valor !== "number") return null;
  const texto = String(valor).trim();
  if (!/^\d{1,19}$/u.test(texto)) return null;
  const id = BigInt(texto);
  return id <= 9223372036854775807n ? id : null;
}

export async function registrarEventoWebhookApchat(
  db: Banco,
  escritorioId: bigint,
  ip: string | null,
  evento: EventoWebhookApchat,
  corpoOriginal: string,
  recebidoEm: Date,
) {
  const instante = evento.timestamp ?? evento.msg?.timestamp;
  if (
    instante != null &&
    Math.abs(recebidoEm.getTime() - instante) > 5 * 60_000
  )
    throw new ErroNegocio(
      "apchat_webhook_instante",
      "Evento fora da janela de recebimento.",
      400,
    );

  const t = apchatWebhookEvento;
  const ticketId = idDoTicket(evento.ticket?.id);
  // PENDENCIA PEND-068: eventos sem id no formato legado usam um resumo do corpo.
  const identificador =
    evento.eventId != null
      ? ["evento", String(evento.eventId)]
      : evento.msg?.id != null
        ? [
            "mensagem",
            evento.method,
            ticketId?.toString(),
            String(evento.msg.id),
          ]
        : ["corpo", resumo(corpoOriginal).toString("hex")];
  const fromMe = evento.msg?.fromMe;
  const deMim =
    evento.method === "message"
      ? Boolean(fromMe) && fromMe !== "0"
      : evento.method.startsWith("message_send")
        ? true
        : null;
  await db
    .insert(t)
    .values({
      escritorioId,
      ip,
      eventoId: resumo(JSON.stringify(identificador)).toString("hex"),
      metodo: evento.method,
      ticketId,
      deMim,
      recebidoEm,
      criadoEm: recebidoEm,
    })
    .onConflictDoNothing({ target: [t.escritorioId, t.eventoId] });
}
