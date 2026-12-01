import { describe, expect, it } from "vitest";
import {
  comparar,
  resultadoDaConferencia,
  renderizarRelatorio,
} from "../src/conferencia.ts";

describe("relatório da migração", () => {
  it("usa tolerância zero no dinheiro e falha enquanto existir quarentena pendente", () => {
    const saldo = comparar("Conta-caixa", "4", "108.10", "108.100");
    const conta = comparar("Contas a receber", "abertas", "0.30", "0.31");
    expect(saldo.conforme).toBe(true);
    expect(conta.conforme).toBe(false);
    expect(comparar("Conta-caixa", "4", "NaN", "NaN").conforme).toBe(false);
    expect(resultadoDaConferencia([saldo], "0")).toBe(true);
    expect(resultadoDaConferencia([saldo], "1")).toBe(false);
    expect(resultadoDaConferencia([saldo, conta], "0")).toBe(false);
  });

  it("gera Markdown com as diferenças e totais de quarentena", () => {
    const linhas = [comparar("Levantamentos", "z", "200.02", "200.01")];
    const md = renderizarRelatorio({
      quando: "2026-12-01",
      linhas,
      pendentes: "1",
      aceitas: "2",
    });
    expect(md).toContain("# Conferência da migração");
    expect(md).toContain("Reprovada");
    expect(md).toContain("| z | 200.02 | 200.01 | Divergente |");
    expect(md).toContain("2 aceitas, 1 pendente");
  });
});
