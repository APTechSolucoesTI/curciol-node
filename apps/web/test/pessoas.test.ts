import { expect, it, vi } from "vitest";
import {
  criarEscritorio,
  garantirUsuarioTeste,
} from "../../../packages/db/test/fixtures";
import { dbTeste } from "../../../packages/db/test/setup";
import type { SessaoApi } from "@curciol/core/contexto";
import { criarApiPessoas } from "../src/lib/api/pessoas";

const origem = "http://localhost";
const base = origem + "/api/pessoas/clientes";
const csrf = {
  origin: origem,
  "x-csrf-token": "csrf-teste",
  cookie: "curciol_csrf=csrf-teste",
};
const corpo = {
  nome: "Cliente de teste",
  tipo: "PF",
  cpfCnpj: "111.444.777-35",
  telefone: "19998765432",
};

async function sessao(codigo: string, ...acoes: string[]): Promise<SessaoApi> {
  const unidade = await criarEscritorio(dbTeste, { codigo });
  await garantirUsuarioTeste(dbTeste, 1);
  return {
    db: dbTeste,
    escritorioId: Number(unidade.id),
    usuario: { id: 1, nome: "Operador", isAdmin: false, isSocio: false },
    permissoes: new Set(acoes),
    csrfToken: "csrf-teste",
  };
}

const params = (id?: string, papel = "clientes") => ({
  params: Promise.resolve({ papel, id }),
});
const req = (method = "GET", sufixo = "", payload?: object) =>
  new Request(base + sufixo, {
    method,
    headers: { ...csrf, "content-type": "application/json" },
    body: payload && JSON.stringify(payload),
  });

it("13/RN-SEG-001: protege a API de pessoas e devolve 404 para o cadastro de outro escritório", async () => {
  vi.stubEnv("APP_URL", origem);
  try {
    const acoes = ["ver", "criar", "editar", "excluir"].map(
      (acao) => "pessoas.clientes:" + acao,
    );
    const local = await sessao("local", ...acoes);
    const outro = await sessao("outro", ...acoes);
    const fake = {
      consultarCep: async () => null,
      consultarCnpj: async () => null,
    };
    let atual: SessaoApi | null = outro;
    const api = criarApiPessoas(async () => atual, fake);
    const criacao = await api.criar(req("POST", "", corpo), params());
    expect(criacao.status).toBe(201);
    const { pessoaId } = await criacao.json();
    const recurso = params(pessoaId);
    const caminhos = [
      () => api.listar(req(), params()),
      () => api.criar(req("POST", "", corpo), params()),
      () => api.ler(req(), recurso),
      () => api.editar(req("PUT", "", corpo), recurso),
      () => api.inativar(req("DELETE"), recurso),
      () => api.adicionar(req("POST"), recurso),
      () => api.opcoes(req(), params()),
      () =>
        api.consultar(
          req("POST", "", { tipo: "cep", valor: "13010001", id: pessoaId }),
          params(),
        ),
      () => api.baixarArquivo(req("GET", "?tipo=foto"), recurso),
      () => api.enviarArquivo(req("POST", "?tipo=foto"), recurso),
    ];
    atual = null;
    for (const executar of caminhos)
      expect((await executar()).status).toBe(401);
    atual = { ...local, permissoes: new Set() };
    for (const executar of caminhos)
      expect((await executar()).status).toBe(403);
    atual = local;
    for (const executar of [
      caminhos[2],
      caminhos[3],
      caminhos[4],
      caminhos[5],
      caminhos[7],
      caminhos[8],
      caminhos[9],
    ])
      expect((await executar()).status).toBe(404);
    const lista = await api.listar(req(), params());
    expect(await lista.json()).toMatchObject({ itens: [], total: 0 });
    expect(
      (await api.listar(req(), params(undefined, "desconhecido"))).status,
    ).toBe(404);
  } finally {
    vi.unstubAllEnvs();
  }
});

it("01/RN-PES-007 e 01/RN-PES-028: lista por busca e distingue o cadastro já existente no papel", async () => {
  vi.stubEnv("APP_URL", origem);
  try {
    const atual = await sessao(
      "local",
      "pessoas.clientes:ver",
      "pessoas.clientes:criar",
    );
    const api = criarApiPessoas(async () => atual);
    expect((await api.criar(req("POST", "", corpo), params())).status).toBe(
      201,
    );
    const repetido = await api.criar(req("POST", "", corpo), params());
    expect(repetido.status).toBe(200);
    const resultado = await repetido.json();
    expect(resultado).toMatchObject({ conflito: "cpf", jaTemPapel: true });
    const resposta = await api.listar(
      req("GET", "?telefone=19998765432&sort=nome&dir=asc"),
      params(),
    );
    expect(await resposta.json()).toMatchObject({
      itens: [{ id: resultado.pessoaId, nome: "CLIENTE DE TESTE", tipo: "PF" }],
      total: 1,
    });
  } finally {
    vi.unstubAllEnvs();
  }
});
