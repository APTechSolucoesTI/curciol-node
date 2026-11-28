import {
  andamento,
  processoPublicacoes,
  publicacao,
  publicacaoEtapa,
  tipoProcesso,
} from "@curciol/db/schema";
import { and, asc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import type { TransacaoAcesso } from "../acesso/token.service.ts";

type TipoProcesso = typeof tipoProcesso.$inferSelect.codigo;
type Etapa = Awaited<ReturnType<typeof etapasDoPortal>>[number];

const dadosEtapa = {
  id: publicacaoEtapa.id,
  nome: publicacaoEtapa.etapaNome,
  prioridade: publicacaoEtapa.ordemPrioridade,
  descricao: publicacaoEtapa.descricao,
  detalhamento: publicacaoEtapa.detalhamento,
  judicial: publicacaoEtapa.judicial,
  extrajudicial: publicacaoEtapa.extrajudicial,
  aberturaJudicial: publicacaoEtapa.aberturaJudicial,
  aberturaExtrajudicial: publicacaoEtapa.aberturaExtrajudicial,
};

function etapasVisiveis(escritorioId: bigint) {
  return and(
    eq(publicacaoEtapa.escritorioId, escritorioId),
    eq(publicacaoEtapa.ocultaCliente, false),
    isNull(publicacaoEtapa.excluidoEm),
  );
}

export function etapasDoPortal(tx: TransacaoAcesso, escritorioId: bigint) {
  return tx
    .select(dadosEtapa)
    .from(publicacaoEtapa)
    .where(etapasVisiveis(escritorioId))
    .orderBy(asc(publicacaoEtapa.ordemPrioridade), asc(publicacaoEtapa.id));
}

export function trilhaDoTopo(etapas: Etapa[], tipo: TipoProcesso) {
  return tipo === "JUDICIAL"
    ? {
        etapas: etapas.filter((etapa) => etapa.judicial),
        abertura: "aberturaJudicial" as const,
      }
    : {
        etapas: etapas.filter((etapa) => etapa.extrajudicial),
        abertura: "aberturaExtrajudicial" as const,
      };
}

const dataDaMovimentacao = sql`coalesce(
  (${publicacao.dataDisponibilizacao}::timestamp at time zone 'America/Sao_Paulo'),
  ${andamento.dataAndamento}, ${processoPublicacoes.dateLog}
)`.mapWith((valor: string | Date): Date | null =>
  typeof valor === "string" ? new Date(valor) : valor,
);

export function movimentacoesDaFamilia(
  tx: TransacaoAcesso,
  escritorioId: bigint,
  ids: bigint[],
) {
  return tx
    .select({
      id: processoPublicacoes.id,
      processoId: processoPublicacoes.processoId,
      etapaId: processoPublicacoes.publicacaoEtapaId,
      complemento: processoPublicacoes.complemento,
      data: dataDaMovimentacao.as("data"),
      andamentoId: sql<bigint | null>`${andamento.id}`.as("andamento_id"),
    })
    .from(processoPublicacoes)
    .leftJoin(
      publicacao,
      and(
        eq(publicacao.escritorioId, processoPublicacoes.escritorioId),
        eq(publicacao.id, processoPublicacoes.publicacaoId),
        eq(publicacao.processoId, processoPublicacoes.processoId),
      ),
    )
    .leftJoin(
      andamento,
      and(
        eq(andamento.escritorioId, processoPublicacoes.escritorioId),
        eq(andamento.id, processoPublicacoes.andamentoId),
        eq(andamento.processoId, processoPublicacoes.processoId),
      ),
    )
    .where(
      and(
        eq(processoPublicacoes.escritorioId, escritorioId),
        inArray(processoPublicacoes.processoId, ids),
        or(
          eq(publicacao.etapaVerificada, true),
          eq(andamento.etapaVerificada, true),
        ),
      ),
    )
    .as("movimentacoes_portal");
}

export async function estadoDasEtapas(
  tx: TransacaoAcesso,
  escritorioId: bigint,
  ids: bigint[],
) {
  const eventos = movimentacoesDaFamilia(tx, escritorioId, ids);
  const percorridas = tx
    .selectDistinct({
      processoId: eventos.processoId,
      etapaId: eventos.etapaId,
    })
    .from(eventos)
    .as("etapas_percorridas_portal");
  const linhas = await tx
    .select({ ...dadosEtapa, processoId: percorridas.processoId })
    .from(publicacaoEtapa)
    .leftJoin(percorridas, eq(percorridas.etapaId, publicacaoEtapa.id))
    .where(etapasVisiveis(escritorioId))
    .orderBy(asc(publicacaoEtapa.ordemPrioridade), asc(publicacaoEtapa.id));
  const etapas = new Map<bigint, Etapa>();
  const porProcesso = new Map<bigint, bigint[]>();
  for (const { processoId, ...etapa } of linhas) {
    etapas.set(etapa.id, etapa);
    if (processoId === null) continue;
    const lista = porProcesso.get(processoId) ?? [];
    lista.push(etapa.id);
    porProcesso.set(processoId, lista);
  }
  return { etapas: [...etapas.values()], percorridas: porProcesso };
}

export function resumirEtapas(
  trilha: ReturnType<typeof trilhaDoTopo>,
  familia: bigint[],
  etapasPorProcesso: Map<bigint, bigint[]>,
  preProcesso: boolean,
) {
  const percorridas = new Set(
    familia.flatMap((id) => etapasPorProcesso.get(id) ?? []),
  );
  const abertura = trilha.etapas.filter((etapa) => etapa[trilha.abertura]);
  const avancadas = trilha.etapas.filter(
    (etapa) => !etapa[trilha.abertura] && percorridas.has(etapa.id),
  );
  const avancada = avancadas.reduce<Etapa | undefined>((atual, etapa) => {
    if (
      !atual ||
      (etapa.prioridade ?? -Infinity) > (atual.prioridade ?? -Infinity)
    )
      return etapa;
    return atual;
  }, undefined);
  const atual = avancada ?? (preProcesso ? abertura.at(0) : abertura.at(-1));
  return {
    etapaAtual: atual ? { id: atual.id, nome: atual.nome } : null,
    etapas: trilha.etapas.map((etapa) => ({
      id: etapa.id,
      nome: etapa.nome,
      situacao:
        etapa.id === atual?.id
          ? ("atual" as const)
          : percorridas.has(etapa.id) ||
              (!preProcesso && etapa[trilha.abertura])
            ? ("percorrida" as const)
            : ("futura" as const),
    })),
  };
}
