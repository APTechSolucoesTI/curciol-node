import {
  beneficiarioCredito,
  conta,
  contaCaixa,
  contratoConfig,
  contratoPagamentoOpcao,
  contratoPagamentoParcela,
  contratoPessoa,
  contratoProcesso,
  contratoRepasse,
  extrato,
  lancamentoProfissional,
  levantamentoFinanceiro,
  levantamentoContaCliente,
  levantamentoFinanceiroRepasse,
  processo,
  processoVinculo,
  repasseColaborador,
  requisicaoPagamento,
  requisicaoPagamentoCliente,
  requisicaoPagamentoEtapa3,
  statusRequisicaoPagamento,
  tipoProcesso,
  tiposRequisicaoPagamento,
  unidadeIndexador,
} from "@curciol/db/schema";
import { and, eq, sql } from "drizzle-orm";
import { expect, it, vi } from "vitest";
import { criarContratoTeste, criarPessoa } from "../../db/test/fixtures.ts";
import { dbTeste as db } from "../../db/test/setup.ts";
import { alterarVencimentoParcela } from "../src/financeiro/conta.service.ts";
import {
  travarConta,
  type TransacaoFinanceira,
} from "../src/financeiro/conta.persistencia.ts";
import { travarCaixas } from "../src/financeiro/conta-caixa.service.ts";
import {
  desquitarParcela,
  quitarParcela,
  quitarParcelaParcial,
} from "../src/financeiro/quitacao.service.ts";
import {
  excluirPagamentoRequisicao,
  editarClienteRequisicao,
} from "../src/processos/requisicao.service.ts";
import {
  conferirFinanceiroLevantamento,
  lerContextoLevantamento,
  desquitarLevantamento,
  desfazerLevantamento,
  gerarLevantamento,
  simularLevantamento,
} from "../src/levantamentos/levantamento.service.ts";
import { salvarParceria } from "../src/levantamentos/parceria.service.ts";
import {
  dadosPrestacaoContas,
  gerarPrestacaoContas,
} from "../src/levantamentos/prestacao-contas.service.ts";
import { fixture, parcelas } from "./financeiro-fixtures.ts";

async function preparar(codigo: string) {
  const base = await fixture(codigo);
  const { escritorioId, ctx, cliente, principal } = base;
  await db
    .update(contaCaixa)
    .set({ dtInicial: "2020-01-01" })
    .where(
      and(
        eq(contaCaixa.escritorioId, escritorioId),
        eq(contaCaixa.id, principal.id),
      ),
    );
  const [tipo] = await db
    .insert(tipoProcesso)
    .values({
      escritorioId,
      codigo: "JUDICIAL",
      nome: "Judicial",
    })
    .returning();
  const [acao] = await db
    .insert(processo)
    .values({
      escritorioId,
      tipoProcessoId: tipo.id,
      numeroOutro: "Processo 123",
    })
    .returning();
  const [tipoReq] = await db
    .insert(tiposRequisicaoPagamento)
    .values({
      escritorioId,
      codigo: "RPV",
      nome: "RPV",
    })
    .returning();
  const [depositado, quitado] = await db
    .insert(statusRequisicaoPagamento)
    .values([
      { escritorioId, codigo: "DEPOSITADO", nome: "Depositado" },
      { escritorioId, codigo: "QUITADO", nome: "Quitado" },
    ])
    .returning();
  const [req] = await db
    .insert(requisicaoPagamento)
    .values({
      escritorioId,
      processoId: acao.id,
      tiposRequisicaoPagamentoId: tipoReq.id,
    })
    .returning();
  const devedor = await criarPessoa(db, escritorioId, {
    nome: "Devedor Exemplo",
  });
  const [credor] = await db
    .insert(requisicaoPagamentoCliente)
    .values({
      escritorioId,
      pessoaId: cliente.id,
      entidadeDevedoraId: devedor.id,
      requisicaoPagamentoId: req.id,
      statusRequisicaoPagamentoId: depositado.id,
    })
    .returning();
  const [pagamento] = await db
    .insert(requisicaoPagamentoEtapa3)
    .values({
      escritorioId,
      requisicaoPagamentoClienteId: credor.id,
      processoFilhoId: acao.id,
      dataDeposito: "2026-01-10",
      valorBrutoDepositado: "13195.26",
      valorMle: "11479.87",
    })
    .returning();
  const contrato = await criarContratoTeste(db, escritorioId);
  await db
    .insert(contratoPessoa)
    .values({ escritorioId, contratoId: contrato.id, clienteId: cliente.id });
  await db
    .insert(contratoProcesso)
    .values({ escritorioId, contratoId: contrato.id, processoId: acao.id });
  const pessoas = await Promise.all(
    Array.from({ length: 5 }, (_, i) =>
      criarPessoa(db, escritorioId, { nome: `Participante ${i + 1}` }),
    ),
  );
  await db.insert(contratoConfig).values({
    escritorioId,
    clausulaPagamento: 1,
    pessoaEscritorioId: pessoas[0].id,
  });
  const parceria = await salvarParceria(ctx, {
    nome: "Parceria de teste",
    tipo: "FIXA",
    participantes: pessoas.map((pessoa, i) => ({
      pessoaId: pessoa.id,
      percentual: "20",
      recebeResiduo: i === 0,
    })),
  });
  const [misto, honorarios, somenteCliente] = await db
    .insert(beneficiarioCredito)
    .values([
      { escritorioId, nome: "Misto", regra: "CLIENTE_E_HONORARIOS" },
      { escritorioId, nome: "Sucumbência", regra: "SOMENTE_HONORARIOS" },
      { escritorioId, nome: "Cliente", regra: "SOMENTE_CLIENTE" },
    ])
    .returning();
  const entrada = {
    contratoId: contrato.id,
    parceriaId: parceria.id,
    beneficiarioCreditoId: misto.id,
    valorLevantado: "12019.57",
    dataLevantamento: "2026-02-10",
    pctHonorarios: "20",
    pctNf: "16",
    contaCaixaId: principal.id,
    compensado: true,
    categoriaContaId: base.dados.categoriaContaId,
    tipoDocumentoFinanceiroId: base.dados.tipoDocumentoFinanceiroId,
    tipoPagamentoId: base.boleto.id,
    clienteVencimento: "2026-02-15",
    clienteCategoriaContaId: base.categoriaPagar.id,
    clienteTipoDocumentoFinanceiroId: base.documentoPagar.id,
  };
  return {
    ...base,
    pagamento,
    credor,
    entrada,
    devedor,
    quitado,
    depositado,
    honorarios,
    somenteCliente,
    pessoas,
    acao,
  };
}

