import {
  agenda,
  agendaExcecao,
  agendamento,
  bloqueio,
  compromisso,
  convidado,
  convidadoCompromisso,
  estadoAgenda,
  tipoCompromisso,
} from "@curciol/db/schema";
import {
  combinarDataHoraSP,
  dataISOEmSP,
  horaEmSP,
} from "@curciol/shared/datas";
import { ErroNegocio } from "@curciol/shared/erros";
import {
  and,
  eq,
  exists,
  gt,
  inArray,
  isNull,
  lt,
  notInArray,
  or,
} from "drizzle-orm";
import { registrarAuditoria } from "../auditoria.ts";
import type { Contexto } from "../contexto.ts";
import type { TransacaoFinanceira as Tx } from "../financeiro/conta.persistencia.ts";
import {
  exigirLivreCompromisso,
  normalizarPeriodo,
  planejarBloqueio,
  planejarExcecao,
  type Periodo,
} from "./conflito.service.ts";
import { agendaAusente, exigirAgendasAcessiveis } from "./leitura.service.ts";
import { datasDaRepeticao, type RepeticaoAgenda } from "./repeticao.ts";

type Tipo = "compromisso" | "bloqueio" | "excecao";
const tabelas = { compromisso, bloqueio, excecao: agendaExcecao } as const;
const entidade = {
  compromisso: "compromisso",
  bloqueio: "bloqueio",
  excecao: "agenda_excecao",
} as const;
type Dados = Periodo & {
  agendas: bigint[];
  observacao?: string;
  tipoCompromissoId?: bigint;
  convidados?: bigint[];
  repeticao?: RepeticaoAgenda;
};
function invalido(mensagem: string): never {
  throw new ErroNegocio("periodo_agenda_invalido", mensagem, 422);
}

async function travar(tx: Tx, e: bigint, agendas: bigint[]) {
  const unicas = [...new Set(agendas)];
  const resultado = await tx
    .select({ id: agenda.id })
    .from(agenda)
    .where(
      and(
        eq(agenda.escritorioId, e),
        inArray(agenda.id, unicas),
        isNull(agenda.excluidoEm),
      ),
    )
    .orderBy(agenda.id)
    .for("update");
  if (resultado.length !== unicas.length) agendaAusente();
}

async function registroDoPeriodo(ctx: Contexto, tipo: Tipo, id: bigint) {
  const t = tabelas[tipo];
  const [registro] = await ctx.db
    .select()
    .from(t)
    .where(
      and(
        eq(t.escritorioId, BigInt(ctx.escritorioId)),
        eq(t.id, id),
        isNull(t.excluidoEm),
      ),
    );
  if (!registro) agendaAusente();
  await exigirAgendasAcessiveis(ctx, [registro.agendaId]);
  return registro;
}

export async function lerPeriodoAgenda(ctx: Contexto, tipo: Tipo, id: bigint) {
  const registro = await registroDoPeriodo(ctx, tipo, id);
  const relacionados =
    tipo === "compromisso"
      ? await ctx.db
          .select({ id: convidadoCompromisso.agendaId })
          .from(convidadoCompromisso)
          .where(
            and(
              eq(convidadoCompromisso.escritorioId, BigInt(ctx.escritorioId)),
              eq(convidadoCompromisso.compromissoId, id),
            ),
          )
      : [];
  return { registro, convidados: relacionados.map((r) => r.id) };
}

