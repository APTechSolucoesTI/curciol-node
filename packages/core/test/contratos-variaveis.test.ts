import { describe, expect, it } from "vitest";
import { montarVariaveisDocumento } from "../src/contratos/variaveis.ts";

const representante = {
  tipo: "PF" as const,
  nome: "Representante de Teste",
  tratamento: "Sr.",
  dtNascimentoAbertura: "1984-04-09",
  nacionalidade: "Brasileira",
  estadoCivil: "Casado",
  profissao: "Bibliotecário",
  rgIe: "987654321",
  orgaoEmissor: "SSP/PR",
  cpfCnpj: "00000000099",
  endereco: {
    rua: "Rua do Representante",
    numero: "55",
    complemento: "Apto 1",
    bairro: "Bairro B",
    cidade: "Curitiba",
    uf: "PR",
    cep: "80000000",
  },
};
const cliente = {
  tipo: "PF" as const,
  nome: "Cliente de Teste",
  nomeCivil: "Nome Civil de Teste",
  tratamento: "Sra.",
  cpfCnpj: "00000000000",
  dtNascimentoAbertura: "2001-08-12",
  nacionalidade: "Brasileira",
  estadoCivil: "Solteira",
  profissao: "Arquiteta",
  rgIe: "12345678X",
  orgaoEmissor: "SSP/SP",
  endereco: {
    rua: "Rua do Cliente",
    numero: "24",
    complemento: "Sala 3",
    bairro: "Bairro A",
    cidade: "Campinas",
    uf: "SP",
    cep: "13000000",
  },
};
const contexto = {
  cliente,
  representante,
  profissional: { nome: "Profissional de Teste", tratamento: "Dra." },
  nomeEscritorio: "Escritório Fictício",
  objeto: "Prestação de serviços fictícios",
  informacoesPagamento: "5.1 Honorários fictícios",
  autenticador: "identificador-ficticio",
  dataValidade: "2026-12-31",
  atendimento: { data: new Date("2026-11-24T01:30:00.000Z") },
};

const esperado = {
  nome_cliente: "Sra. Nome Civil de Teste",
  nome_profissional: "Dra. Profissional de Teste",
  data_nascimento: "12/08/2001",
  data_abertura: "12/08/2001",
  nome_escritorio: "Escritório Fictício",
  nacionalidade: "Brasileira",
  estado_civil: "Solteira",
  profissao: "Arquiteta",
  rg: "12.345.678-X",
  orgao_emissor: "SSP/SP",
  cpf: "000.000.000-00",
  cnpj: "000.000.000-00",
  rua: "Rua do Cliente",
  bairro: "Bairro A",
  numero: ", 24",
  complemento: " - Sala 3",
  cidade: "Campinas",
  uf: "/SP",
  cep: "13000-000",
  nome_representante: "Sr. Representante de Teste",
  data_nascimento_representante: "09/04/1984",
  nacionalidade_representante: "Brasileira",
  estado_civil_representante: "Casado",
  profissao_representante: "Bibliotecário",
  rg_representante: "98.765.432-1",
  orgao_emissor_representante: "SSP/PR",
  cpf_representante: "000.000.000-99",
  rua_representante: "Rua do Representante",
  numero_representante: ", 55",
  complemento_representante: " - Apto 1",
  bairro_representante: "Bairro B",
  cidade_representante: "Curitiba",
  uf_representante: "/PR",
  cep_representante: "80000-000",
  objeto: "Prestação de serviços fictícios",
  informacoes_documento: "identificador-ficticio",
  autenticador: "identificador-ficticio",
  data_vencimento: "Data de validade: 31/12/2026",
  data_atendimento: "23/11/2026",
  inicio_atendimento: "23/11/2026",
  informacoes_pagamento: "5.1 Honorários fictícios",
};