async function esperarConcorrente(tx: TransacaoFinanceira) {
  const [conexao] = await tx.execute<{ pid: number }>(
    sql`select pg_backend_pid() as pid`,
  );
  await vi.waitFor(
    async () => {
      const [espera] = await db.execute<{ bloqueada: boolean }>(sql`
      select exists (
        select 1 from pg_stat_activity
        where ${conexao.pid} = any(pg_blocking_pids(pid))
      ) as bloqueada
    `);
      expect(espera.bloqueada).toBe(true);
    },
    { timeout: 3000 },
  );
}

it.each(["desfazer", "gerar"] as const)(
  "07/RN-LEV-030 07/RN-LEV-040: quitação concorrente com %s preserva as contas e a requisição",
  async (acao) => {
    const {
      ctx,
      credor,
      pagamento,
      principal,
      escritorioId,
      entrada,
      dadosBaixa,
    } = await preparar("lev-concorrente-" + acao);
    const ficha = await gerarLevantamento(ctx, pagamento.id, entrada);
    await desquitarLevantamento(
      ctx,
      pagamento.id,
      "Reabrir para nova quitação",
    );
    const contaId = ficha.contaReceberId!;
    const [parcela] = await parcelas(escritorioId, contaId);
    const [segundo] = await db
      .insert(requisicaoPagamentoEtapa3)
      .values({
        escritorioId,
        requisicaoPagamentoClienteId: credor.id,
        processoFilhoId: pagamento.processoFilhoId,
        dataDeposito: "2026-01-11",
        valorBrutoDepositado: pagamento.valorBrutoDepositado,
        valorMle: pagamento.valorMle,
      })
      .returning();
    let concorrente: Promise<unknown> | undefined;
    const [quitacao] = await Promise.allSettled([
      db.transaction(async (tx) => {
        if (acao === "desfazer") {
          await travarConta(tx, escritorioId, contaId);
          concorrente = desfazerLevantamento(ctx, pagamento.id);
        } else {
          await travarCaixas(tx, escritorioId, [principal.id]);
          concorrente = gerarLevantamento(ctx, segundo.id, entrada);
        }
        void concorrente.catch(() => {});
        await esperarConcorrente(tx);
        return quitarParcela(
          ctx,
          contaId,
          parcela.id,
          {
            ...dadosBaixa,
            contaCaixaId: principal.id,
          },
          tx,
        );
      }),
    ]);
    const [resultado] = await Promise.allSettled([concorrente]);
    expect(quitacao).toMatchObject({
      status: "fulfilled",
      value: { conta: { quitada: true } },
    });
    if (acao === "desfazer") {
      expect(resultado).toMatchObject({
        status: "rejected",
        reason: { status: 409 },
      });
    } else {
      expect(resultado).toMatchObject({ status: "fulfilled" });
    }
    expect(
      await db
        .select()
        .from(levantamentoFinanceiro)
        .where(eq(levantamentoFinanceiro.escritorioId, escritorioId)),
    ).toHaveLength(acao === "desfazer" ? 1 : 2);
  },
  12_000,
);

