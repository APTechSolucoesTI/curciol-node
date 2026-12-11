import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { criarDb } from "../packages/db/src/client";
import {
  andamento,
  configBuscaAPartir,
  configBuscaPrazo,
  configBuscaPrazoTexto,
  escritorioIntegracao,
  processo,
  processoPublicacoesHistorico,
  processoVinculo,
  processoVinculoHistorico,
  publicacaoEtapa,
  tarefaStatus,
  tipoAndamento,
  tipoPrazo,
  tipoProcesso,
} from "../packages/db/src/schema/index";
import { criarProfissional } from "../packages/db/test/fixtures";
import { cifrar } from "../packages/core/src/cripto";
import { sincronizar } from "../packages/core/src/processos/publicacao.service";
import {
  criarFakePublicacoes,
  intimacaoFicticia,
} from "../packages/integrations/publicacoes/fake";
import { urlBancoE2e } from "./ambiente";
import { prepararConta } from "./fixtures-acesso";

test("04/RN-VIN-008: mostra o principal histórico sem oferecer desvinculação", async ({
  page,
}, info) => {
  const { unidade } = await prepararConta(page);
  const db = criarDb(urlBancoE2e());
  const escritorioId = unidade.id;
  try {
    const [tipo] = await db
      .insert(tipoProcesso)
      .values({ escritorioId, codigo: "JUDICIAL", nome: "Judicial" })
      .returning();
    const numeros = [
      "1000001-01.2020.8.26.0019",
      "1000002-02.2020.8.26.0019",
      "1000003-03.2020.8.26.0019",
    ];
    const [incidente, ativo, historico] = await db
      .insert(processo)
      .values(numeros.map((numeroCnjNumero) => ({
        escritorioId,
        tipoProcessoId: tipo.id,
        numeroCnjNumero,
      })))
      .returning();
    await db.insert(processoVinculo).values({
      escritorioId,
      processoIncidenteId: incidente.id,
      processoPrincipalId: ativo.id,
    });
    await db.insert(processoVinculoHistorico).values({
      escritorioId,
      processoIncidenteId: incidente.id,
      processoPrincipalId: historico.id,
    });
    await page.goto("/processos?processo=" + incidente.id);
    const lista = await page.request.get(
      "/api/processos/registro?tipos=" + tipo.id + "&sort=clientes&dir=asc",
    );
    expect(lista.ok()).toBe(true);
    expect(await lista.json()).toMatchObject({ pageSize: 20, total: 3 });
    await page.getByRole("tab", { name: "Vínculos" }).click();
    const painel = page.getByRole("tabpanel", { name: "Vínculos" });
    const anterior = painel.getByRole("listitem").filter({ hasText: numeros[2] });
    await expect(anterior.getByText("Histórico", { exact: true })).toBeVisible();
    await expect(
      anterior.getByRole("button", { name: "Desvincular processo" }),
    ).toHaveCount(0);
    const vigente = painel.getByRole("listitem").filter({ hasText: numeros[1] });
    await expect(
      vigente.getByRole("button", { name: "Desvincular processo" }),
    ).toBeVisible();
    if (process.env.CURCIOL_VISUAL_VINCULOS === "1") {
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
        await painel.screenshot({
          path: info.outputPath(`vinculos-historicos-${nome}.png`),
          animations: "disabled",
        });
      }
    }
  } finally {
    await db.$client.end({ timeout: 2 });
  }
});

