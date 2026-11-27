import {
  contraparte,
  processo,
  processoPublicacoes,
  publicacao,
  publicacaoMovimentacao,
} from "@curciol/db/schema";
import { combinarDataHoraSP } from "@curciol/shared/datas";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, eq, isNotNull, isNull, or, sql } from "drizzle-orm";
import type { Contexto } from "../contexto.ts";
import {
  autorProcessual,
  lerProcesso,
  transacaoProcessual,
  type ContratosProcessuais,
  type ContextoRegistroProcessual,
  type Processo,
  type TxProcessual,
} from "./dados-processo.ts";
import { garantirVinculoPrincipal } from "./familia.service.ts";
import {
  salvarProcessoNaTransacao,
  type EntradaProcesso,
} from "./processo.service.ts";

export type NivelPublicacao = "PROCESSO" | "PRINCIPAL";
type Publicacao = typeof publicacao.$inferSelect;
type EventoPublicacao = Pick<
  Publicacao,
  | "id"
  | "escritorioId"
  | "processoId"
  | "publicacaoEtapaId"
  | "dataDisponibilizacao"
>;

export function principalDistinto(
  principal: string | null,
  numero: string | null,
) {
  const candidato = principal?.trim();
  return candidato && candidato !== numero?.trim() ? candidato : null;
}

function filtroPublicacao(escritorioId: bigint, id: bigint) {
  return and(eq(publicacao.escritorioId, escritorioId), eq(publicacao.id, id));
}

export async function lerPublicacao(
  tx: TxProcessual,
  escritorioId: bigint,
  id: bigint,
  bloquear = false,
) {
  const consulta = tx
    .select()
    .from(publicacao)
    .where(filtroPublicacao(escritorioId, id));
  const [item] = await (bloquear ? consulta.for("update") : consulta);
  if (!item)
    throw new ErroNegocio(
      "publicacao_nao_encontrada",
      "Publicação não encontrada.",
      404,
    );
  return item;
}

export async function registrarMovimentacaoPublicacao(
  tx: TxProcessual,
  ctx: ContextoRegistroProcessual,
  publicacaoId: bigint,
  processoId: bigint | null,
  descricao: string,
  tarefaId?: bigint,
) {
  await tx.insert(publicacaoMovimentacao).values({
    escritorioId: BigInt(ctx.escritorioId),
    publicacaoId,
    processoId,
    descricao,
    tarefaId,
    criadoEm: ctx.agora,
    criadoPor: autorProcessual(ctx),
  });
}

export async function atualizarEventosDasPublicacoes(
  tx: TxProcessual,
  ctx: ContextoRegistroProcessual,
  itens: EventoPublicacao[],
  classificar = false,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const autor = autorProcessual(ctx);
  const eventos = itens.flatMap((item) => {
    const { processoId, publicacaoEtapaId } = item;
    if (
      item.escritorioId !== escritorioId ||
      processoId === null ||
      publicacaoEtapaId === null
    )
      return [];
    return [
      {
        escritorioId,
        processoId,
        publicacaoEtapaId,
        dateLog: classificar
          ? ctx.agora
          : item.dataDisponibilizacao
            ? combinarDataHoraSP(item.dataDisponibilizacao, "00:00")
            : null,
        publicacaoId: item.id,
        criadoEm: ctx.agora,
        criadoPor: autor,
      },
    ];
  });
  if (!eventos.length) return;
  const inserir = tx.insert(processoPublicacoes).values(eventos);
  if (classificar) {
    await inserir.onConflictDoNothing({
      target: [
        processoPublicacoes.escritorioId,
        processoPublicacoes.publicacaoId,
      ],
    });
  } else {
    await inserir.onConflictDoUpdate({
      target: [
        processoPublicacoes.escritorioId,
        processoPublicacoes.publicacaoId,
      ],
      set: {
        processoId: sql`excluded.processo_id`,
        publicacaoEtapaId: sql`excluded.publicacao_etapa_id`,
        dateLog: sql`excluded.date_log`,
      },
    });
  }
}

