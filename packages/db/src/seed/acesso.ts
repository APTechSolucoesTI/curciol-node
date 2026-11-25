import { and, eq, inArray, notExists, sql } from "drizzle-orm";
import type { Banco } from "../client.ts";
import { grupo, grupoPrograma, programa } from "../schema/acesso.ts";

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
] as const;

type ProgramaSeed = Pick<
  typeof programa.$inferInsert,
  "codigo" | "nome" | "modulo"
> & { acoes?: string[]; codigoAnterior?: string };

export async function semearAcesso(
  db: Banco,
  programas: ProgramaSeed[],
): Promise<void> {
  if (!programas.length)
    throw new Error("Informe os programas do menu para o seed de acesso.");
  const codigosComAcoes = programas.filter(({ acoes }) => acoes).map(({ codigo }) => codigo);
  const gruposPorPrograma: Record<string, string[]> = {
    financeiro: ["financeiro"],
    levantamentos: ["financeiro"],
    repasses: ["financeiro"],
    "parcerias-levantamento": ["configuracoes", "financeiro"],
    "agendamentos-financeiro": ["financeiro", "financeiro-agendamento"],
  };
  await db.transaction(async (tx) => {
    await tx
      .insert(grupo)
      .values(grupos.map(([codigo, nome]) => ({ codigo, nome })))
      .onConflictDoNothing({ target: grupo.codigo });
    for (const { codigo, codigoAnterior } of programas) {
      if (codigoAnterior && codigoAnterior !== codigo) {
        await tx
          .update(programa)
          .set({ codigo })
          .where(
            and(
              eq(programa.codigo, codigoAnterior),
              notExists(
                tx
                  .select({ id: programa.id })
                  .from(programa)
                  .where(eq(programa.codigo, codigo)),
              ),
            ),
          );
      }
    }
    await tx
      .insert(programa)
      .values(
        programas.map(({ codigoAnterior: _, ...item }) => ({
          ...item,
          acoes: item.acoes ?? ["ver", "criar", "editar", "excluir"],
        })),
      )
      .onConflictDoUpdate({
        target: programa.codigo,
        set: {
          nome: sql`excluded.nome`,
          modulo: sql`excluded.modulo`,
          acoes: sql`case when ${inArray(programa.codigo, codigosComAcoes)}
            then ${programa.acoes} || array(
              select acao from unnest(excluded.acoes) with ordinality as novas(acao, ordem)
              where not (acao = any(${programa.acoes})) order by ordem
            ) else ${programa.acoes} end`,
        },
      });
    for (const { codigo, acoes } of programas) {
      const nomes = gruposPorPrograma[codigo];
      if (!nomes || !acoes?.length) continue;
      const [cadastro] = await tx.select({ id: programa.id }).from(programa)
        .where(eq(programa.codigo, codigo));
      const habilitados = await tx.select({ id: grupo.id }).from(grupo)
        .where(inArray(grupo.codigo, nomes));
      await tx
        .insert(grupoPrograma)
        .values(habilitados.map(({ id }) => ({ grupoId: id, programaId: cadastro.id, acoes })))
        .onConflictDoNothing();
    }
  });
}
