import { sql } from "drizzle-orm";
import { expect, it } from "vitest";
import { criarContratoTeste, criarEscritorio, criarPessoa, garantirUsuarioTeste } from "./fixtures.ts";
import { dbTeste } from "./setup.ts";

it("cria as dez tabelas de tarefas e preferências com auditoria", async () => {
  const tabelas = await dbTeste.execute<{ tabela: string }>(sql`
    select table_name as tabela from information_schema.columns
    where table_schema = 'public' and column_name = 'criado_em'
  `);
  expect(tabelas.map(({ tabela }) => tabela)).toEqual(expect.arrayContaining([
    "tarefa", "tarefa_cliente", "tarefa_comentario", "tarefa_configuracao",
    "tarefa_horas_trabalhadas", "tarefa_movimentacao", "tarefa_status",
    "tarefa_usuario_master", "tarefa_vinculo", "preferencia_sistema",
  ]));
});

it("10/RN-TAR-002 10/RN-TAR-009 10/RN-TAR-019: restringe o status ao escritório e valida o intervalo de horas", async () => {
  const { id: local } = await criarEscritorio(dbTeste);
  const { id: outro } = await criarEscritorio(dbTeste, { codigo: "tarefas-outro" });
  await garantirUsuarioTeste(dbTeste, 1);
  await dbTeste.execute(sql`insert into usuario_escritorio (usuario_id, escritorio_id) values (1, ${local})`);
  const criarStatus = async (escritorio: bigint) => (await dbTeste.execute<{ id: string }>(sql`
    insert into tarefa_status (escritorio_id, nome, kanban, cor, inicial)
    values (${escritorio}, 'A fazer', 1, '#1686A7', true) returning id
  `))[0].id;
  const status = await criarStatus(local);
  const externo = await criarStatus(outro);
  await expect(criarStatus(local)).rejects.toMatchObject({ cause: { code: "23505" } });
  await expect(dbTeste.execute(sql`
    insert into tarefa (escritorio_id, tarefa_status_id, titulo, usuario_destinatario_id)
    values (${local}, ${status}, 'Tarefa sem prazo de entrega', 1)
  `)).rejects.toMatchObject({ cause: { code: "23502" } });
  const criarTarefa = (statusId: string) => dbTeste.execute<{ id: string }>(sql`
    insert into tarefa (escritorio_id, tarefa_status_id, titulo, usuario_destinatario_id, prazo_entrega)
    values (${local}, ${statusId}, 'Revisar publicação', 1, '2026-11-30') returning id
  `);
  await expect(criarTarefa(externo)).rejects.toMatchObject({ cause: { code: "23503" } });
  const [tarefa] = await criarTarefa(status);
  const registrarHoras = (fim: string | null) => dbTeste.execute(sql`
    insert into tarefa_horas_trabalhadas (escritorio_id, tarefa_id, data_inicio, data_fim)
    values (${local}, ${tarefa.id}, '2026-11-27T12:00:00Z', ${fim}::timestamptz)
  `);
  await expect(registrarHoras("2026-11-27T11:59:00Z")).rejects.toMatchObject({ cause: { code: "23514" } });
  await registrarHoras(null);
  await registrarHoras("2026-11-27T12:00:00Z");
  await expect(dbTeste.execute(sql`
    insert into tarefa_vinculo (escritorio_id, tarefa_id, subtarefa_id)
    values (${local}, ${tarefa.id}, ${tarefa.id})
  `)).rejects.toMatchObject({ cause: { code: "23514" } });
});

it("10/RN-PRF-001: conserva o padrão de zoom 100 e uma preferência por usuário no escritório", async () => {
  const { id: escritorio } = await criarEscritorio(dbTeste);
  await garantirUsuarioTeste(dbTeste, 1);
  await dbTeste.execute(sql`insert into usuario_escritorio (usuario_id, escritorio_id) values (1, ${escritorio})`);
  const gravar = () => dbTeste.execute<{ zoom: number; menu_fixado: boolean }>(sql`
    insert into preferencia_sistema (escritorio_id, usuario_id)
    values (${escritorio}, 1) returning zoom, menu_fixado
  `);
  await expect(gravar()).resolves.toEqual([{ zoom: 100, menu_fixado: false }]);
  await expect(gravar()).rejects.toMatchObject({ cause: { code: "23505" } });
});

it("10/RN-TAR-021: reúne os três vínculos com uma pessoa e exclui tarefas inativadas", async () => {
  const { id: escritorio } = await criarEscritorio(dbTeste);
  const cliente = await criarPessoa(dbTeste, escritorio);
  const contrato = await criarContratoTeste(dbTeste, escritorio);
  await garantirUsuarioTeste(dbTeste, 1);
  await dbTeste.execute(sql`insert into usuario_escritorio (usuario_id, escritorio_id) values (1, ${escritorio})`);
  const [tipo] = await dbTeste.execute<{ id: string }>(sql`
    insert into tipo_processo (escritorio_id, nome, codigo) values (${escritorio}, 'Judicial', 'JUDICIAL') returning id
  `);
  const [processo] = await dbTeste.execute<{ id: string }>(sql`
    insert into processo (escritorio_id, tipo_processo_id) values (${escritorio}, ${tipo.id}) returning id
  `);
  await dbTeste.execute(sql`
    insert into contrato_processo (escritorio_id, contrato_id, processo_id) values (${escritorio}, ${contrato.id}, ${processo.id})
  `);
  await dbTeste.execute(sql`
    insert into contrato_pessoa (escritorio_id, contrato_id, cliente_id) values (${escritorio}, ${contrato.id}, ${cliente.id})
  `);
  const [publicacao] = await dbTeste.execute<{ id: string }>(sql`
    insert into publicacao (escritorio_id, processo_id) values (${escritorio}, ${processo.id}) returning id
  `);
  const [status] = await dbTeste.execute<{ id: string }>(sql`
    insert into tarefa_status (escritorio_id, nome, kanban, cor) values (${escritorio}, 'A fazer', 1, '#1686A7') returning id
  `);
  const [tarefa] = await dbTeste.execute<{ id: string }>(sql`
    insert into tarefa (escritorio_id, titulo, tarefa_status_id, usuario_destinatario_id, processo_id, publicacao_id, prazo_entrega)
    values (${escritorio}, 'Revisar', ${status.id}, 1, ${processo.id}, ${publicacao.id}, '2026-11-30') returning id
  `);
  await dbTeste.execute(sql`
    insert into tarefa_cliente (escritorio_id, tarefa_id, cliente_id) values (${escritorio}, ${tarefa.id}, ${cliente.id})
  `);
  const { consultarTarefasCliente } = await import("../src/consultas/tarefas.ts");
  const consultar = () => consultarTarefasCliente(dbTeste, escritorio, cliente.id);
  const linhas = await consultar();
  expect(linhas.map(({ origem }) => origem).sort()).toEqual(["Cliente", "Processo", "Publicação"]);
  expect(linhas).toEqual(expect.arrayContaining([
    expect.objectContaining({ origem: "Cliente", pessoaId: cliente.id, complementoId: null }),
    expect.objectContaining({ origem: "Processo", tarefaId: BigInt(tarefa.id), complementoId: BigInt(processo.id) }),
    expect.objectContaining({ origem: "Publicação", complementoId: BigInt(publicacao.id) }),
  ]));
  await dbTeste.execute(sql`update tarefa set excluido_em = now() where escritorio_id = ${escritorio} and id = ${tarefa.id}`);
  expect(await consultar()).toEqual([]);
});
