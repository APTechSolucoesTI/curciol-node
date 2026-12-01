import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { delimiter, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const raiz = fileURLToPath(new URL("../../../", import.meta.url));
const bash =
  process.platform === "win32"
    ? join(
        process.env.ProgramFiles ?? "C:/Program Files",
        "Git",
        "bin",
        "bash.exe",
      )
    : "bash";

async function rodarEnsaio(bancoVazio: boolean, conferencia: number) {
  const areaLocal = join(raiz, "files");
  await mkdir(areaLocal, { recursive: true });
  const area = await mkdtemp(join(areaLocal, "etl-ensaio-"));
  try {
    const bin = join(area, "bin");
    const chamadas = join(area, "comandos.txt");
    const dump = join(area, "legado.dump");
    const origem = join(area, "acervo legado");
    const destino = join(area, "acervo novo");
    await mkdir(bin);
    await mkdir(origem);
    await mkdir(destino);
    await writeFile(chamadas, "");
    await writeFile(dump, "dump-ficticio\n");
    const comandos = {
      psql: `printf 'psql\\n' >> "$CHAMADAS"; printf '%s\\n' '${bancoVazio ? "t" : "f"}'`,
      pg_restore:
        'read -r conteudo; printf "restauração: %s\\n" "$conteudo" >> "$CHAMADAS"',
      pnpm: `printf '%s\\n' "$*" >> "$CHAMADAS"; if [[ "$*" == 'etl conferir' ]]; then exit ${conferencia}; fi`,
    };
    for (const [comando, codigo] of Object.entries(comandos))
      await writeFile(join(bin, comando), `#!/usr/bin/env bash\n${codigo}\n`, {
        mode: 0o755,
      });
    const resultado = spawnSync(
      bash,
      [
        "--noprofile",
        "--norc",
        "tools/etl/ensaio.sh",
        relative(raiz, dump).replaceAll("\\", "/"),
      ],
      {
        cwd: raiz,
        encoding: "utf8",
        timeout: 15_000,
        env: {
          ...process.env,
          CHAMADAS: chamadas.replaceAll("\\", "/"),
          Path: bin + delimiter + (process.env.Path ?? process.env.PATH ?? ""),
          PATH: bin + delimiter + (process.env.PATH ?? process.env.Path ?? ""),
          ETL_DESTINO_DATABASE_URL:
            "postgres://ficticio:senha@127.0.0.1/ensaio",
          LEGADO_FILES_DIR: origem.replaceAll("\\", "/"),
          FILES_DIR: destino.replaceAll("\\", "/"),
        },
      },
    );
    if (resultado.error) throw resultado.error;
    return { ...resultado, chamadas: await readFile(chamadas, "utf8") };
  } finally {
    await rm(area, { recursive: true, force: true });
  }
}

describe("ensaio cronometrado do ETL", () => {
  it("restaura a cópia no banco vazio e mede as três etapas até a conferência", async () => {
    const resultado = await rodarEnsaio(true, 0);
    expect(resultado.stderr).toBe("");
    expect(resultado.status).toBe(0);
    expect(resultado.chamadas).toBe(
      "psql\npsql\nrestauração: dump-ficticio\ndb:migrate\netl run\netl conferir\n",
    );
    expect(resultado.stdout).toMatch(/Tempo total: \d+ s/);
  });

  it("recusa um banco ocupado antes de restaurar ou executar o ETL", async () => {
    const resultado = await rodarEnsaio(false, 0);
    expect(resultado.status).toBe(1);
    expect(resultado.stderr).toContain("banco de destino vazio");
    expect(resultado.chamadas).toBe("psql\n");
  });

  it("preserva a reprovação da conferência e mede o tempo até a falha", async () => {
    const resultado = await rodarEnsaio(true, 3);
    expect(resultado.status).toBe(3);
    expect(resultado.stdout).toMatch(/Tempo total: \d+ s/);
    expect(resultado.stderr).toContain("Conferência falhou");
  });
});
