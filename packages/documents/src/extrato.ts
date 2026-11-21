/// <reference path="./pdfmake.d.ts" />
import { once } from "node:events";
import { PassThrough, Readable } from "node:stream";
import { Money } from "@curciol/shared/money";
import ExcelJS from "exceljs";
import PdfPrinter from "pdfmake";
import fontes from "pdfmake/build/vfs_fonts.js";

type Movimento = {
  dia: string | null;
  dataCompensacao: string | null;
  tipo: string;
  historico: string | null;
  entrada: string;
  saida: string;
  compensado: boolean;
};
type Caixa = {
  id: string;
  nome: string;
  tipo: string;
  dtInicial: string;
  agencia: string | null;
  banco: string | null;
  conta: string | null;
  saldoAnterior: string;
  saldoPosterior: string;
};
type Extrato = {
  caixas: Caixa[];
  movimentos: (caixaId: string) => AsyncIterable<Movimento>;
  porCompensacao: boolean;
  filtrado: boolean;
  limitado: boolean;
};
type Escritor = {
  secao: (caixa: Caixa, cabecalho: string[]) => void;
  movimento: (campos: string[], compensado: boolean) => void;
  subtotal: (campos: string[]) => void;
  totalGeral: (campos: string[]) => void;
  finalizar: () => void | Promise<void>;
};

const titulos = [
  "Data",
  "Compensação",
  "Tipo",
  "Histórico",
  "Entrada",
  "Saída",
];
const tipos: Record<string, string> = {
  entrada: "Entrada",
  saida: "Saída",
  receber: "Recebimento",
  pagar: "Pagamento",
  transferencia: "Transferência",
};
const dataBr = (valor?: string | null) =>
  valor?.split("-").reverse().join("/") || "—";
const moeda = (valor: Money | string) =>
  (valor instanceof Money ? valor : Money.of(valor)).toFormatoBR();
const linha = (m: Movimento) => [
  dataBr(m.dia),
  m.compensado ? dataBr(m.dataCompensacao) : "Não comp.",
  tipos[m.tipo] ?? m.tipo,
  m.historico ?? "",
  moeda(m.entrada),
  moeda(m.saida),
];
function observacoes(dados: Extrato) {
  return [
    ...(dados.limitado
      ? [
          "O relatório mostra as primeiras 20.000 movimentações. Refine os filtros.",
        ]
      : []),
    ...(dados.filtrado
      ? ["Movimentações filtradas. Os saldos abrangem toda a conta-caixa."]
      : []),
  ];
}
function informacoes(caixa: Caixa, porCompensacao: boolean) {
  const descricao = [
    caixa.tipo,
    "Início " + dataBr(caixa.dtInicial),
    caixa.banco,
    caixa.agencia && "Agência " + caixa.agencia,
    caixa.conta && "Conta " + caixa.conta,
  ]
    .filter(Boolean)
    .join(" · ");
  const saldos = porCompensacao
    ? [
        "Saldo anterior " + moeda(caixa.saldoAnterior),
        "Saldo posterior " + moeda(caixa.saldoPosterior),
      ]
    : ["Saldo compensado atual " + moeda(caixa.saldoPosterior)];
  return [descricao, saldos.join(" · ")];
}

function escritorPdf(saida: PassThrough, notas: string[]): Escritor {
  const normal = Buffer.from(fontes["Roboto-Regular.ttf"], "base64");
  const negrito = Buffer.from(fontes["Roboto-Medium.ttf"], "base64");
  const pdf = new PdfPrinter({
    Roboto: { normal, bold: negrito },
  }).createPdfKitDocument({
    pageSize: "A4",
    pageOrientation: "landscape",
    defaultStyle: { font: "Roboto", fontSize: 9 },
    content: [
      {
        text: "Extrato financeiro",
        fontSize: 19,
        bold: true,
        margin: [0, 0, 0, 10],
      },
      ...notas.map((text) => ({ text, margin: [0, 0, 0, 4] })),
    ],
  });
  pdf.on("error", (erro) => saida.destroy(erro));
  pdf.pipe(saida);
  pdf
    .registerFont("relatorioNormal", normal)
    .registerFont("relatorioNegrito", negrito);
  const xInicial = 40;
  const larguras = [59, 65, 71, 359, 94, 94];
  const limite = 551;
  let y = 78 + notas.length * 15;
  let nomeCaixa = "";
  function texto(valor: string, tamanho: number, bold = false) {
    pdf
      .font(bold ? "relatorioNegrito" : "relatorioNormal")
      .fontSize(tamanho)
      .fillColor("#111827");
    pdf.text(valor, xInicial, y, { width: 742 });
    y += Math.max(tamanho + 5, pdf.heightOfString(valor, { width: 742 }) + 3);
  }
  function riscarLinha(campos: string[], negrito: boolean, cor: string) {
    pdf
      .font(negrito ? "relatorioNegrito" : "relatorioNormal")
      .fontSize(8)
      .fillColor(cor);
    const alturas = campos.map((campo, i) =>
      pdf.heightOfString(campo, { width: larguras[i] - 8 }),
    );
    let x = xInicial;
    campos.forEach((campo, i) => {
      pdf.text(campo, x + 3, y, {
        width: larguras[i] - 8,
        align: i >= 4 ? "right" : "left",
      });
      x += larguras[i];
    });
    y += Math.max(13, ...alturas) + 4;
  }
  function novaPagina(comTabela: boolean) {
    pdf.addPage();
    y = 40;
    if (comTabela) {
      texto(nomeCaixa, 13, true);
      riscarLinha(titulos, true, "#155E75");
    }
  }
  function escrever(campos: string[], compensado: boolean, subtotal = false) {
    pdf.font("relatorioNormal").fontSize(8);
    const altura = Math.max(
      ...campos.map((campo, i) =>
        pdf.heightOfString(campo, { width: larguras[i] - 8 }),
      ),
    );
    if (y + altura + 6 > limite) novaPagina(true);
    riscarLinha(campos, subtotal, compensado ? "#111827" : "#854D0E");
  }
  return {
    secao(caixa, cabecalho) {
      nomeCaixa = caixa.nome;
      if (y > limite - 90) novaPagina(false);
      y += 8;
      texto(caixa.nome, 14, true);
      for (const l of cabecalho) texto(l, 9);
      riscarLinha(titulos, true, "#155E75");
    },
    movimento: escrever,
    subtotal: (campos) => escrever(campos, true, true),
    totalGeral(campos) {
      if (y > limite - 35) novaPagina(false);
      texto(campos.join(" · "), 10, true);
    },
    finalizar: () => pdf.end(),
  };
}

