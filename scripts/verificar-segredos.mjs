import { spawnSync } from "node:child_process";
import { basename, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// Use a interseção de expressões aceitas por RegExp e pelas buscas do Git.
export const padraoDeSegredo = [
  "-----BEGIN ([A-Z0-9]+ )*PRIVATE KEY-----",
  "gh[pousr]_[A-Za-z0-9]{36}",
  "github_pat_[A-Za-z0-9_]{60,}",
  "(AKIA|ASIA)[A-Z0-9]{16}",
  "sk-(proj|svcacct)-[A-Za-z0-9_-]{30,}",
  "xox[baprs]-[A-Za-z0-9-]{20,}",
  "APP_ENCRYPTION_KEY=[\"']?[0-9A-Fa-f]{64}",
  "NEXT_PUBLIC_[A-Z0-9_]*(SECRET|PASSWORD|SENHA|SERVICE_ROLE|TOKEN)[A-Z0-9_]*[ \t]*=",
].join("|");

export function arquivoPrivado(caminho) {
  const nome = basename(caminho);
  return /^\.env(\.|$)/.test(nome) && nome !== ".env.example";
}

function consultarGit(args, statusSemResultados = 0) {
  const resultado = spawnSync("git", args, {
    cwd: fileURLToPath(new URL("../", import.meta.url)),
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
  if (resultado.status !== 0 && resultado.status !== statusSemResultados) {
    throw new Error("O Git não conseguiu concluir a consulta da varredura.");
  }
  return resultado.stdout
    .split("\0")
    .map((caminho) => caminho.trim())
    .filter(Boolean);
}

function verificarSegredos() {
  const caminhoAmbiente = ":(glob)**/.env*";
  const historico = [
    "log",
    "--all",
    "--format=",
    "--name-only",
    "-z",
    "--diff-merges=first-parent",
  ];
  const candidatos = new Set([
    ...consultarGit(["grep", "-IlzE", "-e", padraoDeSegredo, "--"], 1),
    ...consultarGit(
      ["grep", "--cached", "-IlzE", "-e", padraoDeSegredo, "--"],
      1,
    ),
    ...consultarGit([...historico, "-G", padraoDeSegredo, "--"]),
    ...consultarGit(["ls-files", "-z", "--", caminhoAmbiente]).filter(
      arquivoPrivado,
    ),
    ...consultarGit([...historico, "--", caminhoAmbiente]).filter(
      arquivoPrivado,
    ),
  ]);
  if (candidatos.size) {
    process.stderr.write(
      "Arquivos com possível segredo no Git. Revise sem divulgar credenciais.\n",
    );
    for (const caminho of [...candidatos].sort())
      process.stderr.write(`${caminho}\n`);
    process.exitCode = 1;
    return;
  }
  process.stdout.write(
    "Varredura de segredos aprovada nos arquivos e no histórico local.\n",
  );
}

if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
) {
  try {
    verificarSegredos();
  } catch (erro) {
    process.stderr.write(`${erro.message}\n`);
    process.exitCode = 1;
  }
}
