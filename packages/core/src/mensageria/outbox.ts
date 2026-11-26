import type { Banco } from "@curciol/db";
import {
  agendamento,
  emailEnvio,
  estadoAgenda,
  estadoAgendamento,
  mensagem,
  mensagemAgendada,
  mensagemSaida,
  pessoa,
  pessoaContato,
  templateEscritorio,
} from "@curciol/db/schema";
import { EmailRejeitado } from "@curciol/integrations/smtp";
import { formatarTelefonePessoa } from "@curciol/shared/telefone";
import { and, asc, eq, inArray, isNull, lte, notExists } from "drizzle-orm";
import { cifrar, decifrar } from "../cripto.ts";
import {
  listaDestinosTeste,
  podeEnviar,
  type CanalMensagem,
} from "./ambiente.ts";
import { normalizarNumeroWhatsapp } from "./numero-whatsapp.ts";

type Transacao = Parameters<Parameters<Banco["transaction"]>[0]>[0];

type NovaMensagem = {
  escritorioId: number | bigint;
  canal: CanalMensagem;
  destino: string;
  payload: Record<string, unknown>;
  protegerPayload?: true;
  enviarEm?: Date;
  origem?: { tipo: string; id: number | bigint };
};

type EntradaEnvio = Pick<
  typeof mensagemSaida.$inferSelect,
  "destino" | "payload" | "escritorioId"
> & { idempotencyKey: string; agora?: Date };
type EntregaWhatsapp = {
  status: number;
  mensagemId: string | null;
  ticketId: bigint | null;
  textoSemBotoes?: string;
};
export type AdaptadorSaida = (
  entrada: EntradaEnvio,
) => Promise<void | EntregaWhatsapp>;
export type AdaptadoresSaida = Partial<Record<CanalMensagem, AdaptadorSaida>>;

const atrasoEmMinutos = [1, 5, 15, 60];

function abrirPayload({
  conteudo,
}: Record<string, unknown>): Record<string, unknown> {
  if (typeof conteudo !== "string")
    throw new Error("Conteúdo cifrado ausente.");
  return JSON.parse(decifrar(Buffer.from(conteudo, "base64")));
}

async function travarAgendamentoDoEnvio(
  tx: Transacao,
  escritorioId: bigint,
  origemId: bigint,
  tipo: "WHATSAPP" | "EMAIL",
) {
  // Edições de agenda bloqueiam a reserva antes de atualizar mensagens e lembretes.
  const [reserva] = await tx
    .select({ clienteId: agendamento.clienteId })
    .from(agendamento)
    .innerJoin(
      mensagem,
      and(
        eq(mensagem.escritorioId, escritorioId),
        eq(mensagem.id, origemId),
        eq(mensagem.tipoMensagem, tipo),
        eq(mensagem.agendamentoId, agendamento.id),
      ),
    )
    .where(
      and(
        eq(agendamento.escritorioId, escritorioId),
        isNull(agendamento.excluidoEm),
      ),
    )
    .for("share", { of: agendamento });
  if (reserva)
    await tx
      .select({ id: pessoa.id })
      .from(pessoa)
      .where(
        and(
          eq(pessoa.escritorioId, escritorioId),
          eq(pessoa.id, reserva.clienteId),
        ),
      )
      .for("share");
}

