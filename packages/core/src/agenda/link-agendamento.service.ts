import { isIP } from "node:net";
import type { Banco } from "@curciol/db";
import {
  agenda,
  agendamento,
  auditoria,
  escritorio,
  estadoAgenda,
  estadoAgendamento,
  especialidade,
  limiteLinkAgendamento,
  pessoa,
  tokenUsoUnico,
} from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import {
  gerarToken,
  hashToken,
  tokenValido,
  type TransacaoAcesso,
} from "../acesso/token.service.ts";
import type { ContextoPublico } from "../contexto.ts";
import { redigirDados } from "../log.ts";
import { criarDoAgendamento } from "../atendimento/ciclo.service.ts";
import { fichaAtiva } from "./agendamento-financeiro.service.ts";

type Acao = "confirmar" | "cancelar";
const finalidade = "link_agendamento" as const;

export async function limitarLinkAgendamento(
  db: Banco,
  ip: string,
  agora: Date,
) {
  const chave = hashToken(isIP(ip) ? ip : "origem-compartilhada");
  const janela = new Date(Math.floor(agora.getTime() / 60000) * 60000);
  const t = limiteLinkAgendamento;
  const [limite] = await db
    .insert(t)
    .values({ chave, janela, tentativas: 1 })
    .onConflictDoUpdate({
      target: t.chave,
      set: {
        janela: sql`greatest(${t.janela}, excluded.janela)`,
        tentativas: sql`case when ${t.janela} < excluded.janela then 1
          else least(${t.tentativas} + 1, 121) end`,
      },
    })
    .returning({ tentativas: t.tentativas });
  return limite.tentativas <= 120;
}

function invalido(): never {
  throw new ErroNegocio(
    "link_agendamento_invalido",
    "Link de agendamento inválido ou expirado.",
    404,
  );
}

async function lerAgendamento(
  db: Banco | TransacaoAcesso,
  escritorioId: bigint,
  id: bigint,
  travar = false,
) {
  const cliente = pessoa;
  const consulta = db
    .select({
      registro: agendamento,
      estado: estadoAgenda.codigo,
      situacao: estadoAgenda.nome,
      cliente: cliente.nome,
      profissionalId: agenda.profissionalId,
      especialidade: especialidade.descricao,
      escritorio: {
        nome: escritorio.nome,
        endereco: escritorio.endereco,
        email: escritorio.email,
        telefone: escritorio.telefone,
      },
    })
    .from(agendamento)
    .innerJoin(
      agenda,
      and(
        eq(agenda.escritorioId, escritorioId),
        eq(agenda.id, agendamento.agendaId),
      ),
    )
    .innerJoin(
      cliente,
      and(
        eq(cliente.escritorioId, escritorioId),
        eq(cliente.id, agendamento.clienteId),
      ),
    )
    .innerJoin(
      estadoAgenda,
      and(
        eq(estadoAgenda.escritorioId, escritorioId),
        eq(estadoAgenda.id, agendamento.estadoAgendaId),
      ),
    )
    .innerJoin(
      escritorio,
      and(eq(escritorio.id, escritorioId), isNull(escritorio.excluidoEm)),
    )
    .leftJoin(
      especialidade,
      and(
        eq(especialidade.escritorioId, escritorioId),
        eq(especialidade.id, agendamento.especialidadeId),
      ),
    )
    .where(
      and(
        eq(agendamento.escritorioId, escritorioId),
        eq(agendamento.id, id),
        isNull(agendamento.excluidoEm),
      ),
    );
  const [resultado] = await (travar
    ? consulta.for("update", { of: agendamento })
    : consulta);
  return resultado ?? invalido();
}

export async function emitirLinkAgendamento(
  db: Banco | TransacaoAcesso,
  escritorioId: bigint,
  id: bigint,
  acao: Acao,
  agora: Date,
) {
  const { registro, estado } = await lerAgendamento(db, escritorioId, id);
  if (registro.dtInicial <= agora || estado !== "agendado")
    throw new ErroNegocio(
      "agendamento_indisponivel",
      "Este agendamento não pode receber uma resposta.",
      409,
    );
  const token = gerarToken();
  await db.insert(tokenUsoUnico).values({
    hash: hashToken(token),
    finalidade,
    pessoaId: registro.clienteId,
    expiraEm: registro.dtInicial,
    dados: {
      escritorioId: String(escritorioId),
      agendamentoId: String(id),
      acao,
    },
  });
  return token;
}

function filtroToken(token: string, agora: Date) {
  if (!tokenValido(token)) invalido();
  return and(
    eq(tokenUsoUnico.hash, hashToken(token)),
    eq(tokenUsoUnico.finalidade, finalidade),
    gt(tokenUsoUnico.expiraEm, agora),
    isNull(tokenUsoUnico.usadoEm),
  );
}

