import { describe, expect, it } from "vitest";
import {
  guiasDeHora,
  posicionarFaixa,
} from "../src/features/agenda/calendario/horarios-grade";
import {
  diasDaGrade,
  converterDataDoFiltro,
  periodoDaGrade,
  moverGrade,
} from "../src/features/agenda/calendario/dias";

describe("períodos da agenda", () => {
  it("marca só horas cheias e mantém a posição proporcional de cada minuto", () => {
    expect(guiasDeHora(480, 660)).toEqual([480, 540, 600]);
    expect(posicionarFaixa({ inicio: 510, fim: 570 }, 480, 660)).toEqual({
      top: 30,
      height: 60,
    });
    expect(posicionarFaixa({ inicio: 553, fim: 568 }, 480, 660)).toEqual({
      top: 73,
      height: 15,
    });
    expect(posicionarFaixa({ inicio: 460, fim: 510 }, 480, 660)).toEqual({
      top: 0,
      height: 30,
    });
  });
  it("interpreta dia antes de mês e rejeita datas que não existem", () => {
    expect(converterDataDoFiltro("09/12/2026")).toBe("2026-12-09");
    expect(converterDataDoFiltro("29/02/2028")).toBe("2028-02-29");
    expect(converterDataDoFiltro("29/02/2026")).toBeUndefined();
    expect(converterDataDoFiltro("2026-12-09")).toBeUndefined();
  });
  it("abre na semana inteira, mas respeita a escolha explícita de hoje", () => {
    expect(periodoDaGrade("2026-12-08", "semana", {})).toMatchObject({
      visao: "semana",
      dias: [
        "2026-12-06",
        "2026-12-07",
        "2026-12-08",
        "2026-12-09",
        "2026-12-10",
        "2026-12-11",
        "2026-12-12",
      ],
    });
    const hoje = { inicio: "2026-12-08", fim: "2026-12-08" };
    expect(periodoDaGrade("2026-12-08", "semana", hoje)).toEqual({
      visao: "dia",
      dias: ["2026-12-08"],
    });
    expect(periodoDaGrade("2026-12-08", "agenda", hoje).visao).toBe("agenda");
  });

  it("agrupa a agenda cronológica a partir da data selecionada e avança sete dias", () => {
    expect(diasDaGrade("2026-12-08", "agenda")).toEqual([
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
      "2026-12-12",
      "2026-12-13",
      "2026-12-14",
    ]);
    expect(moverGrade("2026-12-08", "agenda", 1)).toBe("2026-12-15");
  });

  it("não aplica silenciosamente um período invertido ou maior do que 42 dias", () => {
    for (const fim of ["2026-12-07", "2027-01-19"]) {
      expect(
        periodoDaGrade("2026-12-08", "semana", { inicio: "2026-12-08", fim }),
      ).toMatchObject({ erro: expect.any(String) });
    }
  });
  it("inclui todas as semanas de maio sem trocar o mês selecionado", () => {
    const dias = diasDaGrade("2026-05-20", "mes");
    expect(dias).toHaveLength(42);
    expect(dias[0]).toBe("2026-04-26");
    expect(dias.at(-1)).toBe("2026-06-06");
  });

  it("avança exatamente um mês e preserva a data civil na semana e no dia", () => {
    expect(moverGrade("2026-12-31", "mes", 1)).toBe("2027-01-01");
    expect(moverGrade("2026-01-31", "mes", -1)).toBe("2025-12-01");
    expect(moverGrade("2026-12-31", "semana", 1)).toBe("2027-01-07");
    expect(moverGrade("2026-12-31", "dia", 1)).toBe("2027-01-01");
  });
});
