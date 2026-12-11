import { exigir, temPermissao } from "@curciol/core/autorizacao";
import type { Contexto, ResolverSessao } from "@curciol/core/contexto";
import {
  alterarStatusContrato,
  criarPreProcessoDoContrato,
  desvincularProcessoDoContrato,
  excluirContrato,
  gerarContrato,
  lerContrato,
  listarContratos,
  opcoesDePagamento,
  salvarContrato,
  vincularProcessoAoContrato,
} from "@curciol/core/contratos";
import {
  abrirDocumentoAvulso,
  abrirDocumentoContrato,
  gerarDocumentosAvulsos,
  gerarDocumentosContrato,
  invalidarDocumentoContrato,
  listarDocumentosAvulsos,
  listarDocumentosContrato,
} from "@curciol/core/contratos/documentos";
import {
  desfazerFinanceiroContrato,
  gerarFinanceiroContrato,
  prepararDesfazerFinanceiroContrato,
  prepararFinanceiroContrato,
  ultimaContaReceberDoContrato,
} from "@curciol/core/contratos/financeiro";
import {
  area,
  assunto,
  contratoPagamentoParcela,
  contratoPessoa,
  contratoProcesso,
  contratoRepasse,
  contratoRepresentante,
  envolvimento,
  modeloDocAplicacao,
  modeloDocTipoAplicacao,
  modeloDocumento,
  pessoa,
  processo,
  tipoProcesso,
  tipoModeloDocumento,
  categoriaConta,
  contaCaixa,
  tipoConta,
  tipoPagamento,
  statusContratoPagamento,
  pessoaRepresentantesLegais,
  tipoPessoa,
} from "@curciol/db/schema";
import { filtroPapelPessoa } from "@curciol/core/pessoas";
import { ErroNegocio } from "@curciol/shared/erros";
import { formatarBR } from "@curciol/shared/datas";
import { and, asc, eq, ilike, inArray, isNull, or } from "drizzle-orm";
import { z } from "zod";
import { camposInvalidos, responder } from "./respostas";
import { rota } from "./rota";
import {
  lerCatalogosContratos,
  opcoesModelosContrato,
  salvarCatalogoContrato,
  salvarVarianteContrato,
} from "./contratos-catalogos";

type Params = { recurso: string; caminho?: string[] };
type Conversor = (word: Buffer) => Promise<Buffer>;
const id = z
  .string()
  .regex(/^[1-9]\d{0,18}$/u)
  .transform(BigInt)
  .refine((valor) => valor <= 9223372036854775807n);
