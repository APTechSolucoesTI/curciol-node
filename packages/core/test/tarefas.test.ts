import {
  andamento,
  contratoPessoa,
  contratoProcesso,
  notificacao,
  processo,
  publicacao,
  publicacaoMovimentacao,
  tarefa,
  tarefaCliente,
  tarefaConfiguracao,
  tarefaMovimentacao,
  tarefaStatus,
  tarefaUsuarioMaster,
  tipoAndamento,
  tipoProcesso,
  usuarioEscritorio,
} from "@curciol/db/schema";
import { and, eq } from "drizzle-orm";
import { expect, it } from "vitest";
import {
  criarCliente,
  criarContratoTeste,
  criarEscritorio,
  criarPessoa,
  garantirUsuarioTeste,
} from "../../db/test/fixtures.ts";
import { dbTeste } from "../../db/test/setup.ts";
import type { Contexto } from "../src/contexto.ts";
import {
  propagarPrazoParaTarefas,
  salvarPrazoManual,
} from "../src/processos/prazo.service.ts";
import {
  alterarStatusTarefa,
  editarTarefa,
  arquivarTarefa,
  criarTarefa,
  consultarTarefa,
  excluirTarefa,
  registrarComentario,
  registrarHoras,
  confirmarEntregaPublicacao,
} from "../src/tarefas/tarefa.service.ts";
import {
  alertaPrazoTarefa,
  listarTarefas,
} from "../src/tarefas/tarefa-leitura.service.ts";
import { salvarStatusTarefa } from "../src/tarefas/tarefa-configuracao.service.ts";
import { tarefasDaPublicacao } from "../src/tarefas/tarefa-publicacao.ts";

async function preparar(codigo: string) {
  const { id: escritorioId } = await criarEscritorio(dbTeste, { codigo });
  for (const id of [1, 2, 3]) {
    await garantirUsuarioTeste(dbTeste, id);
    await dbTeste
      .insert(usuarioEscritorio)
      .values({ escritorioId, usuarioId: BigInt(id) });
  }
  const ctx: Contexto = {
    db: dbTeste,
    escritorioId: Number(escritorioId),
    usuario: { id: 1, nome: "Autor", isAdmin: false, isSocio: false },
    permissoes: new Set([
      "tarefas:criar",
      "tarefas:ver",
      "configuracoes-tarefas-status-de-tarefas:editar",
    ]),
    agora: new Date("2026-11-19T17:37:05Z"),
    requestId: "tarefas-teste",
  };
  const como = (id: number) => ({ ...ctx, usuario: { ...ctx.usuario, id } });
  const [inicial, meio, final, cancelado] = await dbTeste
    .insert(tarefaStatus)
    .values([
      {
        escritorioId,
        nome: "A fazer",
        kanban: 1,
        cor: "#123456",
        inicial: true,
      },
      { escritorioId, nome: "Em execução", kanban: 2, cor: "#123456" },
      { escritorioId, nome: "Concluído", kanban: 3, cor: "#123456", fim: true },
      {
        escritorioId,
        nome: "Cancelado",
        kanban: 4,
        cor: "#123456",
        fim: true,
        cancelado: true,
      },
    ])
    .returning();
  const entrada = {
    titulo: "Conferir prazo",
    usuarioDestinatarioId: 2n,
    prazoEntrega: "2026-11-20",
  };
  async function prepararProcesso() {
    const [tipo] = await dbTeste
      .insert(tipoProcesso)
      .values({ escritorioId, codigo: "JUDICIAL", nome: "Judicial" })
      .returning();
    const [proc] = await dbTeste
      .insert(processo)
      .values({ escritorioId, tipoProcessoId: tipo.id })
      .returning();
    return proc;
  }
  return {
    ctx,
    escritorioId,
    como,
    entrada,
    inicial,
    meio,
    final,
    cancelado,
    prepararProcesso,
  };
}