export async function adotarPublicacoesOrfas(
  tx: TxProcessual,
  ctx: ContextoRegistroProcessual,
  registro: Processo,
  orfaSemNumeroId?: bigint,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  if (!registro.numeroCnjNumero || registro.escritorioId !== escritorioId)
    return [];
  const orfas = await tx
    .update(publicacao)
    .set({
      processoId: registro.id,
      atualizadoEm: ctx.agora,
      atualizadoPor: autorProcessual(ctx),
    })
    .where(
      and(
        eq(publicacao.escritorioId, escritorioId),
        or(
          eq(publicacao.numeroProcesso, registro.numeroCnjNumero),
          orfaSemNumeroId === undefined
            ? undefined
            : and(
                eq(publicacao.id, orfaSemNumeroId),
                isNull(publicacao.numeroProcesso),
              ),
        ),
        isNull(publicacao.processoId),
      ),
    )
    .returning({
      id: publicacao.id,
      escritorioId: publicacao.escritorioId,
      processoId: publicacao.processoId,
      publicacaoEtapaId: publicacao.publicacaoEtapaId,
      dataDisponibilizacao: publicacao.dataDisponibilizacao,
    });
  for (let inicio = 0; inicio < orfas.length; inicio += 1_000) {
    const lote = orfas.slice(inicio, inicio + 1_000);
    await tx.insert(publicacaoMovimentacao).values(
      lote.map(({ id }) => ({
        escritorioId,
        publicacaoId: id,
        processoId: registro.id,
        descricao: "Processo vinculado.",
        criadoEm: ctx.agora,
        criadoPor: autorProcessual(ctx),
      })),
    );
    await atualizarEventosDasPublicacoes(tx, ctx, lote);
  }
  return orfas;
}

export async function vincularIncidentesDoNumero(
  tx: TxProcessual,
  ctx: Contexto,
  registro: Processo,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  if (!registro.numeroCnjNumero || registro.escritorioId !== escritorioId)
    return;
  const incidentes = await tx
    .selectDistinct({ id: publicacao.processoId })
    .from(publicacao)
    .where(
      and(
        eq(publicacao.escritorioId, escritorioId),
        eq(publicacao.numeroProcessoPrincipal, registro.numeroCnjNumero),
        isNotNull(publicacao.processoId),
      ),
    );
  for (const { id } of incidentes) {
    if (id !== null)
      await garantirVinculoPrincipal(
        tx,
        ctx,
        { principalId: registro.id, incidenteId: id },
        "automatico",
      );
  }
}

export async function vincularPublicacaoAoProcesso(
  tx: TxProcessual,
  ctx: Contexto,
  item: Publicacao,
  destino: Processo,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  if (
    item.escritorioId !== escritorioId ||
    destino.escritorioId !== escritorioId
  )
    throw new ErroNegocio(
      "publicacao_nao_encontrada",
      "Publicação não encontrada.",
      404,
    );
  if (item.processoId === destino.id) return item;
  const [vinculada] = await tx
    .update(publicacao)
    .set({
      processoId: destino.id,
      numeroProcesso: item.numeroProcesso?.trim()
        ? item.numeroProcesso
        : destino.numeroCnjNumero,
      atualizadoEm: ctx.agora,
      atualizadoPor: BigInt(ctx.usuario.id),
    })
    .where(
      and(
        filtroPublicacao(escritorioId, item.id),
        isNull(publicacao.processoId),
      ),
    )
    .returning();
  if (!vinculada)
    throw new ErroNegocio(
      "publicacao_ja_vinculada",
      "A publicação já está vinculada a outro processo.",
      409,
    );
  await atualizarEventosDasPublicacoes(tx, ctx, [vinculada]);
  await registrarMovimentacaoPublicacao(
    tx,
    ctx,
    item.id,
    destino.id,
    "Processo vinculado.",
  );
  return vinculada;
}

