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
});
