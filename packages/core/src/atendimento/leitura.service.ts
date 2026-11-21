import {
  agenda,
  agendamento,
  atendimento,
  atendimentoHistorico,
  especialidade,
  estadoAgenda,
  pessoa,
  tipoAtendimento,
} from "@curciol/db/schema";
import { dataISOEmSP } from "@curciol/shared/datas";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import {
  agendasAcessiveis,
  listarAgendamentos,
  type FiltroAgenda,
  type FiltroAgendaAtendimento,
} from "../agenda/leitura.service.ts";
import type { Contexto } from "../contexto.ts";
import { filtroPapelPessoa } from "../pessoas/leitura.service.ts";
import {
  exigirPermissaoAtendimento,
  situacaoAtendimento,
} from "./atendimento.service.ts";

export async function listarAtendimentos(
  ctx: Contexto,
  filtros: FiltroAgenda & Omit<FiltroAgendaAtendimento, "proximos">,
  modo: "todos" | "proximos",
) {
  exigirPermissaoAtendimento(ctx, "ver");
  const hoje = dataISOEmSP(ctx.agora);
  const proximos = modo === "proximos";
  const { agendamentoId, atendimentoId, ...entrada } = filtros;
  const resultado = await listarAgendamentos(
    ctx,
    proximos
      ? {
          ...entrada,
          inicio:
            entrada.inicio && entrada.inicio > hoje ? entrada.inicio : hoje,
          fim: entrada.fim ?? entrada.inicio ?? hoje,
        }
      : entrada,
    { proximos, agendamentoId, atendimentoId },
  );
  const ids = resultado.itens.map(({ registro }) => registro.id);
  const registros = ids.length
    ? await ctx.db
        .select()
        .from(atendimento)
        .where(
          and(
            eq(atendimento.escritorioId, BigInt(ctx.escritorioId)),
            inArray(atendimento.agendamentoId, ids),
          ),
        )
    : [];
  const porReserva = new Map(
    registros.map((registro) => [registro.agendamentoId, registro]),
  );
  return {
    ...resultado,
    itens: resultado.itens.map((item) => {
      const registro = porReserva.get(item.registro.id);
      return {
        ...item,
        atendimentoId: registro?.id ?? null,
        atendimentoIniciado: Boolean(registro?.dtInicio),
        atendimentoSituacao: registro ? situacaoAtendimento(registro) : null,
      };
    }),
  };
}

export async function listarHistoricoCliente(ctx: Contexto, clienteId: bigint) {
  exigirPermissaoAtendimento(ctx, "ver");
  const { db } = ctx;
  const escritorioId = BigInt(ctx.escritorioId);
  const [cliente] = await db
    .select({ id: pessoa.id })
    .from(pessoa)
    .where(
      and(
        eq(pessoa.escritorioId, escritorioId),
        eq(pessoa.id, clienteId),
        isNull(pessoa.excluidoEm),
        filtroPapelPessoa(db, escritorioId, "cliente"),
      ),
    );
  if (!cliente)
    throw new ErroNegocio(
      "cliente_nao_encontrado",
      "Cliente não encontrado.",
      404,
    );
  const ids = (await agendasAcessiveis(ctx)).map((item) => item.agenda.id);
  const podeAbrir = sql<boolean>`(${atendimento.agendamentoId} is null or coalesce(${inArray(agenda.id, ids)}, false))`;
  const historico = sql<string | null>`case when ${podeAbrir} then (
    select ${atendimentoHistorico.historico} from ${atendimentoHistorico}
    where ${atendimentoHistorico.escritorioId} = ${escritorioId}
      and ${atendimentoHistorico.atendimentoId} = ${atendimento.id}
    order by ${atendimentoHistorico.data}, ${atendimentoHistorico.id} limit 1
  ) end`;
  return db
    .select({
      id: atendimento.id,
      tipo: tipoAtendimento.codigo,
      inicio: atendimento.dtInicio,
      fim: atendimento.dtFinal,
      profissional: pessoa.nome,
      agendamentoId: atendimento.agendamentoId,
      agenda: agenda.nome,
      especialidade: especialidade.descricao,
      estado: estadoAgenda.nome,
      podeAbrir,
      primeiroHistorico: historico,
    })
    .from(atendimento)
    .innerJoin(
      tipoAtendimento,
      eq(tipoAtendimento.id, atendimento.tipoAtendimentoId),
    )
    .innerJoin(
      pessoa,
      and(
        eq(pessoa.escritorioId, escritorioId),
        eq(pessoa.id, atendimento.profissionalId),
      ),
    )
    .leftJoin(
      agendamento,
      and(
        eq(agendamento.escritorioId, escritorioId),
        eq(agendamento.id, atendimento.agendamentoId),
        isNull(agendamento.excluidoEm),
      ),
    )
    .leftJoin(
      agenda,
      and(
        eq(agenda.escritorioId, escritorioId),
        eq(agenda.id, agendamento.agendaId),
      ),
    )
    .leftJoin(
      especialidade,
      and(
        eq(especialidade.escritorioId, escritorioId),
        eq(especialidade.id, agendamento.especialidadeId),
      ),
    )
    .leftJoin(
      estadoAgenda,
      and(
        eq(estadoAgenda.escritorioId, escritorioId),
        eq(estadoAgenda.id, agendamento.estadoAgendaId),
      ),
    )
    .where(
      and(
        eq(atendimento.escritorioId, escritorioId),
        eq(atendimento.clienteId, clienteId),
      ),
    )
    .orderBy(
      sql`${atendimento.dtInicio} desc nulls last`,
      desc(atendimento.id),
    );
}
