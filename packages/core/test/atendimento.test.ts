import { and, eq } from "drizzle-orm";
import { expect, it, vi } from "vitest";
import {
  agenda,
  agendaProfissional,
  agendamento,
  agendamentoProcedimento,
  anexo,
  arquivo,
  atendimento,
  atendimentoHistorico,
  atendimentoProcedimento,
  conta,
  estadoAgenda,
  estadoCivil,
  lancamento,
  modeloDocumento,
  nacionalidade,
  padraoAtendModeloDoc,
  padraoAtendimentoDocumento,
  parceiro,
  pessoa,
  pessoaEndereco,
  procedimento,
  sexo,
  tipoModeloDocumento,
  usuario,
  usuarioEscritorio,
} from "../../db/src/schema/index.ts";
import { semearAgenda } from "../../db/src/seed/agenda.ts";
import { semearFinanceiro } from "../../db/src/seed/financeiro.ts";
import {
  criarCliente,
  criarContratoTeste,
  criarEscritorio,
  criarProfissional,
} from "../../db/test/fixtures.ts";
import { dbTeste } from "../../db/test/setup.ts";
import {
  alterarEstadoAgendamento,
  editarAgendamento,
  excluirAgendamento,
} from "../src/agenda/agendamento.service.ts";
import {
  emitirLinkAgendamento,
  responderLinkAgendamento,
} from "../src/agenda/link-agendamento.service.ts";
import { salvarConfiguracaoAgenda } from "../src/agenda/configuracao.service.ts";
import {
  adicionarAnexo,
  finalizarAtendimento,
  lerAtendimento,
  reabrirAtendimento,
  salvarAnotacao,
  salvarHistorico,
} from "../src/atendimento/atendimento.service.ts";
import type { Contexto } from "../src/contexto.ts";
import {
  gerarDocumentosAtendimento,
  invalidarDocumentoAtendimento,
  listarModelosAtendimento,
  obterArquivoDocumentoAtendimento,
  type DocumentosAtendimento,
} from "../src/atendimento/documento.service.ts";
import {
  criarPreProcessoDoContrato,
  vincularContratoAtendimento,
} from "../src/atendimento/contrato.service.ts";
import {
  listarAtendimentos,
  listarHistoricoCliente,
} from "../src/atendimento/leitura.service.ts";

async function preparar(codigo: string) {
  const { id: escritorioId } = await criarEscritorio(dbTeste, { codigo });
  const profissional = await criarProfissional(dbTeste, escritorioId);
  const cliente = await criarCliente(dbTeste, escritorioId);
  await dbTeste.transaction(async (tx) => {
    await semearAgenda(tx, escritorioId);
    await semearFinanceiro(tx, escritorioId);
  });
  const [operador] = await dbTeste
    .insert(usuario)
    .values({
      nome: "Operador",
      login: codigo,
      senhaHash: "fixture",
      pessoaId: profissional.id,
    })
    .returning();
  await dbTeste
    .insert(usuarioEscritorio)
    .values({ escritorioId, usuarioId: operador.id });
  const [calendario] = await dbTeste
    .insert(agenda)
    .values({
      escritorioId,
      profissionalId: profissional.id,
      nome: "Agenda de teste",
    })
    .returning();
  const [inicial] = await dbTeste
    .select()
    .from(estadoAgenda)
    .where(
      and(
        eq(estadoAgenda.escritorioId, escritorioId),
        eq(estadoAgenda.codigo, "agendado"),
      ),
    );
  const [servico] = await dbTeste
    .select()
    .from(procedimento)
    .where(
      and(
        eq(procedimento.escritorioId, escritorioId),
        eq(procedimento.codigo, "CONSULTA"),
      ),
    );
  const ctx: Contexto = {
    db: dbTeste,
    escritorioId: Number(escritorioId),
    agora: new Date("2026-11-21T15:00:00Z"),
    requestId: codigo,
    usuario: {
      id: Number(operador.id),
      nome: "Operador",
      isAdmin: false,
      isSocio: false,
    },
    permissoes: new Set([
      "atendimento:ver",
      "atendimento:criar",
      "atendimento:editar",
    ]),
  };
  async function agendar() {
    const [registro] = await dbTeste
      .insert(agendamento)
      .values({
        escritorioId,
        clienteId: cliente.id,
        agendaId: calendario.id,
        estadoAgendaId: inicial.id,
        dtInicial: new Date("2026-11-23T13:00:00Z"),
        dtFinal: new Date("2026-11-23T13:30:00Z"),
      })
      .returning();
    return registro;
  }
  async function atendimentos() {
    return dbTeste
      .select()
      .from(atendimento)
      .where(eq(atendimento.escritorioId, escritorioId));
  }
  return {
    ctx,
    escritorioId,
    profissional,
    cliente,
    servico,
    agendar,
    atendimentos,
  };
}

