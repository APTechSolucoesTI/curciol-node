import { z } from "zod";

export const schemaLogin = z.strictObject({
  login: z.string().trim().min(1).max(254),
  senha: z.string().min(1).max(1024),
  totp: z
    .string()
    .regex(/^\d{6}$/)
    .optional(),
});

export const schemaEscolherEscritorio = z.strictObject({
  id: z.int().positive(),
});

export const schemaSolicitarRedefinicao = z.strictObject({
  identificador: z.string().trim().min(1).max(254),
});

export const schemaRedefinirSenha = z.strictObject({
  token: z.string().max(128),
  senha: z.string().max(1024),
});

export const schemaConfirmarTotp = z.strictObject({
  codigo: z.string().regex(/^\d{6}$/),
});
