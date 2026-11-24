import {
  conta,
  contaProfissional,
  contratoConfig,
  contratoPagamentoOpcao,
  contratoPagamentoParcela,
  extrato,
  lancamento,
  lancamentoProfissional,
  usuario,
} from "@curciol/db/schema";
import { and, eq } from "drizzle-orm";
import { expect, it } from "vitest";
import {
  criarCliente,
  criarPessoa,
  criarProfissional,
} from "../../db/test/fixtures.ts";
import { dbTeste as db } from "../../db/test/setup.ts";
import type { Contexto } from "../src/contexto.ts";
import {
  desfazerFinanceiroContrato,
  gerarFinanceiroContrato,
  prepararDesfazerFinanceiroContrato,
  prepararFinanceiroContrato,
} from "../src/contratos/contrato-financeiro.service.ts";
import {
  alterarStatusContrato,
  salvarContrato,
} from "../src/contratos/contrato.service.ts";
import { criarConta, editarConta } from "../src/financeiro/conta.service.ts";
import {
  excluirConta,
  quitarParcela,
} from "../src/financeiro/quitacao.service.ts";
import { fixture, parcelas } from "./financeiro-fixtures.ts";

async function preparar(nome: string, valor = "3000.00") {
  const base = await fixture(nome);
  const { escritorioId, ctx, cliente, profissional, principal, dados, boleto } =
    base;
  await db
    .update(usuario)
    .set({ pessoaId: profissional.id })
    .where(eq(usuario.id, BigInt(ctx.usuario.id)));
  const [opcao] = await db
    .insert(contratoPagamentoOpcao)
    .values({
      escritorioId,
      nome: "Honorários",
      recebeValor: true,
      recebeData: true,
      descricao1: "[valor]",
      descricaon: "[valor]",
    })
    .returning();
  const condicao = {
    contratoOpcaoPagamentoId: opcao.id,
    valor,
    dataPagamento: "2026-01-31",
    numeroParcelas: 3,
  };
  const entrada = {
    ano: 2026,
    objeto: "Serviço fictício",
    clientes: [{ clienteId: cliente.id, percentual: "100" }],
    repasses: [{ pessoaId: profissional.id, percentual: "100" }],
    pagamentos: [condicao],
  };
  const contrato = await salvarContrato(ctx, entrada);
  const [pagamento] = await db
    .select()
    .from(contratoPagamentoParcela)
    .where(
      and(
        eq(contratoPagamentoParcela.escritorioId, escritorioId),
        eq(contratoPagamentoParcela.contratoId, contrato.id),
      ),
    );
  const geracao = {
    valor: "1000.00",
    numeroParcelas: 3,
    primeiroVencimento: "2026-01-31",
    solidario: true,
    descricao: "Honorários de teste",
    categoriaContaId: dados.categoriaContaId,
    contaCaixaId: principal.id,
    tipoPagamentoId: boleto.id,
    profissionais: [
      { pessoaId: profissional.id, valor: "1000.00", percentual: "100" },
    ],
  };
  return { ...base, contrato, pagamento, entrada, condicao, geracao };
}

it("05/RN-FIN-001 05/RN-FIN-002 05/RN-FIN-003 05/RN-FIN-020: exige ação e profissional e sugere os dados do pagamento", async () => {
  const { ctx, contrato, pagamento, cliente, profissional } =
    await preparar("ctfin-preparar");
  const operador: Contexto = {
    ...ctx,
    usuario: { ...ctx.usuario, isAdmin: false },
    permissoes: new Set(["contratos:ver"]),
  };
  await expect(
    prepararFinanceiroContrato(operador, contrato.id, pagamento.id),
  ).rejects.toMatchObject({ status: 403 });
  operador.permissoes.add("contratos:gerar-financeiro");
  expect(
    await prepararFinanceiroContrato(operador, contrato.id, pagamento.id),
  ).toMatchObject({
    disponivel: "3000.00",
    pessoaId: cliente.id,
    numeroParcelas: 3,
    solidario: true,
    profissionais: [
      { pessoaId: profissional.id, percentual: "100", valor: "3000.00" },
    ],
  });
  await expect(
    prepararDesfazerFinanceiroContrato(operador, contrato.id, pagamento.id),
  ).rejects.toMatchObject({ status: 409 });
  await db
    .update(usuario)
    .set({ pessoaId: null })
    .where(eq(usuario.id, BigInt(ctx.usuario.id)));
  await expect(
    prepararFinanceiroContrato(operador, contrato.id, pagamento.id),
  ).rejects.toMatchObject({ status: 403 });
});

