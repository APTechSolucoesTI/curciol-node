import { copiarTabela, type CopiaTabela } from "../copiar-tabela.ts";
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
  tabelas: copias.map(({ origem }) => origem),
  async importar(tx) {
    const escritorio = await identificarEscritorioLegado(tx);
    for (const copia of copias) await copiarTabela(tx, copia, escritorio);
    await recalcularTotaisAtendimento(tx, escritorio);
  },
};
