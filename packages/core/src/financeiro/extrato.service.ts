import { categoriaConta, extrato, tipoExtrato } from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { registrarAuditoria } from "../auditoria.ts";
import type { Contexto } from "../contexto.ts";
import {
  exigirCaixaAtiva,
  recalcularSaldos,
  travarCaixas,
  validarDataCompensacao,
  type ContaCaixa,
} from "./conta-caixa.service.ts";
import type { TransacaoFinanceira } from "./conta.persistencia.ts";
import {
  conflito,
  hojeFinanceiro,
  invalido,
  moedaFinanceira,
  normalizarVencimento,
  valorMonetario,
  zero,
} from "./conta.regras.ts";
import { exigirAcaoFinanceira } from "./permissoes-financeiras.ts";

export type Movimento = typeof extrato.$inferSelect;
type TipoMovimento = typeof tipoExtrato.$inferSelect.codigo;
type NovoMovimento = Omit<
  typeof extrato.$inferInsert,
  | "escritorioId"
  | "tipoExtratoId"
  | "criadoPor"
  | "criadoEm"
  | "dataLancamento"
  | "compensado"
>;
type CamposManuais = {
  valor: string;
  historico?: string;
  categoriaContaId?: bigint | null;
  dataPrevisaoCompensacao?: string | null;
  dataCompensacao?: string | null;
};
type MovimentoManual = CamposManuais & { contaCaixaId: bigint } & (
    { tipo: "entrada" | "saida" } | { tipo: "transferencia"; destinoId: bigint }
  );

export function filtroExtrato(escritorioId: bigint, id: bigint) {
  return and(eq(extrato.escritorioId, escritorioId), eq(extrato.id, id));
}

export function exigirMotivo(motivo: string) {
  const texto = motivo.trim();
  if (!texto || texto.length > 300)
    invalido("Informe o motivo com até 300 caracteres.");
  return texto;
}

export function validarHistorico(historico?: string) {
  const texto = historico?.trim();
  if (texto && texto.length > 3000)
    invalido("O histórico excede 3000 caracteres.");
  return texto || null;
}

export async function registrarExtrato(
  tx: TransacaoFinanceira,
  ctx: Contexto,
  tipo: TipoMovimento,
  dados: NovoMovimento,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const [registro] = await tx
    .select({ id: tipoExtrato.id })
    .from(tipoExtrato)
    .where(
      and(
        eq(tipoExtrato.escritorioId, escritorioId),
        eq(tipoExtrato.codigo, tipo),
        isNull(tipoExtrato.excluidoEm),
      ),
    );
  if (!registro) invalido("Configure o tipo de extrato neste escritório.");
  const [novo] = await tx
    .insert(extrato)
    .values({
      ...dados,
      tipoExtratoId: registro.id,
      escritorioId,
      compensado: dados.dataCompensacao != null,
      dataLancamento: hojeFinanceiro(ctx.agora),
      criadoPor: BigInt(ctx.usuario.id),
      criadoEm: ctx.agora,
    })
    .returning();
  await registrarAuditoria(tx, ctx, {
    entidade: "extrato",
    entidadeId: novo.id,
    acao: "criar",
    depois: novo,
  });
  return novo;
}

async function validarCategoriaExtrato(
  tx: TransacaoFinanceira,
  escritorioId: bigint,
  id?: bigint | null,
) {
  if (id == null) return;
  const [categoria] = await tx
    .select({ id: categoriaConta.id })
    .from(categoriaConta)
    .where(
      and(
        eq(categoriaConta.escritorioId, escritorioId),
        eq(categoriaConta.id, id),
        isNull(categoriaConta.excluidoEm),
      ),
    );
  if (!categoria) invalido("Categoria inválida.");
}

function valorMovimentoManual(texto: string) {
  const valor = moedaFinanceira(texto);
  if (valor.compare(zero) <= 0) invalido("Informe um valor maior que zero.");
  return valorMonetario(valor);
}

function montarValoresManuais(campos: CamposManuais) {
  return {
    historico: validarHistorico(campos.historico),
    categoriaContaId: campos.categoriaContaId ?? null,
    dataPrevisaoCompensacao: campos.dataPrevisaoCompensacao
      ? normalizarVencimento(campos.dataPrevisaoCompensacao)
      : null,
  };
}

