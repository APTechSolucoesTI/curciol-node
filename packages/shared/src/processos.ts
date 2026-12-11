import { z } from "zod";
import { idAgenda as id } from "./agenda.ts";

const pagina = z
  .enum(["10", "20", "30", "50", "100"])
  .transform(Number)
  .default(20);
const texto = z.string().trim().max(255);
const longo = z.string().max(50_000);
const dinheiro = z
  .string()
  .trim()
  .regex(/^\d{1,12}(?:\.\d{1,2})?$/u, "Informe um valor decimal.");
const dia = z.iso.date();
const opcional = id.nullable().optional();
export const idProcessual = id;
const idsLista = z
  .string()
  .transform((valor) => valor.split(","))
  .pipe(z.array(id).min(1).max(100));
export const dadosPaginacaoProcessual = {
  page: z
    .string()
    .regex(/^\d{1,7}$/u)
    .transform(Number)
    .pipe(z.number().min(1))
    .default(1),
  pageSize: pagina,
  q: z.string().trim().max(150).optional(),
};
export const listaProcessosSchema = z.strictObject({
  ...dadosPaginacaoProcessual,
  sort: z
    .enum([
      "numero",
      "tipo",
      "status",
      "area",
      "assunto",
      "responsavel",
      "situacao",
      "clientes",
      "contrapartes",
    ])
    .optional(),
  dir: z.enum(["asc", "desc"]).optional(),
  situacao: z.enum(["pre", "definitivo"]).optional(),
  tipo: id.optional(),
  area: id.optional(),
  assunto: id.optional(),
  status: id.optional(),
  responsavel: id.optional(),
  contraparte: id.optional(),
  numero: dadosPaginacaoProcessual.q,
  clientes: dadosPaginacaoProcessual.q,
  tipos: idsLista.optional(),
  areas: idsLista.optional(),
  assuntos: idsLista.optional(),
  statusIds: idsLista.optional(),
  responsaveis: idsLista.optional(),
  partesContrarias: idsLista.optional(),
});
export const cursorPublicacoesSchema = z
  .string()
  .regex(/^(?:\d{4}-\d{2}-\d{2}|n):[1-9]\d{0,18}$/u)
  .transform((valor, ctx) => {
    const [data, codigo] = valor.split(":");
    const identificador = id.safeParse(codigo);
    if (
      !identificador.success ||
      (data !== "n" && !dia.safeParse(data).success)
    ) {
      ctx.addIssue({ code: "custom", message: "Cursor inválido." });
      return z.NEVER;
    }
    return { data: data === "n" ? null : data, id: BigInt(identificador.data) };
  });
export const listaPublicacoesSchema = z
  .strictObject({
    pageSize: pagina,
    page: dadosPaginacaoProcessual.page.optional(),
    sort: z.enum(["numero", "titulo", "data", "prazo", "etapa", "jornal", "responsavel", "status"]).optional(),
    dir: z.enum(["asc", "desc"]).optional(),
    q: dadosPaginacaoProcessual.q,
    numero: dadosPaginacaoProcessual.q,
    titulo: dadosPaginacaoProcessual.q,
    responsavel: dadosPaginacaoProcessual.q,
    etapas: idsLista.optional(),
    jornais: idsLista.optional(),
    situacoes: z.string().transform((valor) => valor.split(",")).pipe(z.array(z.enum(["concluida", "andamento", "sem-prazo", "nao-tratado", "adicionar"])).min(1).max(5)).optional(),
    cursor: cursorPublicacoesSchema.optional(),
    tratamento: z
      .enum(["nao-tratado", "adicionar", "andamento", "expirados", "a-expirar"])
      .optional(),
    etapa: id.optional(),
    jornal: id.optional(),
    de: dia.optional(),
    ate: dia.optional(),
    prazoDe: dia.optional(),
    prazoAte: dia.optional(),
  })
  .refine(({ de, ate }) => !de || !ate || de <= ate, {
    path: ["ate"],
    message: "A data final deve ser igual ou posterior à inicial.",
  });
