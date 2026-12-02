import {
  conta,
  contaProfissional,
  extrato,
  lancamento,
  lancamentoProfissional,
  lancamentoProfissionalAjuste,
  pessoa,
  repasseColaborador,
  tipoDocFinanceiroPadrao,
  tipoDocumentoFinanceiro,
} from "@curciol/db/schema";
import { formatarBR } from "@curciol/shared/datas";
import { Money } from "@curciol/shared/money";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { registrarAuditoria } from "../auditoria.ts";
import { exigir } from "../autorizacao.ts";
import type { Contexto } from "../contexto.ts";
import {
  filtroConta,
  filtroParcela,
  obterParcelas,
  obterTipoConta,
  recalcularConta,
  salvarDivisoes,
  travarConta,
  exigirContaOperacional,
  validarCaixa,
  validarCategoria,
  validarPessoa,
  validarProfissionais,
  validarTiposPagamento,
  type Conta,
} from "../financeiro/conta.persistencia.ts";
import {
  hojeFinanceiro,
  moedaFinanceira,
  somarValores,
  validarDivisao,
  valorMonetario,
  type Parcela,
  type ProfissionalConta,
} from "../financeiro/conta.regras.ts";
import {
  quitarParcela,
  type DadosQuitacao,
} from "../financeiro/quitacao.service.ts";
import {
  transacaoProcessual,
  type TxProcessual,
} from "../processos/dados-processo.ts";
import { autorContrato, conflitoContrato } from "./dados-contrato.ts";
import {
  carregarDadosDaGeracao,
  conferirParcelasAnteriores,
  dividirEntreClientes,
  filtroContasContrato,
  gravarSaldoDoPagamento,
  lerPagamentoFinanceiro,
  ratearHonorarios,
  sugerirFinanceiro,
} from "./financeiro.dados.ts";
export {
  podeGerarFinanceiroContrato,
  ultimaContaReceberDoContrato,
} from "./financeiro.dados.ts";
import { contratoInvalido, gerarParcelasContrato } from "./pagamentos.ts";

type QuitacaoInicial = Omit<
  DadosQuitacao,
  "acrescimo" | "desconto" | "distribuicao" | "tokenConfirmacao"
>;

export type EntradaFinanceiroContrato = {
  valor: string;
  primeiroVencimento: string;
  numeroParcelas: number;
  solidario: boolean;
  descricao: string;
  categoriaContaId: bigint;
  contaCaixaId?: bigint | null;
  tipoPagamentoId: bigint;
  profissionais: ProfissionalConta[];
  quitacao?: QuitacaoInicial;
};

type OrigemFinanceira = Awaited<ReturnType<typeof carregarDadosDaGeracao>>;

export async function prepararFinanceiroContrato(
  ctx: Contexto,
  contratoId: bigint,
  pagamentoId: bigint,
) {
  return transacaoProcessual(ctx, async (tx) =>
    sugerirFinanceiro(
      tx,
      await carregarDadosDaGeracao(tx, ctx, contratoId, pagamentoId, false),
    ),
  );
}

async function documentoContrato(
  tx: TxProcessual,
  escritorioId: bigint,
  tipoContaId: bigint,
) {
  const [existente] = await tx
    .select()
    .from(tipoDocumentoFinanceiro)
    .where(
      and(
        eq(tipoDocumentoFinanceiro.escritorioId, escritorioId),
        eq(tipoDocumentoFinanceiro.codigo, "CTR"),
      ),
    );
  if (existente) {
    if (existente.excluidoEm || existente.tipoContaId !== tipoContaId)
      conflitoContrato(
        "O tipo de documento financeiro Contrato está indisponível.",
      );
    return existente.id;
  }
  const [novo] = await tx
    .insert(tipoDocFinanceiroPadrao)
    .values({ escritorioId, codigo: "contrato", nome: "Contrato" })
    .onConflictDoNothing()
    .returning({ id: tipoDocFinanceiroPadrao.id });
  const padrao =
    novo ??
    (
      await tx
        .select()
        .from(tipoDocFinanceiroPadrao)
        .where(
          and(
            eq(tipoDocFinanceiroPadrao.escritorioId, escritorioId),
            eq(tipoDocFinanceiroPadrao.codigo, "contrato"),
          ),
        )
    )[0];
  const [documento] = await tx
    .insert(tipoDocumentoFinanceiro)
    .values({
      escritorioId,
      tipoContaId,
      padraoId: padrao.id,
      codigo: "CTR",
      nome: "Contrato",
      geraCodigo: false,
    })
    .returning();
  return documento.id;
}