it("03/RN-ATD-001 03/RN-ATD-002 03/RN-ATD-004 03/RN-ATD-005: cria na confirmação e reaproveita se houver vínculo", async () => {
  const f = await preparar("atd-confirmar");
  const ag = await f.agendar();
  const [particular] = await dbTeste
    .insert(parceiro)
    .values({ escritorioId: f.escritorioId, nome: "Particular" })
    .returning();
  await dbTeste.insert(agendamentoProcedimento).values({
    escritorioId: f.escritorioId,
    agendamentoId: ag.id,
    procedimentoId: f.servico.id,
    parceiroId: particular.id,
    quantidade: "2",
    valor: "100.00",
    valorTotal: "200.00",
  });
  await alterarEstadoAgendamento(f.ctx, ag.id, "confirmar");
  const [primeiro] = await f.atendimentos();
  expect(primeiro).toMatchObject({
    agendamentoId: ag.id,
    profissionalId: f.profissional.id,
    valorTotal: "200.00",
    dtInicio: null,
    dtFinal: null,
    criadoPor: BigInt(f.ctx.usuario.id),
  });
  expect(
    await dbTeste
      .select()
      .from(conta)
      .where(eq(conta.escritorioId, f.escritorioId)),
  ).toHaveLength(0);
  const [linha] = await dbTeste
    .select()
    .from(atendimentoProcedimento)
    .where(eq(atendimentoProcedimento.escritorioId, f.escritorioId));
  expect(linha.valorTotal).toBe("200.00");
  await salvarHistorico(f.ctx, primeiro.id, {
    historico: "Histórico preservado",
  });
  await alterarEstadoAgendamento(f.ctx, ag.id, "cancelar_confirmacao", {
    observacao: "Remarcar",
  });
  await alterarEstadoAgendamento(f.ctx, ag.id, "confirmar");
  expect((await f.atendimentos()).map((a) => a.id)).toEqual([primeiro.id]);
  const semVinculo = await f.agendar();
  await alterarEstadoAgendamento(f.ctx, semVinculo.id, "confirmar");
  await alterarEstadoAgendamento(f.ctx, semVinculo.id, "nao_compareceu");
  expect((await f.atendimentos()).map((a) => a.id)).toEqual([primeiro.id]);
});

it("02/RN-AG-028 03/RN-ATD-001 03/RN-ATD-003: confirma pelo link, sem autor, e cadastro incompleto impede início", async () => {
  const f = await preparar("atd-link");
  const ag = await f.agendar();
  const token = await emitirLinkAgendamento(
    dbTeste,
    f.escritorioId,
    ag.id,
    "confirmar",
    f.ctx.agora,
  );
  await responderLinkAgendamento(dbTeste, f.ctx, token, "confirmar");
  expect(await f.atendimentos()).toEqual([
    expect.objectContaining({ criadoPor: null, dtInicio: null }),
  ]);
  await expect(
    alterarEstadoAgendamento(f.ctx, ag.id, "iniciar"),
  ).rejects.toMatchObject({ codigo: "cadastro_cliente_incompleto" });
  expect(await f.atendimentos()).toEqual([
    expect.objectContaining({ dtInicio: null }),
  ]);
});