it("05/RN-FIN-003: sugere e aceita o repasse à pessoa ativa configurada para o escritório", async () => {
  const { ctx, escritorioId, contrato, pagamento, entrada, geracao } =
    await preparar("ctfin-repasse-escritorio");
  const sede = await criarPessoa(db, escritorioId, {
    nome: "Pessoa do escritório",
  });
  await db.insert(contratoConfig).values({
    escritorioId,
    clausulaPagamento: 5,
    pessoaEscritorioId: sede.id,
  });
  await salvarContrato(ctx, {
    ...entrada,
    id: contrato.id,
    pagamentos: undefined,
    repasses: [{ pessoaId: sede.id, percentual: "100" }],
  });
  expect(
    await prepararFinanceiroContrato(ctx, contrato.id, pagamento.id),
  ).toMatchObject({
    profissionais: [{ pessoaId: sede.id, valor: "3000.00", percentual: "100" }],
  });
  expect(
    await gerarFinanceiroContrato(ctx, contrato.id, pagamento.id, {
      ...geracao,
      profissionais: [
        { pessoaId: sede.id, valor: "1000.00", percentual: "100" },
      ],
    }),
  ).toMatchObject({ pagamento: { saldo: "2000.00" } });
});

it("05/RN-FIN-005 05/RN-FIN-006 05/RN-FIN-008 05/RN-FIN-009 05/RN-FIN-010: gera, reutiliza a conta e conserva as divisões anteriores", async () => {
  const { ctx, escritorioId, contrato, pagamento, geracao, principal } =
    await preparar("ctfin-gerar");
  const primeira = await gerarFinanceiroContrato(
    ctx,
    contrato.id,
    pagamento.id,
    geracao,
  );
  expect(primeira.pagamento).toMatchObject({
    saldo: "2000.00",
    status: "gerado_com_saldo",
  });
  expect(primeira.contas).toMatchObject([
    { totalConta: "1000.00", totalParcelas: 3, contaCaixaId: principal.id },
  ]);
  const primeiraConta = primeira.contas[0];
  expect(
    await prepararFinanceiroContrato(ctx, contrato.id, pagamento.id),
  ).toMatchObject({
    descricao: primeiraConta.descricao,
    categoriaContaId: primeiraConta.categoriaContaId,
    contaCaixaId: principal.id,
  });
  const anteriores = await parcelas(escritorioId, primeiraConta.id);
  expect(
    anteriores.map(({ valor, dtVencimento }) => [valor, dtVencimento]),
  ).toEqual([
    ["333.33", "2026-01-31"],
    ["333.33", "2026-02-28"],
    ["333.34", "2026-03-31"],
  ]);
  const segundo = await criarProfissional(db, escritorioId, {
    nome: "Segundo profissional",
  });
  ctx.agora = new Date("2026-11-23T15:00:00Z");
  const ultima = await gerarFinanceiroContrato(ctx, contrato.id, pagamento.id, {
    ...geracao,
    valor: "2000.00",
    numeroParcelas: 1,
    profissionais: [
      { pessoaId: segundo.id, valor: "2000.00", percentual: "100" },
    ],
  });
  expect(ultima.pagamento).toMatchObject({ saldo: null, status: "gerado" });
  expect(ultima.contas).toMatchObject([
    {
      id: primeiraConta.id,
      totalConta: "3000.00",
      totalParcelas: 4,
      dataEmissao: "2026-11-23",
    },
  ]);
  const atuais = await parcelas(escritorioId, primeiraConta.id);
  expect(atuais.map(({ parcela }) => parcela)).toEqual([1, 2, 3, 4]);
  const divisao = await db
    .select()
    .from(lancamentoProfissional)
    .where(
      and(
        eq(lancamentoProfissional.escritorioId, escritorioId),
        eq(lancamentoProfissional.lancamentoId, anteriores[0].id),
      ),
    );
  expect(divisao).toMatchObject([
    { pessoaId: geracao.profissionais[0].pessoaId, valor: "333.33" },
  ]);
  await expect(
    prepararFinanceiroContrato(ctx, contrato.id, pagamento.id),
  ).rejects.toMatchObject({ status: 409 });
});

