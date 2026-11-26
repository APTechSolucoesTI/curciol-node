import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { and, eq } from "drizzle-orm";
import { criarDb } from "../packages/db/src/client.ts";
import {
  agenda,
  agendamento,
  apchatWebhookEvento,
  escritorioIntegracao,
  estadoAgenda,
  mensagem,
  mensagemSaida,
  usuario,
} from "../packages/db/src/schema/index.ts";
import { semearAgenda } from "../packages/db/src/seed/agenda.ts";
import { semearTemplatesPadrao } from "../packages/db/src/seed/templates.ts";
import {
  criarCliente,
  criarProfissional,
} from "../packages/db/test/fixtures.ts";
import { cifrar } from "../packages/core/src/cripto.ts";
import { criarAdaptadorWhatsapp } from "../packages/core/src/mensageria/apchat.ts";
import { despacharMensagens } from "../packages/core/src/mensageria/outbox.ts";
import { processarRespostasApchat } from "../packages/core/src/mensageria/respostas-apchat.service.ts";
import {
  ApchatApiFake,
  ApchatBancoFake,
} from "../packages/integrations/apchat/index.ts";
import { chaveCriptoE2e, urlBancoE2e, whatsappE2e } from "./ambiente.ts";
import { prepararConta } from "./fixtures-acesso.ts";

test.use({ locale: "pt-BR" });

