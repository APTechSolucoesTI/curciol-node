import {
  extrato,
  levantamentoContaCliente as vinculo,
  levantamentoFinanceiro as ficha,
  repasseColaborador as repasse,
  requisicaoPagamentoCliente,
} from "@curciol/db/schema";
import { Money } from "@curciol/shared/money";
import { and, desc, eq, inArray, or } from "drizzle-orm";
import type { Contexto } from "../contexto.ts";
import {
  obterParcelas,
  obterTipoConta,
  travarConta,
  type Conta,
  type TransacaoFinanceira,
} from "../financeiro/conta.persistencia.ts";
import type { Parcela } from "../financeiro/conta.regras.ts";
import { conflitoLevantamento } from "./levantamento-contexto.ts";
import {
  carimbo,
  contaTemPagamento,
  criarContaComParcela,
  excluirContaGerada,
} from "./levantamento-contas.ts";

type Movimento = typeof extrato.$inferSelect;
const zero = Money.of("0");

async function fichaDaConta(
  tx: TransacaoFinanceira,
  escritorioId: bigint,
  contaId: bigint,
) {
  const [financeiro] = await tx
    .select()
    .from(ficha)
    .where(
      and(
        eq(ficha.escritorioId, escritorioId),
        eq(ficha.contaReceberId, contaId),
      ),
    )
    .orderBy(desc(ficha.id))
    .limit(1)
    .for("update");
  return financeiro ?? null;
}

export async function registrarRecebimentoLevantamento(
  tx: TransacaoFinanceira,
  ctx: Contexto,
  recebivel: Conta,
  parcela: Parcela,
  movimento: Movimento,
  parcial: boolean,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const financeiro = await fichaDaConta(tx, escritorioId, recebivel.id);
  if (!financeiro) return;
  const escopoFicha = and(
    eq(ficha.escritorioId, escritorioId),
    eq(ficha.id, financeiro.id),
  );
  if (!parcial)
    await tx.update(ficha).set({ extratoId: movimento.id }).where(escopoFicha);
  if (Money.of(financeiro.z).compare(zero) <= 0) return;
  const {
    clienteCategoriaContaId,
    clienteTipoDocumentoId,
    clienteTipoPagamentoId,
  } = financeiro;
  if (!clienteTipoDocumentoId)
    conflitoLevantamento(
      "Configure o documento da conta do cliente antes de quitar o levantamento.",
    );
  const saidas = await tx
    .select()
    .from(vinculo)
    .where(
      and(
        eq(vinculo.escritorioId, escritorioId),
        eq(vinculo.levantamentoFinanceiroId, financeiro.id),
      ),
    );
  if (
    saidas.some(
      ({ extratoRecebimentoId }) => extratoRecebimentoId === movimento.id,
    )
  )
    return;
  const restante = Money.of(financeiro.z).minus(
    saidas.reduce((soma, { valor }) => soma.plus(valor), zero),
  );
  if (restante.compare(zero) <= 0) return;
  const proporcionado = parcial
    ? Money.of(financeiro.z)
        .times(movimento.entradaValor)
        .div(financeiro.valorLevantado)
        .round()
    : restante;
  const valor = proporcionado.compare(restante) < 0 ? proporcionado : restante;
  if (valor.compare(zero) <= 0) return;
  const data = movimento.dataBaixa ?? financeiro.dataLevantamento;
  const credor = await clienteDoLevantamento(tx, financeiro);
  const pagamentoId = clienteTipoPagamentoId ?? parcela.tipoPagamentoId;
  const novo = await criarContaComParcela(
    tx,
    ctx,
    {
      pessoaId: credor,
      tipoContaId: await obterTipoConta(tx, escritorioId, "pagar"),
      categoriaContaId: clienteCategoriaContaId ?? recebivel.categoriaContaId,
      tipoDocumentoFinanceiroId: clienteTipoDocumentoId,
      descricao: recebivel.descricao,
      totalConta: valor.toString(),
      contaOrigemId: recebivel.id,
      dataBaixaOrigem: data,
      dataEmissao: data,
      contaCaixaId: recebivel.contaCaixaId,
      contratoId: recebivel.contratoId,
      processoId: recebivel.processoId,
      requisicaoPagamentoId: recebivel.requisicaoPagamentoId,
    },
    pagamentoId,
    financeiro.clienteVencimento ?? data,
  );
  await tx.insert(vinculo).values({
    ...carimbo(ctx),
    levantamentoFinanceiroId: financeiro.id,
    contaPagarId: novo.conta.id,
    lancamentoPagarId: novo.parcela.id,
    contaReceberId: recebivel.id,
    lancamentoReceberId: parcela.id,
    extratoRecebimentoId: movimento.id,
    valor: valor.toString(),
    valorRecebido: movimento.entradaValor,
    dataRecebimento: data,
  });
  await tx
    .update(ficha)
    .set({ contaPagarId: novo.conta.id })
    .where(escopoFicha);
}

async function clienteDoLevantamento(
  tx: TransacaoFinanceira,
  financeiro: NonNullable<Awaited<ReturnType<typeof fichaDaConta>>>,
) {
  const [registro] = await tx
    .select({ id: requisicaoPagamentoCliente.pessoaId })
    .from(requisicaoPagamentoCliente)
    .where(
      and(
        eq(requisicaoPagamentoCliente.escritorioId, financeiro.escritorioId),
        eq(
          requisicaoPagamentoCliente.id,
          financeiro.requisicaoPagamentoClienteId,
        ),
      ),
    );
  if (!registro)
    conflitoLevantamento("O levantamento não possui cliente vinculado.");
  return registro.id;
}

