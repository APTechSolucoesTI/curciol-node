import {
  requisicaoPagamento,
  requisicaoPagamentoCliente,
  requisicaoPagamentoEtapa3,
  tiposRequisicaoPagamento,
} from "@curciol/db/schema";
import { dataISOEmSP } from "@curciol/shared/datas";
import { ErroNegocio } from "@curciol/shared/erros";
import { Money, normalizarMoedaTexto } from "@curciol/shared/money";
import { and, eq } from "drizzle-orm";
import type { TxProcessual } from "./dados-processo.ts";

export type Credor = typeof requisicaoPagamentoCliente.$inferSelect;
export type Pagamento = typeof requisicaoPagamentoEtapa3.$inferSelect;
export type Requisicao = typeof requisicaoPagamento.$inferSelect;

export function resumirAuditoriaCredor(credor: Credor) {
  return {
    pessoaId: credor.pessoaId,
    entidadeDevedoraId: credor.entidadeDevedoraId,
    statusId: credor.statusRequisicaoPagamentoId,
    statusAntesQuitadoId: credor.statusAntesQuitadoId,
    valor: credor.valor,
    dataBase: credor.dataBase,
    dataRequerimento: credor.dataRequerimento,
  };
}

// PENDENCIA PEND-046: os levantamentos da fase 09 implementam a consulta financeira.
export type DependenciasRequisicao = {
  clientesDoProcesso(
    tx: TxProcessual,
    escritorioId: bigint,
    processoId: bigint,
  ): Promise<bigint[]>;
  conferirFinanceiro(
    tx: TxProcessual,
    escritorioId: bigint,
    pagamentosIds: bigint[],
  ): Promise<
    {
      pagamentoId: bigint;
      contaQuitada: boolean;
    }[]
  >;
};

export const invalida = (mensagem: string) =>
  new ErroNegocio("requisicao_invalida", mensagem, 422);
export const conflito = (mensagem: string) =>
  new ErroNegocio("requisicao_em_conflito", mensagem, 409);
export const naoEncontrado = (mensagem: string) =>
  new ErroNegocio("requisicao_nao_encontrada", mensagem, 404);

export function moeda(valor: string | null | undefined, nome: string) {
  if (!valor?.trim()) return null;
  const normal = normalizarMoedaTexto(valor);
  if (normal === null) throw invalida(`Valor inválido em ${nome}.`);
  const quantia = Money.of(normal);
  if (quantia.compare("0") < 0)
    throw invalida(`O ${nome} não pode ser negativo.`);
  if (quantia.compare("999999999999.99") > 0)
    throw invalida(`O ${nome} está fora do intervalo permitido.`);
  return quantia.toString();
}

export function dataCivil(valor: string | null, nome: string) {
  if (valor === null) return valor;
  try {
    if (/^\d{4}-\d{2}-\d{2}$/u.test(valor) && dataISOEmSP(valor) === valor)
      return valor;
  } catch {
    // A data inválida é convertida em erro de negócio.
  }
  throw invalida(`Informe uma data válida para ${nome}.`);
}

export function filtroCredor(
  escritorioId: bigint,
  requisicaoId: bigint,
  id: bigint,
) {
  return and(
    eq(requisicaoPagamentoCliente.escritorioId, escritorioId),
    eq(requisicaoPagamentoCliente.requisicaoPagamentoId, requisicaoId),
    eq(requisicaoPagamentoCliente.id, id),
  );
}

export async function travarCredor(
  tx: TxProcessual,
  escritorioId: bigint,
  requisicaoId: bigint,
  credorId: bigint,
) {
  const [credor] = await tx
    .select()
    .from(requisicaoPagamentoCliente)
    .where(filtroCredor(escritorioId, requisicaoId, credorId))
    .for("update");
  if (!credor) throw naoEncontrado("Cliente da requisição não encontrado.");
  return credor;
}

export async function lerRequisicao(
  tx: TxProcessual,
  escritorioId: bigint,
  id: bigint,
) {
  const [encontrada] = await tx
    .select({
      requisicao: requisicaoPagamento,
      tipo: tiposRequisicaoPagamento.codigo,
    })
    .from(requisicaoPagamento)
    .innerJoin(
      tiposRequisicaoPagamento,
      and(
        eq(tiposRequisicaoPagamento.escritorioId, escritorioId),
        eq(
          tiposRequisicaoPagamento.id,
          requisicaoPagamento.tiposRequisicaoPagamentoId,
        ),
      ),
    )
    .where(
      and(
        eq(requisicaoPagamento.escritorioId, escritorioId),
        eq(requisicaoPagamento.id, id),
      ),
    );
  if (!encontrada)
    throw naoEncontrado("Requisição de pagamento não encontrada.");
  return encontrada;
}

export function exigirRequisicaoOperacional(requisicao: Pick<Requisicao, "historica">) {
  if (requisicao.historica)
    throw conflito("A requisição histórica está disponível somente para consulta.");
}
