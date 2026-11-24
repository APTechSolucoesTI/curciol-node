import Decimal from "decimal.js";

const MoedaDecimal = Decimal.clone({
  precision: 40,
  rounding: Decimal.ROUND_HALF_UP,
});

type Valor = string | number;
type DestinoResiduo = "primeira" | "ultima" | number;

export function normalizarMoedaTexto(entrada: string): string | null {
  const valor = entrada.trim().replace(/^R\$/u, "").replace(/\s/gu, "");
  if (/^-?\d+(?:\.\d{1,2})?$/.test(valor)) return valor;
  const brasileiro = /^-?(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/;
  return brasileiro.test(valor)
    ? valor.replaceAll(".", "").replace(",", ".")
    : null;
}

function decimal(valor: Valor): Decimal {
  const resultado = new MoedaDecimal(valor);
  if (!resultado.isFinite()) throw new RangeError("O valor deve ser finito.");
  return resultado;
}

function indiceResiduo(quantidade: number, destino: DestinoResiduo): number {
  const indice =
    destino === "primeira"
      ? 0
      : destino === "ultima"
        ? quantidade - 1
        : destino;
  if (!Number.isInteger(indice) || indice < 0 || indice >= quantidade) {
    throw new RangeError("O índice do resíduo está fora do rateio.");
  }
  return indice;
}

function somar(parcelas: Decimal[]): Decimal {
  return parcelas.reduce((total, parcela) => total.plus(parcela), decimal("0"));
}

export class Money {
  readonly #valor: Decimal;

  private constructor(valor: Decimal) {
    if (!valor.isFinite()) throw new RangeError("O valor deve ser finito.");
    this.#valor = valor;
  }

  static of(valor: Valor): Money {
    return new Money(decimal(valor));
  }

  plus(outro: Money | Valor): Money {
    return new Money(this.#valor.plus(Money.operand(outro)));
  }

  minus(outro: Money | Valor): Money {
    return new Money(this.#valor.minus(Money.operand(outro)));
  }

  times(fator: Money | Valor): Money {
    return new Money(this.#valor.times(Money.operand(fator)));
  }

  div(divisor: Money | Valor): Money {
    const valor = Money.operand(divisor);
    if (valor.isZero())
      throw new RangeError("O divisor deve ser diferente de zero.");
    return new Money(this.#valor.dividedBy(valor));
  }

  round(): Money {
    return new Money(this.#valor.toDecimalPlaces(2));
  }

  truncar(): Money {
    return new Money(this.#valor.toDecimalPlaces(2, Decimal.ROUND_DOWN));
  }

  compare(outro: Money | Valor): number {
    return this.#valor.comparedTo(Money.operand(outro));
  }

  equals(outro: Money | Valor): boolean {
    return this.compare(outro) === 0;
  }

  isZero(): boolean {
    return this.#valor.isZero();
  }

  ratear(partes: Valor[], residuoPara: DestinoResiduo): Money[] {
    const destino = indiceResiduo(partes.length, residuoPara);
    const pesos = partes.map(decimal);
    if (pesos.some((peso) => peso.lessThan(0))) {
      throw new RangeError("Os pesos devem ser não negativos.");
    }

    const soma = somar(pesos);
    if (soma.isZero())
      throw new RangeError("Informe pelo menos um peso positivo.");

    const total = this.#valor.toDecimalPlaces(2);
    const parcelas = pesos.map((peso) =>
      total.times(peso).dividedBy(soma).toDecimalPlaces(2, Decimal.ROUND_DOWN),
    );
    return Money.atribuirResiduo(total, parcelas, destino);
  }

  dividirEmParcelas(n: number, residuoPara: "ultima" | "primeira"): Money[] {
    if (!Number.isSafeInteger(n) || n < 1) {
      throw new RangeError(
        "A quantidade de parcelas deve ser um inteiro positivo.",
      );
    }

    const destino = indiceResiduo(n, residuoPara);
    const total = this.#valor.toDecimalPlaces(2);
    const cota = total.dividedBy(n);
    let parcela = cota.toDecimalPlaces(2);

    // PENDENCIA PEND-003: em totais muito pequenos, o arredondamento pode exceder o total.
    if (
      parcela
        .abs()
        .times(n - 1)
        .greaterThan(total.abs())
    ) {
      parcela = cota.toDecimalPlaces(2, Decimal.ROUND_DOWN);
    }

    return Money.atribuirResiduo(
      total,
      Array.from({ length: n }, () => parcela),
      destino,
    );
  }

  toString(casas = 2): string {
    const arredondado = this.#valor.toDecimalPlaces(casas);
    return (arredondado.isZero() ? new Decimal(0) : arredondado).toFixed(casas);
  }

  toFormatoBR(): string {
    const [inteiros, centavos] = this.toString().split(".");
    const negativo = inteiros.startsWith("-");
    const digitos = negativo ? inteiros.slice(1) : inteiros;
    const agrupado = digitos.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    return (negativo ? "-R$ " : "R$ ") + agrupado + "," + centavos;
  }

  private static operand(valor: Money | Valor): Decimal {
    return valor instanceof Money ? valor.#valor : decimal(valor);
  }

  private static atribuirResiduo(
    total: Decimal,
    parcelas: Decimal[],
    destino: number,
  ): Money[] {
    const diferenca = total.minus(somar(parcelas));
    return parcelas.map(
      (parcela, indice) =>
        new Money(indice === destino ? parcela.plus(diferenca) : parcela),
    );
  }
}
