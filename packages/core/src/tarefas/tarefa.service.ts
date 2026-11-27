import {
  andamento,
  jornal,
  pessoa,
  pessoaGrupo,
  pessoaPapelTipo,
  processo,
  publicacao,
  publicacaoMovimentacao,
  tarefa,
  tarefaCliente,
  tarefaComentario,
  tarefaHorasTrabalhadas,
  tarefaMovimentacao,
  tarefaStatus,
  tarefaVinculo,
  usuario,
  usuarioEscritorio,
} from "@curciol/db/schema";
import { dataISOEmSP, TZ } from "@curciol/shared/datas";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, asc, eq, exists, inArray, isNull, or, sql } from "drizzle-orm";
import { exigir } from "../autorizacao.ts";
import type { Contexto } from "../contexto.ts";
import { notificar } from "../notificacoes/notificacao.service.ts";
import { lerProcesso } from "../processos/dados-processo.ts";
import {
  lerPublicacao,
  registrarMovimentacaoPublicacao,
} from "../processos/publicacao-vinculo.service.ts";
import {
  alertaPrazoTarefa,
  consultarSubtarefas,
  filtroTarefa,
  lerConfiguracaoTarefas,
  lerStatusTarefa,
  lerTarefa,
  podeEditarTarefa,
  statusDaTarefa,
  tarefasDoEscritorio,
  type Tarefa,
  type TxTarefa,
} from "./tarefa-dados.ts";

export type DadosTarefa = {
  titulo: string;
  usuarioDestinatarioId: bigint;
  prazoEntrega: string;
  prazoValidacao?: string | null;
  observacao?: string | null;
  prazoProcessual?: boolean;
  clienteIds?: bigint[];
};

export type NovaTarefa = DadosTarefa & {
  publicacaoId?: bigint;
  processoId?: bigint;
  andamentoId?: bigint;
  tarefaPrincipalId?: bigint;
};

const auditoria = (ctx: Contexto) => ({
  atualizadoEm: ctx.agora,
  atualizadoPor: BigInt(ctx.usuario.id),
});

function dataValida(data: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || data.startsWith("0000-"))
    return false;
  try {
    return dataISOEmSP(data) === data;
  } catch {
    return false;
  }
}

async function validarDados(
  tx: TxTarefa,
  escritorioId: bigint,
  entrada: DadosTarefa,
  prazoPublicacao?: string | null,
) {
  const titulo = entrada.titulo.trim();
  if (!titulo || titulo.length > 1000 || !dataValida(entrada.prazoEntrega))
    throw new ErroNegocio(
      "tarefa_campos_invalidos",
      "Informe o título e um prazo de entrega válido.",
      422,
    );
  const config = await lerConfiguracaoTarefas(tx, escritorioId);
  const prazoValidacao = entrada.prazoValidacao ?? null;
  if (
    (config?.dtvalidacaoObrigatoria && !prazoValidacao) ||
    (prazoValidacao !== null && !dataValida(prazoValidacao))
  )
    throw new ErroNegocio(
      "tarefa_prazo_validacao_invalido",
      "Informe um prazo de validação válido.",
      422,
    );
  if (prazoPublicacao && entrada.prazoEntrega > prazoPublicacao)
    throw new ErroNegocio(
      "tarefa_prazo_superior",
      "O prazo de entrega da tarefa não pode ser maior que o prazo de entrega da publicação.",
      422,
    );
  const [destinatario] = await tx
    .select({ id: usuario.id })
    .from(usuarioEscritorio)
    .innerJoin(usuario, eq(usuario.id, usuarioEscritorio.usuarioId))
    .where(
      and(
        eq(usuarioEscritorio.escritorioId, escritorioId),
        eq(usuarioEscritorio.usuarioId, entrada.usuarioDestinatarioId),
        eq(usuario.ativo, true),
      ),
    );
  if (!destinatario)
    throw new ErroNegocio(
      "tarefa_destinatario_invalido",
      "Selecione um destinatário ativo neste escritório.",
      422,
    );
  return {
    titulo,
    prazoEntrega: entrada.prazoEntrega,
    prazoValidacao,
    usuarioDestinatarioId: destinatario.id,
    observacao: entrada.observacao?.trim() || null,
  };
}

