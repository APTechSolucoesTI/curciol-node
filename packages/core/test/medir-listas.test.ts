import { expect, it } from "vitest";
import { resumirMedicao } from "../scripts/medir-listas.ts";

it("13/RN-PERF-001 13/RN-PERF-002: usa o p95 por posto e o máximo de consultas", () => {
  const ordem = Array.from({ length: 20 }, (_, i) => ({
    ms: 20 - i,
    consultas: i === 3 ? 6 : 3,
  }));
  expect(resumirMedicao(ordem)).toEqual({ p95Ms: 19, consultas: 6 });
});
