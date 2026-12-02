import {
  categoriaConta,
  conta,
  lancamento,
  pessoa,
  pessoaGrupo,
  pessoaPapelTipo,
  processo,
  requisicaoPagamento,
  requisicaoPagamentoCliente,
  requisicaoPagamentoEtapa3,
  statusRequisicaoPagamento,
  tipoProcesso,
  tipoConta,
  tipoDocumentoFinanceiro,
  tipoPagamento,
  tiposRequisicaoPagamento,
} from "@curciol/db/schema";
import { and, eq, sql } from "drizzle-orm";
import { expect, it, vi } from "vitest";
import {
  criarCliente,
  criarEscritorio,
  criarPessoa,
  garantirUsuarioTeste,
} from "../../db/test/fixtures.ts";
import { dbTeste } from "../../db/test/setup.ts";
import { semearFinanceiro } from "../../db/src/seed/financeiro.ts";
import { recalcularConta } from "../src/financeiro/conta.persistencia.ts";
import {
  gerarLevantamento,
  simularLevantamento,
} from "../src/levantamentos/levantamento.service.ts";
import {
  detalharRequisicao,
  listarRequisicoes,
} from "../src/processos/leitura.service.ts";
import {
  atualizarPorConta,
  calcularMle,
  editarClienteRequisicao,
  excluirPagamentoRequisicao,
  motivoDaQuitacao,
  salvarRequisicao,
  type DependenciasRequisicao,
} from "../src/processos/requisicao.service.ts";

it("06/RN-FIN-090: uma baixa de conta a receber reavalia a requisição na mesma transação", async () => {
  const { ctx, entrada, escritorioId, incidente, deps, quitado } =
    await preparar("req-baixa");
  const {
    requisicao,
    clientes: [credor],
  } = await salvarRequisicao(ctx, entrada, deps);
  const {
    pagamentos: [pagamento],
  } = await editarClienteRequisicao(
    ctx,
    requisicao.id,
    credor.id,
    {
      pagamento: {
        processoFilhoId: incidente.id,
        dataDeposito: "2026-11-21",
        valorMle: "100.00",
      },
    },
    deps,
  );
  await dbTeste.transaction((tx) => semearFinanceiro(tx, escritorioId));
  const [receber] = await dbTeste
    .select()
    .from(tipoConta)
    .where(
      and(
        eq(tipoConta.escritorioId, escritorioId),
        eq(tipoConta.codigo, "receber"),
      ),
    );
  const [categoria] = await dbTeste
    .select()
    .from(categoriaConta)
    .where(
      and(
        eq(categoriaConta.escritorioId, escritorioId),
        eq(categoriaConta.tipoContaId, receber.id),
      ),
    )
    .limit(1);
  const [documento] = await dbTeste
    .select()
    .from(tipoDocumentoFinanceiro)
    .where(
      and(
        eq(tipoDocumentoFinanceiro.escritorioId, escritorioId),
        eq(tipoDocumentoFinanceiro.tipoContaId, receber.id),
      ),
    )
    .limit(1);
  const [forma] = await dbTeste
    .select()
    .from(tipoPagamento)
    .where(eq(tipoPagamento.escritorioId, escritorioId))
    .limit(1);
  const [receita] = await dbTeste
    .insert(conta)
    .values({
      escritorioId,
      pessoaId: credor.pessoaId,
      categoriaContaId: categoria.id,
      tipoContaId: receber.id,
      tipoDocumentoFinanceiroId: documento.id,
      descricao: "Recebimento fictício",
      dataEmissao: "2026-11-21",
      totalConta: "100.00",
      requisicaoPagamentoId: requisicao.id,
    })
    .returning();
  await dbTeste.insert(lancamento).values({
    escritorioId,
    contaId: receita.id,
    tipoPagamentoId: forma.id,
    dtVencimento: "2026-11-22",
    dtPagamento: "2026-11-22",
    valor: "100.00",
    valorTotal: "100.00",
  });
  const contexto = {
    ...ctx,
    financeiroRequisicao: {
      conferirFinanceiro: async (
        tx: Parameters<DependenciasRequisicao["conferirFinanceiro"]>[0],
        esc: bigint,
        ids: bigint[],
      ) => {
        if (!ids.includes(pagamento.id)) return [];
        const [atual] = await tx
          .select()
          .from(conta)
          .where(and(eq(conta.escritorioId, esc), eq(conta.id, receita.id)));
        return atual
          ? [{ pagamentoId: pagamento.id, contaQuitada: atual.quitada }]
          : [];
      },
    },
  };
  await dbTeste.transaction((tx) => recalcularConta(tx, contexto, receita));
  const [atual] = await dbTeste
    .select()
    .from(requisicaoPagamentoCliente)
    .where(
      and(
        eq(requisicaoPagamentoCliente.escritorioId, escritorioId),
        eq(requisicaoPagamentoCliente.id, credor.id),
      ),
    );
  expect(atual.statusRequisicaoPagamentoId).toBe(quitado.id);
});

