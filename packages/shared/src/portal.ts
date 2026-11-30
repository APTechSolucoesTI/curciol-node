import { z } from "zod";
import { schemaEscritorio } from "./escritorio.ts";
import { schemaRedefinirSenha } from "./acesso.ts";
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

export const portalCodigoEscritorio = schemaEscritorio.shape.codigo;
export const portalRecuperarSchema = z.strictObject({
  escritorio: portalCodigoEscritorio,
  documento: z.string().trim().min(1, "Informe o CPF ou CNPJ.").max(32),
});
export const portalLoginSchema = portalRecuperarSchema.extend({
  senha: z.string().min(1, "Informe a senha.").max(1024),
});
export const portalTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/u);
export const portalSenhaSchema = schemaRedefinirSenha.extend({
  token: portalTokenSchema,
  senha: z.string().trim().min(12, "Use pelo menos 12 caracteres.").max(1024),
});
export const portalEnviarSchema = z.strictObject({
  canal: z.enum(["email", "whatsapp"]).optional(),
  representanteId: idPortalSchema.optional(),
});