async function impedimentoWhatsapp(
  tx: Transacao,
  escritorioId: bigint,
  origemId: bigint,
  agora: Date,
) {
  const [origem] = await tx
    .select({
      agendamentoId: mensagem.agendamentoId,
      destino: mensagem.destino,
      resposta: mensagem.resposta,
      respostaObs: mensagem.respostaObs,
    })
    .from(mensagem)
    .where(
      and(
        eq(mensagem.escritorioId, escritorioId),
        eq(mensagem.id, origemId),
        eq(mensagem.tipoMensagem, "WHATSAPP"),
      ),
    )
    .for("update");
  if (!origem) return "Mensagem de origem indisponível.";
  if (origem.resposta === "ENCERRADA")
    return origem.respostaObs ?? "O envio foi encerrado.";
  if (origem.agendamentoId == null) return null;
  const [cliente] = await tx
    .select({
      id: pessoa.id,
      telefone: pessoa.telefone,
      aceitou: pessoa.aceitaReceberMensagensWhatsapp,
      horario: agendamento.dtInicial,
      estado: estadoAgenda.codigo,
    })
    .from(agendamento)
    .innerJoin(
      estadoAgenda,
      and(
        eq(estadoAgenda.escritorioId, escritorioId),
        eq(estadoAgenda.id, agendamento.estadoAgendaId),
      ),
    )
    .innerJoin(
      pessoa,
      and(
        eq(pessoa.escritorioId, escritorioId),
        eq(pessoa.id, agendamento.clienteId),
        isNull(pessoa.excluidoEm),
      ),
    )
    .where(
      and(
        eq(agendamento.escritorioId, escritorioId),
        eq(agendamento.id, origem.agendamentoId),
        isNull(agendamento.excluidoEm),
      ),
    );
  if (cliente?.aceitou !== true)
    return "O envio perdeu a autorização do cliente.";
  const [lembrete] = await tx
    .select({ situacao: mensagemAgendada.situacao })
    .from(mensagemAgendada)
    .where(
      and(
        eq(mensagemAgendada.escritorioId, escritorioId),
        eq(mensagemAgendada.mensagemId, origemId),
        eq(mensagemAgendada.tipoMensagem, "WHATSAPP"),
      ),
    );
  if (
    lembrete &&
    (lembrete.situacao !== "PENDENTE" || cliente.estado !== "confirmado")
  )
    return "O agendamento não está mais confirmado ou o lembrete foi encerrado.";
  if (lembrete && cliente.horario <= agora)
    return "O horário do agendamento já passou.";
  if (process.env.APP_ENV !== "producao") return null;
  const destino = normalizarNumeroWhatsapp(origem.destino);
  if (destino && normalizarNumeroWhatsapp(cliente.telefone ?? "") === destino)
    return null;
  // A edição de telefones trava o cadastro antes de alterar a grade de contatos.
  const contatos = await tx
    .select({ telefone: pessoaContato.telefone })
    .from(pessoaContato)
    .where(
      and(
        eq(pessoaContato.escritorioId, escritorioId),
        eq(pessoaContato.pessoaId, cliente.id),
      ),
    );
  return destino &&
    contatos.some(
      ({ telefone }) => normalizarNumeroWhatsapp(telefone ?? "") === destino,
    )
    ? null
    : "O destino não pertence mais ao cliente.";
}

async function registrarLembreteImediato(
  tx: Transacao,
  envio: typeof mensagem.$inferSelect,
  agora: Date,
) {
  const { escritorioId, agendamentoId, templateEscritorioId } = envio;
  if (agendamentoId == null || templateEscritorioId == null) return;
  const modelo = templateEscritorio;
  const [reserva] = await tx
    .select({ estadoAgendaId: agendamento.estadoAgendaId })
    .from(agendamento)
    .innerJoin(
      modelo,
      and(
        eq(modelo.escritorioId, escritorioId),
        eq(modelo.id, templateEscritorioId),
        eq(modelo.categoria, "LEMBRETE"),
      ),
    )
    .where(
      and(
        eq(agendamento.escritorioId, escritorioId),
        eq(agendamento.id, agendamentoId),
        notExists(
          tx
            .select({ id: mensagemAgendada.id })
            .from(mensagemAgendada)
            .where(
              and(
                eq(mensagemAgendada.escritorioId, escritorioId),
                eq(mensagemAgendada.mensagemId, envio.id),
              ),
            ),
        ),
      ),
    );
  if (!reserva) return;
  const numero = envio.destino.replace(/^55(?=\d{10,11}$)/u, "");
  await tx.insert(estadoAgendamento).values({
    escritorioId,
    agendamentoId,
    estadoAgendaId: reserva.estadoAgendaId,
    usuarioId: envio.usuarioId,
    atribuidoEm: agora,
    evento: "LEMBRETE_ENVIADO",
    observacao:
      envio.tipoMensagem === "EMAIL"
        ? "E-mail para " + envio.destino
        : "WhatsApp para " + formatarTelefonePessoa(numero),
  });
}

