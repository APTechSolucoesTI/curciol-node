import { expect, test } from "@playwright/test";
import { and, eq } from "drizzle-orm";
import { criarDb } from "../packages/db/src/client.ts";
import {
  conta,
  contaCaixa,
  extrato as tabelaExtrato,
  lotePagamento,
  lotePagamentoItem,
  lotePagamentoItemHistorico,
  tipoContaCaixa,
} from "../packages/db/src/schema/index.ts";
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
  await page.getByRole("button", { name: "Nova conta" }).click();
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
  const listaExtrato = await page.request.get(
    "/api/financeiro/extrato?estados=compensado&estados=pendente&sort=entrada&dir=asc",
  );
  expect(listaExtrato.ok()).toBe(true);
  expect(await listaExtrato.json()).toMatchObject({ total: 1, pageSize: 20 });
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
  const dashboard = aguardarConsulta(
    /^\/api\/financeiro\/dashboard-contas-caixa$/,
  );
  await page.goto("/dashboard/contas-caixa");
  await dashboard;
  await expect(
    page.getByText("R$ 30,00", { exact: true }).first(),
  ).toBeVisible();

  const dbHistorico = criarDb(urlBancoE2e());
  let idHistorico: bigint;
  let idLote: bigint;
  try {
    const [historica] = await dbHistorico
      .update(conta)
      .set({ historica: true })
      .where(
        and(
          eq(conta.escritorioId, escritorioId),
          eq(conta.descricao, "Serviço em três parcelas"),
        ),
      )
      .returning({ id: conta.id });
    idHistorico = historica.id;
    idLote = await dbHistorico.transaction(async (tx) => {
      const [movimento] = await tx
        .select()
        .from(tabelaExtrato)
        .where(eq(tabelaExtrato.escritorioId, escritorioId));
      if (!movimento?.lancamentoId)
        throw new Error("Movimento de teste sem lançamento");
      const [lote] = await tx
        .insert(lotePagamento)
        .values({
          escritorioId,
          dataPagamento: movimento.dataLancamento,
          quantidade: 1,
          total: "30.00",
        })
        .returning();
      await tx
        .update(tabelaExtrato)
        .set({ lotePagamentoId: lote.id })
        .where(
          and(
            eq(tabelaExtrato.escritorioId, escritorioId),
            eq(tabelaExtrato.id, movimento.id),
          ),
        );
      await tx.insert(lotePagamentoItem).values({
        escritorioId,
        lotePagamentoId: lote.id,
        lancamentoId: movimento.lancamentoId,
        extratoId: movimento.id,
        valor: "30.00",
      });
      await tx.insert(lotePagamentoItemHistorico).values({
        escritorioId,
        lotePagamentoId: lote.id,
        lancamentoId: 920n,
        extratoId: 921n,
        valor: "24.30",
      });
      return lote.id;
    });
  } finally {
    await dbHistorico.$client.end({ timeout: 2 });
  }
  for (const largura of [1440, 820, 390]) {
    await page.setViewportSize({ width: largura, height: 900 });
    await page.emulateMedia({
      colorScheme: largura === 1440 ? "light" : "dark",
    });
    const carregar = aguardarConsulta(caminhoLista);
    await page.goto("/financeiro/contas-a-receber");
    await carregar;
    await expect(page.getByText("Histórica", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("checkbox", {
        name: `Selecionar registro ${idHistorico}`,
      }),
    ).toBeEnabled();
    await page
      .getByRole("button", { name: "Serviço em três parcelas" })
      .press("Enter");
    await expect(detalhe.getByText("Conta importada do legado.")).toBeVisible();
    await expect(
      detalhe.getByRole("heading", { name: "Parcela 1", exact: true }),
    ).toBeVisible();
    await expect(
      detalhe.getByRole("button", { name: "Editar conta" }),
    ).toBeVisible();
    await expect(
      detalhe.getByRole("button", { name: /^Quitar parcialmente parcela/ }),
    ).toHaveCount(3);
    if (process.env.CURCIOL_VALIDAR_VISUAL === "1")
      await page.screenshot({
        path: test.info().outputPath(`conta-historica-${largura}.png`),
        animations: "disabled",
      });
    const carregarExtrato = aguardarConsulta(/^\/api\/financeiro\/extrato$/);
    await page.goto("/financeiro/extrato");
    await carregarExtrato;
    await page
      .getByRole("button", { name: `Ver lote ${idLote}` })
      .press("Enter");
    const lote = page.getByRole("dialog", { name: "Ver lote" });
    const referencias = lote.getByText("Referências históricas (1)", {
      exact: true,
    });
    const historico = lote.getByRole("table", {
      name: "Referências históricas do lote",
    });
    await expect(lote.getByText("1 movimentação(ões)")).toBeVisible();
    await expect(historico).toBeHidden();
    await referencias.press("Enter");
    await expect(historico.getByRole("cell", { name: "920" })).toBeVisible();
    await expect(historico.getByRole("cell", { name: "921" })).toBeVisible();
    await expect(historico.getByRole("cell", { name: "R$ 24,30" })).toBeVisible();
    await expect(
      lote.getByRole("checkbox", { name: /^Selecionar movimento/ }),
    ).toHaveCount(1);
    if (process.env.CURCIOL_VALIDAR_VISUAL === "1")
      await page.screenshot({
        path: test.info().outputPath(`lote-historico-${largura}.png`),
        animations: "disabled",
      });
  }
});
