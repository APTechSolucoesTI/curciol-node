import { createHash } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { copiarArquivoLegado, abrirAcervo } from "../src/acervo-legado.ts";

async function comAcervo(
  testar: (legado: string, destino: string, base: string) => Promise<void>,
) {
  const temporarios = fileURLToPath(
    new URL("../../../.tooling/", import.meta.url),
  );
  await mkdir(temporarios, { recursive: true });
  const base = await mkdtemp(join(temporarios, "etl-acervo-"));
  try {
    const legado = join(base, "legado");
    const destino = join(base, "destino");
    await mkdir(join(legado, "files"), { recursive: true });
    await testar(legado, destino, base);
  } finally {
    await rm(base, { recursive: true, force: true });
  }
}

describe("acervo legado", () => {
  it("copia conteúdo com SHA-256 e usa o mesmo caminho ao reprocessar", async () => {
    await comAcervo(async (legado, destino) => {
      const pdf = Buffer.from("%PDF-1.4\n% documento fictício\n");
      await writeFile(join(legado, "files", "amostra.pdf"), pdf);
      const acervo = await abrirAcervo(legado, destino);
      const criados: string[] = [];
      const entrada = {
        escritorio: "4",
        caminho: "files\\amostra.pdf",
        destino: "pdf" as const,
      };
      const primeira = await copiarArquivoLegado(acervo, entrada, (path) =>
        criados.push(path),
      );
      const segunda = await copiarArquivoLegado(acervo, entrada, (path) =>
        criados.push(path),
      );
      expect(primeira).toEqual(segunda);
      expect(primeira).toMatchObject({
        nome_original: "amostra.pdf",
        tamanho: pdf.length,
        mime: "application/pdf",
        sha256: createHash("sha256").update(pdf).digest("hex"),
      });
      expect(primeira?.caminho).toMatch(/^4\/\d{4}\/\d{2}\/[a-f0-9-]{36}$/);
      expect(await readFile(join(destino, primeira!.caminho))).toEqual(pdf);
      expect(criados).toHaveLength(1);
      await writeFile(join(destino, primeira!.caminho), "destino alterado");
      await expect(
        copiarArquivoLegado(acervo, entrada, (path) => criados.push(path)),
      ).rejects.toThrow("conteúdo diferente");
      expect(await readFile(join(destino, primeira!.caminho), "utf8")).toBe(
        "destino alterado",
      );
    });
  });

  it("recusa caminhos absolutos, travessia, links fora do acervo e conteúdo com extensão enganosa", async () => {
    await comAcervo(async (legado, destino, base) => {
      const externo = join(base, "outro");
      await mkdir(externo);
      await symlink(externo, join(legado, "files", "atalho"), "junction");
      await writeFile(join(externo, "fora.pdf"), "%PDF-1.4\nfictício");
      await writeFile(
        join(legado, "files", "mentira.pdf"),
        "arquivo de outro tipo",
      );
      const acervo = await abrirAcervo(legado, destino);
      for (const caminho of [
        "files/../outro/fora.pdf",
        "C:/fora.pdf",
        "files/atalho/fora.pdf",
        "files/mentira.pdf",
        "files/ausente.pdf",
      ]) {
        await expect(
          copiarArquivoLegado(acervo, { escritorio: "4", caminho }, () => {
            expect.unreachable("Arquivo recusado não é gravado.");
          }),
        ).resolves.toBeNull();
      }
    });
  });
});
