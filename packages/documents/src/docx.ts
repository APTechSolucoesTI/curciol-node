import { randomUUID } from "node:crypto";
import Docxtemplater from "docxtemplater";
import PizZip from "pizzip";

const blocoPhpWord = /^CLONE\d+(?:_PF|_PJ)?$/u;
type ClausulaDocx = { numero: string; texto: string };

function textoXml(texto: string) {
  return texto
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/gu, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

export function textoWord(texto: string) {
  return texto
    .split(/\r?\n/u)
    .map((linha) => '<w:t xml:space="preserve">' + textoXml(linha) + "</w:t>")
    .join("<w:br/>");
}

function inserirClausulas(
  zip: PizZip,
  marcador: string,
  clausulas: readonly ClausulaDocx[],
) {
  const fonte = '<w:rFonts w:ascii="Calibri Light" w:hAnsi="Calibri Light"/>';
  const tamanho = '<w:sz w:val="20"/>';
  const paragrafos = clausulas
    .map(
      ({ numero, texto }) =>
        "<w:p><w:r><w:rPr>" +
        fonte +
        "<w:b/>" +
        tamanho +
        "</w:rPr>" +
        textoWord(numero + " ") +
        "</w:r>" +
        "<w:r><w:rPr>" +
        fonte +
        tamanho +
        "</w:rPr>" +
        textoWord(texto) +
        "</w:r></w:p>",
    )
    .join("<w:p/>");
  const textoSimples = clausulas
    .map(({ numero, texto }) => numero + " " + texto)
    .join("\n\n");
  for (const entrada of zip.file(
    /^word\/(?:document|header\d+|footer\d+)\.xml$/u,
  )) {
    const xml = entrada.asText();
    if (!xml.includes(marcador)) continue;
    const tratados = xml.replace(
      /<w:p(?=[\s>])[^>]*>((?:(?!<w:p[\s>])[\s\S])*?)<\/w:p>/gu,
      (paragrafo, corpo: string) => {
        const textos = [
          ...corpo.matchAll(/<w:t(?=[\s>])[^>]*>([^<]*)<\/w:t>/gu),
        ];
        return textos
          .map(([, valor]) => valor)
          .join("")
          .trim() === marcador
          ? paragrafos
          : paragrafo;
      },
    );
    zip.file(
      entrada.name,
      tratados.replace(
        /<w:t(?=[\s>])[^>]*>([^<]*)<\/w:t>/gu,
        (trecho, texto: string) => {
          if (!texto.includes(marcador)) return trecho;
          const corpo = textoWord(textoSimples);
          return (
            '<w:t xml:space="preserve">' +
            texto.replaceAll(
              marcador,
              () => "</w:t>" + corpo + '<w:t xml:space="preserve">',
            ) +
            "</w:t>"
          );
        },
      ),
    );
  }
}

export function preencherDocx(
  modelo: Buffer,
  dados: Record<string, unknown>,
  clones: Record<string, unknown[]> | ((bloco: string) => unknown[]),
  clausulas: readonly ClausulaDocx[] = [],
): Buffer {
  const marcador = clausulas.length ? "CURCIOLCLAUSULAS" + randomUUID() : "";
  const documento = new Docxtemplater(new PizZip(modelo), {
    delimiters: { start: "${", end: "}" },
    paragraphLoop: true,
    linebreaks: true,
    errorLogging: false,
    modules: [
      {
        name: "ClonesPhpWord",
        parse(tag: string) {
          if (!blocoPhpWord.test(tag)) return null;
          return {
            type: "placeholder",
            module: "loop",
            value: tag,
            location: "start",
            expandTo: "auto",
            inverted: false,
          };
        },
      },
    ],
    parser(tag) {
      const chave = tag.trim();
      return {
        get(escopo: unknown, { meta }: Docxtemplater.DXT.ParserContext) {
          if (meta.part.module === "rawxml") return undefined;
          if (meta.part.module === "loop" && blocoPhpWord.test(chave))
            return typeof clones === "function"
              ? clones(chave)
              : Object.hasOwn(clones, chave)
                ? clones[chave]
                : [];
          if (
            !escopo ||
            typeof escopo !== "object" ||
            !Object.hasOwn(escopo, chave)
          )
            return undefined;
          const valor = (escopo as Record<string, unknown>)[chave];
          if (
            marcador &&
            typeof valor === "string" &&
            valor &&
            /^(?:informacoes_pagamento)(?:#\d+)?$/u.test(chave)
          )
            return marcador;
          if (
            valor == null ||
            typeof valor === "string" ||
            typeof valor === "number" ||
            typeof valor === "boolean" ||
            typeof valor === "bigint"
          )
            return valor;
          return undefined;
        },
      };
    },
    nullGetter(parte, escopo) {
      if (parte.module || escopo.scopePath.length) return "";
      return "${" + parte.value + "}";
    },
  });
  const renderizado = documento.render(dados);
  if (!marcador) return renderizado.toBuffer({ compression: "DEFLATE" });
  const zip = renderizado.getZip();
  inserirClausulas(zip, marcador, clausulas);
  return zip.generate({ type: "nodebuffer", compression: "DEFLATE" });
}
