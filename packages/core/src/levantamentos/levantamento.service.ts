import {
  beneficiarioCredito,
  contaProfissional,
  lancamento,
  lancamentoProfissional,
  levantamentoContaCliente,
  levantamentoFinanceiro,
  levantamentoFinanceiroRepasse,
  repasseColaborador,
  requisicaoPagamento,
} from "@curciol/db/schema";
import { formatarBR } from "@curciol/shared/datas";
import { ErroNegocio } from "@curciol/shared/erros";
import { Money } from "@curciol/shared/money";
import { and, eq, isNull } from "drizzle-orm";
import { registrarAuditoria } from "../auditoria.ts";
import { exigir } from "../autorizacao.ts";
import type { Contexto } from "../contexto.ts";
import { conferirParcelasAnteriores } from "../contratos/financeiro.dados.ts";
import {
  recalcularSaldos,
  travarCaixas,
} from "../financeiro/conta-caixa.service.ts";
import {
  filtroParcela,
  obterDocumento,
  obterParcelas,
  obterTipoConta,
  travarConta,
  validarCategoria,
  validarTiposPagamento,
  type TransacaoFinanceira,
} from "../financeiro/conta.persistencia.ts";
import { hojeFinanceiro } from "../financeiro/conta.regras.ts";
import { registrarExtrato } from "../financeiro/extrato.service.ts";
import {
  auditarContaBaixa,
  desquitarParcela,
} from "../financeiro/quitacao.service.ts";
import { aplicarQuitacao } from "../processos/requisicao-quitacao.ts";
import { exigirRequisicaoOperacional } from "../processos/requisicao-dados.ts";
import { calcularLevantamento, dataCivilLevantamento } from "./calculo.ts";
import {
  carimbo,
  contaTemPagamento,
  criarContaComParcela,
  excluirContaGerada,
} from "./levantamento-contas.ts";
import { conferirFinanceiroLevantamento } from "./levantamento-requisicao.ts";
export { conferirFinanceiroLevantamento } from "./levantamento-requisicao.ts";
import {
  conflitoLevantamento,
  contextoDoLevantamento,
  escopoFicha,
  honorariosSugeridos,
  invalidoLevantamento,
  lerPagamentoLevantamento,
  parceriaSugerida,
  pagamentoElegivel,
} from "./levantamento-contexto.ts";
import {
  calcularPercentuaisParceriaGravada,
  lerParceriaNaTransacao,
} from "./parceria.service.ts";
import { gerarRepassesPorRecebimento } from "./repasse.service.ts";

type Simulacao = {
  contratoId?: bigint | null;
  parceriaId?: bigint | null;
  beneficiarioCreditoId: bigint;
  valorLevantado: string;
  dataLevantamento: string;
  pctHonorarios?: string | null;
  pctNf: string;
  dataDistribuicao?: string | null;
  descontoPrevidenciario?: string | null;
  descontoAssistencial?: string | null;
  descontoIrrf?: string | null;
};
type Geracao = Simulacao & {
  contaCaixaId: bigint;
  compensado: boolean;
  categoriaContaId: bigint;
  tipoDocumentoFinanceiroId: bigint;
  tipoPagamentoId: bigint;
  clienteVencimento?: string | null;
  clienteCategoriaContaId?: bigint;
  clienteTipoDocumentoFinanceiroId?: bigint;
};

const ficha = levantamentoFinanceiro;
const duplicado = "Já existe financeiro para este pagamento.";
const zero = Money.of("0");
const programa = "levantamentos";
const filtrosDaContaCliente = (escritorioId: bigint, id: bigint) =>
  and(
    eq(levantamentoContaCliente.escritorioId, escritorioId),
    eq(levantamentoContaCliente.levantamentoFinanceiroId, id),
  );

function exigirGeracao(ctx: Contexto) {
  exigir(ctx, programa + ":gerar");
  if (ctx.usuario.isAdmin || ctx.usuario.isSocio || ctx.usuario.isFinanceiro)
    return;
  throw new ErroNegocio(
    "sem_permissao",
    "Somente o Financeiro pode gerar ou desfazer o financeiro.",
    403,
  );
}

