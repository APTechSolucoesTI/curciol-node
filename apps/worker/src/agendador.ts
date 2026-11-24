import { randomUUID } from "node:crypto";
import { log } from "@curciol/core/log";
import { notificar } from "@curciol/core/notificacoes";
import type { Banco } from "@curciol/db";
import { jobExecucao } from "@curciol/db/schema";
import { TZ } from "@curciol/shared/datas";
import { eq } from "drizzle-orm";
import cron, { type ScheduledTask } from "node-cron";

export type ContextoJob = { db: Banco; agora: Date; requestId: string };
type Job = {
  nome: string;
  cron: string;
} & (
  | {
      executar: (ctx: ContextoJob) => Promise<string | null | void>;
      sobDemanda?: boolean;
    }
  | {
      executarComRegistro: (
        ctx: ContextoJob,
      ) => Promise<"ok" | "erro" | "ocupado">;
    }
);
type Destinatario = { escritorioId: number; usuarioIds: number[] };
type Opcoes = { db: Banco; buscarAdmins?: () => Promise<Destinatario[]> };

export function criarAgendador({ db, buscarAdmins }: Opcoes) {
  const tarefas = new Map<string, ScheduledTask>();

  async function executarJob(job: Job): Promise<"ok" | "erro" | "ocupado"> {
    const ctx = { db, agora: new Date(), requestId: randomUUID() };
    if ("executarComRegistro" in job) return job.executarComRegistro(ctx);
    const conexao = await db.$client.reserve();
    let bloqueado = false;
    try {
      const [lock] = await conexao<
        { obtido: boolean }[]
      >`select pg_try_advisory_lock(hashtextextended(${job.nome}, 0)) as obtido`;
      bloqueado = lock.obtido;
      if (!bloqueado) return "ocupado";

      async function registrarExecucao() {
        const [execucao] = await db
          .insert(jobExecucao)
          .values({ job: job.nome, inicio: ctx.agora })
          .returning({ id: jobExecucao.id });
        return execucao;
      }
      let execucao = job.sobDemanda ? undefined : await registrarExecucao();

      let mensagem: string | null | void;
      try {
        mensagem = await job.executar(ctx);
      } catch {
        execucao ??= await registrarExecucao();
        await db
          .update(jobExecucao)
          .set({
            fim: new Date(),
            status: "erro",
            mensagem: "Falha ao executar o job",
          })
          .where(eq(jobExecucao.id, execucao.id));
        log.error(
          { job: job.nome, requestId: ctx.requestId },
          "Falha em tarefa agendada",
        );

        try {
          const destinatarios = (await buscarAdmins?.()) ?? [];
          if (destinatarios.length) {
            await db.transaction(async (tx) => {
              for (const destino of destinatarios)
                await notificar(tx, {
                  ...destino,
                  titulo: "Falha em tarefa agendada",
                  mensagem: "Falha ao executar " + job.nome,
                  link: "/administracao/log-de-tarefas-agendadas",
                });
            });
          }
        } catch {
          log.error(
            { job: job.nome, requestId: ctx.requestId },
            "Falha ao notificar os administradores",
          );
        }

        return "erro";
      }
      if (job.sobDemanda && mensagem === null) return "ok";
      execucao ??= await registrarExecucao();
      await db
        .update(jobExecucao)
        .set({ fim: new Date(), status: "ok", mensagem: mensagem ?? null })
        .where(eq(jobExecucao.id, execucao.id));
      return "ok";
    } finally {
      try {
        if (bloqueado)
          await conexao`select pg_advisory_unlock(hashtextextended(${job.nome}, 0))`;
      } finally {
        conexao.release();
      }
    }
  }

  function registrarJob(job: Job) {
    if (tarefas.has(job.nome))
      throw new Error("Job já registrado: " + job.nome);
    const tarefa = cron.schedule(
      job.cron,
      async () => {
        try {
          await executarJob(job);
        } catch {
          log.error(
            { job: job.nome },
            "Falha ao iniciar ou finalizar tarefa agendada",
          );
        }
      },
      { name: job.nome, timezone: TZ, noOverlap: true },
    );
    tarefas.set(job.nome, tarefa);
    return tarefa;
  }

  async function parar(): Promise<void> {
    const registradas = [...tarefas.values()];
    tarefas.clear();
    await Promise.all(registradas.map((tarefa) => tarefa.stop()));
  }

  return { registrarJob, executarJob, parar };
}