it("03/RN-ATD-003 03/RN-ATD-005 03/RN-ATD-006 03/RN-ATD-007: inicia reserva antes do vínculo e protege a ficha finalizada", async () => {
  const f = await preparar("atd-ciclo");
  const [nacional] = await dbTeste
    .insert(nacionalidade)
    .values({ nome: "Brasileira" })
    .returning();
  const [genero] = await dbTeste
    .insert(sexo)
    .values({ nome: "Feminino" })
    .returning();
  const [civil] = await dbTeste
    .insert(estadoCivil)
    .values({ nome: "Solteira" })
    .returning();
  await dbTeste
    .update(pessoa)
    .set({
      cpfCnpj: "52998224725",
      rgIe: "12345678",
      orgaoEmissor: "SSP",
      dtNascimentoAbertura: "1990-01-01",
      telefone: "19123456789",
      nacionalidadeId: nacional.id,
      sexoId: genero.id,
      estadoCivilId: civil.id,
    })
    .where(
      and(eq(pessoa.escritorioId, f.escritorioId), eq(pessoa.id, f.cliente.id)),
    );
  await dbTeste.insert(pessoaEndereco).values({
    escritorioId: f.escritorioId,
    pessoaId: f.cliente.id,
    cidadeId: 1n,
    cep: "13000000",
    rua: "Rua de teste",
    numero: "1",
    bairro: "Centro",
  });
  const ag = await f.agendar();
  const [confirmado] = await dbTeste
    .select()
    .from(estadoAgenda)
    .where(
      and(
        eq(estadoAgenda.escritorioId, f.escritorioId),
        eq(estadoAgenda.codigo, "confirmado"),
      ),
    );
  await dbTeste
    .update(agendamento)
    .set({ estadoAgendaId: confirmado.id })
    .where(
      and(
        eq(agendamento.escritorioId, f.escritorioId),
        eq(agendamento.id, ag.id),
      ),
    );
  await alterarEstadoAgendamento(f.ctx, ag.id, "iniciar");
  const [a] = await f.atendimentos();
  expect(a.dtInicio).toEqual(f.ctx.agora);
  const clienteNovo = await criarCliente(dbTeste, f.escritorioId);
  await expect(
    editarAgendamento(f.ctx, ag.id, { clienteId: clienteNovo.id }),
  ).rejects.toMatchObject({ status: 409 });
  await expect(excluirAgendamento(f.ctx, ag.id)).rejects.toMatchObject({
    status: 409,
  });
  await salvarHistorico(f.ctx, a.id, { historico: "Registro da consulta" });
  const finalizado = await finalizarAtendimento(f.ctx, a.id);
  expect(finalizado).toMatchObject({
    finalizadoEm: f.ctx.agora,
    finalizadoPor: BigInt(f.ctx.usuario.id),
  });
  await expect(
    salvarHistorico(f.ctx, a.id, { historico: "Edição bloqueada" }),
  ).rejects.toMatchObject({ status: 409 });
  const socio = {
    ...f.ctx,
    usuario: { ...f.ctx.usuario, isSocio: true },
    permissoes: new Set<string>(),
  };
  await expect(reabrirAtendimento(socio, a.id)).resolves.toMatchObject({
    dtFinal: null,
    reabertoEm: f.ctx.agora,
  });
  expect(await lerAtendimento(f.ctx, a.id)).toMatchObject({
    situacao: "em_andamento",
  });
});