async function preparar(codigo: string) {
  const { id: escritorioId } = await criarEscritorio(dbTeste, { codigo });
  await garantirUsuarioTeste(dbTeste, 31);
  const ctx = {
    db: dbTeste,
    escritorioId: Number(escritorioId),
    agora: new Date("2026-11-23T15:00:00Z"),
    requestId: codigo,
    usuario: { id: 31, nome: "Operador", isAdmin: true, isSocio: false },
    permissoes: new Set<string>(),
  };
  const cliente = await criarCliente(dbTeste, escritorioId);
  const devedor = await criarPessoa(dbTeste, escritorioId, {
    nome: "Devedor fictício",
  });
  const [papel] = await dbTeste
    .insert(pessoaPapelTipo)
    .values({ escritorioId, codigo: "contraparte", nome: "Parte contrária" })
    .returning();
  await dbTeste
    .insert(pessoaGrupo)
    .values({ escritorioId, pessoaId: devedor.id, grupoId: papel.id });
  const [judicial] = await dbTeste
    .insert(tipoProcesso)
    .values({ escritorioId, codigo: "JUDICIAL", nome: "Judicial" })
    .returning();
  const [principal, incidente] = await dbTeste
    .insert(processo)
    .values([
      { escritorioId, tipoProcessoId: judicial.id, numeroCnjNumero: "2026.1" },
      {
        escritorioId,
        tipoProcessoId: judicial.id,
        numeroCnjNumero: "2026.1/01",
      },
    ])
    .returning();
  const [rpv, mle] = await dbTeste
    .insert(tiposRequisicaoPagamento)
    .values([
      { escritorioId, codigo: "RPV", nome: "RPV" },
      { escritorioId, codigo: "MLE", nome: "MLE" },
    ])
    .returning();
  const [cadastrado, quitado] = await dbTeste
    .insert(statusRequisicaoPagamento)
    .values([
      { escritorioId, codigo: "CADASTRADO", nome: "Cadastrada" },
      { escritorioId, codigo: "QUITADO", nome: "Quitada" },
    ])
    .returning();
  const finance = new Map<bigint, boolean>();
  const deps = {
    clientesDoProcesso: vi.fn<DependenciasRequisicao["clientesDoProcesso"]>(
      async (_tx, esc, id) =>
        esc === escritorioId && id === principal.id ? [cliente.id] : [],
    ),
    conferirFinanceiro: vi.fn<DependenciasRequisicao["conferirFinanceiro"]>(
      async (_tx, _esc, ids) =>
        ids.flatMap((id) =>
          finance.has(id)
            ? [{ pagamentoId: id, contaQuitada: finance.get(id)! }]
            : [],
        ),
    ),
  } satisfies DependenciasRequisicao;
  const entrada = {
    processoId: principal.id,
    tipoId: rpv.id,
    clientes: [
      {
        pessoaId: cliente.id,
        entidadeDevedoraId: devedor.id,
        contaIndicadaMle: "Conta fictícia",
        dataRequerimento: "2026-11-20",
        dataBase: "2026-11-21",
        valor: "8.624,50",
      },
    ],
  };
  return {
    ctx,
    escritorioId,
    cliente,
    principal,
    incidente,
    entrada,
    mle,
    cadastrado,
    quitado,
    deps,
    finance,
  };
}

