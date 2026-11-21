import {
  conta,
  agenda,
  agendamento,
  agendamentoFinanceiro,
  agendamentoProcedimento,
  estadoAgenda,
  parceriaLevantamento,
  parceriaLevantamentoParticipante,
  pessoa,
} from "@curciol/db/schema";
import { formatarBR, horaEmSP } from "@curciol/shared/datas";
import { ErroNegocio } from "@curciol/shared/erros";
import { Money } from "@curciol/shared/money";
import { and, eq, exists, inArray, isNull, or, sql } from "drizzle-orm";
import { registrarAuditoria } from "../auditoria.ts";
import { exigir } from "../autorizacao.ts";
import type { Contexto } from "../contexto.ts";
import {
  exigirCaixaAtiva,
  travarCaixas,
} from "../financeiro/conta-caixa.service.ts";
import {
  obterParcelas,
  type TransacaoFinanceira,
} from "../financeiro/conta.persistencia.ts";
import {
  conflito,
  invalido,
  moedaFinanceira,
  normalizarVencimento,
  somarValores,
  valorMonetario,
} from "../financeiro/conta.regras.ts";
import { criarConta } from "../financeiro/conta.service.ts";
import {
  cancelarContaDoAgendamento,
  quitarParcela,
} from "../financeiro/quitacao.service.ts";

export const programaFinanceiroAgendamento = "agendamentos-financeiro";

type Entrada = {
  agendamentoId: bigint;
  contaCaixaId: bigint;
  tipoPagamentoId: bigint;
  categoriaContaId: bigint;
  tipoDocumentoFinanceiroId: bigint;
  parceriaLevantamentoId?: bigint;
  valor: string;
  vencimento: string;
  quitacao: "N" | "S" | "C";
  chequeNumero?: string;
  chequeBancoId?: bigint;
};

async function lerAgendamento(
  tx: TransacaoFinanceira,
  escritorioId: bigint,
  id: bigint,
  travar = false,
) {
  const consulta = tx
    .select({
      registro: agendamento,
      profissionalId: agenda.profissionalId,
      nomeAgenda: agenda.nome,
      cliente: pessoa.nome,
      estado: estadoAgenda.codigo,
    })
    .from(agendamento)
    .innerJoin(
      agenda,
      and(
        eq(agenda.escritorioId, escritorioId),
        eq(agenda.id, agendamento.agendaId),
      ),
    )
    .innerJoin(
      pessoa,
      and(
        eq(pessoa.escritorioId, escritorioId),
        eq(pessoa.id, agendamento.clienteId),
      ),
    )
    .innerJoin(
      estadoAgenda,
      and(
        eq(estadoAgenda.escritorioId, escritorioId),
        eq(estadoAgenda.id, agendamento.estadoAgendaId),
      ),
    )
    .where(
      and(
        eq(agendamento.escritorioId, escritorioId),
        eq(agendamento.id, id),
        isNull(agendamento.excluidoEm),
      ),
    );
  const [resultado] = await (travar
    ? consulta.for("update", { of: agendamento })
    : consulta);
  if (!resultado)
    throw new ErroNegocio(
      "agendamento_nao_encontrado",
      "Agendamento não encontrado.",
      404,
    );
  return resultado;
}

export async function fichaAtiva(
  tx: TransacaoFinanceira,
  escritorioId: bigint,
  id: bigint,
) {
  const [ficha] = await tx
    .select()
    .from(agendamentoFinanceiro)
    .where(
      and(
        eq(agendamentoFinanceiro.escritorioId, escritorioId),
        eq(agendamentoFinanceiro.agendamentoId, id),
        isNull(agendamentoFinanceiro.excluidoEm),
      ),
    );
  return ficha;
}

function filtroParceria(
  tx: TransacaoFinanceira,
  escritorioId: bigint,
  profissionalId: bigint,
) {
  const participante = parceriaLevantamentoParticipante;
  return and(
    eq(parceriaLevantamento.escritorioId, escritorioId),
    isNull(parceriaLevantamento.excluidoEm),
    eq(parceriaLevantamento.ativo, true),
    eq(parceriaLevantamento.tipo, "FIXA"),
    exists(
      tx
        .select({ id: participante.id })
        .from(participante)
        .where(
          and(
            eq(participante.escritorioId, escritorioId),
            eq(participante.pessoaId, profissionalId),
            eq(participante.parceriaLevantamentoId, parceriaLevantamento.id),
          ),
        ),
    ),
  );
}

