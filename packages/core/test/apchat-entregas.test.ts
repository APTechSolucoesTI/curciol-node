import {
  agenda,
  agendamento,
  estadoAgenda,
  estadoAgendamento,
  mensagem,
  notificacao,
  usuario,
  usuarioEscritorio,
} from "@curciol/db/schema";
import { ApchatBancoFake } from "@curciol/integrations/apchat";
import { expect, it, vi } from "vitest";
import {
  criarEscritorio,
  criarPessoa,
  garantirUsuarioTeste,
} from "../../db/test/fixtures.ts";
import { dbTeste } from "../../db/test/setup.ts";
import { verificarEntregasApchat } from "../src/mensageria/apchat-entregas.service.ts";

it("08/RN-EN-001 08/RN-EN-002 10/RN-NOT-002: cruza ack, marca falta de entrega em 24 h e avisa usuários uma vez", async () => {
  const { id: escritorioId } = await criarEscritorio(dbTeste);
  const cliente = await criarPessoa(dbTeste, escritorioId, {
    nome: "Nome de teste",
  });
  const profissional = await criarPessoa(dbTeste, escritorioId);
  await garantirUsuarioTeste(dbTeste, 1);
  await garantirUsuarioTeste(dbTeste, 2);
  await garantirUsuarioTeste(dbTeste, 3);
  await dbTeste
    .insert(usuarioEscritorio)
    .values([1n, 2n, 3n].map((usuarioId) => ({ escritorioId, usuarioId })));
  const { eq } = await import("drizzle-orm");
  await dbTeste
    .update(usuario)
    .set({ pessoaId: profissional.id })
    .where(eq(usuario.id, 2n));
  const [estado] = await dbTeste
    .insert(estadoAgenda)
    .values({ escritorioId, codigo: "agendado", nome: "Agendado", cor: "azul" })
    .returning();
  const [calendario] = await dbTeste
    .insert(agenda)
    .values({
      escritorioId,
      profissionalId: profissional.id,
      nome: "Agenda fictícia",
    })
    .returning();
  const [reserva] = await dbTeste
    .insert(agendamento)
    .values({
      escritorioId,
      clienteId: cliente.id,
      agendaId: calendario.id,
      estadoAgendaId: estado.id,
      dtInicial: new Date("2026-11-29T12:00:00Z"),
      dtFinal: new Date("2026-11-29T13:00:00Z"),
    })
    .returning();
  await dbTeste
    .insert(estadoAgendamento)
    .values({
      escritorioId,
      agendamentoId: reserva.id,
      usuarioId: 3n,
      estadoAgendaId: estado.id,
    });
  const agora = new Date("2026-11-25T14:00:00Z");
  const enviadoEm = new Date("2026-11-24T13:59:00Z");
  const [a, b, recente] = await dbTeste
    .insert(mensagem)
    .values(
      [
        {
          destino: "5519998765432",
          apchatMensagemId: "wamid.ficticio",
          enviadoEm,
        },
        { destino: "5519998755555", template: "Consulta fictícia", enviadoEm },
        {
          destino: "5519998744444",
          enviadoEm: new Date("2026-11-25T13:59:00Z"),
        },
      ].map((dados) => ({
        ...dados,
        escritorioId,
        agendamentoId: reserva.id,
        usuarioId: 1n,
        entrega: "A" as const,
        tipoMensagem: "WHATSAPP" as const,
      })),
    )
    .returning();
  const banco = new ApchatBancoFake();
  const ler = vi
    .spyOn(banco, "mensagensEnviadasPara")
    .mockImplementation(async ([numero]) =>
      numero === a.destino
        ? [
            {
              id: "id-ficticio",
              messageId: "wamid.ficticio",
              body: "Mensagem fictícia",
              fromMe: true,
              createdAt: enviadoEm,
              ack: 2,
            },
          ]
        : [],
    );
  ler.mockRejectedValueOnce(new Error("Banco fictício indisponível"));
  await verificarEntregasApchat(dbTeste, escritorioId, banco, agora);
  await verificarEntregasApchat(dbTeste, escritorioId, banco, agora);
  await verificarEntregasApchat(dbTeste, escritorioId, banco, agora);
  const registros = await dbTeste.select().from(mensagem);
  expect(registros).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: a.id, entrega: "E", entregaEm: agora }),
      expect.objectContaining({ id: b.id, entrega: "N" }),
      expect.objectContaining({ id: recente.id, entrega: "A" }),
    ]),
  );
  expect(ler).toHaveBeenCalledWith(
    [a.destino, "551998765432"],
    "2026-11-24T13:57:00.000Z",
    "2026-11-24T14:29:00.000Z",
  );
  const avisos = await dbTeste.select().from(notificacao);
  expect(avisos).toHaveLength(3);
  expect(avisos.map(({ usuarioId }) => usuarioId)).toEqual(
    expect.arrayContaining([1n, 2n, 3n]),
  );
});
