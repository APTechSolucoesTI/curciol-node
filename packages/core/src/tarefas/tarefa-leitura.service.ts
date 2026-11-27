import {
  publicacao,
  tarefa,
  tarefaStatus,
  tarefaVinculo,
  usuario,
} from "@curciol/db/schema";
import { consultarTarefasCliente } from "@curciol/db/consultas/tarefas";
import { dataISOEmSP, somarDiasEmSP } from "@curciol/shared/datas";
import {
  and,
  asc,
  between,
  count,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  lt,
  or,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { exigir } from "../autorizacao.ts";
import type { Contexto } from "../contexto.ts";
import {
  lerConfiguracaoTarefas,
  statusDaTarefa,
  tarefasDoEscritorio,
} from "./tarefa-dados.ts";

type FiltroTarefas = {
  arquivadas?: "todas" | "somente" | "ocultar";
  rapido?: "pendentes" | "expirados" | "aExpirar";
  destinatarios?: bigint[];
  criadores?: bigint[];
  statusIds?: bigint[];
  ids?: bigint[];
  publicacaoId?: bigint;
  processoId?: bigint;
  clienteId?: bigint;
  andamentoId?: bigint;
  q?: string;
  prazoDe?: string;
  prazoAte?: string;
  page?: number;
  pageSize?: 10 | 20 | 30 | 50 | 100;
  sort?: "titulo" | "prazoEntrega" | "prazoValidacao" | "dataDisponibilizacao";
  dir?: "asc" | "desc";
};

function limiteDePrazo(hoje: string) {
  return dataISOEmSP(somarDiasEmSP(hoje, 5));
}

export function alertaPrazoTarefa(prazo: string, fim: boolean, hoje: string) {
  if (fim) return null;
  if (prazo < hoje) return "expirado";
  return prazo <= limiteDePrazo(hoje) ? "a_expirar" : null;
}

const colunasOrdenaveis = {
  titulo: tarefa.titulo,
  prazoEntrega: tarefa.prazoEntrega,
  prazoValidacao: tarefa.prazoValidacao,
  dataDisponibilizacao: tarefa.dataDisponibilizacao,
};

export async function listarTarefas(ctx: Contexto, filtro: FiltroTarefas = {}) {
  exigir(ctx, "tarefas:ver");
  const { db } = ctx;
  const escritorioId = BigInt(ctx.escritorioId);
  const hoje = dataISOEmSP(ctx.agora);
  const limite = limiteDePrazo(hoje);
  const page = filtro.page ?? 1;
  const pageSize = filtro.pageSize ?? 10;
  const termo = filtro.q?.trim().replace(/[\\%_]/g, "\\$&");
  const pendentes = and(
    isNull(tarefa.dataEntrega),
    eq(tarefaStatus.fim, false),
    eq(tarefa.arquivado, false),
  );
  const criteriosRapidos = {
    pendentes,
    expirados: and(pendentes, lt(tarefa.prazoEntrega, hoje)),
    aExpirar: and(pendentes, between(tarefa.prazoEntrega, hoje, limite)),
  };
  const escopo = and(
    tarefasDoEscritorio(escritorioId),
    filtro.arquivadas === "todas"
      ? undefined
      : eq(tarefa.arquivado, filtro.arquivadas === "somente"),
    filtro.destinatarios?.length
      ? inArray(tarefa.usuarioDestinatarioId, filtro.destinatarios)
      : undefined,
    filtro.criadores?.length
      ? inArray(tarefa.criadoPor, filtro.criadores)
      : undefined,
    filtro.statusIds?.length
      ? inArray(tarefa.tarefaStatusId, filtro.statusIds)
      : undefined,
    filtro.ids ? inArray(tarefa.id, filtro.ids) : undefined,
    filtro.publicacaoId === undefined
      ? undefined
      : eq(tarefa.publicacaoId, filtro.publicacaoId),
    filtro.andamentoId === undefined
      ? undefined
      : eq(tarefa.andamentoId, filtro.andamentoId),
    filtro.processoId === undefined
      ? undefined
      : or(
          eq(tarefa.processoId, filtro.processoId),
          eq(publicacao.processoId, filtro.processoId),
        ),
    termo
      ? or(
          ilike(tarefa.titulo, "%" + termo + "%"),
          ilike(sql`${tarefa.id}::text`, "%" + termo + "%"),
        )
      : undefined,
    filtro.prazoDe
      ? sql`${tarefa.prazoEntrega} >= ${filtro.prazoDe}`
      : undefined,
    filtro.prazoAte
      ? sql`${tarefa.prazoEntrega} <= ${filtro.prazoAte}`
      : undefined,
  );
  const cliente =
    filtro.clienteId === undefined
      ? undefined
      : consultarTarefasCliente(db, escritorioId, filtro.clienteId).as(
          "tarefas_cliente",
        );
  const publicacaoDaTarefa = and(
    eq(publicacao.escritorioId, escritorioId),
    eq(publicacao.id, tarefa.publicacaoId),
  );
  const escopoCliente = cliente
    ? inArray(tarefa.id, db.select({ id: cliente.tarefaId }).from(cliente))
    : undefined;
  const where = and(
    escopo,
    escopoCliente,
    filtro.rapido ? criteriosRapidos[filtro.rapido] : undefined,
  );

  const filha = alias(tarefa, "filha");
  const statusFilha = alias(tarefaStatus, "status_filha");
  const resumoSubtarefas = db
    .select({
      total: count().as("total_subtarefas"),
      pendentes: sql<number>`count(*) filter (where not ${statusFilha.fim})`
        .mapWith(Number)
        .as("pendentes_subtarefas"),
    })
    .from(tarefaVinculo)
    .innerJoin(
      filha,
      and(
        eq(filha.escritorioId, escritorioId),
        eq(filha.id, tarefaVinculo.subtarefaId),
        isNull(filha.excluidoEm),
      ),
    )
    .innerJoin(
      statusFilha,
      and(
        eq(statusFilha.escritorioId, escritorioId),
        eq(statusFilha.id, filha.tarefaStatusId),
        eq(statusFilha.cancelado, false),
      ),
    )
    .where(
      and(
        eq(tarefaVinculo.escritorioId, escritorioId),
        eq(tarefaVinculo.tarefaId, tarefa.id),
      ),
    )
    .as("resumo_subtarefas");

  const [config, [resumo]] = await Promise.all([
    filtro.sort
      ? Promise.resolve(undefined)
      : lerConfiguracaoTarefas(db, escritorioId),
    db
      .select({
        total: filtro.rapido
          ? sql<number>`count(*) filter (where ${criteriosRapidos[filtro.rapido]})`.mapWith(
              Number,
            )
          : count(),
        pendentes:
          sql<number>`count(*) filter (where ${criteriosRapidos.pendentes})`.mapWith(
            Number,
          ),
        expirados:
          sql<number>`count(*) filter (where ${criteriosRapidos.expirados})`.mapWith(
            Number,
          ),
        aExpirar:
          sql<number>`count(*) filter (where ${criteriosRapidos.aExpirar})`.mapWith(
            Number,
          ),
      })
      .from(tarefa)
      .innerJoin(tarefaStatus, statusDaTarefa)
      .leftJoin(publicacao, publicacaoDaTarefa)
      .where(and(escopo, escopoCliente)),
  ]);
  const ordem = filtro.sort
    ? [(filtro.dir === "desc" ? desc : asc)(colunasOrdenaveis[filtro.sort])]
    : [
        config?.dtvalidacaoObrigatoria ? asc(tarefa.prazoValidacao) : undefined,
        asc(tarefa.prazoEntrega),
      ].filter((coluna) => coluna !== undefined);
  const vinculoPai = alias(tarefaVinculo, "vinculo_pai");
  const linhas = await db
    .select({
      tarefa,
      status: tarefaStatus,
      destinatario: usuario.nome,
      tarefaPrincipalId: vinculoPai.tarefaId,
      subtarefas: {
        total: resumoSubtarefas.total,
        pendentes: resumoSubtarefas.pendentes,
      },
    })
    .from(tarefa)
    .innerJoin(tarefaStatus, statusDaTarefa)
    .leftJoin(publicacao, publicacaoDaTarefa)
    .innerJoin(usuario, eq(usuario.id, tarefa.usuarioDestinatarioId))
    .leftJoin(
      vinculoPai,
      and(
        eq(vinculoPai.escritorioId, escritorioId),
        eq(vinculoPai.subtarefaId, tarefa.id),
      ),
    )
    .crossJoinLateral(resumoSubtarefas)
    .where(where)
    .orderBy(...ordem, asc(tarefa.id))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  const { total, ...contadores } = resumo;
  return {
    itens: linhas.map(({ tarefa: item, status, ...dados }) => ({
      ...item,
      status,
      ...dados,
      alertaPrazo: alertaPrazoTarefa(item.prazoEntrega, status.fim, hoje),
    })),
    total,
    contadores,
    page,
    pageSize,
  };
}
