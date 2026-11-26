import { expect, it } from "vitest";
import {
  classificarRespostaWhatsapp,
  primeiraDecisaoWhatsapp,
} from "../src/mensageria/apchat-respostas.ts";

const opcoes = {
  respostasConfirmar: "Sim\nPode",
  respostasCancelar: "Não",
  ignorarMaiusculas: true,
};

it("08/RN-RS-006: classifica todo o texto, ignora assinatura e respeita a opção de capitalização", () => {
  expect(classificarRespostaWhatsapp("  SIM!! 👍", opcoes)).toBe("SIM");
  expect(classificarRespostaWhatsapp("*Ana*: nao", opcoes)).toBe("NAO");
  expect(classificarRespostaWhatsapp("sim, pode ser", opcoes)).toBeNull();
  expect(
    classificarRespostaWhatsapp("sim", { ...opcoes, ignorarMaiusculas: false }),
  ).toBeNull();
  expect(
    classificarRespostaWhatsapp(
      "sim",
      { ...opcoes, ignorarMaiusculas: false },
      "interactive",
    ),
  ).toBe("SIM");
});

it("02/RN-AG-052 08/RN-RS-005: encontra a primeira resposta válida entre dois telefones", () => {
  const primeiro = {
    numero: "5519998765432",
    ...opcoes,
    mensagens: [
      { id: 20, body: "Sim", fromMe: false, createdAt: "2026-11-25T12:04:00Z" },
      { id: 10, body: "oi", fromMe: false, createdAt: "2026-11-25T12:01:00Z" },
    ],
    envios: [],
  };
  const segundo = {
    numero: "5519998755555",
    ...opcoes,
    mensagens: [
      {
        id: 11,
        body: "Confirma?",
        fromMe: true,
        createdAt: "2026-11-25T12:02:00Z",
      },
      {
        id: 15,
        body: "*Ana*: NÃO!",
        fromMe: false,
        createdAt: "2026-11-25T12:03:00Z",
      },
    ],
    envios: [{ id: "11", texto: "Confirma?\n\n[Sim]  [Não]" }],
  };
  expect(primeiraDecisaoWhatsapp([primeiro, segundo])).toMatchObject({
    numero: segundo.numero,
    tipo: "NAO",
    texto: "NÃO!",
    instante: new Date("2026-11-25T12:03:00Z"),
  });
});

it("08/RN-RS-009: a mensagem do atendente encerra apenas sua conversa antes da primeira resposta válida", () => {
  const mensagens = [
    {
      id: 10,
      body: "bom dia",
      fromMe: false,
      createdAt: "2026-11-25T12:01:00Z",
    },
    {
      id: 11,
      body: "*Ana*: posso ajudar?",
      fromMe: true,
      createdAt: "2026-11-25T12:02:00Z",
    },
    { id: 15, body: "Sim", fromMe: false, createdAt: "2026-11-25T12:03:00Z" },
  ];
  const numero = { numero: "5519998765432", mensagens, envios: [], ...opcoes };
  expect(primeiraDecisaoWhatsapp([numero])).toMatchObject({
    numero: numero.numero,
    tipo: "ATENDENTE",
    texto: "bom dia",
  });
  expect(
    primeiraDecisaoWhatsapp([
      numero,
      {
        ...numero,
        numero: "5519998755555",
        mensagens: [
          {
            id: 16,
            body: "Não",
            fromMe: false,
            createdAt: "2026-11-25T12:05:00Z",
          },
        ],
      },
    ]),
  ).toMatchObject({ numero: "5519998755555", tipo: "NAO" });
});
