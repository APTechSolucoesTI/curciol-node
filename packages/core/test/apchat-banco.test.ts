import { expect, it } from "vitest";
import {
  ApchatBancoFake,
  ApchatBancoPostgres,
  type ApchatBanco,
  type ExecutarLeituraApchat,
  type OperacaoBancoApchat,
  type ValorConsultaApchat,
} from "@curciol/integrations/apchat";

const integracaoId = "b8b1611f-e0e5-4007-b790-fd53b2e09710";
const numeros = ["5500000000000", "5500000000001"];

function capturar(integracaoAtiva: boolean) {
  const chamadas: {
    operacao: OperacaoBancoApchat;
    sql: string;
    parametros: readonly ValorConsultaApchat[];
  }[] = [];
  const executar: ExecutarLeituraApchat = (operacao) =>
    operacao(async (nome, sql, parametros = []) => {
      chamadas.push({ operacao: nome, sql, parametros });
      if (nome === "integracaoDaEmpresa") return [{ ativa: integracaoAtiva }];
      if (nome === "contatosPorNumeros")
        return [{ id: 17, number: numeros[0], name: "Contato fictício" }];
      if (nome === "ultimoTicket") return [{ id: 93 }];
      return [];
    });
  return { chamadas, executar };
}

it("bloqueia leituras quando a integração não pertence ao banco consultado", async () => {
  const { chamadas, executar } = capturar(false);
  const banco: ApchatBanco = new ApchatBancoPostgres({
    integracaoId,
    executar,
  });
  await expect(banco.contatosPorNumeros(numeros)).rejects.toThrow(/empresa/i);
  expect(chamadas).toEqual([
    expect.objectContaining({
      operacao: "integracaoDaEmpresa",
      parametros: [integracaoId],
      sql: expect.stringContaining("curciol.f_integracao"),
    }),
  ]);
});

it("usa as funções de leitura com parâmetros e confere a empresa antes da consulta", async () => {
  const { chamadas, executar } = capturar(true);
  const banco: ApchatBanco = new ApchatBancoPostgres({
    integracaoId,
    executar,
  });
  expect(await banco.contatosPorNumeros(numeros)).toMatchObject([
    { id: 17, number: numeros[0] },
  ]);
  expect(await banco.ultimoTicket(numeros, 14)).toBe(93);
  expect(chamadas.map(({ operacao }) => operacao)).toEqual([
    "integracaoDaEmpresa",
    "contatosPorNumeros",
    "integracaoDaEmpresa",
    "ultimoTicket",
  ]);
  expect(chamadas[1]).toMatchObject({
    parametros: [numeros],
    sql: expect.stringContaining("curciol.f_contatos"),
  });
  expect(chamadas[3]).toMatchObject({
    parametros: [numeros, 14],
    sql: expect.stringContaining("curciol.f_tickets"),
  });
});

it("o banco fake expõe o mesmo contrato e permite programar dados fictícios", async () => {
  const fake = new ApchatBancoFake();
  const banco: ApchatBanco = fake;
  fake.programar("conversaDepois", [
    {
      id: "mensagem-17",
      body: "Sim",
      fromMe: false,
      createdAt: "2026-11-25T13:03:00Z",
    },
  ]);
  expect(
    await banco.conversaDepois(numeros, "2026-11-25T13:00:00Z", 12),
  ).toEqual([
    {
      id: "mensagem-17",
      body: "Sim",
      fromMe: false,
      createdAt: "2026-11-25T13:03:00Z",
    },
  ]);
  expect(fake.consultas.at(-1)).toMatchObject({
    operacao: "conversaDepois",
    parametros: [numeros, "2026-11-25T13:00:00Z", 12],
  });
});

it("08/RN-WA-009: pesquisa as duas variantes de celular e ignora consultas vazias", async () => {
  const { chamadas, executar } = capturar(true);
  const banco = new ApchatBancoPostgres({ integracaoId, executar });
  await expect(banco.contatosPorNumeros([])).resolves.toEqual([]);
  await expect(banco.ultimoTicket([], 14)).resolves.toBeNull();
  expect(chamadas).toHaveLength(0);
  await banco.contatosPorNumeros([
    "5519998765432",
    "551998765432",
    "551933334444",
  ]);
  expect(chamadas.at(-1)?.parametros).toEqual([
    ["5519998765432", "551998765432", "551933334444"],
  ]);
  await banco.contatosPorNumeros(["551998765432"]);
  expect(chamadas.at(-1)?.parametros).toEqual([
    ["551998765432", "5519998765432"],
  ]);
});