it("04/RN-REQ-001 04/RN-REQ-002 04/RN-REQ-003 04/RN-REQ-004: valida o cadastro e cria a primeira etapa MLE com a data base", async () => {
  const {
    ctx,
    escritorioId,
    entrada,
    incidente,
    mle,
    cadastrado,
    principal,
    deps,
  } = await preparar("req-cadastro");
  await expect(
    salvarRequisicao(ctx, { ...entrada, processoId: incidente.id }, deps),
  ).rejects.toMatchObject({ status: 422 });
  await expect(
    salvarRequisicao(ctx, { ...entrada, clientes: [] }, deps),
  ).rejects.toMatchObject({ status: 422 });
  await expect(
    salvarRequisicao(
      ctx,
      {
        ...entrada,
        clientes: [
          {
            ...entrada.clientes[0],
            entidadeDevedoraId: entrada.clientes[0].pessoaId,
          },
        ],
      },
      deps,
    ),
  ).rejects.toThrow(/Parte Contrária/u);
  const nova = await salvarRequisicao(
    ctx,
    { ...entrada, tipoId: mle.id },
    deps,
  );
  expect(nova.clientes[0]).toMatchObject({
    statusRequisicaoPagamentoId: cadastrado.id,
    valor: "8624.50",
  });
  expect(
    await dbTeste
      .select()
      .from(requisicaoPagamentoEtapa3)
      .where(eq(requisicaoPagamentoEtapa3.escritorioId, escritorioId)),
  ).toMatchObject([
    {
      processoFilhoId: principal.id,
      numeroCiclo: 1,
      dataPedidoMle: "2026-11-20",
      dataDeposito: "2026-11-21",
      valorMle: "8624.50",
      possuiSaldo: false,
    },
  ]);
});

it("04/RN-REQ-005 04/RN-REQ-006 04/RN-REQ-007: atualiza campos informados e exige ação explícita para outro pagamento", async () => {
  const { ctx, escritorioId, entrada, cliente, incidente, deps } =
    await preparar("req-edicao");
  const {
    requisicao,
    clientes: [credor],
  } = await salvarRequisicao(ctx, entrada, deps);
  const outro = await preparar("req-outro");
  await expect(
    editarClienteRequisicao(
      outro.ctx,
      requisicao.id,
      credor.id,
      {},
      outro.deps,
    ),
  ).rejects.toMatchObject({ status: 404 });
  const resultado = await editarClienteRequisicao(
    ctx,
    requisicao.id,
    credor.id,
    {
      nascimentoAbertura: "1990-03-20",
      expedicao: {
        processoFilhoId: incidente.id,
        protocoloDepreNumero: "DEPRE-2026/11",
        protocoloDepreData: "2026-11-22",
      },
      pagamento: {
        processoFilhoId: incidente.id,
        dataDeposito: "2026-11-21",
        valorBrutoDepositado: "10000",
        descontoPrevidenciario: "1100",
        descontoIrrf: "275,50",
        possuiSaldo: true,
        saldoBruto: "200",
      },
    },
    deps,
  );
  expect(resultado.expedicao).toMatchObject({
    protocoloDepreNumero: "DEPRE-2026/11",
    protocoloDepreData: "2026-11-22",
  });
  expect(resultado.pagamentos).toMatchObject([
    { numeroCiclo: 1, valorMle: "8624.50", saldoBruto: "200.00" },
  ]);
  const [p] = await dbTeste
    .select()
    .from(pessoa)
    .where(
      and(eq(pessoa.escritorioId, escritorioId), eq(pessoa.id, cliente.id)),
    );
  expect(p.dtNascimentoAbertura).toBe("1990-03-20");
  const seguinte = {
    processoFilhoId: incidente.id,
    possuiSaldo: true,
    dataBaseSaldo: "2026-11-20",
  };
  expect(
    (
      await editarClienteRequisicao(
        ctx,
        requisicao.id,
        credor.id,
        { pagamento: seguinte },
        deps,
      )
    ).pagamentos,
  ).toHaveLength(1);
  expect(
    (
      await editarClienteRequisicao(
        ctx,
        requisicao.id,
        credor.id,
        { pagamento: { ...seguinte, novo: true } },
        deps,
      )
    ).pagamentos,
  ).toMatchObject([
    { numeroCiclo: 1 },
    {
      numeroCiclo: 2,
      possuiSaldo: false,
      saldoBruto: null,
      dataBaseSaldo: null,
    },
  ]);
});

