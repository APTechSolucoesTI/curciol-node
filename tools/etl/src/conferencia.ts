import { Money } from "@curciol/shared/money";

export type LinhaConferencia = {
  secao: string;
  chave: string;
  esperado: string;
  encontrado: string;
  conforme: boolean;
};

export function comparar(
  secao: string,
  chave: string,
  esperado: string,
  encontrado: string,
): LinhaConferencia {
  const decimal = /^-?\d+(?:\.\d+)?$/;
  const comparaveis = ![esperado, encontrado].some((valor) =>
    /^(NaN|-?Infinity)$/.test(valor),
  );
  const conforme =
    comparaveis &&
    (decimal.test(esperado) && decimal.test(encontrado)
      ? Money.of(esperado).equals(encontrado)
      : esperado === encontrado);
  return { secao, chave, esperado, encontrado, conforme };
}

export function resultadoDaConferencia(
  linhas: readonly LinhaConferencia[],
  pendentes: string,
) {
  return pendentes === "0" && linhas.every(({ conforme }) => conforme);
}

export type Relatorio = {
  quando: string;
  linhas: readonly LinhaConferencia[];
  aceitas: string;
  pendentes: string;
};

function celula(valor: string) {
  return valor
    .replace(/[|\r\n]/g, " ")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

export function renderizarRelatorio({
  quando,
  linhas,
  aceitas,
  pendentes,
}: Relatorio) {
  const aprovado = resultadoDaConferencia(linhas, pendentes);
  const secoes = new Map<string, LinhaConferencia[]>();
  for (const linha of linhas) {
    const agrupadas = secoes.get(linha.secao) ?? [];
    agrupadas.push(linha);
    secoes.set(linha.secao, agrupadas);
  }
  const texto = [
    "# Conferência da migração",
    "",
    `**${aprovado ? "Aprovada" : "Reprovada"}** em ${quando}.`,
    "",
    `Quarentena com ${aceitas} aceitas, ${pendentes} pendente${pendentes === "1" ? "" : "s"}.`,
    "",
  ];
  for (const [secao, agrupadas] of secoes) {
    texto.push(
      `## ${celula(secao)}`,
      "",
      "| Item | Esperado | Encontrado | Resultado |",
      "|---|---:|---:|---|",
    );
    for (const linha of agrupadas)
      texto.push(
        `| ${celula(linha.chave)} | ${celula(linha.esperado)} | ${celula(linha.encontrado)} | ${linha.conforme ? "Conforme" : "Divergente"} |`,
      );
    texto.push("");
  }
  return texto.join("\n");
}
