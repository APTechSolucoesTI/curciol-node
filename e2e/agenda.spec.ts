import { expect, test } from "@playwright/test";
import { and, eq } from "drizzle-orm";
import { criarDb } from "../packages/db/src/client.ts";
import {
  agenda,
  agendamento,
  agendamentoHistorico,
  agendamentoProcedimentoHistorico,
  bloqueio,
  bloqueioHistorico,
  compromissoHistorico,
  estadoAgenda,
  procedimento,
  tipoCompromisso,
  usuario,
} from "../packages/db/src/schema/index.ts";
import { semearAgenda } from "../packages/db/src/seed/agenda.ts";
import { semearFinanceiro } from "../packages/db/src/seed/financeiro.ts";
import {
  criarCliente,
  criarProfissional,
} from "../packages/db/test/fixtures.ts";
import { emitirLinkAgendamento } from "../packages/core/src/agenda/link-agendamento.service.ts";
import { dataISOEmSP, formatarBR } from "../packages/shared/src/datas.ts";
import { urlBancoE2e } from "./ambiente.ts";
import { prepararConta } from "./fixtures-acesso.ts";

test.use({ locale: "pt-BR" });

test("agrupa os bloqueios de um dia e mantém o horário real dos cartões", async ({ page }, info) => {
  const { unidade, conta } = await prepararConta(page);
  const db = criarDb(urlBancoE2e());
  try {
    const escritorioId = unidade.id;
    const profissional = await criarProfissional(db, escritorioId);
    await db.update(usuario).set({ pessoaId: profissional.id }).where(eq(usuario.id, conta.id));
    const agendas = await db.insert(agenda).values([
      { escritorioId, profissionalId: profissional.id, nome: "Agenda Azul", cor: "#1686A7" },
      { escritorioId, profissionalId: profissional.id, nome: "Agenda Verde", cor: "#166534" },
    ]).returning();
    await db.insert(bloqueio).values(agendas.map(({ id, nome }) => ({
      escritorioId, agendaId: id, dtInicio: new Date("2030-06-10T13:15:00-03:00"), dtFinal: new Date("2030-06-10T14:45:00-03:00"), observacao: `Treinamento ${nome}`,
    })));
    await page.goto("/agendamentos/agenda");
    await expect(page.getByText("Filtros avançados")).toHaveCount(0);
    await page.getByText("Legenda", { exact: true }).click();
    await expect(page.getByText("Eventos e disponibilidade")).toBeVisible();
    await page.getByLabel("Data inicial", { exact: true }).fill("09/06/2030");
    await page.getByLabel("Data final", { exact: true }).fill("15/06/2030");
    const filtro = page.getByRole("button", { name: "Filtrar agendas" });
    await filtro.click();
    await page.getByRole("button", { name: "Limpar seleção" }).click();
    await page.keyboard.press("Escape");
    const dia = page.getByRole("region", { name: "10/06/2030", exact: true });
    const cadeado = dia.getByRole("button", { name: "2 bloqueios em 10/06/2030" });
    await expect(dia.getByRole("heading").getByRole("button")).toHaveCount(1);
    await cadeado.hover();
    const relatorio = page.getByRole("dialog", { name: "2 bloqueios" });
    await expect(relatorio.getByRole("listitem")).toHaveCount(2);
    await expect(relatorio.getByText("Treinamento Agenda Verde")).toBeVisible();
    await expect(relatorio).toHaveCSS("padding-top", "0px");
    await expect(relatorio.getByRole("button", { name: "Abrir bloqueio" }).first()).toHaveCSS("border-top-width", "1px");
    await page.keyboard.press("Escape");
    await cadeado.press("Enter");
    await expect(relatorio.getByRole("list", { name: "Relatório de bloqueios" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(cadeado).toBeFocused();
    const titulo = await page.getByRole("heading", { name: "Agendamentos", level: 1 }).boundingBox();
    const atalho = await page.getByRole("link", { name: "Visualizar como listagem" }).boundingBox();
    expect(titulo && atalho).toBeTruthy();
    expect(atalho!.y >= titulo!.y + titulo!.height || atalho!.x >= titulo!.x + titulo!.width).toBe(true);
    if (process.env.CURCIOL_VISUAL_AGENDA === "1") {
      await page.setViewportSize({ width: 1440, height: 900 });
      await filtro.hover();
      await cadeado.hover();
      await expect(relatorio).toBeVisible();
      await page.screenshot({ path: info.outputPath("semana-relatorio-bloqueios.png") });
    }
    await filtro.click();
    await page.getByRole("checkbox", { name: "Todas as agendas" }).check();
    await page.keyboard.press("Escape");
    await expect(cadeado).toHaveCount(0);
    await expect(page.getByRole("list", { name: "Seleção de agendas" }).getByRole("listitem")).toHaveCount(2);
    const cards = dia.getByRole("button", { name: /Bloqueio · 13:15–14:45/ });
    await expect(cards).toHaveCount(2);
    await expect(cards.first()).toHaveCSS("height", "90px");
    const grade = page.getByRole("region", { name: "Calendário da agenda" });
    expect(await grade.evaluate((elemento) => elemento.scrollHeight - elemento.clientHeight)).toBeLessThanOrEqual(1);
    await expect(cards.first()).toHaveCSS("border-inline-start-width", "1px");
    const fundos = await cards.evaluateAll((itens) => itens.map((item) => getComputedStyle(item).backgroundColor));
    expect(new Set(fundos).size).toBe(2);
    const escala = page.getByLabel("Escala de horas");
    await expect(escala.getByText("13:00")).toBeVisible();
    await expect(escala.getByText("13:30")).toHaveCount(0);
    const cartao = cards.first();
    await cartao.scrollIntoViewIfNeeded();
    const previa = page.getByRole("tooltip");
    await cartao.evaluate((elemento: HTMLButtonElement) => {
      elemento.blur();
      elemento.focus({ preventScroll: true });
    });
    await expect(previa).toContainText("Treinamento Agenda Azul");
    await page.keyboard.press("Escape");
    await expect(previa).toHaveCount(0);
    await cartao.hover();
    await expect(previa).toContainText("10/06/2030 13:15 às 14:45");
    await expect(previa.getByText("Agenda", { exact: true })).toHaveCount(0);
  } finally {
    await db.$client.end({ timeout: 2 });
  }
});

test("02/RN-AG-008: mostra o compromisso legado fora da grade operacional", async ({ page }, info) => {
  const { unidade, conta } = await prepararConta(page);
  const db = criarDb(urlBancoE2e());
  try {
    const escritorioId = unidade.id;
    const profissional = await criarProfissional(db, escritorioId);
    await db.update(usuario).set({ pessoaId: profissional.id }).where(eq(usuario.id, conta.id));
    const [calendario] = await db.insert(agenda).values({
      escritorioId, profissionalId: profissional.id, nome: "Agenda histórica E2E",
    }).returning();
    const [tipo] = await db.insert(tipoCompromisso).values({
      escritorioId, nome: "Reunião fictícia",
    }).returning();
    await db.insert(compromissoHistorico).values({
      escritorioId, agendaId: calendario.id, tipoCompromissoId: tipo.id,
      dtInicio: "2027-05-26 14:00:00", dtFinal: "2027-03-26 16:00:00",
      observacao: "Observação histórica fictícia.", convidados: [],
    });
    const cliente = await criarCliente(db, escritorioId, { nome: "Cliente histórico fictício" });
    const [estado] = await db.insert(estadoAgenda).values({
      escritorioId, nome: "Agendado", codigo: "agendado", cor: "#112233",
    }).returning();
    await db.insert(agendamentoHistorico).values({
      escritorioId, agendaId: calendario.id, clienteId: cliente.id, estadoAgendaId: estado.id,
      dtInicial: "2027-05-26 13:00:00", dtFinal: "2027-05-26 12:00:00",
      original: { observacao: "Reserva histórica fictícia." },
      estados: [], procedimentos: [], convidados: [],
    });
    await db.insert(bloqueioHistorico).values({
      escritorioId, agendaId: calendario.id,
      dtInicio: "2027-05-26 15:00:00", dtFinal: "2027-05-26 11:00:00",
      original: { observacao: "Bloqueio histórico fictício." },
    });
    await page.goto("/agendamentos/agenda");
    await page.getByLabel("Data inicial", { exact: true }).fill("26/05/2027");
    await page.getByLabel("Data final", { exact: true }).fill("26/05/2027");
    const resumo = page.getByText("Compromissos históricos do período", { exact: true });
    await expect(resumo).toBeVisible();
    await resumo.focus();
    await resumo.press("Enter");
    await expect(page.getByText("Início 26/05/2027 14:00 · Fim 26/03/2027 16:00")).toBeVisible();
    await expect(page.getByText("Observação histórica fictícia.")).toBeVisible();
    const reservas = page.getByText("Reservas históricas do período", { exact: true });
    await expect(reservas).toBeVisible();
    await reservas.press("Enter");
    await expect(page.getByText("Início 26/05/2027 13:00 · Fim 26/05/2027 12:00")).toBeVisible();
    await expect(page.getByText("Reserva histórica fictícia.")).toBeVisible();
    const bloqueios = page.getByText("Bloqueios históricos do período", { exact: true });
    await expect(bloqueios).toBeVisible();
    await bloqueios.press("Enter");
    await expect(page.getByText("Início 26/05/2027 15:00 · Fim 26/05/2027 11:00")).toBeVisible();
    if (process.env.CURCIOL_VISUAL_COMPROMISSOS === "1") {
      for (const [nome, width, height] of [
        ["desktop", 1440, 900], ["tablet", 820, 900], ["mobile", 390, 844],
      ] as const) {
        await page.setViewportSize({ width, height });
        await page.evaluate(
          (escuro) => document.documentElement.classList.toggle("dark", escuro),
          nome === "tablet",
        );
        await resumo.locator("..").screenshot({
          path: info.outputPath(`compromissos-historicos-${nome}.png`), animations: "disabled",
        });
        await reservas.locator("..").screenshot({
          path: info.outputPath(`reservas-historicas-${nome}.png`), animations: "disabled",
        });
        await bloqueios.locator("..").screenshot({
          path: info.outputPath(`bloqueios-historicos-${nome}.png`), animations: "disabled",
        });
      }
    }
  } finally {
    await db.$client.end({ timeout: 2 });
  }
});

test("03/RN-ATD-008: configura a permissão de atendimento do profissional relacionado", async ({
  page,
}, info) => {
  const { unidade } = await prepararConta(page);
  const db = criarDb(urlBancoE2e());
  try {
    const titular = await criarProfissional(db, unidade.id, {
      nome: "Titular da Agenda",
    });
    const relacionado = await criarProfissional(db, unidade.id, {
      nome: "Profissional Relacionado",
    });
    await db.insert(agenda).values({
      escritorioId: unidade.id,
      nome: "Agenda com permissão",
      profissionalId: titular.id,
    });
    await page.goto("/configuracoes/geral/agendas");
    const visualizar = page.getByRole("button", {
      name: "Visualizar Agenda com permissão",
    });
    await visualizar.click();
    const painel = page.getByRole("dialog", { name: "Agenda com permissão" });
    await painel
      .getByRole("checkbox", { name: relacionado.nome, exact: true })
      .check();
    const permissao = painel.getByRole("checkbox", {
      name: `Pode manipular atendimentos · ${relacionado.nome}`,
    });
    await expect(permissao).not.toBeChecked();
    await permissao.focus();
    await permissao.press("Space");
    await expect(permissao).toBeChecked();
    await painel.getByRole("button", { name: "Salvar" }).click();
    await expect(painel).not.toBeVisible();
    await page.reload();
    await visualizar.click();
    await expect(permissao).toBeChecked();
    if (process.env.CURCIOL_VISUAL_AGENDA_PERMISSAO === "1") {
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
        await permissao.scrollIntoViewIfNeeded();
        await expect(permissao).toBeVisible();
        await painel.screenshot({
          path: info.outputPath(`permissao-agenda-${nome}.png`),
          animations: "disabled",
        });
      }
    }
  } finally {
    await db.$client.end({ timeout: 2 });
  }
});

test("02/RN-AG-010 02/RN-AG-071 11/RN-PUB-005 11/RN-PUB-006: busca horário, agenda e confirma pela página pública", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(180_000);
  page.setDefaultTimeout(45_000);
  const { unidade, conta } = await prepararConta(page);
  const db = criarDb(urlBancoE2e());
  try {
    const escritorioId = unidade.id;
    const profissional = await criarProfissional(db, escritorioId, {
      nome: "Profissional da Agenda",
    });
    const cliente = await criarCliente(db, escritorioId, {
      nome: "Cliente de Agenda E2E",
    });
    await criarCliente(db, escritorioId, { nome: "Cliente de Agenda Extra" });
    await db.transaction(async (tx) => {
      await semearAgenda(tx, escritorioId);
      await semearFinanceiro(tx, escritorioId);
      await tx
        .update(usuario)
        .set({ pessoaId: profissional.id })
        .where(eq(usuario.id, conta.id));
      await tx.insert(agenda).values([
        { escritorioId, nome: "Agenda de Teste", profissionalId: profissional.id, cor: "#1686A7" },
        { escritorioId, nome: "Agenda de Teste Auxiliar", profissionalId: profissional.id, cor: "#854D0E" },
      ]);
    });
    await page.goto("/agendamentos/agenda");
    await expect(page.getByRole("button", { name: "Semana", exact: true })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Filtrar agendas" }).click();
    const selecaoAgendas = page.getByRole("dialog", { name: "Agendas" });
    await selecaoAgendas.getByRole("searchbox", { name: "Buscar agendas" }).fill("auxiliar");
    await selecaoAgendas.getByRole("checkbox", { name: "Agenda de Teste Auxiliar", exact: true }).check();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("list", { name: "Seleção de agendas" }).getByRole("listitem")).toHaveCount(2);
    const filtroClientes = page.getByRole("button", { name: "Filtrar clientes" });
    await filtroClientes.click();
    const selecaoClientes = page.getByRole("dialog", { name: "Clientes" });
    await selecaoClientes.getByRole("searchbox", { name: "Buscar clientes" }).fill("Cliente de Agenda");
    await selecaoClientes.getByRole("checkbox", { name: cliente.nome, exact: true }).check();
    await selecaoClientes.getByRole("checkbox", { name: "Cliente de Agenda Extra", exact: true }).check();
    await page.keyboard.press("Escape");
    await expect(filtroClientes).toBeFocused();
    await expect(page.getByRole("list", { name: "Seleção de clientes" }).getByRole("listitem")).toHaveCount(2);
    await page.getByRole("button", { name: /^Limpar filtros \(\d+\)$/ }).click();
    await expect(page.getByRole("list", { name: "Seleção de clientes" })).toHaveCount(0);
    await page.getByRole("button", { name: "Novo agendamento" }).click();
    const painel = page.getByRole("dialog", { name: "Novo agendamento" });
    await painel.getByRole("tab", { name: "Repetições" }).press("Enter");
    await expect(painel.getByRole("checkbox", { name: "Repetir agendamento" })).toBeVisible();
    await painel.getByRole("tab", { name: "Convidados" }).press("Enter");
    await expect(painel.getByRole("tabpanel", { name: "Convidados" })).toBeVisible();
    await painel.getByRole("tab", { name: "Informações gerais" }).press("Enter");
    await painel
      .getByRole("combobox", { name: "Agenda", exact: true })
      .selectOption({ label: "Agenda de Teste" });
    await painel.getByLabel("Buscar cliente").fill("Cliente de Agenda");
    await painel
      .getByRole("combobox", { name: "Cliente", exact: true })
      .selectOption({ label: "Cliente de Agenda E2E" });
    await painel.getByRole("button", { name: "Horários disponíveis" }).click();
    const horarios = page.getByRole("dialog", { name: "Horários disponíveis" });
    await horarios
      .getByRole("button", { name: /^\w.+ - \d{2}\/\d{2}\/\d{4}$/ })
      .nth(1)
      .click();
    await horarios
      .getByRole("checkbox", { name: "09:00", exact: true })
      .check();
    await horarios.getByRole("button", { name: "Avançar" }).click();
    const salvo = page.waitForResponse(
      (r) =>
        r.request().method() === "POST" &&
        new URL(r.url()).pathname === "/api/agenda/agendamentos",
    );
    await painel.getByRole("button", { name: "Salvar agendamento" }).click();
    expect((await salvo).ok()).toBe(true);
    const [registro] = await db
      .select()
      .from(agendamento)
      .where(
        and(
          eq(agendamento.escritorioId, escritorioId),
          eq(agendamento.clienteId, cliente.id),
        ),
      );
    const token = await emitirLinkAgendamento(
      db,
      escritorioId,
      registro.id,
      "confirmar",
      new Date(),
    );
    const [consultaHistorica] = await db.select({ id: procedimento.id }).from(procedimento).where(and(
      eq(procedimento.escritorioId, escritorioId), eq(procedimento.codigo, "CONSULTA"),
    ));
    await db.insert(agendamentoProcedimentoHistorico).values({
      escritorioId, agendamentoId: registro.id, procedimentoId: consultaHistorica.id,
      original: { quantidade: 2, valor: null, valor_total: "37.25" },
    });
    const visitante = await browser.newPage();
    try {
      await visitante.goto("/agendamento/confirmar/legado");
      await expect(
        visitante.getByText("Link de agendamento inválido ou expirado."),
      ).toBeVisible();
      const linkPublico = await visitante.goto(
        "/agendamento/confirmar/" + token,
      );
      expect(linkPublico?.status()).toBe(200);
      await expect(
        visitante.getByRole("heading", { name: "Confirmar agendamento" }),
      ).toBeVisible();
      const respostaPublica = visitante.waitForResponse(
        (r) =>
          r.request().method() === "POST" &&
          new URL(r.url()).pathname === "/api/agendamento/resposta",
        { timeout: 45_000 },
      );
      await visitante
        .getByRole("button", { name: "Confirmar agendamento" })
        .press("Enter");
      expect((await respostaPublica).status()).toBe(200);
      await expect(
        visitante.getByText("Agendamento confirmado.", { exact: true }),
      ).toBeVisible();
    } finally {
      await visitante.close();
    }
    const carregouLista = page.waitForResponse(
      (r) =>
        r.request().method() === "GET" &&
        new URL(r.url()).pathname === "/api/agenda/agendamentos",
    );
    await page.getByRole("button", { name: "Mês", exact: true }).click();
    await expect(page.getByRole("button", { name: "Mês", exact: true })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Agenda", exact: true }).click();
    const diaAgendado = formatarBR(registro.dtInicial);
    await page.getByLabel("Data inicial", { exact: true }).fill(diaAgendado);
    await page.getByRole("button", { name: "Abrir calendário para data final", exact: true }).click();
    await page.getByLabel("Selecionar data final", { exact: true }).fill(dataISOEmSP(registro.dtInicial));
    const eventoCronologico = page.getByRole("region", { name: "Agenda cronológica" }).getByRole("button", { name: /Cliente de Agenda E2E/ });
    await expect(eventoCronologico).toBeVisible();
    await expect(eventoCronologico).toHaveCSS("border-inline-start-width", "1px");
    await eventoCronologico.hover();
    const previaAgendamento = page.getByRole("tooltip");
    await expect(previaAgendamento).toContainText("Confirmado");
    await expect(previaAgendamento.locator("dt")).toHaveText(["Horário", "Estado do agendamento", "Atendimento", "Profissional", "Cliente"]);
    const tituloDaPrevia = previaAgendamento.locator("p");
    await expect(tituloDaPrevia).toHaveCSS("background-color", "rgb(22, 134, 167)");
    await page.keyboard.press("Escape");
    await expect(page.getByLabel("Data inicial", { exact: true })).toHaveValue(diaAgendado);
    await expect(page.getByLabel("Data final", { exact: true })).toHaveValue(diaAgendado);
    if (process.env.CURCIOL_VISUAL_AGENDA === "1") {
      await page.getByText("Legenda", { exact: true }).click();
      for (const [nome, width, height] of [["desktop", 1440, 900], ["tablet", 820, 900], ["celular", 390, 844]] as const) {
        await page.setViewportSize({ width, height });
        await page.emulateMedia({ colorScheme: nome === "tablet" ? "dark" : "light", reducedMotion: "reduce" });
        await expect(page.getByRole("navigation", { name: "Controles do calendário" })).toBeVisible();
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        await page.screenshot({ path: info.outputPath(`agendamentos-cronologico-${nome}.png`), animations: "disabled", fullPage: true });
      }
      await page.setViewportSize({ width: 1280, height: 720 });
    }
    await page.getByRole("button", { name: "Dia", exact: true }).click();
    await expect(page.getByRole("button", { name: "Dia", exact: true })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("link", { name: "Visualizar como listagem" }).click();
    expect((await carregouLista).ok()).toBe(true);
    await expect(
      page.getByRole("cell", { name: "Cliente de Agenda E2E", exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Filtrar por Cliente" }).click();
    const filtroColuna = page.getByRole("dialog", { name: "Filtrar por Cliente" });
    await filtroColuna.getByLabel("Filtrar por Cliente").fill("Não existe");
    await filtroColuna.getByRole("button", { name: "Aplicar filtro" }).click();
    await expect(page.getByText("Nenhum agendamento para os filtros")).toBeVisible();
    await page.getByRole("button", { name: /^Limpar filtros \(\d+\)$/ }).click();
    await expect(page.getByRole("cell", { name: cliente.nome, exact: true })).toBeVisible();
    const pdf = await page.request.get("/api/agenda/agendamentos/relatorio");
    expect(pdf.ok()).toBe(true);
    expect((await pdf.body()).subarray(0, 4).toString("ascii")).toBe("%PDF");
    const imprimir = await page.getByRole("link", { name: "Imprimir", exact: true }).getAttribute("href");
    expect(imprimir).toBeTruthy();
    const pdfParaImprimir = await page.request.get(imprimir!);
    expect(pdfParaImprimir.headers()["content-disposition"]).toMatch(/^inline;/);
    const busca = await page
      .getByRole("searchbox", { name: "Cliente" })
      .boundingBox();
    const dataInicial = await page
      .getByLabel("Data inicial", { exact: true })
      .boundingBox();
    expect(busca).not.toBeNull();
    expect(dataInicial).not.toBeNull();
    expect(busca!.y).toBeLessThan(dataInicial!.y);
    const visualizar = page.getByRole("button", { name: "Visualizar agendamento de Cliente de Agenda E2E" });
    await visualizar.press("Enter");
    const painelAgendamento = page.getByRole("dialog", { name: "Detalhes do agendamento" });
    await expect(painelAgendamento).toHaveCSS("resize", "both");
    await painelAgendamento.getByRole("button", { name: "Maximizar janela" }).click();
    await expect(painelAgendamento).toHaveAttribute("data-modo", "maximizada");
    await painelAgendamento.getByRole("button", { name: "Minimizar janela" }).click();
    await expect(page.getByRole("button", { name: "Restaurar janela" })).toBeVisible();
    await page.getByRole("button", { name: "Restaurar janela" }).click();
    await expect(painelAgendamento).toHaveAttribute("data-modo", "normal");
    await painelAgendamento.getByRole("tab", { name: "Procedimentos" }).press("Enter");
    await painelAgendamento.getByText("Procedimentos históricos", { exact: true }).press("Enter");
    const historicos = painelAgendamento.getByRole("table", { name: "Procedimentos históricos da reserva" });
    await expect(historicos.getByRole("cell", { name: "Ausente" })).toBeVisible();
    await expect(historicos.getByRole("cell", { name: "R$ 37,25" })).toBeVisible();
    if (process.env.CURCIOL_VISUAL_COMPROMISSOS === "1") {
      for (const [nome, width, height] of [
        ["desktop", 1440, 900], ["tablet", 820, 900], ["mobile", 390, 844],
      ] as const) {
        await page.setViewportSize({ width, height });
        await page.emulateMedia({ colorScheme: nome === "tablet" ? "dark" : "light" });
        await expect.poll(() => historicos.evaluate((tabela) => {
          const area = tabela.parentElement;
          return Boolean(area && area.scrollWidth <= area.clientWidth);
        })).toBe(true);
        await painelAgendamento.screenshot({
          path: info.outputPath(`procedimentos-historicos-${nome}.png`), animations: "disabled",
        });
      }
      await page.setViewportSize({ width: 1280, height: 720 });
    }
    await page.keyboard.press("Escape");
    await expect(visualizar).toBeFocused();
    if (process.env.CURCIOL_VISUAL_AGENDA === "1") {
      await page.screenshot({ path: info.outputPath("agenda-desktop.png") });
      await page.setViewportSize({ width: 768, height: 1024 });
      await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
      await page.goto("/agendamentos/agenda");
      const dia = formatarBR(registro.dtInicial);
      await page.getByLabel("Data inicial", { exact: true }).fill(dia);
      await page.getByLabel("Data final", { exact: true }).fill(dia);
      const cartao = page.getByRole("button", {
        name: /Cliente de Agenda E2E/,
      });
      await cartao.scrollIntoViewIfNeeded();
      await page.screenshot({ path: info.outputPath("agenda-tablet.png") });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.emulateMedia({ colorScheme: "light" });
      await cartao.press("Enter");
      const detalhe = page.getByRole("dialog", {
        name: "Detalhes do agendamento",
      });
      await expect(
        detalhe.getByRole("heading", { name: "Cliente de Agenda E2E" }),
      ).toBeVisible();
      await page.screenshot({ path: info.outputPath("agenda-celular.png") });
      await page.keyboard.press("Escape");
      await expect(cartao).toBeFocused();
    }
  } finally {
    await db.$client.end({ timeout: 2 });
  }
});