test("08/RN-RS-007 02/RN-AG-052: agendamento, saída WhatsApp e resposta SIM no APChat fictício", async ({
  page,
}, info) => {
  test.setTimeout(180_000);
  page.setDefaultTimeout(45_000);
  const { unidade, conta } = await prepararConta(page);
  const db = criarDb(urlBancoE2e());
  const escritorioId = unidade.id;
  const anteriores = {
    APP_ENV: process.env.APP_ENV,
    APP_ENCRYPTION_KEY: process.env.APP_ENCRYPTION_KEY,
    DESTINOS_TESTE: process.env.DESTINOS_TESTE,
  };
  process.env.APP_ENV = "homologacao";
  process.env.APP_ENCRYPTION_KEY = chaveCriptoE2e();
  process.env.DESTINOS_TESTE = whatsappE2e;
  try {
    const cliente = await criarCliente(db, escritorioId, {
      nome: "Cliente WhatsApp E2E",
      telefone: "1933330000",
      aceitaReceberMensagensWhatsapp: true,
    });
    const profissional = await criarProfissional(db, escritorioId, {
      nome: "Profissional WhatsApp E2E",
    });
    const chave = randomBytes(32).toString("hex");
    await db.transaction(async (tx) => {
      await semearAgenda(tx, escritorioId);
      await semearTemplatesPadrao(tx, escritorioId);
      await tx
        .update(usuario)
        .set({ pessoaId: profissional.id })
        .where(eq(usuario.id, conta.id));
      await tx.insert(agenda).values({
        escritorioId,
        profissionalId: profissional.id,
        nome: "Agenda WhatsApp E2E",
      });
      await tx.insert(escritorioIntegracao).values({
        escritorioId,
        tipo: "apchat",
        config: { urlApi: "https://apchat.example.test/ficticio" },
        segredoCifrado: cifrar(
          JSON.stringify({ token: "token-ficticio", chaveWebhook: chave }),
        ),
      });
    });

    await page.goto("/configuracoes/apchat/templates");
    await expect(
      page.getByRole("heading", { name: "Templates de mensagens" }),
    ).toBeVisible();
    const filtrouOrigem = page.waitForResponse((resposta) => {
      const url = new URL(resposta.url());
      return (
        url.pathname.endsWith("/templates") &&
        url.searchParams.get("origem") === "META"
      );
    });
    await page
      .getByRole("combobox", { name: "Filtrar origem" })
      .selectOption("META");
    expect((await filtrouOrigem).ok()).toBe(true);
    await expect(
      page.getByText("Nenhum template para os filtros"),
    ).toBeVisible();
    await page.getByRole("button", { name: "Limpar filtros (1)" }).click();
    const editar = page
      .getByRole("row")
      .filter({ hasText: "WhatsApp" })
      .getByRole("button", {
        name: "Editar Confirmação de agendamento",
        exact: true,
      });
    await editar.press("Enter");
    const editor = page.getByRole("dialog", { name: "Editar template" });
    await editor.getByRole("button", { name: "Mostrar prévia" }).press("Enter");
    await expect(
      editor.getByText(/Responda SIM para confirmar/u),
    ).toBeVisible();
    const texto = editor.getByLabel("Mensagem do template");
    await texto.fill(
      (await texto.inputValue()) +
        "\n\nChegue com dez minutos de antecedência.",
    );
    await expect(
      editor.getByText(/Chegue com dez minutos de antecedência\./u),
    ).toBeVisible();
    if (process.env.CURCIOL_VISUAL_APCHAT === "1") {
      await page.screenshot({
        path: info.outputPath("apchat-templates-desktop.png"),
      });
      for (const largura of [768, 390]) {
        await page.setViewportSize({ width: largura, height: 900 });
        await page.emulateMedia({
          colorScheme: "dark",
          reducedMotion: "reduce",
        });
        expect(
          await editor.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        ).toBe(true);
        await editor
          .getByRole("button", { name: "Atualizar prévia" })
          .scrollIntoViewIfNeeded();
        await expect(
          editor.getByText(/Responda SIM para confirmar/u),
        ).toBeInViewport();
        await page.screenshot({
          path: info.outputPath("apchat-templates-" + largura + ".png"),
        });
      }
      await page.setViewportSize({ width: 1280, height: 800 });
    }
    const salvar = editor.getByRole("button", { name: "Salvar template" });
    await salvar.scrollIntoViewIfNeeded();
    await expect(salvar).toBeInViewport();
    await editor.getByRole("button", { name: "Ocultar prévia" }).press("Enter");
    await expect(
      editor.getByRole("button", { name: "Mostrar prévia" }),
    ).toBeFocused();
    await editor.getByRole("button", { name: "Cancelar" }).click();

    await page.goto("/agendamentos/agenda");
    await page.getByRole("button", { name: "Novo agendamento" }).click();
    const painel = page.getByRole("dialog", { name: "Novo agendamento" });
    await painel
      .getByRole("combobox", { name: "Agenda", exact: true })
      .selectOption({ label: "Agenda WhatsApp E2E" });
    await painel.getByLabel("Buscar cliente").fill("Cliente WhatsApp");
    await painel
      .getByRole("combobox", { name: "Cliente", exact: true })
      .selectOption({ label: "Cliente WhatsApp E2E" });
    await painel.getByRole("button", { name: "Horários disponíveis" }).click();
    const horarios = page.getByRole("dialog", { name: "Horários disponíveis" });
    await horarios
      .getByRole("button", { name: /^\w.+ - \d{2}\/\d{2}\/\d{4}$/u })
      .nth(1)
      .click();
    await horarios
      .getByRole("checkbox", { name: "09:00", exact: true })
      .check();
    await horarios.getByRole("button", { name: "Avançar" }).click();
    const salvou = page.waitForResponse(
      (r) =>
        r.request().method() === "POST" &&
        new URL(r.url()).pathname === "/api/agenda/agendamentos",
    );
    await painel.getByRole("button", { name: "Salvar agendamento" }).click();
    expect((await salvou).ok()).toBe(true);
    const [reserva] = await db
      .select()
      .from(agendamento)
      .where(
        and(
          eq(agendamento.escritorioId, escritorioId),
          eq(agendamento.clienteId, cliente.id),
        ),
      );
    const [saida] = await db
      .select()
      .from(mensagemSaida)
      .where(eq(mensagemSaida.escritorioId, escritorioId));
    expect(saida).toMatchObject({ status: "pendente", destino: whatsappE2e });

    const apiFicticia = new ApchatApiFake();
    const whatsapp = criarAdaptadorWhatsapp(db, () => apiFicticia);
    const enviadoEm = new Date();
    await despacharMensagens({ db, agora: enviadoEm, escritorioId, whatsapp });
    expect(apiFicticia.requisicoes[0]).toMatchObject({
      caminho: "",
      dados: { number: whatsappE2e },
    });
    const evento = {
      eventId: "sim-e2e",
      method: "message",
      ticket: { id: 42 },
      msg: { fromMe: false, body: "Sim" },
    };
    const recebido = await page.request.post("/api/webhooks/apchat", {
      headers: { "X-APChat-Key": chave },
      data: evento,
    });
    expect(recebido.status()).toBe(200);
    expect(
      await db
        .select()
        .from(apchatWebhookEvento)
        .where(eq(apchatWebhookEvento.escritorioId, escritorioId)),
    ).toHaveLength(1);

    const bancoFicticio = new ApchatBancoFake();
    bancoFicticio.programar("conversaDepois", [
      {
        id: 42,
        body: evento.msg.body,
        fromMe: false,
        createdAt: new Date(enviadoEm.getTime() + 1_000),
      },
    ]);
    await processarRespostasApchat(db, escritorioId, bancoFicticio, {
      agora: new Date(enviadoEm.getTime() + 2_000),
      requestId: "e2e-apchat",
    });
    const [confirmacao] = await db
      .select({ estado: estadoAgenda.codigo })
      .from(agendamento)
      .innerJoin(
        estadoAgenda,
        and(
          eq(estadoAgenda.escritorioId, escritorioId),
          eq(estadoAgenda.id, agendamento.estadoAgendaId),
        ),
      )
      .where(
        and(
          eq(agendamento.escritorioId, escritorioId),
          eq(agendamento.id, reserva.id),
        ),
      );
    expect(confirmacao.estado).toBe("confirmado");
    const historico = await db
      .select()
      .from(mensagem)
      .where(eq(mensagem.escritorioId, escritorioId));
    expect(historico).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ resposta: "SIM", destino: whatsappE2e }),
      ]),
    );
    await page.goto("/agendamentos/listagem");
    const linha = page
      .getByRole("row")
      .filter({ hasText: "Cliente WhatsApp E2E" });
    await expect(linha.getByText("Confirmado", { exact: true })).toBeVisible();
  } finally {
    for (const [chave, valor] of Object.entries(anteriores)) {
      if (valor === undefined) delete process.env[chave];
      else process.env[chave] = valor;
    }
    await db.$client.end({ timeout: 2 });
  }
});
