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
