import {
  set,
  type FieldErrors,
  type FieldValues,
  type Resolver,
} from "react-hook-form";
import type { z } from "zod";

export function resolverAgenda<T extends FieldValues>(
  schema: z.ZodType<T, T>,
): Resolver<T> {
  return (valor) => {
    const resultado = schema.safeParse(valor);
    if (resultado.success) return { values: resultado.data, errors: {} };
    const errors: FieldErrors<T> = {};
    for (const erro of resultado.error.issues)
      set(errors, erro.path.join(".") || "root", {
        type: erro.code,
        message: erro.message,
      });
    return { values: {}, errors };
  };
}
