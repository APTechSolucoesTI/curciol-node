import {
  agenda,
  agendaExcecao,
  agendaProfissional,
  agendamento,
  agendamentoHistorico,
  atendimento,
  agendamentoFinanceiro,
  agendamentoProcedimento,
  agendamentoProcedimentoHistorico,
  bloqueio,
  bloqueioHistorico,
  compromisso,
  compromissoHistorico,
  convidado,
  convidadoCompromisso,
  estadoAgenda,
  estadoAgendamento,
  especialidade,
  pessoa,
  pessoaEspecialidade,
  procedimento,
  procedimentoPreco,
  tipoCompromisso,
  usuario,
} from "@curciol/db/schema";
import { combinarDataHoraSP, somarDiasEmSP } from "@curciol/shared/datas";
import { ErroNegocio } from "@curciol/shared/erros";
import {
  and,
  asc,
  desc,
  eq,
  exists,
  gt,
  gte,
  ilike,
  inArray,
  isNull,
  lt,
  or,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Contexto } from "../contexto.ts";
import { filtroPapelPessoa } from "../pessoas/leitura.service.ts";
import { pendenciasDosClientes } from "./cadastro-cliente.service.ts";

export function agendaAusente(): never {
  throw new ErroNegocio(
    "agenda_registro_nao_encontrado",
    "Registro não encontrado na agenda.",
    404,
  );
}

export async function agendasAcessiveis(
  ctx: Contexto,
  db: Pick<Contexto["db"], "select"> = ctx.db,
  id?: bigint,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const [operador] = await db
    .select({ pessoaId: usuario.pessoaId })
    .from(usuario)
    .where(
      and(eq(usuario.id, BigInt(ctx.usuario.id)), eq(usuario.ativo, true)),
    );
  if (!operador?.pessoaId) return [];
  const responsavel = eq(agenda.profissionalId, operador.pessoaId);
  return db
    .select({
      agenda,
      profissional: pessoa.nome,
      propria: responsavel,
      podeManipularAtendimento: sql<boolean>`(${responsavel} or coalesce(${agendaProfissional.manipulaAtendimento}, false))`,
    })
    .from(agenda)
    .innerJoin(
      pessoa,
      and(
        eq(pessoa.escritorioId, escritorioId),
        eq(pessoa.id, agenda.profissionalId),
      ),
    )
    .leftJoin(
      agendaProfissional,
      and(
        eq(agendaProfissional.escritorioId, escritorioId),
        eq(agendaProfissional.agendaId, agenda.id),
        eq(agendaProfissional.profissionalId, operador.pessoaId),
      ),
    )
    .where(
      and(
        eq(agenda.escritorioId, escritorioId),
        id === undefined ? undefined : eq(agenda.id, id),
        isNull(agenda.excluidoEm),
        or(
          responsavel,
          eq(agendaProfissional.profissionalId, operador.pessoaId),
        ),
      ),
    )
    .orderBy(agenda.nome, agenda.id);
}

export async function exigirAgendasAcessiveis(
  ctx: Contexto,
  ids: readonly bigint[],
) {
  const agendas = await agendasAcessiveis(ctx);
  if (ids.some((id) => !agendas.some((item) => item.agenda.id === id)))
    agendaAusente();
  return agendas;
}

export type FiltroAgenda = {
  inicio?: string;
  fim?: string;
  agendas?: string | string[];
  agendaBuscaId?: string;
  agendaBuscaIds?: string[];
  q?: string;
  clienteId?: string;
  clientes?: string | string[];
  clienteBusca?: string;
  data?: string;
  dataFim?: string;
  inicioExato?: string;
  fimExato?: string;
  profissionalId?: string;
  especialidadeId?: string;
  estadoId?: string;
  especialidadeIds?: string[];
  estadoIds?: string[];
  online?: "true" | "false";
  horaInicio?: string;
  horaFim?: string;
  page: number;
  pageSize: number;
  sort: "id" | "data" | "inicio" | "fim" | "cliente" | "estado" | "agenda" | "especialidade" | "online" | "atendimento";
  dir: "asc" | "desc";
};
type Filtro = FiltroAgenda;
export type FiltroAgendaAtendimento = {
  proximos?: boolean;
  atendimentoId?: bigint;
  agendamentoId?: bigint;
};
const responsavel = alias(pessoa, "profissional_agenda");

function busca(valor: string) {
  return "%" + valor.replace(/[\\%_]/g, "\\$&") + "%";
}