describe("05/RN-DOC-022: variáveis por modelo", () => {
  it.each(Object.entries(esperado))(
    "preenche %s no modelo único e no alias #1",
    (nome, valor) => {
      const variaveis = montarVariaveisDocumento({
        ...contexto,
        variante: "pfrep",
      });
      expect(variaveis.raiz[nome]).toBe(valor);
      expect(variaveis.raiz[nome + "#1"]).toBe(valor);
    },
  );

  it("preserva variáveis de endereço e representação ausentes no modelo PF único", () => {
    const variaveis = montarVariaveisDocumento({
      ...contexto,
      variante: "pf",
      cliente: { ...cliente, endereco: null },
      representante: null,
      profissional: null,
      dataValidade: null,
    });
    expect(variaveis.raiz).not.toHaveProperty("rua");
    expect(variaveis.raiz).not.toHaveProperty("nome_representante");
    expect(variaveis.raiz).toMatchObject({
      nome_profissional: "",
      data_vencimento: "",
    });
  });

  const empresa = {
    ...cliente,
    tipo: "PJ" as const,
    nome: "Empresa Fictícia",
    nomeCivil: null,
    tratamento: null,
    cpfCnpj: "00000000000100",
    dtNascimentoAbertura: "2016-05-01",
    rgIe: "ISENTO",
  };

  it("usa o CNPJ formatado nos aliases e a abertura do modelo PJ único", () => {
    const variaveis = montarVariaveisDocumento({
      ...contexto,
      variante: "pj",
      cliente: empresa,
    });
    expect(variaveis.raiz).toMatchObject({
      nome_cliente: "Empresa Fictícia",
      cnpj: "00.000.000/0001-00",
      cpf: "00.000.000/0001-00",
      rg: "ISENTO",
      data_abertura: "01/05/2016",
      nome_representante: "Sr. Representante de Teste",
    });
  });

  it("limpa campos por tipo de pessoa e representa o espaço entre clientes no misto", () => {
    const pessoa = montarVariaveisDocumento({
      ...contexto,
      variante: "misto",
      cliente: { ...cliente, endereco: null },
    });
    const juridica = montarVariaveisDocumento({
      ...contexto,
      variante: "misto",
      cliente: empresa,
      indice: 2,
    });
    expect(pessoa.clone).toMatchObject({
      data_nascimento: "12/08/2001",
      cpf: "000.000.000-00",
      cnpj: "",
      data_abertura: "",
      nome_representante: "",
      rua: "",
      "espaco#1": "\n\n",
    });
    expect(juridica.clone).toMatchObject({
      nome_cliente: "Empresa Fictícia",
      cnpj: "00.000.000/0001-00",
      cpf: "",
      rg: "",
      data_abertura: "01/05/2016",
      data_nascimento: "",
      nacionalidade: "",
      nome_representante: "Sr. Representante de Teste",
      "nome_cliente#2": "Empresa Fictícia",
      espaco: "\n\n",
      "espaco#2": "\n\n",
    });
  });

  it("separa dados globais dos dois escopos de cliente do modelo misto", () => {
    const pf = montarVariaveisDocumento({ ...contexto, variante: "misto" });
    const pj = montarVariaveisDocumento({
      ...contexto,
      cliente: empresa,
      variante: "misto",
      indice: 2,
    });
    expect(pf.raiz).toEqual({
      objeto: contexto.objeto,
      informacoes_pagamento: contexto.informacoesPagamento,
    });
    expect(pj.raiz).toEqual(pf.raiz);
    expect(pf.clone).toMatchObject({
      nome_cliente: "Sra. Nome Civil de Teste",
      "nome_cliente#1": "Sra. Nome Civil de Teste",
    });
    expect(pj.clone).toMatchObject({
      nome_cliente: "Empresa Fictícia",
      "nome_cliente#2": "Empresa Fictícia",
    });
    expect(pj.clone).toMatchObject({ objeto: "", informacoes_pagamento: "" });
  });
});
