import { z } from "zod";
import { filtroAgenda, idAgenda } from "./agenda.ts";

const textoHistorico = z
  .string()
  .trim()
  .min(1, "Informe o histórico.")
  .max(50_000);
export const entradaHistorico = z.strictObject({
  id: idAgenda.optional(),
  dia: z.iso.date().optional(),
  historico: textoHistorico,
});
export const entradaAnotacao = z.strictObject({
  clienteId: idAgenda,
  profissionalId: idAgenda.optional(),
  historico: textoHistorico.optional(),
  procedimentos: z
    .array(
      z.strictObject({
        procedimentoId: idAgenda,
        valor: z
          .string()
          .regex(/^\d{1,12}(?:\.\d{1,2})?$/, "Informe o valor em reais."),
        quantidade: z
          .string()
          .regex(/^\d{1,10}(?:\.\d{1,4})?$/, "Informe a quantidade."),
      }),
    )
    .max(200)
    .optional(),
});

export const filtroAtendimentos = filtroAgenda
  .omit({ origem: true, online: true })
  .extend({
    modo: z.enum(["todos", "proximos"]).default("todos"),
    sort: z
      .enum([
        "id",
        "inicio",
        "fim",
        "cliente",
        "estado",
        "agenda",
        "especialidade",
        "atendimento",
      ])
      .optional(),
    dataFim: z.iso.date().optional(),
    dir: z.enum(["asc", "desc"]).optional(),
    agendamentoId: idAgenda.optional(),
    atendimentoId: idAgenda.optional(),
    formato: z.enum(["csv", "pdf", "xlsx"]).optional(),
  });

export const opcoesAtendimento = z.strictObject({
  q: z.string().trim().max(150).optional(),
});

export const entradaDocumentoAtendimento = z.union([
  z.strictObject({ padraoId: idAgenda }),
  z.strictObject({
    modeloId: idAgenda,
    validade: z.iso.date().optional(),
    observacao: z.string().trim().max(4000).optional(),
  }),
]);
export const entradaContratoAtendimento = z.strictObject({
  contratoId: idAgenda,
});
