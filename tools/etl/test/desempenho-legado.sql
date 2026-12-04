-- Amplia somente a origem fictícia do ensaio da fase 14.
begin;

do $$
begin
  if current_database() <> 'curciol_ensaio15_origem' or
     not exists (select 1 from legacy.escritorio where id = 4 and email = 'equipe@example.invalid') then
    raise exception 'Use uma cópia local da origem fictícia da fase 14.';
  end if;
end;
$$;

update legacy.pessoa set system_users_id = 5 where id = 21;

insert into legacy.estado_agenda (id, nome, estado_inicial, cor)
values (1, 'Agendado', 'S', '#115577');

insert into legacy.agenda (id, escritorio_id, profissional_id, nome, dias)
values (1, 4, 21, 'Agenda de desempenho', '0,1,2,3,4,5,6');

insert into legacy.tarefa_status (id, nome, kanban, cor, inicio, fim)
values (1, 'A fazer', 1, '#115577', 'S', 'N');

insert into legacy.agendamento (id, cliente_id, estado_agenda_id, agenda_id, dt_inicial, dt_final)
select 10000 + dia * 20 + faixa, 21, 1, 1,
  timestamp '2026-02-01 08:00' + dia * interval '1 day' + faixa * interval '30 minutes',
  timestamp '2026-02-01 08:30' + dia * interval '1 day' + faixa * interval '30 minutes'
from generate_series(0, 27) dia cross join generate_series(0, 19) faixa;

insert into legacy.publicacao (id, numero_arquivo, numero_publicacao, titulo, processo_id, data_disponibilizacao)
select 10000 + n, 'ensaio', n::text, 'Publicação fictícia ' || n, 101,
  case when n <= 1200 then date '2026-02-01' + (n % 28) else date '2025-01-01' + (n % 365) end
from generate_series(1, 12000) n;

insert into legacy.conta (id, pessoa_id, categoria_conta_id, tipo_conta_id, escritorio_id,
  tipo_documento_financeiro_id, data_emissao, descricao, total_conta,
  proximo_vencimento_lancamento, tipo_lancamento)
select 10000 + n, 21, 1, 1, 4, 4, dia, 'Conta fictícia ' || n, 20.13, dia, 'S'
from generate_series(1, 12000) n
cross join lateral (select case when n <= 1200 then date '2026-02-01' + (n % 28)
  else date '2025-01-01' + (n % 365) end as dia) d;

insert into legacy.lancamento (id, conta_id, tipo_pagamento_id, dt_vencimento, valor)
select c.id, c.id, 1, c.proximo_vencimento_lancamento, c.total_conta
from legacy.conta c where c.escritorio_id = 4 and c.id between 10001 and 22000;

insert into legacy.extrato (id, escritorio_id, conta_caixa_id, tipo_extrato_id, entrada_valor,
  data_lancamento, historico)
select c.id, 4, 80, 1, 10, c.data_emissao, 'Movimento fictício ' || c.id
from legacy.conta c where c.escritorio_id = 4 and c.id between 10001 and 22000;

insert into legacy.tarefa (id, titulo, tarefa_status_id, publicacao_id, usuario_destinatario_id, data_disponibilizacao, prazo_entrega)
select p.id, 'Tarefa fictícia ' || p.id, 1, p.id, 5, p.data_disponibilizacao, p.data_disponibilizacao + 5
from legacy.publicacao p where p.id between 10001 and 22000;

commit;
