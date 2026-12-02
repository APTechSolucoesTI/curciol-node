import { copiarTabela, type CopiaTabela } from "../copiar-tabela.ts";
import { identificarEscritorioLegado } from "../escritorio-legado.ts";
import { codigoLegado } from "../mapas/sql.ts";
import { restaurarReferencia } from "../restaurar-referencia.ts";
import type { Etapa } from "./tipos.ts";

const copias: readonly CopiaTabela[] = [
  { origem: "banco" },
  ...(
    [
      "tipo_conta",
      "tipo_conta_caixa",
      "tipo_pagamento",
      "tipo_doc_financeiro_padrao",
      "tipo_extrato",
      "tipo_documento_financeiro",
      "categoria_conta",
    ] as const
  ).map((origem): CopiaTabela => ({
    origem,
    substituir: { codigo: (tx) => codigoLegado(tx, origem) },
  })),
  { origem: "beneficiario_credito" },
  {
    origem: "conta_caixa",
    renomear: { saldo: "saldo_instantaneo" },
    substituir: {
      saldo: (tx) =>
        tx`round(coalesce(l.saldo_instantaneo, l.saldo_inicial)::numeric, 2)`,
      saldo_nao_compensado: (tx) =>
        tx`round(coalesce(l.saldo_nao_compensado, 0)::numeric, 2)`,
    },
  },
  { origem: "financeiro_configuracao" },
  {
    origem: "conta",
    substituir: {
      conta_origem_id: (tx) => tx`null::bigint`,
      historica: (tx) => tx`exists (
        select 1 from legacy.conta anterior
        where anterior.escritorio_id = l.escritorio_id
          and anterior.tipo_documento_financeiro_id = l.tipo_documento_financeiro_id
          and anterior.numero_documento = l.numero_documento
          and anterior.id < l.id
      )`,
      tipo_lancamento: (tx) => tx`case upper(btrim(l.tipo_lancamento))
        when 'S' then 'simples' when 'P' then 'parcelada' when 'R' then 'recorrente' end`,
    },
  },
  { origem: "lote_pagamento", renomear: { desfeito_por: "desfeito_user_id" } },
  {
    origem: "lancamento",
    substituir: {
      extrato_id: (tx) => tx`null::bigint`,
      parcela: (tx) => tx`coalesce(l.parcela, 1)`,
      valor_total: (tx) => tx`round(coalesce(l.valor_total::numeric,
        l.valor::numeric + coalesce(l.acrescimo::numeric, 0) - coalesce(l.desconto::numeric, 0)), 2)`,
      cancelado_em: (
        tx,
      ) => tx`case when upper(btrim(l.cancelado)) in ('S','T') then
        l.dt_vencimento::timestamp at time zone 'America/Sao_Paulo' end`,
    },
  },
  {
    origem: "extrato",
    substituir: {
      extrato_vinculado: (tx) => tx`null::bigint`,
      entrada_valor: (tx) =>
        tx`round(coalesce(l.entrada_valor, 0)::numeric, 2)`,
      saida_valor: (tx) => tx`round(coalesce(l.saida_valor, 0)::numeric, 2)`,
    },
  },
  ...[
    "lote_pagamento_item",
    "conta_profissional",
    "lancamento_profissional",
  ].map((origem) => ({ origem })),
  {
    origem: "lancamento_profissional_ajuste",
    substituir: {
      tipo: (tx) => tx`case upper(btrim(l.tipo))
        when 'A' then 'acrescimo' when 'D' then 'desconto' end`,
    },
  },
];

export const financeiro: Etapa = {
  numero: "07",
  nome: "financeiro",
  tabelas: copias.map(({ origem }) => origem),
  async importar(tx) {
    const escritorio = await identificarEscritorioLegado(tx);
    for (const copia of copias) await copiarTabela(tx, copia, escritorio);
    await restaurarReferencia(
      tx,
      escritorio,
      "conta",
      "conta_origem_id",
      "conta",
      // O PHP também grava aqui o ID do atendimento, já preservado em atendimento_id.
      tx`nullif(l.conta_origem_id, l.atendimento_id)`,
    );
    await restaurarReferencia(
      tx,
      escritorio,
      "lancamento",
      "extrato_id",
      "extrato",
    );
    await restaurarReferencia(
      tx,
      escritorio,
      "extrato",
      "extrato_vinculado",
      "extrato",
    );
  },
};
