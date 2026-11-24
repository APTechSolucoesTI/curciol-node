import { relatorioTabela } from "./tabela.ts";

const colunas = [
  "Agendamento",
  "Atendimento",
  "Cliente",
  "Agenda",
  "Especialidade",
  "Início",
  "Fim",
  "Estado",
];
export function relatorioAtendimento(
  formato: "pdf" | "xlsx" | "csv",
  linhas: string[][],
) {
  return relatorioTabela(
    formato,
    {
      titulo: "Atendimentos",
      nome: "atendimentos",
      colunas,
      larguras: [68, 68, "*", "*", "*", 93, 93, 80],
    },
    linhas,
  );
}
