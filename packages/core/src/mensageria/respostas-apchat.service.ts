import type { Banco } from "@curciol/db";
import {
  agendamento,
  estadoAgenda,
  mensagem,
  templateEscritorio,
  usuario,
  usuarioEscritorio,
} from "@curciol/db/schema";
import {
  variantesNumeroApchat,
  type ApchatBanco,
} from "@curciol/integrations/apchat";
import { and, desc, eq, gte, inArray, isNotNull, isNull } from "drizzle-orm";
import { fichaAtiva } from "../agenda/financeiro-ficha.ts";
import { gravarRespostaDoCliente } from "../agenda/resposta-cliente.ts";
import { notificar } from "../notificacoes/notificacao.service.ts";
import type { ContextoPublico } from "../contexto.ts";
import { primeiraDecisaoWhatsapp } from "./apchat-respostas.ts";
import { carregarConfiguracaoApchat } from "./apchat.ts";
import { criarBancoApchat } from "./apchat-canal.ts";
import { escritoriosComApchat } from "./apchat-fila.service.ts";
import {
  enfileirarWhatsappAgendamento,
  normalizarNumeroWhatsapp,
} from "./mensagem.service.ts";

const tabela = templateEscritorio;
type Transacao = Parameters<Parameters<Banco["transaction"]>[0]>[0];
type Mensagem = typeof mensagem.$inferSelect;
type Reserva = typeof agendamento.$inferSelect;

function escopo(escritorioId: bigint) {
  return and(
    eq(mensagem.escritorioId, escritorioId),
    eq(mensagem.tipoMensagem, "WHATSAPP"),
  );
}

async function aguardando(db: Banco | Transacao, escritorioId: bigint) {
  return (
    await db
      .select({
        envio: mensagem,
        respostasConfirmar: tabela.respostasConfirmar,
        respostasCancelar: tabela.respostasCancelar,
        ignorarMaiusculas: tabela.ignorarMaiusculas,
        templateConfirmadoId: tabela.templateConfirmadoId,
        templateCanceladoId: tabela.templateCanceladoId,
      })
      .from(mensagem)
      .innerJoin(
        tabela,
        and(
          eq(tabela.escritorioId, escritorioId),
          eq(tabela.id, mensagem.templateEscritorioId),
          eq(tabela.categoria, "CONFIRMACAO"),
        ),
      )
      .where(
        and(
          escopo(escritorioId),
          isNull(mensagem.resposta),
          isNotNull(mensagem.entrega),
        ),
      )
      .orderBy(desc(mensagem.enviadoEm), desc(mensagem.id))
  ).filter(({ respostasConfirmar, respostasCancelar }) =>
    Boolean(respostasConfirmar?.trim() || respostasCancelar?.trim()),
  );
}

type Pendente = Awaited<ReturnType<typeof aguardando>>[number];

async function concluir(
  tx: Transacao,
  escritorioId: bigint,
  ids: bigint[],
  resposta: NonNullable<Mensagem["resposta"]>,
  agora: Date,
  observacao?: string,
  texto?: string,
) {
  if (!ids.length) return;
  await tx
    .update(mensagem)
    .set({
      resposta,
      respondidoEm: agora,
      respostaTexto: texto?.slice(0, 2000),
      respostaObs: observacao,
      atualizadoEm: agora,
    })
    .where(
      and(
        escopo(escritorioId),
        inArray(mensagem.id, ids),
        isNull(mensagem.resposta),
      ),
    );
}

export async function numerosAguardandoApchat(db: Banco, escritorioId: bigint) {
  const numeros = (await aguardando(db, escritorioId)).flatMap(({ envio }) => {
    const numero = normalizarNumeroWhatsapp(envio.destino);
    return numero ? variantesNumeroApchat(numero) : [];
  });
  return [...new Set(numeros)];
}