const ids = z.array(id).max(100);
const texto = z.string().trim().max(50_000);
const dinheiro = z.string().trim().max(40);
const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);
const quantidade = z.number().int().min(1).max(2000);
const status = z.enum(["gerado", "assinado", "cancelado"]);
const confirmado = z.strictObject({ confirmado: z.boolean() });
const pagamento = z.strictObject({
  id: id.optional(),
  contratoOpcaoPagamentoId: id,
  valor: dinheiro.nullish(),
  dataPagamento: data.nullish(),
  contratoEventoId: id.nullish(),
  complementoIndexador: z.string().max(255).nullish(),
  unidadeIndexadorId: id.nullish(),
  contratoIndexadorId: id.nullish(),
  numeroParcelas: quantidade.nullish(),
  descritivo: texto.optional(),
  regerarDescritivo: z.boolean().optional(),
});
const repasse = z.strictObject({
  pessoaId: id,
  percentual: dinheiro.nullish(),
});
const baseContrato = z.strictObject({
  objeto: texto.min(1),
  tipoProcessoId: id.nullish(),
  areaId: id.nullish(),
  assuntoId: id.nullish(),
  envolvimentoId: id.nullish(),
  repasses: z.array(repasse).max(100).optional(),
  pagamentos: z.array(pagamento).max(100).optional(),
});
const manual = baseContrato.extend({
  ano: z.number().int().optional(),
  status: status.optional(),
  clientes: z
    .array(z.strictObject({ clienteId: id, percentual: dinheiro.nullish() }))
    .min(1)
    .max(100),
  representantesIds: ids.optional(),
});
const assistente = baseContrato.extend({
  clientesIds: ids.min(1),
  modelosIds: ids.optional(),
  criarPreProcesso: z.boolean().optional(),
});
const documentos = z.strictObject({
  modelosIds: ids.optional(),
  clienteIds: ids.optional(),
  usarRepresentantesIds: ids.optional(),
});
const avulso = z.strictObject({
  modelosIds: ids.min(1),
  clienteIds: ids.min(1),
  objeto: texto.optional(),
  dataValidade: data.nullish(),
});
const financeiro = z.strictObject({
  valor: dinheiro,
  primeiroVencimento: data,
  numeroParcelas: quantidade,
  solidario: z.boolean(),
  descricao: texto.min(1),
  categoriaContaId: id,
  contaCaixaId: id.nullish(),
  tipoPagamentoId: id,
  profissionais: z
    .array(
      z.strictObject({ pessoaId: id, percentual: dinheiro, valor: dinheiro }),
    )
    .max(100),
  quitacao: z
    .strictObject({
      contaCaixaId: id,
      tipoPagamentoId: id,
      dataBaixa: data,
      compensado: z.boolean().optional(),
      caixaDataCompensacao: data.optional(),
      chequeNumero: z.string().max(100).optional(),
      chequeBancoId: id.optional(),
      historico: z.string().max(3000).optional(),
    })
    .optional(),
});
const queryLista = z.strictObject({
  busca: z.string().trim().max(240).optional(),
  buscaParceiro: z.string().trim().max(240).optional(),
  buscaCliente: z.string().trim().max(240).optional(),
  buscaNumero: z.string().trim().max(240).optional(),
  buscaObjeto: z.string().trim().max(240).optional(),
  cadastro: data.optional(),
  clienteId: id.optional(),
  areaId: id.optional(),
  assuntoId: id.optional(),
  areas: z
    .string()
    .transform((s) => s.split(","))
    .pipe(ids.min(1))
    .optional(),
  assuntos: z
    .string()
    .transform((s) => s.split(","))
    .pipe(ids.min(1))
    .optional(),
  pagina: z.coerce.number().int().positive().max(1_000_000).optional(),
  porPagina: z.coerce
    .number()
    .int()
    .refine((n) => [10, 20, 30, 50, 100].includes(n))
    .optional(),
  status: status.optional(),
  estados: z
    .string()
    .transform((s) => s.split(","))
    .pipe(z.array(status).min(1).max(3))
    .optional(),
  ordenacao: z
    .enum([
      "numero",
      "objeto",
      "status",
      "criado",
      "area",
      "assunto",
      "clientes",
      "parceiros",
    ])
    .optional(),
  direcao: z.enum(["asc", "desc"]).optional(),
});
const queryExportacao = queryLista
  .omit({ pagina: true, porPagina: true })
  .extend({ formato: z.enum(["csv", "xlsx", "pdf", "xml"]) });

class EntradaInvalida extends Error {
  constructor(readonly campos: Record<string, string[]>) {
    super("Entrada inválida");
  }
}
function validar<S extends z.ZodType>(schema: S, valor: unknown): z.output<S> {
  const resultado = schema.safeParse(valor);
  if (!resultado.success)
    throw new EntradaInvalida(camposInvalidos(resultado.error));
  return resultado.data;
}
function naoEncontrado(): never {
  throw new ErroNegocio(
    "recurso_nao_encontrado",
    "Recurso não encontrado.",
    404,
  );
}
function identificar(valor?: string) {
  const resultado = id.safeParse(valor);
  return resultado.success ? resultado.data : naoEncontrado();
}
function formato(valor?: string): "pdf" | "docx" {
  if (valor === "pdf" || valor === "docx") return valor;
  return naoEncontrado();
}
async function corpo(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new EntradaInvalida({ _: ["JSON inválido"] });
  }
}