it("10/RN-TAR-001 10/RN-TAR-002 10/RN-TAR-004: criação manual, destinatário ativo, campos obrigatórios e hora correta", async () => {
  const { ctx, escritorioId, entrada, inicial, prepararProcesso } =
    await preparar("tar-criar");
  const processo = await prepararProcesso();
  const [tipo] = await dbTeste
    .insert(tipoAndamento)
    .values({ escritorioId, nome: "Manual" })
    .returning();
  const [evento] = await dbTeste
    .insert(andamento)
    .values({
      escritorioId,
      processoId: processo.id,
      tipoAndamentoId: tipo.id,
      titulo: "Movimento",
    })
    .returning();
  expect((await listarTarefas(ctx)).total).toBe(0);
  await expect(
    criarTarefa(ctx, { ...entrada, titulo: " " }),
  ).rejects.toMatchObject({ status: 422 });
  await expect(
    criarTarefa(ctx, { ...entrada, prazoEntrega: "" }),
  ).rejects.toMatchObject({ status: 422 });
  await expect(
    criarTarefa(ctx, { ...entrada, usuarioDestinatarioId: 999n }),
  ).rejects.toMatchObject({ status: 422 });
  await dbTeste.insert(tarefaConfiguracao).values({
    escritorioId,
    temDtvalidacao: true,
    dtvalidacaoObrigatoria: true,
  });
  await expect(criarTarefa(ctx, entrada)).rejects.toMatchObject({
    status: 422,
  });
  const item = await criarTarefa(ctx, {
    ...entrada,
    prazoValidacao: "2026-11-19",
    andamentoId: evento.id,
  });
  expect(item).toMatchObject({
    tarefaStatusId: inicial.id,
    dataDisponibilizacao: ctx.agora,
    arquivado: false,
    prazoProcessual: true,
    andamentoId: evento.id,
    processoId: processo.id,
  });
  expect(item.dataDisponibilizacao.toISOString()).toBe(
    "2026-11-19T17:37:05.000Z",
  );
});

it("10/RN-TAR-003 10/RN-TAR-005 10/RN-TAR-007: prazo opcional da publicação e edição preservam o estado e a movimentação", async () => {
  const { ctx, escritorioId, entrada, meio } = await preparar("tar-publicacao");
  const [comPrazo, semPrazo] = await dbTeste
    .insert(publicacao)
    .values([{ escritorioId, prazo: "2026-11-20" }, { escritorioId }])
    .returning();
  await expect(
    criarTarefa(ctx, {
      ...entrada,
      publicacaoId: comPrazo.id,
      prazoEntrega: "2026-11-21",
    }),
  ).rejects.toMatchObject({ status: 422 });
  const item = await criarTarefa(ctx, {
    ...entrada,
    publicacaoId: comPrazo.id,
  });
  await criarTarefa(ctx, {
    ...entrada,
    publicacaoId: semPrazo.id,
    prazoEntrega: "2026-11-21",
  });
  await alterarStatusTarefa(ctx, item.id, meio.id);
  const editado = await editarTarefa(
    { ...ctx, agora: new Date("2026-11-20T14:00:00Z") },
    item.id,
    { ...entrada, titulo: "Revisar novamente" },
  );
  expect(editado).toMatchObject({
    tarefaStatusId: meio.id,
    dataDisponibilizacao: item.dataDisponibilizacao,
  });
  expect(
    await dbTeste
      .select()
      .from(publicacaoMovimentacao)
      .where(
        and(
          eq(publicacaoMovimentacao.escritorioId, escritorioId),
          eq(publicacaoMovimentacao.publicacaoId, comPrazo.id),
        ),
      ),
  ).toMatchObject([{ tarefaId: item.id, descricao: "Tarefa criada." }]);
});

