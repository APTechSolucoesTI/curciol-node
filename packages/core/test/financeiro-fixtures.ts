import {
  categoriaConta,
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
