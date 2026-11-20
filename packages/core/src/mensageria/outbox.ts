import type { Banco } from "@curciol/db";
import { mensagemSaida } from "@curciol/db/schema";
import { and, asc, eq, inArray, lte } from "drizzle-orm";
import { cifrar, decifrar } from "../cripto.ts";
import {
  listaDestinosTeste,
  podeEnviar,
  type CanalMensagem,
} from "./ambiente.ts";

type Transacao = Parameters<Parameters<Banco["transaction"]>[0]>[0];

type NovaMensagem = {
  escritorioId: number;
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
export type AdaptadorSaida = (entrada: EntradaEnvio) => Promise<void>;
export type AdaptadoresSaida = Partial<Record<CanalMensagem, AdaptadorSaida>>;

const atrasoEmMinutos = [1, 5, 15, 60];

function abrirPayload({
  conteudo,
}: Record<string, unknown>): Record<string, unknown> {
  if (typeof conteudo !== "string")
    throw new Error("Conteúdo cifrado ausente.");
  return JSON.parse(decifrar(Buffer.from(conteudo, "base64")));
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
      const tentativas = registro.tentativas + 1;
      await tx
        .update(mensagemSaida)
        .set({ status: "enviando", tentativas, atualizadoEm: agora })
        .where(escopo);
      try {
        // PENDENCIA PEND-010: os adaptadores reais devem usar esta chave quando o provedor aceitar deduplicação.
        await enviar({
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
