import {
  andamento,
  area,
  assunto,
  comarca,
  contraparte,
  contrato,
  contratoPessoa,
  contratoProcesso,
  envolvimento,
  foro,
  jornal,
  orgao,
  pessoa,
  processo,
  processoPublicacoes,
  processoPublicacoesHistorico,
  processoVinculo,
  processoVinculoHistorico,
  publicacao,
  publicacaoEtapa,
  publicacaoMovimentacao,
  publicacaoProfissional,
  requisicaoPagamento,
  requisicaoPagamentoCliente,
  requisicaoPagamentoEtapa2,
  statusProcessual,
  tarefa,
  statusRequisicaoPagamento,
  tipoAndamento,
  tipoProcesso,
  tiposRequisicaoPagamento,
  tribunal,
  vara,
} from "@curciol/db/schema";
import { dataISOEmSP, somarDiasEmSP } from "@curciol/shared/datas";
import { ErroNegocio } from "@curciol/shared/erros";
import type {
  listaProcessosSchema,
  listaPublicacoesSchema,
  listaRequisicoesSchema,
} from "@curciol/shared/processos";
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  or,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { z } from "zod";
import type { Contexto } from "../contexto.ts";
import { contemTexto as coincide } from "../busca-textual.ts";
import { existeTarefaDaPublicacao } from "../tarefas/tarefa-publicacao.ts";
import { registrarAuditoria } from "../auditoria.ts";
import { temPermissao } from "../autorizacao.ts";
import { visibilidadeContrato } from "../contratos/dados-contrato.ts";
import { pagamentoElegivel } from "../levantamentos/levantamento-contexto.ts";
import {
  autorProcessual,
  lerProcesso,
  transacaoProcessual,
} from "./dados-processo.ts";
import { visibilidadeDoProcesso } from "./familia.service.ts";
import { estadoProcesso } from "./pre-processo.service.ts";
import {
  contarPublicacoes,
  statusPublicacao,
} from "./publicacao-acoes.service.ts";
import { lerPublicacao } from "./publicacao-vinculo.service.ts";
import {
  lerRequisicao,
  type DependenciasRequisicao,
} from "./requisicao-dados.ts";
import { listarPagamentos } from "./requisicao-pagamentos.ts";
import { motivoDaQuitacao } from "./requisicao-quitacao.ts";

export async function nomesDePessoas(ctx: Contexto, ids: bigint[]) {
  if (!ids.length) return [];
  return ctx.db
    .select({ id: pessoa.id, nome: pessoa.nome })
    .from(pessoa)
    .where(
      and(
        eq(pessoa.escritorioId, BigInt(ctx.escritorioId)),
        inArray(pessoa.id, ids),
        isNull(pessoa.excluidoEm),
      ),
    )
    .orderBy(asc(pessoa.nome), asc(pessoa.id));
}

function id(valor?: string) {
  return valor ? BigInt(valor) : undefined;
}