export async function salvarPeriodoAgenda(
  ctx: Contexto,
  tipo: Tipo,
  dados: Dados,
  id?: bigint,
) {
  const observado =
    id === undefined ? undefined : await lerPeriodoAgenda(ctx, tipo, id);
  const e = BigInt(ctx.escritorioId);
  const usuario = BigInt(ctx.usuario.id);
  const { dtInicio, dtFinal } = observado?.registro ?? {};
  const somenteObservacao = tipo === "excecao" && observado;
  const intervalo = normalizarPeriodo(
    somenteObservacao ? { inicio: dtInicio!, fim: dtFinal! } : dados,
  );
  const agendas = somenteObservacao
    ? [observado.registro.agendaId]
    : [...new Set(dados.agendas)];
  if (!agendas.length || (id !== undefined && agendas.length !== 1))
    invalido("Selecione as agendas do período.");
  const convidados = [...new Set(dados.convidados ?? [])];
  await exigirAgendasAcessiveis(ctx, [
    ...agendas,
    ...(tipo === "compromisso" ? convidados : []),
  ]);
  if (tipo === "excecao" && !dados.observacao?.trim())
    invalido("Informe a observação da exceção.");
  const dia = dataISOEmSP(intervalo.inicio);
  const datas =
    id === undefined && tipo !== "excecao"
      ? [dia, ...datasDaRepeticao(dia, dados.repeticao)]
      : [dia];
  const duracao = intervalo.fim.getTime() - intervalo.inicio.getTime();
  return ctx.db.transaction(async (tx) => {
    await travar(tx, e, [
      ...agendas,
      ...(tipo === "compromisso" ? convidados : []),
      ...(observado
        ? [observado.registro.agendaId, ...observado.convidados]
        : []),
    ]);
    const tabela = tabelas[tipo];
    const [anterior] =
      id === undefined
        ? []
        : await tx
            .select()
            .from(tabela)
            .where(
              and(
                eq(tabela.escritorioId, e),
                eq(tabela.id, id),
                isNull(tabela.excluidoEm),
              ),
            )
            .for("update");
    if (id !== undefined && !anterior) agendaAusente();
    const atualizacao = { atualizadoPor: usuario, atualizadoEm: ctx.agora };
    const criacao = {
      escritorioId: e,
      criadoPor: usuario,
      criadoEm: ctx.agora,
    };
    const agendaTx = { db: tx, escritorioId: ctx.escritorioId };
    const salvos: bigint[] = [];
    const pulados: { data: string; motivo: string }[] = [];
    const avisos: string[] = [];
    if (tipo === "excecao" && anterior) {
      const [depois] = await tx
        .update(agendaExcecao)
        .set({ observacao: dados.observacao!.trim(), ...atualizacao })
        .where(
          and(
            eq(agendaExcecao.escritorioId, e),
            eq(agendaExcecao.id, anterior.id),
          ),
        )
        .returning();
      await registrarAuditoria(tx, ctx, {
        entidade: entidade[tipo],
        entidadeId: depois.id,
        acao: "alterar",
        antes: anterior,
        depois,
      });
      return { salvos: [depois.id], pulados, avisos };
    }
    if (tipo === "compromisso") {
      if (!dados.tipoCompromissoId) invalido("Escolha o tipo de compromisso.");
      const [valido] = await tx
        .select({ id: tipoCompromisso.id })
        .from(tipoCompromisso)
        .where(
          and(
            eq(tipoCompromisso.escritorioId, e),
            eq(tipoCompromisso.id, dados.tipoCompromissoId),
            isNull(tipoCompromisso.excluidoEm),
          ),
        );
      if (!valido) agendaAusente();
    }
    const memo = dados.observacao?.trim() || null;
    for (const agendaId of agendas)
      for (const data of datas) {
        const inicio = combinarDataHoraSP(data, horaEmSP(intervalo.inicio));
        const fim = new Date(inicio.getTime() + duracao);
        const dadosPeriodo = {
          agendaId,
          inicio,
          fim,
          observacao: memo ?? undefined,
          ignorarId: id,
        };
        if (tipo === "compromisso") {
          const convidadosUnicos = convidados.filter(
            (convite) => convite !== agendaId,
          );
          const mudou =
            !anterior ||
            anterior.agendaId !== agendaId ||
            anterior.dtInicio.getTime() !== inicio.getTime() ||
            anterior.dtFinal.getTime() !== fim.getTime() ||
            convidadosUnicos.length !== observado?.convidados.length ||
            convidadosUnicos.some(
              (convite) => !observado?.convidados.includes(convite),
            );
          if (mudou)
            await exigirLivreCompromisso(agendaTx, {
              ...dadosPeriodo,
              convidados: convidadosUnicos,
            });
          const campos = {
            agendaId,
            dtInicio: inicio,
            dtFinal: fim,
            observacao: memo,
            tipoCompromissoId: dados.tipoCompromissoId!,
          };
          const [depois] = anterior
            ? await tx
                .update(compromisso)
                .set({ ...campos, ...atualizacao })
                .where(
                  and(
                    eq(compromisso.escritorioId, e),
                    eq(compromisso.id, anterior.id),
                  ),
                )
                .returning()
            : await tx
                .insert(compromisso)
                .values({ ...campos, ...criacao })
                .returning();
          if (mudou && anterior)
            await tx
              .delete(convidadoCompromisso)
              .where(
                and(
                  eq(convidadoCompromisso.escritorioId, e),
                  eq(convidadoCompromisso.compromissoId, depois.id),
                ),
              );
          if (mudou && convidadosUnicos.length)
            await tx.insert(convidadoCompromisso).values(
              convidadosUnicos.map((agendaId) => ({
                escritorioId: e,
                compromissoId: depois.id,
                agendaId,
              })),
            );
          await registrarAuditoria(tx, ctx, {
            entidade: entidade[tipo],
            entidadeId: depois.id,
            acao: anterior ? "alterar" : "criar",
            antes: anterior,
            depois: { ...depois, convidados: convidadosUnicos },
          });
          salvos.push(depois.id);
          continue;
        }
        let plano;
        try {
          plano =
            tipo === "bloqueio"
              ? await planejarBloqueio(agendaTx, dadosPeriodo)
              : await planejarExcecao(agendaTx, dadosPeriodo);
        } catch (erro) {
          if (
            tipo !== "bloqueio" ||
            data === dia ||
            !(erro instanceof ErroNegocio) ||
            erro.codigo !== "bloqueio_fora_atendimento"
          )
            throw erro;
          pulados.push({ data, motivo: erro.message });
          continue;
        }
        if (plano.tipo === "ja_existe") {
          pulados.push({
            data,
            motivo:
              tipo === "bloqueio"
                ? "Já existe um bloqueio nesse horário."
                : "Já existe uma exceção nesse horário.",
          });
          continue;
        }
        const alvo = tabelas[tipo];
        const [versao] =
          plano.manterId === undefined
            ? []
            : await tx
                .select()
                .from(alvo)
                .where(
                  and(
                    eq(alvo.escritorioId, e),
                    eq(alvo.id, plano.manterId),
                    isNull(alvo.excluidoEm),
                  ),
                );
        const campos = {
          agendaId,
          dtInicio: plano.inicio,
          dtFinal: plano.fim,
          observacao: plano.observacao,
        };
        const [depois] = versao
          ? await tx
              .update(alvo)
              .set({ ...campos, ...atualizacao })
              .where(and(eq(alvo.escritorioId, e), eq(alvo.id, versao.id)))
              .returning()
          : tipo === "bloqueio"
            ? await tx
                .insert(bloqueio)
                .values({ ...campos, ...criacao })
                .returning()
            : await tx
                .insert(agendaExcecao)
                .values({
                  ...campos,
                  ...criacao,
                  observacao: plano.observacao ?? dados.observacao!,
                })
                .returning();
        await registrarAuditoria(tx, ctx, {
          entidade: entidade[tipo],
          entidadeId: depois.id,
          acao: versao ? "alterar" : "criar",
          antes: versao,
          depois,
        });
        if (plano.substituir.length) {
          const filtro = and(
            eq(alvo.escritorioId, e),
            inArray(alvo.id, plano.substituir),
            isNull(alvo.excluidoEm),
          );
          const anteriores = await tx.select().from(alvo).where(filtro);
          await tx
            .update(alvo)
            .set({ ...atualizacao, excluidoEm: ctx.agora })
            .where(filtro);
          for (const removido of anteriores)
            await registrarAuditoria(tx, ctx, {
              entidade: entidade[tipo],
              entidadeId: removido.id,
              acao: "excluir",
              antes: removido,
              depois: { ...removido, ...atualizacao, excluidoEm: ctx.agora },
            });
        }
        if (plano.tipo === "estender")
          avisos.push("O período existente foi estendido.");
        if ("cruzaSemAtendimento" in plano && plano.cruzaSemAtendimento)
          avisos.push("O bloqueio sobrepõe um período sem atendimento.");
        salvos.push(depois.id);
      }
    return { salvos, pulados, avisos };
  });
}

