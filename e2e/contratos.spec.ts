import { expect, test } from "@playwright/test";
import PizZip from "pizzip";
import { eq } from "drizzle-orm";
import { criarDb } from "../packages/db/src/client";
import {
  contratoPagamentoOpcao,
  modeloDocAplicacao,
  modeloDocTipoAplicacao,
  modeloDocumento,
  tipoModeloDocumento,
  tipoProcesso,
  usuario,
} from "../packages/db/src/schema";
import { semearFinanceiro } from "../packages/db/src/seed/financeiro";
import { criarCliente, criarProfissional } from "../packages/db/test/fixtures";
import { processarConversaoPdf } from "../packages/core/src/contratos/conversao-documentos.service";
import { prepararConta } from "./fixtures-acesso";
import { urlBancoE2e } from "./ambiente";

const aguardar = expect.configure({ timeout: 25000 });
test.use({ actionTimeout: 25_000 });

function modeloWord() {
  const zip = new PizZip();
  zip.file(
    "[Content_Types].xml",
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  );
  zip.file(
    "_rels/.rels",
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  );
  zip.file(
    "word/document.xml",
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${nome_cliente} | ${objeto}</w:t></w:r></w:p></w:body></w:document>',
  );
  return zip.generate({ type: "nodebuffer" });
}

