import {
  categoriaConta,
  contaCaixa,
  financeiroConfiguracao,
  tipoContaCaixa,
  tipoExtrato,
  lancamento,
  tipoConta,
  tipoDocFinanceiroPadrao,
  tipoDocumentoFinanceiro,
  tipoPagamento,
} from "@curciol/db/schema";
import { and, asc, eq } from "drizzle-orm";
import {
  criarCliente,
  criarEscritorio,
  criarProfissional,
  garantirUsuarioTeste,
} from "../../db/test/fixtures.ts";
import { dbTeste } from "../../db/test/setup.ts";
import type { Contexto } from "../src/contexto.ts";

export async function preparar(codigo: string) {
  const escritorioId = (await criarEscritorio(dbTeste, { codigo })).id;
  await garantirUsuarioTeste(dbTeste, 1);
  const ctx: Contexto = {
    db: dbTeste,
    escritorioId: Number(escritorioId),
    requestId: codigo,
    agora: new Date("2026-11-20T02:30:00Z"),
    usuario: { id: 1, isAdmin: true, isSocio: false, nome: "Teste" },
    permissoes: new Set(),
  };
  const cliente = await criarCliente(dbTeste, escritorioId);
  const profissional = await criarProfissional(dbTeste, escritorioId);
  const [receber, pagar] = await dbTeste
    .insert(tipoConta)
    .values([
      { escritorioId, codigo: "receber", nome: "Receber" },
      { escritorioId, codigo: "pagar", nome: "Pagar" },
    ])
    .returning();
  const [categoria, categoriaPagar] = await dbTeste
    .insert(categoriaConta)
    .values([
      { escritorioId, tipoContaId: receber.id, nome: "Serviços" },
      { escritorioId, tipoContaId: pagar.id, nome: "Despesas" },
    ])
    .returning();
  const [padrao] = await dbTeste
    .insert(tipoDocFinanceiroPadrao)
    .values({
      escritorioId,
      codigo: "manual",
      nome: "Manual",
    })
    .returning();
  const [documento, documentoPagar] = await dbTeste
    .insert(tipoDocumentoFinanceiro)
    .values([
      {
        escritorioId,
        tipoContaId: receber.id,
        padraoId: padrao.id,
        nome: "Manual",
        codigo: "MAN",
        geraCodigo: true,
      },
      {
        escritorioId,
        tipoContaId: pagar.id,
        padraoId: padrao.id,
        nome: "Manual",
        codigo: "Cust",
      },
    ])
    .returning();
  const [boleto] = await dbTeste
    .insert(tipoPagamento)
    .values({
      escritorioId,
      codigo: "boleto",
      nome: "Boleto",
    })
    .returning();
  await dbTeste.insert(tipoPagamento).values({ escritorioId, codigo: "transferencia", nome: "Transferência" });
  await dbTeste.insert(financeiroConfiguracao).values({
    escritorioId, repasseCategoriaContaId: categoriaPagar.id, repasseTipoDocumentoId: documentoPagar.id,
  });
  return {
    ctx,
    escritorioId,
    cliente,
    profissional,
    boleto,
    documentoPagar,
    categoriaPagar,
    dados: {
      tipo: "receber" as const,
      pessoaId: cliente.id,
      categoriaContaId: categoria.id,
      tipoDocumentoFinanceiroId: documento.id,
      descricao: "Serviço",
      plano: {
        forma: "simples" as const,
        valor: "100.00",
        vencimento: "2026-09-15",
        tipoPagamentoId: boleto.id,
      },
      profissionais: [
        { pessoaId: profissional.id, valor: "100.00", percentual: "100" },
      ],
    },
  };
}

export function parcelas(escritorioId: bigint, contaId: bigint) {
  return dbTeste
    .select()
    .from(lancamento)
    .where(
      and(
        eq(lancamento.escritorioId, escritorioId),
        eq(lancamento.contaId, contaId),
      ),
    )
    .orderBy(asc(lancamento.parcela));
}

export async function fixture(nome: string) {
  const base = await preparar(nome);
  const { escritorioId, boleto } = base;
  base.ctx.agora = new Date("2026-11-20T15:00:00Z");
  const [dinheiro, bancario] = await dbTeste
    .insert(tipoContaCaixa)
    .values([
      { escritorioId, nome: "Dinheiro", codigo: "dinheiro" },
      { escritorioId, nome: "Banco", codigo: "banco" },
    ])
    .returning();
  const [principal, reserva] = await dbTeste
    .insert(contaCaixa)
    .values([
      {
        escritorioId,
        nome: "Principal",
        tipoContaCaixaId: dinheiro.id,
        dtInicial: "2026-11-01",
        saldoInicial: "0.00",
        saldo: "0.00",
      },
      {
        escritorioId,
        nome: "Reserva",
        tipoContaCaixaId: dinheiro.id,
        dtInicial: "2026-11-02",
        saldoInicial: "500.00",
        saldo: "500.00",
      },
    ])
    .returning();
  await dbTeste
    .insert(tipoExtrato)
    .values(
      (["receber", "pagar", "entrada", "saida", "transferencia"] as const).map(
        (codigo) => ({ escritorioId, codigo, nome: codigo }),
      ),
    );
  const [cheque] = await dbTeste
    .insert(tipoPagamento)
    .values({ escritorioId, codigo: "cheque", nome: "Cheque" })
    .returning();
  const dadosBaixa = {
    contaCaixaId: principal.id,
    tipoPagamentoId: boleto.id,
    dataBaixa: "2026-11-19",
  };
  return {
    ...base,
    principal,
    reserva,
    dinheiro,
    bancario,
    cheque,
    dadosBaixa,
  };
}

export async function saldo(escritorioId: bigint, caixaId: bigint) {
  const [caixa] = await dbTeste
    .select()
    .from(contaCaixa)
    .where(
      and(
        eq(contaCaixa.escritorioId, escritorioId),
        eq(contaCaixa.id, caixaId),
      ),
    );
  return [caixa.saldo, caixa.saldoNaoCompensado];
}
