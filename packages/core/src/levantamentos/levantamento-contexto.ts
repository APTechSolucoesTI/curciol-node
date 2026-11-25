import {
  contrato,
  contratoPagamentoOpcao,
  contratoPagamentoParcela,
  contratoPessoa,
  contratoProcesso,
  contratoRepasse,
  levantamentoFinanceiro,
  parceriaLevantamento,
  parceriaLevantamentoParticipante,
  pessoa,
  processo,
  processoVinculo,
  requisicaoPagamento,
  requisicaoPagamentoCliente,
  requisicaoPagamentoEtapa3,
  tiposRequisicaoPagamento,
  unidadeIndexador,
} from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { Money } from "@curciol/shared/money";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { TransacaoFinanceira } from "../financeiro/conta.persistencia.ts";

const etapa = requisicaoPagamentoEtapa3;
const ficha = levantamentoFinanceiro;
const credor = requisicaoPagamentoCliente;
const requisicao = requisicaoPagamento;
const cliente = alias(pessoa, "levantamento_cliente");
const entidade = alias(pessoa, "levantamento_devedor");

export function pagamentoElegivel(pagamento: Pick<typeof etapa.$inferSelect, "dataDeposito" | "valorBrutoDepositado" | "valorMle">) {
  return Boolean(pagamento.dataDeposito) &&
    Money.of(pagamento.valorBrutoDepositado ?? "0").compare("0") > 0 &&
    Money.of(pagamento.valorMle ?? "0").compare("0") > 0;
}

export function invalidoLevantamento(mensagem: string): never {
  throw new ErroNegocio("levantamento_invalido", mensagem, 422);
}

export function conflitoLevantamento(mensagem: string): never {
  throw new ErroNegocio("levantamento_conflito", mensagem, 409);
}

export function escopoFicha(escritorioId: bigint, pagamentoId: bigint) {
  return and(
    eq(ficha.escritorioId, escritorioId),
    eq(ficha.requisicaoPagamentoEtapa3Id, pagamentoId),
  );
}

async function gruposDeProcessos(
  tx: TransacaoFinanceira,
  escritorioId: bigint,
  doPagamento: bigint,
  daRequisicao: bigint,
) {
  const visitados = new Set<bigint>();
  const grupos: bigint[][] = [];
  const pais = new Map<bigint, bigint>();
  let fronteiras = [[doPagamento], [daRequisicao]];
  while (fronteiras.some((ids) => ids.length)) {
    const nivel = fronteiras.map((ids) =>
      [...new Set(ids)].filter((id) => {
        if (visitados.has(id)) return false;
        visitados.add(id);
        return true;
      }),
    );
    grupos.push(...nivel.filter((ids) => ids.length));
    const ids = nivel.flat();
    if (!ids.length) break;
    const vinculos = await tx
      .select({
        filho: processoVinculo.processoIncidenteId,
        pai: processoVinculo.processoPrincipalId,
      })
      .from(processoVinculo)
      .where(
        and(
          eq(processoVinculo.escritorioId, escritorioId),
          inArray(processoVinculo.processoIncidenteId, ids),
        ),
      )
      .orderBy(asc(processoVinculo.id));
    for (const { filho, pai } of vinculos) pais.set(filho, pai);
    fronteiras = nivel.map((origens) =>
      vinculos
        .filter(({ filho }) => origens.includes(filho))
        .map(({ pai }) => pai),
    );
  }
  let raiz = doPagamento;
  const anteriores = new Set([raiz]);
  for (let pai = pais.get(raiz); pai !== undefined; pai = pais.get(raiz)) {
    if (anteriores.has(pai)) break;
    anteriores.add(pai);
    raiz = pai;
  }
  return { grupos, raiz };
}

async function contratosDosProcessos(
  tx: TransacaoFinanceira,
  escritorioId: bigint,
  clienteId: bigint,
  grupos: bigint[][],
) {
  if (!grupos.length) return [];
  const rows = await tx
    .selectDistinct({
      id: contrato.id,
      numero: contrato.numero,
      processoId: contratoProcesso.processoId,
    })
    .from(contratoProcesso)
    .innerJoin(
      contrato,
      and(
        eq(contrato.escritorioId, escritorioId),
        eq(contrato.id, contratoProcesso.contratoId),
      ),
    )
    .innerJoin(
      contratoPessoa,
      and(
        eq(contratoPessoa.escritorioId, escritorioId),
        eq(contratoPessoa.contratoId, contrato.id),
        eq(contratoPessoa.clienteId, clienteId),
      ),
    )
    .where(
      and(
        eq(contratoProcesso.escritorioId, escritorioId),
        inArray(contratoProcesso.processoId, grupos.flat()),
      ),
    )
    .orderBy(asc(contrato.id));
  for (const ids of grupos) {
    const elegiveis = new Map(
      rows
        .filter(({ processoId }) => ids.includes(processoId))
        .map(({ id, numero }) => [id, { id, numero }]),
    );
    if (elegiveis.size) return [...elegiveis.values()];
  }
  return [];
}

