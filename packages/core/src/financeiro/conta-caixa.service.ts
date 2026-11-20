import type { Banco } from "@curciol/db";
import { banco, contaCaixa, extrato, tipoContaCaixa } from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { Money } from "@curciol/shared/money";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { registrarAuditoria } from "../auditoria.ts";
import type { Contexto } from "../contexto.ts";
import type { TransacaoFinanceira } from "./conta.persistencia.ts";
import {
  hojeFinanceiro,
  invalido,
  moedaFinanceira,
  normalizarVencimento,
  valorMonetario,
} from "./conta.regras.ts";

export type ContaCaixa = typeof contaCaixa.$inferSelect;

export function filtroCaixa(escritorioId: bigint, id: bigint) {
  return and(eq(contaCaixa.escritorioId, escritorioId), eq(contaCaixa.id, id));
}

export async function travarCaixas(
  tx: TransacaoFinanceira,
  escritorioId: bigint,
  ids: bigint[],
) {
  const unicos = [...new Set(ids)];
  if (!unicos.length) return new Map<bigint, ContaCaixa>();
  const caixas = await tx
    .select()
    .from(contaCaixa)
    .where(
      and(
        eq(contaCaixa.escritorioId, escritorioId),
        inArray(contaCaixa.id, unicos),
      ),
    )
    .orderBy(asc(contaCaixa.id))
    .for("update");
  if (caixas.length !== unicos.length) {
    throw new ErroNegocio(
      "conta_caixa_nao_encontrada",
      "Conta-caixa não encontrada.",
      404,
    );
  }
  return new Map(caixas.map((caixa) => [caixa.id, caixa]));
}

export function exigirCaixaAtiva(caixa: ContaCaixa) {
  if (!caixa.ativo || caixa.excluidoEm) invalido("A conta-caixa está inativa.");
}

export function validarDataCompensacao(
  ctx: Contexto,
  caixa: ContaCaixa,
  entrada: string,
  dataBaixa: string | null,
) {
  const data = normalizarVencimento(entrada);
  if (data > hojeFinanceiro(ctx.agora))
    invalido("A data de compensação não pode ser superior à data de hoje.");
  if (data <= caixa.dtInicial)
    invalido(
      "A data de compensação deve ser mais recente que o início da conta-caixa.",
    );
  if (dataBaixa && data < dataBaixa)
    invalido("A data de compensação deve ser igual ou posterior à baixa.");
  return data;
}

async function calcularSaldos(
  tx: TransacaoFinanceira,
  escritorioId: bigint,
  caixas: ContaCaixa[],
) {
  if (!caixas.length) return [];
  const totais = await tx
    .select({
      caixaId: extrato.contaCaixaId,
      compensado: sql<string>`coalesce(sum(${extrato.entradaValor} - ${extrato.saidaValor}) filter (where ${extrato.compensado}), 0)`,
      pendente: sql<string>`coalesce(sum(${extrato.entradaValor} - ${extrato.saidaValor}) filter (where not ${extrato.compensado}), 0)`,
    })
    .from(extrato)
    .where(
      and(
        eq(extrato.escritorioId, escritorioId),
        inArray(
          extrato.contaCaixaId,
          caixas.map((caixa) => caixa.id),
        ),
      ),
    )
    .groupBy(extrato.contaCaixaId);
  const porCaixa = new Map(totais.map((t) => [t.caixaId, t]));
  return caixas.map((caixa) => {
    const total = porCaixa.get(caixa.id);
    return {
      contaCaixaId: caixa.id,
      gravado: {
        saldo: caixa.saldo,
        saldoNaoCompensado: caixa.saldoNaoCompensado,
      },
      calculado: {
        saldo: Money.of(caixa.saldoInicial)
          .plus(total?.compensado ?? "0")
          .toString(),
        saldoNaoCompensado: Money.of(total?.pendente ?? "0").toString(),
      },
    };
  });
}

export async function recalcularSaldos(
  tx: TransacaoFinanceira,
  ctx: Contexto,
  caixas: ReadonlyMap<bigint, ContaCaixa>,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const resultados = await calcularSaldos(tx, escritorioId, [
    ...caixas.values(),
  ]);
  for (const { contaCaixaId, calculado } of resultados) {
    await tx
      .update(contaCaixa)
      .set({
        saldo: valorMonetario(Money.of(calculado.saldo)),
        saldoNaoCompensado: valorMonetario(
          Money.of(calculado.saldoNaoCompensado),
        ),
        atualizadoEm: ctx.agora,
        atualizadoPor: BigInt(ctx.usuario.id),
      })
      .where(filtroCaixa(escritorioId, contaCaixaId));
  }
}