it("10/RN-TAR-006 10/RN-TAR-010 10/RN-TAR-012 10/RN-TAR-017: filhos, status terminal, movimentações e arquivo", async () => {
  const {
    ctx,
    escritorioId,
    entrada,
    final,
    cancelado,
    meio,
    prepararProcesso,
  } = await preparar("tar-status");
  const proc = await prepararProcesso();
  const [pub] = await dbTeste
    .insert(publicacao)
    .values({ escritorioId })
    .returning();
  const pai = await criarTarefa(ctx, {
    ...entrada,
    processoId: proc.id,
    publicacaoId: pub.id,
  });
  const filhas = [];
  for (let i = 0; i < 3; i++) {
    filhas.push(
      await criarTarefa(ctx, {
        ...entrada,
        prazoEntrega: "2026-11-21",
        tarefaPrincipalId: pai.id,
      }),
    );
  }
  expect(filhas[0]).toMatchObject({ publicacaoId: pub.id, processoId: null });
  expect(
    await dbTeste
      .select()
      .from(tarefaMovimentacao)
      .where(
        and(
          eq(tarefaMovimentacao.escritorioId, escritorioId),
          eq(tarefaMovimentacao.tarefaId, pai.id),
        ),
      ),
  ).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        descricao:
          "Subtarefa #" + filhas[0].id + " criada em 19/11/2026 14:37:05",
      }),
    ]),
  );
  await expect(alterarStatusTarefa(ctx, pai.id, 999n)).rejects.toMatchObject({
    status: 404,
  });
  const { tarefa: entregue } = await alterarStatusTarefa(
    ctx,
    filhas[0].id,
    final.id,
  );
  expect(entregue).toMatchObject({ dataEntrega: ctx.agora, arquivado: true });
  await alterarStatusTarefa(ctx, filhas[1].id, final.id);
  expect(
    (await alterarStatusTarefa(ctx, filhas[2].id, cancelado.id)).tarefa,
  ).toMatchObject({ dataEntrega: null, arquivado: true });
  await expect(
    alterarStatusTarefa(ctx, pai.id, final.id),
  ).rejects.toMatchObject({ codigo: "subtarefas_nao_finalizadas" });
  await expect(
    alterarStatusTarefa(ctx, filhas[2].id, meio.id),
  ).rejects.toMatchObject({ codigo: "tarefa_arquivada" });
  await arquivarTarefa(ctx, filhas[2].id, false);
  await expect(
    alterarStatusTarefa(ctx, filhas[2].id, meio.id),
  ).rejects.toMatchObject({ codigo: "tarefa_cancelada" });
  expect((await consultarTarefa(ctx, pai.id)).subtarefas).toMatchObject({
    total: 2,
    pendentes: 0,
  });
  expect((await consultarTarefa(ctx, filhas[2].id)).tarefaPrincipalId).toBe(
    pai.id,
  );
  await alterarStatusTarefa(ctx, pai.id, cancelado.id);
  await arquivarTarefa(ctx, pai.id, true);
  await arquivarTarefa(ctx, pai.id, false);
  expect((await consultarTarefa(ctx, filhas[2].id)).tarefa.arquivado).toBe(
    true,
  );
});

it("10/RN-TAR-008 10/RN-TAR-013: clientes do escritório, exclusão segura e autorização por criador, destinatário ou master", async () => {
  const { ctx, escritorioId, como, entrada } = await preparar("tar-permissoes");
  const cliente = await criarCliente(dbTeste, escritorioId);
  const pessoa = await criarPessoa(dbTeste, escritorioId);
  await expect(
    criarTarefa(ctx, { ...entrada, clienteIds: [pessoa.id] }),
  ).rejects.toMatchObject({ status: 404 });
  const item = await criarTarefa(ctx, {
    ...entrada,
    clienteIds: [cliente.id, cliente.id],
  });
  expect(
    await dbTeste
      .select()
      .from(tarefaCliente)
      .where(eq(tarefaCliente.escritorioId, escritorioId)),
  ).toHaveLength(1);
  await expect(consultarTarefa(como(3), item.id)).resolves.toMatchObject({
    tarefa: { id: item.id },
    podeEditar: false,
  });
  await expect(editarTarefa(como(3), item.id, entrada)).rejects.toMatchObject({
    status: 403,
  });
  await expect(excluirTarefa(como(3), item.id)).rejects.toMatchObject({
    status: 403,
  });
  await expect(
    editarTarefa({ ...ctx, escritorioId: 999 }, item.id, entrada),
  ).rejects.toMatchObject({ status: 404 });
  await editarTarefa(como(2), item.id, { ...entrada, clienteIds: [] });
  expect(
    await dbTeste
      .select()
      .from(tarefaCliente)
      .where(eq(tarefaCliente.escritorioId, escritorioId)),
  ).toHaveLength(0);
  const [config] = await dbTeste
    .insert(tarefaConfiguracao)
    .values({ escritorioId })
    .returning();
  await dbTeste.insert(tarefaUsuarioMaster).values({
    escritorioId,
    tarefaConfiguracaoId: config.id,
    usuarioMasterId: 3n,
  });
  await editarTarefa(como(3), item.id, entrada);
  const livre = await criarTarefa(ctx, entrada);
  await excluirTarefa(como(3), livre.id);
  await expect(consultarTarefa(ctx, livre.id)).rejects.toMatchObject({
    status: 404,
  });
  await registrarComentario(como(3), item.id, "Revisado.");
  await expect(excluirTarefa(ctx, item.id)).rejects.toMatchObject({
    status: 409,
  });
});

