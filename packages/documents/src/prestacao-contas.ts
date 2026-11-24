/// <reference path="./pdfmake.d.ts" />
import PdfPrinter from "pdfmake";
import fontes from "pdfmake/build/vfs_fonts.js";
import PizZip from "pizzip";
import { textoWord } from "./docx.ts";

export type LinhaPrestacaoContas = {
  rotulo: string;
  nota?: string;
  valor: string;
  destaque?: boolean;
};

export type CartaPrestacaoContas = {
  cliente: string;
  documento: string | null;
  processo: string;
  assunto: string | null;
  escritorio: string;
  rodape: string;
  logo?: {
    conteudo: Buffer;
    formato: "png" | "jpeg";
    largura: number;
    altura: number;
  };
  quadros: LinhaPrestacaoContas[][];
};

const abertura = [
  "Temos a satisfação de comunicar que ocorreu a liberação do depósito judicial realizado no processo em epígrafe.",
  "Nos termos dos cálculos apurados nos autos, Vossa Senhoria faz jus à importância líquida atualizada conforme o seguinte:",
];
const instrucao =
  "Por gentileza, informe os dados bancários para crédito. O pagamento será efetuado em até 2 (dois) dias úteis, contados do envio dos dados bancários:";
const dadosBancarios = "DADOS BANCÁRIOS PARA CRÉDITO";
const campos = [
  "Banco",
  "Agência/Conta",
  "Tipo de Conta",
  "Chave PIX*",
  "Tipo de Chave",
];
const tarifa =
  "* Em caso de pagamento via PIX, será descontado do valor a ser creditado o montante correspondente à respectiva tarifa bancária.";

export async function prestacaoContasPdf(carta: CartaPrestacaoContas) {
  const normal = Buffer.from(fontes["Roboto-Regular.ttf"], "base64");
  const bold = Buffer.from(fontes["Roboto-Medium.ttf"], "base64");
  const documento = new PdfPrinter({
    Roboto: { normal, bold },
  }).createPdfKitDocument({
    pageSize: "A4",
    pageOrientation: "portrait",
    pageMargins: [48, 38, 48, 53],
    defaultStyle: { font: "Roboto", fontSize: 10 },
    footer: carta.rodape
      ? {
          text: carta.rodape,
          alignment: "center",
          fontSize: 8,
          margin: [42, 10, 42, 0],
        }
      : undefined,
    content: [
      ...(carta.logo
        ? [
            {
              image: `data:image/${carta.logo.formato};base64,${carta.logo.conteudo.toString("base64")}`,
              fit: [220, 54],
              alignment: "center",
              margin: [0, 0, 0, 10],
            },
          ]
        : []),
      { text: "Ilmo(a) Sr(a)" },
      { text: carta.cliente, bold: true },
      ...(carta.documento ? [{ text: carta.documento }] : []),
      { text: carta.processo, bold: true, margin: [0, 8, 0, 2] },
      ...(carta.assunto ? [{ text: "Objeto: " + carta.assunto }] : []),
      ...abertura.map((text) => ({ text, margin: [0, 8, 0, 0] })),
      ...carta.quadros
        .filter((quadro) => quadro.length)
        .map((quadro) => ({
          margin: [0, 7, 0, 0],
          table: {
            widths: ["*", 100],
            body: quadro.map(({ rotulo, nota, valor, destaque }) => [
              {
                text: [
                  rotulo,
                  ...(nota ? [{ text: " " + nota, fontSize: 8 }] : []),
                ],
                bold: destaque ?? false,
              },
              { text: valor, bold: destaque ?? false, alignment: "right" },
            ]),
          },
          layout: "lightHorizontalLines",
        })),
      { text: instrucao, margin: [0, 9, 0, 4] },
      {
        table: {
          widths: ["*"],
          body: [
            [{ text: dadosBancarios, bold: true }],
            ...campos.map((campo) => [
              campo + ": ______________________________________________",
            ]),
          ],
        },
      },
      { text: tarifa, fontSize: 8, margin: [0, 3, 0, 8] },
      { text: "Atenciosamente," },
      { text: carta.escritorio, bold: true, margin: [0, 4, 0, 0] },
    ],
  });
  documento.end();
  const blocos: Buffer[] = [];
  for await (const bloco of documento) blocos.push(Buffer.from(bloco));
  return Buffer.concat(blocos);
}

const ns = "http://schemas.openxmlformats.org/";
const cabecalhoXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const atributosWord = `xmlns:w="${ns}wordprocessingml/2006/main" xmlns:r="${ns}officeDocument/2006/relationships"`;

function trecho(texto: string, negrito = false, tamanho = 22) {
  const estilo = `<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/>${negrito ? "<w:b/>" : ""}<w:sz w:val="${tamanho}"/>`;
  return `<w:r><w:rPr>${estilo}</w:rPr>${textoWord(texto)}</w:r>`;
}

function paragrafo(conteudo: string, espacamento = 0, alinhamento = "left") {
  return `<w:p><w:pPr><w:spacing w:before="${espacamento}" w:after="0"/><w:jc w:val="${alinhamento}"/></w:pPr>${conteudo}</w:p>`;
}

