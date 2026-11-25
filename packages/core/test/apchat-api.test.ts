import { expect, it, vi } from "vitest";
import {
  ApchatApiFake,
  ApchatApiHttp,
  type ApchatApi,
  type TransporteApchat,
} from "@curciol/integrations/apchat";

const numero = "5500000000000";
const chave = "curciol-mensagem-17";
const contato = {
  number: numero,
  name: "Contato fictício",
  email: "contato@example.test",
};
const template = { name: "confirma", language: { code: "pt_BR" } };
const sessao = { number: numero, externalKey: chave };
const base = "https://apchat.example.test/integracao";
const json = (status: number, corpo: object) => ({
  status,
  corpo: JSON.stringify(corpo),
});
const retorno = { success: true, data: { id: 123, ticketId: 42 } };

it("08/RN-WA-012 08/RN-BT-007: mantém os endpoints e payloads de texto, templates e botões", async () => {
  const transporte = vi
    .fn<TransporteApchat>()
    .mockResolvedValue(json(200, retorno));
  const api: ApchatApi = new ApchatApiHttp({
    url: base + "/",
    token: "token-ficticio",
    transporte,
  });
  await api.enviarTexto({ ...sessao, body: "Texto fictício" });
  await api.enviarTemplate({ ...sessao, template });
  const componentes = [
    { type: "body", parameters: [{ type: "text", text: "Olá" }] },
  ];
  await api.enviarTemplate({
    ...sessao,
    template: { ...template, components: componentes },
  });
  await api.enviarBotoes({
    ...sessao,
    message: "Escolha uma opção",
    ticketId: 42,
    botoes: ["Sim", "Não"],
  });

  const dadosTemplate = {
    messaging_product: "whatsapp",
    to: numero,
    type: "template",
  };
  expect(
    transporte.mock.calls.map(([url, pedido]) => [
      url.href,
      JSON.parse(pedido.corpo),
    ]),
  ).toEqual([
    [base, { ...sessao, body: "Texto fictício", isClosed: true }],
    [
      base + "/template",
      {
        ...sessao,
        isClosed: true,
        templateData: { ...dadosTemplate, template },
      },
    ],
    [
      base + "/templateBody",
      {
        ...sessao,
        isClosed: true,
        templateData: {
          ...dadosTemplate,
          template: { ...template, components: componentes },
        },
      },
    ],
    [
      base + "/sendButtonWABA",
      {
        ...sessao,
        isClosed: true,
        ticketId: 42,
        message: "Escolha uma opção",
        button1: "Sim",
        button2: "Não",
      },
    ],
  ]);
  for (const [, pedido] of transporte.mock.calls) {
    expect(pedido).toMatchObject({
      metodo: "POST",
      tempoConexaoMs: 5_000,
      tempoTotalMs: 20_000,
      cabecalhos: {
        Authorization: "Bearer token-ficticio",
        Accept: "application/json",
        "Content-Type": "application/json",
      },
    });
  }
});

it("08/RN-CT-004 08/RN-CT-005: distingue contato ausente, duplicado e erro transitório", async () => {
  const naoEncontrado = json(404, {
    success: false,
    error: "ERR_CONTACT_NOT_FOUND",
  });
  const transporte = vi
    .fn<TransporteApchat>()
    .mockResolvedValueOnce(naoEncontrado)
    .mockResolvedValueOnce(
      json(409, { success: false, error: "ERR_CONTACT_EXISTS" }),
    )
    .mockResolvedValueOnce(json(503, { success: false }))
    .mockResolvedValueOnce(json(200, retorno))
    .mockResolvedValueOnce(naoEncontrado);
  const pausar = vi.fn(async (_duracao: number) => {});
  const api = new ApchatApiHttp({
    url: base,
    token: "token-ficticio",
    transporte,
    pausar,
  });
  await expect(api.mostrarContato(numero)).resolves.toMatchObject({
    situacao: "NAO_ENCONTRADO",
  });
  await expect(api.criarContato(contato)).resolves.toMatchObject({
    situacao: "JA_EXISTE",
  });
  await expect(api.atualizarContato(contato)).resolves.toMatchObject({
    situacao: "OK",
  });
  await expect(api.testarConexao()).resolves.toBe(true);
  expect(pausar).toHaveBeenCalledExactlyOnceWith(1_500);
  expect(
    transporte.mock.calls.map(([url, pedido]) => [
      url.href,
      JSON.parse(pedido.corpo),
      pedido.tempoTotalMs,
    ]),
  ).toEqual([
    [base + "/showcontact", { number: numero }, 15_000],
    [base + "/createContact", contato, 15_000],
    [base + "/updateContact", contato, 15_000],
    [base + "/updateContact", contato, 15_000],
    [base + "/showcontact", { number: numero }, 8_000],
  ]);
  transporte
    .mockReset()
    .mockRejectedValue(new Error("Falha de conexão fictícia"));
  await expect(api.criarContato(contato)).resolves.toMatchObject({
    situacao: "CONEXAO",
  });
  expect(transporte).toHaveBeenCalledTimes(1);
});

it("o fake implementa o mesmo contrato e simula a recusa de template pela Meta", async () => {
  const fake = new ApchatApiFake();
  const api: ApchatApi = fake;
  fake.programar(
    json(400, {
      error: "ERR_WABA_SEND_FAILED",
      metaCode: 131047,
      message: "Recusado no teste",
    }),
  );
  await expect(
    api.enviarTemplate({ ...sessao, template }),
  ).rejects.toMatchObject({
    status: 400,
    metaCode: 131047,
  });
  expect(fake.requisicoes).toHaveLength(1);
  expect(fake.requisicoes[0]).toMatchObject({
    caminho: "/template",
    dados: sessao,
  });
});

it("aceita atualização com sucesso sem corpo de contato e confere saúde por HTTP 200", async () => {
  const fake = new ApchatApiFake();
  fake.programar(json(200, { success: true }));
  await expect(fake.atualizarContato(contato)).resolves.toMatchObject({
    situacao: "OK",
    dados: {},
  });
  fake.programar(json(200, {}));
  await expect(fake.testarConexao()).resolves.toBe(true);
});
