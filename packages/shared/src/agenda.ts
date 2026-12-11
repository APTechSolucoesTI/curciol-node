import { z } from "zod";

export const idAgenda = z
  .string()
  .regex(/^[1-9]\d{0,18}$/)
  .pipe(z.string().refine((id) => BigInt(id) <= 9223372036854775807n));
const descricao = z.string().trim().max(4000);
const horario = z.iso.datetime({ offset: true });
const convidados = z.array(idAgenda);
const etapa = z.strictObject({
  procedimentoId: idAgenda,
  quantidade: z.string().regex(/^\d{1,10}(?:\.\d{1,4})?$/),
  valor: z
    .string()
    .regex(/^\d{1,12}(?:\.\d{1,2})?$/)
    .optional(),
});
const repeticao = z
  .strictObject({
    tipo: z.enum(["TD", "TDU", "S", "M", "A"]),
    ate: z.iso.date().optional(),
    quantidade: z.number().int().min(1).max(2000).optional(),
  })
  .refine(
    ({ ate, quantidade }) => (ate === undefined) !== (quantidade === undefined),
  );

export const novoAgendamento = z.strictObject({
  agendaId: idAgenda,
  clienteId: idAgenda,
  inicio: horario,
  fim: horario,
  convidados: convidados.optional(),
  especialidadeId: idAgenda.nullable().optional(),
  parceriaLevantamentoId: idAgenda.nullable().optional(),
  observacao: descricao.nullable().optional(),
  online: z.boolean().optional(),
  linkReuniao: z.string().trim().max(2048).nullable().optional(),
  procedimentos: z.array(etapa).optional(),
  repeticao: repeticao.optional(),
});
export const editarAgendamentoSchema = novoAgendamento
  .omit({ repeticao: true })
  .partial()
  .extend({
    confirmarPassado: z.boolean().optional(),
  });
export const transicaoAgenda = z.strictObject({
  acao: z.enum([
    "confirmar",
    "cancelar",
    "cancelar_confirmacao",
    "nao_compareceu",
    "iniciar",
  ]),
  observacao: descricao.optional(),
});
export const filtroAgenda = z.strictObject({
  origem: z.enum(["agenda", "listagem"]).default("agenda"),
  q: z.string().trim().max(150).optional(),
  inicio: z.iso.date().optional(),
  fim: z.iso.date().optional(),
  agendas: z.union([idAgenda, z.array(idAgenda)]).optional(),
  agendaBuscaId: idAgenda.optional(),
  agendaBuscaIds: z
    .string()
    .transform((valor) => valor.split(","))
    .pipe(z.array(idAgenda).min(1).max(100))
    .optional(),
  clienteId: idAgenda.optional(),
  clientes: z.union([idAgenda, z.array(idAgenda).max(50)]).optional(),
  clienteBusca: z.string().trim().max(120).optional(),
  data: z.iso.date().optional(),
  inicioExato: z.iso.time().optional(),
  fimExato: z.iso.time().optional(),
  profissionalId: idAgenda.optional(),
  especialidadeId: idAgenda.optional(),
  estadoId: idAgenda.optional(),
  especialidadeIds: z
    .string()
    .transform((valor) => valor.split(","))
    .pipe(z.array(idAgenda).min(1).max(100))
    .optional(),
  estadoIds: z
    .string()
    .transform((valor) => valor.split(","))
    .pipe(z.array(idAgenda).min(1).max(100))
    .optional(),
  online: z.enum(["true", "false"]).optional(),
  horaInicio: z.iso.time().optional(),
  horaFim: z.iso.time().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce
    .number()
    .pipe(z.literal([10, 20, 30, 50, 100]))
    .default(20),
  sort: z
    .enum([
      "data",
      "inicio",
      "fim",
      "cliente",
      "estado",
      "agenda",
      "especialidade",
      "online",
    ])
    .default("inicio"),
  dir: z.enum(["asc", "desc"]).default("asc"),
});
export const consultaHorarios = z.strictObject({
  agendaId: idAgenda,
  convidados: convidados.default([]),
  dia: z.iso.date().optional(),
  horas: z.array(z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)).optional(),
});

export const acaoLinkAgenda = z.enum(["confirmar", "cancelar"]);
export const respostaLinkAgenda = z.strictObject({
  acao: acaoLinkAgenda,
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
});

export const gerarFinanceiroAgenda = z.strictObject({
  contaCaixaId: idAgenda,
  tipoPagamentoId: idAgenda,
  categoriaContaId: idAgenda,
  tipoDocumentoFinanceiroId: idAgenda,
  parceriaLevantamentoId: idAgenda.optional(),
  valor: z.string().regex(/^\d{1,12}(?:\.\d{1,2})?$/),
  vencimento: z.iso.date(),
  quitacao: z.enum(["N", "S", "C"]),
  chequeNumero: z.string().trim().max(30).optional(),
  chequeBancoId: idAgenda.optional(),
});

export const tipoPeriodoAgenda = z.enum(["compromisso", "bloqueio", "excecao"]);
export const periodoAgenda = z.strictObject({
  agendas: convidados.min(1),
  inicio: horario,
  fim: horario,
  observacao: descricao.optional(),
  tipoCompromissoId: idAgenda.optional(),
  convidados: convidados.optional(),
  repeticao: repeticao.optional(),
  confirmar: z.boolean().optional(),
});

const horaCivil = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const cor = z.string().regex(/^#[0-9a-f]{6}$/i);
const nome = z.string().trim().min(1).max(120);
export const cadastroAgenda = z.strictObject({
  nome,
  cor: cor.nullable().optional(),
  profissionalId: idAgenda,
  relacionados: convidados,
  relacionadosComAtendimento: convidados.optional(),
  horarioInicial: horaCivil,
  horarioFinal: z.union([horaCivil, z.literal("24:00")]),
  horarioInicioIntervalo: horaCivil.nullable(),
  horarioFimIntervalo: horaCivil.nullable(),
  duracao: z.number().int().min(5).max(1440),
  dias: z.array(z.number().int().min(0).max(6)),
  procedimentoId: idAgenda.nullable(),
  aceitaAgendamentoOnline: z.boolean(),
  permiteChoqueHorario: z.boolean(),
});
export const cadastroEstadoAgenda = z.strictObject({
  nome,
  cor,
  inicial: z.boolean(),
  final: z.boolean(),
});
export const cadastroTipoCompromisso = z.strictObject({ nome });
