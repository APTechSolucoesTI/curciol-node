import { Money } from "@curciol/shared/money";
import { expect, it } from "vitest";
import {
  calcularPercentuaisParceria,
  diasCorridos,
  montarParceriaPrevidencia,
  normalizarParticipantesParceria,
  type LinhaParceria,
} from "../src/levantamentos/parceria.service.ts";

const marcos = { marco1: "2016-11-01", marco2: "2018-06-01" };
const id13 = { distribuicao: "2010-01-01", levantamento: "2026-09-27" };
const casoA = { distribuicao: "2010-12-10", levantamento: "2026-11-05" };
const fixa = (pessoaId: bigint, percentual: string, recebeResiduo = false) => ({
  pessoaId,
  percentual,
  recebeResiduo,
});
const temporal = (
  pessoaId: bigint,
  nivel: string,
  antes: string,
  entre: string | null,
  depois: string | null,
): LinhaParceria => ({
  pessoaId,
  nivel,
  percentualAntes: antes,
  percentualEntre: entre,
  percentualDepois: depois,
  recebeResiduo: pessoaId === 2n,
});
const servidores = [
  temporal(1n, "MARCO1", "50", null, "25"),
  temporal(2n, "MARCO12", "8", "12", "22.5"),
  temporal(3n, "MARCO12", "16.7", "25.05", "18.75"),
  temporal(4n, "MARCO1", "12.5", null, "18.75"),
  temporal(5n, "MARCO1", "10", null, "15"),
  temporal(6n, "MARCO12", "1.4", "2.1", "0"),
  temporal(7n, "MARCO12", "1.4", "2.1", "0"),
];
const percentuais = (cotas: { fracao: string }[]) =>
  cotas.map(({ fracao }) => Money.of(fracao).times("100").toString(4));

it("07/RN-LEV-008 07/RN-LEV-014: calcula 20/80 e a parceria previdenciária 50/25/25", () => {
  const fixaCalculada = calcularPercentuaisParceria({
    tipo: "FIXA",
    participantes: [fixa(1n, "20"), fixa(2n, "80", true)],
  });
  expect(percentuais(fixaCalculada.participantes)).toEqual([
    "20.0000",
    "80.0000",
  ]);
  const previdencia = montarParceriaPrevidencia({
    sociedadeId: 11n,
    primeiroColaboradorId: 12n,
    segundoColaboradorId: 13n,
  });
  expect(previdencia.nome).toBe("PREVIDÊNCIA");
  const calculo = calcularPercentuaisParceria(previdencia);
  expect(
    calculo.participantes.map(({ pessoaId, recebeResiduo }) => [
      pessoaId,
      recebeResiduo,
    ]),
  ).toEqual([
    [11n, true],
    [12n, false],
    [13n, false],
  ]);
  expect(percentuais(calculo.participantes)).toEqual([
    "50.0000",
    "25.0000",
    "25.0000",
  ]);
});

it.each([
  ["2010-01-01", "2026-09-27", 6113],
  ["2016-01-01", "2017-01-01", 366],
  ["2017-01-01", "2016-01-01", 0],
  ["2010-01-01", "2016-11-01", 2496],
  ["2010-01-01", "2018-06-01", 3073],
  ["2010-12-10", "2026-11-05", 5809],
  ["2010-12-10", "2016-11-01", 2153],
  ["2016-11-01", "2018-06-01", 577],
  ["2018-06-01", "2026-11-05", 3079],
])(
  "07/RN-LEV-009 07/RN-LEV-014: conta %s a %s como %i dias",
  (de, ate, total) => {
    expect(diasCorridos(de, ate)).toBe(total);
  },
);