export async function listarProcessos(
  ctx: Contexto,
  entrada: z.output<typeof listaProcessosSchema>,
) {
  const esc = BigInt(ctx.escritorioId);
  const { page, pageSize, q, situacao, tipo, status, responsavel } = entrada;
  const areaId = id(entrada.area);
  const assuntoId = id(entrada.assunto);
  const contraparteId = id(entrada.contraparte);
  const tipoId = id(tipo);
  const statusId = id(status);
  const responsavelId = id(responsavel);
  const polo = alias(processoVinculo, "polo");
  const incidente = alias(processoVinculo, "incidente");
  const nomesClientes = !temPermissao(ctx, "contratos:ver")
    ? sql<null>`null::text`
    : sql<string | null>`(
    select string_agg(distinct ${pessoa.nome}, ', ' order by ${pessoa.nome})
    from ${contratoProcesso}
    join ${contrato} on ${contrato.escritorioId} = ${esc}
      and ${contrato.id} = ${contratoProcesso.contratoId}
    join ${contratoPessoa} on ${contratoPessoa.escritorioId} = ${esc}
      and ${contratoPessoa.contratoId} = ${contratoProcesso.contratoId}
    join ${pessoa} on ${pessoa.escritorioId} = ${esc} and ${pessoa.id} = ${contratoPessoa.clienteId}
    where ${contratoProcesso.escritorioId} = ${esc} and ${contratoProcesso.processoId} = ${processo.id}
      and ${visibilidadeContrato(ctx.db, ctx) ?? sql`true`}
  )`;
  const nomesContrapartes = sql<string | null>`(
    select string_agg(${pessoa.nome}, ', ' order by ${pessoa.nome})
    from ${contraparte}
    join ${pessoa} on ${pessoa.escritorioId} = ${esc} and ${pessoa.id} = ${contraparte.pessoaId}
    where ${contraparte.escritorioId} = ${esc} and ${contraparte.processoId} = ${processo.id}
  )`;
  const identificacao = sql<string>`concat_ws(' ', ${processo.numeroCnjNumero}, ${processo.numeroOutro}, ${processo.descricaoPreProcesso})`;
  const filtro = and(
    eq(processo.escritorioId, esc),
    tipoId ? eq(processo.tipoProcessoId, tipoId) : undefined,
    areaId ? eq(processo.areaId, areaId) : undefined,
    assuntoId ? eq(processo.assuntoId, assuntoId) : undefined,
    statusId ? eq(processo.statusProcessualId, statusId) : undefined,
    responsavelId ? eq(processo.responsavelId, responsavelId) : undefined,
    entrada.tipos
      ? inArray(processo.tipoProcessoId, entrada.tipos.map(BigInt))
      : undefined,
    entrada.areas
      ? inArray(processo.areaId, entrada.areas.map(BigInt))
      : undefined,
    entrada.assuntos
      ? inArray(processo.assuntoId, entrada.assuntos.map(BigInt))
      : undefined,
    entrada.statusIds
      ? inArray(processo.statusProcessualId, entrada.statusIds.map(BigInt))
      : undefined,
    entrada.responsaveis
      ? inArray(processo.responsavelId, entrada.responsaveis.map(BigInt))
      : undefined,
    situacao ? eq(processo.preProcesso, situacao === "pre") : undefined,
    contraparteId || entrada.partesContrarias
      ? exists(
          ctx.db
            .select({ id: contraparte.id })
            .from(contraparte)
            .where(
              and(
                eq(contraparte.escritorioId, esc),
                eq(contraparte.processoId, processo.id),
                contraparteId
                  ? eq(contraparte.pessoaId, contraparteId)
                  : undefined,
                entrada.partesContrarias
                  ? inArray(
                      contraparte.pessoaId,
                      entrada.partesContrarias.map(BigInt),
                    )
                  : undefined,
              ),
            ),
        )
      : undefined,
    q
      ? or(
          coincide(identificacao, q),
          coincide(nomesClientes, q),
          coincide(nomesContrapartes, q),
        )
      : undefined,
    entrada.numero ? coincide(identificacao, entrada.numero) : undefined,
    entrada.clientes ? coincide(nomesClientes, entrada.clientes) : undefined,
  );
  const colunas = {
    numero: sql`coalesce(${processo.numeroCnjNumero}, ${processo.numeroOutro}, ${processo.descricaoPreProcesso})`,
    tipo: tipoProcesso.nome,
    status: statusProcessual.nome,
    area: area.nome,
    assunto: assunto.nome,
    responsavel: pessoa.nome,
    situacao: processo.preProcesso,
    clientes: nomesClientes,
    contrapartes: nomesContrapartes,
  } as const;
  const sort = entrada.dir === "desc" ? desc : asc;
  const [{ total }] = await ctx.db
    .select({ total: count() })
    .from(processo)
    .where(filtro);
  const itens = await ctx.db
    .select({
      id: processo.id,
      numero: processo.numeroCnjNumero,
      numeroOutro: processo.numeroOutro,
      descricaoPreProcesso: processo.descricaoPreProcesso,
      preProcesso: processo.preProcesso,
      dataConversao: processo.dataConversao,
      tipo: tipoProcesso.nome,
      area: area.nome,
      assunto: assunto.nome,
      clientes: nomesClientes,
      contrapartes: nomesContrapartes,
      responsavel: pessoa.nome,
      status: statusProcessual.nome,
      principal: sql<boolean>`not ${exists(
        ctx.db
          .select({ id: polo.id })
          .from(polo)
          .where(
            and(
              eq(polo.escritorioId, esc),
              eq(polo.processoIncidenteId, processo.id),
            ),
          ),
      )}`.mapWith(Boolean),
      temIncidentes: sql<boolean>`${exists(
        ctx.db
          .select({ id: incidente.id })
          .from(incidente)
          .where(
            and(
              eq(incidente.escritorioId, esc),
              eq(incidente.processoPrincipalId, processo.id),
            ),
          ),
      )}`.mapWith(Boolean),
    })
    .from(processo)
    .innerJoin(
      tipoProcesso,
      and(
        eq(tipoProcesso.escritorioId, esc),
        eq(tipoProcesso.id, processo.tipoProcessoId),
      ),
    )
    .leftJoin(
      area,
      and(eq(area.escritorioId, esc), eq(area.id, processo.areaId)),
    )
    .leftJoin(
      assunto,
      and(eq(assunto.escritorioId, esc), eq(assunto.id, processo.assuntoId)),
    )
    .leftJoin(
      pessoa,
      and(eq(pessoa.escritorioId, esc), eq(pessoa.id, processo.responsavelId)),
    )
    .leftJoin(
      statusProcessual,
      and(
        eq(statusProcessual.escritorioId, esc),
        eq(statusProcessual.id, processo.statusProcessualId),
      ),
    )
    .where(filtro)
    .orderBy(
      entrada.sort ? sort(colunas[entrada.sort]) : desc(processo.preProcesso),
      asc(processo.numeroCnjNumero),
      asc(processo.id),
    )
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  return {
    itens: itens.map((item) => ({ ...item, situacao: estadoProcesso(item) })),
    total,
    page,
    pageSize,
  };
}

