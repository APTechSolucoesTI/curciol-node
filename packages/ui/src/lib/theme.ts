export const themeCookie = "curciol-tema";
export type Theme = "claro" | "escuro" | "sistema";

export function parseTheme(value: string | undefined): Theme {
  return value === "claro" || value === "escuro" ? value : "sistema";
}
