import { copiarTabela, type CopiaTabela } from "../copiar-tabela.ts";
import type { TransactionSql } from "postgres";
import { identificarEscritorioLegado } from "../escritorio-legado.ts";
import { codigoLegado } from "../mapas/sql.ts";
import { recalcularTotaisAtendimento } from "../totais-atendimento.ts";
import type { Etapa } from "./tipos.ts";

const copias: readonly CopiaTabela[] = [
  { origem: "procedimento" },
  { origem: "procedimento_preco" },
  {
    origem: "estado_agenda",
    renomear: { inicial: "estado_inicial", final: "estado_final" },
    substituir: {
      codigo: (tx) =>
        tx`${codigoLegado(tx, "estado_agenda")}::public.codigo_estado_agenda`,
    },
    filtrar: (tx) => tx`${codigoLegado(tx, "estado_agenda")} is not null`,
  },
  {
    origem: "agenda",
    renomear: { permite_choque_horario: "fl_permite_choque_horario" },
    substituir: {
      dias: (tx) => tx`case when btrim(l.dias) = '' then '{}'::integer[]
      else regexp_split_to_array(btrim(l.dias), '[[:space:]]*,[[:space:]]*')::integer[] end`,
    },
  },
  { origem: "tipo_compromisso" },
  {
    origem: "agenda_profissional",
    conciliarDuplicadosIdenticos: true,
    substituir: { manipula_atendimento: (tx) => tx`l.fl_manipula_atendimento is not distinct from 'S'` },
  },
  { origem: "compromisso" },
  { origem: "bloqueio" },
  { origem: "agenda_excecao" },
  {
    origem: "agendamento",
    substituir: {
      parceria_levantamento_id: (tx) => tx`null::bigint`,
      excluido_em: (tx) => tx`case when upper(btrim(l.ativo)) in ('F','N') then
        l.dt_final at time zone 'America/Sao_Paulo' end`,
    },
  },
  { origem: "estado_agendamento" },
  { origem: "convidado" },
  { origem: "convidado_compromisso" },
  { origem: "agendamento_procedimento" },
  {
    origem: "tipo_atendimento",
    substituir: {
      codigo: (tx) =>
        tx`${codigoLegado(tx, "tipo_atendimento")}::public.codigo_tipo_atendimento`,
    },
  },
  {
    origem: "atendimento",
    substituir: { valor_total: (tx) => tx`0::numeric` },
  },
  {
    origem: "atendimento_historico",
    renomear: { data: "data_criacao" },
    substituir: {
      data: (tx) =>
        tx`coalesce(l.data_criacao at time zone 'America/Sao_Paulo', now())`,
    },
  },
  { origem: "atendimento_contrato" },
  {
    origem: "atendimento_procedimento",
    substituir: {
      valor_total: (tx) =>
        tx`round(round(l.valor::numeric, 2) * round(l.quantidade::numeric, 4), 2)`,
    },
  },
];

export const agendaAtendimento: Etapa = {
  numero: "06",
  nome: "agenda-atendimento",
  tabelas: [
    ...copias.map(({ origem }) => origem),
    "atendimento_ficha_historica",
    "compromisso_historico",
  ],
  async importar(tx) {
    const escritorio = await identificarEscritorioLegado(tx);
    for (const copia of copias) await copiarTabela(tx, copia, escritorio);
    await preservarFichasHistoricas(tx, escritorio);
    await preservarCompromissosHistoricos(tx, escritorio);
    await recalcularTotaisAtendimento(tx, escritorio);
  },
};

async function preservarCompromissosHistoricos(tx: TransactionSql, escritorio: string) {
  await tx`
    insert into public.compromisso_historico
      (id, escritorio_id, agenda_id, tipo_compromisso_id, dt_inicio, dt_final,
        observacao, convidados, criado_em, criado_por, atualizado_em, atualizado_por)
    select l.id, a.escritorio_id, a.id, t.id, l.dt_inicio, l.dt_final, l.observacao,
      coalesce((select jsonb_agg(to_jsonb(g) order by g.id)
        from legacy.convidado_compromisso g where g.compromisso_id = l.id), '[]'::jsonb),
      coalesce(l.data_criacao at time zone 'America/Sao_Paulo', now()), l.criacao_user_id,
      l.data_modificacao at time zone 'America/Sao_Paulo', l.modificacao_user_id
    from legacy.compromisso l
    join public.agenda a on a.escritorio_id = ${escritorio}::bigint and a.id = l.agenda_id
    join public.tipo_compromisso t on t.escritorio_id = a.escritorio_id and t.id = l.tipo_compromisso_id
    where l.dt_final <= l.dt_inicio
  `;
  await tx`
    delete from etl.quarentena q using public.compromisso_historico h
    where h.escritorio_id = ${escritorio}::bigint
      and ((q.tabela = 'compromisso' and q.legacy_id = h.id::text)
        or (q.tabela = 'convidado_compromisso' and exists (
          select from jsonb_array_elements(h.convidados) g where g->>'id' = q.legacy_id)))
  `;
}

async function preservarFichasHistoricas(tx: TransactionSql, escritorio: string) {
  await tx`
    insert into public.atendimento_ficha_historica
      (id, escritorio_id, cliente_id, agendamento_id, atendimento_ativo_id, original, historicos, procedimentos)
    select l.id, cliente.escritorio_id, cliente.id, ativo.agendamento_id, ativo.id, to_jsonb(l),
      coalesce((select jsonb_agg(to_jsonb(h) order by h.data_criacao, h.id)
        from legacy.atendimento_historico h where h.atendimento_id = l.id), '[]'::jsonb),
      coalesce((select jsonb_agg(to_jsonb(p) order by p.id)
        from legacy.atendimento_procedimento p where p.atendimento_id = l.id), '[]'::jsonb)
    from legacy.atendimento l
    join etl.quarentena q on q.tabela = 'atendimento' and q.legacy_id = l.id::text
    join public.pessoa cliente on cliente.escritorio_id = ${escritorio}::bigint and cliente.id = l.cliente_id
    join public.pessoa profissional on profissional.escritorio_id = cliente.escritorio_id and profissional.id = l.profissional_id
    join public.tipo_atendimento tipo on tipo.id = l.tipo_atendimento_id
    left join public.atendimento ativo on ativo.escritorio_id = cliente.escritorio_id
      and ativo.agendamento_id = l.agendamento_id and ativo.cliente_id = l.cliente_id
      and ativo.profissional_id = l.profissional_id
    where not q.aceita and (
      (ativo.id is not null and q.motivo = 'Registro duplicado.')
      or (l.agendamento_id is null and tipo.codigo = 'AVULSO' and l.dt_final < l.dt_inicio
        and q.motivo = 'Dados inválidos ou referência ausente no destino.')
    )
  `;
  await tx`
    delete from etl.quarentena q using public.atendimento_ficha_historica f
    where f.escritorio_id = ${escritorio}::bigint
      and ((q.tabela = 'atendimento' and q.legacy_id = f.id::text
          and q.motivo in ('Registro duplicado.', 'Dados inválidos ou referência ausente no destino.'))
        or (q.tabela = 'atendimento_historico' and exists (
          select from jsonb_array_elements(f.historicos) h where h->>'id' = q.legacy_id))
        or (q.tabela = 'atendimento_procedimento' and exists (
          select from jsonb_array_elements(f.procedimentos) p where p->>'id' = q.legacy_id)))
  `;
}
