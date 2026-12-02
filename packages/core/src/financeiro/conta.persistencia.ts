import {
  categoriaConta,
  conta,
  contaCaixa,
  contaProfissional,
  extrato,
  lancamento,
  lancamentoProfissional,
  lancamentoProfissionalAjuste,
  parceiro,
  pessoa,
  tipoConta,
  tipoDocFinanceiroPadrao,
  tipoDocumentoFinanceiro,
  tipoPagamento,
} from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { Money } from "@curciol/shared/money";
import { and, asc, eq, inArray, isNull, or } from "drizzle-orm";
import { registrarAuditoria } from "../auditoria.ts";
import type { Contexto } from "../contexto.ts";
import { atualizarRequisicaoDaContaLevantamento } from "../levantamentos/levantamento-requisicao.ts";
import { filtroPapelPessoa } from "../pessoas/leitura.service.ts";
import { atualizarPorConta } from "../processos/requisicao-quitacao.ts";
import {
  conflito,
  invalido,
  parcelaAberta,
  ratearParcela,
  somarValores,
  valorMonetario,
  type Parcela,
  type ProfissionalConta,
} from "./conta.regras.ts";

export type TransacaoFinanceira = Parameters<
  Parameters<Contexto["db"]["transaction"]>[0]
>[0];
export type Conta = typeof conta.$inferSelect;
export type TipoConta = "receber" | "pagar";
type Documento = typeof tipoDocumentoFinanceiro.$inferSelect;

export function filtroConta(escritorioId: bigint, contaId: bigint) {
  return and(eq(conta.escritorioId, escritorioId), eq(conta.id, contaId));
}

export function filtroParcela(escritorioId: bigint, parcelaId: bigint) {
  return and(
    eq(lancamento.escritorioId, escritorioId),
    eq(lancamento.id, parcelaId),
  );
}

export function exigirContaOperacional(atual: Pick<Conta, "historica">) {
  if (atual.historica)
    conflito("A conta histórica está disponível somente para consulta.");
}

export async function travarConta(
  tx: TransacaoFinanceira,
  escritorioId: bigint,
  contaId: bigint,
) {
  const [atual] = await tx
    .select()
    .from(conta)
    .where(filtroConta(escritorioId, contaId))
    .for("update");
  if (!atual)
    throw new ErroNegocio("conta_nao_encontrada", "Conta não encontrada.", 404);
  exigirContaOperacional(atual);
  return atual;
}

export function obterParcelas(tx: TransacaoFinanceira, atual: Conta) {
  return tx
    .select()
    .from(lancamento)
    .where(
      and(
        eq(lancamento.escritorioId, atual.escritorioId),
        eq(lancamento.contaId, atual.id),
      ),
    )
    .orderBy(asc(lancamento.parcela))
    .for("update");
}

export async function recalcularConta(
  tx: TransacaoFinanceira,
  ctx: Contexto,
  atual: Conta,
  manterVencimentoSemAberto = false,
) {
  const parcelas = (await obterParcelas(tx, atual)).filter(
    (p) => !p.canceladoEm,
  );
  const [depois] = await tx
    .update(conta)
    .set({
      totalConta: valorMonetario(
        somarValores(parcelas.map((p) => p.valorTotal)),
      ),
      totalParcelas: parcelas.length,
      quitada:
        parcelas.length > 0 && parcelas.every((p) => p.dtPagamento !== null),
      proximoVencimentoLancamento:
        parcelas
          .filter(parcelaAberta)
          .map((p) => p.dtVencimento)
          .sort()[0] ?? (manterVencimentoSemAberto ? atual.proximoVencimentoLancamento : null),
      atualizadoEm: ctx.agora,
      atualizadoPor: BigInt(ctx.usuario.id),
    })
    .where(filtroConta(atual.escritorioId, atual.id))
    .returning();
  if (depois.requisicaoPagamentoId !== null) {
    const [tipo] = await tx.select({ codigo: tipoConta.codigo }).from(tipoConta).where(and(
      eq(tipoConta.escritorioId, depois.escritorioId), eq(tipoConta.id, depois.tipoContaId),
    ));
    if (tipo?.codigo === "receber") {
      const atualizada = await atualizarRequisicaoDaContaLevantamento(tx, ctx, depois);
      if (!atualizada && ctx.financeiroRequisicao)
        await atualizarPorConta(tx, ctx, { ...depois, tipo: "receber" }, ctx.financeiroRequisicao);
    }
  }
  return depois;
}