it("07/RN-LEV-020 07/RN-LEV-030: gera uma única ficha, as parcelas e o saldo numa transação", async () => {
  const {
    ctx,
    escritorioId,
    pagamento,
    entrada,
    devedor,
    cliente,
    credor,
    quitado,
    principal,
  } = await preparar("lev-gera");
  const previsao = await simularLevantamento(ctx, pagamento.id, entrada);
  expect(previsao).toMatchObject({
    aa: "2763.12",
    z: "9256.45",
    ad: "2321.02",
  });
  expect(
    await db.select().from(conta).where(eq(conta.escritorioId, escritorioId)),
  ).toEqual([]);
  const resultados = await Promise.allSettled([
    gerarLevantamento(ctx, pagamento.id, entrada),
    gerarLevantamento(ctx, pagamento.id, entrada),
  ]);
  const sucesso = resultados.find(
    (resultado) => resultado.status === "fulfilled",
  );
  expect(sucesso).toBeDefined();
  expect(
    resultados.find((resultado) => resultado.status === "rejected"),
  ).toMatchObject({
    reason: { status: 409, message: expect.stringMatching(/já existe/i) },
  });
  const ficha = sucesso!.value;
  const contas = await db
    .select()
    .from(conta)
    .where(eq(conta.escritorioId, escritorioId));
  expect(contas.find(({ id }) => id === ficha.contaReceberId)).toMatchObject({
    pessoaId: devedor.id,
    totalConta: "12019.57",
    quitada: true,
  });
  expect(contas.find(({ id }) => id === ficha.contaPagarId)).toMatchObject({
    pessoaId: cliente.id,
    totalConta: "9256.45",
    quitada: false,
    contaOrigemId: ficha.contaReceberId,
  });
  const [recebida] = await parcelas(escritorioId, ficha.contaReceberId!);
  const [pagar] = await parcelas(escritorioId, ficha.contaPagarId!);
  expect(recebida).toMatchObject({
    extratoId: ficha.extratoId,
    dtPagamento: "2026-02-10",
    saldo: "0.00",
  });
  expect(pagar).toMatchObject({
    dtVencimento: "2026-02-15",
    dtPagamento: null,
  });
  const rateios = await db
    .select()
    .from(lancamentoProfissional)
    .where(
      and(
        eq(lancamentoProfissional.escritorioId, escritorioId),
        eq(lancamentoProfissional.lancamentoId, recebida.id),
      ),
    )
    .orderBy(lancamentoProfissional.id);
  expect(rateios.map(({ valor }) => valor)).toEqual([
    "464.22",
    "464.20",
    "464.20",
    "464.20",
    "464.20",
  ]);
  const r = repasseColaborador;
  const aPagar = await db
    .select({ valor: r.valor })
    .from(r)
    .where(
      and(
        eq(r.escritorioId, escritorioId),
        eq(r.levantamentoFinanceiroId, ficha.id),
      ),
    )
    .orderBy(r.id);
  expect(aPagar.map(({ valor }) => valor)).toEqual([
    "464.20",
    "464.20",
    "464.20",
    "464.20",
  ]);
  const t = levantamentoFinanceiroRepasse;
  expect(
    (
      await db
        .select()
        .from(t)
        .where(
          and(
            eq(t.escritorioId, escritorioId),
            eq(t.levantamentoFinanceiroId, ficha.id),
          ),
        )
        .orderBy(t.ordem)
    ).map(({ ordem }) => ordem),
  ).toEqual([1, 2, 3, 4, 5]);
  const [caixa] = await db
    .select()
    .from(contaCaixa)
    .where(
      and(
        eq(contaCaixa.escritorioId, escritorioId),
        eq(contaCaixa.id, principal.id),
      ),
    );
  expect(caixa.saldo).toBe("12019.57");
  const [status] = await db
    .select()
    .from(requisicaoPagamentoCliente)
    .where(
      and(
        eq(requisicaoPagamentoCliente.escritorioId, escritorioId),
        eq(requisicaoPagamentoCliente.id, credor.id),
      ),
    );
  expect(status.statusRequisicaoPagamentoId).toBe(quitado.id);
});

