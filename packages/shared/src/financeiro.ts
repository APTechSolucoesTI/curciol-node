import { z } from "zod";
import { idPessoa } from "./pessoas.ts";

export const programasFinanceiros = {
  "contas-a-receber": "financeiro.contas_receber",
  "contas-a-pagar": "financeiro.contas_pagar",
  extrato: "financeiro.extrato",
  "contas-caixa": "financeiro.contas_caixa",
  "fluxo-de-caixa": "financeiro.fluxo",
  lotes: "financeiro.extrato",
  "dashboard-contas-caixa": "dashboard.contas_caixa",
  "dashboard-contas-a-receber": "dashboard.contas_receber",
  "dashboard-contas-a-pagar": "dashboard.contas_pagar",
  "dashboard-contas-recebidas": "dashboard.contas_recebidas",
  "dashboard-contas-pagas": "dashboard.contas_pagas",
  bancos: "financeiro.bancos",
  "categorias-de-conta": "financeiro.categorias",
  "tipos-de-pagamento": "financeiro.tipos_pagamento",
  "documentos-financeiros": "financeiro.documentos",
  "beneficiarios-do-credito": "financeiro.beneficiarios",
  configuracao: "financeiro.configuracao",
} as const;

export const catalogosFinanceiros = [
  "bancos",
  "categorias-de-conta",
  "tipos-de-pagamento",
  "documentos-financeiros",
  "beneficiarios-do-credito",
] as const;
export type CatalogoFinanceiro = (typeof catalogosFinanceiros)[number];
export type RecursoFinanceiro = keyof typeof programasFinanceiros;
export function recursoFinanceiro(valor: unknown): valor is RecursoFinanceiro {
  return (
    typeof valor === "string" && Object.hasOwn(programasFinanceiros, valor)
  );
}
export function catalogoFinanceiro(
  valor: RecursoFinanceiro,
): valor is CatalogoFinanceiro {
  return (catalogosFinanceiros as readonly RecursoFinanceiro[]).includes(valor);
}

export const tipoContaFinanceira = z.enum(["receber", "pagar"]);
export const idFin = idPessoa.transform(BigInt);
const ids = z.array(idFin).min(1).max(1000);
const idsConsulta = z
  .union([idFin, z.array(idFin).max(100)])
  .transform((v) => [...new Set(Array.isArray(v) ? v : [v])]);
export const dataFin = z.iso.date();
export const moedaFin = z
  .string()
  .regex(/^-?\d{1,12}(?:\.\d{1,2})?$/, "Informe um valor monetário válido.");
export const motivoFinanceiro = z
  .string()
  .trim()
  .min(1, "Informe o motivo.")
  .max(300);
export const historicoFinanceiro = z.string().trim().max(3000);
export const periodoFinanceiro = z.strictObject({
  inicio: dataFin,
  fim: dataFin,
});
const valor = { valor: moedaFin, vencimento: dataFin, tipoPagamentoId: idFin };
const quantidade = z.number().int().min(1).max(1200);
export const planoFinanceiro = z.discriminatedUnion("forma", [
  z.strictObject({
    forma: z.literal("simples"),
    ...valor,
    repetirAteFimDoAno: z.boolean().optional(),
  }),
  z.strictObject({
    forma: z.literal("parcelada"),
    total: moedaFin,
    quantidade,
    vencimento: dataFin.optional(),
    tipoPagamentoId: idFin.optional(),
  }),
  z.strictObject({ forma: z.literal("recorrente"), ...valor, quantidade }),
]);
const percent = z
  .string()
  .regex(/^\d{1,3}(?:\.\d{1,8})?$/)
  .refine((v) => Number(v) <= 100, "O percentual deve estar entre 0 e 100.");
const profissionais = z
  .array(
    z.strictObject({ pessoaId: idFin, percentual: percent, valor: moedaFin }),
  )
  .max(200);
