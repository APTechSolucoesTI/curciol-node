import {
  desquitarLevantamento,
  desfazerLevantamento,
  gerarLevantamento,
  lerContextoLevantamento,
  simularLevantamento,
} from "@curciol/core/levantamentos";
import {
  excluirParceria,
  lerParceria,
  listarParcerias,
  salvarParceria,
} from "@curciol/core/levantamentos/parcerias";
import { gerarPrestacaoContas } from "@curciol/core/levantamentos/prestacao-contas";
import {
  gerarRelatorioRepasses,
  dadosRelatorioRepasses,
  lerRepasse,
  listarRepasses,
  opcoesRepasses,
  pessoaVisivelNosRepasses,
} from "@curciol/core/levantamentos/repasses";
import { temPermissao } from "@curciol/core/autorizacao";
import type { Contexto, ResolverSessao } from "@curciol/core/contexto";
import {
  beneficiarioCredito,
  categoriaConta,
  conta,
  contaCaixa,
  financeiroConfiguracao,
  levantamentoFinanceiroRepasse,
  parceriaLevantamento,
  pessoa,
  tipoConta,
  tipoDocumentoFinanceiro,
  tipoPagamento,
} from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { normalizarMoedaTexto } from "@curciol/shared/money";
import { and, asc, eq, ilike, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { relatorioTabela } from "@curciol/documents/tabela";
import { paginacao, rota } from "./rota";

type Params = { recurso: string; caminho?: string[] };
type Chamada = { params: Promise<Params> };
type Metodo = "GET" | "POST";
const id = z
  .string()
  .regex(/^[1-9]\d{0,18}$/u)
  .transform(BigInt)
  .refine((valor) => valor <= 9223372036854775807n);
const data = z.iso.date();
const moeda = z
  .string()
  .trim()
  .max(30)
  .transform((valor, ctx) => {
    const normalizado = normalizarMoedaTexto(valor);
    if (normalizado !== null) return normalizado;
    ctx.addIssue({
      code: "custom",
      message: "Informe um valor monetário válido.",
    });
    return z.NEVER;
  });
const percentual = z
  .string()
  .trim()
  .regex(/^\d{1,3}(?:[.,]\d{1,8})?$/u)
  .transform((v) => v.replace(",", "."));
const simular = z.strictObject({
  contratoId: id.nullish(),
  parceriaId: id.nullish(),
  beneficiarioCreditoId: id,
  valorLevantado: moeda,
  dataLevantamento: data,
  pctHonorarios: percentual.nullish(),
  pctNf: percentual,
  dataDistribuicao: data.nullish(),
  descontoPrevidenciario: moeda.nullish(),
  descontoAssistencial: moeda.nullish(),
  descontoIrrf: moeda.nullish(),
});
const gerar = simular.extend({
  contaCaixaId: id,
  compensado: z.boolean(),
  categoriaContaId: id,
  tipoDocumentoFinanceiroId: id,
  tipoPagamentoId: id,
  clienteVencimento: data.nullish(),
  clienteCategoriaContaId: id.optional(),
  clienteTipoDocumentoFinanceiroId: id.optional(),
});
const parceria = z.strictObject({
  nome: z.string().trim().min(1).max(120),
  tipo: z.enum(["FIXA", "TEMPORAL"]),
  marco1: data.nullish(),
  marco2: data.nullish(),
  ativo: z.boolean().optional(),
  participantes: z
    .array(
      z.strictObject({
        pessoaId: id.nullish(),
        nivel: z.enum(["FIXO", "MARCO1", "MARCO2", "MARCO12"]).nullish(),
        percentual: percentual.nullish(),
        percentualAntes: percentual.nullish(),
        percentualEntre: percentual.nullish(),
        percentualDepois: percentual.nullish(),
        recebeResiduo: z.boolean().optional(),
      }),
    )
    .max(100),
});
const pesquisaParcerias = paginacao(
  z.object({
    tipo: z.enum(["FIXA", "TEMPORAL"]).optional(),
    nome: z.string().trim().max(120).optional(),
    ativo: z.enum(["sim", "nao"]).optional(),
    participantes: z.string().regex(/^\d{1,9}$/u).transform(Number).optional(),
  }),
  ["id", "nome", "tipo", "ativo", "participantes"],
);
const pesquisaRepasses = paginacao(
  z.object({
    pessoaId: id.optional(),
    contratoId: id.optional(),
    processoId: id.optional(),
    situacao: z.enum(["a_pagar", "pago"]).optional(),
    periodo: z.enum(["recebimento", "vencimento", "pagamento"]).optional(),
    de: data.optional(),
    ate: data.optional(),
    origem: z.string().trim().max(200).optional(),
    pessoaNome: z.string().trim().max(200).optional(),
    recebimentoDe: data.optional(),
    recebimentoAte: data.optional(),
    vencimentoDe: data.optional(),
    vencimentoAte: data.optional(),
    pagamentoDe: data.optional(),
    pagamentoAte: data.optional(),
    valor: moeda.optional(),
  }),
  [
    "pessoaNome",
    "recebimento",
    "vencimento",
    "pagamento",
    "valor",
    "origem",
    "processo",
    "contrato",
    "situacao",
    "dataPagamento",
  ],
);
const confirmado = z.strictObject({ confirmado: z.literal(true) });
const motivo = z.strictObject({ motivo: z.string().trim().min(1).max(500) });

function desconhecido(): never {
  throw new ErroNegocio(
    "recurso_nao_encontrado",
    "Recurso não encontrado.",
    404,
  );
}

function identificar(valor?: string) {
  const resultado = id.safeParse(valor);
  return resultado.success ? resultado.data : desconhecido();
}

async function opcoesDeLevantamento(ctx: Contexto) {
  const esc = BigInt(ctx.escritorioId);
  const [
    beneficiarios,
    caixas,
    categorias,
    documentos,
    pagamentos,
    parcerias,
    [config],
  ] = await Promise.all([
    ctx.db
      .select({
        id: beneficiarioCredito.id,
        nome: beneficiarioCredito.nome,
        regra: beneficiarioCredito.regra,
      })
      .from(beneficiarioCredito)
      .where(
        and(
          eq(beneficiarioCredito.escritorioId, esc),
          eq(beneficiarioCredito.ativo, true),
          isNull(beneficiarioCredito.excluidoEm),
        ),
      )
      .orderBy(asc(beneficiarioCredito.nome)),
    ctx.db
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
    ctx.db
      .select({
        id: categoriaConta.id,
        nome: categoriaConta.nome,
        tipo: tipoConta.codigo,
      })
      .from(categoriaConta)
      .innerJoin(
        tipoConta,
        and(
          eq(tipoConta.escritorioId, esc),
          eq(tipoConta.id, categoriaConta.tipoContaId),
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
    ctx.db
      .select({
        id: tipoDocumentoFinanceiro.id,
        nome: tipoDocumentoFinanceiro.nome,
        tipo: tipoConta.codigo,
      })
      .from(tipoDocumentoFinanceiro)
      .innerJoin(
        tipoConta,
        and(
          eq(tipoConta.escritorioId, esc),
          eq(tipoConta.id, tipoDocumentoFinanceiro.tipoContaId),
          isNull(tipoConta.excluidoEm),
        ),
      )
      .where(
        and(
          eq(tipoDocumentoFinanceiro.escritorioId, esc),
          isNull(tipoDocumentoFinanceiro.excluidoEm),
        ),
      )
      .orderBy(asc(tipoDocumentoFinanceiro.nome)),
    ctx.db
      .select({ id: tipoPagamento.id, nome: tipoPagamento.nome })
      .from(tipoPagamento)
      .where(
        and(
          eq(tipoPagamento.escritorioId, esc),
          isNull(tipoPagamento.excluidoEm),
        ),
      )
      .orderBy(asc(tipoPagamento.nome)),
    ctx.db
      .select({
        id: parceriaLevantamento.id,
        nome: parceriaLevantamento.nome,
        tipo: parceriaLevantamento.tipo,
      })
      .from(parceriaLevantamento)
      .where(
        and(
          eq(parceriaLevantamento.escritorioId, esc),
          eq(parceriaLevantamento.ativo, true),
          isNull(parceriaLevantamento.excluidoEm),
        ),
      )
      .orderBy(asc(parceriaLevantamento.nome)),
    ctx.db
      .select({ pctNfPadrao: financeiroConfiguracao.pctNfPadrao })
      .from(financeiroConfiguracao)
      .where(eq(financeiroConfiguracao.escritorioId, esc)),
  ]);
  return {
    beneficiarios,
    caixas,
    categorias,
    documentos,
    pagamentos,
    parcerias,
    pctNf: config?.pctNfPadrao ?? "16",
  };
}

async function carregarPagamento(
  ctx: Contexto,
  registro: string,
  contratoId?: bigint,
  somenteFicha = false,
) {
  const atual = await lerContextoLevantamento(
    ctx,
    identificar(registro),
    contratoId,
  );
  if (somenteFicha && !atual.financeiro) return desconhecido();
  const podeGerar =
    temPermissao(ctx, "levantamentos:gerar") &&
    Boolean(
      ctx.usuario.isAdmin || ctx.usuario.isSocio || ctx.usuario.isFinanceiro,
    );
  const t = levantamentoFinanceiroRepasse;
  const escritorioId = BigInt(ctx.escritorioId);
  const verRepasses = Boolean(
    atual.financeiro && temPermissao(ctx, "repasses:ver"),
  );
  const pessoaVisivel = verRepasses
    ? await pessoaVisivelNosRepasses(ctx)
    : null;
  const idsContas = [
    atual.financeiro?.contaReceberId,
    atual.financeiro?.contaPagarId,
  ].filter((id): id is bigint => id != null);
  const [opcoes, repasses, contasRepasse, contas] = await Promise.all([
    podeGerar && atual.elegivel && !atual.financeiro
      ? opcoesDeLevantamento(ctx)
      : null,
    atual.financeiro && pessoaVisivel !== null
      ? ctx.db
          .select({
            id: t.id,
            pessoa: pessoa.nome,
            percentual: t.percentual,
            valor: t.valor,
            ajuste: t.ajusteCentavos,
          })
          .from(t)
          .innerJoin(
            pessoa,
            and(
              eq(pessoa.escritorioId, escritorioId),
              eq(pessoa.id, t.pessoaId),
            ),
          )
          .where(
            and(
              eq(t.escritorioId, escritorioId),
              eq(t.levantamentoFinanceiroId, atual.financeiro.id),
              pessoaVisivel === undefined
                ? undefined
                : eq(t.pessoaId, pessoaVisivel),
            ),
          )
          .orderBy(asc(t.ordem), asc(t.id))
      : [],
    atual.financeiro && verRepasses
      ? dadosRelatorioRepasses(ctx, {
          levantamentoId: atual.financeiro.id,
        }).then(({ itens }) => itens)
      : [],
    idsContas.length
      ? ctx.db
          .select({ id: conta.id, quitada: conta.quitada })
          .from(conta)
          .where(
            and(
              eq(conta.escritorioId, escritorioId),
              inArray(conta.id, idsContas),
            ),
          )
      : [],
  ]);
  return {
    clienteNome: atual.clienteNome,
    devedorNome: atual.devedorNome,
    numeroProcesso: atual.numeroProcesso,
    ordem: atual.ordem,
    pagamento: {
      dataDeposito: atual.pagamento.dataDeposito,
      dataDeferimentoMle: atual.pagamento.dataDeferimentoMle,
      valorBrutoDepositado: atual.pagamento.valorBrutoDepositado,
      valorMle: atual.pagamento.valorMle,
    },
    financeiro: atual.financeiro,
    contratos: atual.contratos,
    contratoSugeridoId: atual.contratoSugeridoId,
    parceriaSugeridaId: atual.parceriaSugeridaId,
    pctHonorariosSugerido: atual.pctHonorariosSugerido,
    dataDistribuicaoSugerida: atual.dataDistribuicaoSugerida,
    descontosPagamento: atual.descontosPagamento,
    podeGerar,
    elegivel: atual.elegivel,
    podeDesquitar: podeGerar && temPermissao(ctx, "financeiro:desquitar"),
    opcoes,
    repasses,
    contasRepasse,
    contas,
  };
}

function rotaDePagamento(
  metodo: Metodo,
  caminho: string[],
  request: Request,
  resolverSessao?: ResolverSessao,
) {
  const [registro, acao, formato] = caminho;
  const ver = { permissao: "levantamentos:ver", resolverSessao };
  const gravar = { permissao: "levantamentos:gerar", resolverSessao };
  if (metodo === "GET") {
    if (caminho.length === 1 || (caminho.length === 2 && acao === "ficha"))
      return rota(
        { ...ver, entrada: z.strictObject({ contratoId: id.optional() }) },
        (ctx, busca) =>
          carregarPagamento(ctx, registro, busca.contratoId, acao === "ficha"),
      )(request);
    if (
      caminho.length === 3 &&
      acao === "prestacao" &&
      (formato === "pdf" || formato === "docx")
    )
      return rota(ver, async (ctx) => {
        const documento = await gerarPrestacaoContas(
          ctx,
          identificar(registro),
          formato,
        );
        return new Response(new Uint8Array(documento.conteudo), {
          headers: {
            "content-type": documento.mime,
            "content-disposition":
              'attachment; filename="' + documento.nome + '"',
            "cache-control": "no-store",
          },
        });
      })(request);
  }
  if (metodo === "POST" && caminho.length === 2) {
    if (acao === "simular")
      return rota({ ...gravar, entrada: simular }, async (ctx, dados) => {
        const resultado = await simularLevantamento(
          ctx,
          identificar(registro),
          dados,
        );
        const pessoas = resultado.repasses.length
          ? await ctx.db
              .select({ id: pessoa.id, nome: pessoa.nome })
              .from(pessoa)
              .where(
                and(
                  eq(pessoa.escritorioId, BigInt(ctx.escritorioId)),
                  inArray(
                    pessoa.id,
                    resultado.repasses.map(({ pessoaId }) => pessoaId),
                  ),
                ),
              )
          : [];
        const nomes = new Map(pessoas.map(({ id, nome }) => [id, nome]));
        return {
          ...resultado,
          repasses: resultado.repasses.map((repasse) => ({
            ...repasse,
            pessoa: nomes.get(repasse.pessoaId) ?? "Pessoa " + repasse.pessoaId,
          })),
        };
      })(request);
    if (acao === "gerar")
      return rota({ ...gravar, entrada: gerar }, (ctx, dados) =>
        gerarLevantamento(ctx, identificar(registro), dados),
      )(request);
    if (acao === "desquitar")
      return rota({ ...gravar, entrada: motivo }, (ctx, dados) =>
        desquitarLevantamento(ctx, identificar(registro), dados.motivo),
      )(request);
    if (acao === "desfazer")
      return rota({ ...gravar, entrada: confirmado }, async (ctx) => {
        await desfazerLevantamento(ctx, identificar(registro));
        return { desfeito: true };
      })(request);
  }
  return rota({ permissao: null, resolverSessao }, async () => desconhecido())(
    request,
  );
}

function rotaDeParceria(
  metodo: Metodo,
  caminho: string[],
  request: Request,
  resolverSessao?: ResolverSessao,
) {
  const [registro, acao] = caminho;
  const permissao = (operacao: string) => ({
    permissao: "parcerias-levantamento:" + operacao,
    resolverSessao,
  });
  if (
    metodo === "GET" &&
    caminho.length === 2 &&
    registro === "relatorio" &&
    (acao === "pdf" || acao === "xlsx" || acao === "csv")
  )
    return rota(
      { ...permissao("exportar"), entrada: pesquisaParcerias },
      async (ctx, dados) => {
        const primeira = await listarParcerias(ctx, { ...dados, page: 1 });
        const itens =
          primeira.total <= primeira.itens.length
            ? primeira.itens
            : (
                await listarParcerias(ctx, {
                  ...dados,
                  page: 1,
                  pageSize: primeira.total,
                })
              ).itens;
        return relatorioTabela(
          acao,
          {
            titulo: "Parcerias de levantamento",
            nome: "parcerias-levantamento",
            colunas: ["Código", "Nome", "Tipo", "Participantes", "Situação"],
            larguras: [65, "*", 90, 85, 90],
          },
          itens.map((item) => [
            String(item.id),
            item.nome,
            item.tipo === "FIXA" ? "Fixa" : "Por tempo",
            String(item.participantes),
            item.ativo ? "Ativa" : "Inativa",
          ]),
        );
      },
    )(request);
  if (metodo === "GET" && caminho.length === 1 && registro === "pessoas")
    return rota(
      {
        ...permissao("ver"),
        entrada: z.strictObject({ q: z.string().trim().max(120).default("") }),
      },
      async (ctx, { q }) =>
        ctx.db
          .select({ id: pessoa.id, nome: pessoa.nome })
          .from(pessoa)
          .where(
            and(
              eq(pessoa.escritorioId, BigInt(ctx.escritorioId)),
              isNull(pessoa.excluidoEm),
              q ? ilike(pessoa.nome, "%" + q + "%") : undefined,
            ),
          )
          .orderBy(asc(pessoa.nome), asc(pessoa.id))
          .limit(30),
    )(request);
  if (metodo === "GET" && caminho.length === 0)
    return rota(
      { ...permissao("ver"), entrada: pesquisaParcerias },
      (ctx, dados) => listarParcerias(ctx, dados),
    )(request);
  if (metodo === "GET" && caminho.length === 1)
    return rota(permissao("ver"), (ctx) =>
      lerParceria(ctx, identificar(registro)),
    )(request);
  if (metodo === "POST" && caminho.length <= 1)
    return rota(
      { ...permissao(registro ? "editar" : "criar"), entrada: parceria },
      (ctx, dados) =>
        salvarParceria(ctx, {
          ...dados,
          id: registro ? identificar(registro) : undefined,
        }),
    )(request);
  if (metodo === "POST" && caminho.length === 2 && acao === "excluir")
    return rota(
      { ...permissao("excluir"), entrada: confirmado },
      async (ctx) => {
        await excluirParceria(ctx, identificar(registro));
        return { excluida: true };
      },
    )(request);
  return rota({ permissao: null, resolverSessao }, async () => desconhecido())(
    request,
  );
}

function rotaDeRepasse(
  metodo: Metodo,
  caminho: string[],
  request: Request,
  resolverSessao?: ResolverSessao,
) {
  const [registro, formato] = caminho;
  if (
    metodo === "GET" &&
    caminho.length === 2 &&
    registro === "opcoes" &&
    (formato === "pessoas" ||
      formato === "contratos" ||
      formato === "processos")
  ) {
    return rota(
      {
        resolverSessao,
        permissao: "repasses:ver",
        entrada: z.strictObject({ q: z.string().trim().max(120).optional() }),
      },
      (ctx, { q }) => opcoesRepasses(ctx, formato, q),
    )(request);
  }
  if (metodo === "GET" && caminho.length === 0)
    return rota(
      { resolverSessao, permissao: "repasses:ver", entrada: pesquisaRepasses },
      (ctx, dados) => listarRepasses(ctx, dados),
    )(request);
  if (metodo === "GET" && caminho.length === 1)
    return rota({ resolverSessao, permissao: "repasses:ver" }, (ctx) =>
      lerRepasse(ctx, identificar(registro)),
    )(request);
  if (
    metodo === "GET" &&
    caminho.length === 2 &&
    registro === "relatorio" &&
    (formato === "pdf" || formato === "xlsx")
  )
    return rota(
      {
        resolverSessao,
        permissao: "repasses:exportar",
        entrada: pesquisaRepasses,
      },
      (ctx, dados) => gerarRelatorioRepasses(ctx, formato, dados),
    )(request);
  return rota({ permissao: null, resolverSessao }, async () => desconhecido())(
    request,
  );
}

export function criarApiLevantamentos(resolverSessao?: ResolverSessao) {
  const atender =
    (metodo: Metodo) => async (request: Request, chamada: Chamada) => {
      const { recurso, caminho = [] } = await chamada.params;
      if (recurso === "pagamentos")
        return rotaDePagamento(metodo, caminho, request, resolverSessao);
      if (recurso === "parcerias")
        return rotaDeParceria(metodo, caminho, request, resolverSessao);
      if (recurso === "repasses")
        return rotaDeRepasse(metodo, caminho, request, resolverSessao);
      return rota({ permissao: null, resolverSessao }, async () =>
        desconhecido(),
      )(request);
    };
  return { GET: atender("GET"), POST: atender("POST") };
}
