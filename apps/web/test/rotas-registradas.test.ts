/// <reference types="vite/client" />
import { expect, it, vi } from "vitest";
import { rota } from "../src/lib/api/rota";

vi.mock("../src/lib/api/rota", async (importarOriginal) => {
  const modulo = await importarOriginal<typeof import("../src/lib/api/rota")>();
  return { ...modulo, rota: vi.fn(modulo.rota) };
});

it("13/RN-SEG-001: todas as rotas registradas declaram permissao", async () => {
  const entradas = import.meta.glob<Record<string, unknown>>(
    "../src/app/api/**/route.ts",
  );
  const metodos = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];
  expect(Object.keys(entradas)).not.toHaveLength(0);

  for (const [caminho, carregar] of Object.entries(entradas)) {
    const modulo = await carregar();
    expect(
      metodos.some((metodo) => typeof modulo[metodo] === "function"),
      caminho,
    ).toBe(true);
  }

  const chamadas = vi.mocked(rota).mock.calls;
  expect(chamadas).not.toHaveLength(0);
  for (const [opcoes] of chamadas) {
    expect(opcoes).toHaveProperty("permissao");
    expect(opcoes.permissao).not.toBeUndefined();
  }
}, 30_000);
