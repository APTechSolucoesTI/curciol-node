import { copiarTabela, type CopiaTabela } from "../copiar-tabela.ts";
import { identificarEscritorioLegado } from "../escritorio-legado.ts";
import { codigoLegado } from "../mapas/sql.ts";
import type { Etapa } from "./tipos.ts";

const limiteValorCausa = "999999999999.99";

const copias: readonly CopiaTabela[] = [
  ...[
    "tribunal",
    "foro",
    "comarca",
    "vara",
    "orgao",
    "area",
    "assunto",
    "tipo_andamento",
  ].map((origem) => ({ origem })),
  { origem: "jornal", conciliarDuplicadosIdenticos: "sem-auditoria" },
  {
    origem: "tipo_processo",
    substituir: {
      codigo: (tx) =>
        tx`${codigoLegado(tx, "tipo_processo")}::public.codigo_tipo_processo`,
    },
  },
  { origem: "envolvimento" },
  { origem: "status_processual" },
  {
    origem: "processo",
    substituir: {
      valor_causa: (
        tx,
      ) => tx`case when abs(round(l.valor_causa::numeric, 2)) <= ${limiteValorCausa}::numeric
        then round(l.valor_causa::numeric, 2) end`,
    },
  },
  { origem: "processo_vinculo", conciliarDuplicadosIdenticos: true },
  { origem: "contraparte" },
  { origem: "classificacoes_contraparte_dados" },
  { origem: "classificacoes_contraparte" },
  {
    origem: "publicacao_etapa",
    substituir: {
      oculta_cliente: (tx) =>
        tx`coalesce(${codigoLegado(tx, "publicacao_etapa")} = 'oculta', false)`,
      abertura_judicial: (
        tx,
      ) => tx`coalesce(${codigoLegado(tx, "publicacao_etapa")} = 'abertura'
        and upper(btrim(l.judicial)) in ('S','T'), false)`,
      abertura_extrajudicial: (
        tx,
      ) => tx`coalesce(${codigoLegado(tx, "publicacao_etapa")} = 'abertura'
        and upper(btrim(l.extrajudicial)) in ('S','T'), false)`,
    },
  },
  { origem: "etapa_palavras_chaves" },
  { origem: "andamento" },
  {
    origem: "publicacao",
    renomear: { numero_processo: "numero_unico_processo" },
    substituir: {
      jornal_id: (tx, escritorio) => tx`coalesce((
        select j.id from legacy.jornal original
        join public.jornal j on j.nome = normalize(original.nome, NFC)
          and j.escritorio_id = ${escritorio ?? null}::bigint
          and j.excluido_em is null
        where original.id = l.jornal_id
      ), l.jornal_id)`,
    },
  },
  { origem: "processo_publicacoes" },
  { origem: "publicacao_movimentacao" },
  { origem: "publicacao_profissional" },
  {
    origem: "tipo_prazo",
    substituir: {
      codigo: (tx) =>
        tx`${codigoLegado(tx, "tipo_prazo")}::public.codigo_tipo_prazo`,
    },
  },
  { origem: "config_busca_a_partir" },
  { origem: "config_busca_prazo" },
  { origem: "config_busca_prazo_texto" },
  { origem: "publicacao_sugestao_prazo" },
  {
    origem: "tipos_requisicao_pagamento",
    substituir: {
      codigo: (tx) =>
        tx`${codigoLegado(tx, "tipos_requisicao_pagamento")}::public.codigo_tipo_requisicao_pagamento`,
    },
  },
  {
    origem: "status_requisicao_pagamento",
    substituir: {
      codigo: (tx) =>
        tx`${codigoLegado(tx, "status_requisicao_pagamento")}::public.codigo_status_requisicao_pagamento`,
    },
  },
  {
    origem: "requisicao_pagamento",
    substituir: {
      historica: (tx) => tx`exists (
        select 1 from legacy.requisicao_pagamento anterior
        where anterior.processo_id = l.processo_id
          and anterior.tipos_requisicao_pagamento_id = l.tipos_requisicao_pagamento_id
          and anterior.id < l.id
      )`,
    },
  },
  { origem: "requisicao_pagamento_cliente" },
  {
    origem: "requisicao_pagamento_etapa2",
    renomear: { protocolo_depre_data: "protocolo_depre_entidade_devedora" },
    substituir: {
      protocolo_depre_numero: (tx) =>
        tx`nullif(btrim(l.numero_depre_entidade_devedora), '')`,
    },
  },
  { origem: "requisicao_pagamento_etapa3" },
];

export const processosPublicacoes: Etapa = {
  numero: "04",
  nome: "processos-publicacoes",
  tabelas: [
    ...copias.map(({ origem }) => origem),
    "processo_vinculo_historico",
    "processo_publicacoes_historico",
  ],
  async importar(tx) {
    const escritorio = await identificarEscritorioLegado(tx);
    for (const copia of copias) await copiarTabela(tx, copia, escritorio);
    await copiarTabela(tx, {
      origem: "processo_vinculo",
      destino: "processo_vinculo_historico",
      filtrar: (tx) => tx`exists (
        select 1 from etl.quarentena q
        join public.processo_vinculo ativo on ativo.escritorio_id = ${escritorio}::bigint
          and ativo.processo_incidente_id = l.processo_incidente_id
          and ativo.processo_principal_id <> l.processo_principal_id
        where q.tabela = 'processo_vinculo' and q.legacy_id = l.id::text
          and q.motivo = 'Registro duplicado.' and not q.aceita
      )`,
    }, escritorio);
    await tx`
      delete from etl.quarentena q using public.processo_vinculo_historico h
      where h.escritorio_id = ${escritorio}::bigint
        and q.tabela = 'processo_vinculo' and q.legacy_id = h.id::text
        and q.motivo = 'Registro duplicado.'
    `;
    await copiarTabela(tx, {
      origem: "processo_publicacoes",
      destino: "processo_publicacoes_historico",
      filtrar: (tx) => tx`exists (
        select 1 from etl.quarentena q
        join public.processo_publicacoes ativo on ativo.escritorio_id = ${escritorio}::bigint
          and ativo.processo_id = l.processo_id
          and ativo.publicacao_id is not distinct from l.publicacao_id
          and ativo.andamento_id is not distinct from l.andamento_id
        where q.tabela = 'processo_publicacoes' and q.legacy_id = l.id::text
          and q.motivo = 'Registro duplicado.' and not q.aceita
      )`,
    }, escritorio);
    await tx`
      delete from etl.quarentena q using public.processo_publicacoes_historico h
      where h.escritorio_id = ${escritorio}::bigint
        and q.tabela = 'processo_publicacoes' and q.legacy_id = h.id::text
        and q.motivo = 'Registro duplicado.'
    `;
    await tx`
      insert into etl.quarentena (tabela, legacy_id, motivo)
      select 'processo', l.id::text, 'Valor da causa excede o limite; processo e vínculos preservados.'
      from legacy.processo l join public.processo p on p.id = l.id and p.escritorio_id = ${escritorio}::bigint
      where p.valor_causa is null and abs(round(l.valor_causa::numeric, 2)) > ${limiteValorCausa}::numeric
      on conflict do nothing
    `;
  },
};