async function substituirClientes(
  tx: TxTarefa,
  ctx: Contexto,
  item: Tarefa,
  clienteIds: bigint[],
) {
  const { escritorioId, id: tarefaId } = item;
  const ids = [...new Set(clienteIds)];
  if (ids.length) {
    const clientes = await tx
      .select({ id: pessoa.id })
      .from(pessoa)
      .innerJoin(
        pessoaGrupo,
        and(
          eq(pessoaGrupo.escritorioId, escritorioId),
          eq(pessoaGrupo.pessoaId, pessoa.id),
        ),
      )
      .innerJoin(
        pessoaPapelTipo,
        and(
          eq(pessoaPapelTipo.escritorioId, escritorioId),
          eq(pessoaPapelTipo.id, pessoaGrupo.grupoId),
        ),
      )
      .where(
        and(
          eq(pessoa.escritorioId, escritorioId),
          isNull(pessoa.excluidoEm),
          inArray(pessoa.id, ids),
          eq(pessoaPapelTipo.codigo, "cliente"),
        ),
      );
    if (clientes.length !== ids.length)
      throw new ErroNegocio(
        "tarefa_cliente_nao_encontrado",
        "Cliente não encontrado.",
        404,
      );
  }
  await tx
    .delete(tarefaCliente)
    .where(
      and(
        eq(tarefaCliente.escritorioId, escritorioId),
        eq(tarefaCliente.tarefaId, tarefaId),
      ),
    );
  if (ids.length) {
    await tx.insert(tarefaCliente).values(
      ids.map((clienteId) => ({
        escritorioId,
        tarefaId,
        clienteId,
        criadoEm: ctx.agora,
        criadoPor: BigInt(ctx.usuario.id),
      })),
    );
  }
}

async function notificarAtribuicao(tx: TxTarefa, ctx: Contexto, item: Tarefa) {
  if (item.usuarioDestinatarioId === BigInt(ctx.usuario.id)) return;
  await notificar(tx, {
    escritorioId: ctx.escritorioId,
    usuarioIds: [item.usuarioDestinatarioId],
    titulo: "Tarefa atribuída",
    mensagem: item.titulo,
    link: "/tarefas/" + item.id,
    icone: "clipboard-list",
    criadoEm: ctx.agora,
    criadoPor: BigInt(ctx.usuario.id),
  });
}

async function movimentar(
  tx: TxTarefa,
  ctx: Contexto,
  tarefaId: bigint,
  descricao: string,
) {
  await tx.insert(tarefaMovimentacao).values({
    escritorioId: BigInt(ctx.escritorioId),
    tarefaId,
    descricao,
    dataMovimentacao: ctx.agora,
    criadoEm: ctx.agora,
    criadoPor: BigInt(ctx.usuario.id),
  });
}

export async function criarTarefa(ctx: Contexto, entrada: NovaTarefa) {
  exigir(ctx, "tarefas:criar");
  const escritorioId = BigInt(ctx.escritorioId);
  return ctx.db.transaction(async (tx) => {
    const pai =
      entrada.tarefaPrincipalId === undefined
        ? null
        : await lerTarefa(tx, escritorioId, entrada.tarefaPrincipalId);
    const publicacaoId = pai
      ? pai.publicacaoId
      : (entrada.publicacaoId ?? null);
    const vinculada =
      publicacaoId === null
        ? null
        : await lerPublicacao(tx, escritorioId, publicacaoId, true);
    if (pai) await lerTarefa(tx, escritorioId, pai.id, true);

    let processoId = entrada.processoId ?? null;
    if (entrada.andamentoId !== undefined) {
      const [evento] = await tx
        .select({ processoId: andamento.processoId })
        .from(andamento)
        .where(
          and(
            eq(andamento.escritorioId, escritorioId),
            eq(andamento.id, entrada.andamentoId),
          ),
        );
      if (!evento)
        throw new ErroNegocio(
          "andamento_nao_encontrado",
          "Andamento não encontrado.",
          404,
        );
      if (processoId !== null && processoId !== evento.processoId)
        throw new ErroNegocio(
          "tarefa_andamento_invalido",
          "O andamento pertence a outro processo.",
          422,
        );
      processoId = evento.processoId;
    }
    if (processoId !== null) await lerProcesso(tx, escritorioId, processoId);
    const dados = await validarDados(
      tx,
      escritorioId,
      entrada,
      vinculada?.prazo,
    );
    const [inicial] = await tx
      .select({ id: tarefaStatus.id })
      .from(tarefaStatus)
      .where(
        and(
          eq(tarefaStatus.escritorioId, escritorioId),
          eq(tarefaStatus.inicial, true),
        ),
      );
    if (!inicial)
      throw new ErroNegocio(
        "tarefa_sem_status_inicial",
        "Configure o status inicial das tarefas.",
        409,
      );

    const [item] = await tx
      .insert(tarefa)
      .values({
        ...dados,
        escritorioId,
        processoId,
        publicacaoId,
        andamentoId: entrada.andamentoId,
        tarefaStatusId: inicial.id,
        prazoProcessual: entrada.prazoProcessual ?? true,
        dataDisponibilizacao: ctx.agora,
        criadoEm: ctx.agora,
        criadoPor: BigInt(ctx.usuario.id),
      })
      .returning();
    if (pai) {
      await tx.insert(tarefaVinculo).values({
        escritorioId,
        tarefaId: pai.id,
        subtarefaId: item.id,
        criadoEm: ctx.agora,
        criadoPor: BigInt(ctx.usuario.id),
      });
      const data = new Intl.DateTimeFormat("pt-BR", {
        timeZone: TZ,
        dateStyle: "short",
        timeStyle: "medium",
      })
        .format(ctx.agora)
        .replace(", ", " ");
      await movimentar(
        tx,
        ctx,
        pai.id,
        `Subtarefa #${item.id} criada em ${data}`,
      );
    }
    if (vinculada)
      await registrarMovimentacaoPublicacao(
        tx,
        ctx,
        vinculada.id,
        null,
        "Tarefa criada.",
        item.id,
      );
    if (entrada.clienteIds?.length)
      await substituirClientes(tx, ctx, item, entrada.clienteIds);
    await notificarAtribuicao(tx, ctx, item);
    return item;
  });
}