it("10/RN-TAR-009: valida ordem do inicial e dos finais e as flags especiais", async () => {
  const { ctx, inicial, meio, final } = await preparar("tar-config");
  await expect(
    salvarStatusTarefa(ctx, { ...inicial, kanban: 5 }),
  ).rejects.toMatchObject({ status: 422 });
  await expect(
    salvarStatusTarefa(ctx, { ...final, kanban: 1 }),
  ).rejects.toMatchObject({ status: 422 });
  await expect(
    salvarStatusTarefa(ctx, { ...meio, cancelado: true }),
  ).rejects.toMatchObject({ status: 422 });
  await expect(
    salvarStatusTarefa(ctx, { ...meio, nome: "Revisão" }),
  ).resolves.toMatchObject({ nome: "Revisão" });
});

it("10/RN-TAR-011: só pede a entrega quando todas terminam e revalida ao confirmar", async () => {
  const { ctx, escritorioId, entrada, final, cancelado } =
    await preparar("tar-entrega");
  const [pub] = await dbTeste
    .insert(publicacao)
    .values({ escritorioId })
    .returning();
  const criar = () => criarTarefa(ctx, { ...entrada, publicacaoId: pub.id });
  const primeiro = await criar();
  const segundo = await criar();
  expect(
    (await alterarStatusTarefa(ctx, primeiro.id, final.id))
      .confirmarEntregaPublicacaoId,
  ).toBeNull();
  expect(
    (await alterarStatusTarefa(ctx, segundo.id, cancelado.id))
      .confirmarEntregaPublicacaoId,
  ).toBe(pub.id);
  const terceiro = await criar();
  await expect(
    confirmarEntregaPublicacao(ctx, segundo.id),
  ).rejects.toMatchObject({ status: 409 });
  await alterarStatusTarefa(ctx, terceiro.id, final.id);
  await confirmarEntregaPublicacao(
    { ...ctx, agora: new Date("2026-11-20T01:00:00Z") },
    segundo.id,
  );
  expect(
    await dbTeste
      .select({ entrega: publicacao.dataEntrega })
      .from(publicacao)
      .where(eq(publicacao.escritorioId, escritorioId)),
  ).toEqual([{ entrega: "2026-11-19" }]);
});

it("10/RN-TAR-005: prazo da publicação verifica as tarefas e propaga a data confirmada", async () => {
  const { ctx, escritorioId, entrada } = await preparar("tar-propagar");
  const [vinculada, outra] = await dbTeste
    .insert(publicacao)
    .values([{ escritorioId }, { escritorioId }])
    .returning();
  const item = await criarTarefa(ctx, {
    ...entrada,
    publicacaoId: vinculada.id,
  });
  const externa = await criarTarefa(ctx, {
    ...entrada,
    publicacaoId: outra.id,
  });
  const salvar = (data: string) =>
    salvarPrazoManual(
      ctx,
      { id: vinculada.id, tipo: "prazo", data },
      tarefasDaPublicacao,
    );
  await expect(salvar("2026-11-19")).rejects.toMatchObject({
    codigo: "tarefas_com_prazo_superior",
  });
  await expect(salvar("2026-11-21")).resolves.toMatchObject({
    tarefas: [{ id: item.id, prazo: "2026-11-20" }],
  });
  await expect(
    propagarPrazoParaTarefas(
      ctx,
      vinculada.id,
      "2026-11-21",
      tarefasDaPublicacao,
    ),
  ).resolves.toEqual({ atualizadas: 1 });
  expect((await consultarTarefa(ctx, item.id)).tarefa.prazoEntrega).toBe(
    "2026-11-21",
  );
  expect((await consultarTarefa(ctx, externa.id)).tarefa.prazoEntrega).toBe(
    "2026-11-20",
  );
});

it("10/RN-TAR-014: alerta de prazo compara os limites de 18, 24 e 25 de novembro", () => {
  expect(alertaPrazoTarefa("2026-11-18", false, "2026-11-19")).toBe("expirado");
  expect(alertaPrazoTarefa("2026-11-24", false, "2026-11-19")).toBe(
    "a_expirar",
  );
  expect(alertaPrazoTarefa("2026-11-25", false, "2026-11-19")).toBeNull();
  expect(alertaPrazoTarefa("2026-11-18", true, "2026-11-19")).toBeNull();
});

