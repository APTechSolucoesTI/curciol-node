import type { Banco } from "@curciol/db";
import {
  agendamento,
  mensagem,
  mensagemAgendada,
  mensagemSaida,
  pessoa,
} from "@curciol/db/schema";
import { and, asc, eq, inArray, isNull, lte } from "drizzle-orm";
import { cifrar, decifrar } from "../cripto.ts";
import {
  listaDestinosTeste,
  podeEnviar,
  type CanalMensagem,
} from "./ambiente.ts";

type Transacao = Parameters<Parameters<Banco["transaction"]>[0]>[0];

type NovaMensagem = {
  escritorioId: number | bigint;
  canal: CanalMensagem;
  destino: string;
  payload: Record<string, unknown>;
  protegerPayload?: true;
  origem?: { tipo: string; id: number | bigint };
};

type EntradaEnvio = Pick<
  typeof mensagemSaida.$inferSelect,
  "destino" | "payload" | "escritorioId"
> & { idempotencyKey: string };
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

async function consentimentoWhatsapp(
  tx: Transacao,
  escritorioId: bigint,
  origemId: bigint,
) {
  const [origem] = await tx
    .select({ agendamentoId: mensagem.agendamentoId })
    .from(mensagem)
    .where(
      and(
        eq(mensagem.escritorioId, escritorioId),
        eq(mensagem.id, origemId),
        eq(mensagem.tipoMensagem, "WHATSAPP"),
      ),
    );
  if (!origem) return false;
  if (origem.agendamentoId == null) return true;
  const [cliente] = await tx
    .select({ aceitou: pessoa.aceitaReceberMensagensWhatsapp })
    .from(agendamento)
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
    )
    .for("share", { of: pessoa });
  if (cliente?.aceitou !== true) return false;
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
  return lembrete == null || lembrete.situacao === "PENDENTE";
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
      proximaTentativaEm: agora,
    })
    .returning({ id: mensagemSaida.id });
  return registro.id;
}

export async function despacharMensagens({
  db,
  agora = new Date(),
  ...adaptadores
}: AdaptadoresSaida & { db: Banco; agora?: Date }) {
  const totais = { enviadas: 0, bloqueadas: 0, falhas: 0 };
  const canais = (["whatsapp", "email"] as const).filter((canal) =>
    Boolean(adaptadores[canal]),
  );
  const bloquearTudo =
    process.env.APP_ENV !== "producao" && listaDestinosTeste().length === 0;
  if (!canais.length && !bloquearTudo) return totais;

  return db.transaction(async (tx) => {
    const pendentes = await tx
      .select()
      .from(mensagemSaida)
      .where(
        and(
          eq(mensagemSaida.status, "pendente"),
          lte(mensagemSaida.proximaTentativaEm, agora),
          bloquearTudo ? undefined : inArray(mensagemSaida.canal, canais),
        ),
      )
      .orderBy(asc(mensagemSaida.proximaTentativaEm), asc(mensagemSaida.id))
      .limit(20)
      .for("update", { skipLocked: true });

    for (const registro of pendentes) {
      const escopo = and(
        eq(mensagemSaida.id, registro.id),
        eq(mensagemSaida.escritorioId, registro.escritorioId),
      );
      if (!podeEnviar(registro.destino, registro.canal)) {
        await tx
          .update(mensagemSaida)
          .set({ status: "bloqueado_ambiente", atualizadoEm: agora })
          .where(escopo);
        totais.bloqueadas++;
        continue;
      }

      const enviar = adaptadores[registro.canal];
      if (!enviar) continue;
      if (
        registro.canal === "whatsapp" &&
        registro.origemTipo === "mensagem" &&
        registro.origemId != null &&
        !(await consentimentoWhatsapp(
          tx,
          registro.escritorioId,
          registro.origemId,
        ))
      ) {
        await tx
          .update(mensagemSaida)
          .set({
            status: "falhou",
            erro: "O envio perdeu a autorização do cliente.",
            atualizadoEm: agora,
          })
          .where(escopo);
        totais.falhas++;
        continue;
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
        });
      } catch {
        const atraso = atrasoEmMinutos[tentativas - 1];
        await tx
          .update(mensagemSaida)
          .set({
            status: atraso === undefined ? "falhou" : "pendente",
            erro: "Falha no envio",
            proximaTentativaEm:
              atraso === undefined
                ? agora
                : new Date(agora.getTime() + atraso * 60_000),
            atualizadoEm: agora,
          })
          .where(escopo);
        totais.falhas++;
        continue;
      }

      if (
        entrega &&
        registro.origemTipo === "mensagem" &&
        registro.origemId != null
      ) {
        // PENDENCIA PEND-069: persistir apenas o status e os IDs retornados.
        await tx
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
          );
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
    }
    return totais;
  });
}
