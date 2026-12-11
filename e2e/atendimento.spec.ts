import { expect, test, type Page } from "@playwright/test";
import { and, eq } from "drizzle-orm";
import { criarDb } from "../packages/db/src/client.ts";
import {
  agenda,
  agendamento,
  atendimento,
  atendimentoFichaHistorica,
  atendimentoProcedimentoHistorico,
  estadoAgenda,
  estadoCivil,
  nacionalidade,
  pessoa,
  pessoaEndereco,
  procedimento,
  sexo,
  usuario,
} from "../packages/db/src/schema/index.ts";
import { semearAgenda } from "../packages/db/src/seed/agenda.ts";
import {
  criarCliente,
  criarProfissional,
} from "../packages/db/test/fixtures.ts";
import { combinarDataHoraSP, hojeSP } from "../packages/shared/src/datas.ts";
import { urlBancoE2e } from "./ambiente.ts";
import { prepararConta } from "./fixtures-acesso.ts";

test.use({ locale: "pt-BR" });

function aguardarPost(page: Page, caminho: RegExp) {
  return page.waitForResponse(
    (res) =>
      res.request().method() === "POST" &&
      caminho.test(new URL(res.url()).pathname),
    { timeout: 45_000 },
  );
}

test("03/RN-ATD-003 03/RN-ATD-006 03/RN-ATD-017: confirma a reserva, abre a ficha, registra histórico e impede edição após finalizar", async ({
  page,
}, info) => {
  test.setTimeout(180_000);
  page.setDefaultTimeout(45_000);
  const { unidade, conta } = await prepararConta(page);
  const db = criarDb(urlBancoE2e());
  const nome = "Cliente do Atendimento E2E";
  try {
    const escritorioId = unidade.id;
    const profissional = await criarProfissional(db, escritorioId, {
      nome: "Profissional E2E",
    });
    const cliente = await criarCliente(db, escritorioId, { nome });
    await db.transaction(async (tx) => {
      await semearAgenda(tx, escritorioId);
      const [pais] = await tx
        .insert(nacionalidade)
        .values({ nome: "Brasileira" })
        .onConflictDoUpdate({
          target: nacionalidade.nome,
          set: { nome: "Brasileira" },
        })
        .returning();
      const [genero] = await tx
        .insert(sexo)
        .values({ nome: "Feminino" })
        .onConflictDoUpdate({ target: sexo.nome, set: { nome: "Feminino" } })
        .returning();
      const [civil] = await tx
        .insert(estadoCivil)
        .values({ nome: "Solteira" })
        .onConflictDoUpdate({
          target: estadoCivil.nome,
          set: { nome: "Solteira" },
        })
        .returning();
      await tx
        .update(pessoa)
        .set({
          cpfCnpj: "52998224725",
          rgIe: "12345678",
          orgaoEmissor: "SSP",
          dtNascimentoAbertura: "1990-01-01",
          telefone: "19123456789",
          nacionalidadeId: pais.id,
          sexoId: genero.id,
          estadoCivilId: civil.id,
        })
        .where(
          and(eq(pessoa.escritorioId, escritorioId), eq(pessoa.id, cliente.id)),
        );
      await tx.insert(pessoaEndereco).values({
        escritorioId,
        pessoaId: cliente.id,
        cidadeId: 1n,
        cep: "13000000",
        rua: "Rua de teste",
        numero: "1",
        bairro: "Centro",
      });
      await tx
        .update(usuario)
        .set({ pessoaId: profissional.id })
        .where(eq(usuario.id, conta.id));
      const [calendario] = await tx
        .insert(agenda)
        .values({
          escritorioId,
          profissionalId: profissional.id,
          nome: "Agenda Atendimento",
          cor: "#7834ab",
        })
        .returning();
      const [estado] = await tx
        .select()
        .from(estadoAgenda)
        .where(
          and(
            eq(estadoAgenda.escritorioId, escritorioId),
            eq(estadoAgenda.codigo, "agendado"),
          ),
        );
      const dia = hojeSP();
      await tx.insert(agendamento).values({
        escritorioId,
        clienteId: cliente.id,
        agendaId: calendario.id,
        estadoAgendaId: estado.id,
        dtInicial: combinarDataHoraSP(dia, "22:00"),
        dtFinal: combinarDataHoraSP(dia, "22:30"),
      });
    });
    await page.goto("/agendamentos/listagem");
    await page
      .getByRole("button", { name: "Visualizar agendamento de " + nome })
      .click();
    await page.getByRole("button", { name: "Confirmar", exact: true }).click();
    const confirmar = aguardarPost(
      page,
      /^\/api\/agenda\/agendamentos\/\d+\/estado$/,
    );
    await page
      .getByRole("dialog", { name: "Confirmar", exact: true })
      .getByRole("button", { name: "Confirmar", exact: true })
      .click();
    expect((await confirmar).ok()).toBe(true);
    const [fichaAtiva] = await db
      .select()
      .from(atendimento)
      .where(eq(atendimento.escritorioId, escritorioId));
    const [consulta] = await db
      .select({ id: procedimento.id })
      .from(procedimento)
      .where(and(
        eq(procedimento.escritorioId, escritorioId),
        eq(procedimento.codigo, "CONSULTA"),
      ));
    await db.insert(atendimentoProcedimentoHistorico).values({
      escritorioId,
      atendimentoId: fichaAtiva.id,
      procedimentoId: consulta.id,
      original: { quantidade: 2, valor: null, valor_total: "37.25" },
    });
    const outroCliente = await criarCliente(db, escritorioId, {
      nome: "Cliente anterior fictício",
    });
    await db.insert(atendimentoFichaHistorica).values([
      {
        escritorioId,
        clienteId: cliente.id,
        agendamentoId: fichaAtiva.agendamentoId!,
        atendimentoAtivoId: fichaAtiva.id,
        original: { cliente_id: String(cliente.id), dt_inicio: "2026-01-12T09:25:00" },
        historicos: [{ id: "1", historico: "Registro fictício da ficha legada." }],
        procedimentos: [],
      },
      {
        escritorioId,
        clienteId: outroCliente.id,
        agendamentoId: fichaAtiva.agendamentoId!,
        atendimentoAtivoId: fichaAtiva.id,
        original: { cliente_id: String(outroCliente.id), dt_inicio: "2026-01-12T08:00:00" },
        historicos: [{ id: "2", historico: "Nota fictícia de outro cliente." }],
        procedimentos: [],
      },
      {
        escritorioId,
        clienteId: cliente.id,
        original: { cliente_id: String(cliente.id), dt_inicio: "2026-01-12T13:00:00", dt_final: "2026-01-12T11:00:00" },
        historicos: [{ id: "3", historico: "Registro da anotação avulsa antiga." }],
        procedimentos: [],
      },
    ]);
    const lista = page.waitForResponse(
      (r) =>
        r.request().method() === "GET" &&
        new URL(r.url()).pathname === "/api/atendimento/lista",
      { timeout: 45_000 },
    );
    await page.goto("/atendimento");
    expect((await lista).ok()).toBe(true);
    await expect(page.getByRole("table", { name: "Todos os atendimentos" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Próximos atendimentos" })).toHaveCount(0);
    const agendaNaLista = page.getByRole("cell", { name: "Agenda Atendimento" });
    await expect(agendaNaLista.locator("span[style]")).toHaveCSS("background-color", "rgb(120, 52, 171)");
    await page.getByRole("button", { name: "Filtrar por Agenda", exact: true }).click();
    const filtroAgenda = page.getByRole("dialog", { name: "Filtrar por Agenda" });
    await expect(filtroAgenda.locator("label").filter({ hasText: "Agenda Atendimento" }).locator("span[style]"))
      .toHaveCSS("background-color", "rgb(120, 52, 171)");
    await page.keyboard.press("Escape");
    if (process.env.CURCIOL_VISUAL_ATENDIMENTO === "1") {
      await expect(
        page.getByRole("cell", { name: nome, exact: true }),
      ).toBeVisible();
      await page.screenshot({
        path: info.outputPath("atendimento-desktop.png"),
      });
    }
    const inicio = aguardarPost(
      page,
      /^\/api\/atendimento\/agendamentos\/\d+\/iniciar$/,
    );
    await page
      .getByRole("button", { name: "Iniciar atendimento de " + nome })
      .click();
    expect((await inicio).ok()).toBe(true);
    const ficha = page.getByRole("dialog", { name: /^Atendimento \d+$/ });
    const fichaLegada = ficha.getByText("Ficha #", { exact: false });
    await expect(fichaLegada).toHaveCount(1);
    await expect(fichaLegada).toContainText("12/01/2026 09:25");
    await fichaLegada.focus();
    await fichaLegada.press("Enter");
    await expect(ficha.getByText("Registro fictício da ficha legada.")).toBeVisible();
    await expect(ficha.getByText("Nota fictícia de outro cliente.")).toHaveCount(0);
    const abaHistorico = ficha.getByRole("tab", { name: "Histórico" });
    await ficha.getByRole("tab", { name: "Procedimentos" }).press("Enter");
    await ficha.getByText("Procedimentos históricos", { exact: true }).press("Enter");
    const procedimentosAntigos = ficha.getByRole("table", { name: "Procedimentos históricos da ficha" });
    await expect(procedimentosAntigos.getByRole("cell", { name: "Ausente" })).toBeVisible();
    await expect(procedimentosAntigos.getByRole("cell", { name: "R$ 37,25" })).toBeVisible();
    if (process.env.CURCIOL_VISUAL_FICHAS_LEGADAS === "1") {
      const viewportInicial = page.viewportSize();
      for (const [nome, width, height] of [
        ["desktop", 1440, 900], ["tablet", 820, 900], ["mobile", 390, 844],
      ] as const) {
        await page.setViewportSize({ width, height });
        await page.emulateMedia({ colorScheme: nome === "tablet" ? "dark" : "light" });
        await expect.poll(() => procedimentosAntigos.evaluate((tabela) => {
          const area = tabela.parentElement;
          return Boolean(area && area.scrollWidth <= area.clientWidth);
        })).toBe(true);
        await procedimentosAntigos.locator("..").screenshot({
          path: info.outputPath(`procedimentos-ficha-historicos-${nome}.png`), animations: "disabled",
        });
      }
      if (viewportInicial) await page.setViewportSize(viewportInicial);
    }
    await abaHistorico.press("Enter");
    if (process.env.CURCIOL_VISUAL_FICHAS_LEGADAS === "1") {
      const secao = ficha.getByRole("heading", { name: "Fichas históricas do legado" }).locator("..");
      const viewportInicial = page.viewportSize();
      for (const [nome, width, height] of [
        ["desktop", 1440, 900],
        ["tablet", 820, 900],
        ["mobile", 390, 844],
      ] as const) {
        await page.setViewportSize({ width, height });
        await page.evaluate(
          (escuro) => document.documentElement.classList.toggle("dark", escuro),
          nome === "tablet",
        );
        await secao.screenshot({
          path: info.outputPath(`fichas-legadas-${nome}.png`),
          animations: "disabled",
        });
      }
      if (viewportInicial) await page.setViewportSize(viewportInicial);
    }
    await ficha.getByRole("button", { name: "Adicionar histórico" }).click();
    await ficha
      .getByRole("textbox", { name: "Histórico", exact: true })
      .fill("Consulta registrada no navegador.");
    const registrar = aguardarPost(
      page,
      /^\/api\/atendimento\/fichas\/\d+\/historico$/,
    );
    await ficha.getByRole("button", { name: "Salvar histórico" }).click();
    expect((await registrar).ok()).toBe(true);
    await expect(
      ficha.getByText("Consulta registrada no navegador.", { exact: true }),
    ).toBeVisible();
    if (process.env.CURCIOL_VISUAL_ATENDIMENTO === "1") {
      await page.setViewportSize({ width: 768, height: 1024 });
      await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
      await page.screenshot({
        path: info.outputPath("atendimento-tablet.png"),
      });
    }
    await ficha
      .getByRole("button", { name: "Finalizar atendimento", exact: true })
      .click();
    const finalizar = aguardarPost(
      page,
      /^\/api\/atendimento\/fichas\/\d+\/finalizar$/,
    );
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Finalizar", exact: true })
      .click();
    expect((await finalizar).ok()).toBe(true);
    await expect(
      ficha.getByText("Atendimento finalizado.", { exact: true }),
    ).toBeVisible();
    await expect(
      ficha.getByRole("button", { name: "Adicionar histórico" }),
    ).toHaveCount(0);
    if (process.env.CURCIOL_VISUAL_ATENDIMENTO === "1") {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.emulateMedia({ colorScheme: "light" });
      await page.screenshot({
        path: info.outputPath("atendimento-celular.png"),
      });
      await page.keyboard.press("Escape");
      await expect(ficha).not.toBeVisible();
    }
    if (process.env.CURCIOL_VISUAL_ATENDIMENTO !== "1") {
      await ficha.getByRole("button", { name: "Histórico do cliente" }).click();
      const resumoAvulso = page.getByText("Ficha #", { exact: false });
      await expect(resumoAvulso).toHaveCount(1);
      await expect(resumoAvulso).toContainText("12/01/2026 13:00");
      await resumoAvulso.press("Enter");
      await expect(page.getByText("Fim registrado em 12/01/2026 11:00")).toBeVisible();
      await expect(page.getByText("Registro da anotação avulsa antiga.")).toBeVisible();
      if (process.env.CURCIOL_VISUAL_FICHAS_LEGADAS === "1") {
        const secao = page.getByRole("heading", { name: "Fichas históricas do legado" }).locator("..");
        for (const [nome, width, height] of [
          ["desktop", 1440, 900],
          ["tablet", 820, 900],
          ["mobile", 390, 844],
        ] as const) {
          await page.setViewportSize({ width, height });
          await page.evaluate(
            (escuro) => document.documentElement.classList.toggle("dark", escuro),
            nome === "tablet",
          );
          await secao.screenshot({
            path: info.outputPath(`avulsos-legados-${nome}.png`),
            animations: "disabled",
          });
        }
      }
    }
  } finally {
    await db.$client.end({ timeout: 2 });
  }
});
