import { expect, test } from "@playwright/test";
import { criarDb } from "../packages/db/src/client.ts";
import { criarCliente } from "../packages/db/test/fixtures.ts";
import { urlBancoE2e } from "./ambiente";
import { prepararConta } from "./fixtures-acesso";

test("13/RN-SEG-001: troca de escritório isola a listagem e os detalhes", async ({
  page,
}) => {
  const conta = await prepararConta(page, true);
  const [segunda] = conta.outras;
  const db = criarDb(urlBancoE2e());
  const [clienteA, clienteB] = await Promise.all([
    criarCliente(db, conta.unidade.id, { nome: "Cliente da primeira unidade" }),
    criarCliente(db, segunda.id, { nome: "Cliente da segunda unidade" }),
  ]).finally(() => db.$client.end({ timeout: 2 }));

  const clientes = "/pessoas/clientes";
  const detalhe = (id: bigint) => page.request.get(`/api${clientes}/${id}`);
  await page.goto(clientes);
  await expect(page.getByText(clienteA.nome, { exact: true })).toBeVisible();
  await expect(page.getByText(clienteB.nome, { exact: true })).toHaveCount(0);
  expect((await detalhe(clienteA.id)).status()).toBe(200);
  expect((await detalhe(clienteB.id)).status()).toBe(404);

  await page.getByRole("button", { name: "Trocar escritório" }).click();
  const troca = page.waitForResponse(
    (resposta) =>
      resposta.request().method() === "POST" &&
      new URL(resposta.url()).pathname === "/api/acesso/escritorio",
  );
  await page.getByRole("menuitem", { name: segunda.nome, exact: true }).click();
  expect((await troca).ok()).toBe(true);
  await page.waitForURL("/");

  await page.goto(clientes);
  await expect(page.getByText(clienteB.nome, { exact: true })).toBeVisible();
  await expect(page.getByText(clienteA.nome, { exact: true })).toHaveCount(0);
  expect((await detalhe(clienteB.id)).status()).toBe(200);
  expect((await detalhe(clienteA.id)).status()).toBe(404);
});
