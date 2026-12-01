import { copiarTabela } from "../copiar-tabela.ts";
import { identificarEscritorioLegado } from "../escritorio-legado.ts";
import { restaurarReferencia } from "../restaurar-referencia.ts";
import type { Etapa } from "./tipos.ts";

const tabelas = [
  "parceria_levantamento",
  "parceria_levantamento_participante",
  "levantamento_financeiro",
  "levantamento_financeiro_repasse",
  "levantamento_conta_cliente",
  "repasse_colaborador",
  "agendamento_financeiro",
];

export const levantamentos: Etapa = {
  numero: "08",
  nome: "levantamentos",
  tabelas,
  async limpar(tx) {
    // A parceria tem referência em agendamento. Preserve as reservas e o financeiro já importados.
    const escritorio = await identificarEscritorioLegado(tx);
    await tx`update public.agendamento set parceria_levantamento_id = null
      where escritorio_id = ${escritorio}::bigint and parceria_levantamento_id is not null`;
    for (const tabela of [...tabelas].reverse()) {
      await tx`delete from public.${tx(tabela)} where escritorio_id = ${escritorio}::bigint`;
    }
  },
  async importar(tx) {
    const escritorio = await identificarEscritorioLegado(tx);
    for (const origem of tabelas) {
      await copiarTabela(
        tx,
        origem === "parceria_levantamento_participante"
          ? { origem, renomear: { recebe_residuo: "recebe_diferenca" } }
          : { origem },
        escritorio,
      );
    }
    await restaurarReferencia(
      tx,
      escritorio,
      "agendamento",
      "parceria_levantamento_id",
      "parceria_levantamento",
    );
  },
};
