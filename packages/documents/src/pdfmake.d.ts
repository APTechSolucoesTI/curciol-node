declare module "pdfmake" {
  import type { Readable } from "node:stream";
  interface DocumentoPdf extends Readable {
    end(): void;
    addPage(): this;
    registerFont(nome: string, arquivo: Buffer): this;
    font(nome: string): this;
    fontSize(tamanho: number): this;
    fillColor(cor: string): this;
    text(
      texto: string,
      x: number,
      y: number,
      opcoes: { width: number; align?: "left" | "right" },
    ): this;
    heightOfString(texto: string, opcoes: { width: number }): number;
  }
  export default class PdfPrinter {
    constructor(fontes: Record<string, { normal: Buffer; bold: Buffer }>);
    createPdfKitDocument(documento: {
      pageSize: "A4";
      pageOrientation: "landscape" | "portrait";
      pageMargins?: [number, number, number, number];
      defaultStyle: { font: string; fontSize: number };
      content: unknown[];
      footer?: unknown;
    }): DocumentoPdf;
  }
}
declare module "pdfmake/build/vfs_fonts.js" {
  const fontes: Record<string, string>;
  export default fontes;
}
