import type { Banco } from "../client.ts";
import { estadoAgenda, procedimento } from "../schema/agenda.ts";

type Transacao = Parameters<Parameters<Banco["transaction"]>[0]>[0];

type EstadoInicial = Pick<
  typeof estadoAgenda.$inferInsert,
  "codigo" | "nome" | "cor" | "inicial" | "final"
>;

const estados: EstadoInicial[] = [
  { codigo: "agendado", nome: "Agendado", cor: "#1686A7", inicial: true },
  { codigo: "cancelado", nome: "Cancelado", cor: "#991B1B", final: true },
  { codigo: "nao_compareceu", nome: "Não compareceu", cor: "#854D0E", final: true },
  { codigo: "atendido", nome: "Atendido", cor: "#166534", final: true },
  { codigo: "em_atendimento", nome: "Em atendimento", cor: "#3730A3" },
  { codigo: "confirmado", nome: "Confirmado", cor: "#155E75" },
];

export async function semearAgenda(tx: Transacao, escritorioId: bigint) {
  await tx
    .insert(estadoAgenda)
    .values(estados.map((estado) => ({ ...estado, escritorioId })))
    .onConflictDoNothing({ target: [estadoAgenda.escritorioId, estadoAgenda.codigo] });

  await tx
    .insert(procedimento)
    .values([
      { escritorioId, codigo: "CONSULTA", nome: "Consulta", cor: "#1A6B8A" },
      { escritorioId, codigo: "RETORNO", nome: "Retorno", cor: "#155E75" },
    ])
    .onConflictDoNothing({ target: [procedimento.escritorioId, procedimento.codigo] });
}
