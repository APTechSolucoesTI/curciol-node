import type { ClientePublicacoes, Intimacao } from "./index.ts";

export function intimacaoFicticia(campos: Partial<Intimacao> = {}): Intimacao {
  return {
    jornal: {
      nomeJornal: "Diário fictício",
      dataTratamento: "2026-11-21T15:00:00",
      dataDisponibilizacao_Publicacao: "2026-11-21",
      termoReferenciaData: "Referência de teste",
    },
    numeroUnicoProcesso: "",
    textoPublicacao: "Texto fictício",
    titulo: "Intimação de teste",
    numeroPublicacao: "P-1",
    numeroArquivo: "A-1",
    cabecalho: "Cabeçalho",
    rodape: "Rodapé",
    codigoRelacionamento: "V-1",
    ...campos,
  };
}

export function criarFakePublicacoes(
  itens: readonly Intimacao[],
): ClientePublicacoes {
  return {
    async buscar() {
      return structuredClone([...itens]);
    },
  };
}
