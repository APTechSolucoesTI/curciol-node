import { mkdir, mkdtemp, readdir, realpath, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  arquivo,
  atendimento,
  contratoConfig,
  contrato as tabelaContrato,
  contratoDocumento,
  contratoPagamentoOpcao,
  contratoPagamentoParcela,
  contratoPessoa,
  documento,
  documentoBaseContrato,
  modeloDocumento,
  modeloDocAplicacao,
  modeloDocTipoAplicacao,
  modeloDocumentoMisto,
  modeloDocumentoPf,
  pessoa,
  pessoaRepresentantesLegais,
  tipoModeloDocumento,
  tipoAtendimento,
  tipoPessoa,
} from "@curciol/db/schema";
import { and, eq } from "drizzle-orm";
import PizZip from "pizzip";
import { afterEach, expect, it, vi } from "vitest";
import {
  criarCliente,
  criarContratoTeste,
  criarEscritorio,
  criarProfissional,
  garantirUsuarioTeste,
} from "../../../packages/db/test/fixtures.ts";
import { dbTeste as db } from "../../../packages/db/test/setup.ts";
import { salvarArquivo } from "../../../packages/core/src/arquivos/arquivo.service.ts";
import type { Contexto } from "../../../packages/core/src/contexto.ts";
import {
  gerarDocumentosAvulsos,
  gerarDocumentosContrato,
  gerarDocumentosDaFicha,
  invalidarDocumentoContrato,
  abrirDocumentoContrato,
  listarDocumentosAvulsos,
} from "../../../packages/core/src/contratos/documento.service.ts";
import { gerarDocumentosAtendimento } from "../../../packages/core/src/atendimento/documento.service.ts";
import { documentosDaFicha } from "../../web/src/lib/api/documentos-atendimento.ts";

let pasta: string | undefined;
const raiz = fileURLToPath(new URL("../../../.tooling/tmp", import.meta.url));
afterEach(async () => {
  vi.unstubAllEnvs();
  if (pasta) {
    const destino = await realpath(pasta);
    if (dirname(destino) !== raiz)
      throw new Error("Pasta de teste fora do workspace.");
    await rm(destino, { recursive: true, force: true });
  }
  pasta = undefined;
});

function modeloWord(
  paragrafos = ["${nome_cliente} | ${objeto} | ${autenticador}"],
) {
  const zip = new PizZip();
  zip.file(
    "[Content_Types].xml",
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  );
  zip.file(
    "_rels/.rels",
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  );
  zip.file(
    "word/document.xml",
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
      paragrafos
        .map((p) => "<w:p><w:r><w:t>" + p + "</w:t></w:r></w:p>")
        .join("") +
      "</w:body></w:document>",
  );
  return zip.generate({ type: "nodebuffer" });
}

const conversor = async () => Buffer.from("%PDF-1.4\n%%EOF\n");

async function preparar() {
  await mkdir(raiz, { recursive: true });
  pasta = await mkdtemp(join(raiz, "contrato-docs-"));
  vi.stubEnv("FILES_DIR", pasta);
  const { id: escritorioId } = await criarEscritorio(db);
  await garantirUsuarioTeste(db, 701);
  await garantirUsuarioTeste(db, 702);
  const ctx: Contexto = {
    db,
    escritorioId: Number(escritorioId),
    agora: new Date("2026-11-23T16:00:00Z"),
    requestId: "documentos-teste",
    permissoes: new Set(),
    usuario: { id: 701, nome: "Operador", isAdmin: true, isSocio: false },
  };
  const clientes = await Promise.all(
    ["Ana & Lima", "Bruno"].map((nome) =>
      criarCliente(db, escritorioId, { nome }),
    ),
  );
  const contrato = await criarContratoTeste(db, escritorioId);
  await db.insert(contratoPessoa).values(
    clientes.map(({ id }) => ({
      escritorioId,
      contratoId: contrato.id,
      clienteId: id,
    })),
  );
  const [tipo] = await db
    .insert(tipoModeloDocumento)
    .values({ escritorioId, nome: "Testes" })
    .returning();
  const [modelo] = await db
    .insert(modeloDocumento)
    .values({
      escritorioId,
      tipoModeloDocumentoId: tipo.id,
      nome: "Instrumento",
    })
    .returning();
  const aplicacoes = await db
    .insert(modeloDocTipoAplicacao)
    .values([
      { escritorioId, nome: "Contrato", codigo: "contrato" },
      { escritorioId, nome: "Gerar", codigo: "gerar" },
    ])
    .returning();
  await db.insert(modeloDocAplicacao).values(
    aplicacoes.map(({ id }) => ({
      escritorioId,
      modeloDocumentoId: modelo.id,
      tipoAplicacaoId: id,
    })),
  );
  const { id: arquivoDocxId } = await salvarArquivo(ctx, {
    nome: "modelo.docx",
    bytes: modeloWord(),
    permitidos: ["docx"],
    maxBytes: 100000,
  });
  await db
    .insert(modeloDocumentoPf)
    .values({ escritorioId, modeloDocumentoId: modelo.id, arquivoDocxId });
  return { ctx, clientes, contrato, modelo };
}

