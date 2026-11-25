import { Money } from "@curciol/shared/money";
import { expect, it } from "vitest";
import {
  calcularLevantamento,
  dividirHonorariosLevantamento,
  type EntradaCalculoLevantamento,
} from "../src/levantamentos/calculo.ts";

const participantes = Array.from({ length: 5 }, (_, i) => ({
  pessoaId: BigInt(i + 1),
  fracao: "0.2",
  recebeResiduo: i === 0,
}));
const base: EntradaCalculoLevantamento = {
  brutoDepositado: "13195.26",
  valorMle: "11479.87",
  valorLevantado: "12019.57",
  dataDeposito: "2026-01-10",
  dataLevantamento: "2026-02-10",
  hoje: "2026-02-10",
  regra: "CLIENTE_E_HONORARIOS",
  pctHonorarios: "20",
  pctNf: "16",
  participantes,
};

it("07/RN-LEV-002 07/RN-LEV-003 07/RN-LEV-004 07/RN-LEV-005 07/RN-LEV-006 07/RN-LEV-007: caso 1 calcula as letras e o resíduo da planilha de ID 9", () => {
  const calculo = calcularLevantamento(base);
  expect(calculo).toMatchObject({
    descontos: "1715.39",
    u: "2639.0520",
    v: "8840.8180",
    w: "11479.8700",
    aa: "2763.12",
    z: "9256.45",
    ac: "442.10",
    ad: "2321.02",
  });
  expect(calculo.repasses.map(({ valor }) => valor)).toEqual([
    "464.22",
    "464.20",
    "464.20",
    "464.20",
    "464.20",
  ]);
  expect(calculo.repasses[0]).toEqual({
    pessoaId: 1n,
    percentual: "20.00000000",
    valor: "464.22",
    ajusteCentavos: "0.02",
  });
});

it("07/RN-LEV-007: caso 2 destina todo o levantamento a honorários", () => {
  expect(
    calcularLevantamento({
      ...base,
      regra: "SOMENTE_HONORARIOS",
      pctHonorarios: null,
    }),
  ).toMatchObject({
    z: "0.00",
    aa: "12019.57",
    ac: "1923.13",
    ad: "10096.44",
  });
});

it("07/RN-LEV-007: caso 3 destina todo o levantamento ao cliente", () => {
  expect(
    calcularLevantamento({
      ...base,
      regra: "SOMENTE_CLIENTE",
      pctHonorarios: null,
      participantes: [],
    }),
  ).toMatchObject({
    aa: "0.00",
    z: "12019.57",
    ac: "0.00",
    ad: "0.00",
    repasses: [],
  });
});

const dezParticipantes = Array.from({ length: 10 }, (_, i) => ({
  pessoaId: BigInt(i + 1),
  fracao: "0.1",
  recebeResiduo: i === 0,
}));
const terco = "0.3333333333333333333333333333";
const tercos = ["JAC", "Curciol", "KCUR"].map((nome, i) => ({
  nome,
  pessoaId: BigInt(i + 1),
  fracao: terco,
  recebeResiduo: i === 0,
}));
const honorarios = {
  regra: "SOMENTE_HONORARIOS",
  pctHonorarios: null,
  pctNf: "0",
};

it.each<[number, Partial<EntradaCalculoLevantamento>, RegExp]>([
  [4, { valorMle: "14000" }, /MLE.*maior/u],
  [5, { dataLevantamento: "2026-01-01" }, /levantamento.*anterior/u],
  [6, { valorLevantado: "0" }, /Informe o valor levantado/u],
  [7, { pctHonorarios: null }, /Informe o % de honorários/u],
  [8, { pctHonorarios: "120" }, /Informe o % de honorários/u],
  [9, { valorMle: "0", regra: "SOMENTE_CLIENTE" }, /não tem valor do MLE/u],
  [10, { participantes: [] }, /Escolha a parceria/u],
  [11, { pctHonorarios: "95" }, /ultrapassam o valor do cliente/u],
  [
    12,
    { ...honorarios, valorLevantado: "0.05", participantes: dezParticipantes },
    /centavos do repasse/u,
  ],
  [14, { dataDeposito: "" }, /Informe a data do depósito/u],
  [15, { pctNf: null }, /Informe o % de custo de NF/u],
  [16, { dataLevantamento: "2026-02-11" }, /futura/u],
])(
  "07/RN-LEV-007: caso %i rejeita a entrada prevista",
  (_caso, mudancas, mensagem) => {
    expect(() => calcularLevantamento({ ...base, ...mudancas })).toThrow(
      mensagem,
    );
  },
);

it("07/RN-LEV-007: caso 13 descarta repasses de zero e entrega um centavo ao marcado", () => {
  const { repasses } = calcularLevantamento({
    ...base,
    ...honorarios,
    valorLevantado: "0.01",
    participantes: tercos,
  });
  expect(repasses).toEqual([
    {
      pessoaId: 1n,
      percentual: "33.33333333",
      valor: "0.01",
      ajusteCentavos: "0.01",
    },
  ]);
});

