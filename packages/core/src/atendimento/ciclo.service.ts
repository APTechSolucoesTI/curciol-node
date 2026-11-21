import {
  agenda,
  agendamento,
  agendamentoProcedimento,
  anexo,
  atendimento,
  atendimentoContrato,
  atendimentoHistorico,
  atendimentoProcedimento,
  conta,
  tipoAtendimento,
} from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { Money } from "@curciol/shared/money";
import { and, eq, isNull, sql } from "drizzle-orm";
import { registrarAuditoria } from "../auditoria.ts";
import { temPermissao } from "../autorizacao.ts";
import type { Contexto } from "../contexto.ts";
import { somarValores, valorMonetario } from "../financeiro/conta.regras.ts";

export type TxAtendimento = Parameters<
  Parameters<Contexto["db"]["transaction"]>[0]
>[0];
export type Atendimento = typeof atendimento.$inferSelect;
type Reserva = typeof agendamento.$inferSelect;
type Autor = Pick<Contexto, "agora" | "requestId"> & {
  usuario: Contexto["usuario"] | null;
};

export function faltaAtendimento(): never {
  throw new ErroNegocio(
    "atendimento_nao_encontrado",
    "Atendimento não encontrado.",
    404,
  );
}

export function filtroAtendimento(escritorioId: bigint, id: bigint) {
  return and(
    eq(atendimento.escritorioId, escritorioId),
    eq(atendimento.id, id),
  );
}

export function garantirEditavel(registro: Atendimento) {
  if (registro.dtFinal || registro.finalizadoEm)
    throw new ErroNegocio(
      "atendimento_finalizado",
      "O atendimento está finalizado. Reabra para editar.",
      409,
    );
}

export function exigirReabertura(ctx: Contexto) {
  if (
    !(ctx.usuario.isAdmin || ctx.usuario.isSocio) ||
    !temPermissao(ctx, "atendimento:reabrir")
  )
    throw new ErroNegocio(
      "sem_permissao",
      "Somente Admin ou Sócio autorizado pode reabrir o atendimento.",
      403,
    );
}

export async function idDoTipo(
  tx: TxAtendimento,
  codigo: "AGENDADO" | "AVULSO",
) {
  const filtro = eq(tipoAtendimento.codigo, codigo);
  const [atual] = await tx
    .select({ id: tipoAtendimento.id })
    .from(tipoAtendimento)
    .where(filtro);
  if (atual) return atual.id;
  await tx
    .insert(tipoAtendimento)
    .values({
      codigo,
      nome: codigo === "AGENDADO" ? "Agendado" : "Avulso",
    })
    .onConflictDoNothing({ target: tipoAtendimento.codigo });
  const [criado] = await tx
    .select({ id: tipoAtendimento.id })
    .from(tipoAtendimento)
    .where(filtro);
  return criado.id;
}

export type ItemAtendimento = {
  procedimentoId: bigint;
  valor: string;
  quantidade: string;
};

export function calcularProcedimentos(itens: readonly ItemAtendimento[]) {
  const linhas = itens.map((item) => {
    if (
      !/^\d{1,10}(?:\.\d{1,4})?$/.test(item.quantidade) ||
      Money.of(item.quantidade).isZero()
    )
      throw new ErroNegocio(
        "quantidade_invalida",
        "Informe uma quantidade positiva.",
        422,
      );
    if (!/^\d{1,12}(?:\.\d{1,2})?$/.test(item.valor))
      throw new ErroNegocio(
        "valor_invalido",
        "Informe um valor de procedimento válido.",
        422,
      );
    const valor = Money.of(item.valor);
    return {
      procedimentoId: item.procedimentoId,
      quantidade: item.quantidade,
      valor: valorMonetario(valor),
      valorTotal: valorMonetario(valor.times(item.quantidade)),
    };
  });
  return {
    linhas,
    total: valorMonetario(
      somarValores(linhas.map((linha) => linha.valorTotal)),
    ),
  };
}

export async function gravarProcedimentos(
  tx: TxAtendimento,
  registro: Atendimento,
  linhas: ReturnType<typeof calcularProcedimentos>["linhas"],
  ctx: Autor,
) {
  if (!linhas.length) return;
  await tx.insert(atendimentoProcedimento).values(
    linhas.map((linha) => ({
      ...linha,
      escritorioId: registro.escritorioId,
      atendimentoId: registro.id,
      criadoEm: ctx.agora,
      criadoPor: ctx.usuario ? BigInt(ctx.usuario.id) : null,
    })),
  );
}

function filtroAgendado(reserva: Reserva) {
  return and(
    eq(atendimento.escritorioId, reserva.escritorioId),
    eq(atendimento.agendamentoId, reserva.id),
  );
}

