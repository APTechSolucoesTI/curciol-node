import {
  area,
  arquivo,
  assunto,
  contrato,
  contratoConfig,
  contratoDocumento,
  contratoPagamentoOpcao,
  contratoPagamentoParcela,
  contratoPessoa,
  contratoProcesso,
  contratoRepasse,
  contratoRepresentante,
  envolvimento,
  modeloDocumento,
  pessoaRepresentantesLegais,
  processo,
  statusContratoPagamento,
  tipoProcesso,
  tipoModeloDocumento,
  usuario,
} from "@curciol/db/schema";
import { and, eq } from "drizzle-orm";
import { expect, it } from "vitest";
import {
  criarCliente,
  criarContratoTeste,
  criarEscritorio,
  criarPessoa,
  garantirUsuarioTeste,
} from "../../db/test/fixtures.ts";
import { dbTeste as db } from "../../db/test/setup.ts";
import type { Contexto } from "../src/contexto.ts";
import {
  alterarStatusContrato,
  criarPreProcessoDoContrato,
  desvincularProcessoDoContrato,
  excluirContrato,
  gerarContrato,
  exigirStatusParaFinanceiro,
  lerContrato,
  listarContratos,
  salvarContrato,
  vincularProcessoAoContrato,
} from "../src/contratos/contrato.service.ts";
import {
  clientesDoProcesso,
  contratosDoCliente,
  contratosParaProcessos,
} from "../src/contratos/vinculos-processuais.ts";
import { salvarProcesso } from "../src/processos/processo.service.ts";

async function preparar(codigo: string) {
  const { id: escritorioId } = await criarEscritorio(db, { codigo });
  await garantirUsuarioTeste(db, 907);
  const clientes = await Promise.all(
    ["Ana", "Bento", "Clara"].map((nome) =>
      criarCliente(db, escritorioId, { nome }),
    ),
  );
  const ctx: Contexto = {
    db,
    escritorioId: Number(escritorioId),
    usuario: { id: 907, nome: "Operador", isAdmin: true, isSocio: false },
    permissoes: new Set(),
    agora: new Date("2026-11-23T13:00:00.000Z"),
    requestId: codigo,
  };
  const entrada = {
    objeto: "Serviços fictícios",
    clientes: [{ clienteId: clientes[0].id, percentual: "100" }],
  };
  return { ctx, escritorioId, clientes, entrada };
}

it("05/RN-CTR-001 05/RN-CTR-002: compartilha a numeração entre cadastro e assistente sem corrida", async () => {
  const { ctx, escritorioId, entrada, clientes } =
    await preparar("ct-numeracao");
  for (const numero of [
    "0000000/2026",
    "0000041/2026",
    "0000043/2026",
    "manual/2026",
  ])
    await criarContratoTeste(db, escritorioId, { numero });
  const [manual, wizard] = await Promise.all([
    salvarContrato(ctx, { ...entrada, ano: 2026 }),
    gerarContrato(ctx, {
      objeto: entrada.objeto,
      clientesIds: [clientes[0].id],
    }),
  ]);
  expect([manual.numero, wizard.numero].sort()).toEqual([
    "0000044/2026",
    "0000045/2026",
  ]);
  expect(
    (await salvarContrato(ctx, { ...entrada, id: manual.id })).numero,
  ).toBe(manual.numero);
  expect((await salvarContrato(ctx, { ...entrada, ano: 2020 })).numero).toBe(
    "0000001/2020",
  );
  await expect(
    salvarContrato(ctx, { ...entrada, ano: 2015 }),
  ).rejects.toMatchObject({ status: 422 });
});