it("05/RN-FIN-007 05/RN-FIN-011: valida clientes e reparte o total exato sem solidariedade", async () => {
  const { ctx, escritorioId, contrato, entrada, cliente, pagamento, geracao } =
    await preparar("ctfin-clientes");
  const segundo = await criarCliente(db, escritorioId, {
    nome: "Cliente Dois",
  });
  const terceiro = await criarCliente(db, escritorioId, {
    nome: "Cliente Três",
  });
  const dados = {
    ...geracao,
    solidario: false,
    descricao: "Contrato fictício - honorários - cliente principal.",
  };
  await salvarContrato(ctx, {
    ...entrada,
    id: contrato.id,
    pagamentos: undefined,
    clientes: [
      { clienteId: cliente.id, percentual: "50" },
      { clienteId: cliente.id, percentual: "50" },
    ],
  });
  await expect(
    gerarFinanceiroContrato(ctx, contrato.id, pagamento.id, dados),
  ).rejects.toThrow(/mais de uma vez/u);
  await salvarContrato(ctx, {
    ...entrada,
    id: contrato.id,
    pagamentos: undefined,
    clientes: [
      { clienteId: cliente.id, percentual: "33,33" },
      { clienteId: segundo.id, percentual: "33,33" },
      { clienteId: terceiro.id, percentual: "33,34" },
    ],
  });
  const gerado = await gerarFinanceiroContrato(
    ctx,
    contrato.id,
    pagamento.id,
    dados,
  );
  expect(gerado.contas.map(({ descricao }) => descricao)).toEqual([
    `Contrato fictício - honorários - ${cliente.nome}.`,
    "Contrato fictício - honorários - Cliente Dois.",
    "Contrato fictício - honorários - Cliente Três.",
  ]);
  const preparoSolidario = await prepararFinanceiroContrato(ctx, contrato.id, pagamento.id);
  expect(preparoSolidario.descricao).toBe(gerado.contas[0].descricao);
  expect(
    gerado.contas.map(({ pessoaId, totalConta }) => [pessoaId, totalConta]),
  ).toEqual([
    [cliente.id, "333.30"],
    [segundo.id, "333.30"],
    [terceiro.id, "333.40"],
  ]);
  await salvarContrato(ctx, {
    ...entrada,
    id: contrato.id,
    pagamentos: undefined,
    clientes: [
      { clienteId: terceiro.id, percentual: "33,34" },
      { clienteId: segundo.id, percentual: "33,33" },
      { clienteId: cliente.id, percentual: "33,33" },
    ],
  });
  const seguintes = await gerarFinanceiroContrato(
    ctx,
    contrato.id,
    pagamento.id,
    dados,
  );
  expect(
    seguintes.contas.map(({ id, totalConta }) => [id, totalConta]),
  ).toEqual([
    [gerado.contas[2].id, "666.80"],
    [gerado.contas[1].id, "666.60"],
    [gerado.contas[0].id, "666.60"],
  ]);
});

