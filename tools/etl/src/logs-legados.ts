import type { TransactionSql } from "postgres";

export async function importarLogs(tx: TransactionSql, escritorio: string) {
  await tx`
    insert into public.auditoria (id, escritorio_id, entidade, entidade_id, acao, depois, usuario_id, request_id, criado_em)
    select l.id, ${escritorio}::bigint,
      case when l.tablename ~ '^[a-z_][a-z0-9_]*$' then l.tablename else 'legado' end,
      case when l.primarykey = 'id' and l.pkvalue ~ '^[0-9]+$' then l.pkvalue else l.id::text end,
      case upper(btrim(l.operation)) when 'INSERT' then 'criar' when 'UPDATE' then 'alterar'
        when 'DELETE' then 'excluir' else 'acao_especial' end,
      case when l.columnname ~ '^[a-z_][a-z0-9_]*$' then jsonb_build_object('coluna', l.columnname) end,
      u.id, 'legado-alteracao-' || l.id, l.logdate at time zone 'America/Sao_Paulo'
    from legacy.system_change_log l
    left join public.usuario u on lower(u.login) = lower(l.login)
      and exists (select 1 from public.usuario_escritorio ue
        where ue.usuario_id = u.id and ue.escritorio_id = ${escritorio}::bigint)
    where l.logdate >= now() at time zone 'America/Sao_Paulo' - interval '5 years'
      and l.logdate <= now() at time zone 'America/Sao_Paulo'
    on conflict do nothing
  `;
  await tx`
    insert into public.log_acesso (id, escritorio_id, usuario_id, login_em, logout_em, ip, user_agent)
    select l.id, ${escritorio}::bigint, u.id, l.login_time at time zone 'America/Sao_Paulo',
      l.logout_time at time zone 'America/Sao_Paulo',
      case when pg_input_is_valid(l.access_ip, 'inet') then
        network(set_masklen(l.access_ip::inet, case family(l.access_ip::inet) when 4 then 24 else 48 end))
      end, ''
    from legacy.system_access_log l
    join public.usuario u on lower(u.login) = lower(l.login)
    join public.usuario_escritorio ue on ue.usuario_id = u.id and ue.escritorio_id = ${escritorio}::bigint
    where l.login_time >= now() at time zone 'America/Sao_Paulo' - interval '12 months'
      and l.login_time <= now() at time zone 'America/Sao_Paulo'
      and pg_input_is_valid(l.access_ip, 'inet')
    on conflict do nothing
  `;
  await tx`
    insert into etl.quarentena (tabela, legacy_id, motivo)
    select 'system_access_log', l.id::text, 'Usuário ou IP válido ausente no histórico de acesso.'
    from legacy.system_access_log l
    where l.login_time >= now() at time zone 'America/Sao_Paulo' - interval '12 months'
      and l.login_time <= now() at time zone 'America/Sao_Paulo'
      and not exists (select 1 from public.log_acesso a where a.id = l.id and a.escritorio_id = ${escritorio}::bigint)
    on conflict do nothing
  `;
}