it("05/RN-CTR-003 05/RN-CTR-004 05/RN-CTR-005 05/RN-CTR-006: assistente salva no escritório ativo, com rateio e representante principal", async () => {
  const { ctx, escritorioId, clientes } = await preparar("ct-assistente");
  const sede = await criarPessoa(db, escritorioId);
  const representante = await criarPessoa(db, escritorioId);
  const suplente = await criarPessoa(db, escritorioId);
  await db.insert(contratoConfig).values({
    escritorioId,
    pessoaEscritorioId: sede.id,
    clausulaPagamento: 5,
  });
  await db.insert(pessoaRepresentantesLegais).values([
    {
      escritorioId,
      pessoaJuridicaId: clientes[0].id,
      representanteId: representante.id,
      descricao: "Principal",
      principal: true,
    },
    {
      escritorioId,
      pessoaJuridicaId: clientes[0].id,
      representanteId: suplente.id,
      descricao: "Suplente",
    },
  ]);
  const novo = await gerarContrato(ctx, {
    objeto: "Assistência fictícia",
    clientesIds: clientes.map(({ id }) => id),
  });
  expect(novo).toMatchObject({
    escritorioId,
    numero: "0000001/2026",
    status: "gerado",
  });
  const itens = await db
    .select()
    .from(contratoPessoa)
    .where(
      and(
        eq(contratoPessoa.escritorioId, escritorioId),
        eq(contratoPessoa.contratoId, novo.id),
      ),
    )
    .orderBy(contratoPessoa.id);
  expect(itens.map(({ percentual }) => percentual)).toEqual([
    "33.00000000",
    "33.00000000",
    "34.00000000",
  ]);
  const reps = await db
    .select()
    .from(contratoRepresentante)
    .where(
      and(
        eq(contratoRepresentante.escritorioId, escritorioId),
        eq(contratoRepresentante.contratoId, novo.id),
      ),
    );
  expect(reps).toMatchObject([{ representanteId: representante.id }]);
  const repasses = await db
    .select()
    .from(contratoRepasse)
    .where(
      and(
        eq(contratoRepasse.escritorioId, escritorioId),
        eq(contratoRepasse.contratoId, novo.id),
      ),
    );
  expect(repasses).toMatchObject([
    { pessoaId: sede.id, percentual: "100.00000000" },
  ]);
  const adicionais = await Promise.all(
    ["Davi", "Eva", "Fábio", "Gina"].map((nome) =>
      criarCliente(db, escritorioId, { nome }),
    ),
  );
  const sete = await gerarContrato(ctx, {
    objeto: "Sete clientes",
    clientesIds: [...clientes, ...adicionais].map(({ id }) => id),
  });
  const rateio = await db
    .select({ percentual: contratoPessoa.percentual })
    .from(contratoPessoa)
    .where(
      and(
        eq(contratoPessoa.escritorioId, escritorioId),
        eq(contratoPessoa.contratoId, sete.id),
      ),
    )
    .orderBy(contratoPessoa.id);
  expect(rateio.map(({ percentual }) => percentual)).toEqual([
    ...Array(6).fill("14.00000000"),
    "16.00000000",
  ]);
});