export async function validarCategoria(
  tx: TransacaoFinanceira,
  escritorioId: bigint,
  id: bigint | undefined,
  tipo: TipoConta,
) {
  if (!id) invalido("O campo Categoria é obrigatório.");
  const [categoria] = await tx
    .select({ id: categoriaConta.id })
    .from(categoriaConta)
    .innerJoin(
      tipoConta,
      and(
        eq(tipoConta.escritorioId, escritorioId),
        eq(tipoConta.id, categoriaConta.tipoContaId),
      ),
    )
    .where(
      and(
        eq(categoriaConta.escritorioId, escritorioId),
        eq(categoriaConta.id, id),
        isNull(categoriaConta.excluidoEm),
        isNull(tipoConta.excluidoEm),
        inArray(tipoConta.codigo, [tipo, "ambos"]),
      ),
    );
  if (!categoria) invalido("Categoria inválida para esta conta.");
  return categoria.id;
}

export async function validarCaixa(
  tx: TransacaoFinanceira,
  escritorioId: bigint,
  id: bigint | null | undefined,
) {
  if (id == null) return null;
  const [caixa] = await tx
    .select({ id: contaCaixa.id })
    .from(contaCaixa)
    .where(
      and(
        eq(contaCaixa.escritorioId, escritorioId),
        eq(contaCaixa.id, id),
        eq(contaCaixa.ativo, true),
        isNull(contaCaixa.excluidoEm),
      ),
    );
  if (!caixa) invalido("Conta-caixa inválida.");
  return caixa.id;
}

export async function validarPessoa(
  tx: TransacaoFinanceira,
  escritorioId: bigint,
  pessoaId: bigint,
  papel: "cliente" | "fornecedor",
) {
  const rotulo = papel === "cliente" ? "Cliente" : "Fornecedor";
  if (!pessoaId) invalido("O campo " + rotulo + " é obrigatório.");
  const [registro] = await tx
    .select({ id: pessoa.id })
    .from(pessoa)
    .where(
      and(
        eq(pessoa.escritorioId, escritorioId),
        eq(pessoa.id, pessoaId),
        isNull(pessoa.excluidoEm),
        filtroPapelPessoa(tx, escritorioId, papel),
      ),
    );
  if (!registro) invalido(rotulo + " inválido para esta conta.");
}

export async function obterTipoConta(
  tx: TransacaoFinanceira,
  escritorioId: bigint,
  tipo: TipoConta,
) {
  const [registro] = await tx
    .select({ id: tipoConta.id })
    .from(tipoConta)
    .where(
      and(
        eq(tipoConta.escritorioId, escritorioId),
        eq(tipoConta.codigo, tipo),
        isNull(tipoConta.excluidoEm),
      ),
    );
  if (!registro) invalido("Configure o tipo da conta neste escritório.");
  return registro.id;
}

export async function obterDocumento(
  tx: TransacaoFinanceira,
  escritorioId: bigint,
  tipo: TipoConta,
  id: bigint | undefined,
) {
  if (!id && tipo === "receber")
    invalido("O campo Tipo de documento é obrigatório.");
  const [resultado] = await tx
    .select({ documento: tipoDocumentoFinanceiro })
    .from(tipoDocumentoFinanceiro)
    .innerJoin(
      tipoConta,
      and(
        eq(tipoConta.escritorioId, escritorioId),
        eq(tipoConta.id, tipoDocumentoFinanceiro.tipoContaId),
      ),
    )
    .innerJoin(
      tipoDocFinanceiroPadrao,
      and(
        eq(tipoDocFinanceiroPadrao.escritorioId, escritorioId),
        eq(tipoDocFinanceiroPadrao.id, tipoDocumentoFinanceiro.padraoId),
      ),
    )
    .where(
      and(
        eq(tipoDocumentoFinanceiro.escritorioId, escritorioId),
        isNull(tipoDocumentoFinanceiro.excluidoEm),
        isNull(tipoConta.excluidoEm),
        isNull(tipoDocFinanceiroPadrao.excluidoEm),
        inArray(tipoConta.codigo, [tipo, "ambos"]),
        id
          ? eq(tipoDocumentoFinanceiro.id, id)
          : eq(tipoDocFinanceiroPadrao.codigo, "manual"),
      ),
    )
    .orderBy(asc(tipoDocumentoFinanceiro.id))
    .limit(1)
    .for("update", { of: tipoDocumentoFinanceiro });
  if (!resultado) invalido("Tipo de documento inválido para esta conta.");
  return resultado.documento;
}

