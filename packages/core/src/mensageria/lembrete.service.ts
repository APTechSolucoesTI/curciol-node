import type { Banco } from "@curciol/db";
import {
  agendamento,
  escritorio,
  estadoAgenda,
  estadoAgendamento,
  mensagemAgendada,
  mensagemSaida,
  pessoa,
  pessoaContato,
  templateEscritorio,
  usuario,
  usuarioEscritorio,
} from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { formatarBR, horaEmSP } from "@curciol/shared/datas";
import {
  and,
  asc,
  eq,
  gt,
  inArray,
  isNull,
  lte,
  notExists,
  sql,
} from "drizzle-orm";
import type { Contexto, ContextoPublico } from "../contexto.ts";
import { notificar } from "../notificacoes/notificacao.service.ts";
import type { LembretesPessoa } from "../pessoas/consentimento.ts";
import {
  enfileirarWhatsappAgendamento,
  escolherDestinoWhatsapp,
} from "./mensagem.service.ts";

type Transacao = Parameters<Parameters<Banco["transaction"]>[0]>[0];
type Lembrete = typeof mensagemAgendada.$inferSelect;
type Reserva = typeof agendamento.$inferSelect;
const lembretes = mensagemAgendada;
const maxTentativas = 5;

const invalidar = (codigo: string, texto: string) =>
  new ErroNegocio(codigo, texto, 422);
const escopo = (escritorioId: bigint, id: bigint) =>
  and(eq(lembretes.escritorioId, escritorioId), eq(lembretes.id, id));

async function lerReserva(tx: Transacao, escritorioId: bigint, id: bigint) {
  const [linha] = await tx
    .select({
      reserva: agendamento,
      estado: estadoAgenda.codigo,
      telefone: pessoa.telefone,
      aceitou: pessoa.aceitaReceberMensagensWhatsapp,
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
        eq(agendamento.id, id),
        isNull(agendamento.excluidoEm),
      ),
    )
    .for("update", { of: agendamento });
  return linha;
}

async function historico(
  tx: Transacao,
  reserva: Reserva,
  lembrete: Lembrete,
  agora: Date,
  evento: string,
  observacao: string,
  usuarioId: bigint | null = lembrete.usuarioId,
) {
  await tx.insert(estadoAgendamento).values({
    escritorioId: reserva.escritorioId,
    agendamentoId: reserva.id,
    estadoAgendaId: reserva.estadoAgendaId,
    usuarioId,
    atribuidoEm: agora,
    evento,
    observacao,
  });
}

export function agendarLembreteWhatsapp(
  ctx: Contexto,
  entrada: {
    agendamentoId: bigint;
    templateId: bigint;
    enviarEm: Date;
    destino?: string;
    texto?: string;
  },
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const enviarEm = new Date(
    Math.floor(entrada.enviarEm.getTime() / 60_000) * 60_000,
  );
  return ctx.db.transaction(async (tx) => {
    const linha = await lerReserva(tx, escritorioId, entrada.agendamentoId);
    if (!linha)
      throw new ErroNegocio(
        "agendamento_nao_encontrado",
        "Agendamento não encontrado.",
        404,
      );
    const { reserva, estado, aceitou, telefone } = linha;
    if (estado !== "confirmado")
      throw invalidar(
        "lembrete_estado",
        "Só é possível agendar o lembrete de um agendamento confirmado.",
      );
    if (!aceitou)
      throw invalidar(
        "lembrete_autorizacao",
        "O cliente não autorizou receber mensagens.",
      );
    if (
      !Number.isFinite(enviarEm.getTime()) ||
      enviarEm <= ctx.agora ||
      enviarEm >= reserva.dtInicial
    )
      throw invalidar(
        "lembrete_data",
        "Informe uma data futura anterior ao horário do agendamento.",
      );
    const [modelo] = await tx
      .select()
      .from(templateEscritorio)
      .where(
        and(
          eq(templateEscritorio.escritorioId, escritorioId),
          eq(templateEscritorio.id, entrada.templateId),
          eq(templateEscritorio.categoria, "LEMBRETE"),
          eq(templateEscritorio.tipoTemplate, "WHATSAPP"),
          eq(templateEscritorio.habilitado, true),
          isNull(templateEscritorio.excluidoEm),
        ),
      );
    const texto = (entrada.texto ?? modelo?.template)?.trim();
    if (
      !modelo ||
      !texto ||
      (entrada.texto !== undefined && modelo.origem === "META")
    )
      throw invalidar(
        "lembrete_template",
        "Escolha um template de lembrete disponível com uma mensagem.",
      );
    const contatos = await tx
      .select({ telefone: pessoaContato.telefone })
      .from(pessoaContato)
      .where(
        and(
          eq(pessoaContato.escritorioId, escritorioId),
          eq(pessoaContato.pessoaId, reserva.clienteId),
        ),
      );
    const destino = escolherDestinoWhatsapp(
      telefone,
      contatos,
      entrada.destino,
    );
    const [lembrete] = await tx
      .insert(lembretes)
      .values({
        escritorioId,
        agendamentoId: reserva.id,
        templateEscritorioId: modelo.id,
        usuarioId: BigInt(ctx.usuario.id),
        tipoMensagem: "WHATSAPP",
        destino,
        titulo: modelo.titulo,
        texto,
        enviarEm,
        criadoEm: ctx.agora,
      })
      .returning();
    await historico(
      tx,
      reserva,
      lembrete,
      ctx.agora,
      "LEMBRETE_AGENDADO",
      "Envio em " +
        formatarBR(enviarEm) +
        " " +
        horaEmSP(enviarEm) +
        " - WhatsApp para " +
        destino,
    );
    return lembrete;
  });
}