export function vincularPublicacao(
  ctx: Contexto,
  entrada: { publicacaoId: bigint; processoId: bigint; nivel: NivelPublicacao },
) {
  return transacaoProcessual(ctx, async (tx, escritorioId) => {
    const item = await lerPublicacao(tx, escritorioId, entrada.publicacaoId);
    const destino = await lerProcesso(tx, escritorioId, entrada.processoId);
    if (entrada.nivel === "PROCESSO")
      return vincularPublicacaoAoProcesso(tx, ctx, item, destino);
    if (item.processoId === null)
      throw new ErroNegocio(
        "publicacao_sem_processo",
        "Vincule primeiro o processo da publicação.",
        422,
      );
    return vincularPublicacaoAoPrincipal(
      tx,
      ctx,
      item.processoId,
      destino,
      "explicito",
    );
  });
}

export async function vincularPublicacaoAoPrincipal(
  tx: TxProcessual,
  ctx: ContextoRegistroProcessual,
  incidenteId: bigint,
  destino: Processo,
  modo: "explicito" | "automatico",
) {
  const escritorioId = BigInt(ctx.escritorioId);
  if (destino.escritorioId !== escritorioId)
    throw new ErroNegocio(
      "processo_nao_encontrado",
      "Processo não encontrado.",
      404,
    );
  const vinculo = await garantirVinculoPrincipal(
    tx,
    ctx,
    { principalId: destino.id, incidenteId },
    modo,
  );
  if (vinculo && destino.numeroCnjNumero)
    await tx
      .update(publicacao)
      .set({
        numeroProcessoPrincipal: destino.numeroCnjNumero,
        atualizadoEm: ctx.agora,
        atualizadoPor: autorProcessual(ctx),
      })
      .where(
        and(
          eq(publicacao.escritorioId, escritorioId),
          eq(publicacao.processoId, incidenteId),
          sql`nullif(btrim(${publicacao.numeroProcessoPrincipal}), '') is null`,
          sql`${publicacao.numeroProcesso} is distinct from ${destino.numeroCnjNumero}`,
        ),
      );
  return vinculo;
}

export function criarProcessoDaPublicacao(
  ctx: Contexto,
  publicacaoId: bigint,
  contratos: ContratosProcessuais,
  cadastro?: EntradaProcesso,
  contratosHerdados: ContratosProcessuais = contratos,
) {
  return transacaoProcessual(ctx, async (tx, escritorioId) => {
    const item = await lerPublicacao(tx, escritorioId, publicacaoId);
    const numeroCnjNumero = item.numeroProcesso?.trim();
    if (!numeroCnjNumero)
      throw new ErroNegocio(
        "publicacao_sem_numero",
        "A publicação não traz o número do processo.",
        422,
      );
    if (item.processoId !== null)
      return lerProcesso(tx, escritorioId, item.processoId);
    const numeroPrincipal = principalDistinto(
      item.numeroProcessoPrincipal,
      numeroCnjNumero,
    );
    const [principal] = numeroPrincipal
      ? await tx
          .select()
          .from(processo)
          .where(
            and(
              eq(processo.escritorioId, escritorioId),
              eq(processo.numeroCnjNumero, numeroPrincipal),
            ),
          )
      : [];
    if (!principal && !cadastro)
      return { numeroCnjNumero, requerCadastro: true as const };
    const contrapartes = principal
      ? await tx
          .select({ id: contraparte.pessoaId })
          .from(contraparte)
          .where(
            and(
              eq(contraparte.escritorioId, escritorioId),
              eq(contraparte.processoId, principal.id),
            ),
          )
      : [];
    const contratosIds = principal
      ? await contratosHerdados.listarIds(tx, escritorioId, principal.id)
      : cadastro?.contratosIds;
    const { processo: novo } = await salvarProcessoNaTransacao(
      tx,
      ctx,
      {
        ...(principal ?? cadastro),
        id: undefined,
        numeroCnjNumero,
        numeroOutro: principal ? null : cadastro?.numeroOutro,
        preProcesso: false,
        descricaoPreProcesso: null,
        principalId: principal?.id,
        contratosIds,
        contrapartesIds: principal
          ? contrapartes.map(({ id }) => id)
          : cadastro?.contrapartesIds,
      },
      principal ? contratosHerdados : contratos,
    );
    if (item.numeroProcesso !== numeroCnjNumero)
      await vincularPublicacaoAoProcesso(tx, ctx, item, novo);
    return novo;
  });
}
