import { variantesNumeroApchat } from "@curciol/integrations/apchat";
import type { SQLWrapper } from "drizzle-orm";
import { inArray, sql } from "drizzle-orm";
import { normalizarNumeroWhatsapp } from "./mensagem.service.ts";

export function numerosCanonicos(
  originais: readonly (string | null | undefined)[],
) {
  return [
    ...new Set(
      originais.flatMap((valor) => {
        const numero = normalizarNumeroWhatsapp(valor ?? "");
        return numero ? [numero] : [];
      }),
    ),
  ];
}

export function variantesLocais(numeros: readonly string[]) {
  return [...new Set(numeros.flatMap(variantesNumeroApchat))];
}

export function filtroNumerosLocais(
  coluna: SQLWrapper,
  numeros: readonly string[],
) {
  const variantes = variantesLocais(numeros);
  const equivalentes = [
    ...variantes,
    ...variantes.map((numero) => numero.slice(2)),
  ];
  return inArray(
    sql<string>`ltrim(regexp_replace(coalesce(${coluna}, ''), '[^0-9]', '', 'g'), '0')`,
    equivalentes,
  );
}