function filtroSaida(lembrete: Lembrete) {
  const email = lembrete.tipoMensagem === "EMAIL";
  return and(
    eq(mensagemSaida.escritorioId, lembrete.escritorioId),
    eq(mensagemSaida.origemTipo, email ? "lembrete_email" : "mensagem"),
    eq(mensagemSaida.origemId, lembrete.mensagemId!),
    eq(mensagemSaida.canal, email ? "email" : "whatsapp"),
  );
}

async function encerrar(
  tx: Transacao,
  lembrete: Lembrete,
  agora: Date,
  situacao: "CANCELADA" | "FALHOU" | "ENVIADA",
  motivo: string | null,
  reserva?: Reserva,
  tentativas = lembrete.tentativas,
) {
  await tx
    .update(lembretes)
    .set({
      situacao,
      motivo,
      tentativas,
      processadoEm: agora,
      atualizadoEm: agora,
    })
    .where(escopo(lembrete.escritorioId, lembrete.id));
  if (reserva) {
    const evento =
      situacao === "CANCELADA"
        ? "LEMBRETE_CANCELADO"
        : situacao === "ENVIADA"
          ? "LEMBRETE_ENVIADO"
          : "LEMBRETE_FALHOU";
    await historico(
      tx,
      reserva,
      lembrete,
      agora,
      evento,
      motivo ??
        (lembrete.tipoMensagem === "EMAIL"
          ? "E-mail para "
          : "WhatsApp para ") + lembrete.destino,
    );
  }
  if (situacao === "FALHOU" && lembrete.usuarioId != null)
    await notificar(tx, {
      escritorioId: Number(lembrete.escritorioId),
      usuarioIds: [Number(lembrete.usuarioId)],
      titulo: "Lembrete de agendamento falhou",
      mensagem:
        "O lembrete do agendamento " +
        lembrete.agendamentoId +
        " falhou após cinco tentativas.",
      link: "/agendamentos",
      criadoEm: agora,
    });
}

async function cancelar(
  tx: Transacao,
  lembrete: Lembrete,
  agora: Date,
  motivo: string,
  reserva?: Reserva,
) {
  if (lembrete.mensagemId != null) {
    const [saida] = await tx
      .select()
      .from(mensagemSaida)
      .where(filtroSaida(lembrete))
      .for("update");
    if (saida?.status === "enviado")
      return encerrar(
        tx,
        lembrete,
        agora,
        "ENVIADA",
        null,
        reserva,
        saida.tentativas,
      );
    if (saida?.status === "pendente")
      await tx
        .update(mensagemSaida)
        .set({ status: "falhou", erro: motivo, atualizadoEm: agora })
        .where(filtroSaida(lembrete));
  }
  await encerrar(tx, lembrete, agora, "CANCELADA", motivo, reserva);
}