async function avisarFinanceiro(
  tx: Transacao,
  reserva: Reserva,
  escolha: Mensagem,
  agora: Date,
) {
  // PENDENCIA PEND-070: avisar o autor da reserva e quem enviou a confirmação.
  const { escritorioId } = reserva;
  const membros = await tx
    .select({ id: usuario.id })
    .from(usuarioEscritorio)
    .innerJoin(usuario, eq(usuario.id, usuarioEscritorio.usuarioId))
    .where(
      and(
        eq(usuarioEscritorio.escritorioId, escritorioId),
        eq(usuario.ativo, true),
      ),
    );
  const ids = [reserva.criadoPor, escolha.usuarioId].filter(
    (id): id is bigint => id != null,
  );
  await notificar(tx, {
    escritorioId: Number(escritorioId),
    usuarioIds: membros
      .filter(({ id }) => ids.includes(id))
      .map(({ id }) => Number(id)),
    titulo: "Cliente pediu o cancelamento por WhatsApp",
    mensagem:
      "O agendamento " +
      reserva.id +
      " tem financeiro gerado e continua ativo.",
    link: "/agendamentos",
    criadoEm: agora,
  });
}

type NumeroPendente = Pendente & { numero: string };
async function processarAgendamento(
  db: Banco,
  escritorioId: bigint,
  agendamentoId: bigint,
  pendentes: NumeroPendente[],
  banco: Pick<ApchatBanco, "conversaDepois">,
  ctx: ContextoPublico,
) {
  return db.transaction(async (tx) => {
    const [reserva] = await tx
      .select({ registro: agendamento, estado: estadoAgenda.codigo })
      .from(agendamento)
      .innerJoin(
        estadoAgenda,
        and(
          eq(estadoAgenda.escritorioId, escritorioId),
          eq(estadoAgenda.id, agendamento.estadoAgendaId),
        ),
      )
      .where(
        and(
          eq(agendamento.escritorioId, escritorioId),
          eq(agendamento.id, agendamentoId),
          isNull(agendamento.excluidoEm),
        ),
      )
      .for("update", { of: agendamento });
    const ativos = await tx
      .select({ id: mensagem.id })
      .from(mensagem)
      .where(
        and(
          escopo(escritorioId),
          inArray(
            mensagem.id,
            pendentes.map(({ envio }) => envio.id),
          ),
          isNull(mensagem.resposta),
        ),
      );
    const ids = ativos.map(({ id }) => id);
    if (!ids.length) return false;
    if (
      !reserva ||
      reserva.estado !== "agendado" ||
      reserva.registro.dtInicial < ctx.agora
    ) {
      await concluir(
        tx,
        escritorioId,
        ids,
        "ENCERRADA",
        ctx.agora,
        reserva
          ? "Agendamento já não estava Agendado ou a data passou."
          : "Agendamento não existe mais.",
      );
      return true;
    }

    const fatos = await Promise.all(
      pendentes
        .filter(({ envio }) => ids.includes(envio.id))
        .map(async (pendente) => {
          const { envio, numero } = pendente;
          const variantes = variantesNumeroApchat(numero);
          const enviados = await tx
            .select({
              id: mensagem.apchatMensagemId,
              texto: mensagem.template,
              templateMeta: tabela.template,
            })
            .from(mensagem)
            .leftJoin(
              tabela,
              and(
                eq(tabela.escritorioId, escritorioId),
                eq(tabela.id, mensagem.templateEscritorioId),
                eq(tabela.origem, "META"),
              ),
            )
            .where(
              and(
                escopo(escritorioId),
                inArray(mensagem.destino, variantes),
                isNotNull(mensagem.entrega),
                gte(mensagem.enviadoEm, envio.enviadoEm),
              ),
            );
          const conversa = await banco.conversaDepois(
            variantes,
            envio.enviadoEm.toISOString(),
            50,
          );
          return {
            ...pendente,
            envios: enviados,
            mensagens: conversa.filter(({ createdAt }) => {
              const instante = new Date(createdAt);
              return instante > envio.enviadoEm && instante <= ctx.agora;
            }),
          };
        }),
    );
    const decisao = primeiraDecisaoWhatsapp(fatos);
    if (!decisao) return false;
    const ramo = fatos.find(({ numero }) => numero === decisao.numero)!;
    const escolha = ramo.envio;
    if (decisao.tipo === "ATENDENTE") {
      await concluir(
        tx,
        escritorioId,
        [escolha.id],
        "ATENDENTE",
        decisao.instante,
        "Um atendente escreveu na conversa antes da resposta.",
        decisao.texto,
      );
      return true;
    }
    const comFinanceiro =
      decisao.tipo === "NAO" &&
      (await fichaAtiva(tx, escritorioId, agendamentoId));
    if (comFinanceiro)
      await avisarFinanceiro(tx, reserva.registro, escolha, ctx.agora);
    else
      await gravarRespostaDoCliente(
        tx,
        ctx,
        reserva.registro,
        decisao.tipo === "SIM" ? "confirmar" : "cancelar",
        "WHATSAPP",
        decisao.numero + ' respondeu "' + decisao.texto + '"',
      );
    await concluir(
      tx,
      escritorioId,
      [escolha.id],
      decisao.tipo,
      decisao.instante,
      comFinanceiro
        ? "Cliente respondeu que cancela, mas o agendamento tem financeiro gerado: não foi cancelado."
        : decisao.tipo === "SIM"
          ? "Agendamento confirmado pelo cliente (WhatsApp)."
          : "Agendamento cancelado pelo cliente (WhatsApp).",
      decisao.texto,
    );
    await concluir(
      tx,
      escritorioId,
      ids.filter((id) => id !== escolha.id),
      "SUBSTITUIDA",
      ctx.agora,
    );
    if (!comFinanceiro) {
      const templateId =
        decisao.tipo === "SIM"
          ? ramo.templateConfirmadoId
          : ramo.templateCanceladoId;
      try {
        if (templateId == null)
          throw new Error("Template de resposta indisponível.");
        await enfileirarWhatsappAgendamento(
          tx,
          escritorioId,
          {
            agendamentoId,
            templateId,
            usuarioId: escolha.usuarioId ?? undefined,
            destino: escolha.destino,
            respostaAutomatica:
              decisao.tipo === "SIM" ? "CONFIRMADO" : "CANCELAMENTO",
          },
          { agora: ctx.agora },
        );
      } catch {
        await tx
          .update(mensagem)
          .set({
            respostaObs:
              decisao.tipo === "SIM"
                ? "Agendamento confirmado pelo cliente (WhatsApp). Não foi possível enviar a resposta automática do WhatsApp."
                : "Agendamento cancelado pelo cliente (WhatsApp). Não foi possível enviar a resposta automática do WhatsApp.",
          })
          .where(and(escopo(escritorioId), eq(mensagem.id, escolha.id)));
      }
    }
    return true;
  });
}