export async function lerPagamentoLevantamento(
  tx: TransacaoFinanceira,
  escritorioId: bigint,
  pagamentoId: bigint,
  travar = false,
) {
  const escopo = and(
    eq(etapa.escritorioId, escritorioId),
    eq(etapa.id, pagamentoId),
  );
  if (travar) {
    const origem = tx
      .select({ id: etapa.requisicaoPagamentoClienteId })
      .from(etapa)
      .where(escopo);
    await tx
      .select({ id: credor.id })
      .from(credor)
      .where(
        and(eq(credor.escritorioId, escritorioId), inArray(credor.id, origem)),
      )
      .for("update");
  }
  const query = tx
    .select({
      pagamento: etapa,
      credor,
      requisicao,
      requisicaoTipo: tiposRequisicaoPagamento.nome,
      clienteNome: cliente.nome,
      devedorNome: entidade.nome,
      processo,
    })
    .from(etapa)
    .innerJoin(
      credor,
      and(
        eq(credor.escritorioId, escritorioId),
        eq(credor.id, etapa.requisicaoPagamentoClienteId),
      ),
    )
    .innerJoin(
      requisicao,
      and(
        eq(requisicao.escritorioId, escritorioId),
        eq(requisicao.id, credor.requisicaoPagamentoId),
      ),
    )
    .innerJoin(
      tiposRequisicaoPagamento,
      and(
        eq(tiposRequisicaoPagamento.escritorioId, escritorioId),
        eq(tiposRequisicaoPagamento.id, requisicao.tiposRequisicaoPagamentoId),
      ),
    )
    .innerJoin(
      cliente,
      and(
        eq(cliente.escritorioId, escritorioId),
        eq(cliente.id, credor.pessoaId),
      ),
    )
    .innerJoin(
      entidade,
      and(
        eq(entidade.escritorioId, escritorioId),
        eq(entidade.id, credor.entidadeDevedoraId),
      ),
    )
    .innerJoin(
      processo,
      and(
        eq(processo.escritorioId, escritorioId),
        eq(processo.id, etapa.processoFilhoId),
      ),
    )
    .where(escopo);
  const [atual] = await (travar ? query.for("update", { of: etapa }) : query);
  if (!atual)
    throw new ErroNegocio(
      "pagamento_nao_encontrado",
      "Pagamento não encontrado.",
      404,
    );
  return atual;
}

export async function contextoDoLevantamento(
  tx: TransacaoFinanceira,
  escritorioId: bigint,
  atual: Awaited<ReturnType<typeof lerPagamentoLevantamento>>,
) {
  const { pagamento, credor, requisicao, processo } = atual;
  const [[numero], [financeiro], hierarquia] = await Promise.all([
    tx
      .select({ ordem: sql<number>`count(*)::int` })
      .from(etapa)
      .where(
        and(
          eq(etapa.escritorioId, escritorioId),
          eq(etapa.requisicaoPagamentoClienteId, credor.id),
          sql`(coalesce(${etapa.numeroCiclo}, 1), ${etapa.id}) <= (${pagamento.numeroCiclo ?? 1}, ${pagamento.id})`,
        ),
      ),
    tx.select().from(ficha).where(escopoFicha(escritorioId, pagamento.id)),
    gruposDeProcessos(tx, escritorioId, processo.id, requisicao.processoId),
  ]);
  const contratos = await contratosDosProcessos(
    tx,
    escritorioId,
    credor.pessoaId,
    hierarquia.grupos,
  );
  const [raiz] =
    hierarquia.raiz === processo.id
      ? [processo]
      : await tx
          .select({
            dataDistribuicaoProtocolo: processoRaiz.dataDistribuicaoProtocolo,
          })
          .from(processoRaiz)
          .where(
            and(
              eq(processoRaiz.escritorioId, escritorioId),
              eq(processoRaiz.id, hierarquia.raiz),
            ),
          );
  const { descontoPrevidenciario, descontoAssistencial, descontoIrrf } =
    pagamento;
  return {
    ...atual,
    financeiro: financeiro ?? null,
    contratos,
    contratoSugeridoId: contratos.length === 1 ? contratos[0].id : null,
    ordem: numero.ordem,
    dataDistribuicaoSugerida: raiz?.dataDistribuicaoProtocolo ?? null,
    descontosPagamento: [
      descontoPrevidenciario,
      descontoAssistencial,
      descontoIrrf,
    ].some((valor) => valor !== null)
      ? { descontoPrevidenciario, descontoAssistencial, descontoIrrf }
      : null,
    numeroProcesso:
      processo.numeroCnjNumero ?? processo.numeroOutro ?? String(processo.id),
  };
}