async function lerVinculo(
  db: Banco | TransacaoAcesso,
  token: string,
  acao: Acao,
  agora: Date,
  travar = false,
) {
  const consulta = db
    .select()
    .from(tokenUsoUnico)
    .where(filtroToken(token, agora));
  const [vinculo] = await (travar ? consulta.for("update") : consulta);
  if (!vinculo || vinculo.dados.acao !== acao) invalido();
  const { escritorioId, agendamentoId } = vinculo.dados;
  if (
    typeof escritorioId !== "string" ||
    !/^\d{1,19}$/.test(escritorioId) ||
    typeof agendamentoId !== "string" ||
    !/^\d{1,19}$/.test(agendamentoId)
  )
    invalido();
  return {
    escritorioId: BigInt(escritorioId),
    id: BigInt(agendamentoId),
    pessoaId: vinculo.pessoaId,
  };
}

async function motivoBloqueio(
  db: TransacaoAcesso,
  dados: Awaited<ReturnType<typeof lerAgendamento>>,
  acao: Acao,
  agora: Date,
) {
  if (dados.estado === "confirmado")
    return "Este agendamento já foi confirmado.";
  if (dados.estado === "cancelado") return "Este agendamento já foi cancelado.";
  if (dados.estado !== "agendado")
    return "Este agendamento está " + dados.situacao + ".";
  const r = dados.registro;
  if (r.dtInicial <= agora) return "O horário deste agendamento já passou.";
  if (acao === "cancelar" && (await fichaAtiva(db, r.escritorioId, r.id)))
    return "Não foi possível cancelar este agendamento pelo link.";
  return null;
}

export async function verLinkAgendamento(
  db: Banco,
  token: string,
  acao: Acao,
  agora: Date,
) {
  return db.transaction(async (tx) => {
    const vinculo = await lerVinculo(tx, token, acao, agora);
    const dados = await lerAgendamento(tx, vinculo.escritorioId, vinculo.id);
    if (dados.registro.clienteId !== vinculo.pessoaId) invalido();
    const [profissional] = await tx
      .select({ nome: pessoa.nome })
      .from(pessoa)
      .where(
        and(
          eq(pessoa.escritorioId, vinculo.escritorioId),
          eq(pessoa.id, dados.profissionalId),
        ),
      );
    return {
      codigo: String(dados.registro.id),
      estado: dados.estado,
      situacao: dados.situacao,
      cliente: dados.cliente,
      profissional: profissional?.nome,
      escritorio: dados.escritorio,
      inicio: dados.registro.dtInicial,
      fim: dados.registro.dtFinal,
      especialidade: dados.especialidade,
      bloqueio: await motivoBloqueio(tx, dados, acao, agora),
    };
  });
}

export async function responderLinkAgendamento(
  db: Banco,
  ctx: ContextoPublico,
  token: string,
  acao: Acao,
) {
  return db.transaction(async (tx) => {
    const vinculo = await lerVinculo(tx, token, acao, ctx.agora, true);
    const dados = await lerAgendamento(
      tx,
      vinculo.escritorioId,
      vinculo.id,
      true,
    );
    const { registro } = dados;
    if (registro.clienteId !== vinculo.pessoaId) invalido();
    const bloqueio = await motivoBloqueio(tx, dados, acao, ctx.agora);
    if (bloqueio)
      throw new ErroNegocio("agendamento_indisponivel", bloqueio, 409);
    const estado = acao === "confirmar" ? "confirmado" : "cancelado";
    const [destino] = await tx
      .select({ id: estadoAgenda.id })
      .from(estadoAgenda)
      .where(
        and(
          eq(estadoAgenda.escritorioId, vinculo.escritorioId),
          eq(estadoAgenda.codigo, estado),
          isNull(estadoAgenda.excluidoEm),
        ),
      );
    if (!destino)
      throw new ErroNegocio(
        "estado_agenda_indisponivel",
        "Estado do agendamento indisponível.",
        409,
      );
    const [atual] = await tx
      .update(agendamento)
      .set({
        estadoAgendaId: destino.id,
        atualizadoEm: ctx.agora,
        atualizadoPor: null,
      })
      .where(
        and(
          eq(agendamento.escritorioId, vinculo.escritorioId),
          eq(agendamento.id, vinculo.id),
        ),
      )
      .returning();
    await tx.insert(estadoAgendamento).values({
      escritorioId: vinculo.escritorioId,
      agendamentoId: registro.id,
      estadoAgendaId: destino.id,
      usuarioId: null,
      atribuidoEm: ctx.agora,
      evento: acao === "confirmar" ? "CONFIRMADO_EMAIL" : "CANCELADO_EMAIL",
      observacao:
        acao === "confirmar"
          ? "Cliente confirmou pelo link."
          : "Cliente cancelou pelo link.",
    });
    await tx.insert(auditoria).values({
      escritorioId: vinculo.escritorioId,
      entidade: "agendamento",
      entidadeId: String(registro.id),
      acao: "alterar",
      antes: redigirDados(registro),
      depois: redigirDados(atual),
      requestId: ctx.requestId,
      criadoEm: ctx.agora,
    });
    await tx
      .update(tokenUsoUnico)
      .set({ usadoEm: ctx.agora })
      .where(filtroToken(token, ctx.agora));
    if (acao === "confirmar") await criarDoAgendamento(tx, { ...ctx, usuario: null }, atual);
    return { estado };
  });
}