export async function enfileirarMensagem(
  tx: Transacao,
  entrada: NovaMensagem,
): Promise<bigint> {
  const agora = new Date();
  const [registro] = await tx
    .insert(mensagemSaida)
    .values({
      escritorioId: BigInt(entrada.escritorioId),
      canal: entrada.canal,
      destino: entrada.destino,
      payload: entrada.protegerPayload
        ? {
            conteudo: cifrar(JSON.stringify(entrada.payload)).toString(
              "base64",
            ),
          }
        : entrada.payload,
      payloadCifrado: entrada.protegerPayload ?? false,
      origemTipo: entrada.origem?.tipo,
      origemId: entrada.origem ? BigInt(entrada.origem.id) : undefined,
      criadoEm: agora,
      proximaTentativaEm: entrada.enviarEm ?? agora,
    })
    .returning({ id: mensagemSaida.id });
  return registro.id;
}

export async function despacharMensagens({
  db,
  agora = new Date(),
  escritorioId,
  ...adaptadores
}: AdaptadoresSaida & { db: Banco; agora?: Date; escritorioId?: bigint }) {
  const inicioDoLote = Date.now();
  const totais = { enviadas: 0, bloqueadas: 0, falhas: 0 };
  const canais = (["whatsapp", "email"] as const).filter((canal) =>
    Boolean(adaptadores[canal]),
  );
  const bloquearTudo =
    process.env.APP_ENV !== "producao" && listaDestinosTeste().length === 0;
  if (!canais.length && !bloquearTudo) return totais;

  const pronto = and(
    eq(mensagemSaida.status, "pendente"),
    lte(mensagemSaida.proximaTentativaEm, agora),
    escritorioId == null
      ? undefined
      : eq(mensagemSaida.escritorioId, escritorioId),
    bloquearTudo ? undefined : inArray(mensagemSaida.canal, canais),
  );
  const pendentes = await db
    .select({
      id: mensagemSaida.id,
      escritorioId: mensagemSaida.escritorioId,
      canal: mensagemSaida.canal,
      origemTipo: mensagemSaida.origemTipo,
      origemId: mensagemSaida.origemId,
    })
    .from(mensagemSaida)
    .where(pronto)
    .orderBy(asc(mensagemSaida.proximaTentativaEm), asc(mensagemSaida.id))
    .limit(20);

  for (const candidato of pendentes) {
    const origemWhatsapp =
      candidato.canal === "whatsapp" && candidato.origemTipo === "mensagem"
        ? candidato.origemId
        : null;
    const escopo = and(
      eq(mensagemSaida.id, candidato.id),
      eq(mensagemSaida.escritorioId, candidato.escritorioId),
    );
    await db.transaction(async (tx) => {
      if (
        (candidato.origemTipo === "mensagem" ||
          candidato.origemTipo === "lembrete_email") &&
        candidato.origemId != null
      )
        await travarAgendamentoDoEnvio(
          tx,
          candidato.escritorioId,
          candidato.origemId,
          candidato.canal === "email" ? "EMAIL" : "WHATSAPP",
        );
      const [registro] = await tx
        .select()
        .from(mensagemSaida)
        .where(and(escopo, pronto))
        .for("update", { skipLocked: true });
      if (!registro) return;
      const historicoEmail = async (
        status: typeof emailEnvio.$inferInsert.status,
        tentativa: number,
        erro?: string,
      ) => {
        if (registro.canal !== "email") return;
        await tx.insert(emailEnvio).values({
          escritorioId: registro.escritorioId,
          mensagemSaidaId: registro.id,
          destino: registro.destino,
          tentativa,
          status,
          erro,
          criadoEm: agora,
        });
      };
      if (!podeEnviar(registro.destino, registro.canal)) {
        await tx
          .update(mensagemSaida)
          .set({ status: "bloqueado_ambiente", atualizadoEm: agora })
          .where(escopo);
        await historicoEmail(
          "rejeitado",
          0,
          "Destino não autorizado neste ambiente.",
        );
        totais.bloqueadas++;
        return;
      }

      const enviar = adaptadores[registro.canal];
      if (!enviar) return;
      const impedimento =
        origemWhatsapp != null
          ? await impedimentoWhatsapp(
              tx,
              registro.escritorioId,
              origemWhatsapp,
              new Date(
                agora.getTime() + Math.max(0, Date.now() - inicioDoLote),
              ),
            )
          : null;
      if (impedimento) {
        await tx
          .update(mensagemSaida)
          .set({
            status: "falhou",
            erro: impedimento,
            atualizadoEm: agora,
          })
          .where(escopo);
        totais.falhas++;
        return;
      }
      const tentativas = registro.tentativas + 1;
      await tx
        .update(mensagemSaida)
        .set({ status: "enviando", tentativas, atualizadoEm: agora })
        .where(escopo);
      let entrega: void | EntregaWhatsapp;
      try {
        // PENDENCIA PEND-010: os adaptadores reais devem usar esta chave quando o provedor aceitar deduplicação.
        entrega = await enviar({
          escritorioId: registro.escritorioId,
          destino: registro.destino,
          payload: registro.payloadCifrado
            ? abrirPayload(registro.payload)
            : registro.payload,
          idempotencyKey: "curciol-outbox-" + registro.id.toString(),
          agora: new Date(
            agora.getTime() + Math.max(0, Date.now() - inicioDoLote),
          ),
        });
      } catch (falha) {
        const rejeitado =
          registro.canal === "email" && falha instanceof EmailRejeitado;
        const emailImediato =
          registro.canal === "email" && registro.origemTipo === "mensagem";
        const atraso =
          rejeitado || emailImediato
            ? undefined
            : registro.origemTipo === "lembrete_email"
              ? tentativas < 5
                ? 1
                : undefined
              : atrasoEmMinutos[tentativas - 1];
        const resumo = rejeitado ? falha.message : "Falha no envio";
        await tx
          .update(mensagemSaida)
          .set({
            status: atraso === undefined ? "falhou" : "pendente",
            erro: resumo,
            proximaTentativaEm:
              atraso === undefined
                ? agora
                : new Date(agora.getTime() + atraso * 60_000),
            atualizadoEm: agora,
          })
          .where(escopo);
        await historicoEmail(
          rejeitado ? "rejeitado" : "falhou",
          tentativas,
          resumo,
        );
        totais.falhas++;
        return;
      }

      if (
        entrega &&
        registro.origemTipo === "mensagem" &&
        registro.origemId != null
      ) {
        // PENDENCIA PEND-069: persistir apenas o status e os IDs retornados.
        const [envio] = await tx
          .update(mensagem)
          .set({
            entrega: "A",
            enviadoEm: agora,
            apchatMensagemId: entrega.mensagemId,
            apchatTicketId: entrega.ticketId,
            retorno: JSON.stringify({ status: entrega.status }),
            atualizadoEm: agora,
            ...(entrega.textoSemBotoes !== undefined && {
              template: entrega.textoSemBotoes,
            }),
          })
          .where(
            and(
              eq(mensagem.escritorioId, registro.escritorioId),
              eq(mensagem.id, registro.origemId),
              eq(mensagem.tipoMensagem, "WHATSAPP"),
            ),
          )
          .returning();
        if (envio) await registrarLembreteImediato(tx, envio, agora);
      }
      await historicoEmail("enviado", tentativas);
      if (
        registro.canal === "email" &&
        (registro.origemTipo === "mensagem" ||
          registro.origemTipo === "lembrete_email") &&
        registro.origemId != null
      ) {
        const [envio] = await tx
          .update(mensagem)
          .set({ enviadoEm: agora, atualizadoEm: agora })
          .where(
            and(
              eq(mensagem.escritorioId, registro.escritorioId),
              eq(mensagem.id, registro.origemId),
              eq(mensagem.tipoMensagem, "EMAIL"),
            ),
          )
          .returning();
        if (envio && registro.origemTipo === "mensagem")
          await registrarLembreteImediato(tx, envio, agora);
      }
      await tx
        .update(mensagemSaida)
        .set({
          status: "enviado",
          enviadoEm: agora,
          erro: null,
          atualizadoEm: agora,
        })
        .where(escopo);
      totais.enviadas++;
    });
  }
  return totais;
}