export async function selecionarParceriaAgendamento(
  tx: TransacaoFinanceira,
  escritorioId: bigint,
  profissionalId: bigint,
  parceriaId: bigint,
) {
  const [parceria] = await tx
    .select()
    .from(parceriaLevantamento)
    .where(
      and(
        filtroParceria(tx, escritorioId, profissionalId),
        eq(parceriaLevantamento.id, parceriaId),
      ),
    )
    .for("share");
  if (!parceria)
    invalido(
      "Escolha uma parceria fixa ativa da qual o profissional da agenda participe.",
    );
  return parceria;
}

export async function listarParceriasAgendamento(ctx: Contexto, id: bigint) {
  exigir(ctx, programaFinanceiroAgendamento + ":ver");
  const escritorioId = BigInt(ctx.escritorioId);
  return ctx.db.transaction(async (tx) => {
    const { registro, profissionalId } = await lerAgendamento(
      tx,
      escritorioId,
      id,
    );
    return tx
      .select()
      .from(parceriaLevantamento)
      .where(
        and(
          eq(parceriaLevantamento.escritorioId, escritorioId),
          or(
            filtroParceria(tx, escritorioId, profissionalId),
            registro.parceriaLevantamentoId === null
              ? undefined
              : eq(parceriaLevantamento.id, registro.parceriaLevantamentoId),
          ),
        ),
      )
      .orderBy(parceriaLevantamento.nome, parceriaLevantamento.id);
  });
}

export async function listarParceriasDoProfissional(
  ctx: Contexto,
  profissionalId: bigint,
) {
  return ctx.db.transaction((tx) =>
    tx
      .select({ id: parceriaLevantamento.id, nome: parceriaLevantamento.nome })
      .from(parceriaLevantamento)
      .where(filtroParceria(tx, BigInt(ctx.escritorioId), profissionalId))
      .orderBy(parceriaLevantamento.nome, parceriaLevantamento.id),
  );
}

export async function preverDivisaoAgendamento(
  ctx: Contexto,
  profissionalId: bigint,
  parceriaId: bigint,
  entrada: string,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const valor = valorMonetario(moedaFinanceira(entrada).round());
  return ctx.db.transaction(async (tx) => {
    await selecionarParceriaAgendamento(
      tx,
      escritorioId,
      profissionalId,
      parceriaId,
    );
    const divisoes = dividirValorDaParceria(
      valor,
      await participantesDaParceria(tx, escritorioId, parceriaId),
    );
    const linhas = await tx
      .select({ pessoaId: pessoa.id, nome: pessoa.nome })
      .from(pessoa)
      .where(
        and(
          eq(pessoa.escritorioId, escritorioId),
          inArray(
            pessoa.id,
            divisoes.map((item) => item.pessoaId),
          ),
        ),
      );
    const nomes = new Map(linhas.map((item) => [item.pessoaId, item.nome]));
    return divisoes.map((item) => ({
      ...item,
      nome: nomes.get(item.pessoaId) ?? "Colaborador",
    }));
  });
}

type Participante = {
  pessoaId: bigint;
  percentual: string | null;
  recebeResiduo: boolean;
};
export function dividirValorDaParceria(
  entrada: string,
  participantes: Participante[],
) {
  const total = Money.of(entrada).round();
  const ativos = participantes.flatMap((item) =>
    item.percentual !== null &&
    (item.recebeResiduo || Money.of(item.percentual).compare("0") > 0)
      ? [{ ...item, percentual: item.percentual }]
      : [],
  );
  const soma = somarValores(ativos.map((p) => p.percentual));
  if (soma.isZero())
    invalido("A parceria não tem participantes com percentual.");
  if (soma.compare("0.9999") < 0 || soma.compare("1.0001") > 0)
    invalido("Os percentuais da parceria devem somar 100%.");
  const marcado = ativos.findIndex((p) => p.recebeResiduo);
  const destino = marcado >= 0 ? marcado : ativos.length - 1;
  const parcelas = ativos.map((p) => total.times(p.percentual).round());
  parcelas[destino] = total.minus(
    somarValores(
      parcelas.filter((_, i) => i !== destino).map((p) => p.toString()),
    ),
  );
  if (parcelas[destino].compare("0") < 0)
    invalido(
      "A divisão é incompatível com o valor e o participante marcado para o resíduo.",
    );
  return ativos.map(({ pessoaId, percentual }, i) => ({
    pessoaId,
    percentual: Money.of(percentual).times("100").toString(8),
    valor: parcelas[i].toString(),
  }));
}

