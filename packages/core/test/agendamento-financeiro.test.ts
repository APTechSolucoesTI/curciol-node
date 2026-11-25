import {
  agenda,
  agendamento,
  conta,
  extrato,
  lancamentoProfissional,
  estadoAgenda,
  mensagem,
  notificacao,
  parceriaLevantamento,
  parceriaLevantamentoParticipante,
  templateEscritorio,
  usuarioEscritorio,
} from "@curciol/db/schema";
import { semearAgenda } from "@curciol/db/seed/agenda";
import { semearTemplatesPadrao } from "@curciol/db/seed/templates";
import { ApchatBancoFake } from "@curciol/integrations/apchat";
import { and, eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { criarProfissional } from "../../db/test/fixtures.ts";
import { dbTeste } from "../../db/test/setup.ts";
import {
  desfazerFinanceiroAgendamento,
  gerarFinanceiroAgendamento,
  listarParceriasAgendamento,
  dividirValorDaParceria,
} from "../src/agenda/agendamento-financeiro.service.ts";
import {
  cancelarParcelasEmAberto,
  editarConta,
} from "../src/financeiro/conta.service.ts";
import {
  desquitarParcelaParcial,
  quitarParcelaParcial,
} from "../src/financeiro/quitacao.service.ts";
import {
  editarAgendamento,
  excluirAgendamento,
} from "../src/agenda/agendamento.service.ts";
import { fixture, parcelas, saldo } from "./financeiro-fixtures.ts";
import { processarRespostasApchat } from "../src/mensageria/respostas-apchat.service.ts";

it("02/RN-AG-065: participante marcado recebe o resíduo mesmo com percentual zero", () => {
  expect(
    dividirValorDaParceria("0.01", [
      { pessoaId: 1n, percentual: "0.33333333", recebeResiduo: false },
      { pessoaId: 2n, percentual: "0.33333333", recebeResiduo: false },
      { pessoaId: 3n, percentual: "0.33333334", recebeResiduo: false },
      { pessoaId: 4n, percentual: "0", recebeResiduo: true },
    ]).map(({ valor }) => valor),
  ).toEqual(["0.00", "0.00", "0.00", "0.01"]);
});

it("08/RN-RS-008 02/RN-AG-067: NÃO com financeiro mantém a reserva e notifica a equipe uma vez", async () => {
  const { ctx, escritorioId, entrada, registro } = await preparar("whatsapp-financeiro");
  await gerarFinanceiroAgendamento(ctx, entrada);
  await dbTeste.insert(usuarioEscritorio).values({ escritorioId, usuarioId: BigInt(ctx.usuario.id) });
  await dbTeste.transaction((tx) => semearTemplatesPadrao(tx, escritorioId));
  const [template] = await dbTeste.select().from(templateEscritorio).where(and(
    eq(templateEscritorio.escritorioId, escritorioId), eq(templateEscritorio.chave, "WHATSAPP_CONFIRMACAO_AGENDAMENTO"),
  ));
  await dbTeste.insert(mensagem).values({
    escritorioId, agendamentoId: registro.id, templateEscritorioId: template.id,
    tipoMensagem: "WHATSAPP", usuarioId: BigInt(ctx.usuario.id), entrega: "A",
    destino: "5519998765432", enviadoEm: ctx.agora,
  });
  const banco = new ApchatBancoFake();
  banco.programar("conversaDepois", [{ id: 42, body: "Não", fromMe: false, createdAt: new Date(ctx.agora.getTime() + 60_000) }]);
  const agora = new Date(ctx.agora.getTime() + 120_000);
  await processarRespostasApchat(dbTeste, escritorioId, banco, { ...ctx, agora });
  await processarRespostasApchat(dbTeste, escritorioId, banco, { ...ctx, agora });
  const [atual] = await dbTeste.select().from(agendamento).where(eq(agendamento.id, registro.id));
  expect(atual.estadoAgendaId).toBe(registro.estadoAgendaId);
  expect(await dbTeste.select().from(mensagem)).toMatchObject([{ resposta: "NAO", respostaObs: expect.stringContaining("financeiro gerado") }]);
  expect(await dbTeste.select().from(notificacao)).toMatchObject([{ escritorioId, usuarioId: BigInt(ctx.usuario.id) }]);
});

async function preparar(codigo: string, criarParceria = true) {
  const base = await fixture(codigo);
  const { escritorioId, profissional, cliente } = base;
  await dbTeste.transaction((tx) => semearAgenda(tx, escritorioId));
  const [calendario] = await dbTeste
    .insert(agenda)
    .values({
      escritorioId,
      profissionalId: profissional.id,
      nome: "Consulta",
    })
    .returning();
  const [estado] = await dbTeste
    .select()
    .from(estadoAgenda)
    .where(
      and(
        eq(estadoAgenda.escritorioId, escritorioId),
        eq(estadoAgenda.codigo, "agendado"),
      ),
    );
  const [registro] = await dbTeste
    .insert(agendamento)
    .values({
      escritorioId,
      clienteId: cliente.id,
      agendaId: calendario.id,
      estadoAgendaId: estado.id,
      dtInicial: new Date("2026-11-23T13:00:00Z"),
      dtFinal: new Date("2026-11-23T13:30:00Z"),
    })
    .returning();
  const parceriaLevantamentoId = criarParceria
    ? await dbTeste.transaction(async (tx) => {
        const [parceria] = await tx
          .insert(parceriaLevantamento)
          .values({ escritorioId, nome: "Parceria padrão" })
          .returning();
        await tx.insert(parceriaLevantamentoParticipante).values({
          escritorioId,
          parceriaLevantamentoId: parceria.id,
          pessoaId: profissional.id,
          percentual: "1",
          recebeResiduo: true,
        });
        return parceria.id;
      })
    : undefined;
  const entrada = {
    agendamentoId: registro.id,
    valor: "100.00",
    vencimento: "2026-11-19",
    contaCaixaId: base.principal.id,
    categoriaContaId: base.dados.categoriaContaId,
    tipoDocumentoFinanceiroId: base.dados.tipoDocumentoFinanceiroId,
    tipoPagamentoId: base.boleto.id,
    parceriaLevantamentoId,
    quitacao: "N" as const,
  };
  return { ...base, registro, entrada };
}

it("02/RN-AG-060 02/RN-AG-061: protege o programa, o escritório e a geração concorrente", async () => {
  const f = await preparar("agenda-financeiro-autorizacao");
  await expect(
    gerarFinanceiroAgendamento(
      {
        ...f.ctx,
        usuario: { ...f.ctx.usuario, isAdmin: false },
      },
      f.entrada,
    ),
  ).rejects.toMatchObject({ status: 403 });
  const outro = await preparar("agenda-financeiro-isolamento");
  await expect(
    gerarFinanceiroAgendamento(outro.ctx, f.entrada),
  ).rejects.toMatchObject({ status: 404 });
  const resultados = await Promise.allSettled([
    gerarFinanceiroAgendamento(f.ctx, f.entrada),
    gerarFinanceiroAgendamento(f.ctx, f.entrada),
  ]);
  expect(resultados.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(resultados).toContainEqual({
    status: "rejected",
    reason: expect.objectContaining({ status: 409 }),
  });
});

it("02/RN-AG-064: gera e compensa em uma transação, com descrição e parcela do agendamento", async () => {
  const f = await preparar("agenda-financeiro-baixa");
  await expect(
    gerarFinanceiroAgendamento(f.ctx, {
      ...f.entrada,
      quitacao: "C",
      vencimento: "2026-11-01",
    }),
  ).rejects.toMatchObject({ status: 422 });
  const ficha = await gerarFinanceiroAgendamento(f.ctx, {
    ...f.entrada,
    quitacao: "C",
  });
  const [receber] = await dbTeste
    .select()
    .from(conta)
    .where(
      and(
        eq(conta.escritorioId, f.escritorioId),
        eq(conta.id, ficha.contaReceberId),
      ),
    );
  expect(receber).toMatchObject({
    agendamentoId: f.registro.id,
    profissionalId: f.profissional.id,
    totalParcelas: 1,
    quitada: true,
  });
  expect(receber.descricao).toContain("23/11/2026 10:00");
  expect(await parcelas(f.escritorioId, receber.id)).toMatchObject([
    { dtPagamento: "2026-11-19", saldo: "0.00" },
  ]);
  const movimentos = await dbTeste
    .select()
    .from(extrato)
    .where(eq(extrato.escritorioId, f.escritorioId));
  expect(movimentos).toMatchObject([
    { compensado: true, entradaValor: "100.00" },
  ]);
  expect(await saldo(f.escritorioId, f.principal.id)).toEqual([
    "100.00",
    "0.00",
  ]);
});

it("02/RN-AG-062 02/RN-AG-063 02/RN-AG-065: seleciona parceria fixa do responsável e preserva o centavo marcado", async () => {
  const f = await preparar("agenda-financeiro-parceria", false);
  await expect(
    gerarFinanceiroAgendamento(f.ctx, f.entrada),
  ).rejects.toMatchObject({
    status: 422,
    message: "Escolha a parceria de repasse.",
  });
  const b = await criarProfissional(dbTeste, f.escritorioId);
  const c = await criarProfissional(dbTeste, f.escritorioId);
  const [fixa, , , externa] = await dbTeste.transaction(async (tx) => {
    const registros = await tx
      .insert(parceriaLevantamento)
      .values([
        { escritorioId: f.escritorioId, nome: "Fixa" },
        { escritorioId: f.escritorioId, nome: "Temporal", tipo: "TEMPORAL" },
        { escritorioId: f.escritorioId, nome: "Inativa", ativo: false },
        { escritorioId: f.escritorioId, nome: "Outro profissional" },
      ])
      .returning();
    const [fixa, temporal, inativa, externa] = registros;
    const participantes = [f.profissional.id, b.id, c.id].map(
      (pessoaId, ordem) => ({
        escritorioId: f.escritorioId,
        parceriaLevantamentoId: fixa.id,
        pessoaId,
        ordem,
        percentual: "0.33333333",
        recebeResiduo: ordem === 0,
      }),
    );
    await tx.insert(parceriaLevantamentoParticipante).values([
      ...participantes,
      ...[temporal.id, inativa.id, externa.id].map((id, i) => ({
        ...participantes[0],
        parceriaLevantamentoId: id,
        pessoaId: i === 2 ? b.id : f.profissional.id,
      })),
    ]);
    return registros;
  });
  expect(
    (await listarParceriasAgendamento(f.ctx, f.registro.id)).map(
      ({ id }) => id,
    ),
  ).toEqual([fixa.id]);
  expect(
    dividirValorDaParceria("300.00", [
      { pessoaId: b.id, percentual: "0.60", recebeResiduo: false },
      { pessoaId: c.id, percentual: "0.40", recebeResiduo: true },
    ]).map(({ valor }) => valor),
  ).toEqual(["180.00", "120.00"]);
  await expect(
    gerarFinanceiroAgendamento(f.ctx, {
      ...f.entrada,
      parceriaLevantamentoId: externa.id,
    }),
  ).rejects.toMatchObject({ status: 422 });
  const ficha = await gerarFinanceiroAgendamento(f.ctx, {
    ...f.entrada,
    parceriaLevantamentoId: fixa.id,
  });
  const rateio = await dbTeste
    .select()
    .from(lancamentoProfissional)
    .where(eq(lancamentoProfissional.escritorioId, f.escritorioId))
    .orderBy(lancamentoProfissional.id);
  expect(rateio.map(({ valor }) => valor)).toEqual(["33.34", "33.33", "33.33"]);
  expect(ficha.parceriaLevantamentoId).toBe(fixa.id);
  await dbTeste
    .update(parceriaLevantamento)
    .set({ ativo: false })
    .where(
      and(
        eq(parceriaLevantamento.escritorioId, f.escritorioId),
        eq(parceriaLevantamento.id, fixa.id),
      ),
    );
  expect(
    (await listarParceriasAgendamento(f.ctx, f.registro.id)).map(
      ({ id }) => id,
    ),
  ).toEqual([fixa.id]);
});

it("02/RN-AG-066 02/RN-AG-067: preserva recebimentos e permite desfazer e gerar novamente conta em aberto", async () => {
  const f = await preparar("agenda-financeiro-desfazer");
  const primeira = await gerarFinanceiroAgendamento(f.ctx, f.entrada);
  await expect(
    editarConta(f.ctx, primeira.contaReceberId, { descricao: "Mudança" }),
  ).rejects.toMatchObject({ status: 409 });
  await expect(
    cancelarParcelasEmAberto(f.ctx, primeira.contaReceberId, "Teste"),
  ).rejects.toMatchObject({ status: 409 });
  await desfazerFinanceiroAgendamento(f.ctx, f.registro.id);
  const segunda = await gerarFinanceiroAgendamento(f.ctx, f.entrada);
  expect(segunda.id).not.toBe(primeira.id);
  const baixa = await quitarParcelaParcial(
    f.ctx,
    segunda.contaReceberId,
    segunda.lancamentoId,
    {
      ...f.dadosBaixa,
      valor: "10.00",
    },
  );
  await expect(
    desfazerFinanceiroAgendamento(f.ctx, f.registro.id),
  ).rejects.toMatchObject({ status: 409 });
  await desquitarParcelaParcial(
    f.ctx,
    segunda.contaReceberId,
    segunda.lancamentoId,
    baixa.movimento.id,
    "Estorno de teste",
  );
  await expect(
    desfazerFinanceiroAgendamento(f.ctx, f.registro.id),
  ).resolves.toMatchObject({ id: segunda.id });
  expect(await saldo(f.escritorioId, f.principal.id)).toEqual(["0.00", "0.00"]);
});

it("02/RN-AG-063 02/RN-AG-067: impede mudar parceria ou excluir agendamento com ficha", async () => {
  const f = await preparar("agenda-financeiro-trava");
  const { usuarioEscritorio, usuario } = await import("@curciol/db/schema");
  await dbTeste
    .update(usuario)
    .set({ pessoaId: f.profissional.id })
    .where(eq(usuario.id, BigInt(f.ctx.usuario.id)));
  await dbTeste.insert(usuarioEscritorio).values({
    escritorioId: f.escritorioId,
    usuarioId: BigInt(f.ctx.usuario.id),
  });
  const parceria = await dbTeste.transaction(async (tx) => {
    const [parceria] = await tx
      .insert(parceriaLevantamento)
      .values({ escritorioId: f.escritorioId, nome: "Fixa" })
      .returning();
    await tx.insert(parceriaLevantamentoParticipante).values({
      escritorioId: f.escritorioId,
      parceriaLevantamentoId: parceria.id,
      pessoaId: f.profissional.id,
      percentual: "1",
      recebeResiduo: true,
    });
    return parceria;
  });
  await gerarFinanceiroAgendamento(f.ctx, f.entrada);
  await expect(
    editarAgendamento(f.ctx, f.registro.id, {
      parceriaLevantamentoId: parceria.id,
    }),
  ).rejects.toMatchObject({ status: 409 });
  await expect(excluirAgendamento(f.ctx, f.registro.id)).rejects.toMatchObject({
    status: 409,
  });
});

it("02/RN-AG-061 02/RN-AG-064: recusa cancelado e registra quitação sem compensar", async () => {
  const f = await preparar("agenda-financeiro-sem-compensacao");
  const [cancelado] = await dbTeste
    .select({ id: estadoAgenda.id })
    .from(estadoAgenda)
    .where(
      and(
        eq(estadoAgenda.escritorioId, f.escritorioId),
        eq(estadoAgenda.codigo, "cancelado"),
      ),
    );
  const filtro = and(
    eq(agendamento.escritorioId, f.escritorioId),
    eq(agendamento.id, f.registro.id),
  );
  await dbTeste
    .update(agendamento)
    .set({ estadoAgendaId: cancelado.id })
    .where(filtro);
  await expect(
    gerarFinanceiroAgendamento(f.ctx, f.entrada),
  ).rejects.toMatchObject({
    status: 409,
    message: "Agendamento cancelado não gera financeiro.",
  });
  await dbTeste
    .update(agendamento)
    .set({ estadoAgendaId: f.registro.estadoAgendaId })
    .where(filtro);
  const ficha = await gerarFinanceiroAgendamento(f.ctx, {
    ...f.entrada,
    quitacao: "S",
  });
  expect(ficha.quitadoAoGerar).toBe(true);
  expect(await saldo(f.escritorioId, f.principal.id)).toEqual([
    "0.00",
    "100.00",
  ]);
});
