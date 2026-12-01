import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export function verificarRedeBanco(compose) {
  const banco = compose?.services?.db;
  if (!banco) return ["O serviço db precisa existir."];

  const erros = [];
  if (banco.ports?.length)
    erros.push("Remova as portas publicadas do serviço db.");
  if (banco.network_mode) erros.push("Use redes declaradas no serviço db.");
  const redes = Array.isArray(banco.networks)
    ? banco.networks
    : Object.keys(banco.networks ?? {});
  if (
    !redes.length ||
    redes.some((rede) => compose.networks?.[rede]?.internal !== true)
  )
    erros.push("Conecte o serviço db somente a redes internas do Docker.");
  return erros;
}

if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
) {
  try {
    const compose = JSON.parse(readFileSync(0, "utf8"));
    const erros = verificarRedeBanco(compose);
    if (erros.length) {
      process.stderr.write(erros.join("\n") + "\n");
      process.exitCode = 1;
    } else {
      process.stdout.write(
        "O serviço db usa somente a rede interna do Docker.\n",
      );
    }
  } catch {
    process.stderr.write(
      "Forneça o Compose renderizado em JSON pela entrada padrão.\n",
    );
    process.exitCode = 1;
  }
}
