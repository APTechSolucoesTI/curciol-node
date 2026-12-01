import { buscarDestinatariosAdmin } from "@curciol/core/acesso/destinatarios-admin";
import {
  grupo,
  jobExecucao,
  notificacao,
  usuario,
  usuarioEscritorio,
  usuarioGrupo,
} from "@curciol/db/schema";
import { eq } from "drizzle-orm";
import { expect, it, vi } from "vitest";
import {
  criarEscritorio,
  garantirUsuarioTeste,
} from "../../../packages/db/test/fixtures";
import { dbTeste } from "../../../packages/db/test/setup";
import { criarAgendador } from "../src/agendador";
import { registrarJobs } from "../src/jobs/registro";

it("carrega o registro de jobs no Node usado pelo worker", async () => {
  await promisify(execFile)(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      "await import('./src/jobs/registro.ts'); const { criarAdaptadorEmail } = await import('@curciol/core/email'); if (typeof criarAdaptadorEmail !== 'function') process.exitCode = 1;",
    ],
    {
      cwd: fileURLToPath(new URL("../", import.meta.url)),
      windowsHide: true,
      timeout: 20_000,
    },
  );
}, 25_000);

it("09/RN-APM-010 13/RN-PERF-006 13/RN-SEG-018: registra sincronizações, buscas e expurgo com o calendário previsto", async () => {
  const agendador = criarAgendador({ db: dbTeste });
  const registrar = vi.spyOn(agendador, "registrarJob");
  try {
    registrarJobs(agendador);
    expect(registrar).toHaveBeenCalledWith(
      expect.objectContaining({
        nome: "apmail.sincronizar",
        cron: "*/5 * * * *",
        executarComRegistro: expect.any(Function),
      }),
    );
    expect(registrar).toHaveBeenCalledWith(
      expect.objectContaining({
        nome: "publicacoes.hoje",
        cron: "0 8,12 * * *",
        executarComRegistro: expect.any(Function),
      }),
    );
    expect(registrar).toHaveBeenCalledWith(
      expect.objectContaining({
        nome: "publicacoes.sete_dias",
        cron: "0 7 * * 1",
        executarComRegistro: expect.any(Function),
      }),
    );
    expect(registrar).toHaveBeenCalledWith(
      expect.objectContaining({
        nome: "converter-documentos",
        executar: expect.any(Function),
        sobDemanda: true,
      }),
    );
    for (const [nome, cron] of [
      ["apchat.vigiar_respostas", "* * * * *"],
      ["apchat.fila_contatos", "*/5 * * * *"],
      ["mensagens.agendadas", "* * * * *"],
      ["mensagens-saida", "* * * * *"],
      ["auditoria.expurgar-logs", "0 3 * * *"],
    ])
      expect(registrar).toHaveBeenCalledWith(
        expect.objectContaining({ nome, cron, executar: expect.any(Function) }),
      );
  } finally {
    await agendador.parar();
  }
});

it("registra jobs sob demanda quando há trabalho ou falha, preservando o polling ocioso", async () => {
  const agendador = criarAgendador({ db: dbTeste });
  const nome = "fila-sob-demanda";
  const executar = vi
    .fn<() => Promise<string | null>>()
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce("Conversão concluída.")
    .mockRejectedValueOnce(new Error("erro privado"));
  const job = { nome, cron: "*/3 * * * * *", sobDemanda: true, executar };
  await expect(agendador.executarJob(job)).resolves.toBe("ok");
  expect(
    await dbTeste.select().from(jobExecucao).where(eq(jobExecucao.job, nome)),
  ).toHaveLength(0);
  await expect(agendador.executarJob(job)).resolves.toBe("ok");
  await expect(agendador.executarJob(job)).resolves.toBe("erro");
  expect(
    await dbTeste
      .select({ status: jobExecucao.status })
      .from(jobExecucao)
      .where(eq(jobExecucao.job, nome)),
  ).toEqual(expect.arrayContaining([{ status: "ok" }, { status: "erro" }]));
});

it("13/RN-PERF-006: pula um job que já tem o lock", async () => {
  const job = {
    nome: "job-teste",
    cron: "* * * * *",
    executar: vi.fn(async () => "ok"),
  };
  const conexao = await dbTeste.$client.reserve();
  try {
    await conexao`select pg_advisory_lock(hashtextextended(${job.nome}, 0))`;
    expect(await criarAgendador({ db: dbTeste }).executarJob(job)).toBe(
      "ocupado",
    );
    expect(job.executar).not.toHaveBeenCalled();
  } finally {
    await conexao`select pg_advisory_unlock(hashtextextended(${job.nome}, 0))`;
    conexao.release();
  }
});

it("grava erro e notifica apenas Admins ativos vinculados ao escritório", async () => {
  await garantirUsuarioTeste(dbTeste, 3);
  await garantirUsuarioTeste(dbTeste, 4);
  await garantirUsuarioTeste(dbTeste, 5);
  const office = await criarEscritorio(dbTeste);
  const [admin] = await dbTeste
    .insert(grupo)
    .values({ codigo: "admin", nome: "Admin" })
    .returning();
  await dbTeste
    .insert(usuarioEscritorio)
    .values(
      [3n, 4n, 5n].map((usuarioId) => ({ usuarioId, escritorioId: office.id })),
    );
  await dbTeste
    .insert(usuarioGrupo)
    .values([3n, 5n].map((usuarioId) => ({ usuarioId, grupoId: admin.id })));
  await dbTeste.update(usuario).set({ ativo: false }).where(eq(usuario.id, 5n));
  const buscarAdmins = () => buscarDestinatariosAdmin(dbTeste);
  const job = {
    nome: "falha-de-teste",
    cron: "* * * * *",
    executar: async () => {
      throw new Error("detalhe privado");
    },
  };
  expect(
    await criarAgendador({ db: dbTeste, buscarAdmins }).executarJob(job),
  ).toBe("erro");
  const [registro] = await dbTeste
    .select()
    .from(jobExecucao)
    .where(eq(jobExecucao.job, job.nome));
  expect(registro).toMatchObject({
    status: "erro",
    mensagem: "Falha ao executar o job",
  });
  expect(registro.fim).toBeInstanceOf(Date);
  const avisos = await dbTeste
    .select()
    .from(notificacao)
    .where(eq(notificacao.escritorioId, office.id));
  expect(avisos).toHaveLength(1);
  expect(avisos[0]).toMatchObject({
    usuarioId: 3n,
    titulo: "Falha em tarefa agendada",
  });
});
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