export async function detalharProcesso(
  ctx: Contexto,
  idProcesso: bigint,
  incluirPublicacoes = false,
) {
  const esc = BigInt(ctx.escritorioId);
  const registro = await lerProcesso(ctx.db, esc, idProcesso);
  const [dados] = await ctx.db
    .select({
      tipo: { codigo: tipoProcesso.codigo, nome: tipoProcesso.nome },
      local: {
        tribunal: tribunal.nome,
        foro: foro.nome,
        comarca: comarca.nome,
        vara: vara.nome,
        orgao: orgao.nome,
      },
      classificacao: {
        area: area.nome,
        assunto: assunto.nome,
        responsavel: pessoa.nome,
        envolvimento: envolvimento.nome,
        status: statusProcessual.nome,
      },
    })
    .from(processo)
    .innerJoin(
      tipoProcesso,
      and(
        eq(tipoProcesso.escritorioId, esc),
        eq(tipoProcesso.id, processo.tipoProcessoId),
      ),
    )
    .leftJoin(tribunal, eq(tribunal.id, processo.tribunalId))
    .leftJoin(foro, eq(foro.id, processo.foroId))
    .leftJoin(comarca, eq(comarca.id, processo.comarcaId))
    .leftJoin(vara, eq(vara.id, processo.varaId))
    .leftJoin(orgao, eq(orgao.id, processo.orgaoId))
    .leftJoin(
      area,
      and(eq(area.escritorioId, esc), eq(area.id, processo.areaId)),
    )
    .leftJoin(
      assunto,
      and(eq(assunto.escritorioId, esc), eq(assunto.id, processo.assuntoId)),
    )
    .leftJoin(
      pessoa,
      and(eq(pessoa.escritorioId, esc), eq(pessoa.id, processo.responsavelId)),
    )
    .leftJoin(
      envolvimento,
      and(
        eq(envolvimento.escritorioId, esc),
        eq(envolvimento.id, processo.envolvimentoId),
      ),
    )
    .leftJoin(
      statusProcessual,
      and(
        eq(statusProcessual.escritorioId, esc),
        eq(statusProcessual.id, processo.statusProcessualId),
      ),
    )
    .where(and(eq(processo.escritorioId, esc), eq(processo.id, idProcesso)));
  const pais = alias(processo, "pais");
  const filhos = alias(processo, "filhos");
  const vinculosDaFicha = (
    tabela: typeof processoVinculo | typeof processoVinculoHistorico,
    historico: boolean,
  ) =>
    ctx.db
      .select({
        id: tabela.id,
        principalId: pais.id,
        principal: pais.numeroCnjNumero,
        incidenteId: filhos.id,
        incidente: filhos.numeroCnjNumero,
        historico: sql<boolean>`${historico}::boolean`.as("historico"),
      })
      .from(tabela)
      .innerJoin(
        pais,
        and(eq(pais.escritorioId, esc), eq(pais.id, tabela.processoPrincipalId)),
      )
      .innerJoin(
        filhos,
        and(
          eq(filhos.escritorioId, esc),
          eq(filhos.id, tabela.processoIncidenteId),
        ),
      )
      .where(
        and(
          eq(tabela.escritorioId, esc),
          or(eq(pais.id, idProcesso), eq(filhos.id, idProcesso)),
        ),
      );
  const historico = processoPublicacoesHistorico;
  const [vinculos, contrapartes, linha, visibilidade, publicacoes, eventosHistoricos] =
    await Promise.all([
      vinculosDaFicha(processoVinculo, false).unionAll(
        vinculosDaFicha(processoVinculoHistorico, true),
      ),
      ctx.db
        .select({ id: pessoa.id, nome: pessoa.nome })
        .from(contraparte)
        .innerJoin(
          pessoa,
          and(
            eq(pessoa.escritorioId, esc),
            eq(pessoa.id, contraparte.pessoaId),
          ),
        )
        .where(
          and(
            eq(contraparte.escritorioId, esc),
            eq(contraparte.processoId, idProcesso),
          ),
        ),
      ctx.db
        .select({
          id: andamento.id,
          titulo: andamento.titulo,
          texto: andamento.texto,
          data: andamento.dataAndamento,
          tipo: tipoAndamento.nome,
          tipoAndamentoId: andamento.tipoAndamentoId,
          publicacaoEtapaId: andamento.publicacaoEtapaId,
          etapaVerificada: andamento.etapaVerificada,
        })
        .from(andamento)
        .innerJoin(
          tipoAndamento,
          and(
            eq(tipoAndamento.escritorioId, esc),
            eq(tipoAndamento.id, andamento.tipoAndamentoId),
          ),
        )
        .where(
          and(
            eq(andamento.escritorioId, esc),
            eq(andamento.processoId, idProcesso),
          ),
        )
        .orderBy(desc(andamento.dataAndamento), desc(andamento.id))
        .limit(100),
      visibilidadeDoProcesso(ctx, idProcesso),
      incluirPublicacoes
        ? ctx.db
            .select({
              id: publicacao.id,
              titulo: publicacao.titulo,
              data: publicacao.dataDisponibilizacao,
              prazo: publicacao.prazo,
              complemento: processoPublicacoes.complemento,
            })
            .from(publicacao)
            .leftJoin(
              processoPublicacoes,
              and(
                eq(processoPublicacoes.escritorioId, esc),
                eq(processoPublicacoes.processoId, idProcesso),
                eq(processoPublicacoes.publicacaoId, publicacao.id),
              ),
            )
            .where(
              and(
                eq(publicacao.escritorioId, esc),
                eq(publicacao.processoId, idProcesso),
              ),
            )
            .orderBy(
              sql`${publicacao.dataDisponibilizacao} desc nulls last`,
              desc(publicacao.id),
            )
            .limit(100)
        : [],
      ctx.db
        .select({
          id: historico.id,
          publicacaoId: historico.publicacaoId,
          andamentoId: historico.andamentoId,
          titulo: sql<string | null>`coalesce(${publicacao.titulo}, ${andamento.titulo})`,
          etapa: publicacaoEtapa.etapaNome,
          data: historico.dateLog,
          complemento: historico.complemento,
        })
        .from(historico)
        .innerJoin(publicacaoEtapa, and(
          eq(publicacaoEtapa.escritorioId, esc),
          eq(publicacaoEtapa.id, historico.publicacaoEtapaId),
        ))
        .leftJoin(andamento, and(
          eq(andamento.escritorioId, esc),
          eq(andamento.id, historico.andamentoId),
        ))
        .leftJoin(publicacao, and(
          eq(publicacao.escritorioId, esc),
          eq(publicacao.id, historico.publicacaoId),
        ))
        .where(and(
          eq(historico.escritorioId, esc),
          eq(historico.processoId, idProcesso),
          incluirPublicacoes ? undefined : isNotNull(historico.andamentoId),
        ))
        .orderBy(sql`${historico.dateLog} desc nulls last`, desc(historico.id)),
    ]);
  return {
    registro,
    ...dados,
    vinculos,
    contrapartes,
    andamentos: linha,
    visibilidade,
    publicacoes,
    eventosHistoricos,
  };
}

