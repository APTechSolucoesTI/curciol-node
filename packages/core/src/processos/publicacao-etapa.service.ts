import {
  etapaPalavrasChaves,
  processo,
  processoPublicacoes,
  publicacao,
  publicacaoEtapa,
  tipoProcesso,
} from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
} from "drizzle-orm";
import {
  autorProcessual,
  transacaoProcessual,
  type ContextoRegistroProcessual,
  type TxProcessual,
} from "./dados-processo.ts";
import type { ContextoPublicacoes } from "./publicacao.service.ts";
import {
  atualizarEventosDasPublicacoes,
  lerPublicacao,
} from "./publicacao-vinculo.service.ts";
import {
  normalizarClassificacao,
  textoPublicacaoSimples,
} from "./publicacao-texto.ts";

type Regra = { palavra: string; etapaId: bigint };

function primeiraEtapa(texto: string | null, regras: Regra[]) {
  const normalizado = normalizarClassificacao(
    textoPublicacaoSimples(texto ?? ""),
  );
  let posicao = Infinity;
  let etapaId: bigint | undefined;
  for (const regra of regras) {
    const indice = normalizado.indexOf(regra.palavra);
    if (indice >= 0 && indice < posicao) {
      posicao = indice;
      etapaId = regra.etapaId;
    }
    if (posicao === 0) break;
  }
  return etapaId;
}

async function classificar(tx: TxProcessual, ctx: ContextoRegistroProcessual) {
  const escritorioId = BigInt(ctx.escritorioId);
  const etapas = await tx
    .select()
    .from(publicacaoEtapa)
    .where(
      and(
        eq(publicacaoEtapa.escritorioId, escritorioId),
        isNull(publicacaoEtapa.excluidoEm),
      ),
    )
    .orderBy(desc(publicacaoEtapa.ordemPrioridade), asc(publicacaoEtapa.id));
  const padrao = etapas.find((etapa) => etapa.padrao)?.id;
  const palavras = await tx
    .select()
    .from(etapaPalavrasChaves)
    .where(eq(etapaPalavrasChaves.escritorioId, escritorioId))
    .orderBy(asc(etapaPalavrasChaves.id));
  const palavrasPorEtapa = new Map<bigint, string[]>();
  for (const item of palavras) {
    const grupo = palavrasPorEtapa.get(item.publicacaoEtapaId) ?? [];
    grupo.push(item.palavraChave);
    palavrasPorEtapa.set(item.publicacaoEtapaId, grupo);
  }
  const trilhas = { JUDICIAL: [] as Regra[], EXTRAJUDICIAL: [] as Regra[] };
  for (const etapa of etapas) {
    for (const item of palavrasPorEtapa.get(etapa.id) ?? []) {
      const palavra = normalizarClassificacao(item, true);
      if (!palavra) continue;
      if (etapa.judicial) trilhas.JUDICIAL.push({ palavra, etapaId: etapa.id });
      if (etapa.extrajudicial)
        trilhas.EXTRAJUDICIAL.push({ palavra, etapaId: etapa.id });
    }
  }
  let cursor = 0n;
  let classificadas = 0;
  for (;;) {
    const lote = await tx
      .select({
        id: publicacao.id,
        texto: publicacao.texto,
        tipo: tipoProcesso.codigo,
      })
      .from(publicacao)
      .innerJoin(
        processo,
        and(
          eq(processo.id, publicacao.processoId),
          eq(processo.escritorioId, escritorioId),
        ),
      )
      .innerJoin(
        tipoProcesso,
        and(
          eq(tipoProcesso.id, processo.tipoProcessoId),
          eq(tipoProcesso.escritorioId, escritorioId),
        ),
      )
      .where(
        and(
          eq(publicacao.escritorioId, escritorioId),
          isNull(publicacao.publicacaoEtapaId),
          gt(publicacao.id, cursor),
        ),
      )
      .orderBy(asc(publicacao.id))
      .limit(1000);
    if (!lote.length) break;
    cursor = lote[lote.length - 1].id;
    const agrupados = new Map<bigint, bigint[]>();
    for (const linha of lote) {
      const etapaId = primeiraEtapa(linha.texto, trilhas[linha.tipo]) ?? padrao;
      if (etapaId === undefined) continue;
      const ids = agrupados.get(etapaId) ?? [];
      ids.push(linha.id);
      agrupados.set(etapaId, ids);
    }
    for (const [etapaId, ids] of agrupados) {
      const alteradas = await tx
        .update(publicacao)
        .set({
          publicacaoEtapaId: etapaId,
          atualizadoEm: ctx.agora,
          atualizadoPor: autorProcessual(ctx),
        })
        .where(
          and(
            eq(publicacao.escritorioId, escritorioId),
            isNull(publicacao.publicacaoEtapaId),
            inArray(publicacao.id, ids),
          ),
        )
        .returning({
          id: publicacao.id,
          processoId: publicacao.processoId,
          publicacaoEtapaId: publicacao.publicacaoEtapaId,
          escritorioId: publicacao.escritorioId,
          dataDisponibilizacao: publicacao.dataDisponibilizacao,
        });
      await atualizarEventosDasPublicacoes(tx, ctx, alteradas, true);
      classificadas += alteradas.length;
    }
  }
  return classificadas;
}

export function classificarEtapas(ctx: ContextoPublicacoes) {
  return transacaoProcessual(ctx, (tx) =>
    classificar(tx, { ...ctx, usuario: ctx.usuario ?? null }),
  );
}

export function excluirClassificacao(ctx: ContextoPublicacoes) {
  return transacaoProcessual(ctx, async (tx, escritorioId) => {
    await tx
      .update(publicacao)
      .set({
        publicacaoEtapaId: null,
        atualizadoEm: ctx.agora,
        atualizadoPor: autorProcessual({
          ...ctx,
          usuario: ctx.usuario ?? null,
        }),
      })
      .where(
        and(
          eq(publicacao.escritorioId, escritorioId),
          isNotNull(publicacao.publicacaoEtapaId),
        ),
      );
    const removidas = await tx
      .delete(processoPublicacoes)
      .where(
        and(
          eq(processoPublicacoes.escritorioId, escritorioId),
          isNotNull(processoPublicacoes.publicacaoId),
          isNull(processoPublicacoes.andamentoId),
        ),
      )
      .returning({ id: processoPublicacoes.id });
    return removidas.length;
  });
}

export function alterarEtapaPublicacao(
  ctx: ContextoPublicacoes,
  id: bigint,
  etapaId: bigint,
) {
  return transacaoProcessual(ctx, async (tx, escritorioId) => {
    const registro = { ...ctx, usuario: ctx.usuario ?? null };
    await lerPublicacao(tx, escritorioId, id);
    const [etapa] = await tx
      .select({ id: publicacaoEtapa.id })
      .from(publicacaoEtapa)
      .where(
        and(
          eq(publicacaoEtapa.escritorioId, escritorioId),
          eq(publicacaoEtapa.id, etapaId),
          isNull(publicacaoEtapa.excluidoEm),
        ),
      );
    if (!etapa)
      throw new ErroNegocio(
        "etapa_nao_encontrada",
        "Etapa não encontrada.",
        404,
      );
    const [item] = await tx
      .update(publicacao)
      .set({
        publicacaoEtapaId: etapaId,
        atualizadoEm: ctx.agora,
        atualizadoPor: autorProcessual(registro),
      })
      .where(
        and(eq(publicacao.escritorioId, escritorioId), eq(publicacao.id, id)),
      )
      .returning();
    await atualizarEventosDasPublicacoes(tx, registro, [item]);
    return item;
  });
}
