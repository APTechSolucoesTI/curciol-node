import { z } from "zod";
import { dadosPaginacaoProcessual, idProcessual } from "./processos.ts";

const { page, pageSize, q } = dadosPaginacaoProcessual;
export const idPortalSchema = idProcessual.transform(BigInt);
export const paginaPortalSchema = z.strictObject({ page, pageSize });
export const listaProcessosPortalSchema = paginaPortalSchema.extend({
  q,
  tipo: z.enum(["JUDICIAL", "EXTRAJUDICIAL"]).optional(),
  assunto: idPortalSchema.optional(),
  sort: z.enum(["numero", "tipo", "assunto"]).optional(),
  dir: z.enum(["asc", "desc"]).optional(),
});

export type PaginaPortal = z.output<typeof paginaPortalSchema>;
export type ListaProcessosPortal = z.output<typeof listaProcessosPortalSchema>;