it("07/RN-LEV-038 07/RN-LEV-040: desquitar e desfazer restaura o saldo e libera nova geração", async () => {
  const {
    ctx,
    escritorioId,
    pagamento,
    entrada,
    principal,
    credor,
    depositado,
  } = await preparar("lev-desfaz");
  const ficha = await gerarLevantamento(ctx, pagamento.id, entrada);
  await expect(desfazerLevantamento(ctx, pagamento.id)).rejects.toMatchObject({
    status: 409,
    message: expect.stringMatching(/desquite/i),
  });
  await desquitarLevantamento(ctx, pagamento.id, "Estorno de teste");
  await desfazerLevantamento(ctx, pagamento.id);
  expect(
    await db
      .select()
      .from(levantamentoFinanceiro)
      .where(eq(levantamentoFinanceiro.escritorioId, escritorioId)),
  ).toEqual([]);
  expect(
    await db.select().from(conta).where(eq(conta.escritorioId, escritorioId)),
  ).toEqual([]);
  const [caixa] = await db
    .select()
    .from(contaCaixa)
    .where(
      and(
        eq(contaCaixa.escritorioId, escritorioId),
        eq(contaCaixa.id, principal.id),
      ),
    );
  expect(caixa.saldo).toBe("0.00");
  const [movimento] = await db
    .select()
    .from(extrato)
    .where(
      and(
        eq(extrato.escritorioId, escritorioId),
        eq(extrato.id, ficha.extratoId!),
      ),
    );
  expect(movimento.canceladoEm).not.toBeNull();
  const [status] = await db
    .select()
    .from(requisicaoPagamentoCliente)
    .where(
      and(
        eq(requisicaoPagamentoCliente.escritorioId, escritorioId),
        eq(requisicaoPagamentoCliente.id, credor.id),
      ),
    );
  expect(status.statusRequisicaoPagamentoId).toBe(depositado.id);
  await expect(
    gerarLevantamento(ctx, pagamento.id, entrada),
  ).resolves.toMatchObject({ ad: "2321.02" });
});

it.each([
  [{ contratoId: 2000000000n }, /contrato inválido/i],
  [{ categoriaContaId: 2000000000n }, /categoria/i],
  [{ tipoDocumentoFinanceiroId: 2000000000n }, /documento/i],
  [{ clienteVencimento: "2026-13-45" }, /vencimento/i],
  [{ contaCaixaId: -1n }, /conta-caixa/i],
])(
  "07/RN-LEV-030: reverte da transação quando o cadastro é inválido",
  async (mudancas, erro) => {
    const { ctx, escritorioId, pagamento, entrada } =
      await preparar("lev-invalido");
    await expect(
      gerarLevantamento(ctx, pagamento.id, { ...entrada, ...mudancas }),
    ).rejects.toThrow(erro);
    expect(
      await db.select().from(conta).where(eq(conta.escritorioId, escritorioId)),
    ).toEqual([]);
    expect(
      await db
        .select()
        .from(extrato)
        .where(eq(extrato.escritorioId, escritorioId)),
    ).toEqual([]);
  },
);

it("07/RN-LEV-037: protege os dados conciliados e aceita editar um campo livre", async () => {
  const { ctx, pagamento, entrada, credor } = await preparar("lev-alterar");
  await gerarLevantamento(ctx, pagamento.id, entrada);
  const deps = { conferirFinanceiro: conferirFinanceiroLevantamento };
  const editar = (
    mudancas: Parameters<typeof editarClienteRequisicao>[3]["pagamento"],
  ) =>
    editarClienteRequisicao(
      ctx,
      credor.requisicaoPagamentoId,
      credor.id,
      {
        pagamento: { id: pagamento.id, ...mudancas },
      },
      deps,
    );
  await expect(
    editar({ contaIndicadaMle: "Conta de teste" }),
  ).resolves.toMatchObject({
    pagamentos: [
      expect.objectContaining({ contaIndicadaMle: "Conta de teste" }),
    ],
  });
  await expect(
    editar({
      dataDeposito: "2026-01-10 00:00:00",
      valorBrutoDepositado: "13195.260",
      valorMle: "11479,874",
    }),
  ).resolves.toMatchObject({
    pagamentos: [expect.objectContaining({ valorMle: "11479.87" })],
  });
  for (const mudancas of [
    { dataDeposito: "2026-01-11" },
    { valorBrutoDepositado: "13195.27" },
    { valorMle: "1" },
    { descontoIrrf: "1" },
  ])
    await expect(editar(mudancas)).rejects.toMatchObject({ status: 409 });
  await expect(
    excluirPagamentoRequisicao(
      ctx,
      credor.requisicaoPagamentoId,
      credor.id,
      pagamento.id,
      deps,
    ),
  ).rejects.toMatchObject({ status: 409 });
});