it("05/RN-CTR-010 05/RN-CTR-011 05/RN-CTR-012 05/RN-CTR-014: valida detalhes e conserva a edição manual com opção de regerar", async () => {
  const { ctx, escritorioId, clientes, entrada } = await preparar("ct-edicao");
  const profissional = await criarPessoa(db, escritorioId);
  await db.insert(contratoConfig).values({
    escritorioId,
    pessoaEscritorioId: profissional.id,
    clausulaPagamento: 5,
  });
  const [opcao] = await db
    .insert(contratoPagamentoOpcao)
    .values({
      escritorioId,
      nome: "Entrada",
      recebeValor: true,
      descricao1: "Entrada [valor]",
      descricaon: "Pagamentos: [valor]",
    })
    .returning();
  await expect(
    salvarContrato(ctx, { ano: 2026, objeto: " ", clientes: [] }),
  ).rejects.toMatchObject({ status: 422 });
  await expect(
    salvarContrato(ctx, {
      ...entrada,
      ano: 2026,
      clientes: [{ clienteId: clientes[0].id, percentual: "90" }],
    }),
  ).rejects.toThrow(/clientes/u);
  await expect(
    salvarContrato(ctx, {
      ...entrada,
      ano: 2026,
      repasses: [{ pessoaId: profissional.id, percentual: "95" }],
    }),
  ).rejects.toThrow(/repasse/u);
  const pagamento = { contratoOpcaoPagamentoId: opcao.id, valor: "1500,50" };
  const novo = await salvarContrato(ctx, {
    ...entrada,
    ano: 2026,
    pagamentos: [pagamento],
  });
  const condicoes = () =>
    db
      .select()
      .from(contratoPagamentoParcela)
      .where(
        and(
          eq(contratoPagamentoParcela.escritorioId, escritorioId),
          eq(contratoPagamentoParcela.contratoId, novo.id),
        ),
      );
  const [inicial] = await condicoes();
  expect(inicial.descritivo).toBe("Entrada 1500,50");
  const edicao = {
    ...entrada,
    id: novo.id,
    clientes: [{ clienteId: clientes[1].id, percentual: "100,00%" }],
  };
  const pagamentoAtual = { ...pagamento, id: inicial.id, valor: "2000" };
  await salvarContrato(ctx, {
    ...edicao,
    pagamentos: [{ ...pagamentoAtual, descritivo: "Cláusula própria" }],
  });
  await salvarContrato(ctx, { ...edicao, pagamentos: [pagamentoAtual] });
  expect(await condicoes()).toMatchObject([
    { id: inicial.id, descritivo: "Cláusula própria", descritivoEditado: true },
  ]);
  await salvarContrato(ctx, {
    ...edicao,
    pagamentos: [{ ...pagamentoAtual, regerarDescritivo: true }],
  });
  expect(await condicoes()).toMatchObject([
    { id: inicial.id, descritivo: "Entrada 2000,00", descritivoEditado: false },
  ]);
  expect(
    await db
      .select()
      .from(contratoPessoa)
      .where(
        and(
          eq(contratoPessoa.escritorioId, escritorioId),
          eq(contratoPessoa.contratoId, novo.id),
        ),
      ),
  ).toMatchObject([{ clienteId: clientes[1].id }]);
});

it("05/RN-CTR-013 05/RN-CTR-040: aplica status por permissão e visibilidade de repasse na busca e detalhe", async () => {
  const { ctx, escritorioId, entrada } = await preparar("ct-visibilidade");
  const participante = await criarPessoa(db, escritorioId);
  await db
    .update(usuario)
    .set({ pessoaId: participante.id })
    .where(eq(usuario.id, BigInt(ctx.usuario.id)));
  await db.insert(contratoConfig).values({
    escritorioId,
    pessoaEscritorioId: participante.id,
    clausulaPagamento: 5,
  });
  const incluido = await salvarContrato(ctx, {
    ...entrada,
    ano: 2026,
    repasses: [{ pessoaId: participante.id, percentual: "100" }],
  });
  const oculto = await salvarContrato(ctx, { ...entrada, ano: 2026 });
  const operador: Contexto = {
    ...ctx,
    usuario: { ...ctx.usuario, isAdmin: false },
    permissoes: new Set(["contratos:ver", "contratos:editar"]),
  };
  await expect(
    alterarStatusContrato(operador, incluido.id, "assinado"),
  ).rejects.toMatchObject({ status: 403 });
  await expect(
    salvarContrato(operador, {
      ...entrada,
      id: incluido.id,
      status: "assinado",
    }),
  ).rejects.toMatchObject({ status: 403 });
  expect(
    (await listarContratos(operador, { busca: "Serviços" })).items.map(
      ({ id }) => id,
    ),
  ).toEqual([incluido.id]);
  await expect(lerContrato(operador, oculto.id)).rejects.toMatchObject({
    status: 404,
  });
  const escopo = { escritorioId, clienteId: entrada.clientes[0].clienteId };
  expect(await contratosDoCliente(db, operador, escopo)).toMatchObject([
    { id: incluido.id },
  ]);
  expect(await contratosDoCliente(db, operador, escopo, oculto.id)).toEqual([]);
  expect(
    await contratosDoCliente(
      db,
      { ...operador, permissoes: new Set(["atendimento:ver"]) },
      escopo,
    ),
  ).toEqual([]);
  operador.permissoes.add("contratos:alterar-status");
  expect(
    await alterarStatusContrato(operador, incluido.id, "assinado"),
  ).toMatchObject({ status: "assinado" });
  const estrangeiro = await preparar("ct-externo");
  await expect(lerContrato(estrangeiro.ctx, incluido.id)).rejects.toMatchObject(
    { status: 404 },
  );
});

