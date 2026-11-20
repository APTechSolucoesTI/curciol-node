import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { SessaoApi } from "@curciol/core/contexto";
import {
  auditoria,
  escritorio,
  escritorioIntegracao,
} from "@curciol/db/schema";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  criarEscritorio,
  garantirUsuarioTeste,
} from "../../../packages/db/test/fixtures";
import { dbTeste } from "../../../packages/db/test/setup";
import { criarApiEscritorios } from "../src/lib/api/escritorios";

const origem = "http://localhost";
const base = origem + "/api/escritorios";
const csrf = {
  origin: origem,
  "x-csrf-token": "token-teste",
  cookie: "curciol_csrf=token-teste",
};
const dados = {
  codigo: "unidade-nova",
  nome: "Escritório Novo",
  cnpj: "11.222.333/0001-81",
  telefone: "(19) 3123-4567",
  email: "novo@example.test",
  cep: "13010-001",
  cidadeId: "1",
  bairro: "Centro",
  endereco: "Rua de Teste",
  numero: "10",
  complemento: "",
  urlSistema: "https://escritorio.example.test",
  cronAvisoWhatsapp: "(19) 98879-0174",
};

beforeEach(() => vi.stubEnv("APP_URL", origem));
afterEach(() => vi.unstubAllEnvs());

async function sessao(...permissoes: string[]): Promise<SessaoApi> {
  await garantirUsuarioTeste(dbTeste, 1);
  const registro = await criarEscritorio(dbTeste);
  return {
    db: dbTeste,
    escritorioId: Number(registro.id),
    usuario: { id: 1, nome: "Teste", isAdmin: false, isSocio: false },
    permissoes: new Set(permissoes),
    csrfToken: "token-teste",
  };
}

const params = (id: string) => ({ params: Promise.resolve({ id }) });
function req(metodo = "GET", id = "", corpo?: object) {
  return new Request(base + (id && "/" + id), {
    method: metodo,
    headers: { ...csrf, "content-type": "application/json" },
    body: corpo && JSON.stringify(corpo),
  });
}

it("11/RN-INF-003: cadastro e busca do próprio escritório com acento, além de edição e inativação", async () => {
  const atual = await sessao(
    "escritorios:criar",
    "escritorios:ver",
    "escritorios:editar",
    "escritorios:excluir",
  );
  const api = criarApiEscritorios(async () => atual);
  const criado = await api.criar(req("POST", "", dados));
  expect(criado.status).toBe(201);
  const novo = await criado.json();
  expect(novo).toMatchObject({
    nome: dados.nome,
    cnpj: "11222333000181",
    cep: "13010001",
    cronAvisoWhatsapp: "5519988790174",
  });
  const [evento] = await dbTeste
    .select()
    .from(auditoria)
    .where(eq(auditoria.entidadeId, novo.id));
  expect(evento).toMatchObject({
    escritorioId: BigInt(novo.id),
    acao: "criar",
  });
  expect((await api.criar(req("POST", "", dados))).status).toBe(409);
  expect((await api.ler(req("GET", novo.id), params(novo.id))).status).toBe(
    404,
  );

  atual.escritorioId = Number(novo.id);
  expect(
    (await (await api.ler(req("GET", novo.id), params(novo.id))).json()).nome,
  ).toBe(dados.nome);
  const listagem = await (
    await api.listar(new Request(base + "?q=escritorio"))
  ).json();
  expect(listagem.itens).toMatchObject([{ id: novo.id }]);
  expect(listagem.acoes).toMatchObject({
    criar: true,
    editar: true,
    excluir: true,
  });
  const edicao = { ...dados, nome: "Escritório Atualizado" };
  expect(
    (await api.editar(req("PUT", novo.id, edicao), params(novo.id))).status,
  ).toBe(200);
  expect(
    (await api.inativar(req("DELETE", novo.id), params(novo.id))).status,
  ).toBe(204);
  expect((await api.ler(req("GET", novo.id), params(novo.id))).status).toBe(
    404,
  );
  expect((await (await api.listar(req())).json()).itens).toEqual([]);
  const [inativo] = await dbTeste
    .select()
    .from(escritorio)
    .where(eq(escritorio.id, BigInt(novo.id)));
  expect(inativo).toMatchObject({
    nome: edicao.nome,
    excluidoEm: expect.any(Date),
  });
});

it("rejeita CNPJ inválido e campos de integração em gravações básicas", async () => {
  const atual = await sessao("escritorios:criar");
  const api = criarApiEscritorios(async () => atual);
  const invalido = await api.criar(
    req("POST", "", { ...dados, cnpj: "11.222.333/0001-82" }),
  );
  expect(invalido.status).toBe(400);
  expect((await invalido.json()).erro.campos.cnpj).toBeDefined();
  expect(
    (
      await api.criar(
        req("POST", "", { ...dados, urlApchat: "https://mock.example.test" }),
      )
    ).status,
  ).toBe(400);
});

