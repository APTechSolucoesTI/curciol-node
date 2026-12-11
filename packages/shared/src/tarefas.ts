import { z } from "zod";
import { idAgenda as idTarefa } from "./agenda.ts";

export { idTarefa };
const civil = z.iso.date();
const instante = z.iso.datetime({ offset: true });
const textoBreve = z.string().trim().max(4000);
const ids = z.array(idTarefa).max(100);
const queryIds = z
  .union([idTarefa, ids])
  .transform((valor) => (Array.isArray(valor) ? valor : [valor]))
  .optional();

export const dadosTarefaSchema = z.strictObject({
  titulo: z.string().trim().min(1, "Informe o título").max(255),
  usuarioDestinatarioId: idTarefa,
  prazoEntrega: civil,
  prazoValidacao: civil.nullable().optional(),
  prazoProcessual: z.boolean().optional(),
  observacao: textoBreve.nullable().optional(),
  clienteIds: ids.optional(),
});
export const novaTarefaSchema = dadosTarefaSchema.extend({
  publicacaoId: idTarefa.nullable().optional(),
  processoId: idTarefa.nullable().optional(),
  andamentoId: idTarefa.nullable().optional(),
  tarefaPrincipalId: idTarefa.nullable().optional(),
});
export const filtroTarefaSchema = z.strictObject({
  q: z.string().trim().max(255).optional(),
  titulo: z.string().trim().max(255).optional(),
  processoBusca: z.string().trim().max(255).optional(),
  clienteBusca: z.string().trim().max(255).optional(),
  destinatarios: queryIds,
  criadores: queryIds,
  statusIds: queryIds,
  ids: queryIds,
  publicacaoId: idTarefa.optional(),
  processoId: idTarefa.optional(),
  clienteId: idTarefa.optional(),
  andamentoId: idTarefa.optional(),
  arquivadas: z.enum(["todas", "somente", "ocultar"]).optional(),
  rapido: z.enum(["pendentes", "expirados", "aExpirar"]).optional(),
  prazoDe: civil.optional(),
  prazoAte: civil.optional(),
  inicioDe: civil.optional(),
  inicioAte: civil.optional(),
  entregaDe: civil.optional(),
  entregaAte: civil.optional(),
  validacaoDe: civil.optional(),
  validacaoAte: civil.optional(),
  prazoProcessual: z.enum(["sim", "nao"]).optional(),
  page: z
    .string()
    .regex(/^[1-9]\d{0,6}$/)
    .transform(Number)
    .optional(),
  pageSize: z
    .enum(["10", "20", "30", "50", "100"])
    .transform((valor) => Number(valor) as 10 | 20 | 30 | 50 | 100)
    .optional(),
  sort: z
    .enum([
      "titulo",
      "prazoEntrega",
      "prazoValidacao",
      "dataDisponibilizacao",
      "dataEntrega",
      "destinatario",
      "prazoProcessual",
      "processo",
      "cliente",
      "status",
    ])
    .optional(),
  dir: z.enum(["asc", "desc"]).optional(),
});
export const comentarioTarefaSchema = z.strictObject({
  texto: textoBreve.min(1),
});
export const horasTarefaSchema = z
  .strictObject({
    inicio: instante,
    fim: instante.nullable().optional(),
    observacao: textoBreve.optional(),
  })
  .refine(({ inicio, fim }) => !fim || new Date(fim) >= new Date(inicio), {
    path: ["fim"],
    message: "O fim deve ser igual ou posterior ao início.",
  });
export const alterarStatusTarefaSchema = z.strictObject({ statusId: idTarefa });
export const arquivoTarefaSchema = z.strictObject({ arquivar: z.boolean() });
export const statusTarefaSchema = z.strictObject({
  nome: z.string().trim().min(1).max(255),
  kanban: z.int().min(1).max(2000),
  cor: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  inicial: z.boolean(),
  fim: z.boolean(),
  cancelado: z.boolean(),
});
export const configuracaoTarefasSchema = z.strictObject({
  temDtvalidacao: z.boolean(),
  dtvalidacaoObrigatoria: z.boolean(),
  masterIds: ids.optional(),
});
export const preferenciaSistemaSchema = z.strictObject({
  zoom: z.int().min(1).max(2000),
  menuFixado: z.boolean(),
});