export async function cancelarLembretesPendentes(
  tx: Transacao,
  reserva: Reserva,
  agora: Date,
  motivo: string,
) {
  const pendentes = await tx
    .select()
    .from(lembretes)
    .where(
      and(
        eq(lembretes.escritorioId, reserva.escritorioId),
        eq(lembretes.agendamentoId, reserva.id),
        eq(lembretes.situacao, "PENDENTE"),
      ),
    )
    .for("update");
  for (const lembrete of pendentes)
    await cancelar(tx, lembrete, agora, motivo, reserva);
}

export function cancelarLembreteWhatsapp(
  ctx: Contexto,
  agendamentoId: bigint,
  id: bigint,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  return ctx.db.transaction(async (tx) => {
    const linha = await lerReserva(tx, escritorioId, agendamentoId);
    const [lembrete] = await tx
      .select()
      .from(lembretes)
      .where(
        and(
          escopo(escritorioId, id),
          eq(lembretes.agendamentoId, agendamentoId),
          eq(lembretes.tipoMensagem, "WHATSAPP"),
        ),
      )
      .for("update");
    if (!linha || !lembrete)
      throw new ErroNegocio(
        "lembrete_nao_encontrado",
        "Lembrete não encontrado.",
        404,
      );
    if (lembrete.situacao !== "PENDENTE")
      throw new ErroNegocio(
        "lembrete_processado",
        "Este lembrete não está mais aguardando o envio.",
        409,
      );
    await cancelar(
      tx,
      lembrete,
      ctx.agora,
      "Lembrete cancelado pela equipe.",
      linha.reserva,
    );
  });
}

function lembretesDoCliente(
  tx: Transacao,
  escritorioId: bigint,
  pessoaId: bigint,
) {
  return tx
    .select({ lembrete: lembretes, reserva: agendamento })
    .from(lembretes)
    .innerJoin(
      agendamento,
      and(
        eq(agendamento.escritorioId, escritorioId),
        eq(agendamento.id, lembretes.agendamentoId),
      ),
    )
    .where(
      and(
        eq(lembretes.escritorioId, escritorioId),
        eq(agendamento.clienteId, pessoaId),
        eq(lembretes.situacao, "PENDENTE"),
      ),
    );
}

export function operacoesLembretesPessoa(agora: Date): LembretesPessoa {
  return {
    async contarPendentes(tx, escritorioId, pessoaId) {
      return (await lembretesDoCliente(tx, escritorioId, pessoaId)).length;
    },
    async cancelarPendentes(tx, escritorioId, pessoaId, motivo) {
      const itens = await lembretesDoCliente(tx, escritorioId, pessoaId).for(
        "update",
        { of: lembretes },
      );
      for (const { lembrete, reserva } of itens)
        await encerrar(tx, lembrete, agora, "CANCELADA", motivo, reserva);
    },
  };
}