it("07/RN-LEV-021 07/RN-LEV-022 07/RN-LEV-023: sugere contrato, honorários e parceria a partir dos vínculos locais", async () => {
  const {
    ctx,
    escritorioId,
    entrada,
    pagamento,
    acao,
    cliente,
    devedor,
    pessoas,
  } = await preparar("lev-contexto");
  const [filho] = await db
    .insert(processo)
    .values({
      escritorioId,
      tipoProcessoId: acao.tipoProcessoId,
      numeroOutro: "Incidente",
    })
    .returning();
  await db.insert(processoVinculo).values({
    escritorioId,
    processoPrincipalId: acao.id,
    processoIncidenteId: filho.id,
  });
  await db
    .update(requisicaoPagamentoEtapa3)
    .set({ processoFilhoId: filho.id })
    .where(
      and(
        eq(requisicaoPagamentoEtapa3.escritorioId, escritorioId),
        eq(requisicaoPagamentoEtapa3.id, pagamento.id),
      ),
    );
  const alheio = await criarContratoTeste(db, escritorioId, {
    numero: "0000002/2026",
  });
  await db
    .insert(contratoProcesso)
    .values({ escritorioId, contratoId: alheio.id, processoId: filho.id });
  await db
    .insert(contratoPessoa)
    .values({ escritorioId, contratoId: alheio.id, clienteId: devedor.id });
  const [opcao] = await db
    .insert(contratoPagamentoOpcao)
    .values({
      escritorioId,
      nome: "Honorários finais – Com Indexador",
      recebeIndexador: true,
      descricao1: "Honorários",
      descricaon: "Honorários",
    })
    .returning();
  const [percentual, vezes] = await db
    .insert(unidadeIndexador)
    .values([
      { escritorioId, nome: "Percentual", simbolo: "%" },
      { escritorioId, nome: "Multiplicador", simbolo: "x" },
    ])
    .returning();
  const [condicao] = await db
    .insert(contratoPagamentoParcela)
    .values({
      escritorioId,
      contratoId: entrada.contratoId,
      contratoOpcaoPagamentoId: opcao.id,
      unidadeIndexadorId: percentual.id,
      complementoIndexador: "17,5%",
    })
    .returning();
  await db.insert(contratoRepasse).values(
    pessoas.map(({ id }) => ({
      escritorioId,
      contratoId: entrada.contratoId,
      pessoaId: id,
      percentual: "20.005",
    })),
  );
  const ler = () => lerContextoLevantamento(ctx, pagamento.id);
  expect(await ler()).toMatchObject({
    contratoSugeridoId: entrada.contratoId,
    pctHonorariosSugerido: "17.5",
    parceriaSugeridaId: entrada.parceriaId,
  });
  const contratoRepasseEscopo = and(
    eq(contratoRepasse.escritorioId, escritorioId),
    eq(contratoRepasse.contratoId, entrada.contratoId),
  );
  await db
    .update(contratoRepasse)
    .set({ percentual: "20.02" })
    .where(contratoRepasseEscopo);
  const outraCondicao = {
    escritorioId,
    contratoId: entrada.contratoId,
    contratoOpcaoPagamentoId: opcao.id,
    unidadeIndexadorId: percentual.id,
  };
  const [secunda] = await db
    .insert(contratoPagamentoParcela)
    .values({ ...outraCondicao, complementoIndexador: "20" })
    .returning();
  expect(await ler()).toMatchObject({
    pctHonorariosSugerido: null,
    parceriaSugeridaId: null,
  });
  const t = contratoPagamentoParcela;
  await db
    .update(t)
    .set({ complementoIndexador: "20" })
    .where(and(eq(t.escritorioId, escritorioId), eq(t.id, condicao.id)));
  expect(await ler()).toMatchObject({ pctHonorariosSugerido: "20" });
  await db
    .update(t)
    .set({ complementoIndexador: "150" })
    .where(and(eq(t.escritorioId, escritorioId), eq(t.id, condicao.id)));
  await db
    .update(t)
    .set({ complementoIndexador: "3", unidadeIndexadorId: vezes.id })
    .where(and(eq(t.escritorioId, escritorioId), eq(t.id, secunda.id)));
  expect(await ler()).toMatchObject({
    pctHonorariosSugerido: null,
    contratoSugeridoId: entrada.contratoId,
  });
  await db
    .insert(contratoPessoa)
    .values({ escritorioId, contratoId: alheio.id, clienteId: cliente.id });
  expect(await ler()).toMatchObject({
    contratoSugeridoId: alheio.id,
    parceriaSugeridaId: null,
  });
});

