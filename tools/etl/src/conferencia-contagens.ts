import type { TransactionSql } from "postgres";
import { comparar } from "./conferencia.ts";
import { etapas } from "./etapas/index.ts";

const destinos = new Set(etapas.flatMap(({ tabelas }) => tabelas ?? []));
const dePara: Readonly<Record<string, string>> = {
  grupo: "pessoa_papel_tipo",
  system_users: "usuario",
  system_group: "grupo",
  system_user_group: "usuario_grupo",
  system_group_program: "grupo_programa",
  system_user_program: "usuario_programa",
  system_user_unit: "usuario_escritorio",
  system_access_log: "log_acesso",
  system_change_log: "auditoria",
  log_crontab: "job_execucao",
  email_assinatura: "email_assinatura_versao",
};
const descartadas = new Set([
  "tmp_documento",
  "material",
  "atendimento_material",
  "unidade_medida",
  "movimentacao",
  "formulario",
  "questao",
  "resposta",
  "resposta_formulario",
  "system_sql_log",
  "system_request_log",
  "system_document",
  "system_document_category",
  "system_document_group",
  "system_document_user",
]);
const mantidasNoLegado = new Set([
  "system_unit",
  "system_program",
  "system_preference",
  "system_message",
  "system_notification",
  "fluxo_caixa_analitico",
  "fluxo_caixa_sintetico",
  "whatsapp_config",
  "cep_cache",
]);
const vinculosSemId = new Set([
  "usuario_grupo",
  "grupo_programa",
  "usuario_programa",
  "usuario_escritorio",
  "apmail_conversa_email",
  "apmail_sincronizacao",
]);
const destinosHistoricos = new Map([
  ["processo_vinculo", "processo_vinculo_historico"],
  ["processo_publicacoes", "processo_publicacoes_historico"],
  ["atendimento", "atendimento_ficha_historica"],
  ["compromisso", "compromisso_historico"],
  ["lote_pagamento_item", "lote_pagamento_item_historico"],
  ["agendamento", "agendamento_historico"],
  ["bloqueio", "bloqueio_historico"],
  ["agendamento_procedimento", "agendamento_procedimento_historico"],
  ["atendimento_procedimento", "atendimento_procedimento_historico"],
]);
const listasEmHistorico = new Map([
  ["atendimento_historico", ["atendimento_ficha_historica", "historicos"]],
  ["atendimento_procedimento", ["atendimento_ficha_historica", "procedimentos"]],
  ["convidado_compromisso", ["compromisso_historico", "convidados"]],
  ["convidado", ["agendamento_historico", "convidados"]],
  ["estado_agendamento", ["agendamento_historico", "estados"]],
  ["agendamento_procedimento", ["agendamento_historico", "procedimentos"]],
]);

function dentroDoPrazo(tx: TransactionSql, tabela: string) {
  if (tabela === "system_access_log")
    return tx`
    l.login_time between ((now() at time zone 'America/Sao_Paulo') - interval '12 months')
      and (now() at time zone 'America/Sao_Paulo')`;
  if (tabela === "system_change_log")
    return tx`
    l.logdate between ((now() at time zone 'America/Sao_Paulo') - interval '5 years')
      and (now() at time zone 'America/Sao_Paulo')`;
  if (tabela === "estado_agenda")
    return tx`
    exists (select 1 from etl.map_estado_agenda m where m.legacy_id = l.id and m.novo_codigo is not null)`;
  return tx`true`;
}

async function compararUsuariosEscritorio(
  tx: TransactionSql,
  escritorio: string,
) {
  const [linha] = await tx<{ esperado: string; atual: string }[]>`
    with unidades as (
      select id as usuario_id, system_unit_id from legacy.system_users
      union
      select system_user_id, system_unit_id from legacy.system_user_unit
    ), alvo as (
      select u.usuario_id from unidades u
      join legacy.escritorio e on e.system_unit_id = u.system_unit_id and e.id = ${escritorio}::bigint
      where not exists (select 1 from etl.quarentena q where q.tabela = 'system_users'
        and q.legacy_id = u.usuario_id::text and q.aceita
        and not exists (select 1 from public.usuario p where p.id = u.usuario_id))
    )
    select (select count(*)::text from alvo) as esperado,
      (select count(*)::text from public.usuario_escritorio where escritorio_id = ${escritorio}::bigint) as atual
  `;
  return comparar(
    "Contagens por tabela",
    "Unidades de usuário e unidade padrão",
    linha.esperado,
    linha.atual,
  );
}

