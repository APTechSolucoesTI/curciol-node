import type { ConferenciaApchat } from "@curciol/integrations/apchat";
import { expect, it } from "vitest";
import {
  podeVerTicketApchat,
  urlTicketApchat,
} from "../src/mensageria/apchat-visibilidade.service.ts";

const acesso: ConferenciaApchat = {
  ticket: { id: 42, userId: 9, whatsappId: 14, queueId: 8, status: "open" },
  acessos: {
    canais: [14],
    filas: [8],
    perfil: "user",
    configs: {},
    ver_todos: false,
    existe: true,
  },
  config: {},
  carteira: [],
};

it("08/RN-VI-001: aplica as restrições na ordem do APChat", () => {
  expect(podeVerTicketApchat(9, acesso)).toBe(true);
  expect(podeVerTicketApchat(0, acesso)).toBe(false);
  expect(
    podeVerTicketApchat(9, {
      ...acesso,
      acessos: { ...acesso.acessos, existe: false },
    }),
  ).toBe(false);
  const admin = { ...acesso.acessos, perfil: "ADMIN" };
  expect(
    podeVerTicketApchat(9, {
      ...acesso,
      acessos: admin,
      ticket: { userId: null, queueId: null, chatFlowId: 4 },
      config: { NotViewTicketsChatBot: "enabled" },
    }),
  ).toBe(false);
  expect(
    podeVerTicketApchat(9, {
      ...acesso,
      acessos: admin,
      ticket: { whatsappId: 15 },
    }),
  ).toBe(true);
  const superv = {
    ...admin,
    perfil: "super",
    configs: { supervisorViewDept: "on" },
  };
  expect(
    podeVerTicketApchat(9, {
      ...acesso,
      acessos: superv,
      config: { supervisorAdmin: true, supervisorChannelScoped: "1" },
      ticket: { ...acesso.ticket, whatsappId: 15 },
    }),
  ).toBe(false);
  expect(
    podeVerTicketApchat(9, {
      ...acesso,
      acessos: superv,
      config: { supervisorAdmin: "sim" },
      ticket: {
        ...acesso.ticket,
        queueId: 4,
        userId: 12,
        shared: "yes",
        userIdArray: '[{"id":"9"}]',
      },
    }),
  ).toBe(true);
  expect(
    podeVerTicketApchat(9, {
      ...acesso,
      ticket: {
        ...acesso.ticket,
        whatsappId: 15,
        isGroup: true,
        groupUserIdArray: [9],
      },
    }),
  ).toBe(false);
  expect(
    podeVerTicketApchat(9, {
      ...acesso,
      ticket: {
        ...acesso.ticket,
        userId: 12,
        isGroup: true,
        groupUserIdArray: [12],
      },
    }),
  ).toBe(false);
  expect(
    podeVerTicketApchat(9, {
      ...acesso,
      ticket: { ...acesso.ticket, userId: 12, queueId: 4 },
      carteira: [9],
    }),
  ).toBe(true);
  expect(
    podeVerTicketApchat(9, {
      ...acesso,
      ticket: { ...acesso.ticket, userId: 12, status: "closed" },
      config: { NotViewAssignedTickets: "true", showClosedForAll: "on" },
    }),
  ).toBe(true);
});

it("gera a ligação para a tela oficial e recusa configuração com credenciais", () => {
  expect(urlTicketApchat(42)).toBe(
    "https://app.apchat.com.br/atendimento?ticketId=42",
  );
  expect(urlTicketApchat(42, "https://chat.example.test/app/")).toBe(
    "https://chat.example.test/app/atendimento?ticketId=42",
  );
  expect(() =>
    urlTicketApchat(42, "https://usuario:senha@example.test"),
  ).toThrow();
  expect(() => urlTicketApchat(0)).toThrow();
});
