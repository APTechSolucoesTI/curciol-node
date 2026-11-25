import {
  conta,
  contratoConfig,
  financeiroConfiguracao,
  lancamento,
  repasseColaborador,
  usuario,
} from "@curciol/db/schema";
import { and, eq } from "drizzle-orm";
import { expect, it, vi } from "vitest";
import {
  criarProfissional,
  garantirUsuarioTeste,
} from "../../db/test/fixtures.ts";
import { dbTeste as db } from "../../db/test/setup.ts";
import { criarConta } from "../src/financeiro/conta.service.ts";
import {
  desquitarParcela,
  quitarParcela,
  quitarParcelaParcial,
} from "../src/financeiro/quitacao.service.ts";
import { liberarParcelasAnteriores } from "../src/levantamentos/repasse-anteriores.ts";
import {
  dadosRelatorioRepasses,
  gerarRelatorioRepasses,
  lerRepasse,
  listarRepasses,
} from "../src/levantamentos/repasse.service.ts";
import { fixture, parcelas } from "./financeiro-fixtures.ts";

async function preparar(codigo: string) {
  const base = await fixture(codigo);
  const {
    escritorioId,
    ctx,
    profissional,
    dados,
    categoriaPagar,
    documentoPagar,
  } = base;
  const [a, b] = await Promise.all([
    criarProfissional(db, escritorioId, { nome: "Profissional A" }),
    criarProfissional(db, escritorioId, { nome: "Profissional B" }),
  ]);
  await db.insert(contratoConfig).values({
    escritorioId,
    pessoaEscritorioId: profissional.id,
    clausulaPagamento: 1,
  });
  await db
    .update(financeiroConfiguracao)
    .set({
      repasseCategoriaContaId: categoriaPagar.id,
      repasseTipoDocumentoId: documentoPagar.id,
      repasseVencimentoTipo: "DIAS",
      repasseDiasVencimento: 5,
    })
    .where(eq(financeiroConfiguracao.escritorioId, escritorioId));
  const [recebivel] = await criarConta(ctx, {
    ...dados,
    plano: { ...dados.plano, valor: "1000.00", vencimento: "2026-11-10" },
    profissionais: [
      { pessoaId: profissional.id, percentual: "30", valor: "300.00" },
      { pessoaId: a.id, percentual: "50", valor: "500.00" },
      { pessoaId: b.id, percentual: "20", valor: "200.00" },
    ],
  });
  const [parcela] = await parcelas(escritorioId, recebivel.id);
  const baixa = {
    contaCaixaId: base.principal.id,
    tipoPagamentoId: base.boleto.id,
    dataBaixa: "2026-11-10",
    compensado: true,
  };
  return { ...base, a, b, recebivel, parcela, baixa };
}

it("07/RN-LEV-031 07/RN-LEV-032: parcial e quitação geram contas dos dois colaboradores e estorno remove apenas as últimas", async () => {
  const { ctx, escritorioId, a, b, recebivel, parcela, baixa } =
    await preparar("repasse-baixas");
  const t = repasseColaborador;
  const repasses = () =>
    db
      .select()
      .from(t)
      .where(
        and(
          eq(t.escritorioId, escritorioId),
          eq(t.lancamentoReceberId, parcela.id),
        ),
      )
      .orderBy(t.id);
  await quitarParcelaParcial(ctx, recebivel.id, parcela.id, {
    ...baixa,
    valor: "400.00",
  });
  expect(
    (await repasses()).map(({ pessoaId, valor }) => [pessoaId, valor]),
  ).toEqual([
    [a.id, "200.00"],
    [b.id, "80.00"],
  ]);
  await quitarParcela(ctx, recebivel.id, parcela.id, {
    ...baixa,
    acrescimo: "10.00",
    distribuicao: { modo: "proporcional" },
  });
  const linhas = await repasses();
  expect(linhas.map(({ pessoaId, valor }) => [pessoaId, valor])).toEqual([
    [a.id, "200.00"],
    [b.id, "80.00"],
    [a.id, "305.00"],
    [b.id, "122.00"],
  ]);
  const [contaPagar] = await db
    .select()
    .from(conta)
    .where(
      and(
        eq(conta.escritorioId, escritorioId),
        eq(conta.id, linhas[0].contaPagarId),
      ),
    );
  expect(contaPagar).toMatchObject({
    quitada: false,
    contaOrigemId: recebivel.id,
    proximoVencimentoLancamento: "2026-11-15",
  });
  await desquitarParcela(ctx, recebivel.id, parcela.id, "Estorno de teste");
  expect((await repasses()).map(({ valor }) => valor)).toEqual([
    "200.00",
    "80.00",
  ]);
});

