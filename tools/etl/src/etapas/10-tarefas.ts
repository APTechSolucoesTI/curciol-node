import { copiarTabela, type CopiaTabela } from "../copiar-tabela.ts";
import { identificarEscritorioLegado } from "../escritorio-legado.ts";
import type { Etapa } from "./tipos.ts";

const copias: readonly CopiaTabela[] = [
  { origem: "tarefa_status", renomear: { inicial: "inicio" } },
  ...[
    "tarefa_configuracao",
    "tarefa_usuario_master",
    "tarefa",
    "tarefa_cliente",
    "tarefa_comentario",
    "tarefa_horas_trabalhadas",
    "tarefa_movimentacao",
    "tarefa_vinculo",
  ].map((origem) => ({ origem })),
  {
    origem: "preferencia_sistema",
    renomear: { usuario_id: "system_users_id" },
    substituir: { menu_fixado: (tx) => tx`coalesce(l.menu_fixado = 1, false)` },
  },
];

export const tarefas: Etapa = {
  numero: "10",
  nome: "tarefas",
  tabelas: copias.map(({ origem }) => origem),
  async importar(tx) {
    const escritorio = await identificarEscritorioLegado(tx);
    for (const copia of copias) await copiarTabela(tx, copia, escritorio);
  },
};