export async function exigirContaGeradaEditavel(
  tx: TransacaoFinanceira,
  escritorioId: bigint,
  contaId: bigint,
) {
  const [levantamento] = await tx
    .select({ id: ficha.id })
    .from(ficha)
    .where(
      and(
        eq(ficha.escritorioId, escritorioId),
        or(eq(ficha.contaReceberId, contaId), eq(ficha.contaPagarId, contaId)),
      ),
    )
    .limit(1);
  const [parcial] = levantamento
    ? []
    : await tx
        .select({ id: vinculo.id })
        .from(vinculo)
        .where(
          and(
            eq(vinculo.escritorioId, escritorioId),
            eq(vinculo.contaPagarId, contaId),
          ),
        )
        .limit(1);
  if (levantamento || parcial)
    conflitoLevantamento(
      'Conta gerada pelo financeiro do levantamento. Para corrigir, use "Desfazer financeiro" no pagamento da requisição.',
    );
  const [colaborador] = await tx
    .select({ id: repasse.id })
    .from(repasse)
    .where(
      and(
        eq(repasse.escritorioId, escritorioId),
        eq(repasse.contaPagarId, contaId),
      ),
    )
    .limit(1);
  if (colaborador)
    conflitoLevantamento(
      "A conta de repasse acompanha o recebimento que a gerou. Desquite a parcela recebida antes de corrigir a conta.",
    );
}

export async function retirarRecebimentoLevantamento(
  tx: TransacaoFinanceira,
  ctx: Contexto,
  parcela: Parcela,
  movimento: Movimento,
  parcial: boolean,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const financeiro = await fichaDaConta(tx, escritorioId, parcela.contaId);
  if (!financeiro) return;
  const saidas = await tx
    .select()
    .from(vinculo)
    .where(
      and(
        eq(vinculo.escritorioId, escritorioId),
        eq(vinculo.levantamentoFinanceiroId, financeiro.id),
      ),
    )
    .orderBy(desc(vinculo.id))
    .for("update");
  const colaboradores = await tx
    .select()
    .from(repasse)
    .where(
      and(
        eq(repasse.escritorioId, escritorioId),
        eq(repasse.levantamentoFinanceiroId, financeiro.id),
        eq(repasse.extratoRecebimentoId, movimento.id),
      ),
    )
    .for("update");
  const acompanhaRecebimento = (saida: (typeof saidas)[number]) =>
    saida.extratoRecebimentoId === movimento.id ||
    (saida.extratoRecebimentoId === null &&
      saida.lancamentoReceberId === parcela.id);
  const remover = saidas.filter(acompanhaRecebimento);
  const manter = saidas.filter((saida) => !acompanhaRecebimento(saida));
  const idsCliente = (parcial ? remover : saidas).map(
    ({ contaPagarId }) => contaPagarId,
  );
  const semVinculoImportado =
    !saidas.length &&
    financeiro.contaPagarId &&
    (financeiro.extratoId === movimento.id ||
      (!parcial && financeiro.extratoId === null))
      ? financeiro.contaPagarId
      : null;
  if (semVinculoImportado) idsCliente.push(semVinculoImportado);
  const idsRemover = new Set([
    ...remover.map(({ contaPagarId }) => contaPagarId),
    ...colaboradores.map(({ contaPagarId }) => contaPagarId),
    ...(semVinculoImportado ? [semVinculoImportado] : []),
  ]);
  const idsConta = [...new Set([...idsCliente, ...idsRemover])].sort((a, b) =>
    a < b ? -1 : a > b ? 1 : 0,
  );
  const contas = [];
  for (const id of idsConta) {
    const saida = await travarConta(tx, escritorioId, id);
    const parcelas = await obterParcelas(tx, saida);
    if (await contaTemPagamento(tx, escritorioId, parcelas)) {
      if (idsCliente.includes(id))
        conflitoLevantamento(
          "A conta a pagar ao cliente já foi paga, no todo ou em parte. Desquite o pagamento ao cliente antes de continuar.",
        );
      conflitoLevantamento(
        "Um repasse a colaborador já foi pago. Estorne o pagamento ao colaborador antes.",
      );
    }
    if (idsRemover.has(id)) contas.push({ saida, parcelas });
  }
  if (idsRemover.size || financeiro.extratoId === movimento.id)
    await tx
      .update(ficha)
      .set({
        contaPagarId: manter[0]?.contaPagarId ?? null,
        extratoId:
          financeiro.extratoId === movimento.id ? null : financeiro.extratoId,
      })
      .where(
        and(eq(ficha.escritorioId, escritorioId), eq(ficha.id, financeiro.id)),
      );
  if (remover.length)
    await tx.delete(vinculo).where(
      and(
        eq(vinculo.escritorioId, escritorioId),
        inArray(
          vinculo.id,
          remover.map(({ id }) => id),
        ),
      ),
    );
  if (colaboradores.length)
    await tx.delete(repasse).where(
      and(
        eq(repasse.escritorioId, escritorioId),
        inArray(
          repasse.id,
          colaboradores.map(({ id }) => id),
        ),
      ),
    );
  for (const { saida, parcelas } of contas)
    await excluirContaGerada(tx, ctx, saida, parcelas);
}