async function detalhar(ctx: Contexto, contratoId: bigint) {
  const registro = await lerContrato(ctx, contratoId);
  const esc = registro.escritorioId;
  const { db } = ctx;
  const [
    clientes,
    representantes,
    repasses,
    pagamentos,
    processos,
    documentos,
  ] = await Promise.all([
    db
      .select({
        clienteId: contratoPessoa.clienteId,
        nome: pessoa.nome,
        percentual: contratoPessoa.percentual,
        tipo: tipoPessoa.sigla,
      })
      .from(contratoPessoa)
      .innerJoin(
        pessoa,
        and(
          eq(pessoa.escritorioId, esc),
          eq(pessoa.id, contratoPessoa.clienteId),
        ),
      )
      .innerJoin(
        tipoPessoa,
        and(
          eq(tipoPessoa.escritorioId, esc),
          eq(tipoPessoa.id, pessoa.tipoPessoaId),
        ),
      )
      .where(
        and(
          eq(contratoPessoa.escritorioId, esc),
          eq(contratoPessoa.contratoId, contratoId),
        ),
      )
      .orderBy(asc(contratoPessoa.id)),
    db
      .select({ id: contratoRepresentante.representanteId, nome: pessoa.nome })
      .from(contratoRepresentante)
      .innerJoin(
        pessoa,
        and(
          eq(pessoa.escritorioId, esc),
          eq(pessoa.id, contratoRepresentante.representanteId),
        ),
      )
      .where(
        and(
          eq(contratoRepresentante.escritorioId, esc),
          eq(contratoRepresentante.contratoId, contratoId),
        ),
      ),
    temPermissao(ctx, "contratos:ver-repasses")
      ? db
          .select({
            pessoaId: contratoRepasse.pessoaId,
            nome: pessoa.nome,
            percentual: contratoRepasse.percentual,
          })
          .from(contratoRepasse)
          .innerJoin(
            pessoa,
            and(
              eq(pessoa.escritorioId, esc),
              eq(pessoa.id, contratoRepasse.pessoaId),
            ),
          )
          .where(
            and(
              eq(contratoRepasse.escritorioId, esc),
              eq(contratoRepasse.contratoId, contratoId),
            ),
          )
          .orderBy(asc(contratoRepasse.id))
      : [],
    db
      .select({
        dados: contratoPagamentoParcela,
        status: statusContratoPagamento.codigo,
      })
      .from(contratoPagamentoParcela)
      .leftJoin(
        statusContratoPagamento,
        and(
          eq(statusContratoPagamento.escritorioId, esc),
          eq(
            statusContratoPagamento.id,
            contratoPagamentoParcela.statusContratoPagamentoId,
          ),
        ),
      )
      .where(
        and(
          eq(contratoPagamentoParcela.escritorioId, esc),
          eq(contratoPagamentoParcela.contratoId, contratoId),
        ),
      )
      .orderBy(asc(contratoPagamentoParcela.id)),
    temPermissao(ctx, "processos:ver")
      ? db
          .select({
            id: processo.id,
            numero: processo.numeroCnjNumero,
            descricao: processo.descricaoPreProcesso,
          })
          .from(contratoProcesso)
          .innerJoin(
            processo,
            and(
              eq(processo.escritorioId, esc),
              eq(processo.id, contratoProcesso.processoId),
            ),
          )
          .where(
            and(
              eq(contratoProcesso.escritorioId, esc),
              eq(contratoProcesso.contratoId, contratoId),
            ),
          )
      : [],
    listarDocumentosContrato(ctx, contratoId),
  ]);
  const principais = clientes.length
    ? await db
        .select({
          cliente: pessoaRepresentantesLegais.pessoaJuridicaId,
          nome: pessoa.nome,
        })
        .from(pessoaRepresentantesLegais)
        .innerJoin(
          pessoa,
          and(
            eq(pessoa.escritorioId, esc),
            eq(pessoa.id, pessoaRepresentantesLegais.representanteId),
            isNull(pessoa.excluidoEm),
          ),
        )
        .where(
          and(
            eq(pessoaRepresentantesLegais.escritorioId, esc),
            eq(pessoaRepresentantesLegais.principal, true),
            inArray(
              pessoaRepresentantesLegais.pessoaJuridicaId,
              clientes.map(({ clienteId }) => clienteId),
            ),
          ),
        )
        .orderBy(asc(pessoaRepresentantesLegais.id))
    : [];
  return {
    ...registro,
    clientes: clientes.map((item) => ({
      ...item,
      representantePrincipal: principais.find(
        (p) => p.cliente === item.clienteId,
      )?.nome,
    })),
    representantes,
    repasses,
    pagamentos: pagamentos.map(({ dados, status }) => ({ ...dados, status })),
    processos,
    documentos,
    contaReceberId:
      temPermissao(ctx, "financeiro.contas_receber:ver") &&
      pagamentos.some(
        ({ status }) => status === "gerado" || status === "gerado_com_saldo",
      )
        ? ((await ultimaContaReceberDoContrato(db, esc, contratoId))?.id ??
          null)
        : null,
  };
}

