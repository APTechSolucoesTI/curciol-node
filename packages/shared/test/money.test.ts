import { describe, expect, it } from "vitest";
import { Money } from "../src/money";

const strings = (values: Money[]) => values.map((value) => value.toString());

describe("Money", () => {
  it("05/RN-FIN-006: aplica a diferença na última parcela solidária", () => {
    expect(strings(Money.of("100.00").dividirEmParcelas(3, "ultima"))).toEqual([
      "33.33",
      "33.33",
      "33.34",
    ]);
    expect(strings(Money.of("200.00").dividirEmParcelas(3, "ultima"))).toEqual([
      "66.67",
      "66.67",
      "66.66",
    ]);
  });

  it("arredonda para longe de zero nas metades", () => {
    expect(Money.of("0.125").round().toString()).toBe("0.13");
    expect(Money.of("-0.125").round().toString()).toBe("-0.13");
    expect(Money.of("-0.001").toString()).toBe("0.00");
  });

  it("preserva frações até round e mantém a instância original", () => {
    const original = Money.of("100.00");
    expect(original.div(3).times(3).toString()).toBe("100.00");
    expect(original.div(3).round().times(3).toString()).toBe("99.99");
    expect(original.plus("0.01").minus("0.005").toString()).toBe("100.01");
    expect(original.toString()).toBe("100.00");
    expect(original.compare(Money.of("101"))).toBe(-1);
    expect(original.equals("100")).toBe(true);
    expect(Money.of("0").isZero()).toBe(true);
  });

  it("rateia por pesos, mantendo a soma e o índice de resíduo", () => {
    expect(
      strings(Money.of("10.00").ratear(["1", "1", "1"], "ultima")),
    ).toEqual(["3.33", "3.33", "3.34"]);
    expect(strings(Money.of("0.01").ratear([1, 1, 1], 1))).toEqual([
      "0.00",
      "0.01",
      "0.00",
    ]);
    expect(strings(Money.of("-0.01").ratear([1, 1, 1], "primeira"))).toEqual([
      "-0.01",
      "0.00",
      "0.00",
    ]);
  });

  it("fecha os centavos em 200 totais pseudoaleatórios e 1 a 12 partes", () => {
    let state = 13579;
    function draw(max: number) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return (state % max) + 1;
    }

    for (let attempt = 0; attempt < 200; attempt++) {
      const cents = String(draw(100_000_000)).padStart(3, "0");
      const amount = Money.of(cents.slice(0, -2) + "." + cents.slice(-2));
      const weights = Array.from({ length: draw(12) }, () =>
        String(draw(1_000)),
      );
      const shares = amount.ratear(weights, attempt % weights.length);

      expect(shares).toHaveLength(weights.length);
      expect(shares.every((share) => share.compare("0") >= 0)).toBe(true);
      expect(
        shares
          .reduce((total, share) => total.plus(share), Money.of("0"))
          .equals(amount),
      ).toBe(true);
    }
  });

  it("evita parcelas negativas para totais pequenos", () => {
    expect(strings(Money.of("0.03").dividirEmParcelas(6, "primeira"))).toEqual([
      "0.03",
      "0.00",
      "0.00",
      "0.00",
      "0.00",
      "0.00",
    ]);
  });

  it("formata valores em pt-BR sem converter em ponto flutuante", () => {
    expect(Money.of("1234.56").toFormatoBR()).toBe("R$ 1.234,56");
    expect(Money.of("-1234.56").toFormatoBR()).toBe("-R$ 1.234,56");
    expect(Money.of("9999999999999999.99").toFormatoBR()).toBe(
      "R$ 9.999.999.999.999.999,99",
    );
  });

  it("rejeita divisor zero, pesos inválidos e quantidades fracionárias", () => {
    expect(() => Money.of("10").div("0")).toThrow(RangeError);
    expect(() => Money.of("10").ratear([], "ultima")).toThrow(RangeError);
    expect(() => Money.of("10").ratear([0, 0], "ultima")).toThrow(RangeError);
    expect(() => Money.of("10").ratear([1, -1], "ultima")).toThrow(RangeError);
    expect(() => Money.of("10").ratear([1], 1)).toThrow(RangeError);
    expect(() => Money.of("10").dividirEmParcelas(1.5, "ultima")).toThrow(
      RangeError,
    );
  });
});
