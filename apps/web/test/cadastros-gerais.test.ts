import { expect, it, vi } from "vitest";
import type { SessaoApi } from "@curciol/core/contexto";
import { consultarCepCadastro } from "@curciol/core/pessoas";
import { criarBrasilApiFake } from "@curciol/integrations/brasilapi";
import {
  criarEscritorio,
  garantirUsuarioTeste,
} from "../../../packages/db/test/fixtures";
import { dbTeste } from "../../../packages/db/test/setup";
import { criarApiCadastrosGerais } from "../src/lib/api/cadastros-gerais";

const origem = "http://localhost";
const csrf = {
  origin: origem,
  "x-csrf-token": "csrf-teste",
  cookie: "curciol_csrf=csrf-teste",
};
const req = (metodo = "GET", corpo?: object) =>
  new Request(origem + "/api/cadastros-gerais", {
    method: metodo,
    headers: { ...csrf, "content-type": "application/json" },
    body: corpo && JSON.stringify(corpo),
  });
const params = (secao: string, id?: string) => ({
  params: Promise.resolve({ secao, id }),
});

async function sessao(codigo: string, isAdmin = false): Promise<SessaoApi> {
  const unidade = await criarEscritorio(dbTeste, { codigo });
  await garantirUsuarioTeste(dbTeste, 1);
  return {
    db: dbTeste,
    escritorioId: Number(unidade.id),
    usuario: { id: 1, nome: "Operador", isAdmin, isSocio: false },
    permissoes: new Set(),
    csrfToken: "csrf-teste",
  };
}

it("13/RN-SEG-001: protege os catálogos e isola os registros locais", async () => {
  vi.stubEnv("APP_URL", origem);
  try {
    const local = await sessao("config-local", true);
    const outro = await sessao("config-outro", true);
    let atual: SessaoApi | null = outro;
    const api = criarApiCadastrosGerais(async () => atual);
    const dados = { secao: "especialidades", descricao: "Direito Civil" };
    const externo = await api.criar(
      req("POST", dados),
      params("especialidades"),
    );
    expect(externo.status).toBe(201);
    const { id } = await externo.json();
    const recurso = params("especialidades", id);
    const chamadas = [
      () => api.listar(req(), params("especialidades")),
      () => api.criar(req("POST", dados), params("especialidades")),
      () => api.ler(req(), recurso),
      () => api.editar(req("PUT", dados), recurso),
      () => api.inativar(req("DELETE"), recurso),
      () => api.opcoes(req(), params("parceiros")),
    ];
    atual = null;
    for (const chamar of chamadas) expect((await chamar()).status).toBe(401);
    atual = { ...local, usuario: { ...local.usuario, isAdmin: false } };
    for (const chamar of chamadas) expect((await chamar()).status).toBe(403);
    atual = local;
    for (const chamar of chamadas.slice(2, 5))
      expect((await chamar()).status).toBe(404);
    expect(await (await chamadas[0]()).json()).toMatchObject({
      itens: [],
      total: 0,
    });
  } finally {
    vi.unstubAllEnvs();
  }
});

it("cadastra os oito tipos, aplica exige registro e vincula CEP à cidade", async () => {
  vi.stubEnv("APP_URL", origem);
  try {
    const atual = await sessao("config", true);
    const api = criarApiCadastrosGerais(async () => atual);
    const criar = async (
      dados: { secao: string } & Record<string, unknown>,
    ) => {
      const resposta = await api.criar(req("POST", dados), params(dados.secao));
      expect(resposta.status).toBe(201);
      return resposta.json();
    };
    await criar({ secao: "especialidades", descricao: "Direito Civil" });
    const tipo = await criar({
      secao: "tipos-de-profissional",
      nome: "Advogado",
      exigeRegistro: true,
    });
    expect(tipo.exigeRegistro).toBe(true);
    await criar({ secao: "classificacao-clientes", nome: "Servidor público" });
    await criar({
      secao: "classificacao-parte-contraria",
      nome: "Órgão público",
    });
    const parceiro = await criar({
      secao: "parceiros",
      nome: "Parceiro local",
      percentual: "12.34567890",
    });
    expect(parceiro.percentual).toBe("12.34567890");
    const estado = await criar({
      secao: "estados",
      nome: "Paraná",
      sigla: "PR",
      codigoIbge: "41",
    });
    const cidade = await criar({
      secao: "cidades",
      nome: "Curitiba",
      estadoId: estado.id,
      codigoIbge: "4106902",
    });
    const cep = await criar({
      secao: "ceps",
      cep: "80010-000",
      cidadeId: cidade.id,
      rua: "Rua de teste",
    });
    expect(cep).toMatchObject({
      cep: "80010000",
      codigoIbge: "4106902",
      uf: "PR",
    });
    const inativada = await api.inativar(
      req("DELETE"),
      params("cidades", cidade.id),
    );
    expect(await inativada.json()).toMatchObject({ usos: ["CEPs"] });
    await expect(
      consultarCepCadastro(dbTeste, criarBrasilApiFake(), cep.cep),
    ).resolves.toMatchObject({ cidadeId: null, rua: "Rua de teste" });
    expect(
      (await api.inativar(req("DELETE"), params("ceps", cep.id))).status,
    ).toBe(200);
    expect((await api.ler(req(), params("ceps", cep.id))).status).toBe(404);
    expect(
      (
        await api.inativar(
          req("DELETE"),
          params("tipos-de-profissional", tipo.id),
        )
      ).status,
    ).toBe(200);
    expect(
      (await api.ler(req(), params("tipos-de-profissional", tipo.id))).status,
    ).toBe(404);
  } finally {
    vi.unstubAllEnvs();
  }
});