const descricao = z.string().trim().min(1).max(3000);
const editaveis = {
  descricao,
  categoriaContaId: idFin,
  contaCaixaId: idFin.nullable().optional(),
  plano: planoFinanceiro,
  profissionais: profissionais.optional(),
};
export const novaContaFinanceira = z.strictObject({
  ...editaveis,
  pessoaId: idFin,
  tipo: tipoContaFinanceira,
  tipoDocumentoFinanceiroId: idFin.optional(),
  numeroDocumento: z.string().trim().min(1).max(255).optional(),
});
export const editarContaFinanceira = z.strictObject(editaveis).partial();
export const editarParcelasFinanceiras = z.strictObject({
  parcelas: z
    .array(z.strictObject({ id: idFin.optional(), ...valor }))
    .min(1)
    .max(1200),
});
export const vencimentoFinanceiro = z.strictObject({
  parcelaId: idFin,
  vencimento: dataFin,
});
export const cancelarFinanceiro = z.strictObject({ motivo: motivoFinanceiro });
export const estornoFinanceiro = z.strictObject({
  parcelaId: idFin,
  movimentoId: idFin.optional(),
  motivo: motivoFinanceiro,
});
const dadosBaixa = {
  contaCaixaId: idFin,
  tipoPagamentoId: idFin,
  dataBaixa: dataFin,
  compensado: z.boolean().optional(),
  historico: historicoFinanceiro.optional(),
};
const dadosBaixaIndividual = {
  ...dadosBaixa,
  parcelaId: idFin,
  caixaDataCompensacao: dataFin.optional(),
  chequeNumero: z.string().trim().min(1).max(100).optional(),
  chequeBancoId: idFin.optional(),
  desconto: moedaFin.optional(),
  tokenConfirmacao: z
    .string()
    .regex(/^[A-Za-z0-9_-]{43}$/)
    .optional(),
  distribuicao: z
    .discriminatedUnion("modo", [
      z.strictObject({ modo: z.literal("proporcional") }),
      z.strictObject({ modo: z.literal("profissional"), pessoaId: idFin }),
    ])
    .optional(),
};
export const quitarFinanceiro = z.strictObject({
  ...dadosBaixaIndividual,
  acrescimo: moedaFin.optional(),
});
export const quitarParcialFinanceiro = z.strictObject({
  ...dadosBaixaIndividual,
  valor: moedaFin,
});
export const previaLoteFinanceiro = z.strictObject({ contasIds: ids });
export const quitarLoteFinanceiro = z.strictObject({
  ...dadosBaixa,
  contasIds: ids,
});
export const compensarLoteFinanceiro = z.strictObject({
  contasIds: ids,
  data: dataFin,
});
export const desfazerLoteFinanceiro = z.strictObject({
  loteId: idFin,
  motivo: motivoFinanceiro,
});
const camposMovimento = {
  valor: moedaFin,
  historico: historicoFinanceiro.optional(),
  categoriaContaId: idFin.nullable().optional(),
  dataPrevisaoCompensacao: dataFin.nullable().optional(),
  dataCompensacao: dataFin.nullable().optional(),
};
export const novoMovimentoFinanceiro = z.discriminatedUnion("tipo", [
  z.strictObject({
    ...camposMovimento,
    tipo: z.literal("entrada"),
    contaCaixaId: idFin,
  }),
  z.strictObject({
    ...camposMovimento,
    tipo: z.literal("saida"),
    contaCaixaId: idFin,
  }),
  z.strictObject({
    ...camposMovimento,
    tipo: z.literal("transferencia"),
    contaCaixaId: idFin,
    destinoId: idFin,
  }),
]);
export const editarMovimentoFinanceiro = z.strictObject(camposMovimento);
export const compensarFinanceiro = z.strictObject({ ids, data: dataFin });
export const descompensarFinanceiro = z.strictObject({
  ids,
  motivo: motivoFinanceiro,
});

const nome = z.string().trim().min(1).max(255);
const codigo = z.string().trim().min(1).max(24);
export const contaCaixaFinanceira = z.strictObject({
  nome,
  tipoContaCaixaId: idFin,
  dtInicial: dataFin,
  saldoInicial: moedaFin,
  ativo: z.boolean().optional(),
  bancoId: idFin.nullable().optional(),
  codigoAgencia: z.string().trim().max(10).nullable().optional(),
  codigoConta: z.string().trim().max(30).nullable().optional(),
  descricaoAgencia: z.string().trim().max(255).nullable().optional(),
});
export const schemasCatalogoFinanceiro = {
  bancos: z.strictObject({ nome, codigo: codigo.max(10) }),
  "categorias-de-conta": z.strictObject({
    nome,
    codigo: codigo.nullable().optional(),
    tipoContaId: idFin,
  }),
  "tipos-de-pagamento": z.strictObject({
    nome,
    codigo,
    ativo: z.boolean().optional(),
  }),
  "documentos-financeiros": z.strictObject({
    nome,
    codigo: codigo.max(4),
    tipoContaId: idFin,
    padraoId: idFin,
    geraCodigo: z.boolean().optional(),
  }),
  "beneficiarios-do-credito": z.strictObject({
    nome: nome.max(120),
    regra: z.enum([
      "CLIENTE_E_HONORARIOS",
      "SOMENTE_HONORARIOS",
      "SOMENTE_CLIENTE",
    ]),
    ativo: z.boolean().optional(),
  }),
};
export const configuracaoFinanceiraSchema = z.strictObject({
  pctNfPadrao: percent,
  repasseVencimentoTipo: z.enum(["DIAS", "ULTIMO_DIA_MES"]),
  repasseDiasVencimento: z.number().int().min(0).max(999),
  repasseCategoriaContaId: idFin.nullable(),
  repasseTipoDocumentoId: idFin.nullable(),
});
const queryInteiro = z
  .string()
  .regex(/^\d{1,8}$/)
  .transform(Number);