it("gera os arquivos da ficha e mantém o histórico restrito ao atendimento do escritório", async () => {
  const { ctx, clientes, modelo } = await preparar();
  const escritorioId = BigInt(ctx.escritorioId);
  const profissional = await criarProfissional(db, escritorioId);
  await db
    .insert(tipoAtendimento)
    .values({ codigo: "AVULSO", nome: "Avulso" })
    .onConflictDoNothing();
  const [tipo] = await db
    .select()
    .from(tipoAtendimento)
    .where(eq(tipoAtendimento.codigo, "AVULSO"));
  const [ficha] = await db
    .insert(atendimento)
    .values({
      escritorioId,
      tipoAtendimentoId: tipo.id,
      clienteId: clientes[0].id,
      profissionalId: profissional.id,
    })
    .returning();
  const porta = {
    ...documentosDaFicha,
    gerarLote: (
      contexto: Contexto,
      id: bigint,
      pedidos: Parameters<typeof gerarDocumentosDaFicha>[2],
    ) => gerarDocumentosDaFicha(contexto, id, pedidos, conversor),
  };
  await expect(
    gerarDocumentosAtendimento(ctx, ficha.id, { modeloId: modelo.id }, porta),
  ).rejects.toMatchObject({ status: 404 });
  const [aplicacao] = await db
    .insert(modeloDocTipoAplicacao)
    .values({ escritorioId, nome: "Atendimento", codigo: "atendimento" })
    .returning();
  await db.insert(modeloDocAplicacao).values({
    escritorioId,
    modeloDocumentoId: modelo.id,
    tipoAplicacaoId: aplicacao.id,
  });

  const [id] = await gerarDocumentosAtendimento(
    ctx,
    ficha.id,
    {
      modeloId: modelo.id,
      validade: "2026-12-01",
      observacao: "Declaração de comparecimento",
    },
    porta,
  );
  expect(await porta.obter(db, escritorioId, ficha.id, id)).toMatchObject({
    docxId: expect.any(String),
    pdfId: expect.any(String),
  });
  expect(await porta.obter(db, escritorioId, ficha.id + 1n, id)).toBeNull();
  expect(
    await porta.listar(db, {
      escritorioId,
      atendimentoId: ficha.id,
      clienteId: ficha.clienteId,
    }),
  ).toMatchObject([
    { id, modelo: "Instrumento", possuiDocx: true, possuiPdf: true },
  ]);
  const [registro] = await db
    .select()
    .from(documento)
    .where(and(eq(documento.escritorioId, escritorioId), eq(documento.id, id)));
  expect(registro).toMatchObject({
    dtValidade: "2026-12-01",
    observacao: "Declaração de comparecimento",
  });
});