export async function listarPublicacoes(
  ctx: Contexto,
  entrada: z.output<typeof listaPublicacoesSchema>,
) {
  const esc = BigInt(ctx.escritorioId);
  const hoje = dataISOEmSP(ctx.agora);
  const fim = dataISOEmSP(somarDiasEmSP(hoje, 5));
  const aberto = isNull(publicacao.dataEntrega);
  const comTarefa = existeTarefaDaPublicacao(ctx.db, esc, publicacao.id);
  const tratamentos = {
    "nao-tratado": and(
      aberto,
      isNull(publicacao.prazo),
      eq(publicacao.confirmaPrazo, false),
      sql`not ${comTarefa}`,
    ),
    adicionar: and(aberto, isNotNull(publicacao.prazo), sql`not ${comTarefa}`),
    andamento: and(aberto, comTarefa),
    expirados: and(aberto, lt(publicacao.prazo, hoje)),
    "a-expirar": and(
      aberto,
      gte(publicacao.prazo, hoje),
      lte(publicacao.prazo, fim),
    ),
  };
  const { cursor, pageSize, q, tratamento, de, ate } = entrada;
  const situacao = sql`case
    when ${publicacao.dataEntrega} is not null then 'concluida'
    when ${comTarefa} then 'andamento'
    when ${publicacao.prazo} is not null then 'adicionar'
    when ${publicacao.confirmaPrazo} then 'sem-prazo'
    else 'nao-tratado' end`;
  const ordem = entrada.dir === "desc" ? sql`desc` : sql`asc`;
  const colunas = {
    numero: publicacao.numeroProcesso,
    titulo: publicacao.titulo,
    data: publicacao.dataDisponibilizacao,
    prazo: publicacao.prazo,
    etapa: publicacaoEtapa.etapaNome,
    jornal: jornal.nome,
    responsavel: pessoa.nome,
    status: situacao,
  };
  const limiteCursor =
    entrada.sort || !cursor
      ? undefined
      : cursor.data === null
        ? and(
            isNull(publicacao.dataDisponibilizacao),
            lt(publicacao.id, cursor.id),
          )
        : or(
            lt(publicacao.dataDisponibilizacao, cursor.data),
            and(
              eq(publicacao.dataDisponibilizacao, cursor.data),
              lt(publicacao.id, cursor.id),
            ),
            isNull(publicacao.dataDisponibilizacao),
          );
  const filtros = and(
    eq(publicacao.escritorioId, esc),
    q
      ? coincide(
          sql`concat_ws(' ', ${publicacao.numeroProcesso}, ${publicacao.numeroProcessoPrincipal}, ${publicacao.titulo}, ${pessoa.nome})`,
          q,
        )
      : undefined,
    tratamento ? tratamentos[tratamento] : undefined,
    de ? gte(publicacao.dataDisponibilizacao, de) : undefined,
    ate ? lte(publicacao.dataDisponibilizacao, ate) : undefined,
    entrada.etapa
      ? eq(publicacao.publicacaoEtapaId, BigInt(entrada.etapa))
      : undefined,
    entrada.jornal
      ? eq(publicacao.jornalId, BigInt(entrada.jornal))
      : undefined,
    entrada.numero
      ? coincide(publicacao.numeroProcesso, entrada.numero)
      : undefined,
    entrada.titulo ? coincide(publicacao.titulo, entrada.titulo) : undefined,
    entrada.responsavel
      ? coincide(pessoa.nome, entrada.responsavel)
      : undefined,
    entrada.etapas
      ? inArray(publicacao.publicacaoEtapaId, entrada.etapas.map(BigInt))
      : undefined,
    entrada.jornais
      ? inArray(publicacao.jornalId, entrada.jornais.map(BigInt))
      : undefined,
    entrada.situacoes ? inArray(situacao, entrada.situacoes) : undefined,
    entrada.prazoDe ? gte(publicacao.prazo, entrada.prazoDe) : undefined,
    entrada.prazoAte ? lte(publicacao.prazo, entrada.prazoAte) : undefined,
  );
  const itens = await ctx.db
    .select({
      id: publicacao.id,
      numero: publicacao.numeroProcesso,
      processoId: publicacao.processoId,
      titulo: publicacao.titulo,
      data: publicacao.dataDisponibilizacao,
      prazo: publicacao.prazo,
      dataEntrega: publicacao.dataEntrega,
      confirmaPrazo: publicacao.confirmaPrazo,
      possuiTarefa: comTarefa,
      etapaVerificada: publicacao.etapaVerificada,
      numeroArquivo: publicacao.numeroArquivo,
      numeroPublicacao: publicacao.numeroPublicacao,
      jornal: jornal.nome,
      etapa: publicacaoEtapa.etapaNome,
      etapaCor: publicacaoEtapa.cor,
      responsavel: pessoa.nome,
    })
    .from(publicacao)
    .leftJoin(
      jornal,
      and(eq(jornal.escritorioId, esc), eq(jornal.id, publicacao.jornalId)),
    )
    .leftJoin(
      publicacaoEtapa,
      and(
        eq(publicacaoEtapa.escritorioId, esc),
        eq(publicacaoEtapa.id, publicacao.publicacaoEtapaId),
      ),
    )
    .leftJoin(
      processo,
      and(
        eq(processo.escritorioId, esc),
        eq(processo.id, publicacao.processoId),
      ),
    )
    .leftJoin(
      pessoa,
      and(eq(pessoa.escritorioId, esc), eq(pessoa.id, processo.responsavelId)),
    )
    .where(and(filtros, limiteCursor))
    .orderBy(
      entrada.sort
        ? sql`${colunas[entrada.sort]} ${ordem} nulls last`
        : sql`${publicacao.dataDisponibilizacao} desc nulls last`,
      desc(publicacao.id),
    )
    .limit(pageSize + 1)
    .offset(entrada.sort ? ((entrada.page ?? 1) - 1) * pageSize : 0);
  const [{ total }] = await ctx.db
    .select({ total: count() })
    .from(publicacao)
    .leftJoin(
      processo,
      and(
        eq(processo.escritorioId, esc),
        eq(processo.id, publicacao.processoId),
      ),
    )
    .leftJoin(
      pessoa,
      and(eq(pessoa.escritorioId, esc), eq(pessoa.id, processo.responsavelId)),
    )
    .where(filtros);
  const pagina = itens.slice(0, pageSize);
  const ultimo = pagina.at(-1);
  return {
    itens: pagina.map((item) => ({
      ...item,
      ...statusPublicacao(item, hoje, item.possuiTarefa ? 1 : 0),
    })),
    proximo:
      itens.length > pageSize && ultimo
        ? (ultimo.data ?? "n") + ":" + ultimo.id
        : null,
    total,
    contadores: await contarPublicacoes(ctx),
  };
}