function conferirDescontos(
  pagamento: Awaited<ReturnType<typeof lerPagamentoLevantamento>>["pagamento"],
  entrada: Simulacao,
  esperado: string,
) {
  const campos = [
    "descontoPrevidenciario",
    "descontoAssistencial",
    "descontoIrrf",
  ] as const;
  const nomes = ["previdenciário", "assistencial", "IRRF"];
  const dados = campos.some((campo) => pagamento[campo] !== null)
    ? pagamento
    : entrada;
  if (campos.every((campo) => dados[campo] == null))
    return {
      descontoPrevidenciario: null,
      descontoAssistencial: null,
      descontoIrrf: null,
    };
  const valores = campos.map((campo, i) => {
    const numero = dados[campo]?.trim();
    if (!numero || !/^[+-]?\d+(?:[.,]\d+)?$/u.test(numero))
      invalidoLevantamento(
        `Informe o desconto ${nomes[i]} (use 0 se não houve).`,
      );
    const valor = Money.of(numero.replace(",", "."));
    if (valor.compare(zero) < 0)
      invalidoLevantamento(`O desconto ${nomes[i]} não pode ser negativo.`);
    return valor.round();
  });
  const total = valores.reduce((soma, valor) => soma.plus(valor), zero);
  if (!total.equals(esperado))
    invalidoLevantamento(
      `Os descontos informados (previdenciário + assistencial + IRRF = ${total.toFormatoBR()}) não batem com o total de descontos do pagamento (bruto − MLE = ${Money.of(esperado).toFormatoBR()}).`,
    );
  return {
    descontoPrevidenciario: valores[0].toString(),
    descontoAssistencial: valores[1].toString(),
    descontoIrrf: valores[2].toString(),
  };
}

async function simular(
  tx: TransacaoFinanceira,
  ctx: Contexto,
  atual: Awaited<ReturnType<typeof contextoDoLevantamento>>,
  entrada: Simulacao,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  if (!pagamentoElegivel(atual.pagamento))
    invalidoLevantamento("Pagamento sem depósito lançado.");
  const contratoId = entrada.contratoId ?? atual.contratoSugeridoId;
  if (!contratoId || !atual.contratos.some(({ id }) => id === contratoId))
    invalidoLevantamento("Contrato inválido para este pagamento.");
  await conferirParcelasAnteriores(tx, escritorioId, contratoId);
  const [beneficiario] = await tx
    .select()
    .from(beneficiarioCredito)
    .where(
      and(
        eq(beneficiarioCredito.escritorioId, escritorioId),
        eq(beneficiarioCredito.id, entrada.beneficiarioCreditoId),
        eq(beneficiarioCredito.ativo, true),
        isNull(beneficiarioCredito.excluidoEm),
      ),
    );
  if (!beneficiario) invalidoLevantamento("Beneficiário do crédito inválido.");

  const parceriaId =
    beneficiario.regra === "SOMENTE_CLIENTE"
      ? null
      : (entrada.parceriaId ?? null);
  const parceria =
    parceriaId === null
      ? null
      : await lerParceriaNaTransacao(tx, escritorioId, parceriaId).catch(
          (erro: unknown) => {
            if (erro instanceof ErroNegocio && erro.status === 404)
              invalidoLevantamento("Parceria inválida.");
            throw erro;
          },
        );
  if (parceria && !parceria.ativo) invalidoLevantamento("Parceria inválida.");
  const dataDistribuicao =
    parceria?.tipo === "TEMPORAL"
      ? dataCivilLevantamento(
          entrada.dataDistribuicao ?? atual.dataDistribuicaoSugerida,
        )
      : null;
  const cotas = parceria
    ? calcularPercentuaisParceriaGravada(parceria, {
        distribuicao: dataDistribuicao,
        levantamento: entrada.dataLevantamento,
      })
    : null;
  const calculo = calcularLevantamento({
    ...entrada,
    hoje: hojeFinanceiro(ctx.agora),
    participantes: cotas?.participantes ?? [],
    regra: beneficiario.regra,
    brutoDepositado: atual.pagamento.valorBrutoDepositado ?? "0",
    valorMle: atual.pagamento.valorMle ?? "0",
    dataDeposito: atual.pagamento.dataDeposito,
  });
  return {
    ...calculo,
    ...conferirDescontos(atual.pagamento, entrada, calculo.descontos),
    parceriaLevantamentoId: parceriaId,
    contratoId,
    beneficiarioCreditoId: beneficiario.id,
    dataDistribuicao,
    pesos: cotas?.pesos ?? null,
  };
}