function textoBusca(valor: string) {
  return valor.normalize("NFD").replace(/\p{Diacritic}/gu, "");
}

function buscarCliente(valor?: string) {
  if (!valor) return undefined;
  return or(ilike(pessoa.nomeBusca, busca(textoBusca(valor))), ilike(pessoa.nome, busca(valor)));
}

function consultarAgendamentos(ctx: Contexto) {
  const escritorioId = BigInt(ctx.escritorioId);
  return ctx.db
    .select({
      registro: agendamento,
      agenda: agenda.nome,
      corAgenda: agenda.cor,
      cliente: pessoa.nome,
      telefone: pessoa.telefone,
      profissional: responsavel.nome,
      estado: estadoAgenda.codigo,
      situacao: estadoAgenda.nome,
      cor: estadoAgenda.cor,
      especialidade: especialidade.descricao,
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
      pessoa,
      and(
        eq(pessoa.escritorioId, escritorioId),
        eq(pessoa.id, agendamento.clienteId),
      ),
    )
    .innerJoin(
      responsavel,
      and(
        eq(responsavel.escritorioId, escritorioId),
        eq(responsavel.id, agenda.profissionalId),
      ),
    )
    .innerJoin(
      estadoAgenda,
      and(
        eq(estadoAgenda.escritorioId, escritorioId),
        eq(estadoAgenda.id, agendamento.estadoAgendaId),
      ),
    )
    .leftJoin(
      especialidade,
      and(
        eq(especialidade.escritorioId, escritorioId),
        eq(especialidade.id, agendamento.especialidadeId),
      ),
    )
    .$dynamic();
}

function idsDoFiltro(agendas: Filtro["agendas"]) {
  return (Array.isArray(agendas) ? agendas : agendas ? [agendas] : []).map(
    BigInt,
  );
}

function filtroComum(
  ctx: Contexto,
  ids: bigint[],
  filtros: Filtro,
  cruzarPeriodo = false,
  atd?: FiltroAgendaAtendimento,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const clientes = idsDoFiltro(filtros.clientes);
  const inicio = filtros.inicio
    ? combinarDataHoraSP(filtros.inicio, "00:00")
    : null;
  const fim = filtros.fim
    ? somarDiasEmSP(combinarDataHoraSP(filtros.fim, "00:00"), 1)
    : null;
  const dia = filtros.data ? combinarDataHoraSP(filtros.data, "00:00") : null;
  const diaFim = filtros.dataFim ? combinarDataHoraSP(filtros.dataFim, "00:00") : null;
  return and(
    eq(agendamento.escritorioId, escritorioId),
    isNull(agendamento.excluidoEm),
    atd?.proximos
      ? inArray(estadoAgenda.codigo, ["confirmado", "em_atendimento"])
      : undefined,
    atd?.agendamentoId === undefined
      ? undefined
      : eq(agendamento.id, atd.agendamentoId),
    atd?.atendimentoId === undefined
      ? undefined
      : exists(
          ctx.db
            .select({ id: atendimento.id })
            .from(atendimento)
            .where(
              and(
                eq(atendimento.escritorioId, escritorioId),
                eq(atendimento.agendamentoId, agendamento.id),
                eq(atendimento.id, atd.atendimentoId),
              ),
            ),
        ),
    cruzarPeriodo
      ? or(
          inArray(agendamento.agendaId, ids),
          exists(
            ctx.db
              .select({ id: convidado.id })
              .from(convidado)
              .where(
                and(
                  eq(convidado.escritorioId, escritorioId),
                  eq(convidado.agendamentoId, agendamento.id),
                  inArray(convidado.agendaId, ids),
                ),
              ),
          ),
        )
      : inArray(agendamento.agendaId, ids),
    filtros.agendaBuscaId ? eq(agendamento.agendaId, BigInt(filtros.agendaBuscaId)) : undefined,
    filtros.agendaBuscaIds ? inArray(agendamento.agendaId, filtros.agendaBuscaIds.map(BigInt)) : undefined,
    inicio
      ? cruzarPeriodo
        ? gt(agendamento.dtFinal, inicio)
        : gte(agendamento.dtInicial, inicio)
      : undefined,
    fim ? lt(agendamento.dtInicial, fim) : undefined,
    dia ? and(gte(agendamento.dtInicial, dia), lt(agendamento.dtInicial, somarDiasEmSP(dia, 1))) : undefined,
    diaFim ? and(gte(agendamento.dtFinal, diaFim), lt(agendamento.dtFinal, somarDiasEmSP(diaFim, 1))) : undefined,
    filtros.clienteId
      ? eq(agendamento.clienteId, BigInt(filtros.clienteId))
      : undefined,
    clientes.length ? inArray(agendamento.clienteId, clientes) : undefined,
    filtros.profissionalId
      ? eq(agenda.profissionalId, BigInt(filtros.profissionalId))
      : undefined,
    filtros.especialidadeId
      ? eq(agendamento.especialidadeId, BigInt(filtros.especialidadeId))
      : undefined,
    filtros.estadoId
      ? eq(agendamento.estadoAgendaId, BigInt(filtros.estadoId))
      : undefined,
    filtros.especialidadeIds ? inArray(agendamento.especialidadeId, filtros.especialidadeIds.map(BigInt)) : undefined,
    filtros.estadoIds ? inArray(agendamento.estadoAgendaId, filtros.estadoIds.map(BigInt)) : undefined,
    filtros.online === undefined
      ? undefined
      : eq(agendamento.online, filtros.online === "true"),
    buscarCliente(filtros.q),
    buscarCliente(filtros.clienteBusca),
    filtros.inicioExato ? sql`date_trunc('minute', ${agendamento.dtInicial} at time zone 'America/Sao_Paulo')::time = ${filtros.inicioExato}::time` : undefined,
    filtros.fimExato ? sql`date_trunc('minute', ${agendamento.dtFinal} at time zone 'America/Sao_Paulo')::time = ${filtros.fimExato}::time` : undefined,
    filtros.horaInicio
      ? sql`(${agendamento.dtInicial} at time zone 'America/Sao_Paulo')::time >= ${filtros.horaInicio}::time`
      : undefined,
    filtros.horaFim
      ? sql`(${agendamento.dtFinal} at time zone 'America/Sao_Paulo')::time <= ${filtros.horaFim}::time`
      : undefined,
  );
}

export async function listarAgendamentos(
  ctx: Contexto,
  filtros: Filtro,
  atd?: FiltroAgendaAtendimento,
) {
  const selecionadas = idsDoFiltro(filtros.agendas);
  const acessiveis = await exigirAgendasAcessiveis(ctx, selecionadas);
  const manipulaveis = new Set(
    acessiveis
      .filter((item) => item.podeManipularAtendimento)
      .map((item) => item.agenda.id),
  );
  const ids = selecionadas.length
    ? selecionadas
    : acessiveis.map((item) => item.agenda.id);
  const selecao = filtroComum(ctx, ids, filtros, false, atd);
  const ordenar = filtros.dir === "desc" ? desc : asc;
  const coluna = {
    id: agendamento.id,
    data: agendamento.dtInicial,
    inicio: agendamento.dtInicial,
    fim: agendamento.dtFinal,
    cliente: pessoa.nome,
    estado: estadoAgenda.nome,
    agenda: agenda.nome,
    especialidade: especialidade.descricao,
    online: agendamento.online,
    atendimento: sql`(select min(${atendimento.id}) from ${atendimento} where ${atendimento.escritorioId} = ${agendamento.escritorioId} and ${atendimento.agendamentoId} = ${agendamento.id})`,
  }[filtros.sort];
  const itens = await consultarAgendamentos(ctx)
    .where(selecao)
    .orderBy(ordenar(coluna), ordenar(agendamento.id))
    .limit(filtros.pageSize)
    .offset((filtros.page - 1) * filtros.pageSize);
  const total = await ctx.db.$count(
    consultarAgendamentos(ctx).where(selecao).as("agendamentos_filtrados"),
  );
  return {
    itens: itens.map((item) => ({
      ...item,
      podeManipularAtendimento: manipulaveis.has(item.registro.agendaId),
    })),
    total,
    page: filtros.page,
    pageSize: filtros.pageSize,
  };
}

export async function lerDetalheAgendamento(ctx: Contexto, id: bigint) {
  const escritorioId = BigInt(ctx.escritorioId);
  const acessiveis = await agendasAcessiveis(ctx);
  const ids = acessiveis.map((item) => item.agenda.id);
  const [item] = await consultarAgendamentos(ctx).where(
    and(
      eq(agendamento.escritorioId, escritorioId),
      eq(agendamento.id, id),
      isNull(agendamento.excluidoEm),
      or(
        inArray(agendamento.agendaId, ids),
        exists(
          ctx.db
            .select({ id: convidado.id })
            .from(convidado)
            .where(
              and(
                eq(convidado.escritorioId, escritorioId),
                eq(convidado.agendamentoId, agendamento.id),
                inArray(convidado.agendaId, ids),
              ),
            ),
        ),
      ),
    ),
  );
  if (!item) agendaAusente();
  const [historico, procedimentos, convidados, ficha, cadastro, procedimentosHistoricos] =
    await Promise.all([
      ctx.db
        .select({
          data: estadoAgendamento.atribuidoEm,
          evento: estadoAgendamento.evento,
          observacao: estadoAgendamento.observacao,
          estado: estadoAgenda.nome,
          usuario: usuario.nome,
        })
        .from(estadoAgendamento)
        .innerJoin(
          estadoAgenda,
          and(
            eq(estadoAgenda.escritorioId, escritorioId),
            eq(estadoAgenda.id, estadoAgendamento.estadoAgendaId),
          ),
        )
        .leftJoin(usuario, eq(usuario.id, estadoAgendamento.usuarioId))
        .where(
          and(
            eq(estadoAgendamento.escritorioId, escritorioId),
            eq(estadoAgendamento.agendamentoId, id),
          ),
        )
        .orderBy(
          desc(estadoAgendamento.atribuidoEm),
          desc(estadoAgendamento.id),
        ),
      ctx.db
        .select({
          id: agendamentoProcedimento.id,
          procedimentoId: procedimento.id,
          nome: procedimento.nome,
          quantidade: agendamentoProcedimento.quantidade,
          valor: agendamentoProcedimento.valor,
          total: agendamentoProcedimento.valorTotal,
        })
        .from(agendamentoProcedimento)
        .innerJoin(
          procedimento,
          and(
            eq(procedimento.escritorioId, escritorioId),
            eq(procedimento.id, agendamentoProcedimento.procedimentoId),
          ),
        )
        .where(
          and(
            eq(agendamentoProcedimento.escritorioId, escritorioId),
            eq(agendamentoProcedimento.agendamentoId, id),
          ),
        )
        .orderBy(agendamentoProcedimento.id),
      ctx.db
        .select({ id: convidado.agendaId })
        .from(convidado)
        .where(
          and(
            eq(convidado.escritorioId, escritorioId),
            eq(convidado.agendamentoId, id),
          ),
        )
        .orderBy(convidado.id),
      ctx.db
        .select({ id: agendamentoFinanceiro.id })
        .from(agendamentoFinanceiro)
        .where(
          and(
            eq(agendamentoFinanceiro.escritorioId, escritorioId),
            eq(agendamentoFinanceiro.agendamentoId, id),
            isNull(agendamentoFinanceiro.excluidoEm),
          ),
        )
        .limit(1),
      pendenciasDosClientes(ctx.db, escritorioId, [item.registro.clienteId]),
      ctx.db
        .select({
          id: agendamentoProcedimentoHistorico.id,
          nome: procedimento.nome,
          quantidade: sql<string | null>`${agendamentoProcedimentoHistorico.original}->>'quantidade'`,
          valor: sql<string | null>`${agendamentoProcedimentoHistorico.original}->>'valor'`,
          total: sql<string | null>`${agendamentoProcedimentoHistorico.original}->>'valor_total'`,
        })
        .from(agendamentoProcedimentoHistorico)
        .innerJoin(procedimento, and(
          eq(procedimento.escritorioId, escritorioId),
          eq(procedimento.id, agendamentoProcedimentoHistorico.procedimentoId),
        ))
        .where(and(
          eq(agendamentoProcedimentoHistorico.escritorioId, escritorioId),
          eq(agendamentoProcedimentoHistorico.agendamentoId, id),
        ))
        .orderBy(agendamentoProcedimentoHistorico.id),
    ]);
  return {
    ...item,
    historico,
    procedimentos,
    procedimentosHistoricos,
    convidados: convidados.map(({ id }) => id),
    podeEditarAgenda: ids.includes(item.registro.agendaId),
    podeManipularAtendimento: acessiveis.some(
      (a) =>
        a.agenda.id === item.registro.agendaId && a.podeManipularAtendimento,
    ),
    financeiroGerado: ficha.length > 0,
    pendenciasCadastro: cadastro.get(item.registro.clienteId) ?? [],
  };
}

export async function opcoesDaAgenda(ctx: Contexto, q?: string) {
  const e = BigInt(ctx.escritorioId);
  const db = ctx.db;
  const [agendas, clientes, procedimentos, tipos, estados, especialidades] =
    await Promise.all([
      agendasAcessiveis(ctx),
      q && q.length >= 3
        ? db
            .select({ id: pessoa.id, nome: pessoa.nome })
            .from(pessoa)
            .where(
              and(
                eq(pessoa.escritorioId, e),
                isNull(pessoa.excluidoEm),
                filtroPapelPessoa(db, e, "cliente"),
                or(
                  ilike(pessoa.nomeBusca, busca(textoBusca(q))),
                  ilike(pessoa.nome, busca(q)),
                ),
              ),
            )
            .orderBy(pessoa.nome, pessoa.id)
            .limit(50)
        : [],
      db
        .select({
          id: procedimento.id,
          nome: procedimento.nome,
          valor: sql<string>`coalesce((select ${procedimentoPreco.valor} from ${procedimentoPreco}
        where ${procedimentoPreco.escritorioId} = ${e} and ${procedimentoPreco.procedimentoId} = ${procedimento.id}
        order by ${procedimentoPreco.parceiroId}, ${procedimentoPreco.id} limit 1), 0)`,
        })
        .from(procedimento)
        .where(
          and(
            eq(procedimento.escritorioId, e),
            eq(procedimento.ativo, true),
            isNull(procedimento.excluidoEm),
          ),
        )
        .orderBy(procedimento.nome),
      db
        .select()
        .from(tipoCompromisso)
        .where(
          and(
            eq(tipoCompromisso.escritorioId, e),
            isNull(tipoCompromisso.excluidoEm),
          ),
        )
        .orderBy(tipoCompromisso.nome),
      db
        .select()
        .from(estadoAgenda)
        .where(
          and(
            eq(estadoAgenda.escritorioId, e),
            isNull(estadoAgenda.excluidoEm),
          ),
        )
        .orderBy(estadoAgenda.nome),
      db
        .select({
          id: especialidade.id,
          nome: especialidade.descricao,
          profissionalId: pessoaEspecialidade.pessoaId,
        })
        .from(pessoaEspecialidade)
        .innerJoin(
          especialidade,
          and(
            eq(especialidade.escritorioId, e),
            eq(especialidade.id, pessoaEspecialidade.especialidadeId),
          ),
        )
        .where(
          and(
            eq(pessoaEspecialidade.escritorioId, e),
            isNull(especialidade.excluidoEm),
          ),
        )
        .orderBy(especialidade.descricao),
    ]);
  return { agendas, clientes, procedimentos, tipos, estados, especialidades };
}

export async function lerCalendario(
  ctx: Contexto,
  filtros: Filtro & { inicio: string; fim: string },
) {
  const selecionadas = idsDoFiltro(filtros.agendas);
  const clientes = idsDoFiltro(filtros.clientes);
  const acessiveis = await exigirAgendasAcessiveis(ctx, selecionadas);
  const ids = selecionadas.length
    ? selecionadas
    : acessiveis.map((d) => d.agenda.id);
  const e = BigInt(ctx.escritorioId);
  const inicio = combinarDataHoraSP(filtros.inicio, "00:00");
  const fim = somarDiasEmSP(combinarDataHoraSP(filtros.fim, "00:00"), 1);
  if (fim <= inicio || fim > somarDiasEmSP(inicio, 42))
    throw new ErroNegocio(
      "periodo_invalido",
      "Escolha um período de até 42 dias para o calendário.",
      422,
    );
  const db = ctx.db;
  const historico = compromissoHistorico;
  const [itens, bloqueios, excecoes, compromissos, convidados, compromissosHistoricos, reservasHistoricas, bloqueiosHistoricos] =
    await Promise.all([
      consultarAgendamentos(ctx)
        .where(filtroComum(ctx, ids, filtros, true))
        .orderBy(agendamento.dtInicial, agendamento.id),
      db
        .select()
        .from(bloqueio)
        .where(
          and(
            eq(bloqueio.escritorioId, e),
            inArray(bloqueio.agendaId, ids),
            isNull(bloqueio.excluidoEm),
            lt(bloqueio.dtInicio, fim),
            gt(bloqueio.dtFinal, inicio),
          ),
        ),
      selecionadas.length
        ? db
            .select()
            .from(agendaExcecao)
            .where(
              and(
                eq(agendaExcecao.escritorioId, e),
                inArray(agendaExcecao.agendaId, ids),
                isNull(agendaExcecao.excluidoEm),
                lt(agendaExcecao.dtInicio, fim),
                gt(agendaExcecao.dtFinal, inicio),
              ),
            )
        : [],
      db
        .select({
          registro: compromisso,
          tipo: tipoCompromisso.nome,
          convidados: sql<string[]>`array(
            select ${convidadoCompromisso.agendaId}::text from ${convidadoCompromisso}
            where ${convidadoCompromisso.escritorioId} = ${e}
              and ${convidadoCompromisso.compromissoId} = ${compromisso.id}
              and ${inArray(convidadoCompromisso.agendaId, ids)}
          )`,
        })
        .from(compromisso)
        .innerJoin(
          tipoCompromisso,
          and(
            eq(tipoCompromisso.escritorioId, e),
            eq(tipoCompromisso.id, compromisso.tipoCompromissoId),
          ),
        )
        .where(
          and(
            eq(compromisso.escritorioId, e),
            isNull(compromisso.excluidoEm),
            lt(compromisso.dtInicio, fim),
            gt(compromisso.dtFinal, inicio),
            or(
              inArray(compromisso.agendaId, ids),
              exists(
                db
                  .select({ id: convidadoCompromisso.id })
                  .from(convidadoCompromisso)
                  .where(
                    and(
                      eq(convidadoCompromisso.escritorioId, e),
                      eq(convidadoCompromisso.compromissoId, compromisso.id),
                      inArray(convidadoCompromisso.agendaId, ids),
                    ),
                  ),
              ),
            ),
          ),
        ),
      db
        .select({ id: convidado.agendamentoId, agendaId: convidado.agendaId })
        .from(convidado)
        .innerJoin(
          agendamento,
          and(
            eq(agendamento.escritorioId, e),
            eq(agendamento.id, convidado.agendamentoId),
          ),
        )
        .where(
          and(
            eq(convidado.escritorioId, e),
            inArray(convidado.agendaId, ids),
            isNull(agendamento.excluidoEm),
            lt(agendamento.dtInicial, fim),
            gt(agendamento.dtFinal, inicio),
          ),
        ),
      db
        .select({
          id: historico.id,
          agenda: agenda.nome,
          tipo: tipoCompromisso.nome,
          dtInicio: historico.dtInicio,
          dtFinal: historico.dtFinal,
          observacao: historico.observacao,
        })
        .from(historico)
        .innerJoin(agenda, and(eq(agenda.escritorioId, e), eq(agenda.id, historico.agendaId)))
        .innerJoin(tipoCompromisso, and(
          eq(tipoCompromisso.escritorioId, e),
          eq(tipoCompromisso.id, historico.tipoCompromissoId),
        ))
        .where(and(
          eq(historico.escritorioId, e),
          sql`${historico.dtInicio} >= ${filtros.inicio}::date
            and ${historico.dtInicio} < (${filtros.fim}::date + 1)`,
          or(
            inArray(historico.agendaId, ids),
            sql`exists (
              select from jsonb_array_elements(${historico.convidados}) g
              where ${inArray(sql<bigint>`(g->>'agenda_id')::bigint`, ids)}
            )`,
          ),
        ))
        .orderBy(historico.dtInicio, historico.id),
      db
        .select({
          id: agendamentoHistorico.id,
          agenda: agenda.nome,
          cliente: pessoa.nome,
          estado: estadoAgenda.nome,
          dtInicio: agendamentoHistorico.dtInicial,
          dtFinal: agendamentoHistorico.dtFinal,
          observacao: sql<string | null>`${agendamentoHistorico.original}->>'observacao'`,
        })
        .from(agendamentoHistorico)
        .innerJoin(agenda, and(eq(agenda.escritorioId, e), eq(agenda.id, agendamentoHistorico.agendaId)))
        .innerJoin(pessoa, and(eq(pessoa.escritorioId, e), eq(pessoa.id, agendamentoHistorico.clienteId)))
        .innerJoin(estadoAgenda, and(eq(estadoAgenda.escritorioId, e), eq(estadoAgenda.id, agendamentoHistorico.estadoAgendaId)))
        .where(and(
          eq(agendamentoHistorico.escritorioId, e),
          inArray(agendamentoHistorico.agendaId, ids),
          sql`${agendamentoHistorico.dtInicial} >= ${filtros.inicio}::date
            and ${agendamentoHistorico.dtInicial} < (${filtros.fim}::date + 1)`,
          filtros.clienteId ? eq(agendamentoHistorico.clienteId, BigInt(filtros.clienteId)) : undefined,
          clientes.length ? inArray(agendamentoHistorico.clienteId, clientes) : undefined,
          filtros.profissionalId ? eq(agenda.profissionalId, BigInt(filtros.profissionalId)) : undefined,
          filtros.estadoId ? eq(agendamentoHistorico.estadoAgendaId, BigInt(filtros.estadoId)) : undefined,
          filtros.q ? or(
            ilike(pessoa.nomeBusca, busca(textoBusca(filtros.q))),
            ilike(pessoa.nome, busca(filtros.q)),
          ) : undefined,
          filtros.especialidadeId ? sql`${agendamentoHistorico.original}->>'especialidade_id' = ${filtros.especialidadeId}` : undefined,
          filtros.online === undefined ? undefined : sql`coalesce(upper(btrim(${agendamentoHistorico.original}->>'online')) in ('S', 'T'), false) = ${filtros.online === "true"}`,
          filtros.horaInicio ? sql`${agendamentoHistorico.dtInicial}::time >= ${filtros.horaInicio}::time` : undefined,
          filtros.horaFim ? sql`${agendamentoHistorico.dtFinal}::time <= ${filtros.horaFim}::time` : undefined,
        ))
        .orderBy(agendamentoHistorico.dtInicial, agendamentoHistorico.id),
      db
        .select({
          id: bloqueioHistorico.id,
          agenda: agenda.nome,
          dtInicio: bloqueioHistorico.dtInicio,
          dtFinal: bloqueioHistorico.dtFinal,
          observacao: sql<string | null>`${bloqueioHistorico.original}->>'observacao'`,
        })
        .from(bloqueioHistorico)
        .innerJoin(agenda, and(eq(agenda.escritorioId, e), eq(agenda.id, bloqueioHistorico.agendaId)))
        .where(and(
          eq(bloqueioHistorico.escritorioId, e),
          inArray(bloqueioHistorico.agendaId, ids),
          sql`${bloqueioHistorico.dtInicio} >= ${filtros.inicio}::date
            and ${bloqueioHistorico.dtInicio} < (${filtros.fim}::date + 1)`,
        ))
        .orderBy(bloqueioHistorico.dtInicio, bloqueioHistorico.id),
    ]);
  const clientesAbertos = [
    ...new Set(
      itens
        .filter(
          (item) =>
            !["cancelado", "atendido", "nao_compareceu"].includes(item.estado),
        )
        .map((item) => item.registro.clienteId),
    ),
  ];
  const pendencias = await pendenciasDosClientes(db, e, clientesAbertos);
  const idsAgendamentos = itens.map(({ registro }) => registro.id);
  const procedimentosVisiveis = idsAgendamentos.length ? await db
    .select({ agendamentoId: agendamentoProcedimento.agendamentoId, nome: procedimento.nome })
    .from(agendamentoProcedimento)
    .innerJoin(procedimento, and(eq(procedimento.escritorioId, e), eq(procedimento.id, agendamentoProcedimento.procedimentoId)))
    .where(and(eq(agendamentoProcedimento.escritorioId, e), inArray(agendamentoProcedimento.agendamentoId, idsAgendamentos)))
    .orderBy(agendamentoProcedimento.id) : [];
  const procedimentosPorAgendamento = new Map<bigint, string[]>();
  for (const { agendamentoId, nome } of procedimentosVisiveis) {
    const nomes = procedimentosPorAgendamento.get(agendamentoId);
    if (nomes) nomes.push(nome);
    else procedimentosPorAgendamento.set(agendamentoId, [nome]);
  }
  return {
    itens: itens.map((item) => ({
      ...item,
      procedimentosCalendario: procedimentosPorAgendamento.get(item.registro.id) ?? [],
      cadastroIncompleto:
        Boolean(pendencias.get(item.registro.clienteId)?.length) &&
        !["cancelado", "atendido", "nao_compareceu"].includes(item.estado),
    })),
    bloqueios,
    bloqueiosHistoricos,
    excecoes,
    compromissos,
    compromissosHistoricos,
    reservasHistoricas,
    convidados,
    agendas: acessiveis,
    selecionadas,
  };
}
