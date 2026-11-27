import { z } from "zod";

export const idEmail = z.string().regex(/^[1-9]\d{0,18}$/u);

export const enviarEmail = z.strictObject({
  templateId: idEmail.optional(),
  destino: z.email().max(255).optional(),
  enviarEm: z.iso.datetime({ offset: true }).optional(),
  manual: z.strictObject({
    assunto: z.string().trim().min(1).max(250),
    corpo: z.string().trim().min(1).max(200000),
    assinatura: z.enum(["PADRAO", "TEMPLATE", "ARQUIVO", "NENHUMA"]).optional(),
    assinaturaVersaoId: idEmail.optional(),
    usarAnexos: z.array(z.uuid()).max(50).optional(),
    novosAnexos: z.array(z.uuid()).max(50).optional(),
  }).optional(),
}).refine((dados) => Boolean(dados.templateId || dados.manual), { error: "Escolha um template ou escreva a mensagem." });

const cor = z.string().regex(/^#[a-f0-9]{6}$/iu);
export const extrasEmail = z.strictObject({
  assinaturaModo: z.enum(["PADRAO", "OUTRA", "NENHUMA"]).default("PADRAO"),
  assinaturaVersaoId: idEmail.optional(),
  botaoConfirmarTexto: z.string().trim().max(60).optional(),
  botaoConfirmarCor: cor.optional(),
  botaoCancelarTexto: z.string().trim().max(60).optional(),
  botaoCancelarCor: cor.optional(),
  manter: z.array(z.uuid()).max(50).optional(),
  novos: z.array(z.uuid()).max(50).optional(),
});

export const editarSmtp = z.strictObject({
  host: z.string().trim().min(1).max(253).regex(/^[a-z0-9.-]+$/iu),
  porta: z.int().min(1).max(65535),
  usuario: z.string().trim().min(1).max(320),
  senha: z.string().max(2000).optional(),
  emailRemetente: z.email().max(255),
  nomeRemetente: z.string().trim().min(1).max(255).regex(/^[^\r\n]+$/u),
});

const formatoMb = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export function tamanhoEmail(bytes: number) {
  return bytes >= 1048576
    ? formatoMb.format(bytes / 1048576) + " MB"
    : Math.max(1, Math.round(bytes / 1024)) + " KB";
}
