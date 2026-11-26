export const consultasApchat = {
  integracaoDaEmpresa: "select curciol.f_integracao($1::uuid) as ativa",
  contatosPorNumeros: `
    select id, name, number, email, cpf, "firstName", "lastName", "businessName", "birthdayDate"
    from curciol.f_contatos(null, $1::varchar[]) where not "isGroup"`,
  contato: `
    select c.id, c.name, c.number, c.email, c."createdAt", t.id as "ticketId"
    from curciol.f_contatos(array[$1::int]) c
    left join lateral (
      select id from curciol.f_tickets(null, array[c.id]::int[])
      where not arquivado order by "updatedAt" desc, id desc limit 1
    ) t on true where not coalesce(c."isGroup", false)`,
  listar: `
    with filtrados as (
      select c.id, c.name, c.number, c.pushname, c."createdAt" as criado_em,
             t.id as ticket_id, t.status as ticket_status, t."lastMessage" as ultima_mensagem,
             t."updatedAt" as ultima_mensagem_em, a.name as atendente, f.queue as fila
      from curciol.f_contatos() c
      left join (
        select distinct on (tk."contactId") tk.* from curciol.f_tickets() tk
        order by tk."contactId", tk."updatedAt" desc
      ) t on t."contactId" = c.id
      left join curciol.f_atendentes() a on a.id = t."userId"
      left join curciol.f_filas() f on f.id = t."queueId"
      where not c."isGroup"
        and case $1::text
          when 'IGNORADOS' then c.id = any($4::int[])
          when 'VINCULADOS' then c.id = any($2::int[]) or coalesce(c.number, '') = any($3::varchar[])
          else not (c.id = any($2::int[]) or coalesce(c.number, '') = any($3::varchar[]) or c.id = any($4::int[]))
        end
        and ($5::text = '' or strpos(lower(unaccent(c.name)), lower(unaccent($5))) > 0)
        and ($6::text = '' or strpos(c.number, $6) > 0)
        and ($7::date is null or c."createdAt" >= $7::date)
        and ($8::date is null or c."createdAt" < $8::date + 1)
        and ($9::text = '' or strpos(lower(unaccent(coalesce(t."lastMessage", ''))), lower(unaccent($9))) > 0)
        and ($10::text = '' or strpos(lower(unaccent(coalesce(a.name, ''))), lower(unaccent($10))) > 0)
        and ($11::text = '' or strpos(lower(unaccent(coalesce(f.queue, ''))), lower(unaccent($11))) > 0)
        and ($16::text = '' or case when $16 ~ '^[0-9()+ .-]+$'
          then strpos(c.number, regexp_replace($16, '[^0-9]', '', 'g')) > 0
          else strpos(lower(unaccent(c.name)), lower(unaccent($16))) > 0 end)
    ),
    criterios as (
      select *,
        case $12::text when 'name' then lower(name) when 'number' then number
          when 'atendente' then lower(atendente) when 'fila' then fila end as ordem_texto,
        case $12::text when 'ultima_mensagem' then ultima_mensagem_em when 'criado_em' then criado_em end as ordem_data
      from filtrados
    ),
    pagina as (
      select *, row_number() over (order by
        case when $13::boolean then ordem_texto end asc nulls last,
        case when not $13 then ordem_texto end desc nulls last,
        case when $13 then ordem_data end asc nulls last,
        case when not $13 then ordem_data end desc nulls last,
        case when $12 is null then criado_em end desc nulls last,
        id desc) as posicao
      from criterios
      order by posicao limit $14::int offset $15::int
    )
    select coalesce(jsonb_agg(to_jsonb(pagina) - 'ordem_texto' - 'ordem_data' - 'posicao' order by posicao), '[]') as itens,
           (select count(*)::int from filtrados) as total
    from pagina`,
  conversa: `
    with t as (select * from curciol.f_tickets(null, array[$1::int])),
    m as (
      select msg.* from curciol.f_mensagens(coalesce((select array_agg(distinct id) from t), '{}')) msg
      join t on t.id = msg."ticketId" and t.arquivado = msg.arquivada
      order by msg."createdAt" desc, msg.id desc limit $2::int
    )
    select m.id, m.body, m."mediaType", m."fileName", m."fromMe", m."isDeleted", m."ticketId", m."createdAt", m.arquivada,
           a.name as atendente, t.status as ticket_status, f.queue as fila, m.ack, w.name as canal
    from m
    left join t on t.id = m."ticketId" and t.arquivado = m.arquivada
    left join curciol.f_atendentes() a on a.id = m."userId"
    left join curciol.f_filas() f on f.id = t."queueId"
    left join curciol.f_canais() w on w.id = t."whatsappId"
    order by m."createdAt", m.id`,
  impressaoTickets: `
    select md5(coalesce(string_agg(
      id || ':' || status || ':' || coalesce("userId", 0) || ':' || coalesce("queueId", 0)
      || ':' || coalesce("whatsappId", 0) || ':' || coalesce("lastMessageAt", 0) || ':' || "updatedAt",
      ',' order by id), '')) as impressao
    from curciol.f_tickets(null, null, true) where not arquivado`,
  ticketsAbertosComUltima: `
    with t as (select * from curciol.f_tickets(null, null, true) where not arquivado),
         c as (select * from curciol.f_contatos(coalesce((select array_agg(distinct "contactId") from t), '{}'))),
         ms as (select "ticketId", "fromMe", body, "createdAt", "isDeleted"
           from curciol.f_mensagens(coalesce((select array_agg(id) from t), '{}')) where not arquivada),
         ult as (select distinct on ("ticketId") "ticketId", "fromMe", body, "createdAt" from ms
           where not coalesce("isDeleted", false) order by "ticketId", "createdAt" desc),
         nossa as (select "ticketId", max("createdAt") as em from ms where "fromMe" group by "ticketId"),
         nr as (select ms."ticketId", count(*)::int as n from ms left join nossa on nossa."ticketId" = ms."ticketId"
           where not coalesce(ms."isDeleted", false) and not ms."fromMe" and ms."createdAt" > coalesce(nossa.em, '-infinity')
           group by ms."ticketId")
    select t.id, t.status, t."contactId", t."userId", t."queueId", t."whatsappId",
           to_char(to_timestamp(t."lastMessageAt" / 1000.0), 'YYYY-MM-DD HH24:MI:SS') as "lastMessageAt",
           c.name as contato, c.number as numero, w.name as canal, f.queue as fila, a.name as atendente,
           m."fromMe" as ultima_nossa, m.body as ultima_texto, to_char(m."createdAt", 'YYYY-MM-DD HH24:MI:SS') as ultima_em,
           coalesce(nr.n, 0) as nao_respondidas, t."isGroup", t.shared, t."userIdArray"::text as "userIdArray",
           t."groupUserIdArray"::text as "groupUserIdArray", t."chatFlowId"
    from t join c on c.id = t."contactId"
    left join curciol.f_canais() w on w.id = t."whatsappId"
    left join curciol.f_filas() f on f.id = t."queueId"
    left join curciol.f_atendentes() a on a.id = t."userId"
    left join ult m on m."ticketId" = t.id
    left join nr on nr."ticketId" = t.id
    where not coalesce(c."isGroup", false)
    order by coalesce(m."createdAt", t."updatedAt") desc limit $1::int`,
  mensagensEnviadasPara: `
    with c as (select id, number from curciol.f_contatos(null, $1::varchar[])),
         t as (select id, arquivado, "contactId" from curciol.f_tickets(null, coalesce((select array_agg(id) from c), '{}')))
    select m.id, m."messageId", m."ticketId", m.body, m.ack, m."fromMe", m."createdAt", c.number as numero
    from curciol.f_mensagens(coalesce((select array_agg(id) from t), '{}'), null, $2::timestamptz, $3::timestamptz) m
    join t on t.id = m."ticketId" and t.arquivado = m.arquivada
    join c on c.id = t."contactId"
    where m."fromMe" and not coalesce(m."isDeleted", false)
    order by m."createdAt", m.id limit 200`,
  ticketsFechadosDosNumeros: `
    with c as (select id, number, name from curciol.f_contatos(null, $1::varchar[])),
         t as (select * from curciol.f_tickets(null, coalesce((select array_agg(id) from c), '{}')) where status = 'closed'),
         m as (select "ticketId", arquivada, "fromMe", "userId", "createdAt"
           from curciol.f_mensagens(coalesce((select array_agg(id) from t), '{}'))),
         at as (select id, name from curciol.f_atendentes())
    select t.id, t.arquivado, t.status, c.number as numero, c.name as contato,
           to_char(t."createdAt", 'YYYY-MM-DD HH24:MI:SS') as aberto_em,
           to_char(coalesce(to_timestamp(t."closedAt" / 1000.0), t."updatedAt"), 'YYYY-MM-DD HH24:MI:SS') as fechado_em,
           w.name as canal, f.queue as fila, t."userId", a.name as atendente, t."closedByUserId", af.name as fechou,
           (select string_agg(x.name, '|' order by x.ultima) from (
             select at.name, max(m."createdAt") as ultima from m join at on at.id = m."userId"
             where m."ticketId" = t.id and m.arquivada = t.arquivado and m."fromMe" group by at.name
           ) x) as atendentes,
           exists(select 1 from m mc where mc."ticketId" = t.id and mc.arquivada = t.arquivado and not mc."fromMe") as do_cliente,
           t."contactId", t."queueId", t."whatsappId", t."isGroup", t.shared,
           t."userIdArray"::text as "userIdArray", t."groupUserIdArray"::text as "groupUserIdArray", t."chatFlowId"
    from t join c on c.id = t."contactId"
    left join curciol.f_canais() w on w.id = t."whatsappId"
    left join curciol.f_filas() f on f.id = t."queueId"
    left join at a on a.id = t."userId"
    left join at af on af.id = t."closedByUserId"
    order by coalesce(to_timestamp(t."closedAt" / 1000.0), t."updatedAt") desc, t.id desc limit 500`,
  mensagensDoTicket: `
    select m.id, m.body, m."mediaType", m."fileName", m."fromMe", m."isDeleted", m."ticketId", m."createdAt", m.arquivada,
           a.name as atendente, t.status as ticket_status, f.queue as fila, m.ack, w.name as canal
    from curciol.f_mensagens(array[$1::int]) m
    left join curciol.f_atendentes() a on a.id = m."userId"
    left join curciol.f_tickets(array[$1::int]) t on t.id = m."ticketId" and t.arquivado = m.arquivada
    left join curciol.f_filas() f on f.id = t."queueId"
    left join curciol.f_canais() w on w.id = t."whatsappId"
    where m.arquivada = $2::boolean order by m."createdAt", m.id limit 3000`,
  acessos: `
    select a.profile as perfil,
           coalesce(a.configs::jsonb, '{}'::jsonb) as configs, coalesce(a.ver_todos, false) as ver_todos, (a.id is not null) as existe,
           array(select "whatsappId" from curciol.f_canais_atendentes() where "userId" = $1 and coalesce("isActive", true)) as canais,
           array(select "queueId" from curciol.f_filas_atendentes() where "userId" = $1) as filas
    from (select $1::int as id) u left join curciol.f_atendentes() a on a.id = u.id`,
  conferirTicket: `
    select to_jsonb(t) || jsonb_build_object('numero',
             (select c.number from curciol.f_contatos(array[t."contactId"]) c)) as ticket,
           jsonb_build_object(
             'canais', array(select "whatsappId" from curciol.f_canais_atendentes() where "userId" = $2::int and coalesce("isActive", true)),
             'filas', array(select "queueId" from curciol.f_filas_atendentes() where "userId" = $2),
             'perfil', a.profile, 'configs', coalesce(a.configs::jsonb, '{}'::jsonb),
             'ver_todos', coalesce(a.ver_todos, false), 'existe', a.id is not null
           ) as acessos,
           curciol.f_configuracoes() as config,
           array(select "walletId" from curciol.f_carteiras(array[t."contactId"])) as carteira
    from curciol.f_tickets(array[$1::int]) t
    left join curciol.f_atendentes() a on a.id = $2
    where not t.arquivado`,
  chatNaoLidas: `
    select usuario, tipo, conversa_id, nome, qtd, ultima, ultima_tipo,
           to_char(ultima_em, 'YYYY-MM-DD HH24:MI:SS') as ultima_em
    from curciol.f_chat_nao_lidas($1::int[]) order by ultima_em desc`,
  atendentes: `
    select id, name, email, coalesce(inactive, false) as inactive from curciol.f_atendentes() order by name`,
  contatosForaDoEspelho: `
    select c.id, c.number, c.name from curciol.f_contatos() c
    where not coalesce(c."isGroup", false) and coalesce(c.number, '') <> ''
      and not exists(select 1 from curciol.contato e where e.contato_id = c.id)
    order by c.id desc limit $1::int`,
  conversaDepois: `
    with c as (select id from curciol.f_contatos(null, $1::varchar[])),
         t as (select id, arquivado from curciol.f_tickets(null, coalesce((select array_agg(id) from c), '{}')))
    select m.id, m.body, m."mediaType", m."fromMe", m."createdAt", m."messageId"
    from curciol.f_mensagens(coalesce((select array_agg(id) from t), '{}'), null, $2::timestamptz) m
    join t on t.id = m."ticketId" and t.arquivado = m.arquivada
    where not coalesce(m."isDeleted", false) and m."createdAt" > $2::timestamptz
    order by m."createdAt", m.id limit $3::int`,
  ultimoTicket: `
    with c as (select id from curciol.f_contatos(null, $1::varchar[]))
    select id from curciol.f_tickets(null, coalesce((select array_agg(id) from c), '{}'))
    where "whatsappId" = $2::int order by arquivado, "updatedAt" desc, id desc limit 1`,
  mensagemClienteRecente: `
    with c as (select id from curciol.f_contatos(null, $1::varchar[])),
         t as (select id, arquivado from curciol.f_tickets(null, coalesce((select array_agg(id) from c), '{}'))
           where "whatsappId" = $2::int)
    select exists(
      select 1
      from curciol.f_mensagens(coalesce((select array_agg(id) from t), '{}'), null, $3::timestamptz) m
      join t on t.id = m."ticketId" and t.arquivado = m.arquivada
      where m."fromMe" = false and not coalesce(m."isDeleted", false)
        and m."createdAt" > $3::timestamptz and m."createdAt" <= $4::timestamptz
    ) as recente`,
  wabaDaIntegracao:
    "select canal_id, canal, tipo, waba_id, token, versao from curciol.f_waba($1::uuid)",
  configuracoes: "select curciol.f_configuracoes() as config",
  carteiras:
    'select "contactId", "walletId" from curciol.f_carteiras($1::int[])',
} as const;
