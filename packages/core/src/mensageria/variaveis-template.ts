export type VariaveisTemplate = Readonly<Record<string, string | null | undefined>>;

export function normalizarVariaveis(texto: string): string {
  return texto
    .replace(
      /%7B%24([a-z_][a-z_0-9]*)%7D|%7B%7B([a-z_][a-z_0-9]*)%7D%7D/giu,
      (_trecho, simples, duplo) => "{{" + (simples ?? duplo) + "}}",
    )
    .replace(
      /\{\{\s*\$?\s*([a-z_][a-z_0-9]*)\s*\}\}|\{\$\s*([a-z_][a-z_0-9]*)\s*\}/giu,
      (_trecho, duplo, simples) => "{{" + (duplo ?? simples) + "}}",
    );
}
