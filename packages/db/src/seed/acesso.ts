import { sql } from "drizzle-orm";
import type { Banco } from "../client.ts";
import { grupo, programa } from "../schema/acesso.ts";

const grupos = [
  ["admin", "Admin"],
  ["socio", "Sócio"],
  ["agendamentos", "Agendamentos"],
  ["atendimento", "Atendimento"],
  ["pessoas", "Pessoas"],
  ["processos", "Processos"],
  ["contratos", "Contratos"],
  ["documentos", "Documentos"],
  ["financeiro", "Financeiro"],
  ["financeiro-agendamento", "Financeiro do agendamento"],
  ["tarefas", "Tarefas"],
  ["dashboard", "Dashboard"],
  ["configuracoes", "Configurações"],
  ["basico", "Básico"],
  ["advogado", "Advogado"],
  ["recepcao-agenda", "Recepção/Agenda"],
] as const;

type ProgramaSeed = Pick<
  typeof programa.$inferInsert,
  "codigo" | "nome" | "modulo"
>;

export async function semearAcesso(
  db: Banco,
  programas: ProgramaSeed[],
): Promise<void> {
  if (!programas.length)
    throw new Error("Informe os programas do menu para o seed de acesso.");
  await db.transaction(async (tx) => {
    await tx
      .insert(grupo)
      .values(grupos.map(([codigo, nome]) => ({ codigo, nome })))
      .onConflictDoNothing({ target: grupo.codigo });
    await tx
      .insert(programa)
      .values(
        programas.map((item) => ({
          ...item,
          acoes: ["ver", "criar", "editar", "excluir"],
        })),
      )
      .onConflictDoUpdate({
        target: programa.codigo,
        set: { nome: sql`excluded.nome`, modulo: sql`excluded.modulo` },
      });
  });
}