it("03/RN-ATD-006 03/RN-ATD-007 03/RN-ATD-011 03/RN-ATD-012 03/RN-ATD-013 03/RN-ATD-015 03/RN-ATD-016: cobra uma conta por anotação e só reabre com papel e permissão", async () => {
  const f = await preparar("atd-financeiro");
  const dados = {
    clienteId: f.cliente.id,
    procedimentos: [
      { procedimentoId: f.servico.id, quantidade: "1", valor: "150.00" },
      { procedimentoId: f.servico.id, quantidade: "2", valor: "80.00" },
    ],
  };
  const a = await salvarAnotacao(f.ctx, dados);
  expect(a).toMatchObject({ valorTotal: "310.00", dtFinal: f.ctx.agora });
  const [primeiraConta] = await dbTeste
    .select()
    .from(conta)
    .where(eq(conta.escritorioId, f.escritorioId));
  expect(primeiraConta).toMatchObject({
    atendimentoId: a.id,
    totalConta: "310.00",
    totalParcelas: 1,
  });
  await expect(
    salvarAnotacao(f.ctx, { ...dados, id: a.id }),
  ).rejects.toMatchObject({ status: 409 });
  await expect(reabrirAtendimento(f.ctx, a.id)).rejects.toMatchObject({
    status: 403,
  });
  const socio = {
    ...f.ctx,
    usuario: { ...f.ctx.usuario, isSocio: true },
    permissoes: new Set([...f.ctx.permissoes, "atendimento:reabrir"]),
  };
  await reabrirAtendimento(socio, a.id);
  const editada = await salvarAnotacao(f.ctx, {
    ...dados,
    id: a.id,
    procedimentos: [
      { procedimentoId: f.servico.id, quantidade: "1.50", valor: "1234.56" },
    ],
  });
  expect(editada.valorTotal).toBe("1851.84");
  expect(
    await dbTeste
      .select()
      .from(conta)
      .where(eq(conta.escritorioId, f.escritorioId)),
  ).toEqual([
    expect.objectContaining({ id: primeiraConta.id, totalConta: "1851.84" }),
  ]);
  expect(
    await dbTeste
      .select()
      .from(lancamento)
      .where(eq(lancamento.escritorioId, f.escritorioId)),
  ).toEqual([
    expect.objectContaining({ dtVencimento: "2026-11-21", valor: "1851.84" }),
  ]);
  const [parcelaOriginal] = await dbTeste
    .select()
    .from(lancamento)
    .where(eq(lancamento.escritorioId, f.escritorioId));
  await reabrirAtendimento(socio, a.id);
  await salvarAnotacao(f.ctx, { ...dados, id: a.id, procedimentos: [] });
  expect(
    await dbTeste
      .select()
      .from(conta)
      .where(eq(conta.escritorioId, f.escritorioId)),
  ).toEqual([
    expect.objectContaining({
      id: primeiraConta.id,
      totalConta: "0.00",
      totalParcelas: 0,
    }),
  ]);
  await reabrirAtendimento(socio, a.id);
  await salvarAnotacao(f.ctx, { ...dados, id: a.id });
  expect(
    await dbTeste
      .select()
      .from(lancamento)
      .where(eq(lancamento.escritorioId, f.escritorioId)),
  ).toEqual([
    expect.objectContaining({
      id: parcelaOriginal.id,
      valor: "310.00",
      canceladoEm: null,
    }),
  ]);
  const vazio = await salvarAnotacao(f.ctx, { clienteId: f.cliente.id });
  expect(vazio).toMatchObject({
    profissionalId: f.profissional.id,
    valorTotal: "0.00",
    dtFinal: f.ctx.agora,
  });
  await expect(finalizarAtendimento(f.ctx, vazio.id)).rejects.toMatchObject({
    status: 409,
  });
});

it("03/RN-ATD-008: profissional relacionado pode consultar a agenda e precisa de autorização para abrir a ficha", async () => {
  const f = await preparar("atd-permissao-profissional");
  const reserva = await f.agendar();
  const profissional = await criarProfissional(dbTeste, f.escritorioId);
  const [operador] = await dbTeste
    .insert(usuario)
    .values({
      nome: "Profissional relacionado",
      login: "atd-prof-relacionado",
      senhaHash: "fixture",
      pessoaId: profissional.id,
    })
    .returning();
  await dbTeste
    .insert(usuarioEscritorio)
    .values({ escritorioId: f.escritorioId, usuarioId: operador.id });
  await dbTeste.insert(agendaProfissional).values({
    escritorioId: f.escritorioId,
    agendaId: reserva.agendaId,
    profissionalId: profissional.id,
  });
  const ctx = {
    ...f.ctx,
    usuario: { ...f.ctx.usuario, id: Number(operador.id) },
  };
  await alterarEstadoAgendamento(f.ctx, reserva.id, "confirmar");
  const [ficha] = await f.atendimentos();
  const pagina = { page: 1, pageSize: 10, sort: "inicio", dir: "asc" } as const;
  const lista = await listarAtendimentos(ctx, pagina, "todos");
  expect(lista.itens).toMatchObject([
    { registro: { id: reserva.id }, podeManipularAtendimento: false },
  ]);
  expect((await listarHistoricoCliente(ctx, f.cliente.id)).itens).toMatchObject(
    [{ id: ficha.id, podeAbrir: false }],
  );
  await expect(lerAtendimento(ctx, ficha.id)).rejects.toMatchObject({
    status: 403,
  });
  await expect(
    alterarEstadoAgendamento(ctx, reserva.id, "iniciar"),
  ).rejects.toMatchObject({ status: 403 });
  const configuracao = {
    nome: "Agenda de teste",
    profissionalId: String(f.profissional.id),
    relacionados: [String(profissional.id)],
    horarioInicial: "08:00",
    horarioFinal: "18:00",
    horarioInicioIntervalo: null,
    horarioFimIntervalo: null,
    duracao: 30,
    dias: [1, 2, 3, 4, 5],
    procedimentoId: null,
    aceitaAgendamentoOnline: false,
    permiteChoqueHorario: false,
  };
  await salvarConfiguracaoAgenda(
    f.ctx,
    "agendas",
    { ...configuracao, relacionadosComAtendimento: [String(profissional.id)] },
    reserva.agendaId,
  );
  await salvarConfiguracaoAgenda(
    f.ctx,
    "agendas",
    configuracao,
    reserva.agendaId,
  );
  await expect(lerAtendimento(ctx, ficha.id)).resolves.toMatchObject({
    registro: { id: ficha.id },
  });
});

