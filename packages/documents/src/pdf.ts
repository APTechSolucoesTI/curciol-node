import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
function executar(argumentos: string[]): Promise<void> {
  return new Promise((resolver, rejeitar) => {
    const grupoSeparado = process.platform !== "win32";
    const processo = spawn("soffice", argumentos, {
      detached: grupoSeparado,
      windowsHide: true,
      stdio: "ignore",
    });
    let excedeuPrazo = false;
    const prazo = setTimeout(() => {
      excedeuPrazo = true;
      try {
        if (grupoSeparado && processo.pid !== undefined)
          process.kill(-processo.pid, "SIGKILL");
        else processo.kill("SIGKILL");
      } catch (erro) {
        if (!(erro instanceof Error && "code" in erro && erro.code === "ESRCH"))
          rejeitar(erro);
      }
    }, 60_000);
    processo.once("error", (erro) => {
      clearTimeout(prazo);
      rejeitar(erro);
    });
    processo.once("close", (codigo) => {
      clearTimeout(prazo);
      if (excedeuPrazo)
        rejeitar(new Error("A conversão em PDF excedeu 60 segundos."));
      else if (codigo !== 0)
        rejeitar(new Error("O LibreOffice não concluiu a conversão em PDF."));
      else resolver();
    });
  });
}

export async function docxParaPdf(docx: Buffer): Promise<Buffer> {
  const pasta = await mkdtemp(join(tmpdir(), "curciol-docx-"));
  try {
    const entrada = join(pasta, "documento.docx");
    const perfil = pathToFileURL(join(pasta, "libreoffice")).href;
    await writeFile(entrada, docx);
    await executar([
      "-env:UserInstallation=" + perfil,
      "--headless",
      "--convert-to",
      "pdf",
      "--outdir",
      pasta,
      entrada,
    ]);
    return await readFile(join(pasta, "documento.pdf"));
  } finally {
    await rm(pasta, { recursive: true, force: true, maxRetries: 3 });
  }
}