function vincularTransferencia(
  tx: TransacaoFinanceira,
  origem: Movimento,
  destino: Movimento,
) {
  return tx
    .update(extrato)
    .set({ extratoVinculadoId: destino.id })
    .where(filtroExtrato(origem.escritorioId, origem.id))
    .returning();
}

export async function registrarMovimentoManual(
  ctx: Contexto,
  dados: MovimentoManual,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const valor = valorMovimentoManual(dados.valor);
  const valores = montarValoresManuais(dados);
  const caixasIds = [dados.contaCaixaId];
  if (dados.tipo === "transferencia") {
    if (dados.contaCaixaId === dados.destinoId)
      invalido("Selecione contas-caixa diferentes.");
    caixasIds.push(dados.destinoId);
  }
  return ctx.db.transaction(async (tx) => {
    await validarCategoriaExtrato(tx, escritorioId, valores.categoriaContaId);
    const caixas = await travarCaixas(tx, escritorioId, caixasIds);
    const origem = caixas.get(dados.contaCaixaId)!;
    const destino =
      dados.tipo === "transferencia" ? caixas.get(dados.destinoId)! : null;
    for (const caixa of caixas.values()) {
      exigirCaixaAtiva(caixa);
      if (dados.dataCompensacao)
        validarDataCompensacao(ctx, caixa, dados.dataCompensacao, null);
    }
    const dataCompensacao = dados.dataCompensacao
      ? normalizarVencimento(dados.dataCompensacao)
      : null;
    const primeiro = await registrarExtrato(tx, ctx, dados.tipo, {
      ...valores,
      contaCaixaId: origem.id,
      transferenciaContaCaixaId: destino?.id,
      entradaValor: dados.tipo === "entrada" ? valor : "0.00",
      saidaValor: dados.tipo === "entrada" ? "0.00" : valor,
      dataCompensacao,
    });
    const movimentos = [primeiro];
    if (destino) {
      const segundo = await registrarExtrato(tx, ctx, "transferencia", {
        ...valores,
        contaCaixaId: destino.id,
        transferenciaContaCaixaId: origem.id,
        extratoVinculadoId: primeiro.id,
        entradaValor: valor,
        dataCompensacao,
      });
      const [vinculado] = await vincularTransferencia(tx, primeiro, segundo);
      await registrarAuditoria(tx, ctx, {
        entidade: "extrato",
        entidadeId: primeiro.id,
        acao: "alterar",
        antes: primeiro,
        depois: vinculado,
      });
      movimentos[0] = vinculado;
      movimentos.push(segundo);
    }
    await recalcularSaldos(tx, ctx, caixas);
    return movimentos;
  });
}

async function localizarExtratos(
  tx: TransacaoFinanceira,
  escritorioId: bigint,
  ids: bigint[],
  trava = false,
) {
  const consulta = tx
    .select()
    .from(extrato)
    .where(
      and(eq(extrato.escritorioId, escritorioId), inArray(extrato.id, ids)),
    )
    .orderBy(asc(extrato.id));
  const movimentos = await (trava ? consulta.for("update") : consulta);
  if (movimentos.length !== ids.length) {
    throw new ErroNegocio(
      "extrato_nao_encontrado",
      "Movimento do extrato não encontrado.",
      404,
    );
  }
  return movimentos;
}

export async function travarExtratos(
  tx: TransacaoFinanceira,
  ctx: Contexto,
  selecionados: bigint[],
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const ids = [...new Set(selecionados)];
  if (!ids.length) invalido("Marque as linhas do extrato.");
  const amostra = await localizarExtratos(tx, escritorioId, ids);
  const comVinculos = [
    ...new Set([
      ...ids,
      ...amostra.flatMap((m) =>
        m.extratoVinculadoId === null ? [] : [m.extratoVinculadoId],
      ),
    ]),
  ];
  const descobertos = await localizarExtratos(tx, escritorioId, comVinculos);
  const caixas = await travarCaixas(
    tx,
    escritorioId,
    descobertos.map((m) => m.contaCaixaId),
  );
  const movimentos = await localizarExtratos(
    tx,
    escritorioId,
    comVinculos,
    true,
  );
  return { movimentos, caixas };
}

export function exigirMovimentoEmVigor(movimento: Movimento) {
  if (movimento.canceladoEm || movimento.estornoDeId !== null)
    conflito("Este movimento já foi estornado.");
}

