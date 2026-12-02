import {
  conta,
  contaProfissional,
  contratoConfig,
  contratoRepasse,
  extrato,
  lancamento,
  lancamentoProfissional,
  tipoConta,
} from "@curciol/db/schema";
import { Money } from "@curciol/shared/money";
import { and, asc, eq, gte, inArray, isNull, or } from "drizzle-orm";
import { exigir } from "../autorizacao.ts";
import { registrarAuditoria } from "../auditoria.ts";
import type { Contexto } from "../contexto.ts";
import {
  filtroParcela,
  type Conta,
  type TransacaoFinanceira,
} from "../financeiro/conta.persistencia.ts";
import type { Parcela } from "../financeiro/conta.regras.ts";
import { carimbo } from "./levantamento-contas.ts";
import {
  dividirParcelaParaRepasse,
  gerarRepassesPorRecebimento,
} from "./repasse.service.ts";

const corte = "2026-10-23";
const zero = Money.of("0");
type Origem = "jaTinha" | "conta" | "contrato" | "profissional" | "nenhum";

async function garantirDivisoes(
  tx: TransacaoFinanceira,
  ctx: Contexto,
  origem: Conta,
  parcela: Parcela,
  pessoaEscritorioId: bigint | null,
): Promise<Origem> {
  const esc = origem.escritorioId;
  const atual = await tx
    .select()
    .from(lancamentoProfissional)
    .where(
      and(
        eq(lancamentoProfissional.escritorioId, esc),
        eq(lancamentoProfissional.lancamentoId, parcela.id),
      ),
    )
    .orderBy(asc(lancamentoProfissional.id));
  const daConta = await tx
    .select()
    .from(contaProfissional)
    .where(
      and(
        eq(contaProfissional.escritorioId, esc),
        eq(contaProfissional.contaId, origem.id),
      ),
    )
    .orderBy(asc(contaProfissional.ordem), asc(contaProfissional.id));
  const comPercentual = (
    linhas: { pessoaId: bigint; percentual: string | null }[],
  ) =>
    linhas.flatMap(({ pessoaId, percentual }) =>
      percentual === null ? [] : [{ pessoaId, percentual }],
    );
  if (atual.length) {
    if (!daConta.length) {
      const divisoes = dividirParcelaParaRepasse(
        origem.totalConta,
        comPercentual(atual),
        pessoaEscritorioId,
      );
      if (divisoes.length)
        await tx.insert(contaProfissional).values(
          divisoes.map((linha, i) => ({
            ...carimbo(ctx),
            ...linha,
            contaId: origem.id,
            ordem: i + 1,
          })),
        );
    }
    return "jaTinha";
  }
  let percentuais = comPercentual(daConta);
  let referencia: Origem = percentuais.length ? "conta" : "nenhum";
  if (!percentuais.length && origem.contratoId) {
    const doContrato = comPercentual(
      await tx
        .select({
          pessoaId: contratoRepasse.pessoaId,
          percentual: contratoRepasse.percentual,
        })
        .from(contratoRepasse)
        .where(
          and(
            eq(contratoRepasse.escritorioId, esc),
            eq(contratoRepasse.contratoId, origem.contratoId),
          ),
        )
        .orderBy(asc(contratoRepasse.id)),
    );
    const soma = doContrato.reduce(
      (total, p) => total.plus(p.percentual),
      zero,
    );
    if (soma.compare("99.989") >= 0 && soma.compare("100.011") <= 0) {
      percentuais = doContrato;
      referencia = "contrato";
    }
  }
  if (!percentuais.length && origem.atendimentoId && origem.profissionalId) {
    percentuais = [{ pessoaId: origem.profissionalId, percentual: "100" }];
    referencia = "profissional";
  }
  if (!percentuais.length) return referencia;
  const divisoes = dividirParcelaParaRepasse(
    parcela.valor,
    percentuais,
    pessoaEscritorioId,
  );
  if (!divisoes.length) return "nenhum";
  await tx.insert(lancamentoProfissional).values(
    divisoes.map((linha) => ({
      ...carimbo(ctx),
      ...linha,
      lancamentoId: parcela.id,
    })),
  );
  if (!daConta.length && referencia !== "conta") {
    const daOrigem = dividirParcelaParaRepasse(
      origem.totalConta,
      percentuais,
      pessoaEscritorioId,
    );
    await tx.insert(contaProfissional).values(
      daOrigem.map((linha, i) => ({
        ...carimbo(ctx),
        ...linha,
        contaId: origem.id,
        ordem: i + 1,
      })),
    );
  }
  return referencia;
}

function relatorioInicial(aplicado: boolean) {
  return {
    aplicado,
    parcelas: 0,
    emAberto: 0,
    valorEmAberto: "0.00",
    recebidas: 0,
    parciais: 0,
    repasses: 0,
    colaboradores: {
      jaTinha: 0,
      conta: 0,
      contrato: 0,
      profissional: 0,
      nenhum: 0,
    },
    avisos: [] as string[],
  };
}