it("03/RN-ATD-008 03/RN-ATD-009 03/RN-ATD-017 03/RN-ATD-018 03/RN-ATD-019 03/RN-ATD-030: protege ficha e anexo e grava histórico datado", async () => {
  const f = await preparar("atd-ficha");
  const outro = await preparar("atd-outra-ficha");
  const ag = await f.agendar();
  await alterarEstadoAgendamento(f.ctx, ag.id, "confirmar");
  const [a] = await f.atendimentos();
  await expect(lerAtendimento(outro.ctx, a.id)).rejects.toMatchObject({
    status: 404,
  });
  const naoVinculado = { ...f.ctx, usuario: outro.ctx.usuario };
  await expect(lerAtendimento(naoVinculado, a.id)).rejects.toMatchObject({
    status: 403,
  });
  await salvarHistorico(f.ctx, a.id, {
    historico: "Revisar <documentos>",
    data: f.ctx.agora,
  });
  const novaData = new Date("2026-11-21T16:00:00Z");
  await salvarHistorico({ ...f.ctx, agora: novaData }, a.id, {
    historico: "Petição conferida",
    data: novaData,
  });
  const d = await lerAtendimento(f.ctx, a.id);
  expect(d.historicos.map((h) => h.historico)).toEqual([
    "Revisar <documentos>",
    "Petição conferida",
  ]);
  expect(d.registro.atualizadoEm).toEqual(novaData);
  expect(
    await dbTeste
      .select()
      .from(atendimentoHistorico)
      .where(eq(atendimentoHistorico.escritorioId, f.escritorioId)),
  ).toHaveLength(2);
  const [doc] = await dbTeste
    .insert(arquivo)
    .values({
      escritorioId: f.escritorioId,
      nomeOriginal: "Ficha.pdf",
      mime: "application/pdf",
      tamanho: 120,
      sha256: "a".repeat(64),
      caminho: "privado/ficha.pdf",
    })
    .returning();
  await expect(
    adicionarAnexo(outro.ctx, a.id, { arquivoId: doc.id }),
  ).rejects.toMatchObject({ status: 404 });
  await adicionarAnexo(f.ctx, a.id, { arquivoId: doc.id });
  expect(
    await dbTeste
      .select()
      .from(anexo)
      .where(eq(anexo.escritorioId, f.escritorioId)),
  ).toHaveLength(1);
});

