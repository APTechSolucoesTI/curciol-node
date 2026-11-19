import { expect, test } from "@playwright/test";

test("sino mostra a contagem e atualiza após marcar uma notificação", async ({
  page,
  context,
}) => {
  await context.addCookies([
    {
      name: "curciol_csrf",
      value: "token-teste",
      url: "http://127.0.0.1:3102",
    },
  ]);
  let lida = false;
  const id = "10";
  await page.route("**/api/topo", (route) =>
    route.fulfill({
      json: {
        notificacoes: {
          naoLidas: lida ? 0 : 1,
          itens: [
            {
              id,
              titulo: "Atualização",
              mensagem: "Registro disponível",
              link: null,
              icone: null,
              lidaEm: lida ? new Date().toISOString() : null,
              criadoEm: new Date().toISOString(),
            },
          ],
        },
        apchat: 0,
        apmail: 0,
      },
      headers: { etag: lida ? '"lida"' : '"pendente"' },
    }),
  );
  await page.route("**/api/topo/notificacoes/10", async (route) => {
    expect(route.request().method()).toBe("PATCH");
    expect(route.request().headers()["x-csrf-token"]).toBe("token-teste");
    lida = true;
    await route.fulfill({ status: 204 });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Notificações, 1 não lida" }).click();
  await expect(page.getByText("Registro disponível")).toBeVisible();
  await page
    .getByRole("button", { name: "Marcar Atualização como lida" })
    .click();
  await expect(
    page.getByRole("button", { name: "Notificações", exact: true }),
  ).toBeVisible();
});

test("13/RN-PERF-005: o sino envia ETag ao retomar e pausa a consulta com aba oculta", async ({
  page,
}) => {
  await page.clock.install();
  const chamadas: (string | undefined)[] = [];
  await page.route("**/api/topo", async (route) => {
    const etag = route.request().headers()["if-none-match"];
    chamadas.push(etag);
    if (etag)
      return route.fulfill({ status: 304, headers: { etag: '"topo"' } });
    return route.fulfill({
      json: { notificacoes: { naoLidas: 0, itens: [] }, apchat: 0, apmail: 0 },
      headers: { etag: '"topo"' },
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Notificações", exact: true }).click();
  await expect(page.getByText("Nenhuma notificação")).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.clock.fastForward(30_000);
  expect(chamadas).toEqual([undefined]);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "visible",
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => chamadas).toEqual([undefined, '"topo"']);
});
