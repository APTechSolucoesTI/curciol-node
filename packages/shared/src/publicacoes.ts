import { z } from "zod";

export const periodoPublicacoes = z
  .strictObject({
    de: z.iso.date(),
    ate: z.iso.date(),
  })
  .refine(({ de, ate }) => de <= ate, {
    path: ["ate"],
    message: "A data final deve ser igual ou posterior à inicial.",
  });