async function exigirMovimentosManuais(
  tx: TransacaoFinanceira,
  escritorioId: bigint,
  movimentos: Movimento[],
) {
  const tipos = await tx
    .select({ id: tipoExtrato.id, codigo: tipoExtrato.codigo })
    .from(tipoExtrato)
    .where(
      and(
        eq(tipoExtrato.escritorioId, escritorioId),
        inArray(
          tipoExtrato.id,
          movimentos.map((movimento) => movimento.tipoExtratoId),
        ),
      ),
    );
  const codigos = new Map(tipos.map(({ id, codigo }) => [id, codigo]));
  for (const movimento of movimentos) {
    exigirMovimentoEmVigor(movimento);
    const codigo = codigos.get(movimento.tipoExtratoId);
    if (
      movimento.lancamentoId !== null ||
      movimento.compensado ||
      (codigo !== "entrada" && codigo !== "saida" && codigo !== "transferencia")
    ) {
      conflito("Este lançamento do extrato não pode ser alterado ou excluído.");
    }
  }
  return codigos;
}

export async function editarMovimentoManual(
  ctx: Contexto,
  id: bigint,
  campos: CamposManuais,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const valor = valorMovimentoManual(campos.valor);
  return ctx.db.transaction(async (tx) => {
    const { caixas, movimentos } = await travarExtratos(tx, ctx, [id]);
    const codigos = await exigirMovimentosManuais(tx, escritorioId, movimentos);
    await validarCategoriaExtrato(tx, escritorioId, campos.categoriaContaId);
    const alterados: Movimento[] = [];
    for (const antes of movimentos) {
      const caixa = caixas.get(antes.contaCaixaId)!;
      exigirCaixaAtiva(caixa);
      const codigo = codigos.get(antes.tipoExtratoId);
      const entrada =
        codigo === "entrada" ||
        (codigo === "transferencia" && antes.entradaValor !== "0.00");
      const dataCompensacao = campos.dataCompensacao
        ? validarDataCompensacao(ctx, caixa, campos.dataCompensacao, null)
        : null;
      const [depois] = await tx
        .update(extrato)
        .set({
          historico:
            campos.historico === undefined
              ? antes.historico
              : validarHistorico(campos.historico),
          categoriaContaId:
            campos.categoriaContaId === undefined
              ? antes.categoriaContaId
              : campos.categoriaContaId,
          dataPrevisaoCompensacao:
            campos.dataPrevisaoCompensacao === undefined
              ? antes.dataPrevisaoCompensacao
              : campos.dataPrevisaoCompensacao &&
                normalizarVencimento(campos.dataPrevisaoCompensacao),
          dataCompensacao,
          compensado: dataCompensacao !== null,
          entradaValor: entrada ? valor : "0.00",
          saidaValor: entrada ? "0.00" : valor,
          atualizadoEm: ctx.agora,
          atualizadoPor: BigInt(ctx.usuario.id),
        })
        .where(filtroExtrato(escritorioId, antes.id))
        .returning();
      await registrarAuditoria(tx, ctx, {
        entidade: "extrato",
        entidadeId: antes.id,
        acao: "alterar",
        antes,
        depois,
      });
      alterados.push(depois);
    }
    await recalcularSaldos(tx, ctx, caixas);
    return alterados;
  });
}