async function modelosDoUso(ctx: Contexto, aplicacao?: "contrato" | "gerar") {
  const { db } = ctx;
  const esc = BigInt(ctx.escritorioId);
  const query = db
    .selectDistinct({
      id: modeloDocumento.id,
      nome: modeloDocumento.nome,
      tipo: tipoModeloDocumento.nome,
    })
    .from(modeloDocumento)
    .innerJoin(
      tipoModeloDocumento,
      and(
        eq(tipoModeloDocumento.escritorioId, esc),
        eq(tipoModeloDocumento.id, modeloDocumento.tipoModeloDocumentoId),
        isNull(tipoModeloDocumento.excluidoEm),
      ),
    );
  return aplicacao
    ? query
        .innerJoin(
          modeloDocAplicacao,
          and(
            eq(modeloDocAplicacao.escritorioId, esc),
            eq(modeloDocAplicacao.modeloDocumentoId, modeloDocumento.id),
          ),
        )
        .innerJoin(
          modeloDocTipoAplicacao,
          and(
            eq(modeloDocTipoAplicacao.escritorioId, esc),
            eq(modeloDocTipoAplicacao.id, modeloDocAplicacao.tipoAplicacaoId),
            eq(modeloDocTipoAplicacao.codigo, aplicacao),
          ),
        )
        .where(
          and(
            eq(modeloDocumento.escritorioId, esc),
            eq(modeloDocumento.ativo, true),
            isNull(modeloDocumento.excluidoEm),
          ),
        )
        .orderBy(asc(modeloDocumento.nome))
    : query
        .where(
          and(
            eq(modeloDocumento.escritorioId, esc),
            eq(modeloDocumento.ativo, true),
            isNull(modeloDocumento.excluidoEm),
          ),
        )
        .orderBy(asc(modeloDocumento.nome));
}