it("07/RN-LEV-007: caso 17 aceita levantamento na data de hoje", () => {
  expect(calcularLevantamento(base).z).toBe("9256.45");
});

it("07/RN-LEV-007: caso 18 compara a data do depósito sem a hora", () => {
  expect(
    calcularLevantamento({
      ...base,
      dataDeposito: "2026-01-10 10:00:00",
      dataLevantamento: "2026-01-10",
    }).dataLevantamento,
  ).toBe("2026-01-10");
});

it.each([
  { caso: 19, partes: tercos },
  {
    caso: 20,
    partes: tercos.map(({ pessoaId, fracao, recebeResiduo }) => ({
      pessoaId,
      fracao,
      recebeResiduo,
    })),
  },
])(
  "07/RN-LEV-007 07/RN-LEV-015: caso $caso entrega o resíduo ao marcado",
  ({ partes }) => {
    const { repasses } = calcularLevantamento({
      ...base,
      ...honorarios,
      brutoDepositado: "1000",
      valorMle: "1000",
      valorLevantado: "1000",
      participantes: partes,
    });
    expect(repasses.map(({ valor }) => valor)).toEqual([
      "333.34",
      "333.33",
      "333.33",
    ]);
  },
);

it("07/RN-LEV-006: confere a prestação de ID 14 e o débito do resíduo negativo", () => {
  expect(
    dividirHonorariosLevantamento(Money.of("3052.71"), participantes).map(
      ({ valor }) => valor,
    ),
  ).toEqual(["610.55", "610.54", "610.54", "610.54", "610.54"]);
  const [marcado, ...outros] = dividirHonorariosLevantamento(
    Money.of("10.03"),
    participantes,
  );
  expect(marcado).toMatchObject({ valor: "1.99", ajusteCentavos: "-0.02" });
  expect(outros.map(({ valor }) => valor)).toEqual([
    "2.01",
    "2.01",
    "2.01",
    "2.01",
  ]);
});

it("07/RN-LEV-002: preserva a ordem das validações e arredonda meio centavo para cima", () => {
  const invalido = {
    ...base,
    dataDeposito: "",
    pctNf: "",
    valorMle: "14000",
    valorLevantado: "0",
  };
  expect(() => calcularLevantamento(invalido)).toThrow(
    "Informe a data do depósito.",
  );
  expect(() =>
    calcularLevantamento({ ...invalido, dataDeposito: base.dataDeposito }),
  ).toThrow("Informe o % de custo de NF");
  expect(() =>
    calcularLevantamento({
      ...invalido,
      dataDeposito: base.dataDeposito,
      pctNf: "101",
    }),
  ).toThrow("O valor do MLE não pode ser maior");
  expect(() => calcularLevantamento({ ...base, pctNf: "101" })).toThrow(
    "O % de custo de NF deve estar entre 0 e 100.",
  );
  expect(
    calcularLevantamento({
      ...base,
      ...honorarios,
      brutoDepositado: "1.005",
      valorMle: "1.005",
      valorLevantado: "1.005",
    }),
  ).toMatchObject({
    brutoDepositado: "1.01",
    valorMle: "1.01",
    valorLevantado: "1.01",
    aa: "1.01",
  });
});

it("07/RN-LEV-006: conserva o total em 200 valores com a diferença no participante escolhido", () => {
  let semente = 921n;
  for (let i = 0; i < 200; i++) {
    semente = (1664525n * semente + 1013904223n) % 4294967296n;
    const total = Money.of((100n + (semente % 10000000n)).toString()).div(
      "100",
    );
    const indice = i % participantes.length;
    const cotas = participantes.map((p, posicao) => ({
      ...p,
      recebeResiduo: posicao === indice,
    }));
    const repasses = dividirHonorariosLevantamento(total, cotas);
    const valorBase = total.times("0.2").round();
    expect(
      repasses
        .reduce((soma, p) => soma.plus(p.valor), Money.of("0"))
        .toString(),
    ).toBe(total.toString());
    expect(repasses[indice].ajusteCentavos).toBe(
      total.minus(valorBase.times("5")).toString(),
    );
    expect(
      repasses
        .filter((_, j) => j !== indice)
        .every((p) => p.ajusteCentavos === "0.00"),
    ).toBe(true);
  }
});

it("07/RN-LEV-004 07/RN-LEV-005: conserva a precisão de U antes de arredondar AA", () => {
  expect(
    calcularLevantamento({
      ...base,
      brutoDepositado: "1.00",
      valorMle: "1.00",
      valorLevantado: "1.00",
      pctHonorarios: "0.49999",
      pctNf: "0",
      participantes: [],
    }),
  ).toMatchObject({
    u: "0.0050",
    aa: "0.00",
    z: "1.00",
    repasses: [],
  });
});