async function bloquearEdicao(
  tx: TxTarefa,
  ctx: Contexto,
  id: bigint,
  bloquearPublicacao: boolean,
) {
  exigir(ctx, "tarefas:ver");
  const escritorioId = BigInt(ctx.escritorioId);
  const inicial = bloquearPublicacao
    ? await lerTarefa(tx, escritorioId, id)
    : null;
  const vinculada =
    inicial?.publicacaoId == null
      ? null
      : await lerPublicacao(tx, escritorioId, inicial.publicacaoId, true);
  const item = await lerTarefa(tx, escritorioId, id, true);
  if (!(await podeEditarTarefa(ctx, tx, item)))
    throw new ErroNegocio(
      "sem_permissao",
      "Você não tem permissão para alterar esta tarefa.",
      403,
    );
  return { item, vinculada };
}

export async function editarTarefa(
  ctx: Contexto,
  id: bigint,
  entrada: DadosTarefa,
) {
  return ctx.db.transaction(async (tx) => {
    const { item, vinculada } = await bloquearEdicao(tx, ctx, id, true);
    const { escritorioId } = item;
    const dados = await validarDados(
      tx,
      escritorioId,
      {
        ...entrada,
        prazoValidacao:
          entrada.prazoValidacao === undefined
            ? item.prazoValidacao
            : entrada.prazoValidacao,
      },
      vinculada?.prazo,
    );
    const [editada] = await tx
      .update(tarefa)
      .set({
        ...dados,
        ...auditoria(ctx),
        prazoProcessual: entrada.prazoProcessual,
      })
      .where(filtroTarefa(escritorioId, id))
      .returning();
    if (entrada.clienteIds)
      await substituirClientes(tx, ctx, editada, entrada.clienteIds);
    if (editada.usuarioDestinatarioId !== item.usuarioDestinatarioId)
      await notificarAtribuicao(tx, ctx, editada);
    return editada;
  });
}

async function publicacaoPronta(
  tx: TxTarefa,
  vinculada: typeof publicacao.$inferSelect,
) {
  if (vinculada.dataEntrega) return false;
  const [resumo] = await tx
    .select({
      alguma: sql<boolean>`count(*) > 0`,
      todas: sql<boolean>`bool_and(${tarefaStatus.fim})`,
    })
    .from(tarefa)
    .innerJoin(tarefaStatus, statusDaTarefa)
    .where(
      and(
        tarefasDoEscritorio(vinculada.escritorioId),
        eq(tarefa.publicacaoId, vinculada.id),
      ),
    );
  return resumo.alguma && resumo.todas;
}