export async function criarDoAgendamento(
  tx: TxAtendimento,
  ctx: Autor,
  reserva: Reserva,
) {
  const { escritorioId } = reserva;
  const [existente] = await tx
    .select()
    .from(atendimento)
    .where(filtroAgendado(reserva))
    .for("update");
  if (existente) return existente;
  const [calendario] = await tx
    .select({ profissionalId: agenda.profissionalId })
    .from(agenda)
    .where(
      and(
        eq(agenda.escritorioId, escritorioId),
        eq(agenda.id, reserva.agendaId),
        isNull(agenda.excluidoEm),
      ),
    );
  if (!calendario)
    throw new ErroNegocio("agenda_inativa", "A agenda está indisponível.", 409);
  const itens = await tx
    .select()
    .from(agendamentoProcedimento)
    .where(
      and(
        eq(agendamentoProcedimento.escritorioId, escritorioId),
        eq(agendamentoProcedimento.agendamentoId, reserva.id),
      ),
    )
    .orderBy(agendamentoProcedimento.id);
  const { linhas, total } = calcularProcedimentos(itens);
  const [registro] = await tx
    .insert(atendimento)
    .values({
      escritorioId,
      agendamentoId: reserva.id,
      clienteId: reserva.clienteId,
      profissionalId: calendario.profissionalId,
      tipoAtendimentoId: await idDoTipo(tx, "AGENDADO"),
      valorTotal: total,
      criadoEm: ctx.agora,
      criadoPor: ctx.usuario ? BigInt(ctx.usuario.id) : null,
    })
    .returning();
  await gravarProcedimentos(tx, registro, linhas, ctx);
  await registrarAuditoria(
    tx,
    { ...ctx, escritorioId },
    {
      entidade: "atendimento",
      entidadeId: registro.id,
      acao: "criar",
      depois: registro,
    },
  );
  return registro;
}

export async function desfazerConfirmacaoAtendimento(
  tx: TxAtendimento,
  ctx: Autor,
  reserva: Reserva,
) {
  const { escritorioId } = reserva;
  const [registro] = await tx
    .select()
    .from(atendimento)
    .where(filtroAgendado(reserva))
    .for("update");
  if (!registro) return;
  if (registro.dtInicio || registro.dtFinal || registro.finalizadoEm)
    throw new ErroNegocio(
      "atendimento_iniciado",
      "O atendimento deste agendamento já foi iniciado.",
      409,
    );
  // PENDENCIA PEND-037: acrescentar a relação de documentos na fase 08.
  const [vinculos] = await tx.execute<{ vinculado: boolean }>(sql`
    select (
      exists (select 1 from ${atendimentoHistorico} where ${atendimentoHistorico.escritorioId} = ${escritorioId} and ${atendimentoHistorico.atendimentoId} = ${registro.id})
      or exists (select 1 from ${anexo} where ${anexo.escritorioId} = ${escritorioId} and ${anexo.atendimentoId} = ${registro.id})
      or exists (select 1 from ${atendimentoContrato} where ${atendimentoContrato.escritorioId} = ${escritorioId} and ${atendimentoContrato.atendimentoId} = ${registro.id})
      or exists (select 1 from ${conta} where ${conta.escritorioId} = ${escritorioId} and ${conta.atendimentoId} = ${registro.id})
    ) as vinculado
  `);
  if (vinculos.vinculado) return;
  await tx
    .delete(atendimentoProcedimento)
    .where(
      and(
        eq(atendimentoProcedimento.escritorioId, escritorioId),
        eq(atendimentoProcedimento.atendimentoId, registro.id),
      ),
    );
  await tx
    .delete(atendimento)
    .where(filtroAtendimento(escritorioId, registro.id));
  await registrarAuditoria(
    tx,
    { ...ctx, escritorioId },
    {
      entidade: "atendimento",
      entidadeId: registro.id,
      acao: "excluir",
      antes: registro,
    },
  );
}

export async function mudarCicloAtendimento(
  tx: TxAtendimento,
  ctx: Contexto,
  registro: Atendimento,
  acao: "iniciar" | "finalizar" | "reabrir",
) {
  const usuarioId = BigInt(ctx.usuario.id);
  const agora = ctx.agora;
  let campos: Partial<typeof atendimento.$inferInsert>;
  if (acao === "reabrir") {
    exigirReabertura(ctx);
    if (!registro.finalizadoEm && !registro.dtFinal)
      throw new ErroNegocio(
        "atendimento_aberto",
        "Este atendimento já está em aberto.",
        409,
      );
    campos = {
      dtFinal: null,
      finalizadoEm: null,
      finalizadoPor: null,
      reabertoEm: agora,
    };
  } else {
    garantirEditavel(registro);
    if (acao === "iniciar") {
      if (registro.dtInicio)
        throw new ErroNegocio(
          "atendimento_iniciado",
          "O atendimento já foi iniciado.",
          409,
        );
      campos = { dtInicio: agora };
    } else {
      if (!registro.dtInicio || agora < registro.dtInicio)
        throw new ErroNegocio(
          "atendimento_nao_iniciado",
          "Inicie o atendimento antes de finalizar.",
          409,
        );
      campos = {
        dtFinal: agora,
        finalizadoEm: agora,
        finalizadoPor: usuarioId,
      };
    }
  }
  const [atual] = await tx
    .update(atendimento)
    .set({
      ...campos,
      atualizadoEm: agora,
      atualizadoPor: usuarioId,
    })
    .where(filtroAtendimento(registro.escritorioId, registro.id))
    .returning();
  await registrarAuditoria(tx, ctx, {
    entidade: "atendimento",
    entidadeId: registro.id,
    acao: "alterar",
    antes: registro,
    depois: atual,
  });
  return atual;
}

export async function mudarCicloDoAgendamento(
  tx: TxAtendimento,
  ctx: Contexto,
  reserva: Reserva,
  acao: "iniciar" | "finalizar" | "reabrir",
) {
  const registro = await criarDoAgendamento(tx, ctx, reserva);
  return mudarCicloAtendimento(tx, ctx, registro, acao);
}