test("gera contrato PF, baixa Word e PDF e abre a conta a receber", async ({
  page,
}, info) => {
  test.setTimeout(240_000);
  const { unidade, conta } = await prepararConta(page);
  const db = criarDb(urlBancoE2e());
  const escritorioId = unidade.id;
  let ativo = true;
  let trabalho: Promise<void> | undefined;
  try {
    const cliente = await criarCliente(db, escritorioId, {
      nome: "Priscila Cliente de Teste",
    });
    const profissional = await criarProfissional(db, escritorioId, {
      nome: "Ana Profissional de Teste",
    });
    await db
      .update(usuario)
      .set({ pessoaId: profissional.id })
      .where(eq(usuario.id, conta.id));
    await db.transaction((tx) => semearFinanceiro(tx, escritorioId));
    await db
      .insert(tipoProcesso)
      .values({ escritorioId, codigo: "JUDICIAL", nome: "Judicial" });
    await db.insert(contratoPagamentoOpcao).values({
      escritorioId,
      nome: "Honorários à vista",
      recebeValor: true,
      recebeData: true,
      descricao1: "Honorários de [valor]",
      descricaon: "Honorários de [valor]",
    });
    const [tipo] = await db
      .insert(tipoModeloDocumento)
      .values({ escritorioId, nome: "Contrato de honorários" })
      .returning();
    const [modelo] = await db
      .insert(modeloDocumento)
      .values({
        escritorioId,
        nome: "Minuta PF",
        tipoModeloDocumentoId: tipo.id,
      })
      .returning();
    const [uso] = await db
      .insert(modeloDocTipoAplicacao)
      .values({ escritorioId, nome: "Gerar", codigo: "gerar" })
      .returning();
    await db.insert(modeloDocAplicacao).values({
      escritorioId,
      modeloDocumentoId: modelo.id,
      tipoAplicacaoId: uso.id,
    });
    await page.goto("/configuracoes/documentos/modelos-de-documento");
    const editarModelo = page.getByRole("button", { name: "Editar Minuta PF" });
    await aguardar(editarModelo).toBeVisible();
    await editarModelo.click();
    const word = page.getByLabel("Word · Pessoa física");
    await aguardar(word).toBeVisible();
    await word.setInputFiles({
      name: "minuta.docx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      buffer: modeloWord(),
    });
    const [upload] = await Promise.all([
      page.waitForResponse((response) =>
        response
          .url()
          .endsWith(`/catalogos/modelos-de-documento/${modelo.id}/pf`),
      ),
      page.getByRole("button", { name: "Salvar variante" }).click(),
    ]);
    expect(upload.ok(), await upload.text()).toBe(true);
    let falharPrimeiraConversao = true;
    trabalho = (async () => {
      while (ativo) {
        await processarConversaoPdf(
          db,
          async () => {
            if (falharPrimeiraConversao) {
              falharPrimeiraConversao = false;
              throw new Error("Falha de conversão do cenário de teste.");
            }
            return Buffer.from("%PDF-1.4\n%%EOF\n");
          },
          new Date(),
        );
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    })();

    await page.goto("/contratos/gerar");
    await aguardar(page.getByLabel("Objeto do contrato")).toBeVisible();
    await page
      .getByLabel("Objeto do contrato")
      .fill("Serviço jurídico de teste");
    await page.getByRole("button", { name: "Próxima etapa" }).click();
    await page.getByRole("button", { name: cliente.nome }).click();
    await page.getByRole("button", { name: "Próxima etapa" }).click();
    await page.getByRole("button", { name: "Adicionar pagamento" }).click();
    await page
      .getByLabel("Opção de pagamento")
      .selectOption({ label: "Honorários à vista" });
    await page.getByLabel("Valor do pagamento").fill("1000,00");
    await page.getByLabel("Vencimento").fill("2026-11-26");
    await page.getByRole("button", { name: "Próxima etapa" }).click();
    await page
      .getByLabel("Tipo de modelo")
      .selectOption({ label: "Contrato de honorários" });
    await page.getByLabel("Minuta PF").check();
    await page
      .getByRole("button", { name: "Gerar contrato", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Tentar gerar documentos novamente" })
      .click();
    await aguardar(
      page.getByText("Documentos gerados.", { exact: true }),
    ).toBeVisible();
    const [recibo] = await Promise.all([
      page.waitForEvent("download", { timeout: 25_000 }),
      page.getByRole("link", { name: "Baixar Word", exact: true }).click(),
    ]);
    expect(recibo.suggestedFilename()).toContain("Minuta PF");
    const abrirContrato = page.getByRole("link", { name: "Abrir contrato" });
    const enderecoContrato = await abrirContrato.getAttribute("href");
    await abrirContrato.click();
    await aguardar(
      page
        .getByRole("tabpanel", { name: "Dados" })
        .getByText("Serviço jurídico de teste", { exact: true }),
    ).toBeVisible();
    if (process.env.CURCIOL_VISUAL_CONTRATOS === "1") {
      const original = page.viewportSize();
      const escuro = await page
        .locator("html")
        .evaluate((html) => html.classList.contains("dark"));
      for (const [nome, width, height] of [
        ["desktop", 1440, 900],
        ["tablet", 820, 900],
        ["mobile", 390, 844],
      ] as const) {
        await page.setViewportSize({ width, height });
        await page
          .locator("html")
          .evaluate(
            (html, ativo) => html.classList.toggle("dark", ativo),
            nome === "tablet",
          );
        await page.screenshot({
          path: info.outputPath(`contrato-${nome}.png`),
          animations: "disabled",
        });
      }
      await page
        .locator("html")
        .evaluate(
          (html, ativo) => html.classList.toggle("dark", ativo),
          escuro,
        );
      if (original) await page.setViewportSize(original);
    }
    const dadosTab = page.getByRole("tab", { name: "Dados" });
    await dadosTab.focus();
    await aguardar(dadosTab).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await aguardar(page.getByRole("tab", { name: "Pagamentos" })).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await aguardar(page.getByRole("tab", { name: "Documentos" })).toBeFocused();
    for (const nome of ["Baixar Word", "Baixar PDF"]) {
      const [download] = await Promise.all([
        page.waitForEvent("download"),
        page.getByRole("link", { name: nome }).click(),
      ]);
      expect(download.suggestedFilename()).toContain("Minuta PF");
    }
    await page.getByRole("tab", { name: "Pagamentos" }).click();
    await page
      .getByRole("button", { name: "Gerar financeiro", exact: true })
      .click();
    await page
      .getByLabel("Tipo de pagamento")
      .selectOption({ label: "Boleto" });
    await page
      .getByLabel("Profissional do repasse")
      .selectOption({ label: profissional.nome });
    await page.getByLabel("Valor do repasse").fill("500,00");
    await expect(page.getByLabel("Percentual do repasse")).toHaveValue("50.00");
    await page.getByLabel("Percentual do repasse").fill("100");
    await expect(page.getByLabel("Valor do repasse")).toHaveValue("1000.00");
    await page.getByRole("button", { name: "Confirmar geração" }).click();
    const abrirConta = page.getByRole("link", {
      name: "Abrir conta a receber",
    });
    await aguardar(abrirConta).toBeVisible();
    await abrirConta.click();
    await aguardar(page).toHaveURL(
      /\/financeiro\/contas-a-receber\?contaId=\d+$/,
    );
    await aguardar(
      page
        .getByRole("dialog", { name: "Detalhes da conta" })
        .getByText("R$ 1.000,00", { exact: true })
        .first(),
    ).toBeVisible();
    expect(enderecoContrato).toMatch(/\/contratos\?contrato=\d+/u);
    await page.goto(enderecoContrato!.replace("?contrato=", "?id="));
    await page.getByRole("tab", { name: "Pagamentos" }).click();
    await aguardar(
      page.getByRole("link", { name: "Gerado · Abrir conta a receber" }),
    ).toBeVisible();
    await page.goto("/processos");
    await page.getByRole("button", { name: "Novo processo" }).click();
    const cadastroProcesso = page.getByRole("dialog", {
      name: "Novo processo",
    });
    await cadastroProcesso
      .getByLabel("Tipo de processo")
      .selectOption({ label: "Judicial" });
    await cadastroProcesso.getByLabel("Pré-processo").check();
    await cadastroProcesso
      .getByLabel("Descrição do pré-processo")
      .fill("Pré-processo do contrato de teste");
    await cadastroProcesso
      .getByText("Buscar contratos", { exact: true })
      .click();
    await cadastroProcesso
      .getByLabel("Número, objeto ou cliente")
      .fill("Serviço jurídico de teste");
    await cadastroProcesso
      .getByRole("button", { name: /Serviço jurídico de teste/ })
      .click();
    await cadastroProcesso
      .getByRole("button", { name: "Salvar", exact: true })
      .click();
    const fichaProcesso = page.getByRole("dialog", {
      name: "Ficha do processo",
    });
    await fichaProcesso.getByRole("tab", { name: "Vínculos" }).click();
    await aguardar(
      fichaProcesso.getByRole("link", { name: /Serviço jurídico de teste/ }),
    ).toHaveAttribute("href", enderecoContrato!);
  } finally {
    ativo = false;
    try {
      if (trabalho) await trabalho;
    } finally {
      await db.$client.end();
    }
  }
});
