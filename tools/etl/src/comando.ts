import { ErroEtl } from "./erro.ts";

type Comando =
  { acao: "run"; etapa?: string } | { acao: "conferir" | "quarentena" };

export function interpretarComando(args: readonly string[]): Comando {
  const [acao, opcao, etapa] = args;
  if (args.length === 1) {
    if (acao === "run" || acao === "conferir" || acao === "quarentena")
      return { acao };
  }
  if (args.length === 3 && acao === "run" && opcao === "--etapa" && etapa)
    return { acao, etapa };
  throw new ErroEtl("Uso: pnpm etl run [--etapa X] | conferir | quarentena");
}
