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

it("registra as buscas diária e semanal com o calendário previsto", async () => {
  const agendador = criarAgendador({ db: dbTeste });
  const registrar = vi.spyOn(agendador, "registrarJob");
  try {
    registrarJobs(agendador);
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
  } finally {
    await agendador.parar();
  }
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