it("05/RN-CTR-040: busca por cliente e parceiro com escopo, permissão e total paginado", async () => {
  const { ctx, escritorioId, entrada, clientes } = await preparar("ct-busca");
  const parceiro = await criarPessoa(db, escritorioId, {
    nome: "Priscila Profissional",
  });
  await db.insert(contratoConfig).values({
    escritorioId,
    pessoaEscritorioId: parceiro.id,
    clausulaPagamento: 1,
  });
  const contrato = await salvarContrato(ctx, {
    ...entrada,
    ano: 2026,
    repasses: [{ pessoaId: parceiro.id, percentual: "100" }],
  });
  await salvarContrato(ctx, {
    ...entrada,
    ano: 2026,
    clientes: [{ clienteId: clientes[1].id, percentual: "100" }],
  });
  const parceiroExterno = await preparar("ct-busca-ext");
  await salvarContrato(parceiroExterno.ctx, {
    ...parceiroExterno.entrada,
    ano: 2026,
  });

  expect(
    await listarContratos(ctx, { busca: "ANA", buscaParceiro: "priscila" }),
  ).toMatchObject({
    total: 1,
    items: [
      {
        id: contrato.id,
        clientesNomes: ["Ana"],
        parceirosNomes: ["Priscila Profissional"],
      },
    ],
  });
  expect(
    await listarContratos(ctx, {
      buscaCliente: "ANA",
      buscaNumero: contrato.numero,
      estados: ["gerado", "assinado"],
      ordenacao: "clientes",
      direcao: "asc",
    }),
  ).toMatchObject({ total: 1, porPagina: 20, items: [{ id: contrato.id }] });
  expect(await listarContratos(ctx, { ordenacao: "parceiros" })).toMatchObject({
    total: 2,
  });
  const restrito = {
    ...ctx,
    usuario: { ...ctx.usuario, isAdmin: false },
    permissoes: new Set(["contratos:ver", "contratos:ver-todos"]),
  };
  await expect(
    listarContratos(restrito, { buscaParceiro: "priscila" }),
  ).rejects.toMatchObject({ status: 403 });
  await expect(
    listarContratos(restrito, { ordenacao: "parceiros" }),
  ).rejects.toMatchObject({ status: 403 });
  expect(await listarContratos(restrito, { busca: "ANA" })).toMatchObject({
    total: 1,
    items: [{ id: contrato.id, clientesNomes: ["Ana"], parceirosNomes: [] }],
  });
});