const processoRaiz = processo;

export async function honorariosSugeridos(
  tx: TransacaoFinanceira,
  escritorioId: bigint,
  contratoId: bigint,
) {
  const t = contratoPagamentoParcela;
  const op = contratoPagamentoOpcao;
  const unidade = unidadeIndexador;
  const condicoes = await tx
    .select({ valor: t.complementoIndexador, opcao: op.nome })
    .from(t)
    .innerJoin(
      op,
      and(
        eq(op.escritorioId, escritorioId),
        eq(op.id, t.contratoOpcaoPagamentoId),
        eq(op.recebeIndexador, true),
      ),
    )
    .innerJoin(
      unidade,
      and(
        eq(unidade.escritorioId, escritorioId),
        eq(unidade.id, t.unidadeIndexadorId),
        eq(unidade.simbolo, "%"),
      ),
    )
    .where(and(eq(t.escritorioId, escritorioId), eq(t.contratoId, contratoId)));
  const percentuais = new Set<string>();
  for (const { valor, opcao } of condicoes) {
    const nome = opcao
      .normalize("NFD")
      .replace(/\p{M}+/gu, "")
      .toLowerCase()
      .replace(/[^a-z ]/gu, " ")
      .replace(/\s+/gu, " ")
      .trim();
    if (nome !== "honorarios finais com indexador") continue;
    const numero = valor?.replace(/[%\s]/gu, "").replace(",", ".");
    if (!numero || !/^\d+(?:\.\d{1,8})?$/u.test(numero)) return null;
    const percentual = Money.of(numero);
    if (percentual.compare("100") > 0) return null;
    percentuais.add(percentual.toString(8).replace(/\.?0+$/u, ""));
  }
  return percentuais.size === 1 ? [...percentuais][0] : null;
}

export async function parceriaSugerida(
  tx: TransacaoFinanceira,
  escritorioId: bigint,
  contratoId: bigint,
) {
  const repasses = await tx
    .select({
      pessoaId: contratoRepasse.pessoaId,
      percentual: contratoRepasse.percentual,
    })
    .from(contratoRepasse)
    .where(
      and(
        eq(contratoRepasse.escritorioId, escritorioId),
        eq(contratoRepasse.contratoId, contratoId),
      ),
    );
  if (
    !repasses.length ||
    repasses.some(({ percentual }) => percentual === null)
  )
    return null;
  const porPessoa = new Map(
    repasses.map(({ pessoaId, percentual }) => [pessoaId, percentual]),
  );
  const p = parceriaLevantamento;
  const t = parceriaLevantamentoParticipante;
  const linhas = await tx
    .select({ id: p.id, pessoaId: t.pessoaId, percentual: t.percentual })
    .from(p)
    .innerJoin(
      t,
      and(eq(t.escritorioId, escritorioId), eq(t.parceriaLevantamentoId, p.id)),
    )
    .where(
      and(
        eq(p.escritorioId, escritorioId),
        eq(p.ativo, true),
        eq(p.tipo, "FIXA"),
        isNull(p.excluidoEm),
      ),
    )
    .orderBy(asc(p.id), asc(t.ordem));
  const grupos = new Map<bigint, typeof linhas>();
  for (const linha of linhas) {
    const grupo = grupos.get(linha.id);
    if (grupo) grupo.push(linha);
    else grupos.set(linha.id, [linha]);
  }
  for (const [id, participantes] of grupos) {
    if (participantes.length !== repasses.length) continue;
    if (
      participantes.every(({ pessoaId, percentual }) => {
        const original = porPessoa.get(pessoaId);
        if (percentual == null || original == null) return false;
        const diferenca = Money.of(percentual).times("100").minus(original);
        return (
          diferenca.compare("-0.01") >= 0 && diferenca.compare("0.01") <= 0
        );
      })
    )
      return id;
  }
  return null;
}