async function processarLembrete(db: Banco, candidato: Lembrete, agora: Date) {
  const { escritorioId, agendamentoId, id } = candidato;
  return db.transaction(async (tx) => {
    const linha = await lerReserva(tx, escritorioId, agendamentoId);
    const [lembrete] = await tx
      .select()
      .from(lembretes)
      .where(
        and(
          escopo(escritorioId, id),
          eq(lembretes.situacao, "PENDENTE"),
          lte(lembretes.enviarEm, agora),
        ),
      )
      .for("update");
    if (!lembrete) return;
    const motivo =
      !linha || linha.estado !== "confirmado"
        ? "O agendamento não está mais confirmado."
        : linha.reserva.dtInicial <= agora
          ? "O horário do agendamento já passou."
          : !linha.aceitou
            ? "O cliente tirou a autorização."
            : null;
    if (motivo) return cancelar(tx, lembrete, agora, motivo, linha?.reserva);
    if (lembrete.mensagemId != null) {
      // PENDENCIA PEND-071: uma mensagem vinculada pode aguardar o provedor.
      const [saida] = await tx
        .select()
        .from(mensagemSaida)
        .where(filtroSaida(lembrete));
      if (saida?.status === "enviado")
        return encerrar(
          tx,
          lembrete,
          agora,
          "ENVIADA",
          null,
          linha?.reserva,
          saida.tentativas,
        );
      if (
        saida?.status === "falhou" ||
        saida?.status === "bloqueado_ambiente"
      ) {
        return saida.tentativas >= maxTentativas
          ? encerrar(
              tx,
              lembrete,
              agora,
              "FALHOU",
              saida.erro,
              linha?.reserva,
              saida.tentativas,
            )
          : cancelar(
              tx,
              lembrete,
              agora,
              saida.erro ?? "Envio bloqueado.",
              linha?.reserva,
            );
      }
      return;
    }
    if (lembrete.tipoMensagem === "EMAIL")
      return cancelar(
        tx,
        lembrete,
        agora,
        "Lembrete de e-mail sem saída preparada.",
        linha?.reserva,
      );
    try {
      const [autor] =
        lembrete.usuarioId == null
          ? []
          : await tx
              .select({ id: usuario.id })
              .from(usuarioEscritorio)
              .innerJoin(usuario, eq(usuario.id, usuarioEscritorio.usuarioId))
              .where(
                and(
                  eq(usuarioEscritorio.escritorioId, escritorioId),
                  eq(usuario.id, lembrete.usuarioId),
                  eq(usuario.ativo, true),
                ),
              );
      if (!autor || lembrete.templateEscritorioId == null)
        throw new Error("Lembrete indisponível.");
      const [template] = await tx
        .select({ texto: templateEscritorio.template })
        .from(templateEscritorio)
        .where(
          and(
            eq(templateEscritorio.escritorioId, escritorioId),
            eq(templateEscritorio.id, lembrete.templateEscritorioId),
          ),
        );
      const envio = await enfileirarWhatsappAgendamento(
        tx,
        escritorioId,
        {
          agendamentoId,
          templateId: lembrete.templateEscritorioId,
          usuarioId: autor.id,
          destino: lembrete.destino,
          textoManual:
            template?.texto?.trim() === lembrete.texto
              ? undefined
              : lembrete.texto,
        },
        { agora },
      );
      await tx
        .update(lembretes)
        .set({ mensagemId: envio.id, atualizadoEm: agora })
        .where(escopo(escritorioId, id));
    } catch (erro) {
      const tentativas = lembrete.tentativas + 1;
      const erroLeitura =
        erro instanceof ErroNegocio
          ? erro.message
          : "Não foi possível preparar o lembrete.";
      if (tentativas >= maxTentativas)
        await encerrar(
          tx,
          lembrete,
          agora,
          "FALHOU",
          erroLeitura,
          linha?.reserva,
          tentativas,
        );
      else
        await tx
          .update(lembretes)
          .set({ tentativas, motivo: erroLeitura, atualizadoEm: agora })
          .where(escopo(escritorioId, id));
    }
  });
}

export async function processarLembretesAgendados({
  db,
  agora,
  escritorioId,
}: ContextoPublico & { db: Banco; escritorioId?: bigint | number }) {
  const oficinas = await db
    .select({ id: escritorio.id })
    .from(escritorio)
    .where(
      and(
        isNull(escritorio.excluidoEm),
        escritorioId == null
          ? undefined
          : eq(escritorio.id, BigInt(escritorioId)),
      ),
    );
  let processados = 0;
  for (const { id } of oficinas) {
    const aguardandoSaida = db
      .select({ id: mensagemSaida.id })
      .from(mensagemSaida)
      .innerJoin(
        agendamento,
        and(
          eq(agendamento.escritorioId, id),
          eq(agendamento.id, lembretes.agendamentoId),
          isNull(agendamento.excluidoEm),
          gt(agendamento.dtInicial, agora),
        ),
      )
      .where(
        and(
          eq(mensagemSaida.escritorioId, id),
          eq(
            mensagemSaida.origemTipo,
            sql`case when ${lembretes.tipoMensagem} = 'EMAIL' then 'lembrete_email' else 'mensagem' end`,
          ),
          eq(mensagemSaida.origemId, lembretes.mensagemId),
          eq(mensagemSaida.canal, sql`lower(${lembretes.tipoMensagem})`),
          inArray(mensagemSaida.status, ["pendente", "enviando"]),
        ),
      );
    const candidatos = await db
      .select()
      .from(lembretes)
      .where(
        and(
          eq(lembretes.escritorioId, id),
          eq(lembretes.situacao, "PENDENTE"),
          lte(lembretes.enviarEm, agora),
          notExists(aguardandoSaida),
        ),
      )
      .orderBy(asc(lembretes.enviarEm), asc(lembretes.id))
      .limit(50 - processados);
    for (const candidato of candidatos)
      await processarLembrete(db, candidato, agora);
    processados += candidatos.length;
    if (processados >= 50) break;
  }
  return processados;
}

export const processarLembretesWhatsapp = processarLembretesAgendados;
