import { afterEach, describe, expect, it, vi } from "vitest";
import {
  adicionarDiasUteis,
  adicionarMeses,
  diasUteisEntre,
  fimDoDiaSP,
  formatarBR,
  hojeSP,
  inicioDoDiaSP,
  TZ,
} from "../src/datas";

afterEach(() => vi.useRealTimers());

describe("datas em São Paulo", () => {
  it.each([
    ["2026-01-31", 1, "2026-02-28"],
    ["2028-01-31", 1, "2028-02-29"],
    ["2026-01-31", 2, "2026-03-31"],
    ["2026-03-31", -1, "2026-02-28"],
  ])(
    "05/RN-FIN-006: ajusta o vencimento de %s após %d mês(es)",
    (date, months, expected) => {
      expect(adicionarMeses(date, months)).toBe(expected);
    },
  );

  it("04/RN-PRZ-006: exclui só sábados e domingos ao contar prazos", () => {
    expect(adicionarDiasUteis("2026-11-20", 1)).toBe("2026-11-23");
    expect(adicionarDiasUteis("2026-11-23", -1)).toBe("2026-11-20");
    expect(adicionarDiasUteis("2026-12-24", 1)).toBe("2026-12-25");
    expect(adicionarDiasUteis("2026-11-21", 0)).toBe("2026-11-21");
    expect(diasUteisEntre("2026-11-20", "2026-11-22")).toBe(0);
    expect(diasUteisEntre("2026-11-20", "2026-11-23")).toBe(1);
    expect(diasUteisEntre("2026-11-23", "2026-11-20")).toBe(-1);
  });

  it("preserva a data civil na virada do dia UTC", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-20T02:30:00Z"));
    expect(TZ).toBe("America/Sao_Paulo");
    expect(hojeSP()).toBe("2026-11-19");
    expect(formatarBR(new Date())).toBe("19/11/2026");
    expect(formatarBR("2026-11-20")).toBe("20/11/2026");
  });

  it("converte os limites do dia de São Paulo em instantes UTC", () => {
    expect(inicioDoDiaSP("2026-11-19").toISOString()).toBe(
      "2026-11-19T03:00:00.000Z",
    );
    expect(fimDoDiaSP("2026-11-19").toISOString()).toBe(
      "2026-11-20T02:59:59.999Z",
    );
    expect(inicioDoDiaSP("2018-11-04").toISOString()).toBe(
      "2018-11-04T03:00:00.000Z",
    );
    expect(fimDoDiaSP("2018-11-04").toISOString()).toBe(
      "2018-11-05T01:59:59.999Z",
    );
  });

  it("rejeita datas civis inválidas e deslocamentos fracionários", () => {
    expect(() => adicionarMeses("2026-02-30", 1)).toThrow(RangeError);
    expect(() => adicionarDiasUteis("2026-11-20", 1.5)).toThrow(RangeError);
    expect(() => formatarBR("indefinida")).toThrow(RangeError);
  });
});