it("07/RN-LEV-033 07/RN-LEV-038: aplica desquitação, parcial e nova quitação na operação comum de contas", async () => {
  const { ctx, escritorioId, pagamento, entrada, credor, depositado, quitado } =
    await preparar("lev-baixas");
  const ficha = await gerarLevantamento(ctx, pagamento.id, entrada);
  const receberId = ficha.contaReceberId!;
  const [parcela] = await parcelas(escritorioId, receberId);
  const status = async () =>
    (
      await db
        .select()
        .from(requisicaoPagamentoCliente)
        .where(
          and(
            eq(requisicaoPagamentoCliente.escritorioId, escritorioId),
            eq(requisicaoPagamentoCliente.id, credor.id),
          ),
        )
    )[0].statusRequisicaoPagamentoId;
  const saidas = async () => {
    const t = levantamentoContaCliente;
    const linhas = await db
      .select({ vinculo: t, vencimento: conta.proximoVencimentoLancamento })
      .from(t)
      .innerJoin(
        conta,
        and(eq(conta.escritorioId, escritorioId), eq(conta.id, t.contaPagarId)),
      )
      .where(
        and(
          eq(t.escritorioId, escritorioId),
          eq(t.levantamentoFinanceiroId, ficha.id),
        ),
      )
      .orderBy(t.id);
    return linhas.map(({ vinculo, vencimento }) => [vinculo.valor, vencimento]);
  };
  await desquitarParcela(ctx, receberId, parcela.id, "Estorno em teste");
  expect(await saidas()).toEqual([]);
  expect(await status()).toBe(depositado.id);
  const dados = {
    dataBaixa: "2026-02-10",
    contaCaixaId: entrada.contaCaixaId,
    tipoPagamentoId: entrada.tipoPagamentoId,
    compensado: true,
  };
  await quitarParcelaParcial(ctx, receberId, parcela.id, {
    ...dados,
    valor: "6009.79",
  });
  expect(await saidas()).toEqual([["4628.23", "2026-02-15"]]);
  await quitarParcela(ctx, receberId, parcela.id, dados);
  expect(await saidas()).toEqual([
    ["4628.23", "2026-02-15"],
    ["4628.22", "2026-02-15"],
  ]);
  expect(await status()).toBe(quitado.id);
  await desquitarParcela(
    ctx,
    receberId,
    parcela.id,
    "Estorno da última baixa em teste",
  );
  expect(await saidas()).toEqual([["4628.23", "2026-02-15"]]);
  expect(await status()).toBe(depositado.id);
});

it("07/RN-LEV-038: estorna a conta importada sem vínculo de extrato pela parcela recebida", async () => {
  const { ctx, escritorioId, pagamento, entrada } =
    await preparar("lev-estorno-legado");
  const ficha = await gerarLevantamento(ctx, pagamento.id, entrada);
  const [parcela] = await parcelas(escritorioId, ficha.contaReceberId!);
  const t = levantamentoContaCliente;
  const escopo = and(
    eq(t.escritorioId, escritorioId),
    eq(t.levantamentoFinanceiroId, ficha.id),
  );
  await db.update(t).set({ extratoRecebimentoId: null }).where(escopo);
  await desquitarParcela(
    ctx,
    ficha.contaReceberId!,
    parcela.id,
    "Estorno de ficha importada",
  );
  expect(await db.select().from(t).where(escopo)).toEqual([]);
  const [contaImportada] = await db
    .select()
    .from(conta)
    .where(
      and(
        eq(conta.escritorioId, escritorioId),
        eq(conta.id, ficha.contaPagarId!),
      ),
    );
  expect(contaImportada).toBeUndefined();
});

