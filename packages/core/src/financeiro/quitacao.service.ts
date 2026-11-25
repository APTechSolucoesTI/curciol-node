import {
  conta,
  extrato,
  lancamento,
  lancamentoProfissional,
  lancamentoProfissionalAjuste,
  tipoConta,
  tipoPagamento,
  tokenUsoUnico,
} from "@curciol/db/schema";
import { formatarBR } from "@curciol/shared/datas";
import { ErroNegocio } from "@curciol/shared/erros";
import { Money } from "@curciol/shared/money";
import { and, asc, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import { gerarToken, hashToken, tokenValido } from "../acesso/token.service.ts";
import { registrarAuditoria } from "../auditoria.ts";
import type { Contexto } from "../contexto.ts";
import {
  exigirCaixaAtiva,
  recalcularSaldos,
  travarCaixas,
  validarBanco,
  validarDataCompensacao,
} from "./conta-caixa.service.ts";
import {
  filtroConta,
  filtroParcela,
  obterParcelas,
  recalcularConta,
  travarConta,
  type Conta,
  type TransacaoFinanceira,
} from "./conta.persistencia.ts";
import {
  conflito,
  exigirContaContratoEditavel,
  hojeFinanceiro,
  invalido,
  moedaFinanceira,
  normalizarVencimento,
  parcelaAberta,
  somarValores,
  valorMonetario,
  zero,
  type Parcela,
} from "./conta.regras.ts";
import {
  estornarExtratos,
  exigirMotivo,
  exigirMovimentoEmVigor,
  registrarExtrato,
  travarExtratos,
  validarHistorico,
  type Movimento,
} from "./extrato.service.ts";
import { exigirAcaoFinanceira } from "./permissoes-financeiras.ts";
import {
  exigirContaGeradaEditavel,
  registrarRecebimentoLevantamento,
  retirarRecebimentoLevantamento,
} from "../levantamentos/levantamento-baixas.ts";
import { gerarRepassesPorRecebimento, removerRepassesDoRecebimento } from "../levantamentos/repasse.service.ts";

type Distribuicao =
  { modo: "proporcional" } | { modo: "profissional"; pessoaId: bigint };
type DadosBaixa = {
  contaCaixaId: bigint;
  tipoPagamentoId: bigint;
  dataBaixa: string;
  compensado?: boolean;
  caixaDataCompensacao?: string;
  chequeNumero?: string;
  chequeBancoId?: bigint;
  historico?: string;
  desconto?: string;
  distribuicao?: Distribuicao;
  tokenConfirmacao?: string;
};
export type DadosQuitacao = DadosBaixa & { acrescimo?: string };
export type DadosQuitacaoParcial = DadosBaixa & { valor: string };

const finalidadeConfirmacao = "confirmar_ajuste_financeiro";

export class ConfirmacaoDeAjuste extends ErroNegocio {
  constructor(readonly tokenConfirmacao: string) {
    super(
      "confirmar_ajuste_financeiro",
      "Confirme o ajuste que deixa um profissional com valor negativo.",
      409,
    );
  }
}

type Rateio = typeof lancamentoProfissional.$inferSelect;
type Ajuste = { rateio: Rateio; tipo: "acrescimo" | "desconto"; valor: Money };

async function localizarParcela(
  tx: TransacaoFinanceira,
  atual: Conta,
  id: bigint,
) {
  const parcelas = await obterParcelas(tx, atual);
  const parcela = parcelas.find((p) => p.id === id);
  if (!parcela)
    throw new ErroNegocio(
      "lancamento_nao_encontrado",
      "Lançamento não encontrado.",
      404,
    );
  return parcela;
}

function validarParcelaParaBaixa(atual: Conta, parcela: Parcela) {
  if (atual.canceladoEm || parcela.canceladoEm)
    conflito("Essa parcela está cancelada.");
  if (parcela.dtPagamento)
    conflito(
      "Esse lançamento já foi quitado em " + formatarBR(parcela.dtPagamento),
    );
}

function valorDoAjuste(entrada: string | undefined, rotulo: string) {
  const valor = entrada?.trim() ? moedaFinanceira(entrada) : zero;
  if (valor.compare(zero) < 0)
    invalido("O " + rotulo + " não pode ser negativo.");
  valorMonetario(valor);
  return valor;
}

function calcularBaixa(
  parcela: Parcela,
  dados: DadosQuitacao | DadosQuitacaoParcial,
) {
  const base = Money.of(parcela.valorTotal);
  const disponivel = valorDevido(parcela);
  const desconto = valorDoAjuste(dados.desconto, "desconto");
  if ("valor" in dados) {
    const movimentado = moedaFinanceira(dados.valor);
    if (movimentado.compare(zero) <= 0)
      invalido("O valor pago deve ser maior que zero.");
    const abatido = movimentado.plus(desconto);
    if (abatido.compare(disponivel) > 0)
      invalido(
        "O valor pago e o desconto não podem superar o saldo de " +
          disponivel.toFormatoBR() +
          ".",
      );
    if (abatido.equals(disponivel))
      invalido(
        "Esse valor quita completamente a parcela. Utilize a opção Quitar parcela.",
      );
    return {
      movimentado,
      desconto,
      acrescimo: zero,
      total: base.minus(desconto),
      saldo: disponivel.minus(abatido),
    };
  }
  const acrescimo = valorDoAjuste(dados.acrescimo, "acréscimo");
  const antesDesconto = disponivel.plus(acrescimo);
  if (desconto.compare(antesDesconto) > 0)
    invalido("O desconto não pode ser maior que o valor a quitar.");
  return {
    movimentado: antesDesconto.minus(desconto),
    desconto,
    acrescimo,
    total: base.plus(acrescimo).minus(desconto),
    saldo: zero,
  };
}

async function tipoDeConta(tx: TransacaoFinanceira, atual: Conta) {
  const [tipo] = await tx
    .select({ codigo: tipoConta.codigo })
    .from(tipoConta)
    .where(
      and(
        eq(tipoConta.escritorioId, atual.escritorioId),
        eq(tipoConta.id, atual.tipoContaId),
      ),
    );
  if (!tipo || tipo.codigo === "ambos") conflito("Tipo da conta inválido.");
  return tipo.codigo;
}

async function dadosDoCheque(
  tx: TransacaoFinanceira,
  escritorioId: bigint,
  dados: DadosBaixa,
) {
  const [pagamento] = await tx
    .select({ codigo: tipoPagamento.codigo })
    .from(tipoPagamento)
    .where(
      and(
        eq(tipoPagamento.escritorioId, escritorioId),
        eq(tipoPagamento.id, dados.tipoPagamentoId),
        eq(tipoPagamento.ativo, true),
        isNull(tipoPagamento.excluidoEm),
      ),
    );
  if (!pagamento) invalido("Tipo de pagamento inválido.");
  if (pagamento.codigo !== "cheque")
    return { chequeNumero: null, chequeBancoId: null };
  const chequeNumero = dados.chequeNumero?.trim();
  if (!chequeNumero || !dados.chequeBancoId)
    invalido(
      "Os campos Número do cheque e Banco são obrigatórios para pagamento em cheque.",
    );
  if (chequeNumero.length > 100)
    invalido("O número do cheque excede 100 caracteres.");
  await validarBanco(tx, dados.chequeBancoId);
  return { chequeNumero, chequeBancoId: dados.chequeBancoId };
}

function distribuirAjuste(valor: Money, ajustados: Rateio[]): Money[] {
  if (ajustados.length === 1) return [valor];
  const pesos = ajustados.map((p) => p.percentual ?? "0");
  const soma = somarValores(pesos);
  const base = pesos.slice(0, -1).map((p) => valor.times(p).div(soma).round());
  const sobra = base.reduce((resto, parte) => resto.minus(parte), valor);
  return sobra.compare(zero) < 0
    ? valor.ratear(pesos, "ultima")
    : [...base, sobra];
}

async function obterAjustes(
  tx: TransacaoFinanceira,
  p: Parcela,
  acrescimo: Money,
  desconto: Money,
  distribuicao?: Distribuicao,
) {
  if (acrescimo.isZero() && desconto.isZero()) return [];
  const rateios = await tx
    .select()
    .from(lancamentoProfissional)
    .where(
      and(
        eq(lancamentoProfissional.escritorioId, p.escritorioId),
        eq(lancamentoProfissional.lancamentoId, p.id),
      ),
    )
    .orderBy(asc(lancamentoProfissional.id));
  if (!rateios.length) return [];
  let ajustados = rateios;
  if (rateios.length > 1) {
    if (!distribuicao)
      invalido(
        "Informe como o ajuste deve ser distribuído entre os profissionais.",
      );
    if (distribuicao.modo === "profissional") {
      ajustados = rateios.filter((r) => r.pessoaId === distribuicao.pessoaId);
      if (ajustados.length !== 1)
        invalido("O profissional selecionado não pertence a esta parcela.");
    } else {
      ajustados = rateios.filter(
        (r) => Money.of(r.percentual ?? "0").compare(zero) > 0,
      );
      if (!ajustados.length)
        invalido(
          "Os profissionais desta parcela não possuem percentuais válidos para distribuição.",
        );
    }
  }
  const resultado: Ajuste[] = [];
  for (const [tipo, valor] of [
    ["acrescimo", acrescimo],
    ["desconto", desconto],
  ] as const) {
    if (valor.isZero()) continue;
    distribuirAjuste(valor, ajustados).forEach((parte, i) => {
      if (!parte.isZero())
        resultado.push({ rateio: ajustados[i], tipo, valor: parte });
    });
  }
  return resultado;
}

async function deixaNegativo(
  tx: TransacaoFinanceira,
  escritorioId: bigint,
  ajustes: Ajuste[],
) {
  if (!ajustes.length) return false;
  const ids = [...new Set(ajustes.map((a) => a.rateio.id))];
  const valores = new Map(
    ajustes.map((a) => [a.rateio.id, Money.of(a.rateio.valor ?? "0")]),
  );
  const anteriores = await tx
    .select()
    .from(lancamentoProfissionalAjuste)
    .where(
      and(
        eq(lancamentoProfissionalAjuste.escritorioId, escritorioId),
        inArray(lancamentoProfissionalAjuste.lancamentoProfissionalId, ids),
        isNull(lancamentoProfissionalAjuste.estornadoEm),
      ),
    );
  const aplicar = (id: bigint, tipo: Ajuste["tipo"], valor: Money) => {
    const total = valores.get(id)!;
    valores.set(
      id,
      tipo === "desconto" ? total.minus(valor) : total.plus(valor),
    );
  };
  for (const a of anteriores)
    aplicar(a.lancamentoProfissionalId, a.tipo, Money.of(a.valor));
  for (const a of ajustes) aplicar(a.rateio.id, a.tipo, a.valor);
  return [...valores.values()].some((valor) => valor.compare(zero) < 0);
}

async function confirmarAjuste(
  tx: TransacaoFinanceira,
  ctx: Contexto,
  assinatura: string,
  token?: string,
) {
  const usuarioId = BigInt(ctx.usuario.id);
  const escritorio = String(ctx.escritorioId);
  if (!token) {
    const novo = gerarToken();
    await tx.insert(tokenUsoUnico).values({
      hash: hashToken(novo),
      finalidade: finalidadeConfirmacao,
      usuarioId,
      dados: { assinatura, escritorio },
      expiraEm: new Date(ctx.agora.getTime() + 5 * 60_000),
    });
    return novo;
  }
  if (!tokenValido(token))
    conflito("A confirmação expirou. Tente realizar a quitação novamente.");
  const [usado] = await tx
    .update(tokenUsoUnico)
    .set({ usadoEm: ctx.agora })
    .where(
      and(
        eq(tokenUsoUnico.hash, hashToken(token)),
        eq(tokenUsoUnico.finalidade, finalidadeConfirmacao),
        eq(tokenUsoUnico.usuarioId, usuarioId),
        gt(tokenUsoUnico.expiraEm, ctx.agora),
        isNull(tokenUsoUnico.usadoEm),
        sql`${tokenUsoUnico.dados}->>'escritorio' = ${escritorio}`,
        sql`${tokenUsoUnico.dados}->>'assinatura' = ${assinatura}`,
      ),
    )
    .returning({ hash: tokenUsoUnico.hash });
  if (!usado)
    conflito("A confirmação expirou. Tente realizar a quitação novamente.");
  return null;
}

export async function auditarContaBaixa(
  tx: TransacaoFinanceira,
  ctx: Contexto,
  atual: Conta,
) {
  const depois = await recalcularConta(tx, ctx, atual);
  await registrarAuditoria(tx, ctx, {
    entidade: "conta",
    entidadeId: atual.id,
    acao: "alterar",
    antes: atual,
    depois,
  });
  return depois;
}

export function valorDevido(parcela: Pick<Parcela, "saldo" | "valorTotal">) {
  return Money.of(parcela.saldo ?? parcela.valorTotal);
}

export async function gravarBaixa(
  tx: TransacaoFinanceira,
  ctx: Contexto,
  atual: Conta,
  parcela: Parcela,
  entrada: {
    dados: Pick<DadosBaixa, "tipoPagamentoId">;
    tipo: "receber" | "pagar";
    contaCaixaId: bigint;
    dataBaixa: string;
    dataCompensacao: string | null;
    cheque: Awaited<ReturnType<typeof dadosDoCheque>>;
    valores: ReturnType<typeof calcularBaixa>;
    ajuste: Ajuste[];
    historico: string | null;
    parcial: boolean;
    lotePagamentoId?: bigint;
  },
) {
  const {
    contaCaixaId,
    tipo,
    dados,
    dataBaixa,
    dataCompensacao,
    cheque,
    valores,
    ajuste,
    historico,
    parcial,
    lotePagamentoId,
  } = entrada;
  const escritorioId = BigInt(ctx.escritorioId);
  const valor = valorMonetario(valores.movimentado);
  const movimento = await registrarExtrato(tx, ctx, tipo, {
    contaCaixaId,
    lancamentoId: parcela.id,
    categoriaContaId: atual.categoriaContaId,
    dataBaixa,
    descontoBaixa: valores.desconto.toString(),
    dataCompensacao,
    dataPrevisaoCompensacao: parcela.dtVencimento,
    entradaValor: tipo === "receber" ? valor : "0.00",
    saidaValor: tipo === "pagar" ? valor : "0.00",
    historico,
    lotePagamentoId,
  });
  if (ajuste.length) {
    await tx.insert(lancamentoProfissionalAjuste).values(
      ajuste.map((a) => ({
        escritorioId,
        lancamentoProfissionalId: a.rateio.id,
        extratoId: movimento.id,
        tipo: a.tipo,
        valor: a.valor.toString(),
        criadoPor: BigInt(ctx.usuario.id),
        criadoEm: ctx.agora,
      })),
    );
  }
  const [novaParcela] = await tx
    .update(lancamento)
    .set({
      ...cheque,
      tipoPagamentoId: dados.tipoPagamentoId,
      dtPagamento: parcial ? null : dataBaixa,
      extratoId: parcial ? null : movimento.id,
      acrescimo: parcial ? parcela.acrescimo : valores.acrescimo.toString(),
      desconto: parcial ? parcela.desconto : valores.desconto.toString(),
      valorTotal: valorMonetario(valores.total),
      saldo: valorMonetario(valores.saldo),
      atualizadoEm: ctx.agora,
      atualizadoPor: BigInt(ctx.usuario.id),
    })
    .where(filtroParcela(escritorioId, parcela.id))
    .returning();
  await registrarAuditoria(tx, ctx, {
    entidade: "lancamento",
    entidadeId: parcela.id,
    acao: "alterar",
    antes: parcela,
    depois: novaParcela,
  });
  if (tipo === "receber" && atual.requisicaoPagamentoId !== null)
    await registrarRecebimentoLevantamento(tx, ctx, atual, novaParcela, movimento, parcial);
  if (tipo === "receber")
    await gerarRepassesPorRecebimento(tx, ctx, atual, novaParcela, movimento, !parcial);
  return { parcela: novaParcela, movimento };
}

export async function reverterBaixa(
  tx: TransacaoFinanceira,
  ctx: Contexto,
  parcela: Parcela,
  origem: Movimento,
  motivo: string,
  parcial = false,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  exigirMovimentoEmVigor(origem);
  await retirarRecebimentoLevantamento(tx, ctx, parcela, origem, parcial);
  await removerRepassesDoRecebimento(tx, ctx, origem);
  const [movimento] = await estornarExtratos(tx, ctx, [origem], motivo);
  const remanescentes = await tx
    .select({
      entrada: extrato.entradaValor,
      saida: extrato.saidaValor,
    })
    .from(extrato)
    .where(
      and(
        eq(extrato.escritorioId, escritorioId),
        eq(extrato.lancamentoId, parcela.id),
        isNull(extrato.canceladoEm),
        isNull(extrato.estornoDeId),
      ),
    );
  const pagos = remanescentes.reduce(
    (soma, v) => soma.plus(v.entrada).plus(v.saida),
    zero,
  );
  const base = parcial
    ? Money.of(parcela.valorTotal).plus(origem.descontoBaixa)
    : Money.of(parcela.valorTotal)
        .minus(parcela.acrescimo ?? "0")
        .plus(parcela.desconto ?? "0");
  const rateios = await tx
    .select({ id: lancamentoProfissional.id })
    .from(lancamentoProfissional)
    .where(
      and(
        eq(lancamentoProfissional.escritorioId, escritorioId),
        eq(lancamentoProfissional.lancamentoId, parcela.id),
      ),
    );
  await tx
    .update(lancamentoProfissionalAjuste)
    .set({
      estornadoEm: ctx.agora,
      atualizadoEm: ctx.agora,
      atualizadoPor: BigInt(ctx.usuario.id),
    })
    .where(
      and(
        eq(lancamentoProfissionalAjuste.escritorioId, escritorioId),
        parcial || !rateios.length
          ? eq(lancamentoProfissionalAjuste.extratoId, origem.id)
          : or(
              eq(lancamentoProfissionalAjuste.extratoId, origem.id),
              and(
                isNull(lancamentoProfissionalAjuste.extratoId),
                inArray(
                  lancamentoProfissionalAjuste.lancamentoProfissionalId,
                  rateios.map((r) => r.id),
                ),
              ),
            ),
        isNull(lancamentoProfissionalAjuste.estornadoEm),
      ),
    );
  const [novaParcela] = await tx
    .update(lancamento)
    .set({
      dtPagamento: null,
      extratoId: null,
      acrescimo: "0.00",
      desconto: "0.00",
      valorTotal: valorMonetario(base),
      saldo: pagos.isZero() ? null : valorMonetario(base.minus(pagos)),
      atualizadoEm: ctx.agora,
      atualizadoPor: BigInt(ctx.usuario.id),
    })
    .where(filtroParcela(escritorioId, parcela.id))
    .returning();
  await registrarAuditoria(tx, ctx, {
    entidade: "lancamento",
    entidadeId: parcela.id,
    acao: "estornar",
    antes: parcela,
    depois: { ...novaParcela, motivo, estornoId: movimento.id },
  });
  return { parcela: novaParcela, movimento };
}

async function aplicarBaixa(
  ctx: Contexto,
  contaId: bigint,
  parcelaId: bigint,
  dados: DadosQuitacao | DadosQuitacaoParcial,
  transacao?: TransacaoFinanceira,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const parcial = "valor" in dados;
  if (!dados.contaCaixaId || !dados.tipoPagamentoId || !dados.dataBaixa) {
    invalido("Preencha Conta-caixa, Tipo de pagamento e Data da baixa.");
  }
  const dataBaixa = normalizarVencimento(dados.dataBaixa);
  if (dataBaixa > hojeFinanceiro(ctx.agora))
    invalido("A data da baixa não pode ser superior à data de hoje.");
  const baixar = async (tx: TransacaoFinanceira) => {
    const atual = await travarConta(tx, escritorioId, contaId);
    const parcela = await localizarParcela(tx, atual, parcelaId);
    validarParcelaParaBaixa(atual, parcela);
    const tipo = await tipoDeConta(tx, atual);
    const caixas = await travarCaixas(tx, escritorioId, [dados.contaCaixaId]);
    const caixa = caixas.get(dados.contaCaixaId)!;
    exigirCaixaAtiva(caixa);
    const dataCompensacao = dados.compensado
      ? validarDataCompensacao(
          ctx,
          caixa,
          dados.caixaDataCompensacao ?? dataBaixa,
          dataBaixa,
        )
      : null;
    const cheque = await dadosDoCheque(tx, escritorioId, dados);
    const valores = calcularBaixa(parcela, dados);
    const ajuste = await obterAjustes(
      tx,
      parcela,
      valores.acrescimo,
      valores.desconto,
      dados.distribuicao,
    );
    const texto = parcial
      ? [
          dados.historico?.trim(),
          "VALOR PAGO: " + valores.movimentado.toFormatoBR() + ".",
          "SALDO RESTANTE: " + valores.saldo.toFormatoBR() + ".",
        ]
          .filter(Boolean)
          .join(" ")
      : dados.historico;
    const historico = validarHistorico(texto);
    if (await deixaNegativo(tx, escritorioId, ajuste)) {
      const assinatura = hashToken(
        JSON.stringify([
          String(parcela.id),
          ctx.sessaoReferencia,
          parcela.atualizadoEm?.toISOString(),
          dataBaixa,
          dataCompensacao,
          String(caixa.id),
          String(dados.tipoPagamentoId),
          cheque.chequeNumero,
          String(cheque.chequeBancoId),
          valores.movimentado.toString(),
          valores.acrescimo.toString(),
          valores.desconto.toString(),
          parcial,
          historico,
          ajuste.map((a) => [String(a.rateio.id), a.tipo, a.valor.toString()]),
        ]),
      );
      const token = await confirmarAjuste(
        tx,
        ctx,
        assinatura,
        dados.tokenConfirmacao,
      );
      if (token) return { estado: "confirmacao" as const, token };
    }
    const { parcela: novaParcela, movimento } = await gravarBaixa(
      tx,
      ctx,
      atual,
      parcela,
      {
        contaCaixaId: caixa.id,
        tipo,
        dados,
        dataBaixa,
        dataCompensacao,
        cheque,
        valores,
        ajuste,
        historico,
        parcial,
      },
    );
    await recalcularSaldos(tx, ctx, caixas);
    return {
      estado: "baixada" as const,
      resultado: {
        parcela: novaParcela,
        movimento,
        conta: await auditarContaBaixa(tx, ctx, atual),
      },
    };
  };
  const resultado = await (transacao
    ? baixar(transacao)
    : ctx.db.transaction(baixar));
  if (resultado.estado === "confirmacao")
    throw new ConfirmacaoDeAjuste(resultado.token);
  return resultado.resultado;
}

export function quitarParcela(
  ctx: Contexto,
  contaId: bigint,
  parcelaId: bigint,
  dados: DadosQuitacao,
  transacao?: TransacaoFinanceira,
) {
  return aplicarBaixa(ctx, contaId, parcelaId, dados, transacao);
}

export function quitarParcelaParcial(
  ctx: Contexto,
  contaId: bigint,
  parcelaId: bigint,
  dados: DadosQuitacaoParcial,
) {
  return aplicarBaixa(ctx, contaId, parcelaId, dados);
}

async function desquitar(
  ctx: Contexto,
  contaId: bigint,
  parcelaId: bigint,
  justificativa: string,
  parcialId?: bigint,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  return ctx.db.transaction(async (tx) => {
    await exigirAcaoFinanceira(tx, ctx, "desquitar");
    const motivo = exigirMotivo(justificativa);
    const atual = await travarConta(tx, escritorioId, contaId);
    const parcela = await localizarParcela(tx, atual, parcelaId);
    const parcial = parcialId !== undefined;
    if (parcial && !parcelaAberta(parcela))
      conflito("Desquite primeiro a baixa total da parcela.");
    const movimentoId = parcial ? parcialId : parcela.extratoId;
    if ((!parcial && !parcela.dtPagamento) || movimentoId === null)
      conflito("O lançamento não possui quitação para estornar.");
    const { movimentos, caixas } = await travarExtratos(tx, ctx, [movimentoId]);
    const [origem] = movimentos;
    if (origem.lancamentoId !== parcela.id || movimentos.length !== 1)
      conflito("O movimento não pertence a esta parcela.");
    const { parcela: novaParcela, movimento } = await reverterBaixa(
      tx,
      ctx,
      parcela,
      origem,
      motivo,
      parcial,
    );
    await recalcularSaldos(tx, ctx, caixas);
    return {
      parcela: novaParcela,
      movimento,
      conta: await auditarContaBaixa(tx, ctx, atual),
    };
  });
}

export function desquitarParcela(
  ctx: Contexto,
  contaId: bigint,
  parcelaId: bigint,
  motivo: string,
) {
  return desquitar(ctx, contaId, parcelaId, motivo);
}

export function desquitarParcelaParcial(
  ctx: Contexto,
  contaId: bigint,
  parcelaId: bigint,
  movimentoId: bigint,
  motivo: string,
) {
  return desquitar(ctx, contaId, parcelaId, motivo, movimentoId);
}

export async function excluirConta(
  ctx: Contexto,
  contaId: bigint,
  justificativa: string,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  return ctx.db.transaction(async (tx) => {
    await exigirAcaoFinanceira(tx, ctx, "excluir");
    const motivo = exigirMotivo(justificativa);
    const atual = await travarConta(tx, escritorioId, contaId);
    if (atual.canceladoEm) return atual;
    await exigirContaGeradaEditavel(tx, escritorioId, contaId);
    if (
      atual.requisicaoPagamentoId !== null ||
      atual.contaOrigemId !== null ||
      atual.agendamentoId !== null
    ) {
      conflito("Corrija esta conta pelo módulo que a gerou.");
    }
    return cancelarContaSemBaixa(tx, ctx, atual, motivo, false);
  });
}

export async function cancelarContaDoAgendamento(
  tx: TransacaoFinanceira,
  ctx: Contexto,
  contaId: bigint,
  agendamentoId: bigint,
) {
  const atual = await travarConta(tx, BigInt(ctx.escritorioId), contaId);
  if (atual.agendamentoId !== agendamentoId)
    conflito("A conta não pertence a este agendamento.");
  if (atual.canceladoEm) return atual;
  return cancelarContaSemBaixa(
    tx,
    ctx,
    atual,
    "Financeiro do agendamento desfeito.",
    true,
  );
}

async function cancelarContaSemBaixa(
  tx: TransacaoFinanceira,
  ctx: Contexto,
  atual: Conta,
  motivo: string,
  doAgendamento: boolean,
) {
  const { escritorioId, id: contaId } = atual;
  const parcelas = await obterParcelas(tx, atual);
  exigirContaContratoEditavel(atual.contratoId, parcelas);
  const [movimento] = parcelas.length
    ? await tx
        .select({ id: extrato.id })
        .from(extrato)
        .where(
          and(
            eq(extrato.escritorioId, escritorioId),
            inArray(
              extrato.lancamentoId,
              parcelas.map((p) => p.id),
            ),
            isNull(extrato.canceladoEm),
            isNull(extrato.estornoDeId),
          ),
        )
        .limit(1)
    : [];
  if (
    movimento ||
    parcelas.some(
      (p) =>
        p.dtPagamento ||
        (doAgendamento &&
          (p.extratoId !== null ||
            (p.saldo !== null && !Money.of(p.saldo).equals(p.valor)))),
    )
  ) {
    conflito(
      "Esta conta tem parcela paga. Desquite as parcelas pagas antes de excluir a conta.",
    );
  }
  const alteracoes = {
    canceladoEm: ctx.agora,
    canceladoPor: BigInt(ctx.usuario.id),
    motivoCancelamento: motivo,
  };
  await tx
    .update(lancamento)
    .set(alteracoes)
    .where(
      and(
        eq(lancamento.escritorioId, escritorioId),
        eq(lancamento.contaId, atual.id),
        isNull(lancamento.canceladoEm),
      ),
    );
  const [cancelada] = await tx
    .update(conta)
    .set(alteracoes)
    .where(filtroConta(escritorioId, contaId))
    .returning();
  const depois = await recalcularConta(tx, ctx, cancelada);
  await registrarAuditoria(tx, ctx, {
    entidade: "conta",
    entidadeId: atual.id,
    acao: "excluir",
    antes: atual,
    depois,
  });
  return depois;
}
