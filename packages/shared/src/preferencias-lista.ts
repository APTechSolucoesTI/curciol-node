import { z } from "zod";

const coluna = z.string().min(1).max(100);

export const listKeySchema = z.string().regex(/^[a-zA-Z0-9._-]{1,100}$/);
export const preferenciaListaSchema = z.strictObject({
  order: z
    .array(coluna)
    .max(100)
    .refine((ids) => new Set(ids).size === ids.length, "Colunas repetidas"),
  visibility: z
    .record(coluna, z.boolean())
    .refine((mapa) => Object.keys(mapa).length <= 100),
  pageSize: z.literal([10, 20, 30, 50, 100]),
});
export type PreferenciaLista = z.infer<typeof preferenciaListaSchema>;