async function participantesDaParceria(
  tx: TransacaoFinanceira,
  escritorioId: bigint,
  id: bigint,
) {
  const t = parceriaLevantamentoParticipante;
  return tx
    .select({
      pessoaId: t.pessoaId,
      percentual: t.percentual,
      recebeResiduo: t.recebeResiduo,
    })
    .from(t)
    .where(
      and(eq(t.escritorioId, escritorioId), eq(t.parceriaLevantamentoId, id)),
    )
    .orderBy(t.ordem, t.id)
    .for("share");
}

export async function lerFinanceiroAgendamento(ctx: Contexto, id: bigint) {
  exigir(ctx, programaFinanceiroAgendamento + ":ver");
  const escritorioId = BigInt(ctx.escritorioId);
  return ctx.db.transaction(async (tx) => {
    const { registro } = await lerAgendamento(tx, escritorioId, id);
    const [soma] = await tx
      .select({
        valor: sql<string>`coalesce(sum(${agendamentoProcedimento.valorTotal}), 0)`,
      })
      .from(agendamentoProcedimento)
      .where(
        and(
          eq(agendamentoProcedimento.escritorioId, escritorioId),
          eq(agendamentoProcedimento.agendamentoId, id),
        ),
      );
    const ficha = await fichaAtiva(tx, escritorioId, id);
    const [contaVinculada] = ficha
      ? await tx
          .select({
            id: conta.id,
            quitada: conta.quitada,
            numeroDocumento: conta.numeroDocumento,
          })
          .from(conta)
          .where(
            and(
              eq(conta.escritorioId, escritorioId),
              eq(conta.id, ficha.contaReceberId),
            ),
          )
      : [];
    const valorProcedimentos = Money.of(soma.valor).toString();
    const divisoes =
      registro.parceriaLevantamentoId &&
      Money.of(valorProcedimentos).compare("0") > 0
        ? await participantesDaParceria(
            tx,
            escritorioId,
            registro.parceriaLevantamentoId,
          )
        : [];
    return {
      ficha: ficha ?? null,
      conta: contaVinculada ?? null,
      valorProcedimentos,
      participantes: divisoes,
      parceriaLevantamentoId: registro.parceriaLevantamentoId,
    };
  });
}

