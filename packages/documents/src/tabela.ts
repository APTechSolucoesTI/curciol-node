import ExcelJS from "exceljs";
import { relatorioTabelaPdf } from "./agenda.ts";

const planilhaMime =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function campoCsv(campo: string) {
  const seguro = /^(?:[\t\r]|\s*[=+\-@])/u.test(campo) ? "'" + campo : campo;
  return '"' + seguro.replaceAll('"', '""') + '"';
}

function campoXml(campo: string) {
  return [...campo]
    .filter((caractere) => {
      const cp = caractere.codePointAt(0)!;
      return (
        cp === 9 ||
        cp === 10 ||
        cp === 13 ||
        (cp >= 32 && cp <= 0xd7ff) ||
        (cp >= 0xe000 && cp <= 0xfffd) ||
        cp >= 0x10000
      );
    })
    .join("")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export async function relatorioTabela(
  formato: "pdf" | "xlsx" | "csv" | "xml",
  {
    titulo,
    nome,
    colunas,
    larguras,
  }: {
    titulo: string;
    nome: string;
    colunas: string[];
    larguras: (number | "*")[];
  },
  linhas: string[][],
) {
  if (formato === "pdf")
    return relatorioTabelaPdf(titulo, nome, colunas, larguras, linhas);
  const headers = {
    "content-type":
      formato === "csv"
        ? "text/csv; charset=utf-8"
        : formato === "xml"
          ? "application/xml; charset=utf-8"
          : planilhaMime,
    "content-disposition": `attachment; filename="${nome}.${formato}"`,
  };
  if (formato === "csv") {
    const csv = [colunas, ...linhas]
      .map((linha) => linha.map(campoCsv).join(";"))
      .join("\r\n");
    return new Response("\ufeff" + csv, { headers });
  }
  if (formato === "xml") {
    const nomes = colunas.map(campoXml);
    const registros = linhas.map(
      (linha) =>
        "<registro>" +
        linha
          .map(
            (campo, indice) =>
              `<campo nome="${nomes[indice]}">${campoXml(campo)}</campo>`,
          )
          .join("") +
        "</registro>",
    );
    return new Response(
      `<?xml version="1.0" encoding="UTF-8"?><registros>${registros.join("")}</registros>`,
      { headers },
    );
  }
  const livro = new ExcelJS.Workbook();
  const folha = livro.addWorksheet(titulo, {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  folha.columns = colunas.map((header) => ({ header, width: 23 }));
  folha.getRow(1).font = { bold: true };
  folha.addRows(linhas);
  return new Response(new Uint8Array(await livro.xlsx.writeBuffer()), {
    headers,
  });
}
