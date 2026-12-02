import {
  requisicaoPagamento,
  requisicaoPagamentoCliente,
  requisicaoPagamentoEtapa3,
  statusRequisicaoPagamento,
} from "@curciol/db/schema";
import { and, asc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { registrarAuditoria } from "../auditoria.ts";
import type { Contexto } from "../contexto.ts";
import { autorProcessual, type TxProcessual } from "./dados-processo.ts";
import {
  conflito,
  filtroCredor,
  naoEncontrado,
  resumirAuditoriaCredor,
  type Credor,
  type DependenciasRequisicao,
} from "./requisicao-dados.ts";

export async function statusInicial(tx: TxProcessual, escritorioId: bigint) {
  const [inicial] = await tx
    .select()
    .from(statusRequisicaoPagamento)
    .where(
      and(
        eq(statusRequisicaoPagamento.escritorioId, escritorioId),
        isNull(statusRequisicaoPagamento.excluidoEm),
      ),
    )
    .orderBy(
      sql`case ${statusRequisicaoPagamento.codigo} when 'CADASTRADO' then 0 when 'RASCUNHO' then 1 else 2 end`,
      asc(statusRequisicaoPagamento.id),
    )
    .limit(1);
  if (!inicial)
    throw conflito(
      "Cadastre pelo menos um status em status_requisicao_pagamento.",
    );
  return inicial.id;
}

export async function motivoDaQuitacao(
  tx: TxProcessual,
  credor: Credor,
  deps: Pick<DependenciasRequisicao, "conferirFinanceiro">,
) {
  const pagamentos = await tx
    .select()
    .from(requisicaoPagamentoEtapa3)
    .where(
      and(
        eq(requisicaoPagamentoEtapa3.escritorioId, credor.escritorioId),
        eq(requisicaoPagamentoEtapa3.requisicaoPagamentoClienteId, credor.id),
        isNotNull(requisicaoPagamentoEtapa3.dataDeposito),
      ),
    )
    .orderBy(
      asc(requisicaoPagamentoEtapa3.numeroCiclo),
      asc(requisicaoPagamentoEtapa3.id),
    );
  const ultimo = pagamentos.at(-1);
  if (!ultimo) return "Nenhum pagamento lançado.";
  if (ultimo.possuiSaldo) return "Ainda há saldo remanescente a receber.";
  const financeiro = await deps.conferirFinanceiro(
    tx,
    credor.escritorioId,
    pagamentos.map(({ id }) => id),
  );
  const porPagamento = new Map(
    financeiro.map((item) => [item.pagamentoId, item.contaQuitada]),
  );
  if (pagamentos.some(({ id }) => !porPagamento.has(id)))
    return "Gere o financeiro de todos os pagamentos.";
  if (pagamentos.some(({ id }) => !porPagamento.get(id)))
    return "Quite a conta a receber de todos os pagamentos.";
  return null;
}

export async function aplicarQuitacao(
  tx: TxProcessual,
  ctx: Contexto,
  credor: Credor,
  deps: Pick<DependenciasRequisicao, "conferirFinanceiro">,
  escolhido?: bigint,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const [quitado] = await tx
    .select()
    .from(statusRequisicaoPagamento)
    .where(
      and(
        eq(statusRequisicaoPagamento.escritorioId, escritorioId),
        eq(statusRequisicaoPagamento.codigo, "QUITADO"),
        isNull(statusRequisicaoPagamento.excluidoEm),
      ),
    );
  let status = credor.statusRequisicaoPagamentoId;
  let anterior = credor.statusAntesQuitadoId;
  if (escolhido !== undefined && escolhido !== status) {
    const [opcao] = await tx
      .select({ id: statusRequisicaoPagamento.id })
      .from(statusRequisicaoPagamento)
      .where(
        and(
          eq(statusRequisicaoPagamento.escritorioId, escritorioId),
          eq(statusRequisicaoPagamento.id, escolhido),
          isNull(statusRequisicaoPagamento.excluidoEm),
        ),
      );
    if (!opcao) throw naoEncontrado("Status da requisição não encontrado.");
    if (quitado?.id === escolhido) {
      const motivo = await motivoDaQuitacao(tx, credor, deps);
      if (motivo)
        throw conflito(
          "O status Quitado ainda não pode ser escolhido: " + motivo,
        );
      anterior = status;
    } else {
      anterior = null;
    }
    status = escolhido;
  } else if (quitado) {
    const motivo = await motivoDaQuitacao(tx, credor, deps);
    if (!motivo && status !== quitado.id) {
      anterior = status;
      status = quitado.id;
    } else if (motivo && status === quitado.id && anterior !== null) {
      status = anterior;
      anterior = null;
    }
  }
  if (
    status === credor.statusRequisicaoPagamentoId &&
    anterior === credor.statusAntesQuitadoId
  )
    return credor;
  const [depois] = await tx
    .update(requisicaoPagamentoCliente)
    .set({
      statusRequisicaoPagamentoId: status,
      statusAntesQuitadoId: anterior,
      atualizadoEm: ctx.agora,
      atualizadoPor: autorProcessual(ctx),
    })
    .where(filtroCredor(escritorioId, credor.requisicaoPagamentoId, credor.id))
    .returning();
  await registrarAuditoria(tx, ctx, {
    entidade: "requisicao_pagamento_cliente",
    entidadeId: credor.id,
    acao: "alterar",
    antes: resumirAuditoriaCredor(credor),
    depois: resumirAuditoriaCredor(depois),
  });
  return depois;
}

export async function atualizarPorConta(
  tx: TxProcessual,
  ctx: Contexto,
  conta: {
    requisicaoPagamentoId: bigint | null;
    pessoaId: bigint;
    tipo: "receber" | "pagar" | "ambos";
  },
  deps: Pick<DependenciasRequisicao, "conferirFinanceiro">,
) {
  if (conta.tipo !== "receber" || conta.requisicaoPagamentoId === null) return;
  const escritorioId = BigInt(ctx.escritorioId);
  const [registro] = await tx
    .select({ credor: requisicaoPagamentoCliente })
    .from(requisicaoPagamentoCliente)
    .innerJoin(
      requisicaoPagamento,
      and(
        eq(requisicaoPagamento.escritorioId, escritorioId),
        eq(requisicaoPagamento.id, requisicaoPagamentoCliente.requisicaoPagamentoId),
        eq(requisicaoPagamento.historica, false),
      ),
    )
    .where(
      and(
        eq(requisicaoPagamentoCliente.escritorioId, escritorioId),
        eq(
          requisicaoPagamentoCliente.requisicaoPagamentoId,
          conta.requisicaoPagamentoId,
        ),
        eq(requisicaoPagamentoCliente.pessoaId, conta.pessoaId),
      ),
    )
    .for("update", { of: requisicaoPagamentoCliente });
  if (registro) await aplicarQuitacao(tx, ctx, registro.credor, deps);
}
