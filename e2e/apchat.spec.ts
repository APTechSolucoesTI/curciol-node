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
  pessoaContato,
  usuario,
} from "../packages/db/src/schema/index.ts";
import { semearAgenda } from "../packages/db/src/seed/agenda.ts";
import { semearTemplatesPadrao } from "../packages/db/src/seed/templates.ts";
import {
  criarCliente,
  criarPessoa,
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

test("08/RN-CT-010: filtra contatos locais e baixa o mesmo resultado em CSV", async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  const { unidade } = await prepararConta(page);
  const db = criarDb(urlBancoE2e());
  try {
    for (const [nome, email] of [
      ["Contato para exportação", "exportar@example.test"],
      ["Outro contato fictício", "oculto@example.test"],
    ]) {
      const pessoa = await criarPessoa(db, unidade.id, { nome, email });
      await db.insert(pessoaContato).values({
        escritorioId: unidade.id,
        pessoaId: pessoa.id,
        telefone: "19998765432",
      });
    }
    await page.goto("/configuracoes/apchat/integracao-contatos");
    await expect(page.getByText("Outro contato fictício")).toBeVisible();
    await page.getByRole("button", { name: "Filtrar por E-mail", exact: true }).click();
    await page.getByRole("textbox", { name: "Filtrar por E-mail", exact: true }).fill("exportar");
    await page.getByRole("button", { name: "Aplicar filtro", exact: true }).click();
    await expect(page.getByText("Outro contato fictício")).toHaveCount(0);
    await expect(page.getByText("Contato para exportação")).toBeVisible();
    const baixar = page.getByRole("link", { name: "Exportar CSV" });
    const arquivo = page.waitForEvent("download");
    await baixar.click();
    expect((await arquivo).suggestedFilename()).toBe(
      "integracao-contatos-apchat.csv",
    );
    const href = await baixar.getAttribute("href");
    const resposta = await page.request.get(href!);
    expect(await resposta.text()).toContain("Contato para exportação");
    expect(await resposta.text()).not.toContain("Outro contato fictício");
    if (process.env.CURCIOL_VISUAL_APCHAT === "1") {
      for (const width of [1280, 768, 390]) {
        await page.setViewportSize({ width, height: 900 });
        if (width < 1000)
          await page.emulateMedia({
            colorScheme: "dark",
            reducedMotion: "reduce",
          });
        await page.screenshot({
          path: info.outputPath("filtros-" + width + ".png"),
        });
      }
    }
  } finally {
    await db.$client.end({ timeout: 2 });
  }
});

