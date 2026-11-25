import type { Banco } from "@curciol/db";
import {
  apchatFila,
  apchatWebhookEvento,
  escritorio,
  escritorioIntegracao,
  limiteApchatWebhook,
  pessoa,
  pessoaContato,
} from "@curciol/db/schema";
import { ApchatApiHttp } from "@curciol/integrations/apchat";
import { and, asc, eq, isNull, lt, lte } from "drizzle-orm";
import { buscarDestinatariosAdmin } from "../acesso/destinatarios-admin.ts";
import { notificar } from "../notificacoes/notificacao.service.ts";
import { carregarConfiguracaoApchat } from "./apchat.ts";
import { normalizarNumeroWhatsapp } from "./mensagem.service.ts";

type Transacao = Parameters<Parameters<Banco["transaction"]>[0]>[0];
type Item = typeof apchatFila.$inferSelect;
type Operacao = (tx: Transacao, item: Item) => Promise<void>;
const fila = apchatFila;

async function sincronizarContato(tx: Transacao, item: Item) {
  if (process.env.APP_ENV !== "producao") return;
  const { escritorioId, pessoaId } = item;
  if (pessoaId == null) return;
  const [cadastro] = await tx
    .select({
      nome: pessoa.nome,
      email: pessoa.email,
      telefone: pessoa.telefone,
    })
    .from(pessoa)
    .where(
      and(
        eq(pessoa.escritorioId, escritorioId),
        eq(pessoa.id, pessoaId),
        isNull(pessoa.excluidoEm),
      ),
    );
  if (!cadastro) return;
  const contatos = await tx
    .select()
    .from(pessoaContato)
    .where(
      and(
        eq(pessoaContato.escritorioId, escritorioId),
        eq(pessoaContato.pessoaId, pessoaId),
      ),
    );
  const numero = normalizarNumeroWhatsapp(item.numero);
  const contato = contatos.find(
    ({ telefone }) => normalizarNumeroWhatsapp(telefone ?? "") === numero,
  );
  if (
    !numero ||
    (!contato && normalizarNumeroWhatsapp(cadastro.telefone ?? "") !== numero)
  )
    return;
  const config = await carregarConfiguracaoApchat(tx, escritorioId);
  if (!config) return;
  // PENDENCIA PEND-066: a transferência com espelhamento é ligada na tarefa 10.6.
  if (item.motivo === "TRANSFERENCIA")
    throw new Error("Transferência de contato indisponível.");
  const api = new ApchatApiHttp({ url: config.urlApi, token: config.token });
  const existente = await api.mostrarContato(numero);
  const dados = {
    number: numero,
    name: contato?.nome?.trim() || cadastro.nome,
    email: contato?.email || cadastro.email || undefined,
  };
  if (existente.situacao === "OK") {
    const atualizado = await api.atualizarContato(dados);
    if (atualizado.situacao !== "OK")
      throw new Error("Não foi possível atualizar o contato no APChat.");
  } else if (existente.situacao === "NAO_ENCONTRADO") {
    const criado = await api.criarContato(dados);
    if (criado.situacao !== "OK" && criado.situacao !== "JA_EXISTE")
      throw new Error("Não foi possível criar o contato no APChat.");
  } else throw new Error("Não foi possível consultar o contato no APChat.");
}

export async function executarFilaContatosApchat(
  db: Banco,
  escritorioId: bigint,
  agora: Date,
  executar: Operacao = sincronizarContato,
) {
  const candidatos = await db
    .select({ id: fila.id })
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
  for (const { id } of candidatos)
    await db.transaction(async (tx) => {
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
        await tx.transaction((sub) => executar(sub, item));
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

export async function processarFilaELimparApchat(db: Banco, agora: Date) {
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
  return processados;
}
