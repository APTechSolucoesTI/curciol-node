import { expect, test } from "@playwright/test";
import { prepararConta } from "./fixtures-acesso";

test("sincronização bloqueia o botão enquanto o cron está em andamento", async ({
  page,
}, info) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "dark" });
  await prepararConta(page);
  let emAndamento = true;
  let pedidos = 0;
  await page.route("**/api/publicacoes/sincronizacao", (route) =>
    route.fulfill({ json: { emAndamento } }),
  );
  await page.route("**/api/publicacoes/sincronizar", (route) => {
    pedidos++;
    return route.fulfill({
      json: { novas: 1, existentes: 0, classificadas: 1 },
    });
  });
  await page.goto("/processos/publicacoes");
  const botao = page.getByRole("button", { name: "Sincronizar publicações" });
  const status = page.locator("form").getByRole("status");
  await expect(status).toHaveText("Sincronização em andamento");
  await expect(botao).toBeDisabled();
  emAndamento = false;
  await expect(botao).toBeEnabled({ timeout: 10_000 });
  await page.getByLabel("Data inicial").fill("22112026");
  await expect(page.getByLabel("Data inicial")).toHaveValue("22/11/2026");
  await page.getByLabel("Data final").fill("23112026");
  await expect(page.getByLabel("Data final")).toHaveValue("23/11/2026");
  await botao.focus();
  await page.keyboard.press("Enter");
  await expect(status).toContainText("Novas: 1");
  expect(pedidos).toBe(1);
  for (const quadro of [
    { width: 390, height: 844, esquema: "dark" },
    { width: 768, height: 1024, esquema: "light" },
    { width: 1280, height: 900, esquema: "dark" },
  ] as const) {
    await page.setViewportSize({ width: quadro.width, height: quadro.height });
    await page.emulateMedia({ colorScheme: quadro.esquema });
    await expect(botao).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(quadro.width);
    if (process.env.CURCIOL_VISUAL_PUBLICACOES === "1")
      await page.screenshot({
        path: info.outputPath(`publicacoes-${quadro.width}.png`),
      });
  }
});
