/// <reference path="./pdfmake.d.ts" />
import { Readable } from "node:stream";
import PdfPrinter from "pdfmake";
import fontes from "pdfmake/build/vfs_fonts.js";

export function relatorioAgenda(linhas: string[][]) {
  const fonte = {
    normal: Buffer.from(fontes["Roboto-Regular.ttf"], "base64"),
    bold: Buffer.from(fontes["Roboto-Medium.ttf"], "base64"),
  };
  const documento = new PdfPrinter({ Curciol: fonte }).createPdfKitDocument({
    pageSize: "A4",
    pageOrientation: "landscape",
    defaultStyle: { font: "Curciol", fontSize: 9 },
    content: [
      { text: "Agendamentos", bold: true, fontSize: 16, margin: [0, 0, 0, 12] },
      {
        table: {
          headerRows: 1,
          widths: [110, 50, "*", "*", 100, 85],
          body: [
            [
              "Início",
              "Fim",
              "Cliente",
              "Agenda",
              "Especialidade",
              "Estado",
            ].map((text) => ({ text, bold: true })),
            ...linhas,
          ],
        },
        layout: "lightHorizontalLines",
      },
    ],
  });
  const stream = Readable.toWeb(documento) as ReadableStream<Uint8Array>;
  documento.end();
  return new Response(stream, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="agendamentos.pdf"',
    },
  });
}
