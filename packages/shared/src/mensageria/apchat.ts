import { z } from "zod";

const identificadorMensagem = z
  .string()
  .regex(/^[1-9]\d{0,18}$/u)
  .optional();
export const payloadSaidaWhatsapp = z.union([
  z.strictObject({
    tipo: z.literal("texto").optional(),
    texto: z.string().trim().min(1),
    mensagemId: identificadorMensagem,
  }),
  z.strictObject({
    tipo: z.literal("template"),
    mensagemId: identificadorMensagem,
    wabaId: z.string().regex(/^\d{1,64}$/u),
    textoSemBotoes: z.string().trim().min(1).optional(),
    template: z.strictObject({
      name: z.string().min(1),
      language: z.strictObject({ code: z.string().min(1) }),
      components: z.array(z.record(z.string(), z.unknown())).optional(),
    }),
  }),
  z.strictObject({
    tipo: z.literal("botoes"),
    mensagemId: identificadorMensagem,
    texto: z.string().trim().min(1),
    botoes: z.array(z.string().trim().min(1).max(20)).min(1).max(2),
    ticketId: z.int().positive(),
  }),
]);

export const configPublicaApchat = z.object({
  urlApi: z.url({ protocol: /^https?$/u }),
  urlTela: z.url({ protocol: /^https$/u }).optional(),
});

export const configCifradaApchat = z.object({
  token: z.string().trim().min(1),
  chaveWebhook: z.string().min(32).optional(),
  ipsWebhook: z.array(z.string().min(1)).optional(),
  urlBanco: z.string().min(1).optional(),
  historicoSomenteNumeros: z.array(z.string().min(1)).optional(),
});

export type ConfiguracaoApchat = z.infer<typeof configPublicaApchat> &
  z.infer<typeof configCifradaApchat>;

const idEvento = z.union([
  z.string().trim().min(1).max(512),
  z.int().nonnegative(),
]);
const instanteEvento = z.union([
  z.iso.datetime({ offset: true }).transform((valor) => Date.parse(valor)),
  z
    .union([z.int().nonnegative(), z.string().regex(/^\d{1,13}$/u)])
    .transform(Number)
    .pipe(z.int().max(9_999_999_999_999))
    .transform((valor) => (valor >= 1_000_000_000_000 ? valor : valor * 1000)),
]);
export const eventoWebhookApchat = z.object({
  eventId: idEvento.nullish(),
  timestamp: instanteEvento.nullish(),
  method: z
    .string()
    .trim()
    .min(1)
    .transform((metodo) => metodo.slice(0, 60)),
  ticket: z.object({ id: z.unknown().optional() }).nullish(),
  msg: z
    .object({
      id: idEvento.nullish(),
      fromMe: z.union([z.boolean(), z.int(), z.string()]).nullish(),
      timestamp: instanteEvento.nullish(),
    })
    .nullish(),
});
export type EventoWebhookApchat = z.infer<typeof eventoWebhookApchat>;
