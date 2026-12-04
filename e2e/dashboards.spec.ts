import { expect, test } from "@playwright/test";
import { prepararConta } from "./fixtures-acesso";

test("abre os painéis de agenda e atendimento e filtra o mês", async ({
  page,
}) => {
  await prepararConta(page);

  for (const painel of ["agendamento", "atendimento"]) {
    await page.goto(`/dashboard/${painel}`);
    await expect(
      page.getByRole("heading", { name: `Dashboard de ${painel}` }),
    ).toBeVisible();
    await expect(page.getByText("Total bruto", { exact: true })).toBeVisible();
    await page.getByLabel("Mês", { exact: true }).selectOption("02");
    const consulta = page.waitForResponse((resposta) => {
      const url = new URL(resposta.url());
      return (
        url.pathname === `/api/tarefas/dashboard/${painel}` &&
        url.searchParams.get("mes") === "02"
      );
    });
    await page.getByRole("button", { name: "Buscar", exact: true }).click();
    expect((await consulta).ok()).toBe(true);
    await expect(page.getByText("Total bruto", { exact: true })).toBeVisible();
  }
});