export function lerContextoLevantamento(
  ctx: Contexto,
  pagamentoId: bigint,
  contratoId?: bigint,
) {
  exigir(ctx, programa + ":ver");
  const escritorioId = BigInt(ctx.escritorioId);
  return ctx.db.transaction(async (tx) => {
    const pagamento = await lerPagamentoLevantamento(
      tx,
      escritorioId,
      pagamentoId,
    );
    const atual = await contextoDoLevantamento(tx, escritorioId, pagamento);
    const selecionado = atual.financeiro ? null : contratoId ?? atual.contratoSugeridoId;
    if (
      selecionado !== null &&
      !atual.contratos.some(({ id }) => id === selecionado)
    )
      invalidoLevantamento("Contrato inválido para este pagamento.");
    const [pctHonorariosSugerido, parceriaSugeridaId] =
      selecionado === null
        ? [null, null]
        : await Promise.all([
            honorariosSugeridos(tx, escritorioId, selecionado),
            parceriaSugerida(tx, escritorioId, selecionado),
          ]);
    return { ...atual, pctHonorariosSugerido, parceriaSugeridaId, elegivel: pagamentoElegivel(pagamento.pagamento) };
  });
}

export function simularLevantamento(
  ctx: Contexto,
  pagamentoId: bigint,
  entrada: Simulacao,
) {
  exigirGeracao(ctx);
  const escritorioId = BigInt(ctx.escritorioId);
  return ctx.db.transaction(async (tx) => {
    const pagamento = await lerPagamentoLevantamento(
      tx,
      escritorioId,
      pagamentoId,
    );
    exigirRequisicaoOperacional(pagamento.requisicao);
    return simular(
      tx,
      ctx,
      await contextoDoLevantamento(tx, escritorioId, pagamento),
      entrada,
    );
  });
}

async function atualizarRequisicao(
  tx: TransacaoFinanceira,
  ctx: Contexto,
  credor: Awaited<ReturnType<typeof lerPagamentoLevantamento>>["credor"],
) {
  return aplicarQuitacao(tx, ctx, credor, {
    conferirFinanceiro: conferirFinanceiroLevantamento,
  });
}