function tabela(linhas: string[][], larguras: number[]) {
  const grid = larguras
    .map((largura) => `<w:gridCol w:w="${largura}"/>`)
    .join("");
  const corpo = linhas.map((colunas) => {
    const celulas = colunas.map(
      (conteudo, i) =>
        `<w:tc><w:tcPr><w:tcW w:w="${larguras[i]}" w:type="dxa"/></w:tcPr>${paragrafo(conteudo, 0, i === 0 ? "left" : "right")}</w:tc>`,
    );
    return `<w:tr>${celulas.join("")}</w:tr>`;
  });
  const bordas = ["top", "left", "bottom", "right", "insideH", "insideV"]
    .map((lado) => `<w:${lado} w:val="single" w:sz="4" w:color="C5C5C5"/>`)
    .join("");
  return `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblBorders>${bordas}</w:tblBorders></w:tblPr><w:tblGrid>${grid}</w:tblGrid>${corpo.join("")}</w:tbl>`;
}

function imagemWord(logo: NonNullable<CartaPrestacaoContas["logo"]>) {
  const escala = Math.min(220 / logo.largura, 50 / logo.altura);
  const largura = Math.round(logo.largura * escala * 12700);
  const altura = Math.round(logo.altura * escala * 12700);
  return paragrafo(
    `<w:r><w:drawing><wp:inline xmlns:wp="${ns}drawingml/2006/wordprocessingDrawing"><wp:extent cx="${largura}" cy="${altura}"/><wp:docPr id="1" name="Logo"/><a:graphic xmlns:a="${ns}drawingml/2006/main"><a:graphicData uri="${ns}drawingml/2006/picture"><pic:pic xmlns:pic="${ns}drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="0" name="Logo"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="imagem"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${largura}" cy="${altura}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`,
    0,
    "center",
  );
}

function relacionamentos(lista: [string, string, string][]) {
  return (
    cabecalhoXml +
    `<Relationships xmlns="${ns}package/2006/relationships">` +
    lista
      .map(
        ([id, tipo, arquivo]) =>
          `<Relationship Id="${id}" Type="${ns}officeDocument/2006/relationships/${tipo}" Target="${arquivo}"/>`,
      )
      .join("") +
    "</Relationships>"
  );
}

export function prestacaoContasDocx(carta: CartaPrestacaoContas) {
  const zip = new PizZip();
  const tipoLogo = carta.logo?.formato;
  const tipos =
    cabecalhoXml +
    `<Types xmlns="${ns}package/2006/content-types">
    <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
    <Default Extension="xml" ContentType="application/xml"/>
    ${tipoLogo ? `<Default Extension="${tipoLogo}" ContentType="image/${tipoLogo}"/>` : ""}
    <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
    <Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
  </Types>`;
  const relacionamentosDocumento: [string, string, string][] = [
    ["rodape", "footer", "footer1.xml"],
  ];
  if (carta.logo) {
    const arquivo = "media/logo." + carta.logo.formato;
    zip.file("word/" + arquivo, carta.logo.conteudo);
    relacionamentosDocumento.push(["imagem", "image", arquivo]);
  }
  const corpo = [
    carta.logo ? imagemWord(carta.logo) : "",
    paragrafo(trecho("Ilmo(a) Sr(a)")),
    paragrafo(trecho(carta.cliente, true)),
    carta.documento ? paragrafo(trecho(carta.documento)) : "",
    paragrafo(trecho(carta.processo, true), 120),
    carta.assunto ? paragrafo(trecho("Objeto: " + carta.assunto)) : "",
    ...abertura.map((texto) => paragrafo(trecho(texto), 110)),
    ...carta.quadros
      .filter((quadro) => quadro.length)
      .flatMap((quadro) => [
        paragrafo(trecho("", false, 10)),
        tabela(
          quadro.map(({ rotulo, nota, valor, destaque }) => [
            trecho(rotulo, destaque) +
              (nota ? trecho(" " + nota, destaque, 18) : ""),
            trecho(valor, destaque),
          ]),
          [7850, 2300],
        ),
      ]),
    paragrafo(trecho(instrucao), 120),
    tabela(
      [
        [trecho(dadosBancarios, true)],
        ...campos.map((campo) => [
          trecho(campo + ": ______________________________________________"),
        ]),
      ],
      [10150],
    ),
    paragrafo(trecho(tarifa, false, 18), 30),
    paragrafo(trecho("Atenciosamente,"), 110),
    paragrafo(trecho(carta.escritorio, true), 60),
  ].join("");
  zip.file("[Content_Types].xml", tipos);
  zip.file(
    "_rels/.rels",
    relacionamentos([["documento", "officeDocument", "word/document.xml"]]),
  );
  zip.file(
    "word/_rels/document.xml.rels",
    relacionamentos(relacionamentosDocumento),
  );
  zip.file(
    "word/document.xml",
    cabecalhoXml +
      `<w:document ${atributosWord}><w:body>${corpo}<w:sectPr><w:footerReference w:type="default" r:id="rodape"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="800" w:right="878" w:bottom="1000" w:left="878" w:header="350" w:footer="350" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  );
  zip.file(
    "word/footer1.xml",
    cabecalhoXml +
      `<w:ftr ${atributosWord}>${paragrafo(trecho(carta.rodape, false, 16), 0, "center")}</w:ftr>`,
  );
  return zip.generate({ type: "nodebuffer" });
}