it("10/RN-TAR-015 10/RN-TAR-016 10/RN-TAR-018 10/RN-TAR-021: contadores e filtros concordam e incluem o vínculo processual da publicação", async () => {
  const { ctx, escritorioId, entrada, cancelado, prepararProcesso } =
    await preparar("tar-lista");
  const proc = await prepararProcesso();
  const cliente = await criarCliente(dbTeste, escritorioId, {
    nome: "Ágata de Teste",
  });
  const contrato = await criarContratoTeste(dbTeste, escritorioId);
  await dbTeste
    .insert(contratoProcesso)
    .values({ escritorioId, contratoId: contrato.id, processoId: proc.id });
  await dbTeste
    .insert(contratoPessoa)
    .values({ escritorioId, contratoId: contrato.id, clienteId: cliente.id });
  const [pub] = await dbTeste
    .insert(publicacao)
    .values({ escritorioId, processoId: proc.id })
    .returning();
  await dbTeste.insert(tarefaConfiguracao).values({
    escritorioId,
    temDtvalidacao: true,
    dtvalidacaoObrigatoria: true,
  });
  const atrasada = await criarTarefa(ctx, {
    ...entrada,
    processoId: proc.id,
    prazoEntrega: "2026-11-18",
    prazoValidacao: "2026-11-18",
  });
  const ativa = await criarTarefa(ctx, {
    ...entrada,
    publicacaoId: pub.id,
    prazoEntrega: "2026-11-24",
    prazoValidacao: "2026-11-17",
  });
  const cancelada = await criarTarefa(ctx, {
    ...entrada,
    prazoEntrega: "2026-11-18",
    prazoValidacao: "2026-11-17",
  });
  await alterarStatusTarefa(ctx, cancelada.id, cancelado.id);
  const arquivada = await criarTarefa(ctx, {
    ...entrada,
    prazoEntrega: "2026-11-18",
    prazoValidacao: "2026-11-17",
  });
  await dbTeste
    .update(tarefa)
    .set({ arquivado: true })
    .where(
      and(eq(tarefa.escritorioId, escritorioId), eq(tarefa.id, arquivada.id)),
    );
  const lista = await listarTarefas(ctx, {
    destinatarios: [2n],
    arquivadas: "todas",
    rapido: "pendentes",
  });
  expect(lista.contadores).toEqual({ pendentes: 2, expirados: 1, aExpirar: 1 });
  expect(lista.itens.map(({ id }) => id)).toEqual([ativa.id, atrasada.id]);
  expect(lista.itens.map(({ cliente }) => cliente)).toEqual([
    "Ágata de Teste",
    "Ágata de Teste",
  ]);
  expect((await listarTarefas(ctx, { clienteBusca: "agata" })).total).toBe(2);
  expect(
    (await listarTarefas(ctx, { processoId: proc.id })).itens.map(
      ({ id }) => id,
    ),
  ).toEqual([ativa.id, atrasada.id]);
});

it("10/RN-TAR-019 10/RN-TAR-020 10/RN-NOT-001: horas, comentários e notificações somente na atribuição a outra pessoa", async () => {
  const { ctx, escritorioId, como, entrada, final } =
    await preparar("tar-atividade");
  const item = await criarTarefa(ctx, entrada);
  await criarTarefa(ctx, { ...entrada, usuarioDestinatarioId: 1n });
  await editarTarefa(ctx, item.id, entrada);
  await editarTarefa(ctx, item.id, { ...entrada, usuarioDestinatarioId: 3n });
  await registrarComentario(como(2), item.id, "Revisado.");
  const inicio = new Date("2026-11-19T14:00:00Z");
  await expect(
    registrarHoras(como(2), item.id, {
      inicio,
      fim: new Date("2026-11-19T13:59:00Z"),
    }),
  ).rejects.toMatchObject({ status: 422 });
  await registrarHoras(como(2), item.id, { inicio });
  await registrarHoras(como(2), item.id, {
    inicio,
    fim: new Date("2026-11-19T15:35:00Z"),
  });
  await registrarHoras(como(3), item.id, {
    inicio,
    fim: new Date("2026-11-19T14:10:00Z"),
  });
  await alterarStatusTarefa(ctx, item.id, final.id);
  const consulta = await consultarTarefa(como(2), item.id);
  expect(consulta.totalHoras).toBe("01:45");
  expect(consulta.horas).toHaveLength(3);
  expect(consulta.comentarios).toMatchObject([
    { texto: "Revisado.", criadoPor: 2n },
  ]);
  const notificacoes = await dbTeste
    .select()
    .from(notificacao)
    .where(eq(notificacao.escritorioId, escritorioId));
  expect(notificacoes.map(({ usuarioId }) => usuarioId).sort()).toEqual([
    2n,
    3n,
  ]);
});
