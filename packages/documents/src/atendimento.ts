import ExcelJS from "exceljs";
import { relatorioTabelaPdf } from "./agenda.ts";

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
const planilhaMime =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function campoCsv(campo: string) {
  const seguro = /^[\s]*[=+\-@]/.test(campo) ? "'" + campo : campo;
  return '"' + seguro.replaceAll('"', '""') + '"';
}

export async function relatorioAtendimento(
  formato: "pdf" | "xlsx" | "csv",
  linhas: string[][],
) {
  if (formato === "pdf")
    return relatorioTabelaPdf(
      "Atendimentos",
      "atendimentos",
      colunas,
      [68, 68, "*", "*", "*", 93, 93, 80],
      linhas,
    );
  const headers = {
    "content-type":
      formato === "csv" ? "text/csv; charset=utf-8" : planilhaMime,
    "content-disposition":
      'attachment; filename="atendimentos.' + formato + '"',
  };
  if (formato === "csv") {
    const csv = [colunas, ...linhas]
      .map((linha) => linha.map(campoCsv).join(";"))
      .join("\r\n");
    return new Response("\ufeff" + csv, { headers });
  }
  const livro = new ExcelJS.Workbook();
  const folha = livro.addWorksheet("Atendimentos", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  folha.columns = colunas.map((header) => ({ header, width: 23 }));
  folha.getRow(1).font = { bold: true };
  folha.addRows(linhas);
  return new Response(new Uint8Array(await livro.xlsx.writeBuffer()), {
    headers,
  });
}