export async function detalharPublicacao(ctx: Contexto, idPublicacao: bigint) {
  const esc = BigInt(ctx.escritorioId);
  return ctx.db.transaction(async (tx) => {
    const registro = await lerPublicacao(tx, esc, idPublicacao);
    const [evento] = await tx
      .select({
        id: processoPublicacoes.id,
        complemento: processoPublicacoes.complemento,
      })
      .from(processoPublicacoes)
      .where(
        and(
          eq(processoPublicacoes.escritorioId, esc),
          eq(processoPublicacoes.publicacaoId, idPublicacao),
        ),
      );
    const [vinculo] = registro.processoId
      ? await tx
          .select({ id: processoVinculo.processoPrincipalId })
          .from(processoVinculo)
          .where(
            and(
              eq(processoVinculo.escritorioId, esc),
              eq(processoVinculo.processoIncidenteId, registro.processoId),
            ),
          )
      : [];
    const profissionais = await tx
      .select({
        id: pessoa.id,
        nome: pessoa.nome,
        codigo: publicacaoProfissional.codigoRelacionamento,
      })
      .from(publicacaoProfissional)
      .innerJoin(
        pessoa,
        and(
          eq(pessoa.escritorioId, esc),
          eq(pessoa.id, publicacaoProfissional.profissionalId),
        ),
      )
      .where(
        and(
          eq(publicacaoProfissional.escritorioId, esc),
          eq(publicacaoProfissional.publicacaoId, idPublicacao),
        ),
      );
    const movimentacoes = await tx
      .select()
      .from(publicacaoMovimentacao)
      .where(
        and(
          eq(publicacaoMovimentacao.escritorioId, esc),
          eq(publicacaoMovimentacao.publicacaoId, idPublicacao),
        ),
      )
      .orderBy(
        desc(publicacaoMovimentacao.criadoEm),
        desc(publicacaoMovimentacao.id),
      )
      .limit(100);
    const [tarefaVinculada] = await tx.select({ id: tarefa.id }).from(tarefa)
      .where(and(eq(tarefa.escritorioId, esc), eq(tarefa.publicacaoId, idPublicacao), isNull(tarefa.excluidoEm))).limit(1);
    return {
      registro,
      evento,
      possuiTarefa: !!tarefaVinculada,
      principalId: vinculo?.id ?? null,
      profissionais,
      movimentacoes,
    };
  });
}

