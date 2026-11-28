import type { z } from "zod";

export type BuscaPortal = Promise<
  Record<string, string | string[] | undefined>
>;

export async function consultaPortal<S extends z.ZodType>(
  busca: BuscaPortal,
  schema: S,
): Promise<z.output<S>> {
  const parametros = Object.fromEntries(
    Object.entries(await busca).filter(([, valor]) => valor !== ""),
  );
  const entrada = schema.safeParse(parametros);
  return entrada.success ? entrada.data : schema.parse({});
}
