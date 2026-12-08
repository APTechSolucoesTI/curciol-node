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
    await expect(
      page.getByText(/Valor bruto (agendado|dos atendimentos)/),
    ).toBeVisible();
    await page.getByRole("button", { name: "Filtros", exact: true }).click();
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
    const filtros = page.getByRole("button", { name: "Filtros", exact: true });
    await filtros.click();
    await page.getByRole("combobox", { name: "Período", exact: true }).click();
    await page
      .getByRole("option", { name: "Todo o período", exact: true })
      .click();
    await expect(
      page.getByRole("combobox", { name: "Mês", exact: true }),
    ).toHaveCount(0);
    const historico = page.waitForResponse((resposta) => {
      const url = new URL(resposta.url());
      return (
        url.pathname === `/api/tarefas/dashboard/${painel}` &&
        url.searchParams.get("periodo") === "todos" &&
        !url.searchParams.has("mes") &&
        !url.searchParams.has("ano")
      );
    });
    await page.getByRole("button", { name: "Buscar", exact: true }).click();
    expect((await historico).ok()).toBe(true);
    await expect(
      page.getByRole("status", { name: "Período aplicado" }),
    ).toContainText("Todo o período");
  }
});

test("renderiza os sete painéis e aplica o período financeiro sob demanda", async ({
  page,
}) => {
  test.setTimeout(150_000);
  await prepararConta(page);
  const paineis = [
    ["agendamento", "Agendamentos no período"],
    ["atendimento", "Atendimentos no período"],
    ["contas-caixa", "Saldo instantâneo total"],
    ["contas-a-receber", "Total a receber"],
    ["contas-a-pagar", "Total a pagar"],
    ["contas-recebidas", "Total de entradas"],
    ["contas-pagas", "Total de saídas"],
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
      await expect(page.getByText(painel, { exact: true })).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      if (colorScheme === "dark")
        await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    }
  }
  const antes = await page
    .getByRole("status", { name: "Período aplicado" })
    .textContent();
  await page.getByRole("button", { name: "Filtros", exact: true }).click();
  await page.getByRole("combobox", { name: "Período do extrato" }).click();
  await page
    .getByRole("option", { name: "Todo o período", exact: true })
    .click();
  await expect(
    page.getByRole("status", { name: "Período aplicado" }),
  ).toHaveText(antes!);
  const historico = page.waitForResponse((resposta) => {
    const url = new URL(resposta.url());
    return (
      url.pathname === "/api/financeiro/dashboard-contas-pagas" &&
      url.searchParams.get("periodo") === "todos" &&
      !url.searchParams.has("inicio")
    );
  });
  await page.getByRole("button", { name: "Buscar", exact: true }).click();
  expect((await historico).ok()).toBe(true);
  await expect(
    page.getByRole("status", { name: "Período aplicado" }),
  ).not.toHaveText(antes!);
  await expect(
    page.getByRole("status", { name: "Período aplicado" }),
  ).toContainText("Todo o período");
});

test("mostra os pilotos preenchidos e usa o hexadecimal cadastrado no ranking", async ({
  page,
}, resultado) => {
  test.setTimeout(90_000);
  await prepararConta(page);
  const ranking = [
    {
      nome: "Consultas – Agenda Centro",
      id: "1",
      cor: "#146A63",
      valor: "8120.44",
    },
    {
      nome: "Atendimento Jurídico Regional",
      id: "2",
      cor: "#704DA5",
      valor: "4540.00",
    },
    { nome: "Agenda Norte", id: "3", cor: "#B15A21", valor: "1339.56" },
  ];
  await page.route("**/api/tarefas/dashboard/agendamento?**", (route) =>
    route.fulfill({
      json: {
        filtro: { ano: "2026", mes: "12", agendaId: null },
        quantidade: 39,
        totalBruto: "14000.00",
        porAgenda: ranking,
        porProcedimento: [{ nome: "Consulta", valor: "14000.00" }],
        porParceiro: [],
        porMes: [{ mes: "2026-12", quantidade: 39 }],
        porDia: [4, 9, 5, 13, 8].map((quantidade, i) => ({
          dia: `2026-12-0${i + 1}`,
          quantidade,
        })),
      },
    }),
  );
  const porDia = ["1000.00", "4000.00", "2400.00"].map((valor, i) => ({
    dia: `2026-12-0${i + 1}`,
    valor,
  }));
  await page.route("**/api/financeiro/dashboard-contas-pagas?**", (route) =>
    route.fulfill({
      json: {
        compensado: "7400.00",
        pendente: "1100.00",
        total: "8500.00",
        porMes: [{ mes: "2026-12", valor: "8500.00" }],
        seriesCompensadas: {
          porDia,
          porMes: [{ mes: "2026-12", valor: "7400.00" }],
          porCategoria: [
            { id: "1", nome: "Fornecedores", valor: "5000.00" },
            { id: "2", nome: "Operação", valor: "2400.00" },
          ],
        },
      },
    }),
  );
  for (const [width, colorScheme] of [
    [1440, "light"],
    [768, "light"],
    [390, "dark"],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme });
    await page.goto("/dashboard/agendamento");
    const agenda = page.getByRole("region", { name: "Valor por agenda" });
    await expect(agenda.locator("dd span").first()).toHaveCSS(
      "background-color",
      "rgb(20, 106, 99)",
    );
    if (process.env.CURCIOL_CAPTURAR_DASHBOARDS === "1")
      await page.screenshot({
        fullPage: true,
        path: resultado.outputPath(`agendamento-${width}.png`),
      });
    await page.goto("/dashboard/contas-pagas");
    const dia = page.getByRole("button", { name: "Dia", exact: true });
    const mes = page.getByRole("button", { name: "Mês", exact: true });
    await expect(dia).toHaveAttribute("aria-pressed", "true");
    await mes.click();
    await expect(mes).toHaveAttribute("aria-pressed", "true");
    await dia.click();
    await page.getByRole("button", { name: "Ver dados", exact: true }).click();
    await expect(
      page.locator("dt").filter({ hasText: "03/12/2026" }),
    ).toBeVisible();
    if (process.env.CURCIOL_CAPTURAR_DASHBOARDS === "1")
      await page.screenshot({
        fullPage: true,
        path: resultado.outputPath(`contas-pagas-${width}.png`),
      });
  }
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
