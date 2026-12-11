import { exigir, temPermissao } from "@curciol/core/autorizacao";
import type { Contexto, ResolverSessao } from "@curciol/core/contexto";
import {
  criarConta,
  editarConta,
  editarParcelasEmAberto,
  cancelarParcelasEmAberto,
  alterarVencimentoParcela,
} from "@curciol/core/financeiro/contas";
import { salvarContaCaixa } from "@curciol/core/financeiro/contas-caixa";
import {
  ConfirmacaoDeAjuste,
  quitarParcela,
  quitarParcelaParcial,
  desquitarParcela,
  desquitarParcelaParcial,
  excluirConta,
} from "@curciol/core/financeiro/quitacao";
import {
  registrarMovimentoManual,
  editarMovimentoManual,
  estornarMovimentoManual,
  compensarExtratos,
  descompensarExtratos,
} from "@curciol/core/financeiro/extrato";
import {
  quitarEmLote,
  compensarEmLote,
  obterLoteExtrato,
  obterPreviaQuitacaoEmLote,
  obterUltimoLoteDesfazivel,
  desfazerLote,
} from "@curciol/core/financeiro/lotes";
import {
  fluxoAnalitico,
  fluxoSintetico,
  dashboardCaixas,
  dashboardContas,
  dashboardBaixas,
} from "@curciol/core/financeiro/fluxo";
import {
  detalharConta,
  lerConta,
  listarContas,
  listarExtrato,
  lerExtrato,
  listarContasCaixa,
  lerContaCaixa,
  opcoesFinanceiras,
  extratoParaRelatorio,
} from "@curciol/core/financeiro/leitura";
import {
  listarCatalogoFinanceiro,
  lerCatalogoFinanceiro,
  salvarCatalogoFinanceiro,
  inativarCatalogoFinanceiro,
  lerConfiguracaoFinanceira,
  salvarConfiguracaoFinanceira,
} from "@curciol/core/financeiro/catalogos";
import { ErroNegocio } from "@curciol/shared/erros";
import { hojeSP } from "@curciol/shared/datas";
import {
  vencimentoFinanceiro,
  cancelarFinanceiro,
  catalogoFinanceiro,
  compensarFinanceiro,
  compensarLoteFinanceiro,
  configuracaoFinanceiraSchema,
  contaCaixaFinanceira,
  descompensarFinanceiro,
  desfazerLoteFinanceiro,
  editarContaFinanceira,
  editarMovimentoFinanceiro,
  editarParcelasFinanceiras,
  estornoFinanceiro,
  filtrosContasFinanceiras,
  filtrosExtratoFinanceiro,
  filtrosCatalogoFinanceiro,
  idFin,
  novaContaFinanceira,
  novoMovimentoFinanceiro,
  periodoFinanceiro,
  previaLoteFinanceiro,
  programasFinanceiros,
  quitarFinanceiro,
  quitarLoteFinanceiro,
  quitarParcialFinanceiro,
  recursoFinanceiro,
  schemasCatalogoFinanceiro,
  type RecursoFinanceiro,
} from "@curciol/shared/financeiro";
import { z } from "zod";
import { camposInvalidos, responder } from "./respostas";
import { rota } from "./rota";

type Params = { recurso: string; caminho?: string[] };
type Entrada = Record<string, unknown>;
const objeto = z.record(z.string(), z.unknown());
const vazio = z.strictObject({});
const filtroLote = z.strictObject({ pessoaId: idFin.optional() });
const filtrosPeriodo = periodoFinanceiro.partial().extend({
  modo: z.enum(["analitico", "sintetico"]).optional(),
  porData: z.enum(["lancamento", "compensacao"]).optional(),
});
const filtrosPeriodoDashboard = filtrosPeriodo
  .extend({
    periodo: z.literal("todos").optional(),
  })
  .refine(
    ({ periodo, inicio, fim }) => periodo !== "todos" || (!inicio && !fim),
    {
      message: "Todo o período não pode ser combinado com datas.",
      path: ["periodo"],
    },
  );

class ValidacaoFinanceira extends Error {
  constructor(readonly campos: Record<string, string[]>) {
    super("Entrada inválida.");
  }
}

function entradaValida<T extends z.ZodType>(
  schema: T,
  dados: Entrada,
): z.output<T> {
  const valor = schema.safeParse(dados);
  if (!valor.success)
    throw new ValidacaoFinanceira(camposInvalidos(valor.error));
  return valor.data;
}

function desconhecido(): never {
  throw new ErroNegocio(
    "financeiro_nao_encontrado",
    "Recurso financeiro não encontrado.",
    404,
  );
}