export async function alterarStatusTarefa(
  ctx: Contexto,
  id: bigint,
  statusId: bigint,
) {
  return ctx.db.transaction(async (tx) => {
    const { item, vinculada } = await bloquearEdicao(tx, ctx, id, true);
    const { escritorioId } = item;
    const novo = await lerStatusTarefa(tx, escritorioId, statusId);
    if (novo.fim && !novo.cancelado) {
      const sub = await consultarSubtarefas(tx, escritorioId, id);
      if (sub.some(({ fim, cancelado }) => !fim || cancelado))
        throw new ErroNegocio(
          "subtarefas_nao_finalizadas",
          `Finalize todas as subtarefas antes de alterar o status para ${novo.nome}.`,
          409,
        );
    }
    if (item.arquivado)
      throw new ErroNegocio(
        "tarefa_arquivada",
        "Desarquive a tarefa antes de alterar o status.",
        409,
      );
    const atual = await lerStatusTarefa(tx, escritorioId, item.tarefaStatusId);
    if (atual.cancelado)
      throw new ErroNegocio(
        "tarefa_cancelada",
        "Não é possível alterar o status de uma tarefa cancelada.",
        409,
      );
    const [alterada] = await tx
      .update(tarefa)
      .set({
        ...auditoria(ctx),
        tarefaStatusId: novo.id,
        arquivado: novo.fim,
        dataEntrega: novo.cancelado
          ? null
          : novo.fim
            ? ctx.agora
            : item.dataEntrega,
      })
      .where(filtroTarefa(escritorioId, id))
      .returning();
    await movimentar(
      tx,
      ctx,
      id,
      `Status alterado de ${atual.nome} para ${novo.nome}.`,
    );
    const confirmarEntregaPublicacaoId =
      vinculada && (await publicacaoPronta(tx, vinculada))
        ? vinculada.id
        : null;
    return { tarefa: alterada, confirmarEntregaPublicacaoId };
  });
}

export async function confirmarEntregaPublicacao(
  ctx: Contexto,
  tarefaId: bigint,
) {
  return ctx.db.transaction(async (tx) => {
    const { vinculada } = await bloquearEdicao(tx, ctx, tarefaId, true);
    if (!vinculada)
      throw new ErroNegocio(
        "tarefa_sem_publicacao",
        "A tarefa não está vinculada a uma publicação.",
        409,
      );
    if (vinculada.dataEntrega) return vinculada;
    if (!(await publicacaoPronta(tx, vinculada)))
      throw new ErroNegocio(
        "publicacao_com_tarefas_pendentes",
        "Ainda há tarefas pendentes nesta publicação.",
        409,
      );
    const [entregue] = await tx
      .update(publicacao)
      .set({ ...auditoria(ctx), dataEntrega: dataISOEmSP(ctx.agora) })
      .where(
        and(
          eq(publicacao.escritorioId, vinculada.escritorioId),
          eq(publicacao.id, vinculada.id),
        ),
      )
      .returning();
    await registrarMovimentacaoPublicacao(
      tx,
      ctx,
      vinculada.id,
      vinculada.processoId,
      "Data de entrega registrada.",
    );
    return entregue;
  });
}

export async function arquivarTarefa(
  ctx: Contexto,
  id: bigint,
  arquivar: boolean,
) {
  return ctx.db.transaction(async (tx) => {
    const { item } = await bloquearEdicao(tx, ctx, id, true);
    const { escritorioId } = item;
    if (
      arquivar &&
      !(await lerStatusTarefa(tx, escritorioId, item.tarefaStatusId)).fim
    )
      throw new ErroNegocio(
        "tarefa_nao_finalizada",
        "Só tarefas com status final podem ser arquivadas.",
        409,
      );
    const subtarefas = arquivar
      ? await consultarSubtarefas(tx, escritorioId, id)
      : [];
    await tx
      .update(tarefa)
      .set({ ...auditoria(ctx), arquivado: arquivar })
      .where(
        and(
          tarefasDoEscritorio(escritorioId),
          inArray(tarefa.id, [id, ...subtarefas.map((sub) => sub.id)]),
        ),
      );
    return { ...item, arquivado: arquivar };
  });
}

