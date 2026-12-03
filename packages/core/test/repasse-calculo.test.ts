import { expect, it } from "vitest";
import {
  calcularValorRepasse,
  dividirParcelaParaRepasse,
  vencimentoRepasse,
} from "../src/levantamentos/repasse.service.ts";

const parcela = {
  valorParcela: "1000.00",
  recebidoSemRepasse: null,
  totalAjustes: "0.00",
  totalRepassado: "0.00",
};

it.each([
  ["500.00", "400.00", false, "0.00", "0.00", null, "200.00"],
  ["200.00", "400.00", false, "0.00", "0.00", null, "80.00"],
  ["500.00", "610.00", true, "5.00", "200.00", null, "305.00"],
  ["200.00", "610.00", true, "2.00", "80.00", null, "122.00"],
  ["500.00", "400.00", true, "0.00", "0.00", "600.00", "200.00"],
  ["200.00", "400.00", true, "0.00", "0.00", "600.00", "80.00"],
  ["500.00", "600.00", true, "0.00", "0.00", "400.00", "300.00"],
  ["200.00", "10.00", true, "-10.00", "200.00", null, "0.00"],
  ["500.00", "10.00", true, "0.00", "0.00", "1200.00", "0.00"],
])(
  "06/RN-FIN-093 07/RN-LEV-031 07/RN-LEV-042: calcula o repasse de %s com recebimento %s e quitação %s",
  (
    valorProfissional,
    valorRecebido,
    quitacao,
    totalAjustes,
    totalRepassado,
    recebidoSemRepasse,
    esperado,
  ) => {
    expect(
      calcularValorRepasse({
        ...parcela,
        valorProfissional,
        valorRecebido,
        quitacao,
        totalAjustes,
        totalRepassado,
        recebidoSemRepasse,
      }),
    ).toBe(esperado);
  },
);

it.each([
  ["2026-02-10", "ULTIMO_DIA_MES", 0, "2026-02-28"],
  ["2026-02-10", "DIAS", 5, "2026-02-15"],
  ["2026-02-10", "DIAS", 15, "2026-02-25"],
  ["2026-01-31", "DIAS", 0, "2026-01-31"],
  ["2024-02-10", "ULTIMO_DIA_MES", 0, "2024-02-29"],
  ["2026-02-10", "DIAS", -5, "2026-02-10"],
] as const)(
  "06/RN-FIN-092 07/RN-LEV-034: aplica a configuração de vencimento em %s",
  (data, tipo, dias, esperado) => {
    expect(vencimentoRepasse(data, tipo, dias)).toBe(esperado);
  },
);

it("07/RN-LEV-035: corrige a diferença centesimal na cota indicada e preserva divisões parciais", () => {
  const profissionais = [
    { pessoaId: 1n, percentual: "33.33333333" },
    { pessoaId: 2n, percentual: "33.33333333" },
    { pessoaId: 3n, percentual: "33.33333333" },
  ];
  expect(
    dividirParcelaParaRepasse("100.00", profissionais, 2n).map((p) => p.valor),
  ).toEqual(["33.33", "33.34", "33.33"]);
  expect(
    dividirParcelaParaRepasse("100.00", profissionais.slice(0, 2), 2n).map(
      (p) => p.valor,
    ),
  ).toEqual(["33.33", "33.33"]);
});

it("07/RN-LEV-035: uma diferença de centavos não torna negativa a cota marcada", () => {
  const profissionais = [1n, 2n, 3n, 4n].map((pessoaId) => ({
    pessoaId,
    percentual: "25",
  }));
  expect(() => dividirParcelaParaRepasse("0.02", profissionais, 1n)).toThrow(
    /centavos/i,
  );
});
