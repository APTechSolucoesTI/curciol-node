import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, realpath, rm } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { arquivo, documento } from "@curciol/db/schema";
import type { SessaoApi } from "@curciol/core/contexto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { criarEscritorio } from "../../../packages/db/test/fixtures";
import { dbTeste } from "../../../packages/db/test/setup";
import {
  criarDownloadArquivo,
  criarUploadArquivo,
} from "../src/lib/api/arquivos";

const pastaDeTeste = fileURLToPath(
  new URL("../../../.tooling/", import.meta.url),
);
let pasta: string;
const pdfMinimo = Buffer.from("%PDF-1.7\n");
const requestUrl = "http://localhost/api/arquivos";

beforeEach(async () => {
  pasta = "";
  await mkdir(pastaDeTeste, { recursive: true });
  pasta = await mkdtemp(join(pastaDeTeste, "arquivos-teste-"));
  vi.stubEnv("FILES_DIR", pasta);
  vi.stubEnv("APP_URL", "http://localhost");
});

afterEach(async () => {
  vi.unstubAllEnvs();
  if (pasta) {
    const alvo = await realpath(pasta);
    if (
      dirname(alvo) !== (await realpath(pastaDeTeste)) ||
      !basename(alvo).startsWith("arquivos-teste-")
    ) {
      throw new Error("Pasta de testes fora da área isolada");
    }
    await rm(alvo, { recursive: true, force: true });
  }
});

async function sessao(
  codigo = "teste",
  permissoes = ["arquivos:enviar", "arquivos:baixar"],
): Promise<SessaoApi> {
  const office = await criarEscritorio(dbTeste, { codigo });
  return {
    db: dbTeste,
    escritorioId: Number(office.id),
    permissoes: new Set(permissoes),
    csrfToken: "token-teste",
    usuario: { id: 7, nome: "Pessoa de teste", isAdmin: false, isSocio: false },
  };
}

function upload(nome: string, bytes: Uint8Array) {
  const form = new FormData();
  form.append("arquivo", new Blob([Uint8Array.from(bytes)]), nome);
  return new Request(requestUrl, {
    method: "POST",
    body: form,
    headers: {
      origin: "http://localhost",
      "x-csrf-token": "token-teste",
      cookie: "curciol_csrf=token-teste",
    },
  });
}

function download(id: string) {
  return [
    new Request(requestUrl + "/" + id),
    { params: Promise.resolve({ id }) },
  ] as const;
}

it("13/RN-SEG-011: recusa tipo incompatível e 10 MiB mais um byte", async () => {
  const ativa = await sessao();
  const executar = criarUploadArquivo(async () => ativa);
  expect(
    (
      await executar(
        upload(
          "indevido.pdf",
          new TextEncoder().encode("<?php // arquivo de teste"),
        ),
      )
    ).status,
  ).toBe(422);
  const texto = new Uint8Array(10 * 1024 * 1024 + 1);
  expect((await executar(upload("grande.pdf", texto))).status).toBe(422);
});

it("13/RN-SEG-001: upload e download conferem autenticação e permissão", async () => {
  const id = randomUUID();
  const ativa = await sessao("teste", []);
  expect(
    (await criarUploadArquivo()(upload("teste.pdf", pdfMinimo))).status,
  ).toBe(401);
  expect(
    (
      await criarUploadArquivo(async () => ativa)(
        upload("teste.pdf", pdfMinimo),
      )
    ).status,
  ).toBe(403);
  expect((await criarDownloadArquivo()(...download(id))).status).toBe(401);
  expect(
    (await criarDownloadArquivo(async () => ativa)(...download(id))).status,
  ).toBe(403);
});

it("13/RN-SEG-012 e 11/RN-INF-008: anexo autorizado e 404 em outro escritório", async () => {
  const ativa = await sessao();
  const outro = await sessao("outro");
  const resposta = await criarUploadArquivo(async () => ativa)(
    upload("procuração.pdf", pdfMinimo),
  );
  expect(resposta.status).toBe(201);
  const { id } = await resposta.json();
  const get = await criarDownloadArquivo(async () => ativa)(...download(id));
  expect(get.status).toBe(200);
  expect(get.headers.get("content-disposition")).toContain("attachment;");
  expect(Buffer.from(await get.arrayBuffer())).toEqual(pdfMinimo);
  expect(
    (await criarDownloadArquivo(async () => outro)(...download(id))).status,
  ).toBe(404);
  expect(
    (
      await criarDownloadArquivo(async () => ({
        ...ativa,
        usuario: { ...ativa.usuario, id: 8 },
      }))(...download(id))
    ).status,
  ).toBe(404);
});

it("13/RN-SEG-012: recusa caminho adulterado mesmo dentro do escritório", async () => {
  const ativa = await sessao();
  const [registro] = await dbTeste
    .insert(arquivo)
    .values({
      escritorioId: BigInt(ativa.escritorioId),
      criadoPor: BigInt(ativa.usuario.id),
      nomeOriginal: "arquivo.pdf",
      tamanho: 3,
      sha256: "f".repeat(64),
      mime: "application/pdf",
      caminho: "../arquivo.pdf",
    })
    .returning();
  expect(
    (await criarDownloadArquivo(async () => ativa)(...download(registro.id)))
      .status,
  ).toBe(404);
});

it("05/RN-DOC-042 05/RN-DOC-043: download genérico não contorna os controles do documento", async () => {
  const ativa = await sessao();
  const resposta = await criarUploadArquivo(async () => ativa)(
    upload("gerado.pdf", pdfMinimo),
  );
  const { id } = await resposta.json();
  await dbTeste
    .insert(documento)
    .values({
      escritorioId: BigInt(ativa.escritorioId),
      arquivoDocxId: id,
      arquivoPdfId: id,
      invalidadoEm: new Date("2026-11-23T16:00:00Z"),
    });
  expect(
    (await criarDownloadArquivo(async () => ativa)(...download(id))).status,
  ).toBe(404);
});

it("reconhece texto UTF-8 pelo conteúdo", async () => {
  const ativa = await sessao();
  const post = criarUploadArquivo(async () => ativa);
  const bytes = new TextEncoder().encode("Observação");
  const resposta = await post(upload("nota.txt", bytes));
  expect(resposta.status).toBe(201);
  const { id } = await resposta.json();
  const get = await criarDownloadArquivo(async () => ativa)(...download(id));
  expect(get.headers.get("content-type")).toBe("text/plain; charset=utf-8");
  expect(await get.text()).toBe("Observação");
});