it("13/RN-ARQ-001: preserva a leitura da requisição histórica e limita as operações à requisição ativa nos serviços", async () => {
  const { ctx, escritorioId, entrada, mle, deps } =
    await preparar("req-historica");
  const cadastro = { ...entrada, tipoId: mle.id };
  const {
    requisicao,
    clientes: [credor],
  } = await salvarRequisicao(ctx, cadastro, deps);
  await dbTeste.execute(sql`
    update ${requisicaoPagamento} set historica = true
    where escritorio_id = ${escritorioId} and id = ${requisicao.id}
  `);
  const ficha = await detalharRequisicao(ctx, requisicao.id, deps, credor.id);
  const pagamento = ficha.pagamentos![0];
  expect(ficha.requisicao).toMatchObject({
    id: requisicao.id,
    historica: true,
  });
  expect(
    (await listarRequisicoes(ctx, { page: 1, pageSize: 10 })).itens[0],
  ).toMatchObject({
    requisicaoId: requisicao.id,
    historica: true,
  });
  const bloqueio = { status: 409, codigo: "requisicao_em_conflito" };
  await expect(
    salvarRequisicao(ctx, { ...cadastro, id: requisicao.id }, deps),
  ).rejects.toMatchObject(bloqueio);
  await expect(
    editarClienteRequisicao(ctx, requisicao.id, credor.id, {}, deps),
  ).rejects.toMatchObject(bloqueio);
  await expect(
    excluirPagamentoRequisicao(
      ctx,
      requisicao.id,
      credor.id,
      pagamento.id,
      deps,
    ),
  ).rejects.toMatchObject(bloqueio);
  const simulacao = {
    beneficiarioCreditoId: 1n,
    dataLevantamento: "2026-11-23",
    valorLevantado: "100.00",
    pctNf: "0",
  };
  await expect(
    simularLevantamento(ctx, pagamento.id, simulacao),
  ).rejects.toMatchObject(bloqueio);
  await expect(
    gerarLevantamento(ctx, pagamento.id, {
      ...simulacao,
      contaCaixaId: 1n,
      compensado: false,
      categoriaContaId: 1n,
      tipoDocumentoFinanceiroId: 1n,
      tipoPagamentoId: 1n,
    }),
  ).rejects.toMatchObject(bloqueio);
  const ativa = await salvarRequisicao(ctx, cadastro, deps);
  expect(ativa.requisicao).toMatchObject({ historica: false });
  await expect(salvarRequisicao(ctx, cadastro, deps)).rejects.toMatchObject(
    bloqueio,
  );
});

it("04/RN-REQ-008: calcula centavos, preserva desconto legado e valida os limites", () => {
  expect(
    calcularMle({
      valorBrutoDepositado: "10.000,00",
      descontoPrevidenciario: "1.100,00",
      descontoIrrf: "275,50",
    }),
  ).toMatchObject({
    valorMle: "8624.50",
    descontoPrevidenciario: "1100.00",
    descontoIrrf: "275.50",
    descontoAssistencial: null,
  });
  expect(
    calcularMle(
      { valorBrutoDepositado: "100" },
      { valorBrutoDepositado: "100.00", valorMle: "90.00" },
    ),
  ).toMatchObject({ valorMle: "90.00" });
  expect(() => calcularMle({ descontoIrrf: "1" })).toThrow(
    /Informe o valor bruto/u,
  );
  expect(() =>
    calcularMle({ valorBrutoDepositado: "100", descontoIrrf: "101" }),
  ).toThrow(/passar do valor bruto/u);
  expect(() =>
    calcularMle({ valorBrutoDepositado: "100", descontoIrrf: "-1" }),
  ).toThrow(/negativo/u);
});