test("sincroniza publicação fictícia e confirma prazo antes de preparar tarefa", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const { unidade } = await prepararConta(page);
  const db = criarDb(urlBancoE2e());
  const nucleo = "1000001-01.2020.8.26.0019";
  const ativa = process.env.APP_ENCRYPTION_KEY;
  process.env.APP_ENCRYPTION_KEY = randomBytes(32).toString("hex");
  try {
    const escritorioId = unidade.id;
    await db.insert(tarefaStatus).values({
      escritorioId,
      nome: "A fazer",
      kanban: 1,
      cor: "#1686A7",
      inicial: true,
    });
    const profissional = await criarProfissional(db, escritorioId);
    const [tipo] = await db
      .insert(tipoProcesso)
      .values({ escritorioId, codigo: "JUDICIAL", nome: "Judicial" })
      .returning();
    await db.insert(processo).values({
      escritorioId,
      tipoProcessoId: tipo.id,
      numeroCnjNumero: nucleo,
    });
    await db
      .insert(publicacaoEtapa)
      .values({ escritorioId, etapaNome: "Intimação", padrao: true });
    const [dias] = await db
      .insert(tipoPrazo)
      .values({ escritorioId, codigo: "UTIL", nome: "Útil" })
      .returning();
    const [inicio] = await db
      .insert(configBuscaAPartir)
      .values({ escritorioId, nome: "Após disponibilização", addDias: 1 })
      .returning();
    const [regra] = await db
      .insert(configBuscaPrazo)
      .values({
        escritorioId,
        titulo: "Apresentar defesa",
        prazo: 15,
        tipoPrazoId: dias.id,
        configBuscaAPartirId: inicio.id,
      })
      .returning();
    await db.insert(configBuscaPrazoTexto).values({
      escritorioId,
      configBuscaPrazoId: regra.id,
      texto: "apresentar defesa",
    });
    await db.insert(escritorioIntegracao).values({
      escritorioId,
      tipo: "publicacoes",
      segredoCifrado: cifrar(
        JSON.stringify({ [String(profissional.id)]: "chave-exclusiva-e2e" }),
      ),
    });
    const cliente = criarFakePublicacoes([
      intimacaoFicticia({
        numeroUnicoProcesso: nucleo,
        titulo: "Intimação fictícia para defesa",
        textoPublicacao: "A parte deverá apresentar defesa.",
        jornal: {
          nomeJornal: "Diário fictício",
          dataTratamento: "2026-11-13",
          dataDisponibilizacao_Publicacao: "2026-11-13",
          termoReferenciaData: null,
        },
      }),
    ]);
    await page.route("**/api/publicacoes/sincronizar", async (route) => {
      const resultado = await sincronizar(
        {
          db,
          escritorioId: Number(escritorioId),
          agora: new Date(),
          requestId: "e2e-publicacoes",
        },
        { de: "2026-11-13", ate: "2026-11-13" },
        { cliente },
      );
      await route.fulfill({ json: resultado });
    });
    await page.goto("/processos/publicacoes");
    await page.getByRole("button", { name: "Sincronizar publicações" }).click();
    await expect(
      page.getByText("Intimação fictícia para defesa", { exact: true }),
    ).toBeVisible({ timeout: 25_000 });
    const ordenadas = await page.request.get(
      "/api/processos/publicacoes?page=1&sort=titulo&dir=asc&situacoes=nao-tratado,sem-prazo",
    );
    expect(ordenadas.ok()).toBe(true);
    expect(await ordenadas.json()).toMatchObject({
      total: 1,
      itens: [{ titulo: "Intimação fictícia para defesa" }],
    });
    await expect(page.getByRole("navigation", { name: "Paginação da listagem" }))
      .toContainText("1–1 de 1");
    await page.getByRole("button", { name: /^Não tratado \(1\)$/ }).click();
    await expect(page.getByRole("button", { name: "Limpar filtros (1)" })).toBeVisible();
    await page.getByRole("button", { name: "Limpar filtros (1)" }).click();
    const linha = page.getByRole("row").filter({ hasText: nucleo });
    await linha.getByRole("button", { name: "Visualizar publicação" }).click();
    const painel = page.getByRole("dialog");
    await expect(
      painel.getByRole("link", { name: "Ver processo" }),
    ).toBeVisible();
    await painel.getByRole("button", { name: "Sugestão de prazo" }).click();
    await expect(painel.getByText("04/12/2026", { exact: true })).toBeVisible({
      timeout: 25_000,
    });
    await painel.getByRole("button", { name: "Confirmar prazo" }).click();
    await expect(
      painel.locator("dl").getByText("04/12/2026", { exact: true }),
    ).toBeVisible({ timeout: 25_000 });
    await painel.getByRole("button", { name: "Adicionar tarefa" }).click();
    await expect(
      painel.getByRole("heading", {
        name: "Nova tarefa da publicação",
        exact: true,
      }),
    ).toBeVisible({ timeout: 25_000 });
    await expect(painel.getByLabel("Título da tarefa")).toHaveValue(nucleo, {
      timeout: 30_000,
    });
    if (process.env.CURCIOL_VISUAL_PROCESSOS === "1") {
      await page.screenshot({
        path: test.info().outputPath("publicacoes-desktop.png"),
      });
    }
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await page.setViewportSize({ width: 820, height: 900 });
    await painel
      .getByRole("link", { name: "Ver processo", exact: true })
      .click();
    const ficha = page.getByRole("dialog", { name: "Ficha do processo" });
    await expect(ficha.getByRole("heading", { name: nucleo })).toBeVisible({
      timeout: 25_000,
    });
    if (process.env.CURCIOL_VISUAL_PROCESSOS === "1") {
      await page.screenshot({
        path: test.info().outputPath("processo-tablet.png"),
      });
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await ficha.getByRole("tab", { name: "Dados" }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(ficha.getByRole("tab", { name: "Vínculos" })).toBeFocused();
    await ficha.getByRole("tab", { name: "Publicações" }).click();
    await expect(
      ficha.getByRole("link", { name: "Intimação fictícia para defesa" }),
    ).toBeVisible();
    if (process.env.CURCIOL_VISUAL_PROCESSOS === "1") {
      await page.screenshot({
        path: test.info().outputPath("processo-celular.png"),
      });
    }
    await ficha.getByRole("tab", { name: "Vínculos" }).click();
    await ficha.getByRole("button", { name: "Criar incidente" }).click();
    await ficha.getByLabel("Número CNJ").fill(nucleo + "/01");
    await ficha.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(
      ficha.getByRole("button", { name: nucleo + "/01", exact: true }),
    ).toBeVisible({ timeout: 25_000 });
    await ficha.getByRole("button", { name: "Fechar janela" }).click();
    await page.getByRole("button", { name: "Novo processo" }).click();
    const novo = page.getByRole("dialog", { name: "Novo processo" });
    await novo
      .getByLabel("Tipo de processo")
      .selectOption({ label: "Judicial" });
    const avulso = "1000010-01.2020.8.26.0019";
    await novo.getByLabel("Número CNJ").fill(avulso);
    await novo.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(ficha.getByRole("heading", { name: avulso })).toBeVisible({
      timeout: 25_000,
    });
  } finally {
    if (ativa === undefined) delete process.env.APP_ENCRYPTION_KEY;
    else process.env.APP_ENCRYPTION_KEY = ativa;
    await db.$client.end({ timeout: 2 });
  }
});

test("mostra a etapa e a data originais de um andamento histórico na ficha", async ({ page }, info) => {
  const { unidade } = await prepararConta(page);
  const db = criarDb(urlBancoE2e());
  const escritorioId = unidade.id;
  try {
    const [tipo] = await db.insert(tipoProcesso)
      .values({ escritorioId, codigo: "JUDICIAL", nome: "Judicial" }).returning();
    const [registro] = await db.insert(processo).values({
      escritorioId,
      tipoProcessoId: tipo.id,
      numeroCnjNumero: "1000004-04.2020.8.26.0019",
    }).returning();
    const [etapa] = await db.insert(publicacaoEtapa)
      .values({ escritorioId, etapaNome: "Fase recursal" }).returning();
    const [tipoDoAndamento] = await db.insert(tipoAndamento)
      .values({ escritorioId, nome: "Andamento" }).returning();
    const [item] = await db.insert(andamento).values({
      escritorioId,
      processoId: registro.id,
      tipoAndamentoId: tipoDoAndamento.id,
      titulo: "Andamento fictício",
    }).returning();
    await db.insert(processoPublicacoesHistorico).values({
      escritorioId,
      processoId: registro.id,
      andamentoId: item.id,
      publicacaoEtapaId: etapa.id,
      dateLog: new Date("2026-01-11T13:00:00Z"),
      complemento: "Observação histórica fictícia.",
    });
    await page.goto("/processos?processo=" + registro.id);
    await page.getByRole("tab", { name: "Andamentos" }).click();
    const painel = page.getByRole("tabpanel", { name: "Andamentos" });
    await expect(painel.getByRole("heading", { name: "Histórico do legado" })).toBeVisible();
    await expect(painel.getByText("11/01/2026, 10:00 · Fase recursal")).toBeVisible();
    await expect(painel.getByText("Observação histórica fictícia.")).toBeVisible();
    if (process.env.CURCIOL_VISUAL_EVENTOS === "1") {
      const historico = painel.getByRole("region", { name: "Histórico do legado" });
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
        await historico.screenshot({
          path: info.outputPath(`eventos-historicos-${nome}.png`),
          animations: "disabled",
        });
      }
    }
  } finally {
    await db.$client.end({ timeout: 2 });
  }
});
