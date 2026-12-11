import {
  agenda,
  contratoPessoa,
  contratoProcesso,
  pessoa,
  processo,
  publicacao,
  tarefa,
  tarefaCliente,
  tarefaStatus,
  tarefaUsuarioMaster,
  tarefaVinculo,
  usuario,
} from "@curciol/db/schema";
import { consultarTarefasCliente } from "@curciol/db/consultas/tarefas";
import {
  dataISOEmSP,
  inicioDoDiaSP,
  somarDiasEmSP,
} from "@curciol/shared/datas";
import {
  and,
  asc,
  between,
  count,
  desc,
  eq,
  exists,
  gte,
  ilike,
  inArray,
  isNull,
  lt,
  or,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { exigir } from "../autorizacao.ts";
import { contemTexto } from "../busca-textual.ts";
import type { Contexto } from "../contexto.ts";
import { filtroPapelPessoa } from "../pessoas/leitura.service.ts";
import {
  alertaPrazoTarefa,
  limiteDePrazo,
  lerConfiguracaoTarefas,
  statusDaTarefa,
  tarefasDoEscritorio,
} from "./tarefa-dados.ts";

export { alertaPrazoTarefa } from "./tarefa-dados.ts";

export async function opcoesDashboard(
  ctx: Contexto,
  painel: "agendamento" | "atendimento",
) {
  exigir(ctx, "dashboard-" + painel + ":ver");
  return ctx.db
    .select({ id: agenda.id, nome: agenda.nome, cor: agenda.cor })
    .from(agenda)
    .where(eq(agenda.escritorioId, BigInt(ctx.escritorioId)))
    .orderBy(asc(agenda.nome), asc(agenda.id));
}

export async function pesquisarVinculosTarefa(
  ctx: Contexto,
  tipo: "publicacao" | "processo" | "cliente",
  q: string,
) {
  exigir(ctx, "tarefas:ver");
  exigir(
    ctx,
    {
      publicacao: "publicacoes:ver",
      processo: "processos:ver",
      cliente: "pessoas.clientes:ver",
    }[tipo],
  );
  const { db } = ctx;
  const esc = BigInt(ctx.escritorioId);
  const busca = "%" + q.replace(/[\\%_]/g, "\\$&") + "%";
  if (tipo === "cliente")
    return db
      .select({ id: pessoa.id, nome: pessoa.nome })
      .from(pessoa)
      .where(
        and(
          eq(pessoa.escritorioId, esc),
          isNull(pessoa.excluidoEm),
          filtroPapelPessoa(db, esc, "cliente"),
          contemTexto(pessoa.nome, q),
        ),
      )
      .orderBy(asc(pessoa.nome), asc(pessoa.id))
      .limit(20);
  if (tipo === "processo")
    return db
      .select({
        id: processo.id,
        nome: sql<string>`coalesce(${processo.numeroCnjNumero}, ${processo.numeroOutro}, '#' || ${processo.id})`,
      })
      .from(processo)
      .where(
        and(
          eq(processo.escritorioId, esc),
          or(
            ilike(processo.numeroCnjNumero, busca),
            ilike(processo.numeroOutro, busca),
          ),
        ),
      )
      .orderBy(desc(processo.id))
      .limit(20);
  return db
    .select({
      id: publicacao.id,
      prazo: publicacao.prazo,
      nome: sql<string>`concat_ws(' · ', nullif(${publicacao.numeroProcesso}, ''), ${publicacao.numeroArquivo}, ${publicacao.numeroPublicacao}, ${publicacao.titulo})`,
    })
    .from(publicacao)
    .where(
      and(
        eq(publicacao.escritorioId, esc),
        or(
          ilike(publicacao.numeroProcesso, busca),
          ilike(publicacao.titulo, busca),
        ),
      ),
    )
    .orderBy(desc(publicacao.id))
    .limit(20);
}

export type FiltroTarefas = {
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
  titulo?: string;
  processoBusca?: string;
  clienteBusca?: string;
  prazoDe?: string;
  prazoAte?: string;
  inicioDe?: string;
  inicioAte?: string;
  entregaDe?: string;
  entregaAte?: string;
  validacaoDe?: string;
  validacaoAte?: string;
  prazoProcessual?: "sim" | "nao";
  page?: number;
  pageSize?: 10 | 20 | 30 | 50 | 100;
  sort?:
    | "titulo"
    | "prazoEntrega"
    | "prazoValidacao"
    | "dataDisponibilizacao"
    | "dataEntrega"
    | "destinatario"
    | "prazoProcessual"
    | "processo"
    | "cliente"
    | "status";
  dir?: "asc" | "desc";
};

export async function listarTarefas(
  ctx: Contexto,
  filtro: FiltroTarefas = {},
  programa: "tarefas" | "tarefas-kanban" | "tarefas-gantt" = "tarefas",
) {
  exigir(ctx, programa + ":ver");
  const { db } = ctx;
  const escritorioId = BigInt(ctx.escritorioId);
  const hoje = dataISOEmSP(ctx.agora);
  const limite = limiteDePrazo(hoje);
  const page = filtro.page ?? 1;
  const pageSize = filtro.pageSize ?? 20;
  const termo = filtro.q?.trim();
  const buscaProcesso = filtro.processoBusca;
  const buscaCliente = filtro.clienteBusca;
  const filtroProcesso = buscaProcesso
    ? or(
        contemTexto(publicacao.numeroProcesso, buscaProcesso),
        contemTexto(publicacao.numeroProcessoPrincipal, buscaProcesso),
        exists(
          db
            .select({ id: processo.id })
            .from(processo)
            .where(
              and(
                eq(processo.escritorioId, escritorioId),
                or(
                  eq(processo.id, tarefa.processoId),
                  eq(processo.id, publicacao.processoId),
                ),
                or(
                  contemTexto(processo.numeroCnjNumero, buscaProcesso),
                  contemTexto(processo.numeroOutro, buscaProcesso),
                ),
              ),
            ),
        ),
      )
    : undefined;
  const diretos = db
    .select({ clienteId: tarefaCliente.clienteId })
    .from(tarefaCliente)
    .where(
      and(
        eq(tarefaCliente.escritorioId, escritorioId),
        eq(tarefaCliente.tarefaId, tarefa.id),
      ),
    );
  const porContrato = db
    .select({ clienteId: contratoPessoa.clienteId })
    .from(contratoProcesso)
    .innerJoin(
      contratoPessoa,
      and(
        eq(contratoPessoa.escritorioId, escritorioId),
        eq(contratoPessoa.contratoId, contratoProcesso.contratoId),
      ),
    )
    .where(
      and(
        eq(contratoProcesso.escritorioId, escritorioId),
        or(
          eq(contratoProcesso.processoId, tarefa.processoId),
          eq(contratoProcesso.processoId, publicacao.processoId),
        ),
      ),
    );
  const idsClientes = diretos.union(porContrato).as("ids_clientes");
  const pessoaCliente = and(
    eq(pessoa.escritorioId, escritorioId),
    eq(pessoa.id, idsClientes.clienteId),
    isNull(pessoa.excluidoEm),
  );
  const filtroCliente = buscaCliente
    ? exists(
        db
          .select({ id: pessoa.id })
          .from(idsClientes)
          .innerJoin(pessoa, pessoaCliente)
          .where(contemTexto(pessoa.nome, buscaCliente)),
      )
    : undefined;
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
          and(
            ...termo
              .split(/\s+/)
              .map((parte) => contemTexto(tarefa.titulo, parte)),
          ),
          contemTexto(sql`${tarefa.id}::text`, termo),
        )
      : undefined,
    filtroProcesso,
    filtroCliente,
    filtro.titulo ? contemTexto(tarefa.titulo, filtro.titulo) : undefined,
    filtro.prazoDe
      ? sql`${tarefa.prazoEntrega} >= ${filtro.prazoDe}`
      : undefined,
    filtro.prazoAte
      ? sql`${tarefa.prazoEntrega} <= ${filtro.prazoAte}`
      : undefined,
    filtro.validacaoDe
      ? sql`${tarefa.prazoValidacao} >= ${filtro.validacaoDe}`
      : undefined,
    filtro.validacaoAte
      ? sql`${tarefa.prazoValidacao} <= ${filtro.validacaoAte}`
      : undefined,
    filtro.inicioDe
      ? gte(tarefa.dataDisponibilizacao, inicioDoDiaSP(filtro.inicioDe))
      : undefined,
    filtro.inicioAte
      ? lt(tarefa.dataDisponibilizacao, somarDiasEmSP(filtro.inicioAte, 1))
      : undefined,
    filtro.entregaDe
      ? gte(tarefa.dataEntrega, inicioDoDiaSP(filtro.entregaDe))
      : undefined,
    filtro.entregaAte
      ? lt(tarefa.dataEntrega, somarDiasEmSP(filtro.entregaAte, 1))
      : undefined,
    filtro.prazoProcessual
      ? eq(tarefa.prazoProcessual, filtro.prazoProcessual === "sim")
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
  const vinculoPai = alias(tarefaVinculo, "vinculo_pai");
  const cadastroProcesso = alias(processo, "cadastro_processo");
  const idUsuario = BigInt(ctx.usuario.id);
  const master = exists(
    db
      .select({ id: tarefaUsuarioMaster.id })
      .from(tarefaUsuarioMaster)
      .where(
        and(
          eq(tarefaUsuarioMaster.escritorioId, escritorioId),
          eq(tarefaUsuarioMaster.usuarioMasterId, idUsuario),
        ),
      ),
  );
  const clientes = db
    .select({
      nomes: sql<
        string | null
      >`string_agg(${pessoa.nome}, ', ' order by ${pessoa.nome})`.as(
        "nomes_clientes",
      ),
    })
    .from(idsClientes)
    .innerJoin(pessoa, pessoaCliente)
    .as("clientes_tarefa");
  const numeroProcesso = sql<
    string | null
  >`coalesce(${cadastroProcesso.numeroCnjNumero}, ${cadastroProcesso.numeroOutro}, ${publicacao.numeroProcesso}, ${publicacao.numeroProcessoPrincipal})`;
  const colunasOrdenaveis = {
    titulo: tarefa.titulo,
    prazoEntrega: tarefa.prazoEntrega,
    prazoValidacao: tarefa.prazoValidacao,
    dataDisponibilizacao: tarefa.dataDisponibilizacao,
    dataEntrega: tarefa.dataEntrega,
    destinatario: usuario.nome,
    prazoProcessual: tarefa.prazoProcessual,
    processo: numeroProcesso,
    cliente: clientes.nomes,
    status: tarefaStatus.nome,
  };
  const ordem = filtro.sort
    ? [(filtro.dir === "desc" ? desc : asc)(colunasOrdenaveis[filtro.sort])]
    : [
        config?.dtvalidacaoObrigatoria ? asc(tarefa.prazoValidacao) : undefined,
        asc(tarefa.prazoEntrega),
      ].filter((coluna) => coluna !== undefined);
  const linhas = await db
    .select({
      tarefa,
      status: tarefaStatus,
      destinatario: usuario.nome,
      numeroProcesso,
      cliente: clientes.nomes,
      podeEditar: sql<boolean>`coalesce(${tarefa.criadoPor} = ${idUsuario}, false) or ${tarefa.usuarioDestinatarioId} = ${idUsuario} or ${master}`,
      tarefaPrincipalId: vinculoPai.tarefaId,
      subtarefas: {
        total: resumoSubtarefas.total,
        pendentes: resumoSubtarefas.pendentes,
      },
    })
    .from(tarefa)
    .innerJoin(tarefaStatus, statusDaTarefa)
    .leftJoin(publicacao, publicacaoDaTarefa)
    .leftJoin(
      cadastroProcesso,
      and(
        eq(cadastroProcesso.escritorioId, escritorioId),
        eq(
          cadastroProcesso.id,
          sql`coalesce(${tarefa.processoId}, ${publicacao.processoId})`,
        ),
      ),
    )
    .innerJoin(usuario, eq(usuario.id, tarefa.usuarioDestinatarioId))
    .leftJoin(
      vinculoPai,
      and(
        eq(vinculoPai.escritorioId, escritorioId),
        eq(vinculoPai.subtarefaId, tarefa.id),
      ),
    )
    .crossJoinLateral(resumoSubtarefas)
    .crossJoinLateral(clientes)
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