it("05/RN-CTR-016 05/RN-CTR-050 05/RN-CTR-051 05/RN-CTR-052: vincula, preserva processos, confirma remoção e cria pré-processo uma vez", async () => {
  const { ctx, escritorioId, entrada } = await preparar("ct-processo");
  const [tipo] = await db
    .insert(tipoProcesso)
    .values({ escritorioId, codigo: "JUDICIAL", nome: "Judicial" })
    .returning();
  const novo = await salvarContrato(ctx, {
    ...entrada,
    tipoProcessoId: tipo.id,
    ano: 2026,
  });
  const [a, b] = await Promise.all([
    criarPreProcessoDoContrato(ctx, novo.id),
    criarPreProcessoDoContrato(ctx, novo.id),
  ]);
  expect(a.id).toBe(b.id);
  const vinculos = () =>
    db
      .select()
      .from(contratoProcesso)
      .where(
        and(
          eq(contratoProcesso.escritorioId, escritorioId),
          eq(contratoProcesso.contratoId, novo.id),
        ),
      );
  expect(await vinculos()).toMatchObject([
    { processoId: a.id, criadoPor: BigInt(ctx.usuario.id) },
  ]);
  await expect(
    vincularProcessoAoContrato(ctx, novo.id, a.id),
  ).rejects.toMatchObject({ status: 409 });
  await expect(excluirContrato(ctx, novo.id, true)).rejects.toMatchObject({
    status: 409,
  });
  await expect(
    desvincularProcessoDoContrato(ctx, novo.id, a.id, false),
  ).rejects.toMatchObject({ status: 422 });
  await desvincularProcessoDoContrato(ctx, novo.id, a.id, true);
  expect(await vinculos()).toEqual([]);
  expect(
    await db
      .select()
      .from(processo)
      .where(
        and(eq(processo.escritorioId, escritorioId), eq(processo.id, a.id)),
      ),
  ).toHaveLength(1);
  await expect(excluirContrato(ctx, novo.id, false)).rejects.toMatchObject({
    status: 422,
  });
  await excluirContrato(ctx, novo.id, true);
  expect(
    await db
      .select()
      .from(contrato)
      .where(
        and(eq(contrato.escritorioId, escritorioId), eq(contrato.id, novo.id)),
      ),
  ).toEqual([]);
});

it("04/RN-PRC-008 04/RN-PRE-002 04/RN-REQ-002: propaga a classificação completa e lista clientes dos contratos", async () => {
  const { ctx, escritorioId, entrada, clientes } =
    await preparar("ct-classificacao");
  const [tipo] = await db
    .insert(tipoProcesso)
    .values({ escritorioId, codigo: "JUDICIAL", nome: "Judicial" })
    .returning();
  const [areaDoProcesso] = await db
    .insert(area)
    .values({ escritorioId, nome: "Área Fictícia" })
    .returning();
  const [assuntoDoProcesso] = await db
    .insert(assunto)
    .values({
      escritorioId,
      areaId: areaDoProcesso.id,
      nome: "Assunto Fictício",
      descricao: "Texto que o legado sugeria",
    })
    .returning();
  const [envolvimentoDoProcesso] = await db
    .insert(envolvimento)
    .values({ escritorioId, tipoProcessoId: tipo.id, nome: "Requerente" })
    .returning();
  const dados = {
    tipoProcessoId: tipo.id,
    envolvimentoId: envolvimentoDoProcesso.id,
    areaId: areaDoProcesso.id,
    assuntoId: assuntoDoProcesso.id,
  };
  const novo = await salvarContrato(ctx, { ...entrada, ano: 2026 });
  const portas = contratosParaProcessos(ctx);
  const { processo: processoCriado } = await salvarProcesso(
    ctx,
    {
      ...dados,
      descricaoPreProcesso: "Descrição fictícia",
      preProcesso: true,
      contratosIds: [novo.id],
    },
    portas,
  );
  expect(await lerContrato(ctx, novo.id)).toMatchObject(dados);
  await salvarProcesso(ctx, { id: processoCriado.id, ...dados }, portas);
  expect(await lerContrato(ctx, novo.id)).toMatchObject(dados);
  expect(
    await db.transaction((tx) =>
      clientesDoProcesso(tx, escritorioId, processoCriado.id),
    ),
  ).toEqual([clientes[0].id]);
});

