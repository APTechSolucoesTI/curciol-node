import { z } from "zod";
import { schemaEscritorio } from "./escritorio.ts";
import { schemaRedefinirSenha } from "./acesso.ts";
import { dadosPaginacaoProcessual, idProcessual } from "./processos.ts";

const { page, pageSize, q } = dadosPaginacaoProcessual;
export const idPortalSchema = idProcessual.transform(BigInt);
export const paginaPortalSchema = z.strictObject({ page, pageSize });
const textos = z.string().trim().max(120).optional();
const opcoes = z
  .string()
  .max(2200)
  .transform((valor) => valor.split(","))
  .pipe(z.array(idPortalSchema).min(1).max(100))
  .optional();
const periodo = z
  .string()
  .max(21)
  .transform((valor) => valor.split(","))
  .pipe(
    z.tuple([
      z.union([z.iso.date(), z.literal("")]),
      z.union([z.iso.date(), z.literal("")]),
    ]),
  )
  .refine(([de, ate]) => !de || !ate || de <= ate)
  .optional();
const direcao = z.enum(["asc", "desc"]).optional();
export const listaProcessosPortalSchema = paginaPortalSchema.extend({
  q,
  tipo: z.enum(["JUDICIAL", "EXTRAJUDICIAL"]).optional(),
  assunto: idPortalSchema.optional(),
  f_numero: textos,
  f_assunto: opcoes,
  f_tipo: opcoes,
  f_etapa: textos,
  sort: z.enum(["numero", "tipo", "assunto", "etapa"]).optional(),
  dir: direcao,
});
export const listaAgendamentosPortalSchema = paginaPortalSchema.extend({
  q,
  f_agenda: opcoes,
  f_profissional: textos,
  f_inicio: periodo,
  f_modalidade: z.enum(["online", "presencial"]).optional(),
  f_estado: opcoes,
  sort: z
    .enum(["agenda", "inicio", "profissional", "modalidade", "estado"])
    .optional(),
  dir: direcao,
});
export const listaDocumentosPortalSchema = paginaPortalSchema.extend({
  q,
  f_nome: textos,
  f_emitido: periodo,
  f_validade: periodo,
  sort: z.enum(["nome", "emitido", "validade"]).optional(),
  dir: direcao,
});

export type PaginaPortal = z.output<typeof paginaPortalSchema>;
export type ListaProcessosPortal = z.output<typeof listaProcessosPortalSchema>;
export type ListaAgendamentosPortal = z.output<
  typeof listaAgendamentosPortalSchema
>;
export type ListaDocumentosPortal = z.output<
  typeof listaDocumentosPortalSchema
>;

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