function identificar(valor?: string) {
  const id = idFin.safeParse(valor);
  return id.success ? id.data : desconhecido();
}

function acoes(ctx: Contexto, programa: string) {
  const movimento =
    programa === "financeiro.extrato" ||
    programa === "financeiro.contas_receber" ||
    programa === "financeiro.contas_pagar";
  const perfilFinanceiro =
    ctx.usuario.isAdmin || ctx.usuario.isSocio || ctx.usuario.isFinanceiro;
  return Object.fromEntries(
    [
      "criar",
      "editar",
      "excluir",
      "quitar",
      "compensar",
      "exportar",
      "desquitar",
      "descompensar",
    ].map((acao) => {
      const sensivel =
        movimento && ["desquitar", "descompensar", "excluir"].includes(acao);
      return [
        acao,
        sensivel
          ? Boolean(perfilFinanceiro) && temPermissao(ctx, "financeiro:" + acao)
          : temPermissao(ctx, programa + ":" + acao),
      ];
    }),
  );
}

function tipoDasContas(recurso: RecursoFinanceiro) {
  if (recurso === "contas-a-receber") return "receber" as const;
  if (recurso === "contas-a-pagar") return "pagar" as const;
  return null;
}

async function ler(
  ctx: Contexto,
  recurso: RecursoFinanceiro,
  caminho: string[],
  dados: Entrada,
) {
  const programa = programasFinanceiros[recurso];
  exigir(ctx, programa + ":ver");
  const [primeiro, segundo] = caminho;
  if (caminho.length > 2) return desconhecido();
  if (primeiro === "opcoes" && !segundo) {
    entradaValida(vazio, dados);
    return opcoesFinanceiras(ctx);
  }
  const tipo = tipoDasContas(recurso);
  if (tipo) {
    if (primeiro === "ultimo-lote" && !segundo) {
      entradaValida(vazio, dados);
      return obterUltimoLoteDesfazivel(ctx, tipo);
    }
    if (segundo) return desconhecido();
    if (primeiro) {
      entradaValida(vazio, dados);
      return detalharConta(ctx, tipo, identificar(primeiro));
    }
    return {
      ...(await listarContas(
        ctx,
        tipo,
        entradaValida(filtrosContasFinanceiras, dados),
      )),
      acoes: acoes(ctx, programa),
    };
  }
  if (recurso === "extrato") {
    if (primeiro === "relatorio" && (segundo === "pdf" || segundo === "xlsx")) {
      exigir(ctx, programa + ":exportar");
      const { exportarExtrato } = await import("@curciol/documents/extrato");
      const filtros = entradaValida(filtrosExtratoFinanceiro, dados);
      return exportarExtrato(
        (consumir) => extratoParaRelatorio(ctx, filtros, consumir),
        segundo,
      );
    }
    if (segundo) return desconhecido();
    if (primeiro) {
      entradaValida(vazio, dados);
      return lerExtrato(ctx, identificar(primeiro));
    }
    return {
      ...(await listarExtrato(
        ctx,
        entradaValida(filtrosExtratoFinanceiro, dados),
      )),
      acoes: acoes(ctx, programa),
    };
  }
  if (segundo) return desconhecido();
  if (recurso === "lotes")
    return obterLoteExtrato(
      ctx,
      identificar(primeiro),
      entradaValida(filtroLote, dados).pessoaId,
    );
  if (recurso === "contas-caixa") {
    if (primeiro) {
      entradaValida(vazio, dados);
      return lerContaCaixa(ctx, identificar(primeiro));
    }
    return {
      ...(await listarContasCaixa(
        ctx,
        entradaValida(filtrosCatalogoFinanceiro, dados),
      )),
      acoes: acoes(ctx, programa),
    };
  }
  if (catalogoFinanceiro(recurso)) {
    if (primeiro) {
      entradaValida(vazio, dados);
      return lerCatalogoFinanceiro(ctx, recurso, identificar(primeiro));
    }
    return {
      ...(await listarCatalogoFinanceiro(
        ctx,
        recurso,
        entradaValida(filtrosCatalogoFinanceiro, dados),
      )),
      acoes: acoes(ctx, programa),
    };
  }
  if (primeiro) return desconhecido();
  if (recurso === "configuracao") {
    entradaValida(vazio, dados);
    return {
      ...(await lerConfiguracaoFinanceira(ctx)),
      acoes: acoes(ctx, programa),
    };
  }
  if (recurso === "dashboard-contas-caixa") {
    entradaValida(vazio, dados);
    return dashboardCaixas(ctx);
  }
  const q =
    recurso === "fluxo-de-caixa"
      ? entradaValida(filtrosPeriodo, dados)
      : entradaValida(filtrosPeriodoDashboard, dados);
  const hoje = hojeSP();
  const periodo = {
    inicio: q.inicio ?? hoje.slice(0, 8) + "01",
    fim: q.fim ?? hoje.slice(0, 4) + "-12-31",
  };
  const recorte = "periodo" in q && q.periodo === "todos" ? null : periodo;
  switch (recurso) {
    case "fluxo-de-caixa":
      return q.modo === "analitico"
        ? fluxoAnalitico(ctx, periodo)
        : fluxoSintetico(ctx, periodo);
    case "dashboard-contas-a-receber":
      return dashboardContas(ctx, "receber", recorte);
    case "dashboard-contas-a-pagar":
      return dashboardContas(ctx, "pagar", recorte);
    case "dashboard-contas-recebidas":
      return dashboardBaixas(ctx, "receber", recorte, q.porData);
    case "dashboard-contas-pagas":
      return dashboardBaixas(ctx, "pagar", recorte, q.porData);
    default:
      return desconhecido();
  }
}