it("05/RN-CTR-016 05/RN-FIN-030: cobre pagamento gerado, cancelamento com histórico e financeiro bloqueado", async () => {
  const { ctx, escritorioId, entrada } = await preparar("ct-cancelamento");
  const [opcao] = await db
    .insert(contratoPagamentoOpcao)
    .values({
      escritorioId,
      nome: "Honorários",
      recebeValor: true,
      descricao1: "[valor]",
      descricaon: "[valor]",
    })
    .returning();
  const pagamento = { contratoOpcaoPagamentoId: opcao.id, valor: "100,00" };
  const novo = await salvarContrato(ctx, {
    ...entrada,
    ano: 2026,
    pagamentos: [pagamento],
  });
  const [status] = await db
    .insert(statusContratoPagamento)
    .values({ escritorioId, codigo: "gerado", nome: "Gerado" })
    .returning();
  const [condicao] = await db
    .update(contratoPagamentoParcela)
    .set({ statusContratoPagamentoId: status.id })
    .where(
      and(
        eq(contratoPagamentoParcela.escritorioId, escritorioId),
        eq(contratoPagamentoParcela.contratoId, novo.id),
      ),
    )
    .returning();
  const edicao = { ...entrada, id: novo.id };
  await expect(
    salvarContrato(ctx, { ...edicao, pagamentos: [] }),
  ).rejects.toMatchObject({ status: 409 });
  await expect(
    salvarContrato(ctx, {
      ...edicao,
      pagamentos: [{ ...pagamento, id: condicao.id, valor: "101" }],
    }),
  ).rejects.toMatchObject({ status: 409 });
  await salvarContrato(ctx, {
    ...edicao,
    pagamentos: [
      { ...pagamento, id: condicao.id, descritivo: "Texto revisado" },
    ],
  });
  const cancelado = await excluirContrato(ctx, novo.id, true);
  expect(cancelado).toMatchObject({ id: novo.id, status: "cancelado" });
  expect(() => exigirStatusParaFinanceiro(cancelado?.status ?? null)).toThrow(
    expect.objectContaining({ status: 409 }),
  );
  expect(
    await db
      .select()
      .from(contratoPagamentoParcela)
      .where(
        and(
          eq(contratoPagamentoParcela.escritorioId, escritorioId),
          eq(contratoPagamentoParcela.contratoId, novo.id),
        ),
      ),
  ).toMatchObject([
    { id: condicao.id, valor: "100.00", descritivo: "Texto revisado" },
  ]);
});

it("05/RN-CTR-016: cancela contrato com documento e preserva o arquivo histórico", async () => {
  const { ctx, escritorioId, entrada } = await preparar("ct-doc-historico");
  const novo = await salvarContrato(ctx, { ...entrada, ano: 2026 });
  const [tipo] = await db
    .insert(tipoModeloDocumento)
    .values({ escritorioId, nome: "Minuta" })
    .returning();
  const [modelo] = await db
    .insert(modeloDocumento)
    .values({ escritorioId, nome: "Contrato", tipoModeloDocumentoId: tipo.id })
    .returning();
  const [docx] = await db
    .insert(arquivo)
    .values({
      escritorioId,
      nomeOriginal: "contrato.docx",
      mime: "application/octet-stream",
      tamanho: 1,
      sha256: "ficticio",
      caminho: "teste/contrato.docx",
    })
    .returning();
  const [gerado] = await db
    .insert(contratoDocumento)
    .values({
      escritorioId,
      contratoId: novo.id,
      modeloDocumentoId: modelo.id,
      arquivoDocxId: docx.id,
      dtPreenchimento: ctx.agora,
    })
    .returning();
  expect(await excluirContrato(ctx, novo.id, true)).toMatchObject({
    status: "cancelado",
  });
  expect(
    await db
      .select()
      .from(contratoDocumento)
      .where(
        and(
          eq(contratoDocumento.escritorioId, escritorioId),
          eq(contratoDocumento.id, gerado.id),
        ),
      ),
  ).toMatchObject([{ arquivoDocxId: docx.id }]);
});