export async function excluirTarefa(ctx: Contexto, id: bigint) {
  return ctx.db.transaction(async (tx) => {
    const {
      item: { escritorioId },
    } = await bloquearEdicao(tx, ctx, id, false);
    const relacionados = [
      tarefaMovimentacao,
      tarefaHorasTrabalhadas,
      tarefaComentario,
      publicacaoMovimentacao,
    ].map((tabela) =>
      exists(
        tx
          .select({ id: tabela.id })
          .from(tabela)
          .where(
            and(eq(tabela.escritorioId, escritorioId), eq(tabela.tarefaId, id)),
          ),
      ),
    );
    const vinculos = tx
      .select({ id: tarefaVinculo.id })
      .from(tarefaVinculo)
      .where(
        and(
          eq(tarefaVinculo.escritorioId, escritorioId),
          or(eq(tarefaVinculo.tarefaId, id), eq(tarefaVinculo.subtarefaId, id)),
        ),
      );
    const [registro] = await tx
      .select({ id: tarefa.id })
      .from(tarefa)
      .where(
        and(
          filtroTarefa(escritorioId, id),
          or(exists(vinculos), ...relacionados),
        ),
      );
    if (registro)
      throw new ErroNegocio(
        "tarefa_possui_registros",
        "Essa tarefa já possui registros e não pode ser removida.",
        409,
      );
    await tx
      .delete(tarefaCliente)
      .where(
        and(
          eq(tarefaCliente.escritorioId, escritorioId),
          eq(tarefaCliente.tarefaId, id),
        ),
      );
    await tx
      .update(tarefa)
      .set({ ...auditoria(ctx), excluidoEm: ctx.agora })
      .where(filtroTarefa(escritorioId, id));
  });
}

export async function registrarComentario(
  ctx: Contexto,
  tarefaId: bigint,
  texto: string,
) {
  exigir(ctx, "tarefas:ver");
  const escritorioId = BigInt(ctx.escritorioId);
  return ctx.db.transaction(async (tx) => {
    await lerTarefa(tx, escritorioId, tarefaId, true);
    if (!texto.trim())
      throw new ErroNegocio(
        "tarefa_comentario_vazio",
        "Informe o comentário.",
        422,
      );
    const [comentario] = await tx
      .insert(tarefaComentario)
      .values({
        escritorioId,
        tarefaId,
        texto: texto.trim(),
        criadoEm: ctx.agora,
        criadoPor: BigInt(ctx.usuario.id),
      })
      .returning();
    return comentario;
  });
}

export async function registrarHoras(
  ctx: Contexto,
  tarefaId: bigint,
  {
    inicio,
    fim,
    observacao,
  }: { inicio: Date; fim?: Date | null; observacao?: string | null },
) {
  exigir(ctx, "tarefas:ver");
  const escritorioId = BigInt(ctx.escritorioId);
  return ctx.db.transaction(async (tx) => {
    await lerTarefa(tx, escritorioId, tarefaId, true);
    if (
      !Number.isFinite(inicio.getTime()) ||
      (fim && (!Number.isFinite(fim.getTime()) || fim < inicio))
    )
      throw new ErroNegocio(
        "tarefa_intervalo_invalido",
        "Informe um início válido e um fim igual ou posterior ao início.",
        422,
      );
    const [horas] = await tx
      .insert(tarefaHorasTrabalhadas)
      .values({
        escritorioId,
        tarefaId,
        dataInicio: inicio,
        dataFim: fim,
        observacao: observacao?.trim() || null,
        criadoEm: ctx.agora,
        criadoPor: BigInt(ctx.usuario.id),
      })
      .returning();
    return horas;
  });
}

