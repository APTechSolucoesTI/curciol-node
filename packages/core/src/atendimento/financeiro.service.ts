import {
  categoriaConta,
  conta,
  lancamento,
  lancamentoProfissional,
  tipoConta,
  tipoDocFinanceiroPadrao,
  tipoDocumentoFinanceiro,
  tipoPagamento,
} from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { Money } from "@curciol/shared/money";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { registrarAuditoria } from "../auditoria.ts";
import type { Contexto } from "../contexto.ts";
import {
  distribuirParcelas,
  exigirContaOperacional,
  filtroConta,
  filtroParcela,
  obterParcelas,
  recalcularConta,
  salvarDivisoes,
} from "../financeiro/conta.persistencia.ts";
import {
  comPagamentoParcial,
  hojeFinanceiro,
} from "../financeiro/conta.regras.ts";
import { criarConta } from "../financeiro/conta.service.ts";
import type { Atendimento, TxAtendimento } from "./ciclo.service.ts";

async function obterCadastros(tx: TxAtendimento, escritorioId: bigint) {
  const [categoria] = await tx
    .select({ id: categoriaConta.id })
    .from(categoriaConta)
    .where(
      and(
        eq(categoriaConta.escritorioId, escritorioId),
        eq(categoriaConta.codigo, "receita-servicos"),
        isNull(categoriaConta.excluidoEm),
      ),
    );
  const [pagamento] = await tx
    .select({ id: tipoPagamento.id })
    .from(tipoPagamento)
    .where(
      and(
        eq(tipoPagamento.escritorioId, escritorioId),
        eq(tipoPagamento.codigo, "dinheiro"),
        isNull(tipoPagamento.excluidoEm),
      ),
    );
  const [documento] = await tx
    .select({ id: tipoDocumentoFinanceiro.id })
    .from(tipoDocumentoFinanceiro)
    .innerJoin(
      tipoDocFinanceiroPadrao,
      and(
        eq(tipoDocFinanceiroPadrao.escritorioId, escritorioId),
        eq(tipoDocFinanceiroPadrao.id, tipoDocumentoFinanceiro.padraoId),
        eq(tipoDocFinanceiroPadrao.codigo, "atendimento"),
        isNull(tipoDocFinanceiroPadrao.excluidoEm),
      ),
    )
    .innerJoin(
      tipoConta,
      and(
        eq(tipoConta.escritorioId, escritorioId),
        eq(tipoConta.id, tipoDocumentoFinanceiro.tipoContaId),
        inArray(tipoConta.codigo, ["receber", "ambos"]),
        isNull(tipoConta.excluidoEm),
      ),
    )
    .where(
      and(
        eq(tipoDocumentoFinanceiro.escritorioId, escritorioId),
        isNull(tipoDocumentoFinanceiro.excluidoEm),
      ),
    )
    .orderBy(desc(tipoDocumentoFinanceiro.id))
    .limit(1);
  if (!categoria || !pagamento || !documento)
    throw new ErroNegocio(
      "financeiro_atendimento_incompleto",
      "Configure a categoria de receita, o documento de atendimento e o pagamento em dinheiro.",
      422,
    );
  return { categoria, documento, pagamento };
}

export async function sincronizarContaAvulsa(
  tx: TxAtendimento,
  ctx: Contexto,
  registro: Atendimento,
) {
  const { escritorioId, clienteId, profissionalId, valorTotal } = registro;
  const semValor = Money.of(valorTotal).isZero();
  const divisao = {
    pessoaId: profissionalId,
    percentual: "100",
    valor: valorTotal,
  };
  const [atual] = await tx
    .select()
    .from(conta)
    .where(
      and(
        eq(conta.escritorioId, escritorioId),
        eq(conta.atendimentoId, registro.id),
      ),
    )
    .orderBy(conta.id)
    .limit(1)
    .for("update");
  if (!atual) {
    if (semValor) return;
    const { categoria, documento, pagamento } = await obterCadastros(
      tx,
      escritorioId,
    );
    await criarConta(
      ctx,
      {
        tipo: "receber",
        pessoaId: clienteId,
        categoriaContaId: categoria.id,
        tipoDocumentoFinanceiroId: documento.id,
        descricao: "Atendimento: #" + registro.id,
        profissionais: [divisao],
        plano: {
          forma: "simples",
          vencimento: hojeFinanceiro(ctx.agora),
          valor: valorTotal,
          tipoPagamentoId: pagamento.id,
        },
      },
      { tx, atendimentoId: registro.id, profissionalId },
    );
    return;
  }
  if (
    atual.totalConta === valorTotal &&
    atual.pessoaId === clienteId &&
    atual.profissionalId === profissionalId
  )
    return;
  exigirContaOperacional(atual);
  const parcelas = await obterParcelas(tx, atual);
  if (
    parcelas.length !== 1 ||
    parcelas.some((p) => p.dtPagamento || p.extratoId || comPagamentoParcial(p))
  )
    throw new ErroNegocio(
      "atendimento_com_pagamento",
      "O financeiro possui pagamento ou parcelas diferentes da cobrança original.",
      409,
    );
  const [parcela] = parcelas;
  const usuarioId = BigInt(ctx.usuario.id);
  const motivo = "Anotação sem valor a receber.";
  if (
    atual.canceladoEm ||
    (parcela.canceladoEm && parcela.motivoCancelamento !== motivo)
  )
    throw new ErroNegocio(
      "atendimento_conta_cancelada",
      "A cobrança do atendimento foi cancelada.",
      409,
    );
  const [lancamentoAtual] = await tx
    .update(lancamento)
    .set({
      valor: valorTotal,
      valorTotal,
      saldo: null,
      canceladoEm: semValor ? ctx.agora : null,
      canceladoPor: semValor ? usuarioId : null,
      motivoCancelamento: semValor ? motivo : null,
      atualizadoEm: ctx.agora,
      atualizadoPor: usuarioId,
    })
    .where(filtroParcela(escritorioId, parcela.id))
    .returning();
  await registrarAuditoria(tx, ctx, {
    entidade: "lancamento",
    entidadeId: parcela.id,
    acao: "alterar",
    antes: parcela,
    depois: lancamentoAtual,
  });
  const [base] = await tx
    .update(conta)
    .set({ pessoaId: clienteId, profissionalId })
    .where(filtroConta(escritorioId, atual.id))
    .returning();
  await salvarDivisoes(tx, ctx, base, [divisao]);
  const filtroRateio = and(
    eq(lancamentoProfissional.escritorioId, escritorioId),
    eq(lancamentoProfissional.lancamentoId, parcela.id),
  );
  const rateios = await tx
    .select({ id: lancamentoProfissional.id })
    .from(lancamentoProfissional)
    .where(filtroRateio);
  if (rateios.length > 1)
    throw new ErroNegocio(
      "atendimento_com_rateio",
      "A parcela possui um rateio diferente da cobrança original.",
      409,
    );
  if (rateios.length)
    await tx
      .update(lancamentoProfissional)
      .set({
        ...divisao,
        atualizadoPor: usuarioId,
        atualizadoEm: ctx.agora,
      })
      .where(filtroRateio);
  else await distribuirParcelas(tx, ctx, base, [lancamentoAtual], [divisao]);
  const depois = await recalcularConta(tx, ctx, base);
  await registrarAuditoria(tx, ctx, {
    entidade: "conta",
    entidadeId: atual.id,
    acao: "alterar",
    antes: atual,
    depois,
  });
}
