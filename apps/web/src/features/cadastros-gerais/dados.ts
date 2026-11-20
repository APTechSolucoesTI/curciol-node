import type { SecaoCadastro } from "@curciol/shared/cadastros-gerais";

export const urlCadastro = (secao: SecaoCadastro) =>
  "/api/cadastros-gerais/" + secao;
export const rotulos = {
  nome: "Nome",
  descricao: "Descrição",
  exigeRegistro: "Exige registro",
  pessoaId: "Pessoa",
  percentual: "Percentual",
  sigla: "Sigla",
  codigoIbge: "Código IBGE",
  estadoId: "Estado",
  cidadeId: "Cidade",
  cep: "CEP",
  rua: "Rua",
  bairro: "Bairro",
} as const;
export type Campo = keyof typeof rotulos;
export type Campos = Partial<Record<Campo, string | boolean>>;
export type Linha = Campos & {
  id: string;
  cidade?: string;
  uf?: string;
  criadoEm?: string;
  atualizadoEm?: string | null;
  referenciaNome?: string;
};
export const campos: Record<SecaoCadastro, readonly Campo[]> = {
  especialidades: ["descricao"],
  "tipos-de-profissional": ["nome", "exigeRegistro"],
  "classificacao-clientes": ["nome"],
  "classificacao-parte-contraria": ["nome"],
  parceiros: ["nome", "pessoaId", "percentual"],
  estados: ["nome", "sigla", "codigoIbge"],
  cidades: ["nome", "codigoIbge", "estadoId"],
  ceps: ["cep", "cidadeId", "rua", "bairro"],
};