it("05/RN-DOC-010 05/RN-DOC-011 05/RN-DOC-020 05/RN-DOC-040 05/RN-DOC-041 05/RN-DOC-042: gera um Word e PDF privados por cliente e preserva gerações anteriores", async () => {
  const { ctx, contrato, modelo } = await preparar();
  const pedido = { modelosIds: [modelo.id] };
  const primeira = await gerarDocumentosContrato(
    ctx,
    contrato.id,
    pedido,
    conversor,
  );
  const segunda = await gerarDocumentosContrato(
    ctx,
    contrato.id,
    pedido,
    conversor,
  );
  expect(primeira).toHaveLength(2);
  const ids = [...primeira, ...segunda].flatMap((item) => [
    item.arquivoDocxId,
    item.arquivoPdfId,
  ]);
  expect(new Set(ids).size).toBe(8);
  expect(
    new Set([...primeira, ...segunda].map((item) => item.autenticador)).size,
  ).toBe(4);
  const docx = await abrirDocumentoContrato(
    ctx,
    contrato.id,
    primeira[0].id,
    "docx",
  );
  const xml = new PizZip(await docx.arrayBuffer())
    .file("word/document.xml")
    ?.asText();
  expect(xml).toContain("Ana &amp; Lima");
  expect(xml).not.toContain("Bruno");
  expect(docx.headers.get("content-disposition")).toContain(
    "Instrumento%20Ana%20%26%20Lima.docx",
  );
  expect(await db.select().from(contratoDocumento)).toHaveLength(4);
});

it("05/RN-DOC-042: protege o PDF e o acesso por escritório", async () => {
  const { ctx, clientes, contrato, modelo } = await preparar();
  const [item] = await gerarDocumentosContrato(
    ctx,
    contrato.id,
    { modelosIds: [modelo.id], clienteIds: [clientes[0].id] },
    conversor,
  );
  const leitor = {
    ...ctx,
    usuario: { ...ctx.usuario, isAdmin: false },
    permissoes: new Set(["contratos:ver", "contratos:ver-todos"]),
  };
  expect(
    (await abrirDocumentoContrato(leitor, contrato.id, item.id, "docx")).status,
  ).toBe(200);
  await expect(
    abrirDocumentoContrato(leitor, contrato.id, item.id, "pdf"),
  ).rejects.toMatchObject({ status: 403 });
  const outro = await criarEscritorio(db, { codigo: "documentos-externo" });
  await expect(
    abrirDocumentoContrato(
      { ...ctx, escritorioId: Number(outro.id) },
      contrato.id,
      item.id,
      "docx",
    ),
  ).rejects.toMatchObject({ status: 404 });
});

it("05/RN-DOC-010: permite o assistente do próprio contrato sem abrir edição de contratos alheios", async () => {
  const { ctx, clientes, contrato, modelo } = await preparar();
  const assistente = {
    ...ctx,
    usuario: { ...ctx.usuario, isAdmin: false },
    permissoes: new Set(["contratos-gerar:criar"]),
  };
  const pedido = {
    origem: "assistente" as const,
    modelosIds: [modelo.id],
    clienteIds: [clientes[0].id],
  };
  await expect(
    gerarDocumentosContrato(assistente, contrato.id, pedido, conversor),
  ).rejects.toMatchObject({ status: 404 });
  await db
    .update(tabelaContrato)
    .set({ criadoPor: BigInt(ctx.usuario.id) })
    .where(
      and(
        eq(tabelaContrato.escritorioId, contrato.escritorioId),
        eq(tabelaContrato.id, contrato.id),
      ),
    );
  const [gerado] = await gerarDocumentosContrato(
    assistente,
    contrato.id,
    pedido,
    conversor,
  );
  await expect(
    abrirDocumentoContrato(assistente, contrato.id, gerado.id, "docx"),
  ).rejects.toMatchObject({ status: 403 });
  const word = await abrirDocumentoContrato(
    assistente,
    contrato.id,
    gerado.id,
    "docx",
    "assistente",
  );
  expect(word.ok).toBe(true);
  expect((await word.arrayBuffer()).byteLength).toBeGreaterThan(0);
  await expect(
    abrirDocumentoContrato(
      assistente,
      contrato.id,
      gerado.id,
      "pdf",
      "assistente",
    ),
  ).rejects.toMatchObject({ status: 403 });
  const outroAutor = {
    ...assistente,
    usuario: { ...assistente.usuario, id: 702 },
  };
  await expect(
    abrirDocumentoContrato(
      outroAutor,
      contrato.id,
      gerado.id,
      "docx",
      "assistente",
    ),
  ).rejects.toMatchObject({ status: 404 });
});

it("05/RN-DOC-041: desfaz o armazenamento de todo o lote quando o último PDF é inválido", async () => {
  const { ctx, contrato, modelo } = await preparar();
  let chamadas = 0;
  await expect(
    gerarDocumentosContrato(
      ctx,
      contrato.id,
      { modelosIds: [modelo.id] },
      async () => (++chamadas === 2 ? Buffer.from("invalido") : conversor()),
    ),
  ).rejects.toMatchObject({ status: 422 });
  expect(await db.select().from(contratoDocumento)).toEqual([]);
  expect(await db.select().from(arquivo)).toHaveLength(1);
  expect(
    await readdir(join(pasta!, String(ctx.escritorioId), "2026", "11")),
  ).toHaveLength(1);
});

