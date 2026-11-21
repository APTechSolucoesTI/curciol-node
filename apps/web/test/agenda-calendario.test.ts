import { describe, expect, it } from "vitest";
import {
  diasDaGrade,
  moverGrade,
} from "../src/features/agenda/calendario/dias";

describe("períodos da agenda", () => {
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