function contasReaproveitaveis(
  escritorioId: bigint,
  contratoId: bigint,
  tipoContaId: bigint,
) {
  return and(
    filtroContasContrato(escritorioId, contratoId),
    eq(conta.tipoContaId, tipoContaId),
  );
}

async function obterContaDoContrato(
  tx: TxProcessual,
  ctx: Contexto,
  origem: OrigemFinanceira,
  entrada: EntradaFinanceiroContrato,
  cliente: { id: bigint; nome: string },
  tipoContaId: bigint,
  contaCaixaId: bigint | null,
) {
  const { escritorioId, id: contratoId } = origem.registro;
  const [atual] = await tx
    .select()
    .from(conta)
    .where(
      and(
        contasReaproveitaveis(escritorioId, contratoId, tipoContaId),
        entrada.solidario ? undefined : eq(conta.pessoaId, cliente.id),
      ),
    )
    .orderBy(asc(conta.id))
    .limit(1)
    .for("update");
  const titulo = entrada.descricao.trim();
  const separador = titulo.lastIndexOf(" - ");
  const descricao =
    !entrada.solidario && separador >= 0 && titulo.endsWith(".")
      ? `${titulo.slice(0, separador)} - ${cliente.nome}.`
      : titulo;
  const campos = {
    categoriaContaId: entrada.categoriaContaId,
    contaCaixaId,
    descricao,
    pessoaId: cliente.id,
    dataEmissao: hojeFinanceiro(ctx.agora),
  };
  if (atual) {
    exigirContaOperacional(atual);
    const [depois] = await tx
      .update(conta)
      .set({ ...campos, criadoPor: atual.criadoPor ?? autorContrato(ctx) })
      .where(filtroConta(escritorioId, atual.id))
      .returning();
    return { atual, depois };
  }
  const [depois] = await tx
    .insert(conta)
    .values({
      ...campos,
      escritorioId,
      contratoId,
      tipoContaId,
      tipoDocumentoFinanceiroId: await documentoContrato(
        tx,
        escritorioId,
        tipoContaId,
      ),
      totalConta: "0.00",
      totalParcelas: 0,
      tipoLancamento: entrada.numeroParcelas > 1 ? "parcelada" : "simples",
      criadoEm: ctx.agora,
      criadoPor: autorContrato(ctx),
    })
    .returning();
  return { atual: null, depois };
}

async function adicionarParcelas(
  tx: TxProcessual,
  ctx: Contexto,
  origem: OrigemFinanceira,
  contaAtual: Conta,
  entrada: EntradaFinanceiroContrato,
  total: Money,
  profissionais: ProfissionalConta[],
) {
  const { escritorioId, id: contaId } = contaAtual;
  const quantias = gerarParcelasContrato(
    total,
    entrada.numeroParcelas,
    entrada.primeiroVencimento,
    entrada.solidario,
  );
  if (quantias.some(({ valor }) => Money.of(valor).isZero()))
    contratoInvalido("O valor é insuficiente para a quantidade de parcelas.");
  const [ultima] = await tx
    .select({
      numero: sql<number>`coalesce(max(${lancamento.parcela}), 0)`.mapWith(
        Number,
      ),
    })
    .from(lancamento)
    .where(
      and(
        eq(lancamento.escritorioId, escritorioId),
        eq(lancamento.contaId, contaId),
      ),
    );
  const novas = await tx
    .insert(lancamento)
    .values(
      quantias.map(({ valor, vencimento }, i) => ({
        escritorioId,
        contaId,
        tipoPagamentoId: entrada.tipoPagamentoId,
        parcela: ultima.numero + i + 1,
        dtVencimento: vencimento,
        valor,
        valorTotal: valor,
        contratoParcelaId: origem.pagamento.id,
        criadoEm: ctx.agora,
        criadoPor: autorContrato(ctx),
      })),
    )
    .returning();
  const divisoes = novas.flatMap((parcela) => {
    const rateio = ratearHonorarios(
      Money.of(parcela.valor),
      profissionais,
      origem.pessoaEscritorioId,
    );
    return profissionais.map(({ pessoaId, percentual }, i) => ({
      escritorioId,
      pessoaId,
      percentual,
      lancamentoId: parcela.id,
      valor: rateio[i].toString(),
      criadoEm: ctx.agora,
      criadoPor: autorContrato(ctx),
    }));
  });
  // Mantém os lotes abaixo do limite de parâmetros da conexão para contratos extensos.
  for (let i = 0; i < divisoes.length; i += 1000)
    await tx.insert(lancamentoProfissional).values(divisoes.slice(i, i + 1000));
  return { atualizada: await recalcularConta(tx, ctx, contaAtual), novas };
}