export async function gerarLevantamento(
  ctx: Contexto,
  pagamentoId: bigint,
  entrada: Geracao,
) {
  exigirGeracao(ctx);
  const escritorioId = BigInt(ctx.escritorioId);
  try {
    return await ctx.db.transaction(async (tx) => {
      const origem = await lerPagamentoLevantamento(tx, escritorioId, pagamentoId);
      exigirRequisicaoOperacional(origem.requisicao);
      // Baixas também travam o caixa antes de atualizar o credor.
      const caixas = await travarCaixas(tx, escritorioId, [
        entrada.contaCaixaId,
      ]).catch((erro: unknown) => {
        if (erro instanceof ErroNegocio && erro.status === 404)
          invalidoLevantamento("Conta-caixa inválida.");
        throw erro;
      });
      const pagamento = await lerPagamentoLevantamento(tx, escritorioId, pagamentoId, true);
      const atual = await contextoDoLevantamento(tx, escritorioId, pagamento);
      if (atual.financeiro) conflitoLevantamento(duplicado);
      const valores = await simular(tx, ctx, atual, entrada);
      const caixa = caixas.get(entrada.contaCaixaId);
      if (!caixa?.ativo || caixa.excluidoEm)
        invalidoLevantamento("Conta-caixa inválida.");
      if (typeof entrada.compensado !== "boolean")
        invalidoLevantamento("Informe se o valor já está compensado.");
      if (entrada.compensado && valores.dataLevantamento <= caixa.dtInicial)
        invalidoLevantamento(
          `A data do levantamento deve ser posterior ao início da conta-caixa ${caixa.nome} (${formatarBR(caixa.dtInicial)}).`,
        );
      await validarTiposPagamento(tx, escritorioId, [entrada.tipoPagamentoId]);
      await validarCategoria(
        tx,
        escritorioId,
        entrada.categoriaContaId,
        "receber",
      );
      const documento = await obterDocumento(
        tx,
        escritorioId,
        "receber",
        entrada.tipoDocumentoFinanceiroId,
      );
      const receberId = await obterTipoConta(tx, escritorioId, "receber");
      const descricao = `Levantamento judicial - ${atual.clienteNome} - ${atual.numeroProcesso} - ${atual.ordem}º pagamento`;
      const comuns = {
        contratoId: valores.contratoId,
        processoId: atual.processo.id,
        requisicaoPagamentoId: atual.requisicao.id,
        contaCaixaId: caixa.id,
        dataEmissao: valores.dataLevantamento,
        descricao,
      };
      const receber = await criarContaComParcela(
        tx,
        ctx,
        {
          ...comuns,
          pessoaId: atual.credor.entidadeDevedoraId,
          tipoContaId: receberId,
          categoriaContaId: entrada.categoriaContaId,
          tipoDocumentoFinanceiroId: documento.id,
          totalConta: valores.valorLevantado,
        },
        entrada.tipoPagamentoId,
        valores.dataLevantamento,
      );
      const movimento = await registrarExtrato(tx, ctx, "receber", {
        contaCaixaId: caixa.id,
        lancamentoId: receber.parcela.id,
        categoriaContaId: entrada.categoriaContaId,
        dataBaixa: valores.dataLevantamento,
        dataPrevisaoCompensacao: valores.dataLevantamento,
        dataCompensacao: entrada.compensado ? valores.dataLevantamento : null,
        entradaValor: valores.valorLevantado,
        saidaValor: "0.00",
        historico: descricao,
      });
      await tx
        .update(lancamento)
        .set({
          dtPagamento: valores.dataLevantamento,
          extratoId: movimento.id,
          saldo: "0.00",
          acrescimo: "0.00",
          desconto: "0.00",
        })
        .where(filtroParcela(escritorioId, receber.parcela.id));

      const clienteVencimento = Money.of(valores.z).isZero()
        ? null
        : dataCivilLevantamento(entrada.clienteVencimento);
      if (!Money.of(valores.z).isZero() && !clienteVencimento)
        invalidoLevantamento(
          "Informe uma data de vencimento válida para o pagamento ao cliente.",
        );
      const clienteCategoriaContaId = clienteVencimento
        ? await validarCategoria(
            tx,
            escritorioId,
            entrada.clienteCategoriaContaId,
            "pagar",
          )
        : null;
      if (clienteVencimento && !entrada.clienteTipoDocumentoFinanceiroId)
        invalidoLevantamento(
          "Informe um tipo de documento válido para a conta a pagar ao cliente.",
        );
      const clienteDocumento = clienteVencimento
        ? await obterDocumento(
            tx,
            escritorioId,
            "pagar",
            entrada.clienteTipoDocumentoFinanceiroId,
          )
        : null;
      const pagar =
        clienteVencimento && clienteDocumento && clienteCategoriaContaId
          ? await criarContaComParcela(
              tx,
              ctx,
              {
                ...comuns,
                contaOrigemId: receber.conta.id,
                dataBaixaOrigem: valores.dataLevantamento,
                pessoaId: atual.credor.pessoaId,
                tipoContaId: await obterTipoConta(tx, escritorioId, "pagar"),
                categoriaContaId: clienteCategoriaContaId,
                tipoDocumentoFinanceiroId: clienteDocumento.id,
                totalConta: valores.z,
              },
              entrada.tipoPagamentoId,
              clienteVencimento,
            )
          : null;
      const { repasses, pesos, ...numeros } = valores;
      const [financeiro] = await tx
        .insert(ficha)
        .values({
          ...numeros,
          ...carimbo(ctx),
          requisicaoPagamentoEtapa3Id: pagamentoId,
          requisicaoPagamentoId: atual.requisicao.id,
          requisicaoPagamentoClienteId: atual.credor.id,
          processoId: atual.processo.id,
          fracaoA: pesos?.antes ?? null,
          fracaoP: pesos
            ? Money.of(pesos.antes).plus(pesos.entre).toString(8)
            : null,
          contaReceberId: receber.conta.id,
          contaPagarId: pagar?.conta.id ?? null,
          contaCaixaId: caixa.id,
          extratoId: movimento.id,
          clienteVencimento,
          clienteCategoriaContaId,
          clienteTipoDocumentoId: clienteDocumento?.id ?? null,
          clienteTipoPagamentoId: pagar ? entrada.tipoPagamentoId : null,
        })
        .returning();
      if (pagar)
        await tx.insert(levantamentoContaCliente).values({
          ...carimbo(ctx),
          levantamentoFinanceiroId: financeiro.id,
          contaPagarId: pagar.conta.id,
          lancamentoPagarId: pagar.parcela.id,
          contaReceberId: receber.conta.id,
          lancamentoReceberId: receber.parcela.id,
          extratoRecebimentoId: movimento.id,
          valor: valores.z,
          valorRecebido: valores.valorLevantado,
          dataRecebimento: valores.dataLevantamento,
        });
      if (repasses.length) {
        const divisoes = repasses.map(({ pessoaId, percentual, valor }, i) => ({
          ...carimbo(ctx),
          pessoaId,
          percentual,
          valor,
          ordem: i + 1,
        }));
        await tx
          .insert(contaProfissional)
          .values(
            divisoes.map((item) => ({ ...item, contaId: receber.conta.id })),
          );
        await tx.insert(lancamentoProfissional).values(
          divisoes.map(({ ordem: _ordem, ...item }) => ({
            ...item,
            lancamentoId: receber.parcela.id,
          })),
        );
        await tx.insert(levantamentoFinanceiroRepasse).values(
          divisoes.map((item, i) => ({
            ...item,
            ajusteCentavos: repasses[i].ajusteCentavos,
            levantamentoFinanceiroId: financeiro.id,
          })),
        );
      }
      await recalcularSaldos(tx, ctx, caixas);
      await gerarRepassesPorRecebimento(tx, ctx, receber.conta, receber.parcela, movimento, true, financeiro.id);
      await auditarContaBaixa(tx, ctx, receber.conta);
      await registrarAuditoria(tx, ctx, {
        entidade: "levantamento_financeiro",
        entidadeId: financeiro.id,
        acao: "criar",
        depois: financeiro,
      });
      return financeiro;
    });
  } catch (erro) {
    const causa = erro instanceof Error ? erro.cause : null;
    if (
      typeof causa === "object" &&
      causa !== null &&
      "constraint_name" in causa &&
      causa.constraint_name === "levantamento_pagamento_uq"
    )
      conflitoLevantamento(duplicado);
    throw erro;
  }
}