it("05/RN-DOC-001: data obrigatória ausente bloqueia todos os arquivos do pedido", async () => {
  const { ctx, contrato, modelo } = await preparar();
  await db
    .update(modeloDocumentoPf)
    .set({ dataNascimento: true })
    .where(eq(modeloDocumentoPf.modeloDocumentoId, modelo.id));
  await expect(
    gerarDocumentosContrato(
      ctx,
      contrato.id,
      { modelosIds: [modelo.id] },
      conversor,
    ),
  ).rejects.toMatchObject({ status: 422 });
  expect(await db.select().from(contratoDocumento)).toEqual([]);
  expect(await db.select().from(arquivo)).toHaveLength(1);
});

it("05/RN-DOC-012 05/RN-DOC-043: permite invalidar somente ao Admin e bloqueia download", async () => {
  const { ctx, clientes, contrato, modelo } = await preparar();
  const [gerado] = await gerarDocumentosContrato(
    ctx,
    contrato.id,
    { modelosIds: [modelo.id], clienteIds: [clientes[0].id] },
    conversor,
  );
  const socio = {
    ...ctx,
    usuario: { ...ctx.usuario, isAdmin: false, isSocio: true },
  };
  await expect(
    invalidarDocumentoContrato(socio, contrato.id, gerado.id),
  ).rejects.toMatchObject({ status: 403 });
  await invalidarDocumentoContrato(ctx, contrato.id, gerado.id);
  await expect(
    abrirDocumentoContrato(ctx, contrato.id, gerado.id, "docx"),
  ).rejects.toMatchObject({ status: 404 });
});

it("gera documentos avulsos por cliente e restringe o histórico ao autor", async () => {
  const { ctx, clientes, modelo } = await preparar();
  const itens = await gerarDocumentosAvulsos(
    ctx,
    {
      modelosIds: [modelo.id],
      clienteIds: clientes.map(({ id }) => id),
      objeto: "Pedido avulso",
    },
    conversor,
  );
  expect(itens).toHaveLength(2);
  expect(await db.select().from(documento)).toHaveLength(2);
  expect(
    await listarDocumentosAvulsos({
      ...ctx,
      usuario: { ...ctx.usuario, id: 702 },
    }),
  ).toEqual([]);
});

it("mantém o histórico e o armazenamento intactos quando uma conversão do lote falha", async () => {
  const { ctx, contrato, modelo } = await preparar();
  let chamadas = 0;
  await expect(
    gerarDocumentosContrato(
      ctx,
      contrato.id,
      { modelosIds: [modelo.id] },
      async () => {
        if (++chamadas === 2)
          throw new Error("Conversão fictícia indisponível");
        return conversor();
      },
    ),
  ).rejects.toThrow("Conversão fictícia indisponível");
  expect(await db.select().from(contratoDocumento)).toEqual([]);
  expect(await db.select().from(arquivo)).toHaveLength(1);
  expect(
    await readdir(join(pasta!, String(ctx.escritorioId), "2026", "11")),
  ).toHaveLength(1);
});