it("07/RN-LEV-036 07/RN-LEV-038 07/RN-LEV-039 07/RN-LEV-040: mantém a conta gerada e protege o pagamento parcial ao cliente", async () => {
  const { ctx, escritorioId, pagamento, entrada, principal } = await preparar(
    "lev-pagamento-cliente",
  );
  const ficha = await gerarLevantamento(ctx, pagamento.id, entrada);
  const pagarId = ficha.contaPagarId!;
  const [pagar] = await parcelas(escritorioId, pagarId);
  await expect(
    alterarVencimentoParcela(ctx, pagarId, pagar.id, "2026-02-16"),
  ).rejects.toMatchObject({
    status: 409,
    message: expect.stringMatching(/Desfazer financeiro/u),
  });
  await quitarParcelaParcial(ctx, pagarId, pagar.id, {
    contaCaixaId: principal.id,
    tipoPagamentoId: entrada.tipoPagamentoId,
    dataBaixa: "2026-02-15",
    compensado: true,
    valor: "5256.45",
  });
  for (const operacao of [
    () => desquitarLevantamento(ctx, pagamento.id, "Estorno bloqueado"),
    () => desfazerLevantamento(ctx, pagamento.id),
  ])
    await expect(operacao()).rejects.toMatchObject({
      status: 409,
      message: expect.stringMatching(/ao cliente.*já foi paga/u),
    });
  const [caixa] = await db
    .select()
    .from(contaCaixa)
    .where(
      and(
        eq(contaCaixa.escritorioId, escritorioId),
        eq(contaCaixa.id, principal.id),
      ),
    );
  expect(caixa.saldo).toBe("6763.12");
  expect((await parcelas(escritorioId, pagarId))[0].saldo).toBe("4000.00");
});

it("07/RN-LEV-024: confere os três descontos e dá prioridade ao pagamento da requisição", async () => {
  const { ctx, escritorioId, pagamento, entrada } =
    await preparar("lev-descontos");
  const descontos = {
    descontoPrevidenciario: "1500.00",
    descontoAssistencial: "215.39",
    descontoIrrf: "0",
  };
  await expect(
    simularLevantamento(ctx, pagamento.id, {
      ...entrada,
      ...descontos,
      descontoIrrf: null,
    }),
  ).rejects.toThrow(/IRRF/u);
  await expect(
    simularLevantamento(ctx, pagamento.id, {
      ...entrada,
      ...descontos,
      descontoIrrf: "10",
    }),
  ).rejects.toThrow(/não batem/u);
  await db
    .update(requisicaoPagamentoEtapa3)
    .set(descontos)
    .where(
      and(
        eq(requisicaoPagamentoEtapa3.escritorioId, escritorioId),
        eq(requisicaoPagamentoEtapa3.id, pagamento.id),
      ),
    );
  await expect(
    simularLevantamento(ctx, pagamento.id, {
      ...entrada,
      descontoIrrf: "999",
    }),
  ).resolves.toMatchObject({
    descontoPrevidenciario: "1500.00",
    descontoAssistencial: "215.39",
    descontoIrrf: "0.00",
  });
});

it("07/RN-LEV-030: sucumbência gera só honorários e cliente gera só a conta devida", async () => {
  const a = await preparar("lev-honorarios");
  await expect(
    gerarLevantamento(a.ctx, a.pagamento.id, {
      ...a.entrada,
      beneficiarioCreditoId: a.honorarios.id,
      pctHonorarios: null,
      clienteVencimento: null,
    }),
  ).resolves.toMatchObject({ contaPagarId: null, aa: "12019.57", z: "0.00" });
  const b = await preparar("lev-cliente");
  const ficha = await gerarLevantamento(b.ctx, b.pagamento.id, {
    ...b.entrada,
    beneficiarioCreditoId: b.somenteCliente.id,
    parceriaId: null,
    pctHonorarios: null,
  });
  expect(ficha).toMatchObject({
    aa: "0.00",
    z: "12019.57",
    contaPagarId: expect.any(BigInt),
  });
  expect(
    await db
      .select()
      .from(levantamentoFinanceiroRepasse)
      .where(
        and(
          eq(levantamentoFinanceiroRepasse.escritorioId, b.escritorioId),
          eq(levantamentoFinanceiroRepasse.levantamentoFinanceiroId, ficha.id),
        ),
      ),
  ).toEqual([]);
});