it("04/RN-REQ-009 06/RN-FIN-090 06/RN-FIN-091 13/RN-ARQ-003: quita, restaura status e impede excluir depósito com financeiro", async () => {
  const {
    ctx,
    escritorioId,
    entrada,
    incidente,
    quitado,
    cadastrado,
    deps,
    finance,
  } = await preparar("req-quitacao");
  const {
    requisicao,
    clientes: [credor],
  } = await salvarRequisicao(ctx, entrada, deps);
  await expect(
    editarClienteRequisicao(
      ctx,
      requisicao.id,
      credor.id,
      { statusId: quitado.id },
      deps,
    ),
  ).rejects.toThrow("Nenhum pagamento lançado.");
  const {
    pagamentos: [pagamento],
  } = await editarClienteRequisicao(
    ctx,
    requisicao.id,
    credor.id,
    {
      pagamento: {
        processoFilhoId: incidente.id,
        dataDeposito: "2026-11-21",
        valorMle: "10.00",
      },
    },
    deps,
  );
  const ler = async () =>
    (
      await dbTeste
        .select()
        .from(requisicaoPagamentoCliente)
        .where(
          and(
            eq(requisicaoPagamentoCliente.escritorioId, escritorioId),
            eq(requisicaoPagamentoCliente.id, credor.id),
          ),
        )
    )[0];
  const conta = {
    requisicaoPagamentoId: requisicao.id,
    pessoaId: credor.pessoaId,
    tipo: "receber" as const,
  };
  const motivo = async () =>
    dbTeste.transaction(async (tx) => motivoDaQuitacao(tx, await ler(), deps));
  expect(await motivo()).toBe("Gere o financeiro de todos os pagamentos.");
  finance.set(pagamento.id, false);
  expect(await motivo()).toBe(
    "Quite a conta a receber de todos os pagamentos.",
  );
  finance.clear();
  await editarClienteRequisicao(
    ctx,
    requisicao.id,
    credor.id,
    {
      pagamento: { id: pagamento.id, possuiSaldo: true, saldoBruto: "1.00" },
    },
    deps,
  );
  expect(await motivo()).toBe("Ainda há saldo remanescente a receber.");
  await editarClienteRequisicao(
    ctx,
    requisicao.id,
    credor.id,
    {
      pagamento: { id: pagamento.id, possuiSaldo: false },
    },
    deps,
  );
  finance.set(pagamento.id, true);
  await dbTeste.transaction((tx) => atualizarPorConta(tx, ctx, conta, deps));
  expect(await ler()).toMatchObject({
    statusRequisicaoPagamentoId: quitado.id,
    statusAntesQuitadoId: cadastrado.id,
  });
  await expect(
    excluirPagamentoRequisicao(
      ctx,
      requisicao.id,
      credor.id,
      pagamento.id,
      deps,
    ),
  ).rejects.toMatchObject({ status: 409 });
  finance.set(pagamento.id, false);
  await dbTeste.transaction((tx) => atualizarPorConta(tx, ctx, conta, deps));
  expect(await ler()).toMatchObject({
    statusRequisicaoPagamentoId: cadastrado.id,
    statusAntesQuitadoId: null,
  });
  finance.clear();
  await excluirPagamentoRequisicao(
    ctx,
    requisicao.id,
    credor.id,
    pagamento.id,
    deps,
  );
  expect(
    await dbTeste
      .select()
      .from(requisicaoPagamentoEtapa3)
      .where(eq(requisicaoPagamentoEtapa3.escritorioId, escritorioId)),
  ).toHaveLength(0);
});
