import { and, eq } from "drizzle-orm";
import type { Banco } from "../client.ts";
import {
  tipoConta,
  tipoContaCaixa,
  tipoDocFinanceiroPadrao,
  tipoDocumentoFinanceiro,
  tipoExtrato,
  tipoPagamento,
  categoriaConta,
  financeiroConfiguracao,
} from "../schema/financeiro.ts";

type Transacao = Parameters<Parameters<Banco["transaction"]>[0]>[0];

export async function semearFinanceiro(tx: Transacao, escritorioId: bigint) {
  await tx
    .insert(tipoConta)
    .values([
      { escritorioId, codigo: "receber", nome: "Receber" },
      { escritorioId, codigo: "pagar", nome: "Pagar" },
      { escritorioId, codigo: "ambos", nome: "Receber e pagar" },
    ])
    .onConflictDoNothing();
  await tx
    .insert(tipoContaCaixa)
    .values([
      { escritorioId, codigo: "banco", nome: "Banco" },
      { escritorioId, codigo: "dinheiro", nome: "Dinheiro" },
    ])
    .onConflictDoNothing();
  await tx
    .insert(tipoExtrato)
    .values([
      { escritorioId, codigo: "receber", nome: "Recebimento" },
      { escritorioId, codigo: "pagar", nome: "Pagamento" },
      { escritorioId, codigo: "transferencia", nome: "Transferência" },
      { escritorioId, codigo: "entrada", nome: "Entrada" },
      { escritorioId, codigo: "saida", nome: "Saída" },
    ])
    .onConflictDoNothing();
  await tx
    .insert(tipoPagamento)
    .values([
      { escritorioId, codigo: "boleto", nome: "Boleto" },
      { escritorioId, codigo: "pix", nome: "Pix" },
      { escritorioId, codigo: "transferencia", nome: "Transferência" },
      { escritorioId, codigo: "cheque", nome: "Cheque" },
      { escritorioId, codigo: "dinheiro", nome: "Dinheiro" },
    ])
    .onConflictDoNothing();
  await tx
    .insert(tipoDocFinanceiroPadrao)
    .values([
      { escritorioId, codigo: "manual", nome: "Manual" },
      { escritorioId, codigo: "atendimento", nome: "Atendimento" },
      { escritorioId, codigo: "repasse", nome: "Repasse" },
    ])
    .onConflictDoNothing();
  const tipos = await tx
    .select()
    .from(tipoConta)
    .where(eq(tipoConta.escritorioId, escritorioId));
  const padroes = await tx
    .select()
    .from(tipoDocFinanceiroPadrao)
    .where(eq(tipoDocFinanceiroPadrao.escritorioId, escritorioId));
  const manual = padroes.find((p) => p.codigo === "manual")!;
  const atendimento = padroes.find((p) => p.codigo === "atendimento")!;
  const ambos = tipos.find((p) => p.codigo === "ambos")!;
  const receber = tipos.find((p) => p.codigo === "receber")!;
  const pagar = tipos.find((p) => p.codigo === "pagar")!;
  const repasse = padroes.find((p) => p.codigo === "repasse")!;
  await tx
    .insert(tipoDocumentoFinanceiro)
    .values([
      {
        escritorioId,
        padraoId: manual.id,
        tipoContaId: ambos.id,
        codigo: "MAN",
        nome: "Manual",
        geraCodigo: true,
      },
      {
        escritorioId,
        padraoId: atendimento.id,
        tipoContaId: receber.id,
        codigo: "ATD",
        nome: "Atendimento",
        geraCodigo: true,
      },
      {
        escritorioId,
        padraoId: repasse.id,
        tipoContaId: pagar.id,
        codigo: "REP",
        nome: "Repasse a colaborador",
        geraCodigo: true,
      },
    ])
    .onConflictDoNothing();
  await tx
    .insert(categoriaConta)
    .values([
      {
        escritorioId,
        tipoContaId: ambos.id,
        codigo: "geral",
        nome: "Geral",
      },
      {
        escritorioId,
        tipoContaId: receber.id,
        codigo: "recebimentos-agendamentos",
        nome: "Recebimentos de agendamentos",
      },
      {
        escritorioId,
        tipoContaId: receber.id,
        codigo: "receita-servicos",
        nome: "Receita de serviços",
      },
      {
        escritorioId,
        tipoContaId: pagar.id,
        codigo: "repasses-colaboradores",
        nome: "Repasses a colaboradores",
      },
    ])
    .onConflictDoNothing();
  const [categoria] = await tx
    .select({ id: categoriaConta.id })
    .from(categoriaConta)
    .where(
      and(
        eq(categoriaConta.escritorioId, escritorioId),
        eq(categoriaConta.codigo, "repasses-colaboradores"),
      ),
    );
  const [documento] = await tx
    .select({ id: tipoDocumentoFinanceiro.id })
    .from(tipoDocumentoFinanceiro)
    .where(
      and(
        eq(tipoDocumentoFinanceiro.escritorioId, escritorioId),
        eq(tipoDocumentoFinanceiro.codigo, "REP"),
      ),
    );
  await tx
    .insert(financeiroConfiguracao)
    .values({
      escritorioId,
      repasseCategoriaContaId: categoria.id,
      repasseTipoDocumentoId: documento.id,
    })
    .onConflictDoNothing();
}
