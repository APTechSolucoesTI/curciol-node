import {
  andamento,
  area,
  assunto,
  configBuscaAPartir,
  configBuscaPrazo,
  configBuscaPrazoTexto,
  envolvimento,
  etapaPalavrasChaves,
  jornal,
  processo,
  processoPublicacoes,
  publicacao,
  publicacaoEtapa,
  publicacaoSugestaoPrazo,
  requisicaoPagamento,
  requisicaoPagamentoCliente,
  statusProcessual,
  statusRequisicaoPagamento,
  tipoAndamento,
  tipoPrazo,
  tipoProcesso,
  tiposRequisicaoPagamento,
} from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, asc, eq, exists, isNull, or } from "drizzle-orm";
import { registrarAuditoria } from "../auditoria.ts";
import type { Contexto } from "../contexto.ts";
import { transacaoProcessual } from "./dados-processo.ts";

export function listarAssuntosDaArea(ctx: Contexto, areaId: bigint) {
  return ctx.db
    .select()
    .from(assunto)
    .where(
      and(
        eq(assunto.escritorioId, BigInt(ctx.escritorioId)),
        eq(assunto.areaId, areaId),
        isNull(assunto.excluidoEm),
      ),
    )
    .orderBy(asc(assunto.nome), asc(assunto.id));
}

export function listarEnvolvimentosDoTipo(ctx: Contexto, tipoId: bigint) {
  return ctx.db
    .select()
    .from(envolvimento)
    .where(
      and(
        eq(envolvimento.escritorioId, BigInt(ctx.escritorioId)),
        eq(envolvimento.tipoProcessoId, tipoId),
        isNull(envolvimento.excluidoEm),
      ),
    )
    .orderBy(asc(envolvimento.nome), asc(envolvimento.id));
}

export function listarStatusDoTipo(ctx: Contexto, tipoId: bigint) {
  return ctx.db
    .select()
    .from(statusProcessual)
    .where(
      and(
        eq(statusProcessual.escritorioId, BigInt(ctx.escritorioId)),
        eq(statusProcessual.tipoProcessoId, tipoId),
        isNull(statusProcessual.excluidoEm),
      ),
    )
    .orderBy(asc(statusProcessual.nome), asc(statusProcessual.id));
}

const catalogos = {
  area: {
    tabela: area,
    dependencias: [
      [processo, processo.areaId],
      [assunto, assunto.areaId],
    ],
  },
  assunto: { tabela: assunto, dependencias: [[processo, processo.assuntoId]] },
  envolvimento: {
    tabela: envolvimento,
    dependencias: [[processo, processo.envolvimentoId]],
  },
  status_processual: {
    tabela: statusProcessual,
    dependencias: [[processo, processo.statusProcessualId]],
  },
  tipo_processo: {
    tabela: tipoProcesso,
    dependencias: [
      [processo, processo.tipoProcessoId],
      [envolvimento, envolvimento.tipoProcessoId],
      [statusProcessual, statusProcessual.tipoProcessoId],
    ],
  },
  tipo_andamento: {
    tabela: tipoAndamento,
    dependencias: [[andamento, andamento.tipoAndamentoId]],
  },
  jornal: { tabela: jornal, dependencias: [[publicacao, publicacao.jornalId]] },
  publicacao_etapa: {
    tabela: publicacaoEtapa,
    dependencias: [
      [andamento, andamento.publicacaoEtapaId],
      [publicacao, publicacao.publicacaoEtapaId],
      [processoPublicacoes, processoPublicacoes.publicacaoEtapaId],
      [etapaPalavrasChaves, etapaPalavrasChaves.publicacaoEtapaId],
    ],
  },
  config_busca_prazo: {
    tabela: configBuscaPrazo,
    dependencias: [
      [publicacaoSugestaoPrazo, publicacaoSugestaoPrazo.configBuscaPrazoId],
      [configBuscaPrazoTexto, configBuscaPrazoTexto.configBuscaPrazoId],
    ],
  },
  config_busca_a_partir: {
    tabela: configBuscaAPartir,
    dependencias: [[configBuscaPrazo, configBuscaPrazo.configBuscaAPartirId]],
  },
  tipo_prazo: {
    tabela: tipoPrazo,
    dependencias: [[configBuscaPrazo, configBuscaPrazo.tipoPrazoId]],
  },
  status_requisicao_pagamento: {
    tabela: statusRequisicaoPagamento,
    dependencias: [
      [
        requisicaoPagamentoCliente,
        requisicaoPagamentoCliente.statusRequisicaoPagamentoId,
      ],
      [
        requisicaoPagamentoCliente,
        requisicaoPagamentoCliente.statusAntesQuitadoId,
      ],
    ],
  },
  tipos_requisicao_pagamento: {
    tabela: tiposRequisicaoPagamento,
    dependencias: [
      [requisicaoPagamento, requisicaoPagamento.tiposRequisicaoPagamentoId],
    ],
  },
} as const;

export function excluirCadastroProcessual(
  ctx: Contexto,
  cadastro: keyof typeof catalogos,
  id: bigint,
) {
  return transacaoProcessual(ctx, async (tx, escritorioId) => {
    const { tabela, dependencias } = catalogos[cadastro];
    const filtro = and(
      eq(tabela.escritorioId, escritorioId),
      eq(tabela.id, id),
      isNull(tabela.excluidoEm),
    );
    const [anterior] = await tx.select().from(tabela).where(filtro);
    if (!anterior)
      throw new ErroNegocio(
        "cadastro_nao_encontrado",
        "Cadastro não encontrado.",
        404,
      );
    const [emUso] = await tx
      .select({ id: tabela.id })
      .from(tabela)
      .where(
        and(
          filtro,
          or(
            ...dependencias.map(([dependencia, coluna]) =>
              exists(
                tx
                  .select({ id: dependencia.id })
                  .from(dependencia)
                  .where(
                    and(
                      eq(dependencia.escritorioId, escritorioId),
                      eq(coluna, id),
                    ),
                  ),
              ),
            ),
          ),
        ),
      );
    if (emUso)
      throw new ErroNegocio(
        "cadastro_em_uso",
        "Não é possível deletar este registro pois ele está sendo utilizado em outra parte do sistema.",
        409,
      );
    const [alterado] = await tx
      .update(tabela)
      .set({
        excluidoEm: ctx.agora,
        atualizadoEm: ctx.agora,
        atualizadoPor: BigInt(ctx.usuario.id),
      })
      .where(filtro)
      .returning();
    await registrarAuditoria(tx, ctx, {
      entidade: cadastro,
      entidadeId: id,
      acao: "excluir",
      antes: anterior,
      depois: alterado,
    });
    return alterado;
  });
}