async function validarBeneficiarios(
  tx: TxProcessual,
  escritorioId: bigint,
  profissionais: ProfissionalConta[],
  pessoaEscritorioId: bigint | null,
) {
  await validarProfissionais(
    tx,
    escritorioId,
    profissionais.filter(({ pessoaId }) => pessoaId !== pessoaEscritorioId),
  );
  if (
    pessoaEscritorioId === null ||
    !profissionais.some(({ pessoaId }) => pessoaId === pessoaEscritorioId)
  )
    return;
  const [sede] = await tx
    .select({ id: pessoa.id })
    .from(pessoa)
    .where(
      and(
        eq(pessoa.escritorioId, escritorioId),
        eq(pessoa.id, pessoaEscritorioId),
        isNull(pessoa.excluidoEm),
      ),
    );
  if (!sede)
    contratoInvalido(
      "A pessoa configurada para o escritório precisa estar ativa.",
    );
}

export async function gerarFinanceiroContrato(
  ctx: Contexto,
  contratoId: bigint,
  pagamentoId: bigint,
  entrada: EntradaFinanceiroContrato,
) {
  if (entrada.quitacao) exigir(ctx, "financeiro.contas_receber:quitar");
  return transacaoProcessual(ctx, async (tx, escritorioId) => {
    const origem = await carregarDadosDaGeracao(
      tx,
      ctx,
      contratoId,
      pagamentoId,
      Boolean(entrada.quitacao),
    );
    await conferirParcelasAnteriores(tx, escritorioId, contratoId);
    if (!entrada.descricao.trim())
      contratoInvalido("O campo Descrição é obrigatório.");
    const valor = moedaFinanceira(entrada.valor);
    if (valor.compare("0") <= 0 || valor.compare(origem.disponivel) > 0)
      contratoInvalido(
        `Informe um valor positivo até ${origem.disponivel.toFormatoBR()}.`,
      );
    const profissionais = validarDivisao(entrada.profissionais, valor);
    if (!somarValores(profissionais.map(({ valor }) => valor)).equals(valor))
      contratoInvalido(
        "A soma dos valores dos profissionais deve ser exatamente igual ao valor financeiro.",
      );
    const clientes = entrada.solidario
      ? [{ ...origem.principal, valor }]
      : dividirEntreClientes(origem, valor);
    if (
      entrada.quitacao &&
      (!entrada.contaCaixaId ||
        entrada.quitacao.contaCaixaId !== entrada.contaCaixaId ||
        entrada.quitacao.tipoPagamentoId !== entrada.tipoPagamentoId)
    )
      contratoInvalido(
        "A quitação deve usar a conta-caixa e o tipo de pagamento da geração.",
      );
    await validarCategoria(
      tx,
      escritorioId,
      entrada.categoriaContaId,
      "receber",
    );
    const tipoContaId = await obterTipoConta(tx, escritorioId, "receber");
    const contaCaixaId = await validarCaixa(
      tx,
      escritorioId,
      entrada.contaCaixaId,
    );
    await validarTiposPagamento(tx, escritorioId, [entrada.tipoPagamentoId]);
    await validarBeneficiarios(
      tx,
      escritorioId,
      profissionais,
      origem.pessoaEscritorioId,
    );
    if (!entrada.solidario) {
      // A quitação em lote adquire os mesmos locks em ordem de ID da conta.
      await tx
        .select({ id: conta.id })
        .from(conta)
        .where(
          and(
            contasReaproveitaveis(escritorioId, contratoId, tipoContaId),
            inArray(
              conta.pessoaId,
              clientes.map(({ id }) => id),
            ),
          ),
        )
        .orderBy(asc(conta.id))
        .for("update");
    }
    const lotes = [];
    for (const cliente of clientes) {
      await validarPessoa(tx, escritorioId, cliente.id, "cliente");
      const { atual, depois } = await obterContaDoContrato(
        tx,
        ctx,
        origem,
        entrada,
        cliente,
        tipoContaId,
        contaCaixaId,
      );
      const { atualizada, novas } = await adicionarParcelas(
        tx,
        ctx,
        origem,
        depois,
        entrada,
        cliente.valor,
        profissionais,
      );
      const valores = entrada.solidario
        ? null
        : Money.of(atualizada.totalConta).ratear(
            profissionais.map(({ valor }) => valor),
            "ultima",
          );
      const divisoes = valores
        ? profissionais.map((profissional, i) => ({
            ...profissional,
            valor: valores[i].toString(),
          }))
        : profissionais;
      await salvarDivisoes(tx, ctx, atualizada, divisoes);
      await registrarAuditoria(tx, ctx, {
        entidade: "conta",
        entidadeId: atualizada.id,
        acao: atual ? "alterar" : "criar",
        antes: atual,
        depois: atualizada,
      });
      lotes.push({ conta: atualizada, novas });
    }
    // Adquire os locks das contas antes de qualquer baixa que trave o caixa.
    const contas: Conta[] = [];
    for (const lote of lotes) {
      let atualizada = lote.conta;
      if (entrada.quitacao) {
        for (const parcela of lote.novas) {
          const baixa = await quitarParcela(
            ctx,
            lote.conta.id,
            parcela.id,
            entrada.quitacao,
            tx,
          );
          atualizada = baixa.conta;
        }
      }
      contas.push(atualizada);
    }
    const saldo = origem.disponivel.minus(valor);
    const pagamento = await gravarSaldoDoPagamento(
      tx,
      ctx,
      origem.pagamento,
      saldo.isZero() ? "gerado" : "gerado_com_saldo",
      saldo.isZero() ? null : valorMonetario(saldo),
    );
    await registrarAuditoria(tx, ctx, {
      entidade: "contrato_pagamento_parcela",
      entidadeId: pagamento.id,
      acao: "alterar",
      antes: origem.pagamento,
      depois: pagamento,
    });
    return { contas, pagamento };
  });
}