export async function gerarFinanceiroAgendamento(
  ctx: Contexto,
  dados: Entrada,
) {
  exigir(ctx, programaFinanceiroAgendamento + ":criar");
  const escritorioId = BigInt(ctx.escritorioId);
  const valor = valorMonetario(moedaFinanceira(dados.valor).round());
  if (Money.of(valor).compare("0") <= 0)
    invalido("Informe o valor da conta a receber (maior que zero).");
  const vencimento = normalizarVencimento(dados.vencimento);
  return ctx.db.transaction(async (tx) => {
    const { registro, profissionalId, nomeAgenda, cliente, estado } =
      await lerAgendamento(tx, escritorioId, dados.agendamentoId, true);
    if (estado === "cancelado")
      conflito("Agendamento cancelado não gera financeiro.");
    if (await fichaAtiva(tx, escritorioId, registro.id))
      conflito("Este agendamento já tem financeiro gerado.");
    if (
      registro.parceriaLevantamentoId !== null &&
      dados.parceriaLevantamentoId !== undefined &&
      registro.parceriaLevantamentoId !== dados.parceriaLevantamentoId
    )
      conflito("Altere a parceria no agendamento antes de gerar o financeiro.");
    const parceriaId =
      registro.parceriaLevantamentoId ?? dados.parceriaLevantamentoId ?? null;
    if (parceriaId === null) invalido("Escolha a parceria de repasse.");
    await selecionarParceriaAgendamento(
      tx,
      escritorioId,
      profissionalId,
      parceriaId,
    );
    const profissionais = dividirValorDaParceria(
      valor,
      await participantesDaParceria(tx, escritorioId, parceriaId),
    );
    const caixas = await travarCaixas(tx, escritorioId, [dados.contaCaixaId]);
    exigirCaixaAtiva(caixas.get(dados.contaCaixaId)!);
    const descricao = [
      "Agendamento nº " + registro.id,
      cliente,
      formatarBR(registro.dtInicial) + " " + horaEmSP(registro.dtInicial),
      nomeAgenda,
    ]
      .join(" - ")
      .slice(0, 500);
    const [conta] = await criarConta(
      ctx,
      {
        tipo: "receber",
        pessoaId: registro.clienteId,
        descricao,
        profissionais,
        contaCaixaId: dados.contaCaixaId,
        categoriaContaId: dados.categoriaContaId,
        tipoDocumentoFinanceiroId: dados.tipoDocumentoFinanceiroId,
        plano: {
          forma: "simples",
          valor,
          vencimento,
          tipoPagamentoId: dados.tipoPagamentoId,
        },
      },
      { tx, agendamentoId: registro.id, profissionalId },
    );
    const [parcela] = await obterParcelas(tx, conta);
    if (dados.quitacao !== "N") {
      await quitarParcela(
        ctx,
        conta.id,
        parcela.id,
        {
          contaCaixaId: dados.contaCaixaId,
          tipoPagamentoId: dados.tipoPagamentoId,
          dataBaixa: vencimento,
          compensado: dados.quitacao === "C",
          chequeBancoId: dados.chequeBancoId,
          chequeNumero: dados.chequeNumero,
        },
        tx,
      );
    }
    if (parceriaId !== registro.parceriaLevantamentoId) {
      const [atual] = await tx
        .update(agendamento)
        .set({
          parceriaLevantamentoId: parceriaId,
          atualizadoEm: ctx.agora,
          atualizadoPor: BigInt(ctx.usuario.id),
        })
        .where(
          and(
            eq(agendamento.escritorioId, escritorioId),
            eq(agendamento.id, registro.id),
          ),
        )
        .returning();
      await registrarAuditoria(tx, ctx, {
        entidade: "agendamento",
        entidadeId: registro.id,
        acao: "alterar",
        antes: registro,
        depois: atual,
      });
    }
    const [ficha] = await tx
      .insert(agendamentoFinanceiro)
      .values({
        escritorioId,
        agendamentoId: registro.id,
        contaReceberId: conta.id,
        lancamentoId: parcela.id,
        contaCaixaId: dados.contaCaixaId,
        parceriaLevantamentoId: parceriaId,
        valor,
        quitadoAoGerar: dados.quitacao !== "N",
        criadoEm: ctx.agora,
        criadoPor: BigInt(ctx.usuario.id),
      })
      .returning();
    await registrarAuditoria(tx, ctx, {
      entidade: "agendamento_financeiro",
      entidadeId: ficha.id,
      acao: "criar",
      depois: ficha,
    });
    return ficha;
  });
}

export async function desfazerFinanceiroAgendamento(ctx: Contexto, id: bigint) {
  exigir(ctx, programaFinanceiroAgendamento + ":excluir");
  const escritorioId = BigInt(ctx.escritorioId);
  return ctx.db.transaction(async (tx) => {
    await lerAgendamento(tx, escritorioId, id, true);
    const ficha = await fichaAtiva(tx, escritorioId, id);
    if (!ficha) return null;
    // PENDENCIA PEND-035: verificar repasses vinculados quando a fase 09 os criar.
    await cancelarContaDoAgendamento(tx, ctx, ficha.contaReceberId, id);
    const [atual] = await tx
      .update(agendamentoFinanceiro)
      .set({
        excluidoEm: ctx.agora,
        atualizadoEm: ctx.agora,
        atualizadoPor: BigInt(ctx.usuario.id),
      })
      .where(
        and(
          eq(agendamentoFinanceiro.escritorioId, escritorioId),
          eq(agendamentoFinanceiro.id, ficha.id),
        ),
      )
      .returning();
    await registrarAuditoria(tx, ctx, {
      entidade: "agendamento_financeiro",
      entidadeId: ficha.id,
      acao: "excluir",
      antes: ficha,
      depois: atual,
    });
    return atual;
  });
}
