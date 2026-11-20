import { expect, test } from "@playwright/test";
import { cepCache } from "../packages/db/src/schema/index.ts";
import { criarDb } from "../packages/db/src/client.ts";
import { urlBancoE2e } from "./ambiente";
import { prepararConta } from "./fixtures-acesso";

test("01/RN-PES-040, 01/RN-PES-050 e 01/RN-PES-091: cadastra cliente com contato principal e endereço por CEP", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await prepararConta(page);
  const db = criarDb(urlBancoE2e());
  try {
    await db
      .insert(cepCache)
      .values({
        cep: "13010001",
        cidadeId: 1n,
        cidade: "Campinas",
        uf: "SP",
        codigoIbge: "3509502",
        bairro: "Centro",
        rua: "Rua de Teste",
      })
      .onConflictDoNothing();
  } finally {
    await db.$client.end({ timeout: 2 });
  }
  await page.goto("/pessoas/clientes");
  await page.getByRole("button", { name: "Novo cliente" }).click();
  const sheet = page.getByRole("dialog", { name: "Cadastro de cliente" });
  await sheet
    .getByRole("textbox", { name: "Nome", exact: true })
    .fill("Cliente E2E");
  await sheet.getByLabel("CPF", { exact: true }).fill("111.444.777-35");
  await sheet
    .getByLabel("Telefone principal", { exact: true })
    .fill("19998765432");
  await sheet.getByRole("tab", { name: "Endereços" }).click();
  await sheet.getByRole("button", { name: "Adicionar endereço" }).click();
  await sheet
    .getByRole("textbox", { name: "CEP", exact: true })
    .fill("13010-001");
  await sheet.getByRole("button", { name: "Buscar CEP" }).click();
  await expect(
    sheet.getByRole("textbox", { name: "Rua", exact: true }),
  ).toHaveValue("Rua de Teste", { timeout: 15000 });
  await sheet.getByRole("textbox", { name: "Número", exact: true }).fill("100");
  const detalhe = page.waitForResponse(
    (resposta) =>
      resposta.request().method() === "GET" &&
      /^\/api\/pessoas\/clientes\/\d+$/.test(new URL(resposta.url()).pathname),
    { timeout: 45_000 },
  );
  await sheet.getByRole("button", { name: "Salvar cadastro" }).click();
  await expect(
    page.getByRole("status").getByText("Cadastro salvo."),
  ).toBeVisible({ timeout: 15000 });
  expect((await detalhe).ok()).toBe(true);
  await expect(
    sheet.getByRole("textbox", { name: "Rua", exact: true }),
  ).toHaveValue("Rua de Teste", { timeout: 15000 });
  await sheet.getByRole("tab", { name: "Contatos" }).click();
  await expect(sheet.getByLabel("Telefone", { exact: true })).toHaveValue(
    "(19) 99876-5432",
  );
  await page.setViewportSize({ width: 768, height: 1024 });
  await expect(
    sheet.getByRole("tab", { name: "Contatos", selected: true }),
  ).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    768,
  );
});

test("01/RN-PES-062: cadastra representante no celular e retorna ao vínculo no cliente", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "dark" });
  await prepararConta(page);
  await page.goto("/pessoas/clientes");
  await page.getByRole("button", { name: "Novo cliente" }).click();
  const cliente = page.getByRole("dialog", { name: "Cadastro de cliente" });
  await cliente
    .getByRole("textbox", { name: "Nome", exact: true })
    .fill("Cliente com representante");
  await cliente.getByLabel("RG/CIN", { exact: true }).fill("11.111.111");
  await cliente.getByRole("tab", { name: "Representantes legais" }).click();
  await cliente.getByRole("button", { name: "Novo representante" }).click();
  const representante = page.getByRole("dialog", {
    name: "Cadastro de representante legal",
  });
  await representante
    .getByRole("textbox", { name: "Nome", exact: true })
    .fill("Representante E2E");
  await representante.getByLabel("RG/CIN", { exact: true }).fill("22.222.222");
  await representante.getByRole("button", { name: "Salvar cadastro" }).click();
  await expect(representante).toBeHidden({ timeout: 15000 });
  await expect(
    cliente.getByLabel("Representante legal", { exact: true }),
  ).toHaveValue("REPRESENTANTE E2E");
  await cliente
    .getByRole("textbox", { name: "Descrição do vínculo" })
    .fill("Responsável");
  await cliente.getByRole("button", { name: "Salvar cadastro" }).click();
  await expect(
    cliente.getByRole("status").getByText("Cadastro salvo."),
  ).toBeVisible({ timeout: 15000 });
  await expect(
    cliente.getByLabel("Representante legal", { exact: true }),
  ).toHaveValue("REPRESENTANTE E2E");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
});
