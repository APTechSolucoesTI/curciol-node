/// <reference path="./pdfmake.d.ts" />
import { Readable } from "node:stream";
import PdfPrinter from "pdfmake";
import fontes from "pdfmake/build/vfs_fonts.js";

export function relatorioTabelaPdf(
  titulo: string,
  nome: string,
  colunas: string[],
  larguras: (number | "*")[],
  linhas: string[][],
) {
  return relatorioPdf(nome, "landscape", [
    { text: titulo, bold: true, fontSize: 16, margin: [0, 0, 0, 12] },
    {
      table: {
        headerRows: 1,
        widths: larguras,
        body: [colunas.map((text) => ({ text, bold: true })), ...linhas],
      },
      layout: "lightHorizontalLines",
    },
  ]);
}

export function relatorioPdf(nome: string, orientacao: "portrait" | "landscape", content: unknown[]) {
  const fonte = {
    normal: Buffer.from(fontes["Roboto-Regular.ttf"], "base64"),
    bold: Buffer.from(fontes["Roboto-Medium.ttf"], "base64"),
  };
  const documento = new PdfPrinter({ Curciol: fonte }).createPdfKitDocument({
    pageSize: "A4",
    pageOrientation: orientacao,
    defaultStyle: { font: "Curciol", fontSize: 9 },
    content,
  });
  const stream = Readable.toWeb(documento) as ReadableStream<Uint8Array>;
  documento.end();
  return new Response(stream, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="' + nome + '.pdf"',
    },
  });
}

export function relatorioAgenda(linhas: string[][]) {
  return relatorioTabelaPdf(
    "Agendamentos",
    "agendamentos",
    ["Início", "Fim", "Cliente", "Agenda", "Especialidade", "Estado"],
    [110, 50, "*", "*", 100, 85],
    linhas,
  );
}