export const listaRequisicoesSchema = z.strictObject({
  ...dadosPaginacaoProcessual,
  sort: z.enum(["numero", "cliente", "devedor", "tipo", "status", "data", "valor"]).optional(),
  dir: z.enum(["asc", "desc"]).optional(),
  processoId: id.optional(),
  tipoId: id.optional(),
  statusId: id.optional(),
  numero: dadosPaginacaoProcessual.q,
  cliente: dadosPaginacaoProcessual.q,
  devedor: dadosPaginacaoProcessual.q,
  tipos: idsLista.optional(),
  estados: idsLista.optional(),
  dataDe: dia.optional(),
  dataAte: dia.optional(),
  valor: dinheiro.optional(),
});
export const listaCatalogosSchema = z.strictObject({
  ...dadosPaginacaoProcessual,
  nome: dadosPaginacaoProcessual.q,
  sort: z.literal("nome").optional(),
  dir: z.enum(["asc", "desc"]).optional(),
});

export const processoSchema = z.strictObject({
  tipoProcessoId: id,
  numeroCnjNumero: texto.nullable().optional(),
  numeroOutro: texto.nullable().optional(),
  preProcesso: z.boolean().optional(),
  descricaoPreProcesso: texto.nullable().optional(),
  tribunalId: opcional,
  foroId: opcional,
  comarcaId: opcional,
  varaId: opcional,
  orgaoId: opcional,
  areaId: opcional,
  assuntoId: opcional,
  responsavelId: opcional,
  envolvimentoId: opcional,
  statusProcessualId: opcional,
  dataDistribuicaoProtocolo: dia.nullable().optional(),
  valorCausa: dinheiro.nullable().optional(),
  gratuidadeProcessual: z.boolean().optional(),
  exibirCliente: z.boolean().optional(),
  observacao: longo.nullable().optional(),
  contrapartesIds: z.array(id).max(100).optional(),
  contratosIds: z.array(id).max(100).optional(),
  principalId: id.optional(),
});
export const vinculoSchema = z.strictObject({
  outroId: id,
  papel: z.enum(["principal", "incidente"]),
});
export const vinculoPublicacaoSchema = z.strictObject({
  processoId: id,
  nivel: z.enum(["PROCESSO", "PRINCIPAL"]),
});
export const andamentoSchema = z.strictObject({
  tipoAndamentoId: id,
  titulo: texto.min(1),
  data: dia,
  texto: longo.nullable().optional(),
  publicacaoEtapaId: opcional,
  etapaVerificada: z.boolean().default(false),
});
export const definirPrazoSchema = z.strictObject({
  tipo: z.enum(["prazo", "entrega"]),
  data: dia,
});
export const dataPrazoSchema = z.strictObject({ data: dia });
export const referenciaProcessualSchema = z.strictObject({ id });
export const complementoSchema = z.strictObject({
  complemento: longo.trim().nullable(),
});

const credor = z.strictObject({
  entidadeDevedoraId: id,
  contaIndicadaMle: texto.min(1),
  dataBase: dia,
  dataRequerimento: dia,
  valor: dinheiro,
  obs: longo.nullable().optional(),
});
export const requisicaoSchema = z.strictObject({
  processoId: id,
  tipoId: id,
  clientes: z
    .array(credor.extend({ pessoaId: id }))
    .min(1)
    .max(100),
});
const expedicao = z.strictObject({
  processoFilhoId: id.optional(),
  protocoloDepreNumero: texto.nullable().optional(),
  protocoloDepreData: dia.nullable().optional(),
  numeroOrdem: texto.max(100).nullable().optional(),
  dataDeferimentoExpedicaoRequisitorio: dia.nullable().optional(),
});
const pagamento = z.strictObject({
  id: id.optional(),
  novo: z.boolean().optional(),
  processoFilhoId: id.optional(),
  contaIndicadaMle: texto.nullable().optional(),
  dataDeposito: dia.nullable().optional(),
  dataPedidoMle: dia.nullable().optional(),
  dataDeferimentoMle: dia.nullable().optional(),
  dataBaseSaldo: dia.nullable().optional(),
  possuiSaldo: z.boolean().optional(),
  saldoBruto: dinheiro.nullable().optional(),
  valorBrutoDepositado: dinheiro.nullable().optional(),
  valorMle: dinheiro.nullable().optional(),
  descontoPrevidenciario: dinheiro.nullable().optional(),
  descontoAssistencial: dinheiro.nullable().optional(),
  descontoIrrf: dinheiro.nullable().optional(),
});
export const editarCredorSchema = credor.partial().extend({
  nascimentoAbertura: dia.nullable().optional(),
  expedicao: expedicao.optional(),
  pagamento: pagamento.optional(),
  statusId: id.optional(),
});

