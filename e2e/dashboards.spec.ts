import { expect, test } from "@playwright/test";
import { prepararConta } from "./fixtures-acesso";

test("abre agenda e atendimento e aplica o mês escolhido pelo teclado", async ({
  page,
}) => {
  await prepararConta(page);
  for (const painel of ["agendamento", "atendimento"]) {
    await page.goto(`/dashboard/${painel}`);
    await expect(
      page.getByRole("heading", { name: `Dashboard de ${painel}` }),
    ).toBeVisible();
    await expect(page.getByText("Total bruto", { exact: true })).toBeVisible();
    const seletor = page.getByRole("combobox", { name: "Mês", exact: true });
    await seletor.focus();
    await seletor.press("Enter");
    await page.getByRole("option", { name: "fevereiro", exact: true }).click();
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

test("renderiza os sete painéis e aplica o período financeiro sob demanda", async ({
  page,
}, resultado) => {
  test.setTimeout(150_000);
  await prepararConta(page);
  const paineis = [
    ["agendamento", "Total por procedimento"],
    ["atendimento", "Total por procedimento"],
    ["contas-caixa", "Saldo não compensado"],
    ["contas-a-receber", "Total de contas por categoria"],
    ["contas-a-pagar", "Total de contas por categoria"],
    ["contas-recebidas", "Movimentação compensada por dia"],
    ["contas-pagas", "Movimentação compensada por dia"],
  ];
  for (const [width, colorScheme] of [
    [1280, "light"],
    [768, "light"],
    [390, "dark"],
  ] as const) {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width, height: 900 });
    for (const [slug, painel] of paineis) {
      await page.goto("/dashboard/" + slug);
      await expect(
        page.getByRole("heading", { name: painel, exact: true }),
      ).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      if (colorScheme === "dark")
        await expect(page.locator("html")).toHaveClass(/\bdark\b/);
      if (
        process.env.CURCIOL_CAPTURAR_DASHBOARDS === "1" &&
        ["agendamento", "contas-pagas"].includes(slug)
      ) {
        await page.screenshot({
          fullPage: true,
          path: resultado.outputPath(`${slug}-${width}.png`),
        });
      }
    }
  }
  const antes = await page
    .getByRole("status", { name: "Período aplicado" })
    .textContent();
  await page.getByRole("radio", { name: "Mês passado" }).click();
  await expect(
    page.getByRole("status", { name: "Período aplicado" }),
  ).toHaveText(antes!);
  await page.getByRole("button", { name: "Buscar" }).click();
  await expect(
    page.getByRole("status", { name: "Período aplicado" }),
  ).not.toHaveText(antes!);
});

test("exibe carregamento, erro recuperável, valores negativos e acesso restrito", async ({
  page,
}, resultado) => {
  await prepararConta(page);
  let liberar!: () => void;
  const primeira = new Promise<void>((resolve) => {
    liberar = resolve;
  });
  let codigo = 0;
  await page.route(
    "**/api/financeiro/dashboard-contas-caixa",
    async (route) => {
      if (codigo === 0) await primeira;
      if (codigo !== 200) {
        await route.fulfill({
          status: codigo,
          json: { erro: { mensagem: "Falha de teste" } },
        });
        return;
      }
      await route.fulfill({
        json: {
          saldo: "90.00",
          saldoNaoCompensado: "-15.00",
          porTipo: [
            { tipo: "banco", saldo: "90.00", saldoNaoCompensado: "-25.00" },
            { tipo: "dinheiro", saldo: "0.00", saldoNaoCompensado: "10.00" },
          ],
        },
      });
    },
  );
  await page.goto("/dashboard/contas-caixa");
  await expect(
    page.getByRole("status", { name: "Carregando dashboard" }),
  ).toBeVisible();
  codigo = 503;
  liberar();
  const tentar = page.getByRole("button", { name: "Tentar novamente" });
  await expect(tentar).toBeVisible();
  codigo = 200;
  await tentar.click();
  const grafico = page.getByRole("region", {
    name: "Saldo não compensado",
    exact: true,
  });
  await expect(grafico.getByText(/-.*25,00/)).toBeVisible();
  if (process.env.CURCIOL_CAPTURAR_DASHBOARDS === "1") {
    await page.screenshot({
      fullPage: true,
      path: resultado.outputPath("contas-caixa-com-saldo.png"),
    });
  }
  codigo = 403;
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Acesso restrito" }),
  ).toBeVisible();
  await expect(grafico).toHaveCount(0);
});