it("07/RN-LEV-030 07/RN-LEV-040: só aceita baixa anterior à abertura se ainda não compensada", async () => {
  const { ctx, escritorioId, pagamento, entrada, principal } =
    await preparar("lev-caixa-dt");
  const filtro = and(
    eq(contaCaixa.escritorioId, escritorioId),
    eq(contaCaixa.id, principal.id),
  );
  await db.update(contaCaixa).set({ dtInicial: "2026-02-11" }).where(filtro);
  await expect(gerarLevantamento(ctx, pagamento.id, entrada)).rejects.toThrow(
    /11\/02\/2026/u,
  );
  await gerarLevantamento(ctx, pagamento.id, { ...entrada, compensado: false });
  const saldos = async () =>
    (await db.select().from(contaCaixa).where(filtro))[0];
  expect(await saldos()).toMatchObject({
    saldo: "0.00",
    saldoNaoCompensado: "12019.57",
  });
  await desquitarLevantamento(ctx, pagamento.id, "Estorno em teste");
  await desfazerLevantamento(ctx, pagamento.id);
  expect(await saldos()).toMatchObject({
    saldo: "0.00",
    saldoNaoCompensado: "0.00",
  });
});

it("07/RN-LEV-050 07/RN-LEV-051: a carta do exemplo 14 usa AA e gera PDF A4 e DOCX em memória", async () => {
  const { ctx, pagamento, credor, escritorioId, entrada } =
    await preparar("lev-carta");
  await db
    .update(requisicaoPagamentoEtapa3)
    .set({
      valorBrutoDepositado: "17908.21",
      valorMle: "16599.09",
      descontoPrevidenciario: "1101.25",
      descontoAssistencial: "207.87",
      descontoIrrf: "0",
    })
    .where(
      and(
        eq(requisicaoPagamentoEtapa3.escritorioId, escritorioId),
        eq(requisicaoPagamentoEtapa3.id, pagamento.id),
      ),
    );
  await db
    .update(requisicaoPagamentoCliente)
    .set({ valor: "15140.76" })
    .where(
      and(
        eq(requisicaoPagamentoCliente.escritorioId, escritorioId),
        eq(requisicaoPagamentoCliente.id, credor.id),
      ),
    );
  const ficha = await gerarLevantamento(ctx, pagamento.id, {
    ...entrada,
    valorLevantado: "16842.59",
  });
  expect(ficha).toMatchObject({ aa: "3634.18", ad: "3052.71", z: "13208.41" });
  const dados = await dadosPrestacaoContas(ctx, pagamento.id);
  expect(
    dados.quadros.map((quadro) => quadro.map(({ valor }) => valor)),
  ).toEqual([
    ["R$ 15.140,76", "R$ 17.908,21"],
    [
      "R$ 17.908,21",
      "R$ 1.101,25",
      "R$ 207,87",
      "-",
      "R$ 3.581,64",
      "R$ 13.017,45",
    ],
    ["R$ 3.634,18", "R$ 13.208,41"],
  ]);
  expect(dados.quadros[2][0].rotulo).toBe("Honorários Levantados");
  const pdf = await gerarPrestacaoContas(ctx, pagamento.id, "pdf");
  expect(pdf.conteudo.subarray(0, 4).toString()).toBe("%PDF");
  expect(pdf.conteudo.toString("latin1")).toMatch(
    /\/MediaBox \[0 0 595\.28 841\.89\]/u,
  );
  const docx = await gerarPrestacaoContas(ctx, pagamento.id, "docx");
  expect(docx.conteudo.subarray(0, 2).toString()).toBe("PK");
  const word = docx.conteudo.toString("utf8");
  expect(word).toContain("Honorários Levantados");
  expect(word).toContain("Calibri");
  expect(word).toContain('w:sz w:val="22"');
  expect(word).toContain("R$ 3.634,18");
  expect(word).toContain("DADOS BANCÁRIOS PARA CRÉDITO");
  expect(word).not.toContain("R$ 3.052,71");
  const outro = await fixture("lev-carta-outro");
  await expect(
    gerarPrestacaoContas(outro.ctx, pagamento.id, "pdf"),
  ).rejects.toMatchObject({ status: 404 });
});

it("07/RN-LEV-050: honorários sem valor para o cliente tornam indisponível a prestação", async () => {
  const { ctx, pagamento, entrada, honorarios } = await preparar(
    "lev-carta-indisponivel",
  );
  await expect(
    gerarPrestacaoContas(ctx, pagamento.id, "pdf"),
  ).rejects.toMatchObject({ status: 404 });
  await gerarLevantamento(ctx, pagamento.id, {
    ...entrada,
    beneficiarioCreditoId: honorarios.id,
    pctHonorarios: null,
  });
  await expect(gerarPrestacaoContas(ctx, pagamento.id, "pdf")).rejects.toThrow(
    /não há prestação/u,
  );
});
