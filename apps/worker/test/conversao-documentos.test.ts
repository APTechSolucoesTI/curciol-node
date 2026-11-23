import { setTimeout as esperar } from "node:timers/promises";
import { expect, it, vi } from "vitest";
import {
  enfileirarConversaoPdf,
  esperarConversaoPdf,
  expurgarConversoesPdf,
  processarConversaoPdf,
} from "@curciol/core/contratos/conversao-documentos";
import {
  criarEscritorio,
  garantirUsuarioTeste,
} from "../../../packages/db/test/fixtures.ts";
import { dbTeste } from "../../../packages/db/test/setup.ts";

async function preparar() {
  const [escritorio, outro] = await Promise.all([
    criarEscritorio(dbTeste, { codigo: "pdf" }),
    criarEscritorio(dbTeste, { codigo: "pdf-outro" }),
  ]);
  await garantirUsuarioTeste(dbTeste, 10);
  await garantirUsuarioTeste(dbTeste, 11);
  return {
    ctx: {
      db: dbTeste,
      escritorioId: Number(escritorio.id),
      usuario: { id: 10 },
    },
    outro: Number(outro.id),
  };
}

it("usa a fila local, aguarda o PDF e limita a consulta ao escritório e solicitante", async () => {
  const { ctx, outro } = await preparar();
  const docx = Buffer.from("docx da fila");
  const pdf = Buffer.from("%PDF-1.4");
  const id = await enfileirarConversaoPdf(ctx, docx);
  await expect(
    esperarConversaoPdf({ ...ctx, escritorioId: outro }, id),
  ).rejects.toMatchObject({ status: 404 });
  await expect(
    esperarConversaoPdf({ ...ctx, usuario: { id: 11 } }, id),
  ).rejects.toMatchObject({ status: 404 });
  const pronto = esperarConversaoPdf(ctx, id);
  const converter = vi.fn(async () => pdf);
  await Promise.all([
    processarConversaoPdf(dbTeste, converter),
    processarConversaoPdf(dbTeste, converter),
  ]);
  expect(await pronto).toEqual(pdf);
  expect(converter).toHaveBeenCalledExactlyOnceWith(docx);
});

it("conclui a falha com erro público genérico e expurga os dados temporários", async () => {
  const { ctx } = await preparar();
  const id = await enfileirarConversaoPdf(ctx, Buffer.from("entrada"));
  await processarConversaoPdf(dbTeste, async () => {
    throw new Error("detalhes privados");
  });
  await expect(esperarConversaoPdf(ctx, id)).rejects.toMatchObject({
    status: 422,
    message: "Não foi possível converter o documento em PDF.",
  });
  await expurgarConversoesPdf(dbTeste, new Date(Date.now() + 2 * 3_600_000));
  await expect(esperarConversaoPdf(ctx, id)).rejects.toMatchObject({
    status: 404,
  });
});

it("processa o pedido mais antigo mesmo quando pertence ao escritório de maior id", async () => {
  const { ctx, outro } = await preparar();
  const primeiro = Buffer.from("pedido mais antigo");
  const maiorEscritorio = Math.max(ctx.escritorioId, outro);
  const menorEscritorio = Math.min(ctx.escritorioId, outro);
  await enfileirarConversaoPdf(
    { ...ctx, escritorioId: maiorEscritorio },
    primeiro,
  );
  await enfileirarConversaoPdf(
    { ...ctx, escritorioId: menorEscritorio },
    Buffer.from("pedido posterior"),
  );
  const converter = vi.fn(async () => Buffer.from("%PDF-1.4"));
  await processarConversaoPdf(dbTeste, converter);
  expect(converter).toHaveBeenCalledExactlyOnceWith(primeiro);
});

it("mantém a consulta em uma espera saudável que passa de 70 segundos", async () => {
  const { ctx } = await preparar();
  const id = await enfileirarConversaoPdf(
    ctx,
    Buffer.from("aguardando a fila"),
  );
  const inicio = Date.now();
  const relogio = vi.spyOn(Date, "now").mockReturnValue(inicio);
  try {
    const pdf = Buffer.from("%PDF-1.4");
    const resposta = esperarConversaoPdf(ctx, id).catch(
      (erro: unknown) => erro,
    );
    relogio.mockReturnValue(inicio + 80_000);
    await esperar(550);
    await processarConversaoPdf(dbTeste, async () => pdf);
    expect(await resposta).toEqual(pdf);
  } finally {
    relogio.mockRestore();
  }
});