export async function conferirContagens(
  tx: TransactionSql,
  escritorio: string,
) {
  const colunas = await tx<{ tabela: string; colunas: string[] }[]>`
    select table_name as tabela, array_agg(column_name::text) as colunas
    from information_schema.columns where table_schema = 'public' group by table_name
  `;
  const esquema = new Map(
    colunas.map(({ tabela, colunas }) => [tabela, new Set(colunas)]),
  );
  const origem = await tx<{ tabela: string }[]>`
    select table_name as tabela from information_schema.tables
    where table_schema = 'legacy' and table_type = 'BASE TABLE' order by table_name
  `;
  const linhas = [];
  for (const { tabela } of origem) {
    if (!/^[a-z_][a-z0-9_]*$/.test(tabela))
      throw new Error("Nome de tabela legado inválido para a conferência.");
    if (tabela === "system_user_unit") {
      linhas.push(await compararUsuariosEscritorio(tx, escritorio));
      continue;
    }
    if (tabela === "email_config") {
      const [linha] = await tx<{ esperado: string; encontrado: string }[]>`
        select count(distinct l.escritorio_id) filter (where not exists (
          select 1 from etl.quarentena q where q.tabela = 'email_config' and q.legacy_id = l.id::text and q.aceita
        ))::text as esperado,
        (select count(*)::text from public.escritorio_integracao where tipo = 'smtp' and escritorio_id = ${escritorio}::bigint) as encontrado
        from legacy.email_config l where l.escritorio_id = ${escritorio}::bigint
      `;
      linhas.push(
        comparar(
          "Contagens por tabela",
          "Configurações SMTP",
          linha.esperado,
          linha.encontrado,
        ),
      );
      continue;
    }
    const destino = Object.hasOwn(dePara, tabela)
      ? dePara[tabela]
      : destinos.has(tabela)
        ? tabela
        : undefined;
    if (!destino) {
      const [bruto] = await tx<
        { quantidade: string }[]
      >`select count(*)::text as quantidade from legacy.${tx(tabela)}`;
      if (
        descartadas.has(tabela) ||
        tabela.startsWith("bkp_") ||
        mantidasNoLegado.has(tabela)
      ) {
        linhas.push(
          comparar(
            "Contagens por tabela",
            `${tabela} (${bruto.quantidade} registros fora da carga)`,
            "0",
            "0",
          ),
        );
      } else {
        linhas.push(
          comparar("Tabelas sem mapeamento", tabela, "0", bruto.quantidade),
        );
      }
      continue;
    }
    const idOrigem = tabela === "apchat_contato_ignorado" ? "contato_id" : "id";
    const campoId = tx("l." + idOrigem);
    const escopo = esquema.get(destino)?.has("escritorio_id")
      ? tx`and d.escritorio_id = ${escritorio}::bigint`
      : tx``;
    const temIdDest = !vinculosSemId.has(destino);
    const elegivel = dentroDoPrazo(tx, tabela);
    const retidoNoDestino = tabela === "system_access_log"
      ? tx`and (d.login_em at time zone 'America/Sao_Paulo') between
        ((now() at time zone 'America/Sao_Paulo') - interval '12 months')
        and (now() at time zone 'America/Sao_Paulo')`
      : tx``;
    const aceito =
      tabela === "apmail_conversa_email"
        ? tx`false`
        : tx`
      exists (select 1 from etl.quarentena q where q.tabela = ${tabela}
        and q.legacy_id = ${campoId}::text and q.aceita)
      ${temIdDest ? tx`and not exists (select 1 from public.${tx(destino)} d where d.id = ${campoId} ${escopo})` : tx``}
    `;
    const acrescimo =
      tabela === "system_group"
        ? tx`
      case when exists (select 1 from legacy.system_group where lower(btrim(name)) = 'sócio') then 0 else 1 end
    `
        : tx`0`;
    const tabelaHistorica = destinosHistoricos.get(tabela);
    const listaHistorica = listasEmHistorico.get(tabela);
    const historico = tabelaHistorica
      ? tx`(select count(*) from public.${tx(tabelaHistorica)} h
        where h.escritorio_id = ${escritorio}::bigint)`
      : tx`0`;
    const itensHistoricos = listaHistorica
      ? tx`(select coalesce(sum(jsonb_array_length(${tx("h." + listaHistorica[1])})), 0)
        from public.${tx(listaHistorica[0])} h where h.escritorio_id = ${escritorio}::bigint)`
      : tx`0`;
    const [linha] = await tx<
      {
        bruto: string;
        esperado: string;
        atual: string;
        em_quarentena: string;
      }[]
    >`
      select count(*)::text as bruto,
        (count(*) filter (where (${elegivel}) and not (${aceito})) + (${acrescimo}))::text as esperado,
        count(*) filter (where (${elegivel}) and (${aceito}))::text as em_quarentena,
        ((select count(*) from public.${tx(destino)} d where true ${escopo} ${retidoNoDestino})
          + ${historico} + ${itensHistoricos})::text as atual
      from legacy.${tx(tabela)} l
    `;
    linhas.push(
      comparar(
        "Contagens por tabela",
        `${tabela} → ${destino} (${linha.bruto} no legado, ${linha.em_quarentena} aceitos fora da carga)`,
        linha.esperado,
        linha.atual,
      ),
    );
  }
  const [portal] = await tx<{ esperado: string; encontrado: string }[]>`
    select count(*)::text as esperado,
      (select count(*)::text from public.portal_acesso
        where escritorio_id = ${escritorio}::bigint) as encontrado
    from legacy.pessoa l join public.pessoa p on p.id = l.id and p.escritorio_id = ${escritorio}::bigint
    where nullif(l.senha, '') is not null and l.usuario = p.cpf_cnpj
      and p.cpf_cnpj ~ '^[0-9]{11}([0-9]{3})?$'
      and exists (select 1 from legacy.pessoa_grupo pg join etl.map_grupo g on g.legacy_id = pg.grupo_id
        where pg.pessoa_id = l.id and g.novo_codigo = 'cliente')
  `;
  linhas.push(
    comparar(
      "Contagens de dados derivados",
      "Acessos do portal",
      portal.esperado,
      portal.encontrado,
    ),
  );
  const [estruturaArquivos] = await tx<
    { existe: boolean }[]
  >`select to_regclass('etl.arquivo_legado') is not null as existe`;
  if (estruturaArquivos.existe) {
    const [arquivos] = await tx<{ esperado: string; encontrado: string }[]>`
      select count(distinct m.arquivo_id)::text as esperado, count(distinct a.id)::text as encontrado
      from etl.arquivo_legado m left join public.arquivo a
        on a.id = m.arquivo_id and a.escritorio_id = m.escritorio_id
      where m.escritorio_id = ${escritorio}::bigint
    `;
    linhas.push(
      comparar(
        "Contagens de dados derivados",
        "Arquivos mapeados",
        arquivos.esperado,
        arquivos.encontrado,
      ),
    );
  }
  return linhas;
}
