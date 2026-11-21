import { expect, test } from "@playwright/test";
import { and, eq } from "drizzle-orm";
import { criarDb } from "../packages/db/src/client.ts";
import { contaCaixa, tipoContaCaixa } from "../packages/db/src/schema/index.ts";
import { semearFinanceiro } from "../packages/db/src/seed/financeiro.ts";
import {
  criarCliente,
  criarProfissional,
} from "../packages/db/test/fixtures.ts";
import { urlBancoE2e } from "./ambiente.ts";
import { prepararConta } from "./fixtures-acesso.ts";

test("cria uma conta a receber em três parcelas e vê baixa parcial no extrato e no saldo", async ({
  page,
}) => {
  test.setTimeout(180_000);
  async function aguardarConsulta(caminho: RegExp) {
    const resposta = await page.waitForResponse(
      (resposta) =>
        resposta.request().method() === "GET" &&
        caminho.test(new URL(resposta.url()).pathname),
    );
    expect(resposta.ok()).toBe(true);
    await resposta.finished();
  }

  const caminhoLista = /^\/api\/financeiro\/contas-a-receber$/;
  const caminhoDetalhe = /^\/api\/financeiro\/contas-a-receber\/\d+$/;
  const { unidade } = await prepararConta(page);
  const escritorioId = unidade.id;
  const db = criarDb(urlBancoE2e());
  try {
    await db.transaction((tx) => semearFinanceiro(tx, escritorioId));
    await criarCliente(db, escritorioId, { nome: "Cliente Financeiro E2E" });
    await criarProfissional(db, escritorioId, { nome: "Profissional E2E" });
    const [tipo] = await db
      .select()
      .from(tipoContaCaixa)
      .where(
        and(
          eq(tipoContaCaixa.escritorioId, escritorioId),
          eq(tipoContaCaixa.codigo, "dinheiro"),
        ),
      );
    await db.insert(contaCaixa).values({
      escritorioId,
      nome: "Caixa E2E",
      tipoContaCaixaId: tipo.id,
      dtInicial: "2025-01-01",
      saldoInicial: "0.00",
      saldo: "0.00",
    });
  } finally {
    await db.$client.end({ timeout: 2 });
  }
  const listaInicial = aguardarConsulta(caminhoLista);
  await page.goto("/financeiro/contas-a-receber");
  await listaInicial;
  const opcoes = aguardarConsulta(/^\/api\/financeiro\/contas-a-receber\/opcoes$/);
  await page.getByRole("button", { name: "Nova conta" }).click();
  await opcoes;
  const painel = page.getByRole("dialog", { name: "Nova conta", exact: true });
  await painel
    .getByLabel("Descrição", { exact: true })
    .fill("Serviço em três parcelas");
  await painel
    .getByLabel("Cliente", { exact: true })
    .selectOption({ label: "Cliente Financeiro E2E" });
  await painel
    .getByLabel("Categoria", { exact: true })
    .selectOption({ label: "Geral" });
  await painel
    .getByLabel("Tipo de documento", { exact: true })
    .selectOption({ label: "Manual" });
  await painel
    .getByLabel("Forma de lançamento", { exact: true })
    .selectOption("parcelada");
  await painel.getByLabel("Valor total", { exact: true }).fill("300,00");
  await painel.getByLabel("Quantidade de parcelas", { exact: true }).fill("3");
  await painel
    .getByLabel("Profissional 1", { exact: true })
    .selectOption({ label: "Profissional E2E" });
  await painel
    .getByLabel("Percentual do profissional 1", { exact: true })
    .fill("100");
  await painel
    .getByLabel("Valor do profissional 1", { exact: true })
    .fill("300,00");
  const listaAposCriacao = aguardarConsulta(caminhoLista);
  await painel.getByRole("button", { name: "Salvar conta" }).click();
  await listaAposCriacao;
  await expect(
    page.getByRole("button", { name: "Serviço em três parcelas" }),
  ).toBeVisible();
  const carregamento = aguardarConsulta(caminhoDetalhe);
  await page.getByRole("button", { name: "Serviço em três parcelas" }).click();
  await carregamento;
  const detalhe = page.getByRole("dialog", { name: "Detalhes da conta" });
  await expect(
    detalhe.getByRole("button", { name: /^Quitar parcialmente parcela/ }),
  ).toHaveCount(3);
  await detalhe
    .getByRole("button", { name: "Quitar parcialmente parcela 1" })
    .click();
  const baixa = page.getByRole("dialog", { name: "Quitação parcial" });
  await baixa
    .getByLabel("Conta-caixa", { exact: true })
    .selectOption({ label: "Caixa E2E" });
  await baixa
    .getByLabel("Tipo de pagamento", { exact: true })
    .selectOption({ label: "Pix" });
  await baixa.getByLabel("Valor pago", { exact: true }).fill("30,00");
  await baixa.getByLabel("Compensado", { exact: true }).check();
  const atualizacao = aguardarConsulta(caminhoDetalhe);
  const atualizacaoLista = aguardarConsulta(caminhoLista);
  await baixa.getByRole("button", { name: "Confirmar baixa" }).click();
  await atualizacao;
  await expect(detalhe.getByText("R$ 70,00", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await atualizacaoLista;
  await expect(
    page.getByRole("button", { name: "Serviço em três parcelas" }),
  ).toBeFocused();
  const extrato = aguardarConsulta(/^\/api\/financeiro\/extrato$/);
  await page.goto("/financeiro/extrato");
  await extrato;
  await expect(page.getByText(/VALOR PAGO: R\$ 30,00/)).toBeVisible();
  for (const [extensao, assinatura] of [
    ["pdf", "%PDF"],
    ["xlsx", "PK"],
  ]) {
    const arquivo = await page.request.get(
      "/api/financeiro/extrato/relatorio/" + extensao,
    );
    expect(arquivo.ok()).toBe(true);
    expect(
      (await arquivo.body()).subarray(0, assinatura.length).toString("ascii"),
    ).toBe(assinatura);
  }
  const dashboard = aguardarConsulta(/^\/api\/financeiro\/dashboard-contas-caixa$/);
  await page.goto("/dashboard/contas-caixa");
  await dashboard;
  await expect(
    page.getByText("R$ 30,00", { exact: true }).first(),
  ).toBeVisible();
});
