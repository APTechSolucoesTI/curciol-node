import { expect, test } from "@playwright/test";
import { eq } from "drizzle-orm";
import { criarDb } from "../packages/db/src/client";
import { publicacao, tarefaStatus } from "../packages/db/src/schema/index";
import { dataISOEmSP } from "../packages/shared/src/datas";
import { urlBancoE2e } from "./ambiente";
import { prepararConta } from "./fixtures-acesso";

test("cria tarefa pela publicação e registra a entrega ao concluir no kanban", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const { unidade, conta } = await prepararConta(page);
  const db = criarDb(urlBancoE2e());
  try {
    const escritorioId = unidade.id;
    const hoje = dataISOEmSP(new Date());
    await db.insert(tarefaStatus).values([
      {
        escritorioId,
        nome: "A fazer",
        kanban: 1,
        inicial: true,
        cor: "#1686A7",
      },
      { escritorioId, nome: "Concluída", kanban: 2, fim: true, cor: "#166534" },
    ]);
    const [registro] = await db
      .insert(publicacao)
      .values({
        escritorioId,
        titulo: "Publicação para revisão",
        prazo: hoje,
        dataDisponibilizacao: hoje,
      })
      .returning();
    await page.goto("/processos/publicacoes?publicacao=" + registro.id);
    const ficha = page.getByRole("dialog");
    await ficha.getByRole("button", { name: "Adicionar tarefa" }).click();
    const formulario = ficha.getByRole("region", {
      name: "Nova tarefa da publicação",
    });
    await formulario.getByLabel("Título da tarefa").fill("Revisar publicação");
    await formulario.getByLabel("Destinatário").selectOption(String(conta.id));
    await formulario
      .getByRole("button", { name: "Salvar", exact: true })
      .click();
    await expect(ficha.getByRole("link", { name: "Abrir tarefa" })).toBeVisible(
      { timeout: 30_000 },
    );
    await page.goto("/tarefas/kanban");
    const cartao = page
      .getByRole("article")
      .filter({ hasText: "Revisar publicação" });
    await expect(cartao).toBeVisible({ timeout: 30_000 });
    if (process.env.CURCIOL_VISUAL_TAREFAS === "1") {
      await page.screenshot({
        path: test.info().outputPath("kanban-desktop.png"),
      });
    }
    await cartao.dragTo(
      page.getByRole("region", { name: "Concluída", exact: true }),
    );
    const entrega = page.getByRole("dialog", { name: "Entrega da publicação" });
    await expect(
      entrega.getByText("Deseja adicionar data de entrega na publicação?"),
    ).toBeVisible();
    await entrega.getByRole("button", { name: "Registrar entrega" }).click();
    await expect(entrega).toBeHidden();
    const [publicada] = await db
      .select({ entrega: publicacao.dataEntrega })
      .from(publicacao)
      .where(eq(publicacao.id, registro.id));
    expect(publicada.entrega).toBe(hoje);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await page.goto("/tarefas/lista");
    await expect(
      page.getByRole("heading", { name: "Tarefas", exact: true }),
    ).toBeVisible();
    await expect(
      page
        .getByRole("button", { name: "Cadastrar", exact: true })
        .or(page.getByRole("link", { name: "Cadastrar", exact: true })),
    ).toBeVisible();
    await page.getByText("Filtros", { exact: true }).click();
    await page.getByLabel("Ver tarefas").selectOption("todas");
    await expect(
      page.getByRole("link", { name: "Revisar publicação", exact: true }),
    ).toBeVisible({ timeout: 30_000 });
    if (process.env.CURCIOL_VISUAL_TAREFAS === "1") {
      await page.screenshot({
        path: test.info().outputPath("tarefas-celular.png"),
        fullPage: true,
      });
    }
    await page.setViewportSize({ width: 820, height: 960 });
    await page.goto("/tarefas/gantt");
    await expect(
      page.getByRole("region", { name: "Cronograma de tarefas" }),
    ).toContainText("Revisar publicação", { timeout: 30_000 });
    if (process.env.CURCIOL_VISUAL_TAREFAS === "1") {
      await page.screenshot({
        path: test.info().outputPath("gantt-tablet.png"),
      });
    }
  } finally {
    await db.$client.end({ timeout: 2 });
  }
});