export type DependenciasDesfazerContrato = {
  parcelaComRepasse?(
    tx: TxProcessual,
    escritorioId: bigint,
    parcelasIds: bigint[],
  ): Promise<bigint | null>;
};

async function carregarDesfazer(
  tx: TxProcessual,
  ctx: Contexto,
  contratoId: bigint,
  pagamentoId: bigint,
  dependencias: DependenciasDesfazerContrato,
) {
  const dados = await lerPagamentoFinanceiro(tx, ctx, contratoId, pagamentoId);
  const { escritorioId } = dados.registro;
  const candidatos = await tx
    .selectDistinct({ id: lancamento.contaId })
    .from(lancamento)
    .where(
      and(
        eq(lancamento.escritorioId, escritorioId),
        eq(lancamento.contratoParcelaId, pagamentoId),
      ),
    )
    .orderBy(asc(lancamento.contaId));
  if (!candidatos.length)
    conflitoContrato(
      dados.status === "aberto"
        ? "Este pagamento não tem financeiro gerado."
        : "As parcelas históricas não estão ligadas a este pagamento e precisam ser tratadas na conta a receber.",
    );
  if (dados.status === "aberto")
    conflitoContrato("Este pagamento não está marcado como gerado.");
  const contas = [];
  for (const { id } of candidatos) {
    const contaAtual = await travarConta(tx, escritorioId, id);
    if (contaAtual.contratoId !== contratoId)
      conflitoContrato("As parcelas registradas não pertencem ao contrato.");
    const todas = await obterParcelas(tx, contaAtual);
    contas.push({
      conta: contaAtual,
      parcelas: todas.filter((p) => p.contratoParcelaId === pagamentoId),
      restantes: todas.filter((p) => p.contratoParcelaId !== pagamentoId),
    });
  }
  const parcelas = contas.flatMap((item) => item.parcelas);
  const ids = parcelas.map(({ id }) => id);
  const movimentos = await tx
    .selectDistinct({ id: extrato.lancamentoId })
    .from(extrato)
    .where(
      and(
        eq(extrato.escritorioId, escritorioId),
        inArray(extrato.lancamentoId, ids),
      ),
    );
  const comExtrato = new Set(movimentos.map(({ id }) => id));
  const recebida = parcelas.find(
    (p) =>
      p.dtPagamento ||
      p.extratoId ||
      comExtrato.has(p.id) ||
      (p.saldo !== null && !Money.of(p.saldo).equals(p.valor)),
  );
  if (recebida)
    conflitoContrato(
      `A parcela ${recebida.parcela} de ${formatarBR(recebida.dtVencimento)} tem histórico de recebimento.`,
    );
  const [repasse] = await tx.select({ id: repasseColaborador.id })
    .from(repasseColaborador).where(and(
      eq(repasseColaborador.escritorioId, escritorioId),
      inArray(repasseColaborador.lancamentoReceberId, ids),
    )).limit(1);
  if (repasse || await dependencias.parcelaComRepasse?.(tx, escritorioId, ids))
    conflitoContrato(
      "Uma parcela deste pagamento já gerou repasse a colaborador.",
    );
  return {
    pagamento: dados.pagamento,
    total: somarValores(
      parcelas.map(({ valorTotal }) => valorTotal),
    ).toString(),
    contas,
    parcelas,
  };
}