async function fichaParaAlteracao(
  tx: TransacaoFinanceira,
  escritorioId: bigint,
  id: bigint,
  travar: boolean,
) {
  const consulta = tx
    .select()
    .from(ficha)
    .where(escopoFicha(escritorioId, id));
  const [financeiro] = await (travar ? consulta.for("update") : consulta);
  if (!financeiro)
    throw new ErroNegocio(
      "levantamento_nao_encontrado",
      "Este pagamento não tem financeiro gerado.",
      404,
    );
  return financeiro;
}

async function travarSaidasDoLevantamento(
  tx: TransacaoFinanceira,
  financeiro: typeof ficha.$inferSelect,
) {
  const { id, escritorioId, contaPagarId } = financeiro;
  const cliente = await tx
    .select()
    .from(levantamentoContaCliente)
    .where(filtrosDaContaCliente(escritorioId, id))
    .for("update");
  const repasses = await tx
    .select()
    .from(repasseColaborador)
    .where(
      and(
        eq(repasseColaborador.escritorioId, escritorioId),
        eq(repasseColaborador.levantamentoFinanceiroId, id),
      ),
    )
    .for("update");
  const contasCliente = new Set(
    cliente.map(({ contaPagarId }) => contaPagarId),
  );
  if (contaPagarId) contasCliente.add(contaPagarId);
  const ids = [
    ...new Set([
      ...contasCliente,
      ...repasses.map((repasse) => repasse.contaPagarId),
    ]),
  ].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const saidas = [];
  for (const contaId of ids) {
    const contaGerada = await travarConta(tx, escritorioId, contaId);
    const parcelas = await obterParcelas(tx, contaGerada);
    if (await contaTemPagamento(tx, escritorioId, parcelas)) {
      if (contasCliente.has(contaId))
        conflitoLevantamento(
          "A conta a pagar ao cliente deste levantamento já foi paga (total ou parcialmente). Desquite o pagamento ao cliente antes de continuar.",
        );
      conflitoLevantamento(
        "Um repasse a colaborador já foi pago. Estorne o pagamento ao colaborador antes.",
      );
    }
    saidas.push({ conta: contaGerada, parcelas });
  }
  return saidas;
}