it("05/RN-FIN-004: valida valores, percentuais, histórico anterior à publicação e saldo", async () => {
  const { ctx, escritorioId, contrato, pagamento, geracao, dados } =
    await preparar("ctfin-validacao");
  await expect(
    gerarFinanceiroContrato(ctx, contrato.id, pagamento.id, {
      ...geracao,
      valor: "3100",
      profissionais: [{ ...geracao.profissionais[0], valor: "3100" }],
    }),
  ).rejects.toMatchObject({ status: 422 });
  for (const profissionais of [
    [],
    [{ ...geracao.profissionais[0], percentual: "95" }],
    [{ ...geracao.profissionais[0], valor: "999.99" }],
    [geracao.profissionais[0], geracao.profissionais[0]],
  ]) {
    await expect(
      gerarFinanceiroContrato(ctx, contrato.id, pagamento.id, {
        ...geracao,
        profissionais,
      }),
    ).rejects.toMatchObject({ status: 422 });
  }
  const [anterior] = await criarConta(ctx, dados);
  await db
    .update(conta)
    .set({ contratoId: contrato.id })
    .where(
      and(eq(conta.escritorioId, escritorioId), eq(conta.id, anterior.id)),
    );
  await db
    .update(lancamento)
    .set({ anteriorPublicacao: true })
    .where(
      and(
        eq(lancamento.escritorioId, escritorioId),
        eq(lancamento.contaId, anterior.id),
      ),
    );
  await expect(
    gerarFinanceiroContrato(ctx, contrato.id, pagamento.id, geracao),
  ).rejects.toMatchObject({ status: 409 });
});

it("05/RN-FIN-020 05/RN-FIN-021 05/RN-FIN-022 05/RN-FIN-023 05/RN-FIN-031: protege conta e desfaz a geração confirmada enquanto em aberto", async () => {
  const { ctx, escritorioId, contrato, pagamento, geracao } =
    await preparar("ctfin-desfazer");
  const {
    contas: [gerada],
  } = await gerarFinanceiroContrato(ctx, contrato.id, pagamento.id, geracao);
  await expect(
    editarConta(ctx, gerada.id, { descricao: "Tentativa" }),
  ).rejects.toMatchObject({ status: 409 });
  await expect(excluirConta(ctx, gerada.id, "Tentativa")).rejects.toMatchObject(
    { status: 409 },
  );
  expect(
    await prepararDesfazerFinanceiroContrato(ctx, contrato.id, pagamento.id),
  ).toMatchObject({
    total: "1000.00",
    parcelas: 3,
    contas: [{ id: gerada.id, apagar: true }],
  });
  await expect(
    desfazerFinanceiroContrato(ctx, contrato.id, pagamento.id, false),
  ).rejects.toMatchObject({ status: 422 });
  expect(
    await desfazerFinanceiroContrato(ctx, contrato.id, pagamento.id, true),
  ).toMatchObject({
    pagamento: { status: "aberto", saldo: null },
    contasRemovidas: [gerada.id],
  });
  expect(
    await db
      .select()
      .from(contaProfissional)
      .where(
        and(
          eq(contaProfissional.escritorioId, escritorioId),
          eq(contaProfissional.contaId, gerada.id),
        ),
      ),
  ).toEqual([]);
  expect(await parcelas(escritorioId, gerada.id)).toEqual([]);
});

it("só gera quitado quando assinado e registra a baixa no caixa pela fase 04", async () => {
  const {
    ctx,
    escritorioId,
    contrato,
    pagamento,
    geracao,
    dadosBaixa,
    principal,
  } = await preparar("ctfin-quitado");
  const dados = { ...geracao, quitacao: dadosBaixa };
  await expect(
    gerarFinanceiroContrato(ctx, contrato.id, pagamento.id, dados),
  ).rejects.toMatchObject({ status: 409 });
  await alterarStatusContrato(ctx, contrato.id, "assinado");
  const operador: Contexto = {
    ...ctx,
    usuario: { ...ctx.usuario, isAdmin: false },
    permissoes: new Set(["contratos:gerar-financeiro"]),
  };
  await expect(
    gerarFinanceiroContrato(operador, contrato.id, pagamento.id, dados),
  ).rejects.toMatchObject({ status: 403 });
  operador.permissoes.add("financeiro.contas_receber:quitar");
  const {
    contas: [gerada],
  } = await gerarFinanceiroContrato(operador, contrato.id, pagamento.id, dados);
  expect(gerada).toMatchObject({
    quitada: true,
    totalConta: "1000.00",
    totalParcelas: 3,
  });
  const movimentos = await db
    .select()
    .from(extrato)
    .where(
      and(
        eq(extrato.escritorioId, escritorioId),
        eq(extrato.contaCaixaId, principal.id),
      ),
    )
    .orderBy(extrato.id);
  expect(movimentos.map(({ entradaValor }) => entradaValor)).toEqual([
    "333.33",
    "333.33",
    "333.34",
  ]);
  await expect(
    desfazerFinanceiroContrato(ctx, contrato.id, pagamento.id, true),
  ).rejects.toMatchObject({ status: 409 });
});

