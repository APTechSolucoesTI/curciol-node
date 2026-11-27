import { expect, test } from "@playwright/test";
import { and, eq } from "drizzle-orm";
import { criarAdaptadorEmail, salvarConfiguracaoSmtp } from "../packages/core/src/mensageria/email.service.ts";
import { despacharMensagens } from "../packages/core/src/mensageria/outbox.ts";
import { criarDb } from "../packages/db/src/client.ts";
import { agenda, agendamento, estadoAgenda, usuario } from "../packages/db/src/schema/index.ts";
import { semearAgenda } from "../packages/db/src/seed/agenda.ts";
import { semearTemplatesPadrao } from "../packages/db/src/seed/templates.ts";
import { criarCliente, criarProfissional } from "../packages/db/test/fixtures.ts";
import { SmtpFake } from "../packages/integrations/smtp/index.ts";
import { arquivosE2e, chaveCriptoE2e, emailE2e, urlBancoE2e } from "./ambiente.ts";
import { prepararConta } from "./fixtures-acesso.ts";

test("09/RN-EML-015 09/RN-EML-027 09/RN-EML-030: envia e-mail com anexo e mostra o status enviado", async ({ page }, info) => {
  test.setTimeout(180000);
  page.setDefaultTimeout(45000);
  const { unidade, conta } = await prepararConta(page);
  const db = criarDb(urlBancoE2e());
  const anteriores = {
    APP_ENV: process.env.APP_ENV,
    APP_ENCRYPTION_KEY: process.env.APP_ENCRYPTION_KEY,
    DESTINOS_TESTE: process.env.DESTINOS_TESTE,
    FILES_DIR: process.env.FILES_DIR,
  };
  process.env.APP_ENV = "homologacao";
  process.env.APP_ENCRYPTION_KEY = chaveCriptoE2e();
  process.env.DESTINOS_TESTE = emailE2e;
  process.env.FILES_DIR = arquivosE2e();
  try {
    const escritorioId = unidade.id;
    const cliente = await criarCliente(db, escritorioId, {
      nome: "Cliente SMTP E2E", aceitaReceberMensagensWhatsapp: true,
    });
    const profissional = await criarProfissional(db, escritorioId, { nome: "Profissional SMTP E2E" });
    const reserva = await db.transaction(async (tx) => {
      await semearAgenda(tx, escritorioId);
      await semearTemplatesPadrao(tx, escritorioId);
      await tx.update(usuario).set({ pessoaId: profissional.id }).where(eq(usuario.id, conta.id));
      const [calendario] = await tx.insert(agenda).values({
        escritorioId, nome: "Agenda SMTP E2E", profissionalId: profissional.id,
      }).returning();
      const [confirmado] = await tx.select({ id: estadoAgenda.id }).from(estadoAgenda)
        .where(and(eq(estadoAgenda.escritorioId, escritorioId), eq(estadoAgenda.codigo, "confirmado")));
      const agora = Date.now();
      const [registro] = await tx.insert(agendamento).values({
        escritorioId, agendaId: calendario.id, clienteId: cliente.id, estadoAgendaId: confirmado.id,
        dtInicial: new Date(agora + 86400000), dtFinal: new Date(agora + 88200000),
      }).returning();
      return registro;
    });
    await salvarConfiguracaoSmtp(db, escritorioId, {
      host: "smtp.example.test", porta: 587, usuario: "ficticio", senha: "credencial-ficticia",
      emailRemetente: "origem@example.test", nomeRemetente: "Escritório fictício",
    });
    await page.goto("/agendamentos/listagem");
    await page.getByRole("button", { name: "Visualizar agendamento de Cliente SMTP E2E" }).click();
    await page.getByRole("tab", { name: "E-mails", exact: true }).click();
    await page.getByRole("button", { name: "Enviar e-mail", exact: true }).click();
    const envio = page.getByRole("dialog", { name: "Enviar e-mail" });
    await envio.getByLabel("Editar manualmente").check();
    await envio.getByLabel("Assunto", { exact: true }).fill("Documento da consulta");
    await envio.getByLabel("Mensagem (HTML)").fill("<p>Olá, {{cliente}}.</p>");
    await envio.getByLabel("Enviar para (e-mail de teste)").fill(emailE2e);
    await envio.getByLabel("Acrescentar anexos").setInputFiles({
      name: "consulta.txt", mimeType: "text/plain", buffer: Buffer.from("Anexo fictício da consulta.", "utf8"),
    });
    await envio.getByRole("button", { name: "Atualizar prévia" }).click();
    await expect(envio.frameLocator('iframe[title="Prévia do e-mail"]').getByText("Olá, Cliente SMTP E2E.")).toBeVisible();
    if (process.env.CURCIOL_VISUAL_EMAIL === "1") {
      for (const width of [1280, 768, 390]) {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme: width === 1280 ? "light" : "dark", reducedMotion: "reduce" });
        await page.screenshot({ path: info.outputPath("email-" + width + ".png") });
      }
    }
    const resposta = page.waitForResponse((r) => r.request().method() === "POST" &&
      new URL(r.url()).pathname.endsWith("/agendamentos/" + reserva.id));
    await envio.getByRole("button", { name: "Enviar e-mail", exact: true }).click();
    expect((await resposta).ok()).toBe(true);
    const smtp = new SmtpFake();
    await despacharMensagens({ db, escritorioId, email: criarAdaptadorEmail(db, smtp) });
    expect(smtp.envios).toHaveLength(1);
    expect(smtp.envios[0]?.anexos?.[0]?.content.toString()).toBe("Anexo fictício da consulta.");
    await expect(page.getByText("Enviado", { exact: true })).toBeVisible({ timeout: 15000 });
    const link = page.getByRole("link", { name: "consulta.txt · 1 KB" });
    await expect(link).toBeVisible();
    const download = await page.request.get((await link.getAttribute("href"))!);
    expect(download.headers()["content-disposition"]).toContain("attachment");
    expect(await download.text()).toBe("Anexo fictício da consulta.");
  } finally {
    for (const [chave, valor] of Object.entries(anteriores)) {
      if (valor === undefined) delete process.env[chave];
      else process.env[chave] = valor;
    }
    await db.$client.end({ timeout: 2 });
  }
});
