import type { Banco } from "@curciol/db";
import {
  agenda,
  agendamento,
  estadoAgendamento,
  mensagem,
  pessoa,
  usuario,
  usuarioEscritorio,
} from "@curciol/db/schema";
import {
  variantesNumeroApchat,
  type ApchatBanco,
  type MensagemBancoApchat,
} from "@curciol/integrations/apchat";
import { and, asc, eq } from "drizzle-orm";
import { notificar } from "../notificacoes/notificacao.service.ts";
import { normalizarNumeroWhatsapp } from "./mensagem.service.ts";

type Mensagem = typeof mensagem.$inferSelect;
type Transacao = Parameters<Parameters<Banco["transaction"]>[0]>[0];
const porMinuto = 60_000;
const janelaEntrega = 24 * 60 * porMinuto;

function comparavel(texto?: string | null) {
  return texto?.trim().replace(/\s+/gu, " ").toLocaleLowerCase("pt-BR") ?? "";
}

function procurar(origem: Mensagem, enviadas: MensagemBancoApchat[]) {
  const candidatas = enviadas.filter(
    (item) => item.fromMe && item.isDeleted !== true,
  );
  const conhecido = origem.apchatMensagemId;
  const ticket = origem.apchatTicketId?.toString();
  const texto = comparavel(origem.template);
  return (
    (conhecido
      ? candidatas.find(
          (item) =>
            String(item.id) === conhecido ||
            String(item.messageId) === conhecido,
        )
      : undefined) ??
    (ticket
      ? candidatas.find((item) => String(item.ticketId) === ticket)
      : undefined) ??
    (texto
      ? candidatas.find((item) => comparavel(item.body) === texto)
      : undefined)
  );
}

async function avisar(tx: Transacao, origem: Mensagem, agora: Date) {
  const { escritorioId, agendamentoId } = origem;
  const [contexto] =
    agendamentoId == null
      ? []
      : await tx
          .select({
            cliente: pessoa.nome,
            profissional: agenda.profissionalId,
            criador: agendamento.criadoPor,
          })
          .from(agendamento)
          .innerJoin(
            pessoa,
            and(
              eq(pessoa.escritorioId, escritorioId),
              eq(pessoa.id, agendamento.clienteId),
            ),
          )
          .innerJoin(
            agenda,
            and(
              eq(agenda.escritorioId, escritorioId),
              eq(agenda.id, agendamento.agendaId),
            ),
          )
          .where(
            and(
              eq(agendamento.escritorioId, escritorioId),
              eq(agendamento.id, agendamentoId),
            ),
          );
  const [primeiro] =
    agendamentoId == null
      ? []
      : await tx
          .select({ usuarioId: estadoAgendamento.usuarioId })
          .from(estadoAgendamento)
          .where(
            and(
              eq(estadoAgendamento.escritorioId, escritorioId),
              eq(estadoAgendamento.agendamentoId, agendamentoId),
            ),
          )
          .orderBy(
            asc(estadoAgendamento.atribuidoEm),
            asc(estadoAgendamento.id),
          )
          .limit(1);
  const autores = new Set([
    origem.usuarioId,
    primeiro?.usuarioId ?? contexto?.criador,
  ]);
  const membros = await tx
    .select({ id: usuario.id, pessoaId: usuario.pessoaId })
    .from(usuarioEscritorio)
    .innerJoin(usuario, eq(usuario.id, usuarioEscritorio.usuarioId))
    .where(
      and(
        eq(usuarioEscritorio.escritorioId, escritorioId),
        eq(usuario.ativo, true),
      ),
    );
  const usuarioIds = membros
    .filter(
      ({ id, pessoaId }) =>
        autores.has(id) ||
        (contexto?.profissional != null && pessoaId === contexto.profissional),
    )
    .map(({ id }) => Number(id));
  await notificar(tx, {
    escritorioId: Number(escritorioId),
    usuarioIds,
    titulo: "WhatsApp não entregue",
    mensagem:
      "A mensagem de WhatsApp para " +
      (contexto?.cliente ?? origem.destino) +
      (agendamentoId == null ? "" : " (agendamento #" + agendamentoId + ")") +
      " não foi entregue em 24 horas" +
      (origem.template ? ': "' + origem.template.slice(0, 120) + '"' : "."),
    link: "/agendamentos/listagem",
    criadoEm: agora,
  });
}

async function conferir(
  db: Banco,
  origem: Mensagem,
  banco: Pick<ApchatBanco, "mensagensEnviadasPara">,
  agora: Date,
) {
  const numero = normalizarNumeroWhatsapp(origem.destino);
  if (!numero) return false;
  const inicio = origem.enviadoEm.getTime();
  const desde = new Date(inicio - 2 * porMinuto).toISOString();
  const ate = new Date(inicio + 30 * porMinuto).toISOString();
  let remoto;
  try {
    remoto = procurar(
      origem,
      await banco.mensagensEnviadasPara(
        variantesNumeroApchat(numero),
        desde,
        ate,
      ),
    );
  } catch {
    return false;
  }
  const entrega =
    Number(remoto?.ack) >= 2
      ? "E"
      : inicio < agora.getTime() - janelaEntrega
        ? "N"
        : "A";
  const encontrado =
    typeof remoto?.messageId === "string" && remoto.messageId
      ? remoto.messageId
      : remoto
        ? String(remoto.id)
        : origem.apchatMensagemId;
  if (entrega === "A" && encontrado === origem.apchatMensagemId) return false;
  return db.transaction(async (tx) => {
    const [mudou] = await tx
      .update(mensagem)
      .set({
        entrega,
        entregaEm: entrega === "E" ? agora : origem.entregaEm,
        apchatMensagemId: encontrado,
        atualizadoEm: agora,
      })
      .where(
        and(
          eq(mensagem.escritorioId, origem.escritorioId),
          eq(mensagem.id, origem.id),
          eq(mensagem.entrega, "A"),
        ),
      )
      .returning({ id: mensagem.id });
    if (mudou && entrega === "N") await avisar(tx, origem, agora);
    return Boolean(mudou);
  });
}

export async function verificarEntregasApchat(
  db: Banco,
  escritorioId: bigint,
  banco: Pick<ApchatBanco, "mensagensEnviadasPara">,
  agora: Date,
) {
  const pendentes = await db
    .select()
    .from(mensagem)
    .where(
      and(
        eq(mensagem.escritorioId, escritorioId),
        eq(mensagem.tipoMensagem, "WHATSAPP"),
        eq(mensagem.entrega, "A"),
      ),
    )
    .orderBy(asc(mensagem.enviadoEm), asc(mensagem.id))
    .limit(300);
  let alteradas = 0;
  for (let i = 0; i < pendentes.length; i += 5) {
    const lote = await Promise.all(
      pendentes
        .slice(i, i + 5)
        .map((origem) => conferir(db, origem, banco, agora)),
    );
    alteradas += lote.filter(Boolean).length;
  }
  return alteradas;
}