export function salvarComplemento(
  ctx: Contexto,
  idPublicacao: bigint,
  complemento: string | null,
) {
  return transacaoProcessual(ctx, async (tx, esc) => {
    await lerPublicacao(tx, esc, idPublicacao);
    const filtro = and(
      eq(processoPublicacoes.escritorioId, esc),
      eq(processoPublicacoes.publicacaoId, idPublicacao),
    );
    const [antes] = await tx.select().from(processoPublicacoes).where(filtro);
    if (!antes)
      throw new ErroNegocio(
        "evento_nao_encontrado",
        "Evento da publicação não encontrado.",
        404,
      );
    const [depois] = await tx
      .update(processoPublicacoes)
      .set({
        complemento,
        atualizadoEm: ctx.agora,
        atualizadoPor: autorProcessual(ctx),
      })
      .where(filtro)
      .returning();
    await registrarAuditoria(tx, ctx, {
      entidade: "processo_publicacoes",
      entidadeId: depois.id,
      acao: "alterar",
      antes,
      depois,
    });
    return depois;
  });
}

export async function listarRequisicoes(
  ctx: Contexto,
  entrada: z.output<typeof listaRequisicoesSchema>,
) {
  const esc = BigInt(ctx.escritorioId);
  const { page, pageSize, q, processoId, tipoId, statusId } = entrada;
  const devedor = alias(pessoa, "devedor");
  const filtro = and(
    eq(requisicaoPagamentoCliente.escritorioId, esc),
    processoId
      ? eq(requisicaoPagamento.processoId, BigInt(processoId))
      : undefined,
    tipoId
      ? eq(requisicaoPagamento.tiposRequisicaoPagamentoId, BigInt(tipoId))
      : undefined,
    statusId
      ? eq(
          requisicaoPagamentoCliente.statusRequisicaoPagamentoId,
          BigInt(statusId),
        )
      : undefined,
    entrada.tipos ? inArray(requisicaoPagamento.tiposRequisicaoPagamentoId, entrada.tipos.map(BigInt)) : undefined,
    entrada.estados ? inArray(requisicaoPagamentoCliente.statusRequisicaoPagamentoId, entrada.estados.map(BigInt)) : undefined,
    entrada.numero ? coincide(processo.numeroCnjNumero, entrada.numero) : undefined,
    entrada.cliente ? coincide(pessoa.nome, entrada.cliente) : undefined,
    entrada.devedor ? coincide(devedor.nome, entrada.devedor) : undefined,
    entrada.dataDe ? gte(requisicaoPagamentoCliente.dataBase, entrada.dataDe) : undefined,
    entrada.dataAte ? lte(requisicaoPagamentoCliente.dataBase, entrada.dataAte) : undefined,
    entrada.valor ? eq(requisicaoPagamentoCliente.valor, entrada.valor) : undefined,
    q
      ? coincide(
          sql`concat_ws(' ', ${processo.numeroCnjNumero}, ${pessoa.nome}, ${devedor.nome})`,
          q,
        )
      : undefined,
  );
  const vinculos = ctx.db
    .select({
      id: requisicaoPagamentoCliente.id,
      requisicaoId: sql<bigint>`${requisicaoPagamento.id}`
        .mapWith(requisicaoPagamento.id)
        .as("requisicao_id"),
      numero: processo.numeroCnjNumero,
      cliente: sql<string>`${pessoa.nome}`.as("cliente"),
      devedor: sql<string>`${devedor.nome}`.as("devedor"),
      tipo: sql<string>`${tiposRequisicaoPagamento.nome}`.as("tipo"),
      status: sql<string>`${statusRequisicaoPagamento.nome}`.as("status"),
      statusCor: statusRequisicaoPagamento.cor,
      historica: requisicaoPagamento.historica,
      dataBase: requisicaoPagamentoCliente.dataBase,
      valor: requisicaoPagamentoCliente.valor,
    })
    .from(requisicaoPagamentoCliente)
    .innerJoin(
      requisicaoPagamento,
      and(
        eq(requisicaoPagamento.escritorioId, esc),
        eq(
          requisicaoPagamento.id,
          requisicaoPagamentoCliente.requisicaoPagamentoId,
        ),
      ),
    )
    .innerJoin(
      processo,
      and(
        eq(processo.escritorioId, esc),
        eq(processo.id, requisicaoPagamento.processoId),
      ),
    )
    .innerJoin(
      pessoa,
      and(
        eq(pessoa.escritorioId, esc),
        eq(pessoa.id, requisicaoPagamentoCliente.pessoaId),
      ),
    )
    .innerJoin(
      devedor,
      and(
        eq(devedor.escritorioId, esc),
        eq(devedor.id, requisicaoPagamentoCliente.entidadeDevedoraId),
      ),
    )
    .innerJoin(
      tiposRequisicaoPagamento,
      and(
        eq(tiposRequisicaoPagamento.escritorioId, esc),
        eq(
          tiposRequisicaoPagamento.id,
          requisicaoPagamento.tiposRequisicaoPagamentoId,
        ),
      ),
    )
    .innerJoin(
      statusRequisicaoPagamento,
      and(
        eq(statusRequisicaoPagamento.escritorioId, esc),
        eq(
          statusRequisicaoPagamento.id,
          requisicaoPagamentoCliente.statusRequisicaoPagamentoId,
        ),
      ),
    )
    .where(filtro)
    .as("vinculos");
  const [{ total }] = await ctx.db.select({ total: count() }).from(vinculos);
  const colunas = {
    numero: vinculos.numero,
    cliente: vinculos.cliente,
    devedor: vinculos.devedor,
    tipo: vinculos.tipo,
    status: vinculos.status,
    data: vinculos.dataBase,
    valor: vinculos.valor,
  };
  const ordem = entrada.sort
    ? (entrada.dir === "desc" ? desc : asc)(colunas[entrada.sort])
    : desc(vinculos.requisicaoId);
  const itens = await ctx.db
    .select()
    .from(vinculos)
    .orderBy(
      ordem,
      asc(vinculos.cliente),
      asc(vinculos.id),
    )
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  return { itens, total, page, pageSize };
}

