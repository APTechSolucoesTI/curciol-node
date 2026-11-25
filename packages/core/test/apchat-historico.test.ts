import { apchatUsuario, mensagem, pessoaContato } from "@curciol/db/schema";
import { ApchatBancoFake } from "@curciol/integrations/apchat";
import { afterEach, expect, it, vi } from "vitest";
import {
  criarCliente,
  criarEscritorio,
  garantirUsuarioTeste,
} from "../../db/test/fixtures.ts";
import { dbTeste } from "../../db/test/setup.ts";
import {
  lerConversaHistoricoApchat,
  listarHistoricoApchat,
  abrirTicketApchat,
} from "../src/mensageria/apchat-historico.service.ts";

afterEach(() => vi.unstubAllEnvs());

it("08/RN-VI-002: histórico usa os telefones válidos do cliente, filtra tickets e entrega apenas texto visível", async () => {
  vi.stubEnv("APP_ENV", "producao");
  const { id: escritorioId } = await criarEscritorio(dbTeste);
  const cliente = await criarCliente(dbTeste, escritorioId);
  const outro = await criarCliente(dbTeste, escritorioId);
  await garantirUsuarioTeste(dbTeste, 1);
  await dbTeste
    .insert(apchatUsuario)
    .values({
      escritorioId,
      usuarioId: 1n,
      apchatUsuarioId: 9n,
      apchatServidor: "chat.example.test",
    });
  await dbTeste.insert(pessoaContato).values([
    {
      escritorioId,
      pessoaId: cliente.id,
      telefone: "(19) 99876-5432",
      principal: true,
    },
    { escritorioId, pessoaId: cliente.id, telefone: "(19) 9875-5555" },
    {
      escritorioId,
      pessoaId: outro.id,
      telefone: "(19) 99875-5555",
      principal: true,
    },
  ]);
  await dbTeste.insert(mensagem).values({
    escritorioId,
    tipoMensagem: "WHATSAPP",
    destino: "5519998765432",
    apchatTicketId: 42n,
  });
  const banco = new ApchatBancoFake();
  const acesso = {
    canais: [14],
    filas: [],
    perfil: "user",
    configs: {},
    ver_todos: false,
    existe: true,
  };
  banco.programar("acessos", [acesso]);
  const fechado = {
    numero: "5519998765432",
    status: "closed",
    whatsappId: 14,
    arquivado: false,
    contactId: 17,
    do_cliente: true,
    fechado_em: "2026-11-25 13:02:00",
  };
  banco.programar("ticketsFechadosDosNumeros", [
    { ...fechado, id: 42, do_cliente: false },
    { ...fechado, id: 43, whatsappId: 15 },
    { ...fechado, id: 44 },
    { ...fechado, id: 45, numero: "5519998755555" },
  ]);
  banco.programar("conferirTicket", [
    {
      ticket: { ...fechado, id: 44 },
      acessos: acesso,
      config: {},
      carteira: [],
    },
  ]);
  banco.programar("mensagensDoTicket", [
    { id: 1, body: "Olá", fromMe: false, createdAt: "2026-11-25T13:00:00Z" },
    {
      id: 2,
      body: "áudio",
      mediaType: "audio",
      fromMe: false,
      createdAt: "2026-11-25T13:01:00Z",
    },
    {
      id: 3,
      body: "apagada",
      isDeleted: true,
      fromMe: true,
      createdAt: "2026-11-25T13:02:00Z",
    },
  ]);
  const ctx = {
    db: dbTeste,
    escritorioId: Number(escritorioId),
    usuario: { id: 1 },
  };
  const origem = { servidor: "chat.example.test", banco };
  expect(
    (await listarHistoricoApchat(ctx, cliente.id, origem)).map(({ id }) => id),
  ).toEqual([44]);
  await expect(
    lerConversaHistoricoApchat(ctx, cliente.id, 43, false, origem),
  ).rejects.toMatchObject({ status: 404 });
  expect(
    await lerConversaHistoricoApchat(ctx, cliente.id, 44, false, origem),
  ).toMatchObject([{ id: 1, body: "Olá" }]);
  expect(await abrirTicketApchat(ctx, 44, origem)).toBe("web+apchat://ticket/44");
  vi.stubEnv("APP_ENV", "homologacao");
  expect(
    await listarHistoricoApchat(ctx, cliente.id, {
      ...origem,
      numerosTeste: ["5519998755555"],
    }),
  ).toEqual([]);
});