export async function estornarExtratos(
  tx: TransacaoFinanceira,
  ctx: Contexto,
  movimentos: Movimento[],
  motivo: string,
) {
  const estornos = new Map<bigint, Movimento>();
  const hoje = hojeFinanceiro(ctx.agora);
  const usuarioId = BigInt(ctx.usuario.id);
  for (const antes of movimentos) {
    exigirMovimentoEmVigor(antes);
    const [origem] = await tx
      .update(extrato)
      .set({
        canceladoEm: ctx.agora,
        canceladoPor: usuarioId,
        motivoCancelamento: motivo,
        atualizadoEm: ctx.agora,
        atualizadoPor: usuarioId,
      })
      .where(filtroExtrato(antes.escritorioId, antes.id))
      .returning();
    const [estorno] = await tx
      .insert(extrato)
      .values({
        escritorioId: antes.escritorioId,
        contaCaixaId: antes.contaCaixaId,
        tipoExtratoId: antes.tipoExtratoId,
        lancamentoId: antes.lancamentoId,
        categoriaContaId: antes.categoriaContaId,
        transferenciaContaCaixaId: antes.transferenciaContaCaixaId,
        estornoDeId: antes.id,
        entradaValor: antes.saidaValor,
        saidaValor: antes.entradaValor,
        dataLancamento: hoje,
        compensado: antes.compensado,
        dataCompensacao: antes.compensado ? hoje : null,
        historico: motivo,
        criadoPor: usuarioId,
        criadoEm: ctx.agora,
      })
      .returning();
    estornos.set(antes.id, estorno);
    await registrarAuditoria(tx, ctx, {
      entidade: "extrato",
      entidadeId: antes.id,
      acao: "estornar",
      antes,
      depois: { original: origem, estornoId: estorno.id, motivo },
    });
  }
  for (const movimento of movimentos) {
    if (movimento.extratoVinculadoId === null) continue;
    const origem = estornos.get(movimento.id)!;
    const destino = estornos.get(movimento.extratoVinculadoId);
    if (!destino) conflito("A transferência deve ser estornada por inteiro.");
    const [atualizado] = await vincularTransferencia(tx, origem, destino);
    estornos.set(movimento.id, atualizado);
  }
  return [...estornos.values()];
}

export async function estornarMovimentoManual(
  ctx: Contexto,
  id: bigint,
  justificativa: string,
) {
  return ctx.db.transaction(async (tx) => {
    await exigirAcaoFinanceira(tx, ctx, "excluir");
    const motivo = exigirMotivo(justificativa);
    const { caixas, movimentos } = await travarExtratos(tx, ctx, [id]);
    await exigirMovimentosManuais(tx, BigInt(ctx.escritorioId), movimentos);
    const estornos = await estornarExtratos(tx, ctx, movimentos, motivo);
    await recalcularSaldos(tx, ctx, caixas);
    return estornos;
  });
}

export async function atualizarCompensacao(
  tx: TransacaoFinanceira,
  ctx: Contexto,
  movimentos: Movimento[],
  caixas: ReadonlyMap<bigint, ContaCaixa>,
  op: { data: string; aceitarCaixaInativa?: boolean } | { motivo: string },
) {
  const compensar = "data" in op;
  const novas: Movimento[] = [];
  for (const antes of movimentos) {
    exigirMovimentoEmVigor(antes);
    const caixa = caixas.get(antes.contaCaixaId)!;
    if ("data" in op && !op.aceitarCaixaInativa) exigirCaixaAtiva(caixa);
    if (antes.compensado === compensar) {
      conflito(
        compensar
          ? "Selecione uma transação que não esteja compensada."
          : "Selecione uma transação que esteja compensada.",
      );
    }
    const data =
      "data" in op
        ? validarDataCompensacao(ctx, caixa, op.data, antes.dataBaixa)
        : null;
    const [depois] = await tx
      .update(extrato)
      .set({
        compensado: compensar,
        dataCompensacao: data,
        atualizadoEm: ctx.agora,
        atualizadoPor: BigInt(ctx.usuario.id),
      })
      .where(filtroExtrato(antes.escritorioId, antes.id))
      .returning();
    await registrarAuditoria(tx, ctx, {
      entidade: "extrato",
      entidadeId: antes.id,
      acao: "acao_especial",
      antes,
      depois: { ...depois, motivo: "motivo" in op ? op.motivo : undefined },
    });
    novas.push(depois);
  }
  await recalcularSaldos(tx, ctx, caixas);
  return novas;
}

export async function compensarExtratos(
  ctx: Contexto,
  ids: bigint[],
  data: string,
) {
  return ctx.db.transaction(async (tx) => {
    const { caixas, movimentos } = await travarExtratos(tx, ctx, ids);
    return atualizarCompensacao(tx, ctx, movimentos, caixas, { data });
  });
}

export async function descompensarExtratos(
  ctx: Contexto,
  ids: bigint[],
  justificativa: string,
) {
  return ctx.db.transaction(async (tx) => {
    await exigirAcaoFinanceira(tx, ctx, "descompensar");
    const motivo = exigirMotivo(justificativa);
    const { caixas, movimentos } = await travarExtratos(tx, ctx, ids);
    return atualizarCompensacao(tx, ctx, movimentos, caixas, { motivo });
  });
}
