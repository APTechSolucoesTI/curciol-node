import { cepCache, cidade, estado } from "@curciol/db/schema";
import { eq } from "drizzle-orm";
import { expect, it, vi } from "vitest";
import { dbTeste } from "../../db/test/setup.ts";
import {
  criarBrasilApiFake,
  criarBrasilApiHttp,
} from "@curciol/integrations/brasilapi";
import {
  consultarCepCadastro,
  consultarCnpjCadastro,
} from "../src/pessoas/cadastro-externo.service.ts";

const cep = "13010001";
const endereco = {
  cep,
  codigoIbge: "3509502",
  cidade: "Campinas",
  uf: "SP",
  rua: "Rua de Teste",
  bairro: "Centro",
};

it("01/RN-PES-050: consulta o cache antes do provedor e valida os oito dígitos", async () => {
  await dbTeste.insert(cepCache).values(endereco);
  const api = criarBrasilApiFake();
  const consulta = vi.spyOn(api, "consultarCep");
  await expect(
    consultarCepCadastro(dbTeste, api, "13010-001"),
  ).resolves.toMatchObject(endereco);
  await expect(
    consultarCepCadastro(dbTeste, api, "13010"),
  ).rejects.toMatchObject({ codigo: "cep_invalido" });
  expect(consulta).not.toHaveBeenCalled();
});

it("01/RN-PES-050: cria estado, cidade e cache uma vez para consultas concorrentes", async () => {
  const api = criarBrasilApiFake({ ceps: { [cep]: endereco } });
  const resultados = await Promise.all([
    consultarCepCadastro(dbTeste, api, cep),
    consultarCepCadastro(dbTeste, api, cep),
  ]);
  expect(resultados[0]).toEqual(resultados[1]);
  expect(resultados[0]).toMatchObject({ cidadeId: expect.any(BigInt) });
  expect(
    await dbTeste.select().from(estado).where(eq(estado.codigoIbge, "35")),
  ).toMatchObject([{ nome: "São Paulo", sigla: "SP" }]);
  expect(
    await dbTeste.select().from(cidade).where(eq(cidade.codigoIbge, "3509502")),
  ).toMatchObject([{ id: resultados[0]?.cidadeId, nome: "Campinas" }]);
  const consulta = vi.spyOn(api, "consultarCep");
  await expect(consultarCepCadastro(dbTeste, api, cep)).resolves.toEqual(
    resultados[0],
  );
  expect(consulta).not.toHaveBeenCalled();
});

it("01/RN-PES-050: o CEP brasileiro usa o Maranhão quando a sigla também identifica Massachusetts", async () => {
  await dbTeste
    .insert(estado)
    .values({ sigla: "MA", nome: "Massachusetts", exterior: true });
  const local = {
    ...endereco,
    codigoIbge: "2111300",
    cidade: "São Luís",
    uf: "MA",
  };
  const resultado = await consultarCepCadastro(
    dbTeste,
    criarBrasilApiFake({ ceps: { [cep]: local } }),
    cep,
  );
  expect(resultado).toMatchObject({ cidadeId: expect.any(BigInt) });
  const ufs = await dbTeste
    .select({ id: cidade.id, nome: estado.nome })
    .from(cidade)
    .innerJoin(estado, eq(estado.id, cidade.estadoId))
    .where(eq(cidade.codigoIbge, local.codigoIbge));
  expect(ufs).toEqual([{ id: resultado?.cidadeId, nome: "Maranhão" }]);
});

it("01/RN-PES-050: resposta fora do ar, inválida ou excessiva retorna null sem alterar o cache", async () => {
  for (const transporte of [
    vi.fn(async () => {
      throw new TypeError("indisponível");
    }),
    vi.fn(async () => new Response("erro", { status: 503 })),
    vi.fn(async () => Response.json({ cep, ibge: "não é código" })),
    vi.fn(async () => Response.json({ dados: "a".repeat(300000) })),
  ]) {
    await expect(
      consultarCepCadastro(dbTeste, criarBrasilApiHttp(transporte), cep),
    ).resolves.toBeNull();
  }
  expect(await dbTeste.select().from(cepCache)).toEqual([]);
});

it("normaliza o CNPJ e combina a razão social e o telefone com a cidade do CEP", async () => {
  const cnpj = "11222333000181";
  const transporte = vi.fn(async (url: string) =>
    url.includes("/cnpj/")
      ? Response.json({
          cnpj,
          razao_social: "EMPRESA TESTE",
          ddd_telefone_1: "1932345678",
          cep,
          uf: "SP",
          municipio: "CAMPINAS",
          logradouro: "Rua de Teste",
          bairro: "Centro",
          numero: "100",
        })
      : Response.json({
          cep: "13010-001",
          localidade: "Campinas",
          uf: "SP",
          ibge: "3509502",
          logradouro: "Rua de Teste",
          bairro: "Centro",
        }),
  );
  const api = criarBrasilApiHttp(transporte);
  await expect(
    consultarCnpjCadastro(dbTeste, api, "11.222.333/0001-81"),
  ).resolves.toMatchObject({
    cnpj,
    nome: "EMPRESA TESTE",
    telefone: "1932345678",
    endereco: { cidadeId: expect.any(BigInt), cep, numero: "100" },
  });
  expect(transporte.mock.calls.map(([url]) => url)).toEqual([
    "https://brasilapi.com.br/api/cnpj/v1/" + cnpj,
    "https://viacep.com.br/ws/" + cep + "/json/",
  ]);
  await expect(
    consultarCnpjCadastro(dbTeste, criarBrasilApiFake(), cnpj),
  ).resolves.toBeNull();
});

it("01/RN-PES-050: distingue CEP inexistente de indisponibilidade e mantém o CNPJ utilizável", async () => {
  const cnpj = "11222333000181";
  const api = criarBrasilApiHttp(async (url) =>
    url.includes("/cnpj/")
      ? Response.json({ cnpj, razao_social: "EMPRESA TESTE", cep })
      : Response.json({ erro: true }),
  );
  await expect(consultarCepCadastro(dbTeste, api, cep)).rejects.toMatchObject({
    codigo: "cep_nao_encontrado",
    message: "CEP não encontrado.",
  });
  await expect(
    consultarCnpjCadastro(dbTeste, api, cnpj),
  ).resolves.toMatchObject({
    cnpj,
    endereco: { cep, cidadeId: null },
  });
});
