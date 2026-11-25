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
});

export const configCifradaApchat = z.object({
  token: z.string().trim().min(1),
  chaveWebhook: z.string().min(32).optional(),
  ipsWebhook: z.array(z.string().min(1)).optional(),
  urlBanco: z.string().min(1).optional(),
});

export type ConfiguracaoApchat = z.infer<typeof configPublicaApchat> &
  z.infer<typeof configCifradaApchat>;
