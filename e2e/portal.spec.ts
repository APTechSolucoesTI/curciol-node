import { expect, test } from "@playwright/test";
import { and, desc, eq } from "drizzle-orm";
import { decifrar } from "../packages/core/src/cripto.ts";
import { criarDb } from "../packages/db/src/client.ts";
import {
  andamento,
  contratoPessoa,
  contratoProcesso,
  mensagemSaida,
  processo,
  processoPublicacoes,
  processoVinculo,
  publicacaoEtapa,
  tipoAndamento,
  tipoProcesso,
} from "../packages/db/src/schema/index.ts";
import {
  criarCliente,
  criarContratoTeste,
} from "../packages/db/test/fixtures.ts";
import { chaveCriptoE2e, emailE2e, urlBancoE2e } from "./ambiente";
import { prepararConta } from "./fixtures-acesso";

test("11/RN-POR-002 11/RN-POR-006 11/RN-PUB-001: envia acesso, define senha e acompanha apenas a família visível", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(120_000);
  const { unidade } = await prepararConta(page);
  const db = criarDb(urlBancoE2e());
  const clienteContexto = await browser.newContext({
    viewport: { width: 390, height: 844 },
    colorScheme: "dark",
  });
  try {
    const escritorioId = unidade.id;
    const cliente = await criarCliente(db, escritorioId, {
      nome: "Titular do portal",
      cpfCnpj: "52998224725",
      email: emailE2e,
    });
    const terceiro = await criarCliente(db, escritorioId, {
      nome: "Outro titular",
    });
    const titular = await criarContratoTeste(db, escritorioId);
    const alheio = await criarContratoTeste(db, escritorioId, {
      numero: "0000002/2026",
    });
    await db.insert(contratoPessoa).values([
      {
        escritorioId,
        contratoId: titular.id,
        clienteId: cliente.id,
        percentual: "100",
      },
      {
        escritorioId,
        contratoId: alheio.id,
        clienteId: terceiro.id,
        percentual: "100",
      },
    ]);
    const [tipo] = await db
      .insert(tipoProcesso)
      .values({
        escritorioId,
        codigo: "JUDICIAL",
        nome: "Judicial",
      })
      .returning();
    const [topo, filho, externo] = await db
      .insert(processo)
      .values(
        ["2026.001", "2026.002", "2026.003"].map((numeroCnjNumero) => ({
          escritorioId,
          tipoProcessoId: tipo.id,
          numeroCnjNumero,
          exibirCliente: true,
        })),
      )
      .returning();
    await db.insert(contratoProcesso).values([
      { escritorioId, contratoId: titular.id, processoId: topo.id },
      { escritorioId, contratoId: titular.id, processoId: filho.id },
      { escritorioId, contratoId: alheio.id, processoId: externo.id },
    ]);
    await db.insert(processoVinculo).values({
      escritorioId,
      processoPrincipalId: topo.id,
      processoIncidenteId: filho.id,
    });
    const [etapa] = await db
      .insert(publicacaoEtapa)
      .values({
        escritorioId,
        etapaNome: "Decisão registrada",
        judicial: true,
        ordemPrioridade: 20,
      })
      .returning();
    const [tipoMovimento] = await db
      .insert(tipoAndamento)
      .values({
        escritorioId,
        nome: "Movimentação",
      })
      .returning();
    const [evento] = await db
      .insert(andamento)
      .values({
        escritorioId,
        processoId: filho.id,
        tipoAndamentoId: tipoMovimento.id,
        titulo: "Andamento interno",
        dataAndamento: new Date(),
        etapaVerificada: true,
        publicacaoEtapaId: etapa.id,
      })
      .returning();
    await db.insert(processoPublicacoes).values({
      escritorioId,
      processoId: filho.id,
      andamentoId: evento.id,
      publicacaoEtapaId: etapa.id,
      complemento: "A decisão está disponível para acompanhamento.",
    });

    await page.goto("/pessoas/clientes");
    await page
      .getByRole("button", { name: "Editar Titular do portal" })
      .click();
    await page
      .getByRole("button", { name: "Enviar acesso ao portal", exact: true })
      .click();
    const dialogo = page.getByRole("alertdialog", {
      name: "Enviar acesso ao portal",
    });
    await dialogo.getByRole("button", { name: "Enviar link" }).click();
    await expect(page.getByText("Link de acesso enfileirado.")).toBeVisible();
    const [saida] = await db
      .select()
      .from(mensagemSaida)
      .where(
        and(
          eq(mensagemSaida.escritorioId, escritorioId),
          eq(mensagemSaida.origemId, cliente.id),
          eq(mensagemSaida.origemTipo, "primeiro_acesso"),
        ),
      )
      .orderBy(desc(mensagemSaida.id))
      .limit(1);
    expect(saida.payloadCifrado).toBe(true);
    const chaveAnterior = process.env.APP_ENCRYPTION_KEY;
    process.env.APP_ENCRYPTION_KEY = chaveCriptoE2e();
    let primeiroAcesso: URL;
    try {
      const { texto } = JSON.parse(
        decifrar(Buffer.from(String(saida.payload.conteudo), "base64")),
      ) as { texto: string };
      const link = texto.match(
        /http:\/\/127\.0\.0\.1:3102\/portal\/primeiro-acesso\/[^\s]+/,
      )?.[0];
      expect(link).toBeTruthy();
      primeiroAcesso = new URL(link!);
    } finally {
      if (chaveAnterior === undefined) delete process.env.APP_ENCRYPTION_KEY;
      else process.env.APP_ENCRYPTION_KEY = chaveAnterior;
    }
    const portal = await clienteContexto.newPage();
    const abertura = await portal.goto(
      primeiroAcesso.pathname + primeiroAcesso.search,
    );
    expect(abertura?.headers()["referrer-policy"]).toBe("no-referrer");
    await portal
      .getByLabel("Nova senha", { exact: true })
      .fill("senha sintética do portal");
    await portal
      .getByLabel("Confirmar senha", { exact: true })
      .fill("senha sintética do portal");
    await portal.getByRole("button", { name: "Definir senha" }).click();
    await expect(
      portal.getByRole("heading", { name: "Portal do cliente" }),
    ).toBeVisible();
    await expect(
      portal.getByLabel("Código do escritório", { exact: true }),
    ).toHaveValue(unidade.codigo);
    if (process.env.CURCIOL_VISUAL_PORTAL === "1") {
      await portal.screenshot({
        path: info.outputPath("portal-login-celular.png"),
      });
    }
    await portal
      .getByLabel("CPF ou CNPJ", { exact: true })
      .fill("529.982.247-25");
    await portal
      .getByLabel("Senha", { exact: true })
      .fill("senha sintética do portal");
    await portal.getByRole("button", { name: "Entrar" }).press("Enter");
    await portal
      .getByRole("link", { name: "Processos", exact: true })
      .first()
      .click();
    await portal.getByRole("link", { name: /2026\.001/ }).click();
    await expect(
      portal.getByText("A decisão está disponível para acompanhamento."),
    ).toBeVisible();
    await expect(portal.getByText("2026.002", { exact: true })).toHaveCount(0);
    expect(
      await portal.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);
    if (process.env.CURCIOL_VISUAL_PORTAL === "1") {
      await portal.screenshot({
        path: info.outputPath("portal-timeline-celular.png"),
      });
      await portal.setViewportSize({ width: 768, height: 1024 });
      await expect(
        portal.getByRole("heading", { name: "Linha do tempo" }),
      ).toBeVisible();
      expect(
        await portal.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(768);
      await portal.screenshot({
        path: info.outputPath("portal-timeline-tablet.png"),
      });
      await portal.setViewportSize({ width: 1440, height: 900 });
      await portal.emulateMedia({ colorScheme: "light" });
      await portal.getByRole("link", { name: "Voltar aos processos" }).click();
      await expect(portal.getByRole("table")).toBeVisible();
      await portal.screenshot({
        path: info.outputPath("portal-lista-desktop.png"),
      });
    }
    expect(
      (
        await portal.request.get("/api/portal/processos/" + externo.id)
      ).status(),
    ).toBe(404);
    await portal.goto("/portal/processos/" + externo.id);
    await expect(
      portal.getByText(
        "Este processo não está disponível para acompanhamento.",
      ),
    ).toBeVisible();
    await portal.getByRole("button", { name: "Sair", exact: true }).click();
    await expect(
      portal.getByRole("heading", { name: "Portal do cliente", exact: true }),
    ).toBeVisible();
    expect((await portal.request.get("/api/portal/processos")).status()).toBe(
      401,
    );
  } finally {
    await clienteContexto.close();
    await db.$client.end({ timeout: 2 });
  }
});

test("11/RN-PUB-002 11/RN-PUB-003 11/RN-PUB-004: mantém as entradas públicas explícitas", async ({
  page,
  request,
}) => {
  await page.goto("/?public_view=1&class=ProcessosFormView");
  await expect(
    page.getByRole("heading", { name: "Entrar no Curciol" }),
  ).toBeVisible();
  await page.goto("/portal");
  await expect(
    page.getByRole("heading", { name: "Portal do cliente" }),
  ).toBeVisible();
  expect((await request.get("/api/portal/processos")).status()).toBe(401);
  expect((await request.get("/MadRestServer.php")).status()).toBe(404);
});
