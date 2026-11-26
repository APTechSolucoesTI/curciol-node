import type { Banco } from "@curciol/db";
import {
  apchatFila,
  apchatWebhookEvento,
  escritorio,
  escritorioIntegracao,
  limiteApchatWebhook,
} from "@curciol/db/schema";
import { and, asc, eq, isNull, lt, lte } from "drizzle-orm";
import { buscarDestinatariosAdmin } from "../acesso/destinatarios-admin.ts";
import { notificar } from "../notificacoes/notificacao.service.ts";
import {
  bloquearNumerosApchat,
  carregarIntegracaoContatos,
  conciliarContatosApchat,
  processarTrocaContatoApchat,
  sincronizarNumeroApchat,
} from "./apchat-contatos.service.ts";
import { numerosCanonicos } from "./apchat-numeros.ts";
import { verificarEntregasApchat } from "./apchat-entregas.service.ts";
import { ligarAutomaticamenteApchat } from "./apchat-usuarios.service.ts";
import { normalizarNumeroWhatsapp } from "./mensagem.service.ts";

type Transacao = Parameters<Parameters<Banco["transaction"]>[0]>[0];
type Item = typeof apchatFila.$inferSelect;
type Operacao = (tx: Transacao, item: Item, agora: Date) => Promise<void>;
const fila = apchatFila;

async function sincronizarContato(tx: Transacao, item: Item, agora: Date) {
  if (process.env.APP_ENV !== "producao") return;
  const { escritorioId, pessoaId } = item;
  if (pessoaId == null) return;
  const numero = normalizarNumeroWhatsapp(item.numero);
  if (!numero) return;
  const externo = await carregarIntegracaoContatos(tx, escritorioId);
  if (!externo) return;
  try {
    if (item.motivo === "TRANSFERENCIA") {
      const anterior = normalizarNumeroWhatsapp(item.numeroAntigo ?? "");
      if (
        anterior &&
        !(await processarTrocaContatoApchat(
          tx,
          escritorioId,
          anterior,
          anterior === numero ? undefined : numero,
          externo,
          item.contatoAntigoId == null ? null : Number(item.contatoAntigoId),
        ))
      )
        throw new Error("Transferência de contato ainda indisponível.");
      return;
    }
    const resultado = await sincronizarNumeroApchat(
      tx,
      escritorioId,
      pessoaId,
      numero,
      externo,
      agora,
      "FILA",
    );
    if (resultado.situacao === "ERRO" || resultado.situacao === "PENDENTE")
      throw new Error("Não foi possível sincronizar o contato no APChat.");
  } finally {
    await externo.fechar();
  }
}

export async function executarFilaContatosApchat(
  db: Banco,
  escritorioId: bigint,
  agora: Date,
  executar: Operacao = sincronizarContato,
) {
  const candidatos = await db
    .select({
      id: fila.id,
      numero: fila.numero,
      numeroAntigo: fila.numeroAntigo,
    })
    .from(fila)
    .where(
      and(
        eq(fila.escritorioId, escritorioId),
        isNull(fila.encerradoEm),
        lte(fila.proximaTentativa, agora),
      ),
    )
    .orderBy(asc(fila.proximaTentativa), asc(fila.id))
    .limit(200);
  const admins = candidatos.length
    ? (await buscarDestinatariosAdmin(db, escritorioId))[0]
    : undefined;
  for (const { id, numero, numeroAntigo } of candidatos)
    await db.transaction(async (tx) => {
      await bloquearNumerosApchat(tx, numerosCanonicos([numero, numeroAntigo]));
      const escopo = and(
        eq(fila.escritorioId, escritorioId),
        eq(fila.id, id),
        isNull(fila.encerradoEm),
        lte(fila.proximaTentativa, agora),
      );
      const [item] = await tx
        .select()
        .from(fila)
        .where(escopo)
        .for("update", { skipLocked: true });
      if (!item) return;
      try {
        await tx.transaction((sub) => executar(sub, item, agora));
        await tx.delete(fila).where(escopo);
      } catch {
        const tentativas = item.tentativas + 1;
        const falhou = tentativas >= item.maxTentativas;
        const minutos = Math.min(60, 5 * 2 ** Math.min(4, tentativas));
        await tx
          .update(fila)
          .set({
            tentativas,
            atualizadoEm: agora,
            ultimoErro: "Falha ao sincronizar o contato.",
            encerradoEm: falhou ? agora : null,
            proximaTentativa: falhou
              ? agora
              : new Date(agora.getTime() + minutos * 60_000),
          })
          .where(escopo);
        if (falhou && admins)
          await notificar(tx, {
            ...admins,
            titulo: "Fila de contatos do APChat",
            mensagem:
              "A sincronização do contato atingiu o limite de " +
              item.maxTentativas +
              " tentativas.",
            link: "/configuracoes",
            criadoEm: agora,
          });
      }
    });
  return candidatos.length;
}

export async function escritoriosComApchat(db: Banco) {
  const escritorios = await db
    .select({ id: escritorio.id })
    .from(escritorioIntegracao)
    .innerJoin(escritorio, eq(escritorio.id, escritorioIntegracao.escritorioId))
    .where(
      and(
        eq(escritorioIntegracao.tipo, "apchat"),
        isNull(escritorio.excluidoEm),
      ),
    )
    .orderBy(asc(escritorio.id));
  return escritorios.map(({ id }) => id);
}

export async function processarFilaELimparApchat(
  db: Banco,
  agora: Date,
  requestId = "apchat.fila_contatos",
) {
  const retencao = new Date(agora.getTime() - 3 * 24 * 60 * 60_000);
  const escritorios = await db
    .select({ id: escritorio.id })
    .from(escritorio)
    .orderBy(asc(escritorio.id));
  let processados = 0;
  for (const { id } of escritorios) {
    await db
      .delete(apchatWebhookEvento)
      .where(
        and(
          eq(apchatWebhookEvento.escritorioId, id),
          lt(apchatWebhookEvento.recebidoEm, retencao),
        ),
      );
    if (process.env.APP_ENV === "producao")
      processados += await executarFilaContatosApchat(db, id, agora);
  }
  // PENDENCIA PEND-068: o contador é global porque é usado antes da autenticação.
  await db
    .delete(limiteApchatWebhook)
    .where(lt(limiteApchatWebhook.janela, retencao));
  for (const escritorioId of await escritoriosComApchat(db)) {
    const externo = await carregarIntegracaoContatos(db, escritorioId);
    try {
      if (!externo?.banco || !externo.espelho) continue;
      processados += await verificarEntregasApchat(db, escritorioId, externo.banco, agora);
      processados += await ligarAutomaticamenteApchat(
        db,
        escritorioId,
        externo.servidor,
        externo.banco,
        agora,
      );
      const conciliacao = await conciliarContatosApchat(
        { db, escritorioId, agora, requestId },
        { ...externo, banco: externo.banco, espelho: externo.espelho },
      );
      processados += conciliacao.vinculados + conciliacao.variantes;
    } finally {
      await externo?.fechar();
    }
  }
  return processados;
}
