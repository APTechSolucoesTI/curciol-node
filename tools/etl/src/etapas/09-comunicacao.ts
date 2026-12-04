import { copiarTabela, type CopiaTabela } from "../copiar-tabela.ts";
import { identificarEscritorioLegado } from "../escritorio-legado.ts";
import { importarHistoricoCron, importarLogs } from "../logs-legados.ts";
import { restaurarReferencia } from "../restaurar-referencia.ts";
import type { Etapa } from "./tipos.ts";

const copias: readonly CopiaTabela[] = [
  { origem: "apchat_usuario", renomear: { usuario_id: "system_user_id" } },
  { origem: "apchat_contato_ignorado", idOrigem: "contato_id" },
  { origem: "apchat_contato_log" },
  {
    origem: "apchat_fila",
    substituir: {
      pessoa_id: (tx, escritorio) => tx`(
        select p.id from public.pessoa p where p.id = l.pessoa_id
          and p.escritorio_id = ${escritorio ?? null}::bigint
      )`,
      tentativas: (tx) => tx`least(greatest(l.tentativas, 0), 24)`,
      encerrado_em: (
        tx,
        escritorio,
      ) => tx`case when l.tentativas >= 24 or not exists (
        select 1 from public.pessoa p where p.id = l.pessoa_id
          and p.escritorio_id = ${escritorio ?? null}::bigint
      ) then l.atualizado_em at time zone 'America/Sao_Paulo' end`,
      ultimo_erro: (tx) => tx`null::text`,
    },
  },
  {
    origem: "apmail_usuario",
    renomear: { usuario_id: "system_user_id" },
    substituir: {
      email: (tx) => tx`nullif(lower(btrim(l.email)), '')`,
      caixas: (tx) => tx`coalesce(l.caixas, '[]'::jsonb)`,
    },
  },
  { origem: "apmail_conversa" },
  { origem: "apmail_mensagem" },
  {
    origem: "template_escritorio",
    substituir: {
      template_confirmado_id: (tx) => tx`null::bigint`,
      template_cancelado_id: (tx) => tx`null::bigint`,
      assinatura_id: (tx) => tx`null::bigint`,
    },
  },
  {
    origem: "mensagem",
    renomear: { usuario_id: "system_user_id" },
    substituir: { assinatura_id: (tx) => tx`null::bigint` },
  },
  {
    origem: "mensagem_agendada",
    renomear: { usuario_id: "system_user_id" },
    substituir: { assinatura_id: (tx) => tx`null::bigint` },
  },
  { origem: "mensagem_acao" },
  { origem: "template_acao" },
];

export const comunicacao: Etapa = {
  numero: "09",
  nome: "comunicacao",
  tabelas: [
    "auditoria",
    "log_acesso",
    "job_execucao",
    "apmail_conversa_email",
    "apmail_sincronizacao",
    ...copias.map(({ origem }) => origem),
  ],
  origens: ["system_change_log", "system_access_log", "log_crontab"],
  async importar(tx) {
    const escritorio = await identificarEscritorioLegado(tx);
    await importarLogs(tx, escritorio);
    await importarHistoricoCron(tx, escritorio);
    for (const copia of copias) await copiarTabela(tx, copia, escritorio);
    await restaurarReferencia(
      tx,
      escritorio,
      "template_escritorio",
      "template_confirmado_id",
      "template_escritorio",
    );
    await restaurarReferencia(
      tx,
      escritorio,
      "template_escritorio",
      "template_cancelado_id",
      "template_escritorio",
    );
    await tx`
      insert into public.apmail_conversa_email (escritorio_id, conversa_id, email)
      select c.escritorio_id, c.id, lower(btrim(l.email))
      from legacy.apmail_conversa_email l
      join public.apmail_conversa c on c.id = l.conversa_id and c.escritorio_id = ${escritorio}::bigint
      where nullif(btrim(l.email), '') is not null on conflict do nothing
    `;
    await tx`
      insert into public.apmail_sincronizacao (escritorio_id, chave, cursor, ultima_rodada_em, concluida_em, atualizado_em)
      select distinct on (chave) ${escritorio}::bigint, chave, cursor,
        ultima_rodada_em at time zone 'America/Sao_Paulo',
        concluida_em at time zone 'America/Sao_Paulo', atualizado_em at time zone 'America/Sao_Paulo'
      from legacy.apmail_sincronizacao order by chave, atualizado_em desc, id desc
    `;
  },
};