it("03/RN-ATD-011 03/RN-ATD-013: não altera a cobrança e desfaz a edição após pagamento parcial", async () => {
  const f = await preparar("atd-pagamento");
  const item = {
    procedimentoId: f.servico.id,
    quantidade: "1",
    valor: "100.00",
  };
  const anotacao = await salvarAnotacao(f.ctx, {
    clienteId: f.cliente.id,
    procedimentos: [item],
  });
  await dbTeste
    .update(lancamento)
    .set({ saldo: "50.00" })
    .where(eq(lancamento.escritorioId, f.escritorioId));
  const admin = { ...f.ctx, usuario: { ...f.ctx.usuario, isAdmin: true } };
  await reabrirAtendimento(admin, anotacao.id);
  await expect(
    salvarAnotacao(f.ctx, {
      id: anotacao.id,
      clienteId: f.cliente.id,
      procedimentos: [{ ...item, valor: "200.00" }],
    }),
  ).rejects.toMatchObject({ codigo: "atendimento_com_pagamento" });
  const [registro] = await f.atendimentos();
  expect(registro).toMatchObject({ dtFinal: null, valorTotal: "100.00" });
  const [parcela] = await dbTeste
    .select()
    .from(lancamento)
    .where(eq(lancamento.escritorioId, f.escritorioId));
  expect(parcela).toMatchObject({ valor: "100.00", saldo: "50.00" });
});

it("03/RN-ATD-031 03/RN-ATD-032 03/RN-ATD-033 03/RN-ATD-034 03/RN-ATD-035 03/RN-ATD-036: valida todo pacote explícito e autoriza ações do documento", async () => {
  const f = await preparar("atd-documentos");
  const ag = await f.agendar();
  await alterarEstadoAgendamento(f.ctx, ag.id, "confirmar");
  const [a] = await f.atendimentos();
  const [tipo] = await dbTeste
    .insert(tipoModeloDocumento)
    .values({
      escritorioId: f.escritorioId,
      nome: "Modelos de teste",
    })
    .returning();
  await dbTeste.insert(modeloDocumento).values([
    {
      id: 11n,
      escritorioId: f.escritorioId,
      nome: "Declaração",
      tipoModeloDocumentoId: tipo.id,
    },
    {
      id: 12n,
      escritorioId: f.escritorioId,
      nome: "Procuração",
      tipoModeloDocumentoId: tipo.id,
    },
  ]);
  const [pacote] = await dbTeste
    .insert(padraoAtendimentoDocumento)
    .values({
      escritorioId: f.escritorioId,
      nome: "Pacote manual",
    })
    .returning();
  await dbTeste.insert(padraoAtendModeloDoc).values(
    [11n, 12n].map((modeloDocumentoId) => ({
      escritorioId: f.escritorioId,
      tipoPadraoDocAtendimentoId: pacote.id,
      modeloDocumentoId,
    })),
  );
  const listarModelos = vi
    .fn<DocumentosAtendimento["listarModelos"]>()
    .mockResolvedValue([
      { id: 11n, nome: "Declaração", ativo: true, aplicacao: "atendimento" },
      { id: 12n, nome: "Procuração", ativo: true, aplicacao: "atendimento" },
      { id: 13n, nome: "Inativo", ativo: false, aplicacao: "atendimento" },
      { id: 14n, nome: "Outro módulo", ativo: true, aplicacao: "contrato" },
    ]);
  const validar = vi
    .fn<NonNullable<DocumentosAtendimento["validar"]>>()
    .mockImplementation(async (_, dados) =>
      dados.modeloId === 12n ? "Informe a nacionalidade." : null,
    );
  const gerar = vi
    .fn<NonNullable<DocumentosAtendimento["gerar"]>>()
    .mockResolvedValue(91n);
  const documento = {
    id: 91n,
    atendimentoId: a.id,
    escritorioId: f.escritorioId,
    docxId: "word",
    pdfId: "pdf",
  };
  const obter = vi
    .fn<DocumentosAtendimento["obter"]>()
    .mockResolvedValue(documento);
  const invalidar = vi
    .fn<DocumentosAtendimento["invalidar"]>()
    .mockResolvedValue(undefined);
  const porta = { listarModelos, validar, gerar, obter, invalidar };
  expect(
    (await listarModelosAtendimento(f.ctx, a.id, porta)).map((m) => m.id),
  ).toEqual([11n, 12n]);
  await expect(
    gerarDocumentosAtendimento(f.ctx, a.id, { padraoId: pacote.id }, porta),
  ).rejects.toMatchObject({ message: "Informe a nacionalidade." });
  expect(gerar).not.toHaveBeenCalled();
  await expect(
    gerarDocumentosAtendimento(f.ctx, a.id, { modeloId: 11n }, porta),
  ).resolves.toEqual([91n]);
  await expect(
    invalidarDocumentoAtendimento(f.ctx, a.id, documento.id, porta),
  ).rejects.toMatchObject({ status: 403 });
  const admin = { ...f.ctx, usuario: { ...f.ctx.usuario, isAdmin: true } };
  await invalidarDocumentoAtendimento(admin, a.id, documento.id, porta);
  expect(invalidar).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({ documento, usuarioId: BigInt(f.ctx.usuario.id) }),
  );
  await expect(
    obterArquivoDocumentoAtendimento(f.ctx, a.id, documento.id, "docx", porta),
  ).resolves.toBe("word");
});