export const financeiroPaginacao = z.strictObject({
  page: queryInteiro.pipe(z.number().int().min(1)).default(1),
  pageSize: queryInteiro.pipe(z.literal([10, 20, 30, 50, 100])).default(20),
  q: z.string().trim().max(120).optional(),
  sort: z
    .enum([
      "id",
      "descricao",
      "pessoa",
      "nome",
      "totalConta",
      "vencimento",
      "data",
      "saldo",
      "saldoNaoCompensado",
      "ativo",
      "codigo",
      "categoria",
      "situacao",
      "caixa",
      "tipo",
      "tipoPagamento",
      "entrada",
      "saida",
      "processo",
      "requisicao",
    ])
    .optional(),
  dir: z.enum(["asc", "desc"]).optional(),
});
export const filtrosCatalogoFinanceiro = financeiroPaginacao.extend({
  nome: financeiroPaginacao.shape.q,
  codigo: financeiroPaginacao.shape.q,
  saldo: moedaFin.optional(),
  saldoNaoCompensado: moedaFin.optional(),
  ativo: z.enum(["sim", "nao"]).optional(),
});
const situacaoConta = z.enum([
  "aberta",
  "quitada",
  "cancelada",
  "vencida",
  "a_vencer",
]);
const situacaoExtrato = z.enum(["compensado", "pendente", "estornado"]);
const filtroTexto = financeiroPaginacao.shape.q;
export const filtrosContasFinanceiras = financeiroPaginacao.extend({
  status: z
    .enum(["aberta", "quitada", "cancelada", "vencida", "a_vencer"])
    .optional(),
  estados: z
    .union([situacaoConta, z.array(situacaoConta).max(5)])
    .transform((v) => [v].flat())
    .optional(),
  inicio: dataFin.optional(),
  fim: dataFin.optional(),
  codigo: idFin.optional(),
  descricao: filtroTexto,
  pessoa: filtroTexto,
  total: moedaFin.optional(),
  pessoaId: idFin.optional(),
  pessoas: idsConsulta.optional(),
  categoriaId: idFin.optional(),
  categorias: idsConsulta.optional(),
  requisicaoId: idFin.optional(),
  processoId: idFin.optional(),
  caixaId: idFin.optional(),
  caixas: idsConsulta.optional(),
});
export const filtrosExtratoFinanceiro = financeiroPaginacao.extend({
  inicio: dataFin.optional(),
  fim: dataFin.optional(),
  historico: filtroTexto,
  porData: z
    .enum(["compensacao", "lancamento", "previsao"])
    .default("compensacao"),
  situacao: situacaoExtrato.optional(),
  estados: z
    .union([situacaoExtrato, z.array(situacaoExtrato).max(3)])
    .transform((v) => [v].flat())
    .optional(),
  caixaId: idsConsulta.optional(),
  tipoId: idsConsulta.optional(),
  pagamentoIds: idsConsulta.optional(),
  entrada: moedaFin.optional(),
  saida: moedaFin.optional(),
  pessoaId: idFin.optional(),
  pessoas: idsConsulta.optional(),
  processoId: idFin.optional(),
});
export type FiltrosContasFinanceiras = z.output<
  typeof filtrosContasFinanceiras
>;
export type FiltrosExtratoFinanceiro = z.output<
  typeof filtrosExtratoFinanceiro
>;
export type ConfiguracaoFinanceira = z.output<
  typeof configuracaoFinanceiraSchema
>;