test("08/RN-CT-013: abre a conversa e confirma a troca de telefone", async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  const { unidade } = await prepararConta(page);
  const raiz = "/api/apchat/" + unidade.id + "/contatos";
  const postagens: boolean[] = [];
  await page.route(
    (url) => url.pathname === raiz || url.pathname.startsWith(raiz + "/"),
    async (route) => {
      const rota = new URL(route.request().url()).pathname.slice(raiz.length);
      switch (rota) {
        case "/90":
          await route.fulfill({
            json: {
              contato: {
                nome: "Contato fictício",
                numero: "5519998765433",
                criadoEm: "2026-11-24T14:00:00Z",
              },
              cadastros: [],
              possuiTelefone: true,
              ticketId: null,
              mensagens: [
                {
                  id: "10",
                  texto: "Mensagem fictícia arquivada.",
                  nossa: false,
                  data: "2026-11-24T14:00:00Z",
                  arquivada: true,
                },
              ],
            },
          });
          break;
        case "/pessoas":
          await route.fulfill({
            json: [{ id: "32", nome: "Titular de teste" }],
          });
          break;
        case "/pessoas/32":
          await route.fulfill({
            json: [
              { id: "33", nome: "Telefone atual", telefone: "19998765432" },
            ],
          });
          break;
        case "/90/trocar": {
          const { confirmado, pessoaId, contatoLocalId } = route
            .request()
            .postDataJSON();
          expect([pessoaId, contatoLocalId]).toEqual(["32", "33"]);
          postagens.push(confirmado);
          if (confirmado)
            await route.fulfill({ json: { numero: "5519998765433" } });
          else
            await route.fulfill({
              status: 409,
              json: {
                erro: {
                  codigo: "confirmar_troca_telefone",
                  mensagem: "Confirme a troca de número.",
                },
              },
            });
          break;
        }
        default:
          await route.fulfill({
            json: {
              itens: [
                { id: 90, name: "Contato fictício", number: "5519998765433" },
              ],
              total: 1,
              page: 1,
              pageSize: 10,
            },
          });
      }
    },
  );
  await page.goto("/configuracoes/apchat/contatos-sem-vinculo");
  await page
    .getByRole("button", { name: "Visualizar Contato fictício" })
    .press("Enter");
  const conversa = page.getByRole("dialog", { name: "Conversa do APChat" });
  await expect(
    conversa.getByText("Mensagem fictícia arquivada."),
  ).toBeVisible();
  if (process.env.CURCIOL_VISUAL_APCHAT === "1") {
    for (const width of [1280, 768, 390]) {
      await page.setViewportSize({ width, height: 900 });
      if (width < 1000)
        await page.emulateMedia({
          colorScheme: "dark",
          reducedMotion: "reduce",
        });
      expect(
        await conversa.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      ).toBe(true);
      await page.screenshot({
        path: info.outputPath("conversa-" + width + ".png"),
      });
    }
  }
  await conversa
    .getByRole("button", { name: "Trocar número de um contato" })
    .click();
  const trocar = page.getByRole("dialog", { name: "Trocar número" });
  await trocar
    .getByRole("searchbox", { name: "Buscar cadastro" })
    .fill("Titular");
  await trocar.getByLabel("Pessoa").selectOption("32");
  await trocar.getByLabel("Contato que recebe este número").selectOption("33");
  await trocar
    .getByRole("button", { name: "Trocar número", exact: true })
    .click();
  await trocar.getByRole("button", { name: "Confirmar a troca" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Confirmar a troca" })
    .click();
  await expect(
    page.getByText("Número trocado.", { exact: true }),
  ).toBeVisible();
  expect(postagens).toEqual([false, true]);
});

test("08/RN-CT-013: confirma antes de ignorar o contato e permite restaurá-lo", async ({
  page,
}, info) => {
  test.setTimeout(90_000);
  const { unidade } = await prepararConta(page);
  const raiz = "/api/apchat/" + unidade.id + "/contatos";
  const contato = {
    id: 91,
    name: "Contato para ignorar",
    number: "5519998765432",
  };
  const mutacoes: string[] = [];
  let ignorado = false;
  await page.route(
    (url) => url.pathname === raiz || url.pathname.startsWith(raiz + "/"),
    async (route) => {
      const pedido = route.request();
      const url = new URL(pedido.url());
      if (url.pathname === raiz + "/91/ignorar") {
        mutacoes.push(pedido.method());
        if (mutacoes.length === 1) {
          await route.fulfill({
            status: 500,
            json: { erro: { mensagem: "Falha fictícia." } },
          });
          return;
        }
        ignorado = pedido.method() === "POST";
        await route.fulfill({ json: {} });
      } else if (url.pathname === raiz + "/91") {
        await route.fulfill({
          json: {
            contato: { nome: contato.name, numero: contato.number },
            possuiTelefone: true,
            cadastros: [],
            ticketId: null,
            mensagens: [],
          },
        });
      } else {
        const mostrar =
          ignorado === (url.searchParams.get("situacao") === "IGNORADOS");
        await route.fulfill({
          json: {
            itens: mostrar ? [contato] : [],
            total: Number(mostrar),
            page: 1,
            pageSize: 10,
          },
        });
      }
    },
  );
  await page.goto("/configuracoes/apchat/contatos-sem-vinculo");
  const visualizar = page.getByRole("button", {
    name: "Visualizar " + contato.name,
  });
  await visualizar.press("Enter");
  const conversa = page.getByRole("dialog", { name: "Conversa do APChat" });
  const ignorar = conversa.getByRole("button", {
    name: "Ignorar contato",
    exact: true,
  });
  await expect(ignorar).toBeVisible();
  await ignorar.press("Enter");
  const confirmar = page.getByRole("alertdialog", { name: "Ignorar contato?" });
  await confirmar.getByRole("button", { name: "Cancelar" }).press("Enter");
  expect(mutacoes).toEqual([]);
  await expect(ignorar).toBeFocused();
  await ignorar.press("Enter");
  if (process.env.CURCIOL_VISUAL_APCHAT === "1") {
    for (const largura of [1280, 768, 390]) {
      await page.setViewportSize({ width: largura, height: 900 });
      if (largura < 1000)
        await page.emulateMedia({
          colorScheme: "dark",
          reducedMotion: "reduce",
        });
      expect(
        await confirmar.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      ).toBe(true);
      await page.screenshot({
        path: info.outputPath("ignorar-" + largura + ".png"),
      });
    }
  }
  const confirmarAcao = confirmar.getByRole("button", {
    name: "Ignorar contato",
    exact: true,
  });
  await confirmarAcao.press("Enter");
  await expect(confirmar.getByRole("alert")).toBeVisible();
  expect(mutacoes).toEqual(["POST"]);
  await confirmarAcao.press("Enter");
  await expect(conversa).toHaveCount(0);
  await expect(visualizar).toHaveCount(0);
  expect(mutacoes).toEqual(["POST", "POST"]);
  await page
    .getByRole("combobox", { name: "Situação do vínculo" })
    .selectOption("IGNORADOS");
  await expect(visualizar).toBeVisible();
  await page.getByRole("button", { name: "Restaurar", exact: true }).click();
  await expect(visualizar).toHaveCount(0);
  expect(mutacoes).toEqual(["POST", "POST", "DELETE"]);
});

test("08/RN-CT-013 e 01/RN-PES-007: cria cliente a partir da conversa do APChat", async ({
  page,
}, info) => {
  test.setTimeout(90_000);
  const { unidade } = await prepararConta(page);
  const raiz = "/api/apchat/" + unidade.id + "/contatos";
  const contato = {
    id: 95,
    name: "Ana do atendimento",
    number: "5519998765433",
  };
  await page.route(
    (url) => url.pathname === raiz || url.pathname === raiz + "/95",
    (route) =>
      route.fulfill({
        json:
          new URL(route.request().url()).pathname === raiz
            ? { itens: [contato], total: 1, page: 1, pageSize: 10 }
            : {
                contato: { nome: contato.name, numero: contato.number },
                possuiTelefone: true,
                telefoneCadastro: "19998765433",
                cadastros: [],
                ticketId: null,
                mensagens: [],
              },
      }),
  );
  await page.goto("/configuracoes/apchat/contatos-sem-vinculo");
  await page
    .getByRole("button", { name: "Visualizar " + contato.name })
    .press("Enter");
  const conversa = page.getByRole("dialog", { name: "Conversa do APChat" });
  await conversa
    .getByRole("button", { name: "Criar novo cadastro" })
    .press("Enter");
  await page
    .getByRole("menuitem", { name: "Cliente", exact: true })
    .press("Enter");
  const cadastro = page.getByRole("dialog", { name: "Cadastro de cliente" });
  await expect(
    cadastro.getByRole("textbox", { name: "Nome", exact: true }),
  ).toHaveValue("ANA DO ATENDIMENTO", { timeout: 20_000 });
  await expect(
    cadastro.getByLabel("Telefone principal", { exact: true }),
  ).toHaveValue("(19) 99876-5433");
  if (process.env.CURCIOL_VISUAL_APCHAT === "1") {
    for (const width of [1280, 768, 390]) {
      await page.setViewportSize({ width, height: 900 });
      if (width < 1000)
        await page.emulateMedia({
          colorScheme: "dark",
          reducedMotion: "reduce",
        });
      expect(
        await cadastro.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      ).toBe(true);
      await page.screenshot({
        path: info.outputPath("cadastro-" + width + ".png"),
      });
    }
  }
  await cadastro.getByLabel("CPF", { exact: true }).fill("111.444.777-35");
  const postagem = page.waitForResponse(
    (resposta) =>
      new URL(resposta.url()).pathname === "/api/pessoas/clientes" &&
      resposta.request().method() === "POST",
  );
  await cadastro.getByRole("button", { name: "Salvar cadastro" }).click();
  const resposta = await postagem;
  expect(resposta.status()).toBe(201);
  expect(resposta.request().postDataJSON()).toMatchObject({
    nome: "ANA DO ATENDIMENTO",
    telefone: "(19) 99876-5433",
  });
  await expect(cadastro).toHaveCount(0);
  await expect(
    conversa.getByRole("status").getByText("Cadastro salvo.", { exact: true }),
  ).toBeVisible();
  await expect(
    conversa.getByRole("button", { name: "Criar novo cadastro" }),
  ).toBeFocused();
  await conversa
    .getByRole("button", { name: "Voltar para a lista" })
    .press("Enter");
  await expect(conversa).toHaveCount(0);
});

test("08/RN-TPL-004 e 08/RN-WA-011: cria os templates de resposta sem perder o rascunho", async ({
  page,
}, info) => {
  test.setTimeout(90_000);
  await prepararConta(page);
  await page.goto("/configuracoes/apchat/templates");
  await page.getByRole("button", { name: "Novo template" }).press("Enter");
  const editor = page.getByRole("dialog", { name: "Novo template" });
  const texto = editor.getByLabel("Mensagem do template");
  await editor
    .getByLabel("Nome", { exact: true })
    .fill("Confirmação personalizada");
  await texto.fill("Responda SIM ou NÃO para confirmar o agendamento.");
  const respostas = [
    ["SIM", "CONFIRMADO", "Confirmação recebida"],
    ["NÃO", "CANCELAMENTO", "Cancelamento recebido"],
  ] as const;
  const ids: string[] = [];
  for (const [ramo, categoria, descricao] of respostas) {
    const criar = editor.getByRole("button", {
      name: "Criar template para " + ramo,
    });
    await expect(criar).toBeVisible();
    await criar.press("Enter");
    const dialogo = page.getByRole("dialog", {
      name: "Criar template de resposta",
    });
    const mensagem = dialogo.getByLabel("Mensagem", { exact: true });
    const salvar = dialogo.getByRole("button", { name: "Salvar resposta" });
    await dialogo.getByLabel("Descrição", { exact: true }).fill(descricao);
    await salvar.click();
    await expect(
      dialogo.getByText("Escreva a mensagem.", { exact: true }),
    ).toBeVisible();
    await mensagem.fill("Olá ");
    await dialogo
      .getByRole("button", { name: "{{cliente}}", exact: true })
      .press("Enter");
    await expect(mensagem).toHaveValue("Olá {{cliente}}");
    if (ramo === "SIM" && process.env.CURCIOL_VISUAL_APCHAT === "1") {
      for (const largura of [1280, 768, 390]) {
        await page.setViewportSize({ width: largura, height: 900 });
        if (largura < 1000)
          await page.emulateMedia({
            colorScheme: "dark",
            reducedMotion: "reduce",
          });
        expect(
          await dialogo.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        ).toBe(true);
        await page.screenshot({
          path: info.outputPath("template-resposta-" + largura + ".png"),
        });
      }
    }
    const postagem = page.waitForResponse(
      (resposta) =>
        new URL(resposta.url()).pathname.endsWith("/templates") &&
        resposta.request().method() === "POST",
    );
    await salvar.click();
    const resposta = await postagem;
    expect(resposta.ok()).toBe(true);
    const salvo = await resposta.json();
    expect(salvo).toMatchObject({
      tipoTemplate: "WHATSAPP",
      categoria,
      habilitado: true,
      descricao: descricao.toLocaleUpperCase("pt-BR"),
      titulo: descricao.toLocaleUpperCase("pt-BR"),
      template: "Olá {{cliente}}",
    });
    ids.push(salvo.id);
    await expect(dialogo).toHaveCount(0);
    await expect(
      editor.getByLabel("Resposta automática ao " + ramo),
    ).toHaveValue(salvo.id);
  }
  await expect(texto).toHaveValue(
    "Responda SIM ou NÃO para confirmar o agendamento.",
  );
  const postagem = page.waitForResponse(
    (resposta) =>
      new URL(resposta.url()).pathname.endsWith("/templates") &&
      resposta.request().method() === "POST",
  );
  await editor.getByRole("button", { name: "Salvar template" }).click();
  const resposta = await postagem;
  expect(resposta.ok()).toBe(true);
  expect(await resposta.json()).toMatchObject({
    templateConfirmadoId: ids[0],
    templateCanceladoId: ids[1],
  });
});

test("08/RN-CT-010: retoma a sincronização após recarregar a página", async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  const { unidade } = await prepararConta(page);
  const primeira = {
    id: "11",
    nome: "Primeira pessoa de teste",
    telefone: "19998765432",
    situacao: "SUCESSO",
  };
  const segunda = {
    id: "12",
    nome: "Segunda pessoa de teste",
    telefone: "19998765433",
    situacao: null,
  };
  const postagens: string[][] = [];
  const url = "**/api/apchat/" + unidade.id + "/sincronizacao";
  await page.route(url + "/11", (route) =>
    route.fulfill({
      json: {
        pessoa: primeira,
        preparado: { name: primeira.nome, number: primeira.telefone },
        remoto: null,
        consulta: "NAO_ENCONTRADO",
        historico: [
          {
            id: "1",
            situacao: "PENDENTE",
            operacao: "UPDATE",
            data: "2026-11-26T12:00:00Z",
            mensagem: "Retentativa fictícia.",
          },
        ],
      },
    }),
  );
  await page.route(url + "*", async (route) => {
    const pedido = route.request();
    if (pedido.method() === "POST") {
      const { ids } = pedido.postDataJSON() as { ids: string[] };
      postagens.push(ids);
      if (postagens.length === 2) {
        await route.fulfill({
          status: 422,
          json: { erro: { mensagem: "Falha fictícia no lote." } },
        });
        return;
      }
      await route.fulfill({
        json: [{ situacao: "SUCESSO", operacao: "CREATE" }],
      });
      return;
    }
    const consulta = new URL(pedido.url()).searchParams;
    const cursor = consulta.get("depois");
    const itens = consulta.has("lote")
      ? cursor === "12"
        ? []
        : cursor === "11"
          ? [segunda]
          : [primeira]
      : [primeira, segunda];
    await route.fulfill({
      json: {
        itens,
        total: itens.length,
        page: 1,
        pageSize: 10,
        fila: {
          total: 1,
          itens: [
            {
              id: "9",
              numero: primeira.telefone,
              motivo: "ENVIO",
              proximaTentativa: "2026-11-26T13:00:00Z",
            },
          ],
        },
      },
    });
  });
  await page.goto("/configuracoes/apchat/integracao-contatos");
  await expect(page.getByText("Primeira pessoa de teste")).toBeVisible();
  await page
    .getByRole("button", { name: "Sincronizar todos", exact: true })
    .click();
  await page.getByRole("button", { name: "Sincronizar", exact: true }).click();
  await expect(page.getByText("Falha fictícia no lote.")).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Continuar de onde parou" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Criados 2" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Continuar de onde parou" }),
  ).toHaveCount(0);
  expect(postagens).toEqual([["11"], ["12"], ["12"]]);
  await expect(
    page.getByRole("heading", { name: "Na fila (1)" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Visualizar Primeira pessoa de teste" })
    .press("Enter");
  const painel = page.getByRole("dialog", {
    name: "Detalhes da sincronização",
  });
  await expect(painel.getByText("Retentativa fictícia.")).toBeVisible();
  for (const width of [1280, 768, 390]) {
    await page.setViewportSize({ width, height: 900 });
    if (width < 1000)
      await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    expect(
      await painel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    ).toBe(true);
    if (process.env.CURCIOL_VISUAL_APCHAT === "1")
      await page.screenshot({
        path: info.outputPath("sincronizacao-" + width + ".png"),
      });
  }
});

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
    await page.getByRole("button", { name: "Filtrar por Origem" }).click();
    await page.getByRole("checkbox", { name: "Meta", exact: true }).click();
    await page.getByRole("button", { name: "Aplicar filtro" }).click();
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
