import { jobExecucao, notificacao } from "@curciol/db/schema";
import { eq } from "drizzle-orm";
import { expect, it, vi } from "vitest";
import {
  criarEscritorio,
  garantirUsuarioTeste,
} from "../../../packages/db/test/fixtures";
import { dbTeste } from "../../../packages/db/test/setup";
import { criarAgendador } from "../src/agendador";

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

it("grava erro e notifica somente os administradores devolvidos pelo resolvedor", async () => {
  await garantirUsuarioTeste(dbTeste, 3);
  const office = await criarEscritorio(dbTeste);
  const buscarAdmins = vi.fn(async () => [
    { escritorioId: Number(office.id), usuarioIds: [3] },
  ]);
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
  const [aviso] = await dbTeste
    .select()
    .from(notificacao)
    .where(eq(notificacao.escritorioId, office.id));
  expect(aviso).toMatchObject({
    usuarioId: 3n,
    titulo: "Falha em tarefa agendada",
  });
});