export const catalogosProcessuais = {
  tribunais: ["Tribunais", "tribunal"],
  foros: ["Foros", "foro"],
  comarcas: ["Comarcas", "comarca"],
  varas: ["Varas", "vara"],
  orgaos: ["Órgãos", "orgao"],
  envolvimentos: ["Envolvimentos", "envolvimento"],
  "areas-de-processo": ["Áreas de processo", "area"],
  "assuntos-do-processo": ["Assuntos do processo", "assunto"],
  "status-processuais": ["Status processuais", "status_processual"],
  "status-da-requisicao": [
    "Status da Requisição de Pagamento",
    "status_requisicao_pagamento",
  ],
  "tipos-de-andamento": ["Tipos de andamento", "tipo_andamento"],
  "etapas-de-andamentos": ["Etapas de Andamentos", "publicacao_etapa"],
  "prazos-padroes": ["Prazos padrões", "config_busca_prazo"],
  "contagem-de-prazo": ["Contagem de prazo", "config_busca_a_partir"],
  "tipos-de-prazo": ["Tipos de prazo", "tipo_prazo"],
} as const;
export type CatalogoProcessual = keyof typeof catalogosProcessuais;
export function eCatalogoProcessual(
  valor?: string,
): valor is CatalogoProcessual {
  return valor !== undefined && Object.hasOwn(catalogosProcessuais, valor);
}
export function programaCatalogoProcessual(catalogo: CatalogoProcessual) {
  return (
    "configuracoes-processos-" +
    (["prazos-padroes", "contagem-de-prazo", "tipos-de-prazo"].includes(
      catalogo,
    )
      ? "prazos-"
      : "") +
    catalogo
  );
}

const nome = texto.min(1, "Informe o nome.");
const inteiro = z.number().int().min(-10000).max(10000);
const basico = z.strictObject({ nome });
const tipo = basico.extend({ tipoProcessoId: id });
export const schemasCatalogosProcessuais = {
  tribunais: basico,
  foros: basico,
  comarcas: basico,
  varas: basico,
  orgaos: basico,
  envolvimentos: tipo,
  "areas-de-processo": basico,
  "assuntos-do-processo": basico.extend({
    areaId: id,
    descricao: longo.nullable().optional(),
  }),
  "status-processuais": tipo,
  "status-da-requisicao": basico.extend({
    cor: z
      .string()
      .regex(/^#[0-9a-f]{6}$/iu)
      .nullable()
      .optional(),
    codigo: z
      .enum(["CADASTRADO", "RASCUNHO", "DEPOSITADO", "QUITADO"])
      .nullable()
      .optional(),
  }),
  "tipos-de-andamento": basico,
  "etapas-de-andamentos": basico.extend({
    ordemPrioridade: inteiro,
    cor: z.string().regex(/^#[0-9a-f]{6}$/iu),
    descricao: longo.trim().min(1),
    detalhamento: longo.nullable().optional(),
    palavras: z.array(texto.min(1)).min(1).max(100),
    judicial: z.boolean(),
    extrajudicial: z.boolean(),
    ocultaCliente: z.boolean(),
    aberturaExtrajudicial: z.boolean(),
    aberturaJudicial: z.boolean(),
    padrao: z.boolean(),
    padraoPreProcesso: z.boolean(),
  }),
  "prazos-padroes": basico.extend({
    prazo: inteiro,
    tipoPrazoId: id,
    configBuscaAPartirId: id,
    gatilhos: z.array(longo.trim().min(1)).max(100),
  }),
  "contagem-de-prazo": basico.extend({ addDias: inteiro }),
  "tipos-de-prazo": basico.extend({ codigo: z.enum(["UTIL", "CORRIDO"]) }),
};
