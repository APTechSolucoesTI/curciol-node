import { expect, test } from "@playwright/test";
import { prepararConta } from "./fixtures-acesso";

test("configura tipo de profissional com exigência de registro", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.emulateMedia({ colorScheme: "dark" });
  await prepararConta(page);
  await page.goto("/configuracoes/geral/tipos-de-profissional");
  await page.getByRole("button", { name: "Novo tipo de profissional" }).click();
  const painel = page.getByRole("dialog", {
    name: "Novo tipo de profissional",
  });
  await painel
    .getByRole("textbox", { name: "Nome", exact: true })
    .fill("Advogado E2E");
  await painel.getByRole("checkbox", { name: "Exige registro" }).check();
  await painel.getByRole("button", { name: "Salvar" }).click();
  const linha = page.getByRole("row").filter({ hasText: "Advogado E2E" });
  await expect(linha.getByText("Sim", { exact: true })).toBeVisible({
    timeout: 15000,
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    768,
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    page.getByRole("button", { name: "Novo tipo de profissional" }),
  ).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
});