export async function processarRespostasApchat(
  db: Banco,
  escritorioId: bigint,
  banco: Pick<ApchatBanco, "conversaDepois">,
  ctx: ContextoPublico,
) {
  const pendentes = await aguardando(db, escritorioId);
  const porAgenda = new Map<bigint, NumeroPendente[]>();
  const porNumero = new Set<string>();
  const substituidas: bigint[] = [];
  const encerradas: bigint[] = [];
  for (const pendente of pendentes) {
    const { envio } = pendente;
    const numero = normalizarNumeroWhatsapp(envio.destino);
    if (!numero || envio.agendamentoId == null) {
      encerradas.push(envio.id);
    } else if (porNumero.has(numero)) {
      substituidas.push(envio.id);
    } else {
      porNumero.add(numero);
      const itens = porAgenda.get(envio.agendamentoId) ?? [];
      itens.push({ ...pendente, numero });
      porAgenda.set(envio.agendamentoId, itens);
    }
  }
  await db.transaction(async (tx) => {
    await concluir(tx, escritorioId, substituidas, "SUBSTITUIDA", ctx.agora);
    await concluir(
      tx,
      escritorioId,
      encerradas,
      "ENCERRADA",
      ctx.agora,
      "Agendamento ou destino indisponível.",
    );
  });
  let processadas = 0;
  for (const [id, itens] of porAgenda)
    if (await processarAgendamento(db, escritorioId, id, itens, banco, ctx))
      processadas++;
  return processadas;
}

export async function vigiarRespostasApchat(
  ctx: ContextoPublico & { db: Banco },
) {
  let processadas = 0;
  let falhas = 0;
  for (const escritorioId of await escritoriosComApchat(ctx.db)) {
    if (!(await aguardando(ctx.db, escritorioId)).length) continue;
    let banco: ApchatBanco | undefined;
    try {
      banco = criarBancoApchat(
        await carregarConfiguracaoApchat(ctx.db, escritorioId),
      );
      processadas += await processarRespostasApchat(
        ctx.db,
        escritorioId,
        banco,
        ctx,
      );
    } catch {
      falhas++;
    } finally {
      await banco?.fechar();
    }
  }
  if (falhas) throw new Error("Houve falha ao ler respostas do APChat.");
  return processadas;
}
