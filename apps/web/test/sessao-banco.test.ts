import { afterEach, expect, it, vi } from "vitest";

const criarDb = vi.hoisted(() => vi.fn(() => ({})));

vi.mock("@curciol/db", () => ({ criarDb }));
vi.mock("@curciol/core/acesso", () => ({ resolverSessaoEquipe: vi.fn() }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it("reutiliza o pool do PostgreSQL quando o servidor recarrega o módulo de sessão", async () => {
  vi.stubEnv("DATABASE_URL", "postgres://localhost/fixture");
  const primeiraCarga = await import("../src/lib/api/sessao");
  const banco = primeiraCarga.obterBancoAcesso();

  vi.resetModules();
  const segundaCarga = await import("../src/lib/api/sessao");

  expect(segundaCarga.obterBancoAcesso()).toBe(banco);
  expect(criarDb).toHaveBeenCalledTimes(1);
});

it("mantém o acesso indisponível quando não há URL configurada", async () => {
  vi.stubEnv("DATABASE_URL", "");
  const { obterBancoAcesso } = await import("../src/lib/api/sessao");

  expect(obterBancoAcesso()).toBeUndefined();
  expect(criarDb).not.toHaveBeenCalled();
});
