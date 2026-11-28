import type { SessaoApi } from "@curciol/core/contexto";
import { hashSenha } from "@curciol/core/acesso";
import { portalAcesso } from "@curciol/db/schema";
import { afterEach, expect, it, vi } from "vitest";
import {
  criarCliente,
  criarEscritorio,
} from "../../../packages/db/test/fixtures";
import { dbTeste } from "../../../packages/db/test/setup";
import {
  criarApiAcessoPortal,
  criarEnvioAcessoPortal,
} from "../src/lib/api/portal-acesso";

const url = "http://127.0.0.1:3102";

function post(acao: string, dados: object, origem = url, cookie = "") {
  return new Request(url + "/api/" + acao, {
    method: "POST",
    body: JSON.stringify(dados),
    headers: { "content-type": "application/json", origin: origem, cookie },
  });
}

afterEach(() => vi.unstubAllEnvs());

it("11/RN-POR-004 13/RN-SEG-006: usa cookie separado e exige origem válida nas ações do portal", async () => {
  vi.stubEnv("APP_URL", url);
  const { id: escritorioId, codigo } = await criarEscritorio(dbTeste);
  const { id: pessoaId } = await criarCliente(dbTeste, escritorioId, {
    cpfCnpj: "52998224725",
  });
  const senha = "frase sintética para portal";
  await dbTeste.insert(portalAcesso).values({
    escritorioId,
    pessoaId,
    login: "52998224725",
    senhaHash: await hashSenha(senha),
    senhaAlgoritmo: "argon2id",
  });
  const api = criarApiAcessoPortal(() => dbTeste);
  const dados = { escritorio: codigo, documento: "529.982.247-25", senha };
  expect(
    (
      await api.entrar(
        post("portal/acesso/login", dados, "http://localhost:3000"),
      )
    ).status,
  ).toBe(403);
  expect(
    (
      await api.entrar(
        post("portal/acesso/login", { ...dados, escritorio: "inexistente" }),
      )
    ).status,
  ).toBe(401);
  const resposta = await api.entrar(post("portal/acesso/login", dados));
  expect(resposta.status).toBe(204);
  const [cookie, csrf] = resposta.headers.getSetCookie();
  expect(cookie).toMatch(
    /^portal_sid=[\w-]{43}; Path=\/; Secure; SameSite=Lax; HttpOnly/,
  );
  expect(csrf).toMatch(/^portal_csrf=[\w-]{43}; Path=\/; Secure; SameSite=Lax/);
  const navegador = cookie.split(";")[0] + "; " + csrf.split(";")[0];
  expect((await api.sair(post("portal/acesso/logout", {}))).status).toBe(401);
  expect(
    (
      await api.sair(
        post("portal/acesso/logout", {}, "http://localhost:3000", navegador),
      )
    ).status,
  ).toBe(403);
  expect(
    (await api.sair(post("portal/acesso/logout", {}, url, navegador))).status,
  ).toBe(403);
  const sair = post("portal/acesso/logout", {}, url, navegador);
  sair.headers.set(
    "x-csrf-token",
    csrf.split(";")[0].slice("portal_csrf=".length),
  );
  expect((await api.sair(sair)).status).toBe(204);
  const recuperacao = await api.solicitar(
    post("portal/acesso/recuperar", {
      escritorio: codigo,
      documento: "11144477735",
    }),
  );
  expect(recuperacao.status).toBe(202);
});

it("13/RN-SEG-001: protege com sessão, ação de programa e escritório o envio de acesso pelo cadastro", async () => {
  vi.stubEnv("APP_URL", url);
  const escritorio = await criarEscritorio(dbTeste, {
    codigo: "portal-equipe",
  });
  const outro = await criarEscritorio(dbTeste, { codigo: "portal-outro" });
  const cliente = await criarCliente(dbTeste, outro.id);
  const ativa: SessaoApi = {
    db: dbTeste,
    escritorioId: Number(escritorio.id),
    csrfToken: "equipe-teste",
    usuario: { id: 1, nome: "Operador", isAdmin: false, isSocio: false },
    permissoes: new Set(),
  };
  const destino = "pessoas/clientes/" + cliente.id + "/acesso-portal";
  const recursos = { params: Promise.resolve({ id: String(cliente.id) }) };
  const request = () => {
    const req = post(destino, {}, url, "curciol_csrf=equipe-teste");
    req.headers.set("x-csrf-token", "equipe-teste");
    return req;
  };
  expect(
    (await criarEnvioAcessoPortal(async () => null)(request(), recursos))
      .status,
  ).toBe(401);
  const enviar = criarEnvioAcessoPortal(async () => ativa);
  expect((await enviar(request(), recursos)).status).toBe(403);
  ativa.permissoes.add("pessoas.clientes:enviar-acesso-portal");
  expect((await enviar(request(), recursos)).status).toBe(404);
});