function escritorXlsx(saida: PassThrough, notas: string[]): Escritor {
  const arquivo = new ExcelJS.stream.xlsx.WorkbookWriter({
    stream: saida,
    useStyles: true,
  });
  const aba = arquivo.addWorksheet("Extrato");
  aba.columns = [16, 18, 18, 55, 18, 18].map((width) => ({ width }));
  aba.addRow(["Extrato financeiro"]).commit();
  notas.forEach((n) => aba.addRow([n]).commit());
  function escrever(campos: string[], compensado: boolean, negrito = false) {
    const registro = aba.addRow(campos);
    if (!compensado || negrito)
      registro.font = {
        bold: negrito,
        color: { argb: compensado ? "FF111827" : "FF854D0E" },
      };
    registro.commit();
  }
  return {
    secao(caixa, cabecalho) {
      escrever([caixa.nome], true, true);
      cabecalho.forEach((texto) => aba.addRow([texto]).commit());
      escrever(titulos, true, true);
    },
    movimento: escrever,
    subtotal(campos) {
      escrever(campos, true, true);
      aba.addRow([]).commit();
    },
    totalGeral: (campos) => escrever(campos, true, true),
    async finalizar() {
      aba.commit();
      await arquivo.commit();
    },
  };
}

async function respeitarLeitor(saida: PassThrough) {
  if (saida.destroyed) throw new Error("Exportação encerrada.");
  if (!saida.writableNeedDrain) return;
  const ctrl = new AbortController();
  const fechar = () => ctrl.abort();
  saida.once("close", fechar);
  try {
    await once(saida, "drain", { signal: ctrl.signal });
  } finally {
    saida.off("close", fechar);
  }
}

async function preencher(
  saida: PassThrough,
  relatorio: Extrato,
  escritor: Escritor,
) {
  const zero = Money.of("0");
  let entradaGeral = zero;
  let saidaGeral = zero;
  for (const caixa of relatorio.caixas) {
    escritor.secao(caixa, informacoes(caixa, relatorio.porCompensacao));
    let entrada = zero;
    let saidas = zero;
    for await (const m of relatorio.movimentos(caixa.id)) {
      await respeitarLeitor(saida);
      escritor.movimento(linha(m), m.compensado);
      entrada = entrada.plus(m.entrada);
      saidas = saidas.plus(m.saida);
    }
    escritor.subtotal([
      "",
      "",
      "",
      "Subtotal · " + moeda(entrada.minus(saidas)),
      moeda(entrada),
      moeda(saidas),
    ]);
    entradaGeral = entradaGeral.plus(entrada);
    saidaGeral = saidaGeral.plus(saidas);
  }
  if (relatorio.caixas.length > 1)
    escritor.totalGeral([
      "Total geral",
      "Entrada " + moeda(entradaGeral),
      "Saída " + moeda(saidaGeral),
      "Movimentação " + moeda(entradaGeral.minus(saidaGeral)),
    ]);
  await escritor.finalizar();
}

export async function exportarExtrato(
  fornecer: (consumir: (dados: Extrato) => Promise<void>) => Promise<void>,
  formato: "pdf" | "xlsx",
) {
  const saida = new PassThrough();
  const stream = Readable.toWeb(saida) as ReadableStream<Uint8Array>;
  await new Promise<void>((iniciar, rejeitar) => {
    let iniciou = false;
    void fornecer(async (dados) => {
      const escritor = (formato === "pdf" ? escritorPdf : escritorXlsx)(
        saida,
        observacoes(dados),
      );
      iniciou = true;
      iniciar();
      await preencher(saida, dados, escritor);
    }).catch((erro: unknown) => {
      if (!iniciou) {
        rejeitar(erro);
        saida.destroy();
      } else if (!saida.destroyed) {
        saida.destroy(
          erro instanceof Error ? erro : new Error("Falha ao gerar extrato."),
        );
      }
    });
  });
  const tipo =
    formato === "pdf"
      ? "application/pdf"
      : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  return new Response(stream, {
    headers: {
      "content-type": tipo,
      "content-disposition": 'attachment; filename="extrato.' + formato + '"',
    },
  });
}
