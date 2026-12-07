import { expect, test } from "@playwright/test";
import { prepararConta } from "./fixtures-acesso";

const areas = [
  "Agendamentos",
  "Atendimento",
  "Pessoas",
  "Documentos",
  "Processos",
  "Tarefas",
  "Contratos",
  "Financeiro",
  "Dashboard",
  "Configurações",
  "Administração",
];

test("exibe o menu na ordem definida e abre uma página do módulo", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await prepararConta(page);
  await page.goto("/");
  const menu = page.getByRole("navigation", { name: "Menu principal" });
  await expect(menu.getByRole("heading", { level: 2 })).toHaveText(areas);
  await menu.getByText("Pessoas", { exact: true }).click();
  const [clientes] = await Promise.all([
    page.waitForResponse(
      (resposta) =>
        resposta.request().method() === "GET" &&
        new URL(resposta.url()).pathname === "/api/pessoas/clientes",
      { timeout: 75_000 },
    ),
    menu.getByRole("link", { name: "Clientes", exact: true }).click(),
  ]);
  expect(clientes.ok()).toBe(true);
  await expect(page).toHaveURL(/\/pessoas\/clientes$/);
  await expect(
    page.getByRole("heading", { name: "Clientes", level: 1 }),
  ).toBeVisible();
  await expect(page.getByText("Nenhum cadastro encontrado")).toBeVisible();
  await expect(
    menu.getByRole("link", { name: "Clientes", exact: true }),
  ).toHaveAttribute("aria-current", "page");
});

test("alterna e preserva o tema em uma nova navegação", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await prepararConta(page);
  await page.goto("/");
  await page.getByRole("combobox", { name: "Tema" }).click();
  await page.getByRole("option", { name: "Escuro" }).click();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  await page.getByRole("combobox", { name: "Tema" }).click();
  await page.getByRole("option", { name: "Claro" }).click();
  await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
});

test("abre o menu no celular e fecha o painel ao escolher um item", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await prepararConta(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir menu" }).click();
  const painel = page.getByRole("dialog", { name: "Menu principal" });
  await expect(painel).toBeVisible();
  await painel.getByRole("link", { name: "Agenda", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Agenda", level: 1 }),
  ).toBeVisible();
  await expect(painel).toBeHidden();
});

test("mantém a marca e os controles separados na barra superior do celular", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await prepararConta(page);
  await page.goto("/pessoas/clientes");
  const barra = page.getByRole("banner");
  const marca = barra.getByText("Curciol", { exact: true });
  const conta = barra.getByRole("button", { name: "Menu da conta" });
  await expect(barra.getByRole("button", { name: /^APChat/ })).toBeVisible();
  await expect(barra.getByRole("button", { name: /^APMail/ })).toBeVisible();
  await expect(conta).toBeVisible();
  const marcaBox = await marca.boundingBox();
  const contaBox = await conta.boundingBox();
  expect(marcaBox!.x + marcaBox!.width).toBeLessThanOrEqual(contaBox!.x);
  await expect(barra.getByRole("combobox", { name: "Tema" })).toBeVisible();
});
