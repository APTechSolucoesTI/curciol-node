import {
  agenda,
  agendamento,
  apmailConversa,
  atendimento,
  atendimentoHistorico,
  especialidade,
  estadoAgenda,
  pessoa,
  procedimento,
  tipoAtendimento,
  usuario,
} from "@curciol/db/schema";
import { dataISOEmSP } from "@curciol/shared/datas";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, desc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import {
  agendasAcessiveis,
  listarAgendamentos,
  type FiltroAgenda,
  type FiltroAgendaAtendimento,
} from "../agenda/leitura.service.ts";
import type { Contexto } from "../contexto.ts";
import { temPermissao } from "../autorizacao.ts";
import { filtroConversasApmail } from "../mensageria/apmail.service.ts";
import { filtroPapelPessoa } from "../pessoas/leitura.service.ts";
import {
  exigirPermissaoAtendimento,
  lerFichasLegadas,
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

export async function listarOpcoesAtendimento(ctx: Contexto, busca?: string) {
  exigirPermissaoAtendimento(ctx, "ver");
  const { db } = ctx;
  const e = BigInt(ctx.escritorioId);
  const termo = busca?.trim();
  const curinga = (texto: string) =>
    "%" + texto.replace(/[\\%_]/g, "\\$&") + "%";
  const pessoaAtiva = and(
    eq(pessoa.escritorioId, e),
    isNull(pessoa.excluidoEm),
  );
  const [
    agendas,
    clientes,
    profissionais,
    procedimentos,
    estados,
    especialidades,
    operador,
  ] = await Promise.all([
    agendasAcessiveis(ctx),
    termo && termo.length >= 3
      ? db
          .select({ id: pessoa.id, nome: pessoa.nome })
          .from(pessoa)
          .where(
            and(
              pessoaAtiva,
              filtroPapelPessoa(db, e, "cliente"),
              or(
                ilike(pessoa.nome, curinga(termo)),
                ilike(
                  pessoa.nomeBusca,
                  curinga(
                    termo.normalize("NFD").replace(/\p{Diacritic}/gu, ""),
                  ),
                ),
                ilike(pessoa.email, curinga(termo)),
              ),
            ),
          )
          .orderBy(pessoa.nome, pessoa.id)
          .limit(50)
      : [],
    db
      .select({ id: pessoa.id, nome: pessoa.nome })
      .from(pessoa)
      .where(and(pessoaAtiva, filtroPapelPessoa(db, e, "profissional")))
      .orderBy(pessoa.nome, pessoa.id),
    db
      .select({ id: procedimento.id, nome: procedimento.nome })
      .from(procedimento)
      .where(
        and(
          eq(procedimento.escritorioId, e),
          isNull(procedimento.excluidoEm),
          eq(procedimento.ativo, true),
        ),
      )
      .orderBy(procedimento.nome),
    db
      .select({ id: estadoAgenda.id, nome: estadoAgenda.nome, cor: estadoAgenda.cor })
      .from(estadoAgenda)
      .where(
        and(eq(estadoAgenda.escritorioId, e), isNull(estadoAgenda.excluidoEm)),
      )
      .orderBy(estadoAgenda.nome),
    db
      .select({ id: especialidade.id, nome: especialidade.descricao })
      .from(especialidade)
      .where(
        and(
          eq(especialidade.escritorioId, e),
          isNull(especialidade.excluidoEm),
        ),
      )
      .orderBy(especialidade.descricao),
    db
      .select({ pessoaId: usuario.pessoaId })
      .from(usuario)
      .where(eq(usuario.id, BigInt(ctx.usuario.id))),
  ]);
  return {
    agendas: agendas.map(({ agenda }) => ({
      id: agenda.id,
      nome: agenda.nome,
      cor: agenda.cor,
    })),
    clientes,
    profissionais,
    procedimentos,
    estados,
    especialidades,
    profissionalPadraoId:
      profissionais.find((p) => p.id === operador[0]?.pessoaId)?.id ?? null,
  };
}

export async function listarHistoricoCliente(
  ctx: Contexto,
  clienteId: bigint,
  { page, pageSize }: { page: number; pageSize: number } = {
    page: 1,
    pageSize: 20,
  },
) {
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
  const ids = (await agendasAcessiveis(ctx))
    .filter((item) => item.podeManipularAtendimento)
    .map((item) => item.agenda.id);
  const podeAbrir = sql<boolean>`(${atendimento.agendamentoId} is null or coalesce(${inArray(agenda.id, ids)}, false))`;
  const historico = sql<string | null>`case when ${podeAbrir} then (
    select ${atendimentoHistorico.historico} from ${atendimentoHistorico}
    where ${atendimentoHistorico.escritorioId} = ${escritorioId}
      and ${atendimentoHistorico.atendimentoId} = ${atendimento.id}
    order by ${atendimentoHistorico.data}, ${atendimentoHistorico.id} limit 1
  ) end`;
  const filtro = and(
    eq(atendimento.escritorioId, escritorioId),
    eq(atendimento.clienteId, clienteId),
  );
  const atendimentos = db
    .select({
      id: atendimento.id,
      tipo: sql<string>`${tipoAtendimento.codigo}::text`.as("tipo"),
      inicio: atendimento.dtInicio,
      fim: atendimento.dtFinal,
      profissional: sql<string>`${pessoa.nome}`.as("profissional"),
      agendamentoId: atendimento.agendamentoId,
      agenda: sql<string | null>`${agenda.nome}`.as("agenda"),
      especialidade: sql<string | null>`${especialidade.descricao}`.as("especialidade"),
      estado: sql<string | null>`${estadoAgenda.nome}`.as("estado"),
      podeAbrir: podeAbrir.as("pode_abrir"),
      primeiroHistorico: historico.as("primeiro_historico"),
      assunto: sql<string | null>`null::text`.as("assunto"),
      emails: sql<number | null>`null::integer`.as("emails"),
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
    .where(filtro);
  const conversas = db.select({
    id: apmailConversa.id,
    tipo: sql<string>`'APMAIL'::text`.as("tipo"),
    inicio: apmailConversa.inicioEm,
    fim: apmailConversa.fimEm,
    profissional: sql<string>`coalesce(${apmailConversa.responsavelNome}, '')`.as("profissional"),
    agendamentoId: sql<bigint | null>`null::bigint`.as("agendamento_id"),
    agenda: apmailConversa.caixaNome,
    especialidade: sql<string | null>`null::text`.as("especialidade"),
    estado: apmailConversa.situacao,
    podeAbrir: sql<boolean>`true`.as("pode_abrir"),
    primeiroHistorico: sql<string | null>`null::text`.as("primeiro_historico"),
    assunto: apmailConversa.assunto,
    emails: apmailConversa.qtdMensagens,
  }).from(apmailConversa).where(
    temPermissao(ctx, "pessoas.clientes:ver")
      ? await filtroConversasApmail({ db, escritorioId, usuarioId: BigInt(ctx.usuario.id), pessoaId: clienteId })
      : sql`false`,
  ).orderBy(sql`${apmailConversa.inicioEm} desc nulls last`, desc(apmailConversa.id)).limit(500);
  const historicoCliente = atendimentos.unionAll(conversas).as("historico_cliente");
  const [itens, [contagem], fichasLegadas] = await Promise.all([
    db.select().from(historicoCliente)
      .orderBy(sql`${historicoCliente.inicio} desc nulls last`, desc(historicoCliente.id), historicoCliente.tipo)
      .limit(pageSize).offset((page - 1) * pageSize),
    db.select({ total: sql<number>`count(*)`.mapWith(Number) }).from(historicoCliente),
    lerFichasLegadas(ctx, clienteId, null),
  ]);
  return { itens, total: contagem.total, page, pageSize, fichasLegadas };
}