export async function detalharRequisicao(
  ctx: Contexto,
  idRequisicao: bigint,
  deps: DependenciasRequisicao,
  credorFiltrado?: bigint,
) {
  const esc = BigInt(ctx.escritorioId);
  return ctx.db.transaction(async (tx) => {
    const { requisicao, tipo } = await lerRequisicao(tx, esc, idRequisicao);
    const clientes = await tx
      .select({
        credor: requisicaoPagamentoCliente,
        nome: pessoa.nome,
        nascimentoAbertura: pessoa.dtNascimentoAbertura,
      })
      .from(requisicaoPagamentoCliente)
      .innerJoin(
        pessoa,
        and(
          eq(pessoa.escritorioId, esc),
          eq(pessoa.id, requisicaoPagamentoCliente.pessoaId),
        ),
      )
      .where(
        and(
          eq(requisicaoPagamentoCliente.escritorioId, esc),
          eq(requisicaoPagamentoCliente.requisicaoPagamentoId, idRequisicao),
          credorFiltrado
            ? eq(requisicaoPagamentoCliente.id, credorFiltrado)
            : undefined,
        ),
      )
      .orderBy(asc(pessoa.nome));
    if (credorFiltrado && !clientes.length)
      throw new ErroNegocio(
        "credor_nao_encontrado",
        "Cliente da requisição não encontrado.",
        404,
      );
    const selecionado = clientes[0];
    if (!credorFiltrado || !selecionado) return { requisicao, tipo, clientes };
    const { credor } = selecionado;
    const [expedicao] = await tx
      .select()
      .from(requisicaoPagamentoEtapa2)
      .where(
        and(
          eq(requisicaoPagamentoEtapa2.escritorioId, esc),
          eq(requisicaoPagamentoEtapa2.requisicaoPagamentoClienteId, credor.id),
        ),
      );
    const pagamentos = await listarPagamentos(tx, credor);
    const comFinanceiro = await deps.conferirFinanceiro(tx, esc, pagamentos.map(({ id }) => id));
    const financeiroPorPagamento = new Set(comFinanceiro.map(({ pagamentoId }) => pagamentoId));
    return {
      requisicao,
      tipo,
      clientes,
      expedicao,
      pagamentos: pagamentos.map((pagamento) => ({
        ...pagamento, financeiroGerado: financeiroPorPagamento.has(pagamento.id), elegivel: pagamentoElegivel(pagamento),
      })),
      motivoQuitacao: await motivoDaQuitacao(tx, credor, deps),
    };
  });
}