export async function numerarDocumentos(
  tx: TransacaoFinanceira,
  documento: Documento,
  referencia: string | undefined,
  quantidade: number,
): Promise<string[]> {
  if (!documento.geraCodigo) {
    const numero = referencia?.trim();
    if (!numero) invalido("O campo Número do documento é obrigatório.");
    const numeros = Array.from({ length: quantidade }, (_, i) =>
      i === 0 ? numero : numero + "-" + String(i + 1).padStart(2, "0"),
    );
    if (numeros.some((valor) => valor.length > 255))
      invalido("O número do documento excede 255 caracteres.");
    const numerico = /^\d{1,18}$/.test(numero) ? BigInt(numero) : 0n;
    if (numerico > documento.ultimoNumero) {
      await atualizarContador(tx, documento, numerico);
    }
    return numeros;
  }
  const ultimo = documento.ultimoNumero + BigInt(quantidade);
  await atualizarContador(tx, documento, ultimo);
  return Array.from({ length: quantidade }, (_, i) =>
    String(documento.ultimoNumero + BigInt(i + 1)),
  );
}

function atualizarContador(
  tx: TransacaoFinanceira,
  documento: Documento,
  ultimoNumero: bigint,
) {
  return tx
    .update(tipoDocumentoFinanceiro)
    .set({ ultimoNumero })
    .where(
      and(
        eq(tipoDocumentoFinanceiro.escritorioId, documento.escritorioId),
        eq(tipoDocumentoFinanceiro.id, documento.id),
      ),
    );
}

export async function obterBoleto(
  tx: TransacaoFinanceira,
  escritorioId: bigint,
) {
  const [boleto] = await tx
    .select({ id: tipoPagamento.id })
    .from(tipoPagamento)
    .where(
      and(
        eq(tipoPagamento.escritorioId, escritorioId),
        eq(tipoPagamento.codigo, "boleto"),
        eq(tipoPagamento.ativo, true),
        isNull(tipoPagamento.excluidoEm),
      ),
    );
  return boleto?.id;
}

export async function validarTiposPagamento(
  tx: TransacaoFinanceira,
  escritorioId: bigint,
  ids: bigint[],
) {
  const tipos = [...new Set(ids)];
  if (tipos.length === 0) return;
  const disponiveis = await tx
    .select({ id: tipoPagamento.id })
    .from(tipoPagamento)
    .where(
      and(
        eq(tipoPagamento.escritorioId, escritorioId),
        inArray(tipoPagamento.id, tipos),
        eq(tipoPagamento.ativo, true),
        isNull(tipoPagamento.excluidoEm),
      ),
    );
  if (tipos.length !== disponiveis.length)
    invalido("Tipo de pagamento inválido.");
}

export async function validarProfissionais(
  tx: TransacaoFinanceira,
  escritorioId: bigint,
  rateio: ProfissionalConta[],
) {
  const ids = rateio.map((p) => p.pessoaId);
  const ativos = await tx
    .select({ id: pessoa.id })
    .from(pessoa)
    .leftJoin(
      parceiro,
      and(
        eq(parceiro.escritorioId, escritorioId),
        eq(parceiro.pessoaId, pessoa.id),
        isNull(parceiro.excluidoEm),
      ),
    )
    .where(
      and(
        eq(pessoa.escritorioId, escritorioId),
        inArray(pessoa.id, ids),
        isNull(pessoa.excluidoEm),
        or(
          filtroPapelPessoa(tx, escritorioId, "profissional"),
          eq(parceiro.pessoaId, pessoa.id),
        ),
      ),
    )
    .groupBy(pessoa.id);
  if (ativos.length !== ids.length)
    invalido("Informe apenas profissionais ou parceiros ativos do escritório.");
}

function filtroDivisao(atual: Conta) {
  return and(
    eq(contaProfissional.escritorioId, atual.escritorioId),
    eq(contaProfissional.contaId, atual.id),
  );
}

export async function divisoesDaConta(tx: TransacaoFinanceira, atual: Conta) {
  const linhas = await tx
    .select()
    .from(contaProfissional)
    .where(filtroDivisao(atual))
    .orderBy(asc(contaProfissional.ordem), asc(contaProfissional.id));
  return linhas.flatMap(({ pessoaId, percentual, valor }) =>
    percentual !== null && valor !== null
      ? [{ pessoaId, percentual, valor }]
      : [],
  );
}

