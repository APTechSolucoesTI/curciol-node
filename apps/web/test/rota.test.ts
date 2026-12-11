import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ErroNegocio } from "@curciol/shared/erros";
import type { Contexto } from "@curciol/core/contexto";
import { paginacao, rota } from "../src/lib/api/rota";

const db = {} as Contexto["db"];

function sessao(permissoes: string[] = ["conta:ver"]) {
  return {
    db,
    usuario: { id: 1, nome: "Teste", isAdmin: false, isSocio: false },
    escritorioId: 5,
    permissoes: new Set(permissoes),
  };
}

const request = (path = "", init?: RequestInit) =>
  new Request("http://localhost/api/exemplo" + path, init);

describe("13/RN-SEG-001: autorização no servidor por ação e escritório", () => {
  it("exige uma decisão explícita de permissão ao registrar a rota", () => {
    const semPermissao = {} as Parameters<typeof rota>[0];
    expect(() => rota(semPermissao, async () => ({}))).toThrow(
      "Declare a permissão da rota.",
    );
  });

  it("recusa sessão ausente ou permissão ausente antes de validar a entrada", async () => {
    const handler = vi.fn();
    const opcoes = {
      entrada: z.object({ id: z.string() }),
      permissao: "conta:ver",
    };
    expect((await rota(opcoes, handler)(request())).status).toBe(401);
    expect(
      (
        await rota(
          { ...opcoes, resolverSessao: async () => sessao([]) },
          handler,
        )(request())
      ).status,
    ).toBe(403);
    expect(handler).not.toHaveBeenCalled();
  });

  it("preserva 404 de registro fora do escritório, inclusive para admin", async () => {
    const resolverSessao = async () => {
      const ativa = sessao([]);
      return { ...ativa, usuario: { ...ativa.usuario, isAdmin: true } };
    };
    const handler = rota(
      { permissao: "conta:ver", resolverSessao },
      async (ctx) => {
        expect(ctx.escritorioId).toBe(5);
        throw new ErroNegocio("nao_encontrado", "Registro não encontrado", 404);
      },
    );
    expect((await handler(request())).status).toBe(404);
  });

  it("sócio tem acesso operacional e administração é reservada ao administrador", async () => {
    const resolverSessao = async () => {
      const ativa = sessao(["admin-usuarios:ver", "admin:usuarios"]);
      return { ...ativa, usuario: { ...ativa.usuario, isSocio: true } };
    };
    expect(
      (
        await rota(
          { permissao: "admin-usuarios:ver", resolverSessao },
          async () => ({}),
        )(request())
      ).status,
    ).toBe(403);
    expect(
      (
        await rota(
          { permissao: "admin:usuarios", resolverSessao },
          async () => ({}),
        )(request())
      ).status,
    ).toBe(403);
    expect(
      (
        await rota(
          { permissao: "conta:ver", resolverSessao },
          async () => ({}),
        )(request())
      ).status,
    ).toBe(200);
  });
});

it("13/RN-SEG-019: devolve conflitos e oculta detalhes de erros inesperados", async () => {
  const resolverSessao = async () => sessao();
  const conflito = rota({ permissao: null, resolverSessao }, async () => {
    throw new ErroNegocio("conflito", "Conflito de estado", 409);
  });
  const erro = rota({ permissao: null, resolverSessao }, async () => {
    throw new Error("detalhe privado de teste");
  });
  const esperado = await conflito(request());
  expect(esperado.status).toBe(409);
  expect(await esperado.json()).toEqual({
    erro: { codigo: "conflito", mensagem: "Conflito de estado" },
  });
  const recebido = await erro(request());
  expect(recebido.status).toBe(500);
  expect(await recebido.json()).toEqual({
    erro: {
      codigo: "interno",
      mensagem: "Erro inesperado",
      requestId: recebido.headers.get("x-request-id"),
    },
  });
});

it("13/RN-SEG-004: rejeita campo extra e informa a origem do erro", async () => {
  const handler = vi.fn();
  const entrada = z.object({ id: z.string() });
  const resultado = await rota(
    { permissao: null, entrada, resolverSessao: async () => sessao() },
    handler,
  )(request("?id=1&extra=2"));
  expect(resultado.status).toBe(400);
  expect(await resultado.json()).toMatchObject({
    erro: { campos: { extra: expect.any(Array) } },
  });
  expect(handler).not.toHaveBeenCalled();
});

it("13/RN-SEG-003 e 11/RN-INF-002: ordenação e tamanho de página usam lista fechada", async () => {
  const entrada = paginacao(z.object({ nome: z.string().optional() }), [
    "nome",
  ]);
  const handler = rota(
    { permissao: null, entrada, resolverSessao: async () => sessao() },
    async (_, dados) => dados,
  );
  expect((await handler(request("?sort=nome%3Bdrop"))).status).toBe(400);
  expect((await handler(request("?pageSize=25"))).status).toBe(400);
  expect((await handler(request("?page=1&page=2"))).status).toBe(400);
  expect(await (await handler(request("?sort=nome"))).json()).toEqual({
    sort: "nome",
    page: 1,
    pageSize: 20,
  });
});

it("13/RN-SEG-006: mutações protegidas exigem origem e token da sessão", async () => {
  const ativa = { ...sessao(), csrfToken: "token-teste" };
  const entrada = z.object({ nome: z.string() });
  const handler = rota(
    { permissao: null, entrada, resolverSessao: async () => ativa },
    async (_, dados) => dados,
  );
  const init = { method: "POST", body: JSON.stringify({ nome: "Teste" }) };
  expect((await handler(request("", init))).status).toBe(403);
  expect(
    (
      await handler(
        request("", {
          ...init,
          headers: {
            origin: "http://outro.example.test",
            "x-csrf-token": ativa.csrfToken,
            cookie: "curciol_csrf=token-teste",
          },
        }),
      )
    ).status,
  ).toBe(403);
  const ok = await handler(
    request("", {
      ...init,
      headers: {
        origin: "http://localhost",
        "x-csrf-token": ativa.csrfToken,
        cookie: "curciol_csrf=token-teste",
      },
    }),
  );
  expect(await ok.json()).toEqual({ nome: "Teste" });
});

it("uma rota pública recebe apenas o contexto de rastreio", async () => {
  const resolverSessao = vi.fn();
  const handler = rota(
    { permissao: null, publica: true, resolverSessao },
    async (ctx) => Object.keys(ctx).sort(),
  );
  const response = await handler(request());
  expect(await response.json()).toEqual(["agora", "requestId"]);
  expect(resolverSessao).not.toHaveBeenCalled();
});
