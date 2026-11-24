import { Money } from "@curciol/shared/money";
import { expect, it } from "vitest";
import {
  descreverPagamentoContrato,
  gerarParcelasContrato,
  normalizarPagamentoContrato,
} from "../src/contratos/pagamentos.ts";
import { exigirStatusParaFinanceiro } from "../src/contratos/contrato.service.ts";

const opcao = {
  nome: "Honorários",
  recebeValor: true,
  recebeData: true,
  recebeEvento: false,
  recebeIndexador: false,
  descricao1: "[opcao_pagamento]: [valor] ([valor_extenso])",
  descricaon:
    "[valor] ([valor_extenso]) em [numero_parcelas] ([numero_parcelas_extenso]) parcelas, a partir de [data]",
};

it("05/RN-CTR-020: usa todas as tags previstas e conserva os centavos no extenso", () => {
  const dados = normalizarPagamentoContrato(opcao, {
    valor: "3.000,00",
    dataPagamento: "2026-12-10",
    numeroParcelas: 3,
  });
  expect(descreverPagamentoContrato(opcao, dados, {})).toBe(
    "3000,00 (três mil reais) em 3 (três) parcelas, a partir de 10/12/2026",
  );
  const todas = {
    ...opcao,
    recebeEvento: true,
    recebeIndexador: true,
    descricao1:
      "[opcao_pagamento]|[valor]|[valor_extenso]|[data]|[data_extenso]|[numero_parcelas]|[numero_parcelas_extenso]|[numero_indexador]|[numero_indexador_extenso]|[unidade_indexador]|[unidade_indexador_extenso]|[indexador]|[evento]",
  };
  const completa = normalizarPagamentoContrato(todas, {
    valor: "1500,50",
    dataPagamento: "2026-12-10",
    complementoIndexador: "2",
    contratoIndexadorId: 1n,
    contratoEventoId: 2n,
    unidadeIndexadorId: 3n,
  });
  expect(
    descreverPagamentoContrato(todas, completa, {
      evento: "Assinatura",
      indexador: "Índice",
      unidade: { simbolo: "%", extenso: "por cento" },
    }),
  ).toBe(
    "Honorários|1500,50|mil e quinhentos reais e cinquenta centavos|10/12/2026|10 de dezembro de 2026|1|uma|2|dois|%|por cento|Índice|Assinatura",
  );
});

it("05/RN-CTR-021 05/RN-CTR-022: exige dados habilitados, limpa os demais e usa uma parcela por padrão", () => {
  expect(() => normalizarPagamentoContrato(opcao, {})).toThrow(/Valor/u);
  expect(() => normalizarPagamentoContrato(opcao, { valor: "20" })).toThrow(
    /Data/u,
  );
  expect(() =>
    normalizarPagamentoContrato(
      { ...opcao, recebeEvento: true },
      {
        valor: "20",
        dataPagamento: "2026-12-10",
      },
    ),
  ).toThrow(/Evento/u);
  expect(() =>
    normalizarPagamentoContrato(
      { ...opcao, recebeIndexador: true },
      {
        valor: "20",
        dataPagamento: "2026-12-10",
        contratoIndexadorId: 1n,
      },
    ),
  ).toThrow(/Complemento/u);
  const semValores = {
    ...opcao,
    recebeData: false,
    recebeValor: false,
    descricao1: "[valor][data][data_extenso][evento][indexador]",
  };
  const preenchido = normalizarPagamentoContrato(semValores, {
    valor: "20",
    dataPagamento: "2026-12-10",
    contratoEventoId: 1n,
    contratoIndexadorId: 1n,
  });
  expect(preenchido).toMatchObject({
    valor: null,
    dataPagamento: null,
    contratoEventoId: null,
    contratoIndexadorId: null,
    numeroParcelas: 1,
  });
  expect(descreverPagamentoContrato(semValores, preenchido, {})).toBe("");
  expect(() =>
    normalizarPagamentoContrato(semValores, { numeroParcelas: 2001 }),
  ).toThrow(/parcelas/u);
});

it("05/RN-FIN-006 05/RN-FIN-007: mantém dia de origem e atribui a diferença à última parcela", () => {
  expect(
    gerarParcelasContrato(Money.of("100.00"), 3, "2026-01-31", true),
  ).toEqual([
    { valor: "33.33", vencimento: "2026-01-31" },
    { valor: "33.33", vencimento: "2026-02-28" },
    { valor: "33.34", vencimento: "2026-03-31" },
  ]);
  expect(
    gerarParcelasContrato(Money.of("200.00"), 3, "2028-01-31", true),
  ).toEqual([
    { valor: "66.67", vencimento: "2028-01-31" },
    { valor: "66.67", vencimento: "2028-02-29" },
    { valor: "66.66", vencimento: "2028-03-31" },
  ]);
  expect(
    gerarParcelasContrato(Money.of("200.00"), 3, "2026-01-31", false).map(
      ({ valor }) => valor,
    ),
  ).toEqual(["66.66", "66.66", "66.68"]);
});

function conferirSomaDasParcelas(
  valor: string,
  numero: number,
  solidario: boolean,
) {
  const parcelas = gerarParcelasContrato(
    Money.of(valor),
    numero,
    "2026-01-31",
    solidario,
  );
  const soma = parcelas.reduce((total, parcela) => {
    expect(Money.of(parcela.valor).compare("0")).toBeGreaterThanOrEqual(0);
    return total.plus(parcela.valor);
  }, Money.of("0"));
  expect(soma.toString()).toBe(valor);
}

it.each(["0.01", "0.10", "19.99", "100.00", "200.00", "999999999999.99"])(
  "mantém a soma exata de %s para os dois tipos e até 2.000 parcelas",
  (valor) => {
    for (const solidario of [true, false])
      for (const numero of [1, 2, 3, 7, 24, 250, 2000])
        conferirSomaDasParcelas(valor, numero, solidario);
  },
);

it.each([true, false])(
  "mantém a soma exata em 100 valores pseudoaleatórios com solidariedade %s",
  (solidario) => {
    let semente = solidario ? 42n : 97n;
    for (let i = 0; i < 100; i++) {
      semente = (1664525n * semente + 1013904223n) % 4294967296n;
      const centavos = (semente % 10000000n).toString().padStart(3, "0");
      const valor = `${centavos.slice(0, -2)}.${centavos.slice(-2)}`;
      conferirSomaDasParcelas(valor, 1 + Number(semente % 60n), solidario);
    }
  },
);

it("responde 409 ao gerar financeiro cancelado e exige assinatura para gerar já quitado", () => {
  expect(() => exigirStatusParaFinanceiro("cancelado")).toThrow(
    expect.objectContaining({ status: 409 }),
  );
  expect(() => exigirStatusParaFinanceiro("gerado", true)).toThrow(
    expect.objectContaining({ status: 409 }),
  );
  expect(() => exigirStatusParaFinanceiro(null)).toThrow(
    expect.objectContaining({ status: 409 }),
  );
  expect(() => exigirStatusParaFinanceiro("gerado")).not.toThrow();
  expect(() => exigirStatusParaFinanceiro("assinado", true)).not.toThrow();
});