export async function prepararDesfazerFinanceiroContrato(
  ctx: Contexto,
  contratoId: bigint,
  pagamentoId: bigint,
  dependencias: DependenciasDesfazerContrato = {},
) {
  return transacaoProcessual(ctx, async (tx) => {
    const dados = await carregarDesfazer(
      tx,
      ctx,
      contratoId,
      pagamentoId,
      dependencias,
    );
    return {
      total: dados.total,
      parcelas: dados.parcelas.length,
      contas: dados.contas.map(({ conta, restantes }) => ({
        id: conta.id,
        apagar: !restantes.length,
      })),
    };
  });
}

async function renumerarParcelas(tx: TxProcessual, restantes: Parcela[]) {
  // Ao percorrer a numeração crescente, as posições inferiores já estão livres.
  for (const [i, parcela] of restantes.entries()) {
    if (parcela.parcela === i + 1) continue;
    await tx
      .update(lancamento)
      .set({ parcela: i + 1 })
      .where(filtroParcela(parcela.escritorioId, parcela.id));
  }
}

export async function desfazerFinanceiroContrato(
  ctx: Contexto,
  contratoId: bigint,
  pagamentoId: bigint,
  confirmado: boolean,
  dependencias: DependenciasDesfazerContrato = {},
) {
  return transacaoProcessual(ctx, async (tx, escritorioId) => {
    const dados = await carregarDesfazer(
      tx,
      ctx,
      contratoId,
      pagamentoId,
      dependencias,
    );
    if (!confirmado)
      contratoInvalido(
        "Confirme a exclusão das parcelas para desfazer o financeiro.",
      );
    const ids = dados.parcelas.map(({ id }) => id);
    const rateios = tx
      .select({ id: lancamentoProfissional.id })
      .from(lancamentoProfissional)
      .where(
        and(
          eq(lancamentoProfissional.escritorioId, escritorioId),
          inArray(lancamentoProfissional.lancamentoId, ids),
        ),
      );
    await tx
      .delete(lancamentoProfissionalAjuste)
      .where(
        and(
          eq(lancamentoProfissionalAjuste.escritorioId, escritorioId),
          inArray(
            lancamentoProfissionalAjuste.lancamentoProfissionalId,
            rateios,
          ),
        ),
      );
    await tx
      .delete(lancamentoProfissional)
      .where(
        and(
          eq(lancamentoProfissional.escritorioId, escritorioId),
          inArray(lancamentoProfissional.lancamentoId, ids),
        ),
      );
    await tx
      .delete(lancamento)
      .where(
        and(
          eq(lancamento.escritorioId, escritorioId),
          inArray(lancamento.id, ids),
        ),
      );
    const contasRemovidas: bigint[] = [];
    for (const { conta: anterior, restantes } of dados.contas) {
      if (!restantes.length) {
        await tx
          .delete(contaProfissional)
          .where(
            and(
              eq(contaProfissional.escritorioId, escritorioId),
              eq(contaProfissional.contaId, anterior.id),
            ),
          );
        await tx.delete(conta).where(filtroConta(escritorioId, anterior.id));
        await registrarAuditoria(tx, ctx, {
          entidade: "conta",
          entidadeId: anterior.id,
          acao: "excluir",
          antes: anterior,
        });
        contasRemovidas.push(anterior.id);
      } else {
        await renumerarParcelas(tx, restantes);
        const depois = await recalcularConta(tx, ctx, anterior, true);
        await registrarAuditoria(tx, ctx, {
          entidade: "conta",
          entidadeId: anterior.id,
          acao: "alterar",
          antes: anterior,
          depois,
        });
      }
    }
    const pagamento = await gravarSaldoDoPagamento(
      tx,
      ctx,
      dados.pagamento,
      "aberto",
      null,
    );
    await registrarAuditoria(tx, ctx, {
      entidade: "contrato_pagamento_parcela",
      entidadeId: pagamento.id,
      acao: "acao_especial",
      antes: dados.pagamento,
      depois: pagamento,
    });
    return { pagamento, contasRemovidas };
  });
}
