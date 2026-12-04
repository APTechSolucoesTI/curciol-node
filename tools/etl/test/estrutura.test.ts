import { describe, expect, it } from "vitest";
import { interpretarComando } from "../src/comando.ts";
import { etapas, selecionarEtapas } from "../src/etapas/index.ts";
import { mapas, mapearLookup } from "../src/mapas/index.ts";

describe("estrutura do ETL", () => {
  it("aceita os comandos do plano e recusa parâmetros extras", () => {
    expect(interpretarComando(["run"])).toEqual({ acao: "run" });
    expect(interpretarComando(["run", "--etapa", "pessoas"])).toEqual({
      acao: "run",
      etapa: "pessoas",
    });
    expect(interpretarComando(["quarentena"])).toEqual({ acao: "quarentena" });
    expect(interpretarComando(["conferir"])).toEqual({ acao: "conferir" });
    expect(() => interpretarComando(["conferir", "--etapa", "01"])).toThrow();
    expect(() => interpretarComando(["run", "--etapa"])).toThrow();
  });

  it("segue a ordem do relatório 12 §7 e aceita selecionar uma etapa por número ou nome", () => {
    expect(etapas.map(({ nome }) => nome)).toEqual([
      "lookups",
      "escritorio-usuarios",
      "pessoas",
      "processos-publicacoes",
      "contratos",
      "agenda-atendimento",
      "financeiro",
      "levantamentos",
      "comunicacao",
      "tarefas",
      "arquivos",
    ]);
    expect(selecionarEtapas()).toEqual(etapas);
    expect(selecionarEtapas("03")).toEqual(selecionarEtapas("pessoas"));
    expect(() => selecionarEtapas("inexistente")).toThrow("Etapa desconhecida");
  });

  it("importa tipos de processo antes dos catálogos que os referenciam", () => {
    const tabelas = selecionarEtapas("04")[0].tabelas ?? [];
    const tipo = tabelas.indexOf("tipo_processo");
    expect(tipo).toBeGreaterThanOrEqual(0);
    expect(tabelas.indexOf("envolvimento")).toBeGreaterThan(tipo);
    expect(tabelas.indexOf("status_processual")).toBeGreaterThan(tipo);
  });

  it("recusa ID sem mapa e ID conhecido com significado divergente", () => {
    expect(mapearLookup("tipo_conta", 1n, " Receber ", mapas.tipo_conta)).toBe(
      "receber",
    );
    expect(() =>
      mapearLookup("tipo_conta", 999n, "Receber", mapas.tipo_conta),
    ).toThrow("tipo_conta/999");
    expect(() =>
      mapearLookup("tipo_conta", 1n, "Pagar", mapas.tipo_conta),
    ).toThrow("tipo_conta/1");
    expect(
      mapearLookup(
        "status_requisicao_pagamento",
        38n,
        "Quitada",
        mapas.status_requisicao_pagamento,
      ),
    ).toBe("QUITADO");
  });

  it.each<readonly [keyof typeof mapas, bigint, string, string | null]>([
    ["grupo", 5n, "Parte Contraria", "contraparte"],
    ["tipo_atendimento", 2n, "Anotação", "AVULSO"],
    ["tipo_prazo", 1n, "dias úteis", "UTIL"],
    ["publicacao_etapa", 3n, "Instrução do Processo", null],
    ["contrato_status", 1n, "Gerado", "aberto"],
    ["tipo_extrato", 3n, "Transferência entre contas caixa", "transferencia"],
    ["tipo_pagamento", 7n, "TRANSFERÊNCIA/PIX", "transferencia"],
    ["tipo_pagamento", 5n, "CARTÃO", "cartao"],
    ["tipo_pagamento", 5n, "Débito", "debito"],
    ["tipo_doc_financeiro_padrao", 2n, "Financeiro", "manual"],
    ["categoria_conta", 1n, "HONORÁRIOS DE CONSULTA", null],
    ["categoria_conta", 1n, "Receita de serviços", "receita-servicos"],
    ["categoria_conta", 20n, "HONORÁRIOS DE SERVIÇO", "receita-servicos"],
    ["tipos_requisicao_pagamento", 1n, "Precatório", "PRECATORIO"],
    ["tipos_requisicao_pagamento", 3n, "MLE", "MLE"],
    [
      "status_requisicao_pagamento",
      5n,
      "Depositado (Pedir Levantamento)",
      "DEPOSITADO",
    ],
    ["status_requisicao_pagamento", 6n, "Acordo", null],
    ["status_requisicao_pagamento", 9n, "Cancelado", null],
    ["status_requisicao_pagamento", 12n, "Aguardando Depósito de Saldo", null],
  ])(
    "preserva o significado legado de %s/%s (%s)",
    (tabela, id, nome, codigo) => {
      expect(mapearLookup(tabela, id, nome, mapas[tabela])).toBe(codigo);
    },
  );
});
