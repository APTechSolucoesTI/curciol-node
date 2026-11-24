import type { Money } from "@curciol/shared/money";
import extenso from "extenso";

export function valorPorExtenso(valor: Money): string {
  return extenso(valor.toString(), {
    mode: "currency",
    locale: "br",
    decimalSeparator: "point",
    currency: { code: "BRL" },
  });
}

export function numeroPorExtenso(
  valor: string,
  genero: "male" | "female" = "male",
): string {
  return extenso(valor, {
    mode: "number",
    locale: "br",
    decimalSeparator: "point",
    number: { gender: genero },
  });
}
