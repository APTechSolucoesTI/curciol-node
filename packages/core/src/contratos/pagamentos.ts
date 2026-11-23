import { numeroPorExtenso, valorPorExtenso } from "@curciol/documents/extenso";
import {
  adicionarMeses,
  dataPorExtenso,
  formatarBR,
} from "@curciol/shared/datas";
import { ErroNegocio } from "@curciol/shared/erros";
import { Money } from "@curciol/shared/money";
import {
  moedaFinanceira,
  normalizarVencimento,
  valorMonetario,
} from "../financeiro/conta.regras.ts";

export type EntradaPagamentoContrato = {
  id?: bigint;
  contratoOpcaoPagamentoId: bigint;
  valor?: string | null;
  dataPagamento?: string | null;
  contratoEventoId?: bigint | null;
  complementoIndexador?: string | null;
  unidadeIndexadorId?: bigint | null;
  contratoIndexadorId?: bigint | null;
  numeroParcelas?: number | null;
  descritivo?: string;
  regerarDescritivo?: boolean;
};

type OpcaoPagamento = {
  nome: string;
  recebeValor: boolean;
  recebeData: boolean;
  recebeEvento: boolean;
  recebeIndexador: boolean;
  descricao1: string;
  descricaon: string;
};

export function contratoInvalido(mensagem: string): never {
  throw new ErroNegocio("contrato_invalido", mensagem, 422);
}

function quantidadeDeParcelas(quantidade: number): number {
  if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > 2000)
    contratoInvalido("Informe de 1 a 2000 parcelas.");
  return quantidade;
}

export function normalizarPagamentoContrato(
  opcao: OpcaoPagamento,
  dados: Omit<EntradaPagamentoContrato, "contratoOpcaoPagamentoId">,
) {
  const numeroParcelas = quantidadeDeParcelas(dados.numeroParcelas ?? 1);
  const complemento = dados.complementoIndexador?.trim() || null;
  if (opcao.recebeValor && !dados.valor?.trim())
    contratoInvalido("O campo Valor é obrigatório.");
  if (opcao.recebeData && !dados.dataPagamento?.trim())
    contratoInvalido("O campo Data é obrigatório.");
  if (opcao.recebeEvento && !dados.contratoEventoId)
    contratoInvalido("O campo Evento é obrigatório.");
  if (opcao.recebeIndexador && !dados.contratoIndexadorId)
    contratoInvalido("O campo Indexador é obrigatório.");
  if (opcao.recebeIndexador && !complemento)
    contratoInvalido("O campo Complemento do indexador é obrigatório.");
  if (opcao.recebeIndexador && complemento && complemento.length > 255)
    contratoInvalido("O complemento do indexador excede 255 caracteres.");

  const valor =
    opcao.recebeValor && dados.valor ? moedaFinanceira(dados.valor) : null;
  if (valor && valor.compare("0") < 0)
    contratoInvalido("O valor do pagamento deve ser não negativo.");
  return {
    valor: valor && valorMonetario(valor),
    dataPagamento:
      opcao.recebeData && dados.dataPagamento
        ? normalizarVencimento(dados.dataPagamento.trim())
        : null,
    contratoEventoId: opcao.recebeEvento
      ? (dados.contratoEventoId ?? null)
      : null,
    complementoIndexador: opcao.recebeIndexador ? complemento : null,
    unidadeIndexadorId: opcao.recebeIndexador
      ? (dados.unidadeIndexadorId ?? null)
      : null,
    contratoIndexadorId: opcao.recebeIndexador
      ? (dados.contratoIndexadorId ?? null)
      : null,
    numeroParcelas,
  };
}

type ReferenciasPagamento = {
  evento?: string;
  indexador?: string;
  unidade?: { simbolo: string | null; extenso: string | null };
};

export function descreverPagamentoContrato(
  opcao: OpcaoPagamento,
  dados: ReturnType<typeof normalizarPagamentoContrato>,
  referencias: ReferenciasPagamento,
) {
  const complemento = dados.complementoIndexador ?? "";
  const numero = complemento.replace(",", ".");
  const parcelas = String(dados.numeroParcelas);
  const tags: Record<string, string> = {
    opcao_pagamento: opcao.nome,
    valor: dados.valor?.replace(".", ",") ?? "",
    valor_extenso: dados.valor ? valorPorExtenso(Money.of(dados.valor)) : "",
    data: dados.dataPagamento ? formatarBR(dados.dataPagamento) : "",
    data_extenso: dados.dataPagamento
      ? dataPorExtenso(dados.dataPagamento)
      : "",
    numero_parcelas: parcelas,
    numero_parcelas_extenso: numeroPorExtenso(parcelas, "female"),
    numero_indexador: complemento,
    numero_indexador_extenso: /^\d{1,15}(?:\.\d{1,8})?$/u.test(numero)
      ? numeroPorExtenso(numero)
      : "",
    unidade_indexador: referencias.unidade?.simbolo ?? "",
    unidade_indexador_extenso: referencias.unidade?.extenso ?? "",
    indexador: referencias.indexador ?? "",
    evento: referencias.evento ?? "",
  };
  const texto =
    dados.numeroParcelas === 1 ? opcao.descricao1 : opcao.descricaon;
  return texto.replace(/\[([a-z_]+)\]/gu, (literal: string, nome: string) =>
    Object.hasOwn(tags, nome) ? tags[nome] : literal,
  );
}

export function gerarParcelasContrato(
  total: Money,
  quantidade: number,
  primeiraData: string,
  solidario: boolean,
) {
  quantidadeDeParcelas(quantidade);
  const data = normalizarVencimento(primeiraData);
  if (total.compare("0") < 0)
    contratoInvalido("O valor do pagamento deve ser não negativo.");
  const valores = solidario
    ? total.dividirEmParcelas(quantidade, "ultima")
    : total.ratear(Array<string>(quantidade).fill("1"), "ultima");
  return valores.map((valor, indice) => ({
    valor: valorMonetario(valor),
    vencimento: adicionarMeses(data, indice),
  }));
}