async function removerSaidas(
  tx: TransacaoFinanceira,
  ctx: Contexto,
  financeiro: typeof ficha.$inferSelect,
  saidas: Awaited<ReturnType<typeof travarSaidasDoLevantamento>>,
) {
  const { escritorioId, id } = financeiro;
  await tx
    .update(ficha)
    .set({ contaPagarId: null, extratoId: null })
    .where(and(eq(ficha.escritorioId, escritorioId), eq(ficha.id, id)));
  await tx
    .delete(levantamentoContaCliente)
    .where(filtrosDaContaCliente(escritorioId, id));
  await tx
    .delete(repasseColaborador)
    .where(
      and(
        eq(repasseColaborador.escritorioId, escritorioId),
        eq(repasseColaborador.levantamentoFinanceiroId, id),
      ),
    );
  for (const saida of saidas)
    await excluirContaGerada(tx, ctx, saida.conta, saida.parcelas);
}

export async function desquitarLevantamento(
  ctx: Contexto,
  pagamentoId: bigint,
  motivo: string,
) {
  exigirGeracao(ctx);
  const escritorioId = BigInt(ctx.escritorioId);
  const [registro] = await ctx.db
    .select({ financeiro: ficha, historica: requisicaoPagamento.historica })
    .from(ficha)
    .innerJoin(
      requisicaoPagamento,
      and(
        eq(requisicaoPagamento.escritorioId, escritorioId),
        eq(requisicaoPagamento.id, ficha.requisicaoPagamentoId),
      ),
    )
    .where(escopoFicha(escritorioId, pagamentoId));
  if (!registro)
    throw new ErroNegocio(
      "levantamento_nao_encontrado",
      "Este pagamento não tem financeiro gerado.",
      404,
    );
  exigirRequisicaoOperacional(registro);
  const { financeiro } = registro;
  if (!financeiro.contaReceberId)
    conflitoLevantamento("A ficha não tem conta a receber.");
  const [parcela] = await ctx.db
    .select({ id: lancamento.id })
    .from(lancamento)
    .where(
      and(
        eq(lancamento.escritorioId, escritorioId),
        eq(lancamento.contaId, financeiro.contaReceberId),
        eq(lancamento.parcela, 1),
      ),
    );
  if (!parcela) conflitoLevantamento("A conta a receber não tem parcela.");
  return desquitarParcela(ctx, financeiro.contaReceberId, parcela.id, motivo);
}

export async function desfazerLevantamento(ctx: Contexto, pagamentoId: bigint) {
  exigirGeracao(ctx);
  const escritorioId = BigInt(ctx.escritorioId);
  await ctx.db.transaction(async (tx) => {
    const anterior = await fichaParaAlteracao(tx, escritorioId, pagamentoId, false);
    // A baixa obtém a conta antes da ficha. Preserve a mesma ordem.
    const receber = anterior.contaReceberId
      ? await travarConta(tx, escritorioId, anterior.contaReceberId)
      : null;
    const atual = await lerPagamentoLevantamento(
      tx,
      escritorioId,
      pagamentoId,
      true,
    );
    exigirRequisicaoOperacional(atual.requisicao);
    const financeiro = await fichaParaAlteracao(tx, escritorioId, pagamentoId, true);
    if (financeiro.id !== anterior.id || financeiro.contaReceberId !== anterior.contaReceberId)
      conflitoLevantamento("O financeiro mudou. Recarregue a ficha antes de desfazer.");
    const parcelas = receber ? await obterParcelas(tx, receber) : [];
    const saidas = await travarSaidasDoLevantamento(tx, financeiro);
    if (receber && (await contaTemPagamento(tx, escritorioId, parcelas)))
      conflitoLevantamento(
        `A conta a receber nº ${receber.id} deste levantamento está quitada. Estorne ou desquite o recebimento antes de desfazer o financeiro.`,
      );
    await removerSaidas(tx, ctx, financeiro, saidas);
    await tx.delete(ficha).where(escopoFicha(escritorioId, pagamentoId));
    if (receber) await excluirContaGerada(tx, ctx, receber, parcelas);
    await atualizarRequisicao(tx, ctx, atual.credor);
    await registrarAuditoria(tx, ctx, {
      entidade: "levantamento_financeiro",
      entidadeId: financeiro.id,
      acao: "excluir",
      antes: financeiro,
    });
  });
}
