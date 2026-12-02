import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { criarDb } from "../packages/db/src/client";
import {
  beneficiarioCredito,
  contaCaixa,
  contratoConfig,
  contratoPessoa,
  contratoProcesso,
  parceriaLevantamento,
  parceriaLevantamentoParticipante,
  processo,
  requisicaoPagamento,
  requisicaoPagamentoCliente,
  requisicaoPagamentoEtapa3,
  statusRequisicaoPagamento,
  tipoContaCaixa,
  tipoProcesso,
  tiposRequisicaoPagamento,
} from "../packages/db/src/schema";
import { semearFinanceiro } from "../packages/db/src/seed/financeiro";
import {
  criarCliente,
  criarContratoTeste,
  criarPessoa,
} from "../packages/db/test/fixtures";
import { and, eq } from "drizzle-orm";
import { prepararConta } from "./fixtures-acesso";
import { urlBancoE2e } from "./ambiente";

test("07/RN-LEV-030 07/RN-LEV-050: gera o financeiro do levantamento e baixa a prestação em PDF", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const { unidade } = await prepararConta(page);
  const escritorioId = unidade.id;
  const db = criarDb(urlBancoE2e());
  try {
    await db.transaction((tx) => semearFinanceiro(tx, escritorioId));
    const cliente = await criarCliente(db, escritorioId, {
      nome: "Cliente Levantamento de Teste",
    });
    const devedor = await criarPessoa(db, escritorioId, {
      nome: "Entidade de Teste",
    });
    const sociedade = await criarPessoa(db, escritorioId, {
      nome: "Sociedade de Teste",
    });
    const [tipo] = await db
      .insert(tipoProcesso)
      .values({ escritorioId, codigo: "JUDICIAL", nome: "Judicial" })
      .returning();
    const [acao] = await db
      .insert(processo)
      .values({
        escritorioId,
        tipoProcessoId: tipo.id,
        numeroOutro: "Processo fictício",
      })
      .returning();
    const [tipoReq] = await db
      .insert(tiposRequisicaoPagamento)
      .values({ escritorioId, codigo: "RPV", nome: "RPV" })
      .returning();
    const [depositado] = await db
      .insert(statusRequisicaoPagamento)
      .values([
        { escritorioId, codigo: "DEPOSITADO", nome: "Depositado" },
        { escritorioId, codigo: "QUITADO", nome: "Quitado" },
      ])
      .returning();
    const [req] = await db
      .insert(requisicaoPagamento)
      .values({
        escritorioId,
        processoId: acao.id,
        tiposRequisicaoPagamentoId: tipoReq.id,
      })
      .returning();
    const [credor] = await db
      .insert(requisicaoPagamentoCliente)
      .values({
        escritorioId,
        pessoaId: cliente.id,
        entidadeDevedoraId: devedor.id,
        requisicaoPagamentoId: req.id,
        statusRequisicaoPagamentoId: depositado.id,
      })
      .returning();
    const [pagamento] = await db
      .insert(requisicaoPagamentoEtapa3)
      .values({
        escritorioId,
        requisicaoPagamentoClienteId: credor.id,
        processoFilhoId: acao.id,
        dataDeposito: "2026-01-10",
        dataDeferimentoMle: "2026-02-10",
        valorBrutoDepositado: "13195.26",
        valorMle: "11479.87",
      })
      .returning();
    const contrato = await criarContratoTeste(db, escritorioId);
    await db
      .insert(contratoPessoa)
      .values({ escritorioId, clienteId: cliente.id, contratoId: contrato.id });
    await db
      .insert(contratoProcesso)
      .values({ escritorioId, contratoId: contrato.id, processoId: acao.id });
    await db.insert(contratoConfig).values({
      escritorioId,
      pessoaEscritorioId: sociedade.id,
      clausulaPagamento: 1,
    });
    await db.insert(beneficiarioCredito).values({
      escritorioId,
      nome: "Cliente e honorários",
      regra: "CLIENTE_E_HONORARIOS",
    });
    await db.transaction(async (tx) => {
      const [parceria] = await tx
        .insert(parceriaLevantamento)
        .values({ escritorioId, nome: "SOCIEDADE DE TESTE" })
        .returning();
      await tx.insert(parceriaLevantamentoParticipante).values({
        escritorioId,
        parceriaLevantamentoId: parceria.id,
        pessoaId: sociedade.id,
        percentual: "1",
        recebeResiduo: true,
        ordem: 1,
      });
    });
    const [caixaTipo] = await db
      .select()
      .from(tipoContaCaixa)
      .where(eq(tipoContaCaixa.escritorioId, escritorioId));
    await db.insert(contaCaixa).values({
      escritorioId,
      tipoContaCaixaId: caixaTipo.id,
      nome: "Caixa de teste",
      dtInicial: "2020-01-01",
      saldoInicial: "0.00",
      saldo: "0.00",
    });
    await page.goto("/financeiro/levantamentos/" + pagamento.id);
    const aguardar = expect.configure({ timeout: 25_000 });
    await aguardar(page.getByLabel("Valor levantado")).toBeVisible();
    await page
      .getByLabel("Parceria", { exact: true })
      .selectOption({ label: "SOCIEDADE DE TESTE" });
    await page.getByLabel("Valor levantado").fill("12019.57");
    await page.getByLabel("% de honorários").fill("20");
    await aguardar(
      page.getByText("R$ 2.763,12", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("row", { name: /Sociedade de Teste.*2.321,02/i }),
    ).toBeVisible();
    await page
      .getByLabel("Conta-caixa")
      .selectOption({ label: "Caixa de teste" });
    await page
      .getByLabel("Categoria da receita")
      .selectOption({ label: "Geral" });
    await page
      .getByLabel("Documento da receita")
      .selectOption({ label: "Manual" });
    await page
      .getByLabel("Forma de pagamento")
      .selectOption({ label: "Transferência" });
    await page.getByLabel("Já compensado?").selectOption({ label: "Sim" });
    await page.getByLabel("Vencimento do cliente").fill("2026-02-15");
    await page
      .getByLabel("Categoria do pagamento")
      .selectOption({ label: "Geral" });
    await page
      .getByLabel("Documento do pagamento")
      .selectOption({ label: "Manual" });
    await page.getByRole("button", { name: "Gerar financeiro" }).click();
    await aguardar(
      page.getByRole("heading", { name: "Financeiro do levantamento" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Conta a receber · Quitada" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Conta a pagar ao cliente · Em aberto" }),
    ).toBeVisible();
    const download = page.waitForEvent("download");
    await page.getByRole("link", { name: "Prestação de contas (PDF)" }).click();
    const pdf = await download;
    expect(pdf.suggestedFilename()).toBe(
      "prestacao-de-contas-" + pagamento.id + ".pdf",
    );
    expect((await readFile(await pdf.path())).subarray(0, 4).toString()).toBe(
      "%PDF",
    );
    if (process.env.CURCIOL_VALIDAR_VISUAL === "1") {
      await page.screenshot({
        path: test.info().outputPath("levantamento-desktop.png"),
        fullPage: true,
        animations: "disabled",
      });
      await page.emulateMedia({ colorScheme: "dark" });
      await page.setViewportSize({ width: 820, height: 1000 });
      await page.screenshot({
        path: test.info().outputPath("levantamento-tablet.png"),
        fullPage: true,
        animations: "disabled",
      });
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBe(390);
    const word = page.getByRole("link", { name: "Prestação de contas (Word)" });
    await expect(word).toBeVisible();
    const baixarWord = page.waitForEvent("download");
    await word.press("Enter");
    expect((await baixarWord).suggestedFilename()).toBe(
      "prestacao-de-contas-" + pagamento.id + ".docx",
    );
    await expect(page.getByText("R$ 9.256,45", { exact: true })).toBeVisible();
    if (process.env.CURCIOL_VALIDAR_VISUAL === "1")
      await page.screenshot({
        path: test.info().outputPath("levantamento-mobile.png"),
        fullPage: true,
        animations: "disabled",
      });
    await page.goto("/configuracoes/financeiro/parcerias-de-levantamento");
    await expect(
      page.getByRole("heading", { name: "Parcerias de levantamento" }),
    ).toBeVisible();
    await expect(
      page.getByText("SOCIEDADE DE TESTE", { exact: true }),
    ).toBeVisible();
    await page.goto("/financeiro/repasses");
    await expect(
      page.getByRole("heading", { name: "Repasses a colaboradores" }),
    ).toBeVisible();
    await expect(
      page.getByText("Nenhum repasse registrado", { exact: true }),
    ).toBeVisible();
    await page.getByText("Mais filtros", { exact: true }).click();
    await expect(
      page.getByRole("combobox", { name: "Colaborador", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("combobox", {
        name: "Processo e incidentes",
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("combobox", { name: "Contrato", exact: true }),
    ).toBeVisible();

    await db
      .update(requisicaoPagamento)
      .set({ historica: true })
      .where(
        and(
          eq(requisicaoPagamento.escritorioId, escritorioId),
          eq(requisicaoPagamento.id, req.id),
        ),
      );
    for (const largura of [1440, 820, 390]) {
      await page.setViewportSize({ width: largura, height: 900 });
      await page.emulateMedia({
        colorScheme: largura === 1440 ? "light" : "dark",
      });
      const preferencia = page.waitForResponse((resposta) =>
        resposta.url().includes("/api/preferencias/"),
      );
      await page.goto("/processos/requisicoes-de-pagamento");
      expect((await preferencia).ok()).toBe(true);
      await expect(page.getByText("Histórica", { exact: true })).toBeVisible();
      await page
        .getByRole("button", { name: "Visualizar requisição" })
        .press("Enter");
      await expect(
        page.getByText("Requisição histórica disponível para consulta."),
      ).toBeVisible();
      await page.getByRole("tab", { name: "Pagamentos e MLE" }).click();
      await expect(
        page.getByRole("link", { name: "Ver financeiro" }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Editar pagamento" }),
      ).toHaveCount(0);
      if (process.env.CURCIOL_VALIDAR_VISUAL === "1")
        await page.screenshot({
          path: test.info().outputPath(`requisicao-historica-${largura}.png`),
          animations: "disabled",
        });
    }
    await page.getByRole("link", { name: "Ver financeiro" }).click();
    await expect(
      page.getByRole("link", { name: "Prestação de contas (PDF)" }),
    ).toBeVisible();
    await expect(page.getByText("Desquitar recebimento")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Desfazer financeiro" }),
    ).toHaveCount(0);
  } finally {
    await db.$client.end({ timeout: 2 });
  }
});