export async function conferirSaldos(db: Banco, escritorioId: bigint) {
  return db.transaction(
    async (tx) => {
      const caixas = await tx
        .select()
        .from(contaCaixa)
        .where(eq(contaCaixa.escritorioId, escritorioId));
      const resultados = await calcularSaldos(tx, escritorioId, caixas);
      return resultados.filter(
        ({ gravado, calculado }) =>
          gravado.saldo !== calculado.saldo ||
          gravado.saldoNaoCompensado !== calculado.saldoNaoCompensado,
      );
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

type DadosCaixa = {
  tipoContaCaixaId: bigint;
  nome: string;
  dtInicial: string;
  saldoInicial: string;
  ativo?: boolean;
  bancoId?: bigint | null;
  codigoAgencia?: string | null;
  codigoConta?: string | null;
  descricaoAgencia?: string | null;
};

export async function salvarContaCaixa(
  ctx: Contexto,
  dados: DadosCaixa,
  id?: bigint,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const nome = dados.nome.trim();
  if (!nome || nome.length > 255) invalido("Informe o nome da conta-caixa.");
  const dtInicial = normalizarVencimento(dados.dtInicial);
  const saldoInicial = valorMonetario(moedaFinanceira(dados.saldoInicial));
  return ctx.db.transaction(async (tx) => {
    const antes =
      id === undefined
        ? undefined
        : (await travarCaixas(tx, escritorioId, [id])).get(id);
    if (antes?.excluidoEm)
      throw new ErroNegocio(
        "conta_caixa_nao_encontrada",
        "Conta-caixa não encontrada.",
        404,
      );
    const [tipo] = await tx
      .select({ codigo: tipoContaCaixa.codigo })
      .from(tipoContaCaixa)
      .where(
        and(
          eq(tipoContaCaixa.escritorioId, escritorioId),
          eq(tipoContaCaixa.id, dados.tipoContaCaixaId),
          isNull(tipoContaCaixa.excluidoEm),
        ),
      );
    if (!tipo) invalido("Tipo de conta-caixa inválido.");
    const bancaria = tipo.codigo === "banco";
    const bancoId = bancaria ? dados.bancoId : null;
    const codigoAgencia = bancaria ? dados.codigoAgencia?.trim() : null;
    const codigoConta = bancaria ? dados.codigoConta?.trim() : null;
    const descricaoAgencia = bancaria
      ? dados.descricaoAgencia?.trim() || null
      : null;
    if (bancaria) {
      if (!bancoId) invalido("O campo Banco é obrigatório.");
      if (!codigoAgencia || codigoAgencia.length > 10)
        invalido("Informe uma agência válida.");
      if (!codigoConta || codigoConta.length > 30)
        invalido("Informe uma conta válida.");
      await validarBanco(tx, bancoId);
    }
    if (descricaoAgencia && descricaoAgencia.length > 255)
      invalido("A descrição da agência excede 255 caracteres.");
    const valores = {
      nome,
      dtInicial,
      saldoInicial,
      ativo: dados.ativo ?? false,
      tipoContaCaixaId: dados.tipoContaCaixaId,
      bancoId,
      codigoAgencia,
      codigoConta,
      descricaoAgencia,
    };
    let caixa: ContaCaixa;
    if (antes) {
      [caixa] = await tx
        .update(contaCaixa)
        .set(valores)
        .where(filtroCaixa(escritorioId, antes.id))
        .returning();
      await recalcularSaldos(tx, ctx, new Map([[caixa.id, caixa]]));
      [caixa] = await tx
        .select()
        .from(contaCaixa)
        .where(filtroCaixa(escritorioId, caixa.id));
    } else {
      [caixa] = await tx
        .insert(contaCaixa)
        .values({
          ...valores,
          escritorioId,
          saldo: saldoInicial,
          criadoPor: BigInt(ctx.usuario.id),
          criadoEm: ctx.agora,
        })
        .returning();
    }
    await registrarAuditoria(tx, ctx, {
      entidade: "conta_caixa",
      entidadeId: caixa.id,
      acao: antes ? "alterar" : "criar",
      antes,
      depois: caixa,
    });
    return caixa;
  });
}

export async function validarBanco(tx: TransacaoFinanceira, id: bigint) {
  const [instituicao] = await tx
    .select({ id: banco.id })
    .from(banco)
    .where(and(eq(banco.id, id), isNull(banco.excluidoEm)));
  if (!instituicao) invalido("Banco inválido.");
}