it("devolve erro de validação ao cadastrar ou trocar para cidade inexistente", async () => {
  const atual = await sessao("escritorios:criar", "escritorios:editar");
  const api = criarApiEscritorios(async () => atual);
  const registro = String(atual.escritorioId);
  const dadosInvalidos = { ...dados, cidadeId: "999999" };
  expect((await api.criar(req("POST", "", dadosInvalidos))).status).toBe(400);
  expect(
    (await api.editar(req("PUT", registro, dadosInvalidos), params(registro)))
      .status,
  ).toBe(400);
});

it("devolve apenas a situação das integrações do escritório ativo", async () => {
  const atual = await sessao("escritorios:ver");
  const outro = await criarEscritorio(dbTeste, { codigo: "outro-office" });
  await dbTeste.insert(escritorioIntegracao).values([
    {
      escritorioId: BigInt(atual.escritorioId),
      tipo: "apmail",
      segredoCifrado: Buffer.from("fixture-do-teste"),
      config: { host: "fixture-do-teste" },
    },
    {
      escritorioId: outro.id,
      tipo: "smtp",
      segredoCifrado: Buffer.from("fixture-do-teste"),
    },
  ]);
  const id = String(atual.escritorioId);
  const api = criarApiEscritorios(async () => atual);
  const resposta = await (await api.ler(req("GET", id), params(id))).text();
  expect(JSON.parse(resposta).integracoes).toEqual({
    apchat: false,
    apmail: true,
    smtp: false,
  });
  expect(resposta).not.toContain("fixture-do-teste");
});

it("protege as operações com 401 e 403 e devolve 404 para recursos de outro escritório", async () => {
  const atual = await sessao();
  const id = String((await criarEscritorio(dbTeste, { codigo: "externo" })).id);
  const acoes = [
    (api: ReturnType<typeof criarApiEscritorios>) => api.listar(req()),
    (api: ReturnType<typeof criarApiEscritorios>) =>
      api.criar(req("POST", "", dados)),
    (api: ReturnType<typeof criarApiEscritorios>) =>
      api.ler(req("GET", id), params(id)),
    (api: ReturnType<typeof criarApiEscritorios>) =>
      api.editar(req("PUT", id, dados), params(id)),
    (api: ReturnType<typeof criarApiEscritorios>) =>
      api.inativar(req("DELETE", id), params(id)),
    (api: ReturnType<typeof criarApiEscritorios>) =>
      api.enviarLogo(req("POST", id), params(id)),
    (api: ReturnType<typeof criarApiEscritorios>) =>
      api.baixarLogo(req("GET", id), params(id)),
  ];
  for (const executar of acoes) {
    expect((await executar(criarApiEscritorios())).status).toBe(401);
    expect(
      (await executar(criarApiEscritorios(async () => atual))).status,
    ).toBe(403);
  }
  atual.usuario.isAdmin = true;
  const admin = criarApiEscritorios(async () => atual);
  for (const executar of acoes.slice(2))
    expect((await executar(admin)).status).toBe(404);
});

it("anexa logo de imagem e baixa pelo vínculo do cadastro", async () => {
  const atual = await sessao("escritorios:ver", "escritorios:editar");
  const pastaTeste = resolve("../../.tooling/office-qa");
  await mkdir(pastaTeste, { recursive: true });
  const raiz = await mkdtemp(join(pastaTeste, "logo-"));
  vi.stubEnv("FILES_DIR", raiz);
  const api = criarApiEscritorios(async () => atual);
  const id = String(atual.escritorioId);
  const logo = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+8j1sAAAAASUVORK5CYII=",
    "base64",
  );
  function enviar(nome: string) {
    const form = new FormData();
    form.append("arquivo", new Blob([new Uint8Array(logo)]), nome);
    return api.enviarLogo(
      new Request(base + "/" + id + "/logo", {
        method: "POST",
        headers: csrf,
        body: form,
      }),
      params(id),
    );
  }
  try {
    expect((await enviar("logo.txt")).status).toBe(422);
    const enviado = await enviar("logo.png");
    expect(enviado.status).toBe(200);
    expect(await enviado.json()).toMatchObject({ temLogo: true });
    const download = await api.baixarLogo(req("GET", id), params(id));
    expect(download.status).toBe(200);
    expect(download.headers.get("content-type")).toBe("image/png");
    expect(Buffer.from(await download.arrayBuffer())).toEqual(logo);
  } finally {
    if (raiz.startsWith(join(pastaTeste, "logo-")))
      await rm(raiz, { recursive: true, force: true });
  }
});