it.each([
  [
    id13,
    ["35.2078", "15.5884", "18.5076", "16.1981", "12.9584", "0.7699", "0.7699"],
  ],
  [
    casoA,
    ["34.2658", "16.0829", "18.6160", "16.4336", "13.1468", "0.7275", "0.7275"],
  ],
])(
  "07/RN-LEV-009 07/RN-LEV-013 07/RN-LEV-014: reproduz os exemplos de SERVIDORES",
  (datas, esperado) => {
    const resultado = calcularPercentuaisParceria(
      { tipo: "TEMPORAL", participantes: servidores, ...marcos },
      datas,
    );
    expect(percentuais(resultado.participantes)).toEqual(esperado);
    expect(
      resultado.participantes
        .reduce((total, cota) => total.plus(cota.fracao), Money.of("0"))
        .toString(8),
    ).toBe("1.00000000");
  },
);

it.each([
  ["2016-10-22", "2016-11-11", ["0.500000000", "0.500000000", "0.000000000"]],
  ["2019-01-01", "2019-01-02", ["0.000000000", "0.000000000", "1.000000000"]],
  ["2016-01-01", "2016-01-02", ["1.000000000", "0.000000000", "0.000000000"]],
  ["2016-10-01", "2016-10-27", ["1.000000000", "0.000000000", "0.000000000"]],
  ["2016-11-06", "2016-11-08", ["0.000000000", "1.000000000", "0.000000000"]],
  ["2016-10-31", "2016-11-01", ["1.000000000", "0.000000000", "0.000000000"]],
  ["2016-11-01", "2016-11-01", ["0.000000000", "1.000000000", "0.000000000"]],
  [
    "2010-01-01 00:00:00",
    "2026-09-27 12:00:00",
    ["0.408310159", "0.094389007", "0.497300834"],
  ],
])(
  "07/RN-LEV-014: respeita os limites dos marcos para %s e %s",
  (distribuicao, levantamento, esperado) => {
    const resultado = calcularPercentuaisParceria(
      { tipo: "TEMPORAL", participantes: servidores, ...marcos },
      { distribuicao, levantamento },
    );
    expect(
      resultado.pesos &&
        Object.values(resultado.pesos).map((peso) =>
          Money.of(peso).toString(9),
        ),
    ).toEqual(esperado);
  },
);

it("07/RN-LEV-010 07/RN-LEV-014: espelha os níveis da POUPANÇA e ignora o depois do nível FIXO", () => {
  const poupanca = {
    tipo: "TEMPORAL" as const,
    marco1: "2018-06-01",
    marco2: "2019-01-01",
    participantes: [
      temporal(2n, "MARCO1", "7,67", null, "16,66"),
      temporal(3n, "MARCO1", "25,66", null, "16,67"),
      temporal(4n, "FIXO", "16,67", null, "999"),
      temporal(8n, "MARCO2", "50", null, "0"),
      temporal(9n, "MARCO2", "0", null, "50"),
    ],
  };
  const resultado = calcularPercentuaisParceria(poupanca, casoA);
  const antesDoSegundo = Money.of(
    String(diasCorridos(casoA.distribuicao, poupanca.marco2)),
  ).div("5809");
  const [, , fixo, antes, depois] = resultado.participantes;
  expect(Money.of(fixo.fracao).toString(8)).toBe("0.16670000");
  expect(Money.of(antes.fracao).toString(20)).toBe(
    antesDoSegundo.times("0.5").toString(20),
  );
  expect(Money.of(depois.fracao).toString(20)).toBe(
    Money.of("1").minus(antesDoSegundo).times("0.5").toString(20),
  );
});

it.each([
  [[fixa(1n, "99,99", true)], /somar 100%/u],
  [[fixa(1n, "90", true)], /somar 100%/u],
  [[fixa(1n, "100")], /exatamente um/u],
  [[fixa(1n, "50"), fixa(1n, "50", true)], /repetido/u],
  [[fixa(1n, "-10", true), fixa(2n, "110")], /negativos/u],
  [[fixa(1n, "50", true), fixa(2n, "50", true)], /exatamente um/u],
])(
  "07/RN-LEV-011 07/RN-LEV-015: valida a parceria fixa antes de calcular",
  (linhas, mensagem) => {
    expect(() => normalizarParticipantesParceria("FIXA", linhas)).toThrow(
      mensagem,
    );
    expect(() => normalizarParticipantesParceria("FIXA", linhas)).toThrow(
      expect.objectContaining({ status: 422 }),
    );
  },
);