async function buscarOpcoes(ctx: Contexto, chave?: string, busca = "") {
  const assistente = temPermissao(ctx, "contratos-gerar:criar");
  const avulsos = temPermissao(ctx, "documentos-gerar:ver");
  const { db } = ctx;
  const esc = BigInt(ctx.escritorioId);
  const filtroTexto = "%" + busca.replace(/[\\%_]/gu, "\\$&") + "%";
  if (chave === "escritorio-pessoas") {
    exigir(ctx, "configuracoes-contratos-configuracao:editar");
    return db
      .select({ id: pessoa.id, nome: pessoa.nome })
      .from(pessoa)
      .where(
        and(
          eq(pessoa.escritorioId, esc),
          isNull(pessoa.excluidoEm),
          ilike(pessoa.nome, filtroTexto),
        ),
      )
      .orderBy(asc(pessoa.nome), asc(pessoa.id))
      .limit(30);
  }
  if (
    !assistente &&
    !(avulsos && (chave === "avulsos" || chave === "clientes"))
  )
    exigir(ctx, "contratos:ver");
  if (chave === "avulsos") {
    exigir(ctx, "documentos-gerar:ver");
    return modelosDoUso(ctx);
  }
  if (chave === "modelos")
    return modelosDoUso(ctx, assistente ? "gerar" : "contrato");
  if (chave === "modelos-contrato") {
    exigir(ctx, "contratos:ver");
    return modelosDoUso(ctx, "contrato");
  }
  if (
    chave === "clientes" ||
    chave === "repasses" ||
    chave === "representantes"
  ) {
    const papel =
      chave === "clientes"
        ? filtroPapelPessoa(db, esc, "cliente")
        : chave === "representantes"
          ? filtroPapelPessoa(db, esc, "representante_legal")
          : or(
              filtroPapelPessoa(db, esc, "profissional"),
              filtroPapelPessoa(db, esc, "parceiro"),
            );
    return db
      .select({ id: pessoa.id, nome: pessoa.nome })
      .from(pessoa)
      .where(
        and(
          eq(pessoa.escritorioId, esc),
          isNull(pessoa.excluidoEm),
          papel,
          ilike(pessoa.nome, filtroTexto),
        ),
      )
      .orderBy(asc(pessoa.nome), asc(pessoa.id))
      .limit(30);
  }
  if (chave === "processos") {
    exigir(ctx, "processos:ver");
    return db
      .select({
        id: processo.id,
        numero: processo.numeroCnjNumero,
        descricao: processo.descricaoPreProcesso,
      })
      .from(processo)
      .where(
        and(
          eq(processo.escritorioId, esc),
          or(
            ilike(processo.numeroCnjNumero, filtroTexto),
            ilike(processo.descricaoPreProcesso, filtroTexto),
          ),
        ),
      )
      .orderBy(asc(processo.id))
      .limit(30);
  }
  if (chave === "financeiro") {
    exigir(ctx, "contratos:gerar-financeiro");
    const [categorias, caixas, tipos] = await Promise.all([
      db
        .select({ id: categoriaConta.id, nome: categoriaConta.nome })
        .from(categoriaConta)
        .innerJoin(
          tipoConta,
          and(
            eq(tipoConta.escritorioId, esc),
            eq(tipoConta.id, categoriaConta.tipoContaId),
            inArray(tipoConta.codigo, ["receber", "ambos"]),
            isNull(tipoConta.excluidoEm),
          ),
        )
        .where(
          and(
            eq(categoriaConta.escritorioId, esc),
            isNull(categoriaConta.excluidoEm),
          ),
        )
        .orderBy(asc(categoriaConta.nome)),
      db
        .select({ id: contaCaixa.id, nome: contaCaixa.nome })
        .from(contaCaixa)
        .where(
          and(
            eq(contaCaixa.escritorioId, esc),
            eq(contaCaixa.ativo, true),
            isNull(contaCaixa.excluidoEm),
          ),
        )
        .orderBy(asc(contaCaixa.nome)),
      db
        .select({ id: tipoPagamento.id, nome: tipoPagamento.nome })
        .from(tipoPagamento)
        .where(
          and(
            eq(tipoPagamento.escritorioId, esc),
            isNull(tipoPagamento.excluidoEm),
          ),
        )
        .orderBy(asc(tipoPagamento.nome)),
    ]);
    return { categorias, caixas, tipos };
  }
  if (chave) return naoEncontrado();
  const [tipos, areas, assuntos, envolvimentos, pagamentos] = await Promise.all(
    [
      db
        .select({ id: tipoProcesso.id, nome: tipoProcesso.nome })
        .from(tipoProcesso)
        .where(
          and(
            eq(tipoProcesso.escritorioId, esc),
            isNull(tipoProcesso.excluidoEm),
          ),
        )
        .orderBy(asc(tipoProcesso.nome)),
      db
        .select({ id: area.id, nome: area.nome })
        .from(area)
        .where(and(eq(area.escritorioId, esc), isNull(area.excluidoEm)))
        .orderBy(asc(area.nome)),
      db
        .select({ id: assunto.id, nome: assunto.nome, areaId: assunto.areaId })
        .from(assunto)
        .where(and(eq(assunto.escritorioId, esc), isNull(assunto.excluidoEm)))
        .orderBy(asc(assunto.nome)),
      db
        .select({
          id: envolvimento.id,
          nome: envolvimento.nome,
          tipoProcessoId: envolvimento.tipoProcessoId,
        })
        .from(envolvimento)
        .where(
          and(
            eq(envolvimento.escritorioId, esc),
            isNull(envolvimento.excluidoEm),
          ),
        )
        .orderBy(asc(envolvimento.nome)),
      opcoesDePagamento(ctx),
    ],
  );
  return { tipos, areas, assuntos, envolvimentos, ...pagamentos };
}

