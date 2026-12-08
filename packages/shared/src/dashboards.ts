import { z } from "zod";
import { idAgenda } from "./agenda.ts";

export const filtroDashboardSchema = z
  .strictObject({
    periodo: z.literal("todos").optional(),
    mes: z
      .string()
      .regex(/^(0[1-9]|1[0-2])$/)
      .optional(),
    ano: z
      .string()
      .regex(/^(?!0000)\d{4}$/)
      .optional(),
    agendaId: idAgenda.optional(),
  })
  .refine(({ periodo, mes, ano }) => periodo !== "todos" || (!mes && !ano), {
    message: "Todo o período não pode ser combinado com mês ou ano.",
    path: ["periodo"],
  });

export type FiltroDashboard = z.infer<typeof filtroDashboardSchema>;