it.each([
  [servidores.slice(0, 4), /Cada período/u],
  [
    servidores.map((linha, i) =>
      i === 1 ? { ...linha, percentualEntre: "11,99" } : linha,
    ),
    /entre os marcos 99,99%/u,
  ],
  [
    servidores.map((linha, i) =>
      i === 1 ? { ...linha, percentualEntre: "11" } : linha,
    ),
    /entre os marcos 99%/u,
  ],
  [
    servidores.map((linha, i) =>
      i === 1 ? { ...linha, percentualEntre: "-1" } : linha,
    ),
    /negativos/u,
  ],
  [
    servidores.map((linha, i) =>
      i === 1 ? { ...linha, percentualAntes: "-1" } : linha,
    ),
    /negativos/u,
  ],
  [
    servidores.map((linha, i) =>
      i === 1 ? { ...linha, nivel: "MARCO3" } : linha,
    ),
    /nível inválido/iu,
  ],
])(
  "07/RN-LEV-011: valida as colunas efetivas da parceria temporal",
  (linhas, mensagem) => {
    expect(() => normalizarParticipantesParceria("TEMPORAL", linhas)).toThrow(
      mensagem,
    );
    expect(() => normalizarParticipantesParceria("TEMPORAL", linhas)).toThrow(
      expect.objectContaining({ status: 422 }),
    );
  },
);

it("07/RN-LEV-012: ignora linha vazia, aceita zero explícito e exige pessoa e campos efetivos", () => {
  expect(
    normalizarParticipantesParceria("FIXA", [
      {},
      fixa(1n, "100", true),
      fixa(2n, "0"),
    ]).map((linha) => linha.percentual),
  ).toEqual(["1.00000000", "0.00000000"]);
  expect(() =>
    normalizarParticipantesParceria("FIXA", [{ percentual: "10" }]),
  ).toThrow(/pessoa.*linha 1/u);
  expect(() =>
    normalizarParticipantesParceria("FIXA", [
      { pessoaId: 1n, nome: "Ana", recebeResiduo: true },
    ]),
  ).toThrow(/percentual de Ana/u);
  expect(() =>
    normalizarParticipantesParceria("FIXA", [fixa(1n, "1e2", true)]),
  ).toThrow(/Percentual inválido/u);
  expect(() =>
    normalizarParticipantesParceria("TEMPORAL", [
      { pessoaId: 1n, nome: "Ana" },
    ]),
  ).toThrow(/nível de Ana/u);
  expect(() =>
    normalizarParticipantesParceria("TEMPORAL", [
      temporal(2n, "MARCO12", "100", null, "100"),
    ]),
  ).toThrow(/entre os marcos/u);
});

it.each([1, "t", "S"])(
  "07/RN-LEV-011: reconhece o marcador importado %s",
  (recebeResiduo) => {
    expect(
      normalizarParticipantesParceria("FIXA", [
        { pessoaId: 1n, percentual: "100", recebeResiduo },
        { pessoaId: 2n, percentual: "0", recebeResiduo: "N" },
      ]).map((linha) => linha.recebeResiduo),
    ).toEqual([true, false]);
  },
);

it("07/RN-LEV-014: a distribuição de outubro de 2013 mantém a soma integral", () => {
  const resultado = calcularPercentuaisParceria(
    { tipo: "TEMPORAL", participantes: servidores, ...marcos },
    { distribuicao: "2013-10-04", levantamento: "2026-09-21" },
  );
  expect(
    resultado.participantes
      .reduce((total, cota) => total.plus(cota.fracao), Money.of("0"))
      .toString(12),
  ).toBe("1.000000000000");
});