export async function excluirPeriodoAgenda(
  ctx: Contexto,
  tipo: Tipo,
  id: bigint,
  confirmar = false,
) {
  const anterior = await registroDoPeriodo(ctx, tipo, id);
  const e = BigInt(ctx.escritorioId);
  const t = tabelas[tipo];
  return ctx.db.transaction(async (tx) => {
    await travar(tx, e, [anterior.agendaId]);
    const f = and(eq(t.escritorioId, e), eq(t.id, id), isNull(t.excluidoEm));
    const [antes] = await tx.select().from(t).where(f).for("update");
    if (!antes) agendaAusente();
    if (tipo === "excecao") {
      const marcados = await tx
        .select({ estado: estadoAgenda.codigo })
        .from(agendamento)
        .innerJoin(
          estadoAgenda,
          and(
            eq(estadoAgenda.escritorioId, e),
            eq(estadoAgenda.id, agendamento.estadoAgendaId),
          ),
        )
        .where(
          and(
            eq(agendamento.escritorioId, e),
            isNull(agendamento.excluidoEm),
            notInArray(estadoAgenda.codigo, ["cancelado", "nao_compareceu"]),
            lt(agendamento.dtInicial, antes.dtFinal),
            gt(agendamento.dtFinal, antes.dtInicio),
            or(
              eq(agendamento.agendaId, antes.agendaId),
              exists(
                tx
                  .select({ id: convidado.id })
                  .from(convidado)
                  .where(
                    and(
                      eq(convidado.escritorioId, e),
                      eq(convidado.agendamentoId, agendamento.id),
                      eq(convidado.agendaId, antes.agendaId),
                    ),
                  ),
              ),
            ),
          ),
        );
      if (
        marcados.some(
          ({ estado }) =>
            estado === "confirmado" || estado === "em_atendimento",
        )
      )
        throw new ErroNegocio(
          "excecao_com_agendamento_confirmado",
          "Há agendamento confirmado ou em atendimento dentro desta exceção.",
          409,
        );
      if (marcados.length && !confirmar)
        throw new ErroNegocio(
          "confirmar_exclusao_excecao",
          "Há horários marcados nesta exceção. Deseja removê-la mesmo assim?",
          409,
        );
    }
    const [depois] = await tx
      .update(t)
      .set({
        excluidoEm: ctx.agora,
        atualizadoEm: ctx.agora,
        atualizadoPor: BigInt(ctx.usuario.id),
      })
      .where(f)
      .returning();
    await registrarAuditoria(tx, ctx, {
      entidade: entidade[tipo],
      entidadeId: id,
      acao: "excluir",
      antes,
      depois,
    });
    return depois;
  });
}