it("05/RN-DOC-011 05/RN-DOC-020 05/RN-DOC-021: gera um documento misto com blocos PF e PJ", async () => {
  const { ctx, clientes, contrato, modelo } = await preparar();
  const escritorioId = contrato.escritorioId;
  const [pj] = await db
    .insert(tipoPessoa)
    .values({ escritorioId, nome: "Jurídica", sigla: "PJ" })
    .returning();
  await db
    .update(pessoa)
    .set({ tipoPessoaId: pj.id })
    .where(
      and(eq(pessoa.escritorioId, escritorioId), eq(pessoa.id, clientes[1].id)),
    );
  const arquivo = await salvarArquivo(ctx, {
    nome: "misto.docx",
    bytes: modeloWord([
      "${objeto}",
      "${CLONE1_PF}",
      "PF: ${nome_cliente#1}",
      "${/CLONE1_PF}",
      "${CLONE2_PJ}",
      "PJ: ${nome_cliente#1}",
      "${/CLONE2_PJ}",
    ]),
    permitidos: ["docx"],
    maxBytes: 100000,
  });
  await db.insert(modeloDocumentoMisto).values({
    escritorioId,
    modeloDocumentoId: modelo.id,
    arquivoDocxId: arquivo.id,
  });
  await db
    .insert(documentoBaseContrato)
    .values({ escritorioId, modeloDocumentoId: modelo.id });
  const [item, ...outros] = await gerarDocumentosContrato(
    ctx,
    contrato.id,
    {},
    conversor,
  );
  const resposta = await abrirDocumentoContrato(
    ctx,
    contrato.id,
    item.id,
    "docx",
  );
  const xml = new PizZip(await resposta.arrayBuffer())
    .file("word/document.xml")
    ?.asText();
  expect(outros).toEqual([]);
  expect(xml).toContain("PF: Ana &amp; Lima");
  expect(xml).toContain("PJ: Bruno");
});

it("05/RN-DOC-011: só permite gerar em nome de representante principal cadastrado", async () => {
  const { ctx, clientes, contrato, modelo } = await preparar();
  const pedido = {
    modelosIds: [modelo.id],
    clienteIds: [clientes[0].id],
    usarRepresentantesIds: [clientes[0].id],
  };
  await expect(
    gerarDocumentosContrato(ctx, contrato.id, pedido, conversor),
  ).rejects.toMatchObject({ status: 422 });
  await db.insert(pessoaRepresentantesLegais).values({
    escritorioId: contrato.escritorioId,
    pessoaJuridicaId: clientes[0].id,
    representanteId: clientes[1].id,
    descricao: "Representante",
    principal: true,
  });
  const [item] = await gerarDocumentosContrato(
    ctx,
    contrato.id,
    pedido,
    conversor,
  );
  const resposta = await abrirDocumentoContrato(
    ctx,
    contrato.id,
    item.id,
    "docx",
  );
  expect(
    new PizZip(await resposta.arrayBuffer())
      .file("word/document.xml")
      ?.asText(),
  ).toContain("Bruno");
});

it("05/RN-DOC-030: numera as cláusulas 5.1 e 5.2 e preserva texto e estilo", async () => {
  const { ctx, clientes, contrato, modelo } = await preparar();
  const escritorioId = contrato.escritorioId;
  const word = await salvarArquivo(ctx, {
    nome: "clausulas.docx",
    bytes: modeloWord(["${informacoes_pagamento}"]),
    permitidos: ["docx"],
    maxBytes: 100000,
  });
  await db
    .update(modeloDocumentoPf)
    .set({ arquivoDocxId: word.id })
    .where(
      and(
        eq(modeloDocumentoPf.escritorioId, escritorioId),
        eq(modeloDocumentoPf.modeloDocumentoId, modelo.id),
      ),
    );
  await db
    .insert(contratoConfig)
    .values({ escritorioId, clausulaPagamento: 5 });
  const [opcao] = await db
    .insert(contratoPagamentoOpcao)
    .values({ escritorioId, nome: "Entrada", descricao1: "", descricaon: "" })
    .returning();
  await db.insert(contratoPagamentoParcela).values(
    ["Entrada & sinal", "Saldo"].map((descritivo) => ({
      escritorioId,
      contratoId: contrato.id,
      contratoOpcaoPagamentoId: opcao.id,
      descritivo,
    })),
  );
  const [item] = await gerarDocumentosContrato(
    ctx,
    contrato.id,
    { modelosIds: [modelo.id], clienteIds: [clientes[0].id] },
    conversor,
  );
  const resposta = await abrirDocumentoContrato(
    ctx,
    contrato.id,
    item.id,
    "docx",
  );
  const xml = new PizZip(await resposta.arrayBuffer())
    .file("word/document.xml")
    ?.asText();
  expect(xml).toMatch(/<w:b\s*\/><w:sz w:val="20"\/><\/w:rPr><w:t[^>]*>5\.1 /u);
  expect(xml).toContain("Entrada &amp; sinal");
  expect(xml).toMatch(/<w:b\s*\/><w:sz w:val="20"\/><\/w:rPr><w:t[^>]*>5\.2 /u);
  expect(xml).toContain('w:ascii="Calibri Light"');
});