class Simulacao extends Error {
  constructor(readonly relatorio: ReturnType<typeof relatorioInicial>) {
    super("Simulação de parcelas anteriores");
  }
}

export async function liberarParcelasAnteriores(
  ctx: Contexto,
  opcoes: { aplicar?: boolean; contasIds?: bigint[] } = {},
) {
  exigir(ctx, "repasses:liberar_anteriores");
  const aplicado = opcoes.aplicar === true;
  const esc = BigInt(ctx.escritorioId);
  if (opcoes.contasIds?.length === 0) return relatorioInicial(aplicado);
  try {
    return await ctx.db.transaction(async (tx) => {
      const relatorio = relatorioInicial(aplicado);
      const [config] = await tx
        .select({ pessoa: contratoConfig.pessoaEscritorioId })
        .from(contratoConfig)
        .where(eq(contratoConfig.escritorioId, esc));
      const filas = await tx
        .select({ origem: conta, parcela: lancamento })
        .from(lancamento)
        .innerJoin(
          conta,
          and(eq(conta.escritorioId, esc), eq(conta.id, lancamento.contaId)),
        )
        .innerJoin(
          tipoConta,
          and(
            eq(tipoConta.escritorioId, esc),
            eq(tipoConta.id, conta.tipoContaId),
            inArray(tipoConta.codigo, ["receber", "ambos"]),
          ),
        )
        .where(
          and(
            eq(lancamento.escritorioId, esc),
            eq(lancamento.anteriorPublicacao, true),
            eq(conta.historica, false),
            isNull(conta.canceladoEm),
            isNull(lancamento.canceladoEm),
            or(
              isNull(lancamento.dtPagamento),
              gte(lancamento.dtPagamento, corte),
            ),
            opcoes.contasIds
              ? inArray(lancamento.contaId, opcoes.contasIds)
              : undefined,
          ),
        )
        .orderBy(asc(conta.id), asc(lancamento.id))
        .for("update", { of: [conta, lancamento] });
      let emAberto = zero;
      for (const { origem, parcela } of filas) {
        relatorio.parcelas++;
        const referencia = await garantirDivisoes(
          tx,
          ctx,
          origem,
          parcela,
          config?.pessoa ?? null,
        );
        relatorio.colaboradores[referencia]++;
        const saldo = Money.of(parcela.saldo ?? parcela.valor);
        const parcial =
          parcela.dtPagamento === null &&
          saldo.compare(zero) > 0 &&
          saldo.compare(parcela.valor) < 0;
        const [atual] = await tx
          .update(lancamento)
          .set({
            anteriorPublicacao: false,
            recebidoSemRepasse: parcial
              ? Money.of(parcela.valor).minus(saldo).toString()
              : parcela.recebidoSemRepasse,
            atualizadoEm: ctx.agora,
            atualizadoPor: BigInt(ctx.usuario.id),
          })
          .where(filtroParcela(esc, parcela.id))
          .returning();
        await registrarAuditoria(tx, ctx, {
          entidade: "lancamento",
          entidadeId: parcela.id,
          acao: "alterar",
          antes: parcela,
          depois: atual,
        });
        if (parcela.dtPagamento === null) {
          relatorio.emAberto++;
          emAberto = emAberto.plus(saldo);
          if (parcial) {
            relatorio.parciais++;
            const [movimento] = await tx
              .select({ id: extrato.id })
              .from(extrato)
              .where(
                and(
                  eq(extrato.escritorioId, esc),
                  eq(extrato.lancamentoId, parcela.id),
                  gte(extrato.dataBaixa, corte),
                  isNull(extrato.canceladoEm),
                  isNull(extrato.estornoDeId),
                ),
              )
              .limit(1);
            if (movimento)
              relatorio.avisos.push(
                `Parcela ${parcela.id} teve recebimento parcial após o corte.`,
              );
          }
          continue;
        }
        relatorio.recebidas++;
        const [movimento] = parcela.extratoId
          ? await tx
              .select()
              .from(extrato)
              .where(
                and(
                  eq(extrato.escritorioId, esc),
                  eq(extrato.id, parcela.extratoId),
                  eq(extrato.lancamentoId, parcela.id),
                  isNull(extrato.canceladoEm),
                  isNull(extrato.estornoDeId),
                ),
              )
          : [];
        if (!movimento) {
          relatorio.avisos.push(
            `Parcela ${parcela.id} quitada sem extrato vinculado.`,
          );
          continue;
        }
        const gerados = await gerarRepassesPorRecebimento(
          tx,
          ctx,
          origem,
          atual,
          movimento,
          true,
        );
        relatorio.repasses += gerados.length;
      }
      relatorio.valorEmAberto = emAberto.toString();
      if (!aplicado) throw new Simulacao(relatorio);
      return relatorio;
    });
  } catch (erro) {
    if (erro instanceof Simulacao) return erro.relatorio;
    throw erro;
  }
}
