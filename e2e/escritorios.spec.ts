import { expect, test } from "@playwright/test";
import { prepararConta } from "./fixtures-acesso";

const unidade = {
  id: "1",
  codigo: "centro",
  nome: "Escritório Centro",
  cnpj: "11222333000181",
  telefone: "1931234567",
  email: "centro@example.test",
  cep: "13010001",
  cidadeId: "1",
  bairro: "Centro",
  endereco: "Rua de Teste",
  numero: "10",
  complemento: null,
  urlSistema: null,
  cronAvisoWhatsapp: "5519988790174",
  temLogo: false,
  integracoes: { apchat: false, apmail: true, smtp: false },
};

test("edita e inativa o escritório a partir da listagem no celular", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let registro = { ...unidade };
  let ativo = true;
  await page.route("**/api/escritorios**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname === "/api/escritorios/1") {
      if (request.method() === "PUT")
        registro = { ...registro, ...request.postDataJSON() };
      if (request.method() === "DELETE") {
        ativo = false;
        return route.fulfill({ status: 204 });
      }
      return route.fulfill({ json: registro });
    }
    return route.fulfill({
      json: {
        itens: ativo ? [registro] : [],
        total: ativo ? 1 : 0,
        page: 1,
        pageSize: 10,
        acoes: { criar: true, editar: true, excluir: true },
      },
    });
  });
  await prepararConta(page);
  await page.goto("/admin/escritorios");
  await expect(
    page.getByRole("heading", { name: "Escritórios", level: 1 }),
  ).toBeVisible();
  const nome = page.getByRole("button", {
    name: "Escritório Centro",
    exact: true,
  });
  await nome.press("Enter");
  await expect(
    page.getByRole("dialog", { name: "Editar escritório" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(nome).toBeFocused();
  await page.getByRole("button", { name: "Editar Escritório Centro" }).click();
  const formulario = page.getByRole("dialog", { name: "Editar escritório" });
  await expect(
    formulario.getByText("Configurado", { exact: true }),
  ).toBeVisible();
  await formulario
    .getByLabel("Nome", { exact: true })
    .fill("Escritório Atualizado");
  await formulario.getByRole("button", { name: "Salvar" }).click();
  await expect(
    page.getByText("Escritório Atualizado", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Editar Escritório Atualizado" })
    .click();
  await formulario.getByRole("button", { name: "Inativar escritório" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Inativar" })
    .click();
  await expect(
    page.getByText("Nenhum escritório ativo", { exact: true }),
  ).toBeVisible();
});

test("mostra falta de permissão sem exibir ações", async ({ page }) => {
  await page.route("**/api/escritorios**", (route) =>
    route.fulfill({ status: 403, json: {} }),
  );
  await prepararConta(page);
  await page.goto("/admin/escritorios");
  await expect(
    page.getByText("Acesso restrito", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Novo escritório" }),
  ).toHaveCount(0);
});