async function operarConta(
  ctx: Contexto,
  recurso: RecursoFinanceiro,
  tipo: "receber" | "pagar",
  caminho: string[],
  dados: Entrada,
) {
  const programa = programasFinanceiros[recurso];
  const [primeiro, acao] = caminho;
  if (!primeiro) {
    exigir(ctx, programa + ":criar");
    const dadosConta = entradaValida(novaContaFinanceira, dados);
    if (dadosConta.tipo !== tipo)
      throw new ErroNegocio(
        "tipo_invalido",
        "Selecione a lista correspondente à conta.",
        400,
      );
    return responder(await criarConta(ctx, dadosConta), ctx.requestId, 201);
  }
  if (primeiro === "lotes") {
    switch (acao) {
      case "previa":
        exigir(ctx, programa + ":quitar");
        return obterPreviaQuitacaoEmLote(ctx, {
          ...entradaValida(previaLoteFinanceiro, dados),
          tipo,
        });
      case "quitar":
        exigir(ctx, programa + ":quitar");
        return quitarEmLote(ctx, {
          ...entradaValida(quitarLoteFinanceiro, dados),
          tipo,
        });
      case "compensar":
        exigir(ctx, programa + ":compensar");
        return compensarEmLote(ctx, {
          ...entradaValida(compensarLoteFinanceiro, dados),
          tipo,
        });
      case "desfazer": {
        exigir(ctx, programa + ":ver");
        const entrada = entradaValida(desfazerLoteFinanceiro, dados);
        return desfazerLote(ctx, tipo, entrada.loteId, entrada.motivo);
      }
      default:
        return desconhecido();
    }
  }
  const exigida =
    acao === "quitar" || acao === "quitar-parcial"
      ? "quitar"
      : acao === "desquitar" || acao === "excluir"
        ? "ver"
        : "editar";
  exigir(ctx, programa + ":" + exigida);
  const id = identificar(primeiro);
  await lerConta(ctx, tipo, id);
  switch (acao) {
    case undefined:
      return editarConta(ctx, id, entradaValida(editarContaFinanceira, dados));
    case "editar-parcelas":
      return editarParcelasEmAberto(
        ctx,
        id,
        entradaValida(editarParcelasFinanceiras, dados).parcelas,
      );
    case "vencimento": {
      const entrada = entradaValida(vencimentoFinanceiro, dados);
      return alterarVencimentoParcela(
        ctx,
        id,
        entrada.parcelaId,
        entrada.vencimento,
      );
    }
    case "cancelar":
      return cancelarParcelasEmAberto(
        ctx,
        id,
        entradaValida(cancelarFinanceiro, dados).motivo,
      );
    case "excluir":
      return excluirConta(
        ctx,
        id,
        entradaValida(cancelarFinanceiro, dados).motivo,
      );
    case "desquitar": {
      const entrada = entradaValida(estornoFinanceiro, dados);
      return entrada.movimentoId
        ? desquitarParcelaParcial(
            ctx,
            id,
            entrada.parcelaId,
            entrada.movimentoId,
            entrada.motivo,
          )
        : desquitarParcela(ctx, id, entrada.parcelaId, entrada.motivo);
    }
    case "quitar": {
      const entrada = entradaValida(quitarFinanceiro, dados);
      return quitarParcela(ctx, id, entrada.parcelaId, entrada);
    }
    case "quitar-parcial": {
      const entrada = entradaValida(quitarParcialFinanceiro, dados);
      return quitarParcelaParcial(ctx, id, entrada.parcelaId, entrada);
    }
    default:
      return desconhecido();
  }
}

