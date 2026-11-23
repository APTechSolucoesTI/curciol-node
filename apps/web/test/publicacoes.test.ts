import { jobExecucao } from "@curciol/db/schema";
import type { SessaoApi } from "@curciol/core/contexto";
import { expect, it, vi } from "vitest";
import { criarEscritorio } from "../../../packages/db/test/fixtures";
import { dbTeste } from "../../../packages/db/test/setup";
import { criarApiSincronizacao } from "../src/lib/api/publicacoes";

it("13/RN-SEG-001 13/RN-SEG-006: autentica a sincronização, exige CSRF e limita o estado ao escritório", async () => {
  const a = await criarEscritorio(dbTeste, { codigo: "api-pub-a" });
  const b = await criarEscritorio(dbTeste, { codigo: "api-pub-b" });
  await dbTeste
    .insert(jobExecucao)
    .values({ escritorioId: b.id, job: "publicacoes.hoje" });
  const sessoes = vi.fn<() => Promise<SessaoApi | null>>(async () => null);
  const api = criarApiSincronizacao(sessoes);
  const origem = "http://localhost";
  const requisicao = (metodo: "GET" | "POST", csrf = true, campos = {}) =>
    new Request(
      origem +
        (metodo === "GET"
          ? "/api/publicacoes/sincronizacao"
          : "/api/publicacoes/sincronizar"),
      {
        method: metodo,
        headers: {
          origin: origem,
          ...(csrf
            ? { cookie: "curciol_csrf=teste", "x-csrf-token": "teste" }
            : {}),
        },
        body:
          metodo === "POST"
            ? JSON.stringify({ de: "2026-11-21", ate: "2026-11-21", ...campos })
            : undefined,
      },
    );
  const sessao: SessaoApi = {
    db: dbTeste,
    escritorioId: Number(a.id),
    permissoes: new Set(),
    csrfToken: "teste",
    usuario: { id: 1, nome: "Operador", isAdmin: false, isSocio: false },
  };
  vi.stubEnv("APP_URL", origem);
  try {
    for (const metodo of ["GET", "POST"] as const) {
      sessoes.mockResolvedValue(null);
      expect((await api[metodo](requisicao(metodo))).status).toBe(401);
      sessoes.mockResolvedValue(sessao);
      expect((await api[metodo](requisicao(metodo))).status).toBe(403);
      sessoes.mockResolvedValue({
        ...sessao,
        escritorioId: 99999,
        permissoes: new Set(["publicacoes:ver", "publicacoes:sincronizar"]),
      });
      expect((await api[metodo](requisicao(metodo))).status).toBe(404);
    }
    sessoes.mockResolvedValue({
      ...sessao,
      permissoes: new Set(["publicacoes:ver", "publicacoes:sincronizar"]),
    });
    expect(await (await api.GET(requisicao("GET"))).json()).toEqual({
      emAndamento: false,
    });
    expect((await api.POST(requisicao("POST", false))).status).toBe(403);
    expect(
      (
        await api.POST(
          requisicao("POST", true, { escritorioId: b.id.toString() }),
        )
      ).status,
    ).toBe(400);
    const conexao = await dbTeste.$client.reserve();
    try {
      await conexao`select pg_advisory_lock(hashtextextended('publicacoes.sincronizar', 0))`;
      const resposta = await api.POST(requisicao("POST"));
      expect(resposta.status).toBe(409);
      expect(await resposta.json()).toEqual({
        erro: {
          codigo: "sincronizacao_em_andamento",
          mensagem: "Sincronização em andamento, aguarde",
        },
      });
    } finally {
      await conexao`select pg_advisory_unlock(hashtextextended('publicacoes.sincronizar', 0))`;
      conexao.release();
    }
    expect((await api.POST(requisicao("POST"))).status).toBe(200);
  } finally {
    vi.unstubAllEnvs();
  }
});
