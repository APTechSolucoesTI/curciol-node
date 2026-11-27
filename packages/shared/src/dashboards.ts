import { z } from "zod";
import { idAgenda } from "./agenda.ts";

export const filtroDashboardSchema = z.strictObject({
  mes: z
    .string()
    .regex(/^(0[1-9]|1[0-2])$/)
    .optional(),
  ano: z
    .string()
    .regex(/^(?!0000)\d{4}$/)
    .optional(),
  agendaId: idAgenda.optional(),
});

export type FiltroDashboard = z.infer<typeof filtroDashboardSchema>;
