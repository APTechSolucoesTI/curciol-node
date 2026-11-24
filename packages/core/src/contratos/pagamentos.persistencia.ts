import {
  contratoPagamentoEvento,
  contratoPagamentoIndexador,
  contratoPagamentoOpcao,
  contratoPagamentoParcela,
  lancamento,
  statusContratoPagamento,
  unidadeIndexador,
} from "@curciol/db/schema";
import { and, eq, exists, isNull } from "drizzle-orm";
import type { Contexto } from "../contexto.ts";
import type {
  ConsultaProcessual,
  TxProcessual,
} from "../processos/dados-processo.ts";
import {
  autorContrato,
  conflitoContrato,
  contratoNaoEncontrado,
} from "./dados-contrato.ts";
import {
  contratoInvalido,
  descreverPagamentoContrato,
  normalizarPagamentoContrato,
  type EntradaPagamentoContrato,
} from "./pagamentos.ts";

export function filtroPagamentos(escritorioId: bigint, contratoId: bigint) {
  return and(
    eq(contratoPagamentoParcela.escritorioId, escritorioId),
    eq(contratoPagamentoParcela.contratoId, contratoId),
  );
}

export function pagamentosDoContrato(
  db: ConsultaProcessual,
  escritorioId: bigint,
  contratoId: bigint,
) {
  const temLancamentos = db
    .select({ id: lancamento.id })
    .from(lancamento)
    .where(
      and(
        eq(lancamento.escritorioId, contratoPagamentoParcela.escritorioId),
        eq(lancamento.contratoParcelaId, contratoPagamentoParcela.id),
      ),
    );
  return db
    .select({
      pagamento: contratoPagamentoParcela,
      status: statusContratoPagamento.codigo,
      temLancamentos: exists(temLancamentos).mapWith(Boolean),
    })
    .from(contratoPagamentoParcela)
    .leftJoin(
      statusContratoPagamento,
      and(
        eq(
          statusContratoPagamento.escritorioId,
          contratoPagamentoParcela.escritorioId,
        ),
        eq(
          statusContratoPagamento.id,
          contratoPagamentoParcela.statusContratoPagamentoId,
        ),
      ),
    )
    .where(filtroPagamentos(escritorioId, contratoId))
    .orderBy(contratoPagamentoParcela.id);
}

export function pagamentoComFinanceiro(
  dados: Awaited<ReturnType<typeof pagamentosDoContrato>>[number],
) {
  return (
    dados.temLancamentos ||
    dados.status === "gerado" ||
    dados.status === "gerado_com_saldo"
  );
}

type CatalogoPagamento =
  | typeof contratoPagamentoOpcao
  | typeof contratoPagamentoEvento
  | typeof contratoPagamentoIndexador
  | typeof unidadeIndexador;

async function obterReferencia<T extends CatalogoPagamento>(
  tx: TxProcessual,
  tabela: T,
  escritorioId: bigint,
  id: bigint | null,
  anterior?: bigint | null,
): Promise<T["$inferSelect"] | undefined> {
  if (id === null) return undefined;
  const [registro] = await tx
    .select()
    .from(tabela as CatalogoPagamento)
    .where(
      and(
        eq(tabela.escritorioId, escritorioId),
        eq(tabela.id, id),
        id === anterior ? undefined : isNull(tabela.excluidoEm),
      ),
    );
  if (!registro) contratoNaoEncontrado();
  return registro as T["$inferSelect"];
}

export async function salvarPagamentosContrato(
  tx: TxProcessual,
  ctx: Contexto,
  contratoId: bigint,
  entradas: EntradaPagamentoContrato[],
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const anteriores = await pagamentosDoContrato(tx, escritorioId, contratoId);
  const porId = new Map(
    anteriores.map((registro) => [registro.pagamento.id, registro]),
  );
  const recebidos = new Set<bigint>();
  for (const entrada of entradas) {
    const registro =
      entrada.id === undefined ? undefined : porId.get(entrada.id);
    const anterior = registro?.pagamento;
    if (entrada.id !== undefined) {
      if (!anterior) contratoNaoEncontrado();
      if (recebidos.has(entrada.id))
        contratoInvalido("Um pagamento foi repetido.");
      recebidos.add(entrada.id);
    }
    const opcao = await obterReferencia(
      tx,
      contratoPagamentoOpcao,
      escritorioId,
      entrada.contratoOpcaoPagamentoId,
      anterior?.contratoOpcaoPagamentoId,
    );
    if (!opcao) contratoInvalido("Informe uma opção de pagamento.");
    const campos = normalizarPagamentoContrato(opcao, entrada);
    if (
      registro &&
      anterior &&
      pagamentoComFinanceiro(registro) &&
      (anterior.contratoOpcaoPagamentoId !== opcao.id ||
        anterior.valor !== campos.valor ||
        (anterior.numeroParcelas ?? 1) !== campos.numeroParcelas ||
        anterior.dataPagamento !== campos.dataPagamento)
    )
      conflitoContrato(
        "Desfaça o financeiro antes de alterar a opção, o valor, as parcelas ou a data do pagamento.",
      );

    const [evento, indexador, unidade] = await Promise.all([
      obterReferencia(
        tx,
        contratoPagamentoEvento,
        escritorioId,
        campos.contratoEventoId,
        anterior?.contratoEventoId,
      ),
      obterReferencia(
        tx,
        contratoPagamentoIndexador,
        escritorioId,
        campos.contratoIndexadorId,
        anterior?.contratoIndexadorId,
      ),
      obterReferencia(
        tx,
        unidadeIndexador,
        escritorioId,
        campos.unidadeIndexadorId,
        anterior?.unidadeIndexadorId,
      ),
    ]);
    const descritivoEditado =
      !entrada.regerarDescritivo &&
      (entrada.descritivo !== undefined ||
        anterior?.descritivoEditado === true);
    const descritivo = descritivoEditado
      ? (entrada.descritivo ?? anterior?.descritivo ?? "")
      : descreverPagamentoContrato(opcao, campos, {
          evento: evento?.nome,
          indexador: indexador?.nome,
          unidade,
        });
    const dados = {
      ...campos,
      contratoOpcaoPagamentoId: opcao.id,
      descritivo,
      descritivoEditado,
    };
    if (anterior) {
      await tx
        .update(contratoPagamentoParcela)
        .set({
          ...dados,
          atualizadoEm: ctx.agora,
          atualizadoPor: autorContrato(ctx),
        })
        .where(
          and(
            filtroPagamentos(escritorioId, contratoId),
            eq(contratoPagamentoParcela.id, anterior.id),
          ),
        );
    } else {
      await tx
        .insert(contratoPagamentoParcela)
        .values({
          ...dados,
          escritorioId,
          contratoId,
          criadoEm: ctx.agora,
          criadoPor: autorContrato(ctx),
        });
    }
  }
  for (const registro of anteriores) {
    if (recebidos.has(registro.pagamento.id)) continue;
    if (pagamentoComFinanceiro(registro))
      conflitoContrato("Desfaça o financeiro antes de excluir este pagamento.");
    await tx
      .delete(contratoPagamentoParcela)
      .where(
        and(
          filtroPagamentos(escritorioId, contratoId),
          eq(contratoPagamentoParcela.id, registro.pagamento.id),
        ),
      );
  }
}
