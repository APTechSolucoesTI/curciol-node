import { formatarBR } from "@curciol/shared/datas";
import {
  formatarCepPessoa,
  formatarDocumentoPessoa,
} from "@curciol/shared/pessoas";

export type VarianteModeloDocumento = "pf" | "pj" | "pfrep" | "misto";

type NomePessoa = {
  nome: string;
  nomeCivil?: string | null;
  tratamento?: string | null;
};

export type EnderecoModeloDocumento = {
  rua?: string | null;
  numero?: string | null;
  complemento?: string | null;
  bairro?: string | null;
  cidade?: string | null;
  uf?: string | null;
  cep?: string | null;
};

export type PessoaModeloDocumento = NomePessoa & {
  tipo: "PF" | "PJ";
  dtNascimentoAbertura?: string | null;
  nacionalidade?: string | null;
  estadoCivil?: string | null;
  profissao?: string | null;
  rgIe?: string | null;
  orgaoEmissor?: string | null;
  cpfCnpj?: string | null;
  endereco?: EnderecoModeloDocumento | null;
};

type EntradaVariaveis = {
  variante: VarianteModeloDocumento;
  modo?: "unico" | "multi";
  indice?: number;
  cliente: PessoaModeloDocumento;
  representante?: PessoaModeloDocumento | null;
  profissional?: NomePessoa | null;
  nomeEscritorio: string;
  objeto?: string | null;
  informacoesPagamento?: string | null;
  autenticador?: string | null;
  dataValidade?: string | Date | null;
  atendimento?: { data?: string | Date | null } | null;
};

type CamposDocumento = Record<string, string>;

function nomeFormatado(pessoa?: NomePessoa | null): string {
  if (!pessoa) return "";
  const nome = pessoa.nomeCivil?.trim() || pessoa.nome.trim();
  const tratamento = pessoa.tratamento?.trim();
  return tratamento ? tratamento + " " + nome : nome;
}

function formatarRg(pessoa?: PessoaModeloDocumento | null): string {
  if (!pessoa?.rgIe) return "";
  if (pessoa.tipo === "PJ") return pessoa.rgIe;
  const rg = pessoa.rgIe.replace(/[^\dX]/giu, "").toUpperCase();
  return /^\d{8}[\dX]$/u.test(rg)
    ? rg.replace(/^(\d{2})(\d{3})(\d{3})([\dX])$/u, "$1.$2.$3-$4")
    : pessoa.rgIe;
}

function cadastroPessoa(pessoa?: PessoaModeloDocumento | null) {
  return {
    nacionalidade: pessoa?.nacionalidade ?? "",
    estado_civil: pessoa?.estadoCivil ?? "",
    profissao: pessoa?.profissao ?? "",
    rg: formatarRg(pessoa),
    orgao_emissor: pessoa?.orgaoEmissor ?? "",
    cpf: pessoa?.cpfCnpj ? formatarDocumentoPessoa(pessoa.cpfCnpj) : "",
    data_nascimento: pessoa?.dtNascimentoAbertura
      ? formatarBR(pessoa.dtNascimentoAbertura)
      : "",
  };
}

function enderecoFormatado(endereco?: EnderecoModeloDocumento | null) {
  return {
    rua: endereco?.rua ?? "",
    numero: endereco?.numero ? ", " + endereco.numero : "",
    complemento: endereco?.complemento ? " - " + endereco.complemento : "",
    bairro: endereco?.bairro ?? "",
    cidade: endereco?.cidade ?? "",
    uf: endereco?.uf ? "/" + endereco.uf : "",
    cep: endereco?.cep ? formatarCepPessoa(endereco.cep) : "",
  };
}

export function montarVariaveisDocumento(
  entrada: EntradaVariaveis,
): { raiz: CamposDocumento; clone: CamposDocumento | null } {
  const { cliente, variante } = entrada;
  const multi =
    (entrada.modo ?? (variante === "misto" ? "multi" : "unico")) === "multi";
  const indice = multi ? (entrada.indice ?? 1) : 1;
  if (!Number.isSafeInteger(indice) || indice < 1)
    throw new RangeError("Índice de cliente inválido.");
  const autenticador = entrada.autenticador ?? "";
  const cadastro = cadastroPessoa(cliente);
  const fisica = !multi || cliente.tipo === "PF";
  const juridica = !multi || cliente.tipo === "PJ";
  const semEndereco = !multi && !cliente.endereco;
  const textoComum = {
    objeto: entrada.objeto ?? "",
    informacoes_pagamento: entrada.informacoesPagamento ?? "",
  };
  const documento: CamposDocumento = {
    nome_cliente: nomeFormatado(cliente),
    nome_profissional: nomeFormatado(entrada.profissional),
    nome_escritorio: entrada.nomeEscritorio,
    informacoes_documento: autenticador,
    autenticador,
    data_vencimento: entrada.dataValidade
      ? "Data de validade: " + formatarBR(entrada.dataValidade)
      : "",
    data_nascimento: fisica ? cadastro.data_nascimento : "",
    data_abertura: juridica ? cadastro.data_nascimento : "",
    nacionalidade: fisica ? cadastro.nacionalidade : "",
    estado_civil: fisica ? cadastro.estado_civil : "",
    profissao: fisica ? cadastro.profissao : "",
    rg: fisica ? cadastro.rg : "",
    orgao_emissor: fisica ? cadastro.orgao_emissor : "",
    cpf: fisica ? cadastro.cpf : "",
    cnpj: juridica ? cadastro.cpf : "",
    ...(semEndereco ? {} : enderecoFormatado(cliente.endereco)),
  };

  const representante =
    variante !== "pf" && (variante !== "misto" || cliente.tipo === "PJ")
      ? entrada.representante
      : null;
  if (representante || multi) {
    const dados = {
      nome: nomeFormatado(representante),
      ...cadastroPessoa(representante),
      ...(multi || representante?.endereco
        ? enderecoFormatado(representante?.endereco)
        : {}),
    };
    for (const [nome, valor] of Object.entries(dados))
      documento[nome + "_representante"] = valor;
  }

  if (entrada.atendimento || multi) {
    // Os dois marcadores usam a data civil do atendimento nos templates legados.
    const data = entrada.atendimento?.data
      ? formatarBR(entrada.atendimento.data)
      : "";
    documento.data_atendimento = data;
    documento.inicio_atendimento = data;
  }
  if (multi) {
    documento.espaco = "\n\n";
    // O renderizador procuraria os valores no escopo pai se estas chaves faltassem.
    documento.objeto = "";
    documento.informacoes_pagamento = "";
  } else {
    Object.assign(documento, textoComum);
  }

  for (const [campo, valor] of Object.entries(documento))
    documento[campo + "#" + indice] = valor;

  return multi
    ? { raiz: textoComum, clone: documento }
    : { raiz: documento, clone: null };
}
