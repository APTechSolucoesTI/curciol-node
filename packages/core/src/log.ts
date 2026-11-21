import pino, { type DestinationStream } from "pino";

const camposSensiveis = [
  "senha",
  "password",
  "token",
  "cpf",
  "cnpj",
  "rgie",
  "email",
  "telefone",
  "endereco",
  "authorization",
  "segredo",
  "linkreuniao",
];
const censura = "[Redacted]";

export function redigirDados(
  valor: unknown,
  visitados = new WeakSet<object>(),
): unknown {
  if (typeof valor === "bigint") return valor.toString();
  if (valor === null || typeof valor !== "object" || valor instanceof Date)
    return valor;
  if (visitados.has(valor)) return "[Circular]";

  visitados.add(valor);
  const seguro = Array.isArray(valor)
    ? valor.map((item) => redigirDados(item, visitados))
    : Object.fromEntries(
        Object.entries(valor).map(([chave, item]) => [
          chave,
          camposSensiveis.some((campo) => chave.toLowerCase().includes(campo))
            ? censura
            : redigirDados(item, visitados),
        ]),
      );
  visitados.delete(valor);

  return seguro;
}

export function criarLog(destino?: DestinationStream) {
  return pino(
    {
      redact: {
        paths: camposSensiveis.flatMap((campo) => [campo, "*." + campo]),
        censor: censura,
      },
      formatters: {
        log: (campos) => redigirDados(campos) as Record<string, unknown>,
      },
    },
    destino,
  );
}

export const log = criarLog();