async function exportarContratos(ctx: Contexto, request: Request) {
  exigir(ctx, "contratos:exportar");
  const { formato, ...filtros } = validar(
    queryExportacao,
    Object.fromEntries(new URL(request.url).searchParams),
  );
  const repasses = temPermissao(ctx, "contratos:ver-repasses");
  const colunas = [
    "Número",
    "Clientes",
    "Assunto",
    "Objeto",
    "Status",
    "Cadastro",
  ];
  const larguras: (number | "*")[] = [76, "*", 100, "*", 76, 72];
  if (repasses) {
    colunas.push("Parceiros");
    larguras.push("*");
  }
  const linhas: string[][] = [];
  for (let pagina = 1; ; pagina++) {
    const { items, total } = await listarContratos(ctx, {
      ...filtros,
      pagina,
      porPagina: 100,
    });
    for (const item of items) {
      const linha = [
        item.numero,
        item.clientesNomes.join(", "),
        item.assuntoNome ?? "",
        item.objeto,
        item.statusNome ?? "",
        formatarBR(item.criadoEm),
      ];
      if (repasses) linha.push(item.parceirosNomes.join(", "));
      linhas.push(linha);
    }
    if (request.signal.aborted || !items.length || pagina * 100 >= total) break;
  }
  request.signal.throwIfAborted();
  const { relatorioTabela } = await import("@curciol/documents/tabela");
  return relatorioTabela(
    formato,
    { titulo: "Contratos", nome: "contratos", colunas, larguras },
    linhas,
  );
}

async function ler(ctx: Contexto, params: Params, request: Request) {
  const [a, b, c, d, resto] = params.caminho ?? [];
  if (resto) return naoEncontrado();
  if (params.recurso === "exportacao" && !a)
    return exportarContratos(ctx, request);
  if (
    params.recurso === "catalogos" &&
    a === "modelos-de-documento" &&
    b === "opcoes" &&
    !c
  )
    return opcoesModelosContrato(ctx);
  if (params.recurso === "catalogos" && a && !c)
    return lerCatalogosContratos(ctx, a, b ? identificar(b) : undefined);
  if (params.recurso === "opcoes" && !b) {
    const q = validar(
      z.strictObject({ busca: z.string().trim().max(240).optional() }),
      Object.fromEntries(new URL(request.url).searchParams),
    );
    return buscarOpcoes(ctx, a, q.busca);
  }
  if (params.recurso === "avulsos") {
    if (!a) return listarDocumentosAvulsos(ctx);
    if (b && !c) return abrirDocumentoAvulso(ctx, identificar(a), formato(b));
  }
  if (params.recurso === "registro") {
    if (!a)
      return listarContratos(
        ctx,
        validar(
          queryLista,
          Object.fromEntries(new URL(request.url).searchParams),
        ),
      );
    const contratoId = identificar(a);
    if (!b) return detalhar(ctx, contratoId);
    if (b === "documentos-assistente" && c && d)
      return abrirDocumentoContrato(
        ctx,
        contratoId,
        identificar(c),
        formato(d),
        "assistente",
      );
    if (b === "documentos" && c && d)
      return abrirDocumentoContrato(
        ctx,
        contratoId,
        identificar(c),
        formato(d),
      );
    if (b === "pagamentos" && c) {
      if (d === "gerar")
        return prepararFinanceiroContrato(ctx, contratoId, identificar(c));
      if (d === "desfazer")
        return prepararDesfazerFinanceiroContrato(
          ctx,
          contratoId,
          identificar(c),
        );
    }
  }
  return naoEncontrado();
}