it("03/RN-ATD-037 03/RN-ATD-038 03/RN-ATD-039: vincula contrato do mesmo cliente uma vez e só chama pré-processo explicitamente", async () => {
  const f = await preparar("atd-contrato");
  const ag = await f.agendar();
  await alterarEstadoAgendamento(f.ctx, ag.id, "confirmar");
  const [a] = await f.atendimentos();
  await criarContratoTeste(dbTeste, f.escritorioId, { id: 21n });
  const existe = vi.fn(
    async (_tx, dados: { clienteId: bigint; contratoId: bigint }) =>
      dados.clienteId === f.cliente.id && dados.contratoId === 21n,
  );
  const criarPreProcesso = vi.fn(async () => ({ id: 32n }));
  const porta = { existe, criarPreProcesso };
  await expect(
    vincularContratoAtendimento(f.ctx, a.id, 22n, porta),
  ).rejects.toMatchObject({ status: 404 });
  const primeiro = await vincularContratoAtendimento(f.ctx, a.id, 21n, porta);
  expect(await vincularContratoAtendimento(f.ctx, a.id, 21n, porta)).toEqual(
    primeiro,
  );
  expect(criarPreProcesso).not.toHaveBeenCalled();
  await expect(
    criarPreProcessoDoContrato(f.ctx, a.id, 21n, porta),
  ).resolves.toEqual({ id: 32n });
  expect(criarPreProcesso).toHaveBeenCalledWith(expect.anything(), f.ctx, 21n);
});

it("03/RN-ATD-010 03/RN-ATD-040: lista agendas acessíveis e oculta a ação de ficha de agendamento alheio", async () => {
  const f = await preparar("atd-listagem");
  const outro = await preparar("atd-lista-outro-escritorio");
  const reservado = await f.agendar();
  await alterarEstadoAgendamento(f.ctx, reservado.id, "confirmar");
  const [agendado] = await f.atendimentos();
  const avulso = await salvarAnotacao(f.ctx, { clienteId: f.cliente.id });
  await outro.agendar();
  const pagina = { page: 1, pageSize: 10, sort: "inicio", dir: "asc" } as const;
  expect(await listarAtendimentos(f.ctx, pagina, "todos")).toMatchObject({
    total: 1,
    itens: [{ registro: { id: reservado.id }, atendimentoId: agendado.id }],
  });
  expect((await listarAtendimentos(f.ctx, pagina, "proximos")).total).toBe(0);
  expect(
    (
      await listarAtendimentos(
        f.ctx,
        { ...pagina, fim: "2026-11-24" },
        "proximos",
      )
    ).total,
  ).toBe(1);
  expect(
    (await listarHistoricoCliente(f.ctx, f.cliente.id)).itens,
  ).toMatchObject([
    { id: avulso.id, podeAbrir: true },
    { id: agendado.id, podeAbrir: true },
  ]);
  const semAgenda = { ...f.ctx, usuario: outro.ctx.usuario };
  expect(
    (await listarHistoricoCliente(semAgenda, f.cliente.id)).itens,
  ).toMatchObject([
    { id: avulso.id, podeAbrir: true },
    { id: agendado.id, podeAbrir: false, primeiroHistorico: null },
  ]);
  expect(
    await listarHistoricoCliente(f.ctx, f.cliente.id, { page: 2, pageSize: 1 }),
  ).toMatchObject({
    total: 2,
    itens: [{ id: agendado.id }],
  });
  await expect(
    listarHistoricoCliente(outro.ctx, f.cliente.id),
  ).rejects.toMatchObject({ status: 404 });
});
