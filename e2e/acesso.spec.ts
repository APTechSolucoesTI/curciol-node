import { expect, test, type Page } from "@playwright/test";
import { eq } from "drizzle-orm";
import { criarDb } from "../packages/db/src/client.ts";
import { grupo, usuarioGrupo } from "../packages/db/src/schema/index.ts";
import { prepararConta } from "./fixtures-acesso";
import { urlBancoE2e } from "./ambiente";

function aguardarPost(page: Page, caminho: string) {
  return page.waitForResponse(
    (r) =>
      r.request().method() === "POST" && new URL(r.url()).pathname === caminho,
    { timeout: 45_000 },
  );
}

test("11/RN-ACE-021: exige login ao abrir página operacional", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/financeiro/contas-a-receber");
  await expect(page).toHaveURL(/\/login(?:\?|$)/);
  await expect(
    page.getByRole("heading", { name: "Entrar no Curciol" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Esqueci a senha" }),
  ).toBeVisible();
});

test("11/RN-ACE-008 e 11/RN-ACE-025: grupo, escolha de escritório e retorno à tela autorizada", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await prepararConta(page);
  const conta = await prepararConta(undefined, true);
  const nome = "Financeiro limitado " + conta.login;
  await page.goto("/administracao/grupos");
  await page.getByRole("button", { name: "Novo grupo" }).click();
  const painel = page.getByRole("dialog", { name: "Novo grupo" });
  await painel.getByLabel("Nome", { exact: true }).fill(nome);
  await painel.getByLabel("Buscar telas").fill("Contas a receber");
  const financeiro = painel.getByRole("group", {
    name: "Financeiro",
    exact: true,
  });
  await financeiro
    .getByRole("checkbox", { name: "Ver Contas a receber", exact: true })
    .click();
  const cadastro = aguardarPost(page, "/api/administracao/acoes");
  await painel.getByRole("button", { name: "Salvar", exact: true }).click();
  expect((await cadastro).ok()).toBe(true);
  await expect(
    page.getByRole("status").getByText("Cadastro salvo."),
  ).toBeVisible({ timeout: 15000 });
  const db = criarDb(urlBancoE2e());
  try {
    const [novo] = await db.select().from(grupo).where(eq(grupo.nome, nome));
    await db
      .insert(usuarioGrupo)
      .values({ usuarioId: conta.conta.id, grupoId: novo.id });
  } finally {
    await db.$client.end({ timeout: 2 });
  }

  await page.context().clearCookies();
  await page.goto("/financeiro/contas-a-receber");
  await expect(page).toHaveURL(/\/login\?proximo=/);
  await page.getByLabel("Usuário").fill(conta.login);
  await page.getByLabel("Senha", { exact: true }).fill(conta.senha);
  const login = aguardarPost(page, "/api/acesso/login");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  expect((await login).ok()).toBe(true);
  await expect(
    page.getByRole("heading", { name: "Escolha o escritório" }),
  ).toBeVisible({ timeout: 15000 });
  const escolha = aguardarPost(page, "/api/acesso/escritorio");
  await page
    .getByRole("button", { name: conta.unidade.nome, exact: true })
    .click();
  expect((await escolha).ok()).toBe(true);
  await page.waitForURL(/\/financeiro\/contas-a-receber$/, {
    waitUntil: "domcontentloaded",
    timeout: 30_000,
  });
  const menu = page.getByRole("navigation", { name: "Menu principal" });
  const secoes = menu.getByRole("heading", { level: 2 });
  await expect(secoes).toHaveCount(1);
  await expect(secoes.first()).toHaveAccessibleName("Financeiro");
  const links = menu.getByRole("link");
  await expect(links).toHaveCount(2);
  await expect(links.first()).toHaveAccessibleName("Contas a receber");
  await expect(links.last()).toHaveAccessibleName("Preferências");
  await expect(
    page.getByRole("button", { name: "Trocar escritório" }),
  ).toBeVisible();
  await page.goto("/administracao/grupos");
  await expect(page.getByText("Acesso restrito")).toBeVisible();
});