export async function salvarDivisoes(
  tx: TransacaoFinanceira,
  ctx: Contexto,
  atual: Conta,
  divisoes: ProfissionalConta[],
) {
  await tx.delete(contaProfissional).where(filtroDivisao(atual));
  if (divisoes.length === 0) return;
  await tx.insert(contaProfissional).values(
    divisoes.map((p, ordem) => ({
      ...p,
      ordem,
      escritorioId: atual.escritorioId,
      contaId: atual.id,
      criadoPor: BigInt(ctx.usuario.id),
      criadoEm: ctx.agora,
    })),
  );
}

export async function distribuirParcelas(
  tx: TransacaoFinanceira,
  ctx: Contexto,
  atual: Conta,
  parcelas: Parcela[],
  divisoes: ProfissionalConta[],
) {
  if (divisoes.length === 0) return;
  const ativas = parcelas.filter((p) => p.canceladoEm === null);
  if (ativas.length === 0) return;
  const comDivisao = new Set(
    (
      await tx
        .selectDistinct({ id: lancamentoProfissional.lancamentoId })
        .from(lancamentoProfissional)
        .where(
          and(
            eq(lancamentoProfissional.escritorioId, atual.escritorioId),
            inArray(
              lancamentoProfissional.lancamentoId,
              ativas.map((p) => p.id),
            ),
          ),
        )
    ).map((p) => p.id),
  );
  const percentuais = divisoes.map((p) => p.percentual);
  const novas = ativas
    .filter((p) => !comDivisao.has(p.id))
    .flatMap((p) => {
      const valores = atual.agendamentoId !== null && atual.totalParcelas === 1
        ? divisoes.map(({ valor }) => Money.of(valor))
        : ratearParcela(p.valorTotal, percentuais);
      return divisoes.map(({ pessoaId, percentual }, i) => ({
        escritorioId: atual.escritorioId,
        lancamentoId: p.id,
        pessoaId,
        percentual,
        valor: valores[i].toString(),
        criadoPor: BigInt(ctx.usuario.id),
        criadoEm: ctx.agora,
      }));
    });
  for (let i = 0; i < novas.length; i += 500) {
    await tx.insert(lancamentoProfissional).values(novas.slice(i, i + 500));
  }
}

export async function removerParcelasSemMovimento(
  tx: TransacaoFinanceira,
  ctx: Contexto,
  atual: Conta,
  removidas: Parcela[],
) {
  if (removidas.length === 0) return;
  const ids = removidas.map((p) => p.id);
  const movimentos = await tx
    .select({ id: extrato.id })
    .from(extrato)
    .where(
      and(
        eq(extrato.escritorioId, atual.escritorioId),
        inArray(extrato.lancamentoId, ids),
      ),
    )
    .limit(1);
  const filtroRateios = and(
    eq(lancamentoProfissional.escritorioId, atual.escritorioId),
    inArray(lancamentoProfissional.lancamentoId, ids),
  );
  const ajustes = await tx
    .select({ id: lancamentoProfissionalAjuste.id })
    .from(lancamentoProfissionalAjuste)
    .innerJoin(
      lancamentoProfissional,
      and(
        eq(
          lancamentoProfissionalAjuste.lancamentoProfissionalId,
          lancamentoProfissional.id,
        ),
        filtroRateios,
      ),
    )
    .where(eq(lancamentoProfissionalAjuste.escritorioId, atual.escritorioId))
    .limit(1);
  if (
    movimentos.length ||
    ajustes.length ||
    removidas.some(
      (p) =>
        p.contratoParcelaId !== null ||
        p.anteriorPublicacao ||
        p.recebidoSemRepasse !== null,
    )
  )
    conflito("Uma parcela tem vínculo financeiro e não pode ser removida.");
  await tx.delete(lancamentoProfissional).where(filtroRateios);
  await tx
    .delete(lancamento)
    .where(
      and(
        eq(lancamento.escritorioId, atual.escritorioId),
        eq(lancamento.contaId, atual.id),
        inArray(lancamento.id, ids),
      ),
    );
  for (const p of removidas) {
    await registrarAuditoria(tx, ctx, {
      entidade: "lancamento",
      entidadeId: p.id,
      acao: "excluir",
      antes: p,
    });
  }
}