it("05/RN-FIN-021: impede desfazer após baixar por outra via e bloqueia Cancelado antes de gerar", async () => {
  const { ctx, escritorioId, contrato, pagamento, geracao, dadosBaixa } =
    await preparar("ctfin-status");
  const {
    contas: [gerada],
  } = await gerarFinanceiroContrato(ctx, contrato.id, pagamento.id, geracao);
  const [primeira] = await parcelas(escritorioId, gerada.id);
  await quitarParcela(ctx, gerada.id, primeira.id, dadosBaixa);
  await expect(
    prepararDesfazerFinanceiroContrato(ctx, contrato.id, pagamento.id),
  ).rejects.toMatchObject({ status: 409 });
  await alterarStatusContrato(ctx, contrato.id, "cancelado");
  await expect(
    gerarFinanceiroContrato(ctx, contrato.id, pagamento.id, geracao),
  ).rejects.toMatchObject({ status: 409 });
});

it("05/RN-FIN-021 05/RN-FIN-023: protege repasses e renumera as parcelas de outro pagamento na mesma conta", async () => {
  const { ctx, escritorioId, contrato, pagamento, entrada, condicao, geracao } =
    await preparar("ctfin-renumerar");
  await salvarContrato(ctx, {
    ...entrada,
    id: contrato.id,
    pagamentos: [{ ...condicao, id: pagamento.id }, condicao],
  });
  const [, segundo] = await db
    .select()
    .from(contratoPagamentoParcela)
    .where(
      and(
        eq(contratoPagamentoParcela.escritorioId, escritorioId),
        eq(contratoPagamentoParcela.contratoId, contrato.id),
      ),
    )
    .orderBy(contratoPagamentoParcela.id);
  const {
    contas: [gerada],
  } = await gerarFinanceiroContrato(ctx, contrato.id, pagamento.id, geracao);
  await gerarFinanceiroContrato(ctx, contrato.id, segundo.id, geracao);
  const anterior = await parcelas(escritorioId, gerada.id);
  await expect(
    desfazerFinanceiroContrato(ctx, contrato.id, pagamento.id, true, {
      parcelaComRepasse: async (_tx, escritorio, ids) => {
        expect(escritorio).toBe(escritorioId);
        expect(ids).toEqual(anterior.slice(0, 3).map(({ id }) => id));
        return ids[0];
      },
    }),
  ).rejects.toMatchObject({ status: 409 });
  await desfazerFinanceiroContrato(ctx, contrato.id, pagamento.id, true);
  expect(await parcelas(escritorioId, gerada.id)).toMatchObject(
    anterior.slice(3).map(({ id }, i) => ({
      id,
      parcela: i + 1,
      contratoParcelaId: segundo.id,
    })),
  );
  expect(
    await db
      .select()
      .from(conta)
      .where(
        and(eq(conta.escritorioId, escritorioId), eq(conta.id, gerada.id)),
      ),
  ).toMatchObject([
    {
      totalConta: "1000.00",
      totalParcelas: 3,
      proximoVencimentoLancamento: "2026-01-31",
    },
  ]);
});

it("serializa gerações do mesmo pagamento para impedir consumo duplo do saldo", async () => {
  const { ctx, escritorioId, contrato, pagamento, geracao } = await preparar(
    "ctfin-concorrente",
    "1000.00",
  );
  const resultados = await Promise.allSettled([
    gerarFinanceiroContrato(ctx, contrato.id, pagamento.id, geracao),
    gerarFinanceiroContrato(ctx, contrato.id, pagamento.id, geracao),
  ]);
  expect(resultados.map(({ status }) => status).sort()).toEqual([
    "fulfilled",
    "rejected",
  ]);
  const contas = await db
    .select()
    .from(conta)
    .where(
      and(
        eq(conta.escritorioId, escritorioId),
        eq(conta.contratoId, contrato.id),
      ),
    );
  expect(contas).toMatchObject([{ totalConta: "1000.00", totalParcelas: 3 }]);
});