async function operar(
  ctx: Contexto,
  recurso: RecursoFinanceiro,
  caminho: string[],
  dados: Entrada,
) {
  const programa = programasFinanceiros[recurso];
  const [primeiro, segundo] = caminho;
  if (caminho.length > 2) return desconhecido();
  const tipo = tipoDasContas(recurso);
  if (tipo) return operarConta(ctx, recurso, tipo, caminho, dados);
  if (recurso === "extrato") {
    if (primeiro === "compensar" && !segundo) {
      exigir(ctx, programa + ":compensar");
      const entrada = entradaValida(compensarFinanceiro, dados);
      return compensarExtratos(ctx, entrada.ids, entrada.data);
    }
    if (primeiro === "descompensar" && !segundo) {
      exigir(ctx, programa + ":ver");
      const entrada = entradaValida(descompensarFinanceiro, dados);
      return descompensarExtratos(ctx, entrada.ids, entrada.motivo);
    }
    if (!primeiro) {
      exigir(ctx, programa + ":criar");
      return responder(
        await registrarMovimentoManual(
          ctx,
          entradaValida(novoMovimentoFinanceiro, dados),
        ),
        ctx.requestId,
        201,
      );
    }
    if (segundo === "estornar") {
      exigir(ctx, programa + ":ver");
      return estornarMovimentoManual(
        ctx,
        identificar(primeiro),
        entradaValida(cancelarFinanceiro, dados).motivo,
      );
    }
    if (segundo) return desconhecido();
    exigir(ctx, programa + ":editar");
    return editarMovimentoManual(
      ctx,
      identificar(primeiro),
      entradaValida(editarMovimentoFinanceiro, dados),
    );
  }
  if (recurso === "contas-caixa" && !segundo) {
    exigir(ctx, programa + (primeiro ? ":editar" : ":criar"));
    const salvo = await salvarContaCaixa(
      ctx,
      entradaValida(contaCaixaFinanceira, dados),
      primeiro ? identificar(primeiro) : undefined,
    );
    return responder(salvo, ctx.requestId, primeiro ? 200 : 201);
  }
  if (recurso === "configuracao" && !primeiro) {
    exigir(ctx, programa + ":editar");
    return salvarConfiguracaoFinanceira(
      ctx,
      entradaValida(configuracaoFinanceiraSchema, dados),
    );
  }
  if (catalogoFinanceiro(recurso)) {
    if (segundo === "inativar") {
      exigir(ctx, programa + ":excluir");
      entradaValida(vazio, dados);
      return inativarCatalogoFinanceiro(ctx, recurso, identificar(primeiro));
    }
    if (segundo) return desconhecido();
    exigir(ctx, programa + (primeiro ? ":editar" : ":criar"));
    const entrada = entradaValida(schemasCatalogoFinanceiro[recurso], dados);
    const salvo = await salvarCatalogoFinanceiro(
      ctx,
      recurso,
      entrada,
      primeiro ? identificar(primeiro) : undefined,
    );
    return responder(salvo, ctx.requestId, primeiro ? 200 : 201);
  }
  return desconhecido();
}

export function criarApiFinanceiro(resolverSessao?: ResolverSessao) {
  const handler = (
    acao: (
      ctx: Contexto,
      recurso: RecursoFinanceiro,
      caminho: string[],
      dados: Entrada,
    ) => Promise<unknown>,
  ) =>
    rota<typeof objeto, Params>(
      { permissao: null, resolverSessao, entrada: objeto },
      async (ctx, dados, _request, chamada) => {
        const params = await chamada?.params;
        if (!recursoFinanceiro(params?.recurso)) return desconhecido();
        try {
          return await acao(ctx, params.recurso, params.caminho ?? [], dados);
        } catch (erro) {
          if (erro instanceof ValidacaoFinanceira) {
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
          }
          if (erro instanceof ConfirmacaoDeAjuste) {
            return responder(
              {
                erro: {
                  codigo: erro.codigo,
                  mensagem: erro.message,
                  dados: { tokenConfirmacao: erro.tokenConfirmacao },
                },
              },
              ctx.requestId,
              409,
            );
          }
          throw erro;
        }
      },
    );
  return { GET: handler(ler), POST: handler(operar) };
}

export const apiFinanceiro = criarApiFinanceiro();