export async function consultarTarefa(ctx: Contexto, id: bigint) {
  exigir(ctx, "tarefas:ver");
  const { db } = ctx;
  const escritorioId = BigInt(ctx.escritorioId);
  const item = await lerTarefa(db, escritorioId, id);
  const [
    status,
    subtarefas,
    vinculos,
    horas,
    comentarios,
    movimentacoes,
    clientes,
    podeEditar,
  ] = await Promise.all([
    lerStatusTarefa(db, escritorioId, item.tarefaStatusId),
    consultarSubtarefas(db, escritorioId, id),
    db
      .select({ pai: tarefaVinculo.tarefaId })
      .from(tarefaVinculo)
      .where(
        and(
          eq(tarefaVinculo.escritorioId, escritorioId),
          eq(tarefaVinculo.subtarefaId, id),
        ),
      ),
    db
      .select()
      .from(tarefaHorasTrabalhadas)
      .where(
        and(
          eq(tarefaHorasTrabalhadas.escritorioId, escritorioId),
          eq(tarefaHorasTrabalhadas.tarefaId, id),
        ),
      )
      .orderBy(
        asc(tarefaHorasTrabalhadas.dataInicio),
        asc(tarefaHorasTrabalhadas.id),
      ),
    db
      .select()
      .from(tarefaComentario)
      .where(
        and(
          eq(tarefaComentario.escritorioId, escritorioId),
          eq(tarefaComentario.tarefaId, id),
        ),
      )
      .orderBy(asc(tarefaComentario.criadoEm), asc(tarefaComentario.id)),
    db
      .select()
      .from(tarefaMovimentacao)
      .where(
        and(
          eq(tarefaMovimentacao.escritorioId, escritorioId),
          eq(tarefaMovimentacao.tarefaId, id),
        ),
      )
      .orderBy(
        asc(tarefaMovimentacao.dataMovimentacao),
        asc(tarefaMovimentacao.id),
      ),
    db
      .select({ id: pessoa.id, nome: pessoa.nome })
      .from(tarefaCliente)
      .innerJoin(
        pessoa,
        and(
          eq(pessoa.id, tarefaCliente.clienteId),
          eq(pessoa.escritorioId, escritorioId),
          isNull(pessoa.excluidoEm),
        ),
      )
      .where(
        and(
          eq(tarefaCliente.escritorioId, escritorioId),
          eq(tarefaCliente.tarefaId, id),
        ),
      )
      .orderBy(asc(pessoa.nome), asc(pessoa.id)),
    podeEditarTarefa(ctx, db, item),
  ]);
  const idsUsuarios = [
    ...new Set(
      [
        item.usuarioDestinatarioId,
        item.criadoPor,
        item.atualizadoPor,
        ...horas.map(({ criadoPor }) => criadoPor),
        ...comentarios.map(({ criadoPor }) => criadoPor),
        ...movimentacoes.map(({ criadoPor }) => criadoPor),
      ].filter((id): id is bigint => id !== null),
    ),
  ];
  const [usuarios, [vinculoPublicacao], [vinculoProcesso]] = await Promise.all([
    db
      .select({ id: usuario.id, nome: usuario.nome })
      .from(usuarioEscritorio)
      .innerJoin(usuario, eq(usuario.id, usuarioEscritorio.usuarioId))
      .where(
        and(
          eq(usuarioEscritorio.escritorioId, escritorioId),
          inArray(usuario.id, idsUsuarios),
        ),
      ),
    item.publicacaoId === null
      ? []
      : db
          .select({
            numeroProcesso: publicacao.numeroProcesso,
            numeroProcessoPrincipal: publicacao.numeroProcessoPrincipal,
            processoId: publicacao.processoId,
            dataDisponibilizacao: publicacao.dataDisponibilizacao,
            dataTratamento: publicacao.dataTratamento,
            jornal: jornal.nome,
          })
          .from(publicacao)
          .leftJoin(
            jornal,
            and(
              eq(jornal.escritorioId, escritorioId),
              eq(jornal.id, publicacao.jornalId),
            ),
          )
          .where(
            and(
              eq(publicacao.escritorioId, escritorioId),
              eq(publicacao.id, item.publicacaoId),
            ),
          ),
    item.processoId === null
      ? []
      : db
          .select({
            numero: sql<
              string | null
            >`coalesce(${processo.numeroCnjNumero}, ${processo.numeroOutro})`,
          })
          .from(processo)
          .where(
            and(
              eq(processo.escritorioId, escritorioId),
              eq(processo.id, item.processoId),
            ),
          ),
  ]);
  const ativas = subtarefas.filter((sub) => !sub.cancelado);
  const duracaoMs = horas.reduce(
    (total, { dataFim, dataInicio }) =>
      total + (dataFim === null ? 0 : dataFim.getTime() - dataInicio.getTime()),
    0,
  );
  const minutos = Math.floor(duracaoMs / 60000);
  const totalHoras =
    String(Math.floor(minutos / 60)).padStart(2, "0") +
    ":" +
    String(minutos % 60).padStart(2, "0");
  return {
    tarefa: item,
    status,
    alertaPrazo: alertaPrazoTarefa(
      item.prazoEntrega,
      status.fim,
      dataISOEmSP(ctx.agora),
    ),
    podeEditar,
    tarefaPrincipalId: vinculos[0]?.pai ?? null,
    subtarefas: {
      itens: subtarefas,
      total: ativas.length,
      pendentes: ativas.filter(({ fim }) => !fim).length,
    },
    horas,
    totalHoras,
    comentarios,
    movimentacoes,
    clientes,
    nomesUsuarios: Object.fromEntries(
      usuarios.map(({ id, nome }) => [String(id), nome]),
    ),
    publicacao: vinculoPublicacao ?? null,
    numeroProcesso: vinculoProcesso?.numero ?? null,
  };
}
