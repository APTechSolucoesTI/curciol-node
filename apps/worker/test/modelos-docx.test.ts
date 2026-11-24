import { Money } from "@curciol/shared/money";
import PizZip from "pizzip";
import { expect, it } from "vitest";
import { preencherDocx } from "@curciol/documents/docx";
import { valorPorExtenso } from "@curciol/documents/extenso";
import { montarVariaveisDocumento } from "@curciol/core/contratos/variaveis";

const variaveis = [
  "nome_cliente",
  "nome_profissional",
  "data_nascimento",
  "data_abertura",
  "nome_escritorio",
  "nacionalidade",
  "estado_civil",
  "profissao",
  "orgao_emissor",
  "rg",
  "cpf",
  "cnpj",
  "rua",
  "bairro",
  "numero",
  "complemento",
  "cidade",
  "uf",
  "cep",
  "nome_representante",
  "data_nascimento_representante",
  "nacionalidade_representante",
  "estado_civil_representante",
  "profissao_representante",
  "rg_representante",
  "orgao_emissor_representante",
  "cpf_representante",
  "rua_representante",
  "numero_representante",
  "complemento_representante",
  "bairro_representante",
  "cidade_representante",
  "uf_representante",
  "cep_representante",
  "objeto",
  "informacoes_documento",
  "autenticador",
  "data_vencimento",
  "data_atendimento",
  "inicio_atendimento",
  "espaco#1",
  "informacoes_pagamento",
];

function template(paragrafos: string[]) {
  const zip = new PizZip();
  zip.file(
    "[Content_Types].xml",
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  );
  zip.file(
    "_rels/.rels",
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  );
  zip.file(
    "word/document.xml",
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
      paragrafos
        .map(
          (paragrafo) => "<w:p><w:r><w:t>" + paragrafo + "</w:t></w:r></w:p>",
        )
        .join("") +
      "</w:body></w:document>",
  );
  return zip.generate({ type: "nodebuffer" });
}

function xml(docx: Buffer) {
  return new PizZip(docx).file("word/document.xml")?.asText() ?? "";
}

it("05/RN-DOC-022: preenche todas as variáveis do relatório e escapa o XML do documento", () => {
  const dados = Object.fromEntries(
    variaveis.map((nome, indice) => [nome, "valor-" + indice + "<&>"]),
  );
  const resultado = xml(
    preencherDocx(
      template(variaveis.map((nome) => "${" + nome + "}")),
      dados,
      {},
    ),
  );
  variaveis.forEach((nome, indice) => {
    expect(resultado).toContain("valor-" + indice + "&lt;&amp;&gt;");
    expect(resultado).not.toContain("${" + nome + "}");
  });
});

it("05/RN-DOC-021: repete três clientes em ordem e aceita a variante filtrada de um bloco PhpWord", () => {
  const resultado = xml(
    preencherDocx(
      template([
        "${CLONE1}",
        "${nome_cliente} — ${objeto}${rua_representante}",
        "${/CLONE1}",
        "${CLONE2_PJ}",
        "${nome_cliente}",
        "${/CLONE2_PJ}",
      ]),
      { objeto: "Objeto comum" },
      {
        CLONE1: ["Ana", "Bruno", "Célia"].map((nome_cliente) => ({
          nome_cliente,
        })),
        CLONE2_PJ: [],
      },
    ),
  );
  expect(resultado.match(/(Ana|Bruno|Célia) — Objeto comum/gu)).toEqual([
    "Ana — Objeto comum",
    "Bruno — Objeto comum",
    "Célia — Objeto comum",
  ]);
  expect(resultado).not.toContain("CLONE");
  expect(resultado).not.toContain("${rua_representante}");
});

it("mantém a variável ausente do modo único e ignora propriedades herdadas", () => {
  const resultado = xml(
    preencherDocx(template(["${rua}", "${constructor}"]), {}, {}),
  );
  expect(resultado).toContain("${rua}");
  expect(resultado).toContain("${constructor}");
});

it("05/RN-DOC-022: preenche a raiz e cada clone misto no seu escopo", () => {
  const dados = {
    variante: "misto" as const,
    nomeEscritorio: "Escritório Fictício",
    objeto: "Objeto comum",
    informacoesPagamento: "Pagamento comum",
  };
  const pf = montarVariaveisDocumento({
    ...dados,
    cliente: { tipo: "PF", nome: "Ana" },
  });
  const pj = montarVariaveisDocumento({
    ...dados,
    indice: 2,
    cliente: { tipo: "PJ", nome: "Empresa Fictícia" },
  });
  const resultado = xml(
    preencherDocx(
      template([
        "Raiz: ${objeto} ${informacoes_pagamento} ${nome_cliente}",
        "${CLONE1}",
        "Cliente: ${nome_cliente}${objeto}${informacoes_pagamento}",
        "${/CLONE1}",
      ]),
      pf.raiz,
      { CLONE1: [pf.clone, pj.clone] },
    ),
  );
  expect(resultado).toContain(
    "Raiz: Objeto comum Pagamento comum ${nome_cliente}</w:t>",
  );
  expect(resultado).toContain("Cliente: Ana</w:t>");
  expect(resultado).toContain("Cliente: Empresa Fictícia</w:t>");
  expect(resultado.match(/Objeto comum/gu)).toHaveLength(1);
  expect(resultado.match(/Pagamento comum/gu)).toHaveLength(1);
});

it("escreve valores e centavos por extenso a partir de Money", () => {
  expect(valorPorExtenso(Money.of("1234.56"))).toBe(
    "mil duzentos e trinta e quatro reais e cinquenta e seis centavos",
  );
  expect(valorPorExtenso(Money.of("0.01"))).toBe("um centavo");
});