it("07/RN-LEV-031: colaborador sem ver_todos vê somente sua pessoa e recebe 404 para outro repasse", async () => {
  const { ctx, a, b, recebivel, parcela, baixa } = await preparar(
    "repasse-visibilidade",
  );
  await quitarParcelaParcial(ctx, recebivel.id, parcela.id, {
    ...baixa,
    valor: "400.00",
  });
  await garantirUsuarioTeste(db, 931);
  await db.update(usuario).set({ pessoaId: a.id }).where(eq(usuario.id, 931n));
  const restrito = {
    ...ctx,
    usuario: { id: 931, nome: "Pessoa A", isAdmin: false, isSocio: false },
    permissoes: new Set(["repasses:ver"]),
  };
  const visiveis = await listarRepasses(restrito);
  expect(visiveis.itens.map(({ pessoaId }) => pessoaId)).toEqual([a.id]);
  const todos = await listarRepasses(ctx);
  const repasseB = todos.itens.find(({ pessoaId }) => pessoaId === b.id);
  expect(repasseB).toBeDefined();
  await expect(lerRepasse(restrito, repasseB!.id)).rejects.toMatchObject({
    status: 404,
  });
  await expect(
    lerRepasse(restrito, visiveis.itens[0].id),
  ).resolves.toMatchObject({ pessoaId: a.id });
});

it("07/RN-LEV-041 07/RN-LEV-042: a simulação preserva a marca e a quitação só repassa a parte restante", async () => {
  const { ctx, escritorioId, recebivel, parcela, baixa } =
    await preparar("repasse-anteriores");
  const filtro = and(
    eq(lancamento.escritorioId, escritorioId),
    eq(lancamento.id, parcela.id),
  );
  await db.update(lancamento).set({ anteriorPublicacao: true }).where(filtro);
  await quitarParcelaParcial(ctx, recebivel.id, parcela.id, {
    ...baixa,
    valor: "600.00",
  });
  const consulta = () =>
    db
      .select()
      .from(repasseColaborador)
      .where(
        and(
          eq(repasseColaborador.escritorioId, escritorioId),
          eq(repasseColaborador.lancamentoReceberId, parcela.id),
        ),
      )
      .orderBy(repasseColaborador.id);
  expect(await consulta()).toEqual([]);
  await expect(
    liberarParcelasAnteriores(ctx, {
      aplicar: false,
      contasIds: [recebivel.id],
    }),
  ).resolves.toMatchObject({
    aplicado: false,
    parcelas: 1,
    parciais: 1,
  });
  expect((await db.select().from(lancamento).where(filtro))[0]).toMatchObject({
    anteriorPublicacao: true,
    recebidoSemRepasse: null,
  });
  await liberarParcelasAnteriores(ctx, {
    aplicar: true,
    contasIds: [recebivel.id],
  });
  expect((await db.select().from(lancamento).where(filtro))[0]).toMatchObject({
    anteriorPublicacao: false,
    recebidoSemRepasse: "600.00",
  });
  await quitarParcela(ctx, recebivel.id, parcela.id, baixa);
  expect((await consulta()).map(({ valor }) => valor)).toEqual([
    "200.00",
    "80.00",
  ]);
  await expect(
    liberarParcelasAnteriores(ctx, {
      aplicar: true,
      contasIds: [recebivel.id],
    }),
  ).resolves.toMatchObject({
    aplicado: true,
    parcelas: 0,
  });
});

it("07/RN-LEV-031: relatório soma pagos e abertos, e mantém o filtro de pessoa na exportação", async () => {
  const { ctx, a, b, recebivel, parcela, baixa, escritorioId } =
    await preparar("repasse-relatorio");
  await quitarParcelaParcial(ctx, recebivel.id, parcela.id, {
    ...baixa,
    valor: "400.00",
  });
  const { itens } = await listarRepasses(ctx);
  const paraPagar = itens.find(({ pessoaId }) => pessoaId === a.id)!;
  const [saida] = await parcelas(escritorioId, paraPagar.contaPagarId);
  await quitarParcela(ctx, paraPagar.contaPagarId, saida.id, {
    ...baixa,
    dataBaixa: "2026-11-18",
  });
  const consultar = vi.spyOn(ctx.db, "select");
  const dados = await dadosRelatorioRepasses(ctx);
  const consultas = consultar.mock.calls.length;
  consultar.mockRestore();
  // Uma subconsulta Drizzle é composta com o SELECT que carrega o relatório.
  expect(consultas).toBe(2);
  expect(dados.total).toEqual({
    quantidade: 2,
    aPagar: "80.00",
    pago: "200.00",
  });
  expect(
    dados.grupos.map(({ pessoaId, aPagar, pago }) => ({
      pessoaId,
      aPagar,
      pago,
    })),
  ).toEqual([
    { pessoaId: a.id, aPagar: "0.00", pago: "200.00" },
    { pessoaId: b.id, aPagar: "80.00", pago: "0.00" },
  ]);
  const pdf = await gerarRelatorioRepasses(ctx, "pdf", { situacao: "pago" });
  const xlsx = await gerarRelatorioRepasses(ctx, "xlsx", { pessoaId: b.id });
  expect(
    Buffer.from(await pdf.arrayBuffer())
      .subarray(0, 4)
      .toString(),
  ).toBe("%PDF");
  expect(
    Buffer.from(await xlsx.arrayBuffer())
      .subarray(0, 2)
      .toString(),
  ).toBe("PK");
});