async function gravar(
  ctx: Contexto,
  params: Params,
  request: Request,
  converter?: Conversor,
) {
  const [a, b, c, d, resto] = params.caminho ?? [];
  if (resto) return naoEncontrado();
  if (params.recurso === "catalogos" && a && !d) {
    if (a === "modelos-de-documento" && b && c && c !== "inativar")
      return salvarVarianteContrato(ctx, identificar(b), c, request);
    if (!c || c === "inativar")
      return salvarCatalogoContrato(
        ctx,
        a,
        await corpo(request),
        b ? identificar(b) : undefined,
        c === "inativar",
      );
  }
  if (params.recurso === "avulsos" && !a)
    return gerarDocumentosAvulsos(
      ctx,
      { ...validar(avulso, await corpo(request)), signal: request.signal },
      converter,
    );
  if (params.recurso !== "registro") return naoEncontrado();
  const dados = await corpo(request);
  if (!a) {
    const entrada = validar(manual, dados);
    if (entrada.repasses) exigir(ctx, "contratos:ver-repasses");
    return salvarContrato(ctx, entrada);
  }
  if (a === "gerar" && !b) {
    const { modelosIds, criarPreProcesso, ...entrada } = validar(
      assistente,
      dados,
    );
    if (entrada.repasses) exigir(ctx, "contratos:ver-repasses");
    const contrato = await gerarContrato(ctx, entrada);
    const [docs, processo] = await Promise.allSettled([
      modelosIds?.length
        ? gerarDocumentosContrato(
            ctx,
            contrato.id,
            { modelosIds, origem: "assistente", signal: request.signal },
            converter,
          )
        : undefined,
      criarPreProcesso
        ? criarPreProcessoDoContrato(ctx, contrato.id)
        : undefined,
    ]);
    const mensagem = (
      resultado: PromiseSettledResult<unknown>,
      padrao: string,
    ) =>
      resultado.status === "rejected"
        ? resultado.reason instanceof ErroNegocio
          ? resultado.reason.message
          : padrao
        : undefined;
    return {
      ...contrato,
      documentos: docs.status === "fulfilled" ? docs.value : undefined,
      processo: processo.status === "fulfilled" ? processo.value : undefined,
      pendenciaDocumentos: mensagem(
        docs,
        "A conversão falhou. Tente gerar os documentos novamente.",
      ),
      pendenciaProcesso: mensagem(
        processo,
        "Crie o pré-processo pela ficha do contrato.",
      ),
    };
  }
  const contratoId = identificar(a);
  if (!b) {
    const entrada = validar(manual, dados);
    if (entrada.repasses) exigir(ctx, "contratos:ver-repasses");
    return salvarContrato(ctx, { ...entrada, id: contratoId });
  }
  if (b === "documentos-assistente" && !c) {
    const { modelosIds } = validar(
      z.strictObject({ modelosIds: ids.min(1) }),
      dados,
    );
    return gerarDocumentosContrato(
      ctx,
      contratoId,
      { modelosIds, origem: "assistente", signal: request.signal },
      converter,
    );
  }
  if (b === "status" && !c)
    return alterarStatusContrato(
      ctx,
      contratoId,
      validar(z.strictObject({ status }), dados).status,
    );
  if (b === "excluir" && !c)
    return excluirContrato(
      ctx,
      contratoId,
      validar(confirmado, dados).confirmado,
    );
  if (b === "pre-processo" && !c)
    return criarPreProcessoDoContrato(ctx, contratoId);
  if (b === "vincular" && !c) {
    exigir(ctx, "processos:ver");
    return vincularProcessoAoContrato(
      ctx,
      contratoId,
      validar(z.strictObject({ processoId: id }), dados).processoId,
    );
  }
  if (b === "desvincular" && c && !d)
    return desvincularProcessoDoContrato(
      ctx,
      contratoId,
      identificar(c),
      validar(confirmado, dados).confirmado,
    );
  if (b === "documentos" && !c)
    return gerarDocumentosContrato(
      ctx,
      contratoId,
      { ...validar(documentos, dados), signal: request.signal },
      converter,
    );
  if (b === "documentos" && c && d === "invalidar")
    return invalidarDocumentoContrato(ctx, contratoId, identificar(c));
  if (b === "pagamentos" && c) {
    const pg = identificar(c);
    if (d === "gerar")
      return gerarFinanceiroContrato(
        ctx,
        contratoId,
        pg,
        validar(financeiro, dados),
      );
    if (d === "desfazer")
      return desfazerFinanceiroContrato(
        ctx,
        contratoId,
        pg,
        validar(confirmado, dados).confirmado,
      );
  }
  return naoEncontrado();
}

export function criarApiContratos(
  resolverSessao?: ResolverSessao,
  converter?: Conversor,
) {
  const executar = (
    tratar: (
      ctx: Contexto,
      params: Params,
      request: Request,
    ) => Promise<unknown>,
  ) =>
    rota<undefined, Params>(
      { permissao: null, resolverSessao },
      async (ctx, _, request, chamada) => {
        if (!chamada) return naoEncontrado();
        try {
          return await tratar(ctx, await chamada.params, request);
        } catch (erro) {
          if (erro instanceof EntradaInvalida)
            return responder(
              {
                erro: {
                  codigo: "entrada_invalida",
                  mensagem: erro.message,
                  campos: erro.campos,
                },
              },
              ctx.requestId,
              400,
            );
          throw erro;
        }
      },
    );
  return {
    GET: executar(ler),
    POST: executar((ctx, params, request) =>
      gravar(ctx, params, request, converter),
    ),
  };
}
