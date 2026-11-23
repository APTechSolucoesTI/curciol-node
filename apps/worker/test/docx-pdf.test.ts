import { EventEmitter } from "node:events";
import { access, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { docxParaPdf } from "@curciol/documents/pdf";
import { expect, it, vi } from "vitest";

const iniciar = vi.hoisted(() =>
  vi.fn<
    (
      programa: string,
      argumentos: string[],
      opcoes: { stdio: string },
    ) => EventEmitter
  >(),
);
vi.mock("node:child_process", () => ({ spawn: iniciar }));

function pastaDaConversao(argumentos: string[]) {
  return argumentos[argumentos.indexOf("--outdir") + 1];
}

it("converte com LibreOffice headless e limpa os arquivos de cada conversão", async () => {
  const pastas: string[] = [];
  const docx = Buffer.from("arquivo Word de teste");
  const pdf = Buffer.from("%PDF-1.7 arquivo de teste");
  iniciar.mockImplementation((programa, argumentos, opcoes) => {
    const processo = new EventEmitter();
    void (async () => {
      expect(programa).toBe("soffice");
      expect(opcoes.stdio).toBe("ignore");
      expect(argumentos).toEqual(
        expect.arrayContaining(["--headless", "--convert-to", "pdf"]),
      );
      expect(argumentos[0]).toMatch(/^-env:UserInstallation=file:/u);
      const pasta = pastaDaConversao(argumentos);
      pastas.push(pasta);
      expect(await readFile(join(pasta, "documento.docx"))).toEqual(docx);
      await writeFile(join(pasta, "documento.pdf"), pdf);
    })().then(
      () => processo.emit("close", 0),
      (erro: Error) => processo.emit("error", erro),
    );
    return processo;
  });
  expect(await Promise.all([docxParaPdf(docx), docxParaPdf(docx)])).toEqual([
    pdf,
    pdf,
  ]);
  expect(new Set(pastas).size).toBe(2);
  for (const pasta of pastas)
    await expect(access(pasta)).rejects.toMatchObject({ code: "ENOENT" });
});

it("limpa o diretório temporário quando a conversão falha", async () => {
  let pasta = "";
  iniciar.mockImplementationOnce((_programa, argumentos) => {
    pasta = pastaDaConversao(argumentos);
    const processo = new EventEmitter();
    queueMicrotask(() =>
      processo.emit("error", new Error("falha de conversão")),
    );
    return processo;
  });
  await expect(docxParaPdf(Buffer.from("docx"))).rejects.toThrow(
    "falha de conversão",
  );
  expect(pasta).toBeTruthy();
  await expect(access(pasta)).rejects.toMatchObject({ code: "ENOENT" });
});

it("encerra uma conversão travada ao completar 60 segundos", async () => {
  vi.useFakeTimers();
  try {
    const processo = new EventEmitter();
    const encerrar = vi.fn(() =>
      queueMicrotask(() => processo.emit("close", null)),
    );
    const iniciado = new Promise<string>((resolver) => {
      iniciar.mockImplementationOnce((_programa, argumentos) => {
        resolver(pastaDaConversao(argumentos));
        return Object.assign(processo, { kill: encerrar });
      });
    });
    const resposta = docxParaPdf(Buffer.from("docx")).catch(
      (erro: unknown) => erro,
    );
    const pasta = await iniciado;
    await vi.advanceTimersByTimeAsync(59_999);
    expect(encerrar).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(encerrar).toHaveBeenCalledExactlyOnceWith("SIGKILL");
    expect(await resposta).toEqual(
      expect.objectContaining({
        message: "A conversão em PDF excedeu 60 segundos.",
      }),
    );
    await expect(access(pasta)).rejects.toMatchObject({ code: "ENOENT" });
  } finally {
    vi.useRealTimers();
  }
});
