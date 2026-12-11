import {
  agenda,
  agendamento,
  arquivo,
  atendimento,
  documento,
  especialidade,
  estadoAgenda,
  modeloDocumento,
  pessoa,
} from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import type {
  ListaAgendamentosPortal,
  ListaDocumentosPortal,
} from "@curciol/shared/portal";
import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  or,
  sql,
} from "drizzle-orm";
import { contemTexto } from "../busca-textual.ts";
import { abrirArquivo } from "../arquivos/arquivo.service.ts";
import type { BancoPortal } from "./portal-dados.ts";
import type { SessaoPortal } from "./portal-sessao.ts";
import {
  deslocamento,
  lerNoPortal,
  limitarDias,
  respostaPaginada,
} from "./portal-consulta.ts";

function filtroAgendamento(sessao: SessaoPortal, id?: bigint) {
  return and(
    eq(agendamento.escritorioId, sessao.escritorioId),
    eq(agendamento.clienteId, sessao.pessoaId),
    isNull(agendamento.excluidoEm),
    id === undefined ? undefined : eq(agendamento.id, id),
  );
}

function dadosAgendamentos(db: BancoPortal) {
  return db
    .select({
      id: agendamento.id,
      inicio: agendamento.dtInicial,
      fim: agendamento.dtFinal,
      online: agendamento.online,
      agendaId: sql`${agenda.id}`.mapWith(agenda.id).as("agenda_id"),
      agenda: sql`${agenda.nome}`.mapWith(agenda.nome).as("agenda_nome"),
      corAgenda: sql`${agenda.cor}`.mapWith(agenda.cor).as("agenda_cor"),
      profissional: sql`${pessoa.nome}`.mapWith(pessoa.nome).as("profissional"),
      especialidade: especialidade.descricao,
      estado: sql`${estadoAgenda.nome}`
        .mapWith(estadoAgenda.nome)
        .as("estado_nome"),
      estadoId: sql`${estadoAgenda.id}`
        .mapWith(estadoAgenda.id)
        .as("estado_id"),
      corEstado: sql`${estadoAgenda.cor}`
        .mapWith(estadoAgenda.cor)
        .as("estado_cor"),
      codigoEstado: estadoAgenda.codigo,
    })
    .from(agendamento)
    .innerJoin(
      agenda,
      and(
        eq(agenda.escritorioId, agendamento.escritorioId),
        eq(agenda.id, agendamento.agendaId),
      ),
    )
    .innerJoin(
      pessoa,
      and(
        eq(pessoa.escritorioId, agenda.escritorioId),
        eq(pessoa.id, agenda.profissionalId),
      ),
    )
    .leftJoin(
      especialidade,
      and(
        eq(especialidade.escritorioId, agendamento.escritorioId),
        eq(especialidade.id, agendamento.especialidadeId),
      ),
    )
    .innerJoin(
      estadoAgenda,
      and(
        eq(estadoAgenda.escritorioId, agendamento.escritorioId),
        eq(estadoAgenda.id, agendamento.estadoAgendaId),
      ),
    );
}

export function listarAgendamentosPortal(
  sessao: SessaoPortal,
  pagina: ListaAgendamentosPortal,
) {
  return lerNoPortal(sessao, async (tx) => {
    const base = dadosAgendamentos(tx)
      .where(filtroAgendamento(sessao))
      .as("agenda_portal");
    const filtro = and(
      pagina.q
        ? or(
            contemTexto(base.agenda, pagina.q),
            contemTexto(base.profissional, pagina.q),
            contemTexto(base.estado, pagina.q),
          )
        : undefined,
      pagina.f_agenda ? inArray(base.agendaId, pagina.f_agenda) : undefined,
      pagina.f_profissional
        ? contemTexto(base.profissional, pagina.f_profissional)
        : undefined,
      pagina.f_estado ? inArray(base.estadoId, pagina.f_estado) : undefined,
      pagina.f_modalidade
        ? eq(base.online, pagina.f_modalidade === "online")
        : undefined,
      limitarDias(
        sql`(${base.inicio} AT TIME ZONE 'America/Sao_Paulo')::date`,
        pagina.f_inicio,
      ),
    );
    const campos = {
      agenda: base.agenda,
      inicio: base.inicio,
      profissional: base.profissional,
      modalidade: base.online,
      estado: base.estado,
    };
    const ordem = pagina.sort
      ? (pagina.dir === "desc" ? desc : asc)(campos[pagina.sort])
      : desc(base.inicio);
    const [itens, total, agendas, estados] = await Promise.all([
      tx
        .select()
        .from(base)
        .where(filtro)
        .orderBy(ordem, desc(base.id))
        .limit(pagina.pageSize)
        .offset(deslocamento(pagina)),
      tx.$count(base, filtro),
      tx
        .selectDistinct({
          id: base.agendaId,
          nome: base.agenda,
          cor: base.corAgenda,
        })
        .from(base)
        .orderBy(asc(base.agenda)),
      tx
        .selectDistinct({
          id: base.estadoId,
          nome: base.estado,
          cor: base.corEstado,
        })
        .from(base)
        .orderBy(asc(base.estado)),
    ]);
    return { ...respostaPaginada(pagina, itens, total), agendas, estados };
  });
}

export async function obterAgendamentoPortal(sessao: SessaoPortal, id: bigint) {
  const [registro] = await dadosAgendamentos(sessao.db)
    .where(filtroAgendamento(sessao, id))
    .limit(1);
  if (!registro)
    throw new ErroNegocio(
      "portal_agendamento_indisponivel",
      "Agendamento não encontrado.",
      404,
    );
  return registro;
}

function documentosDoCliente(sessao: SessaoPortal, id?: bigint) {
  // PENDENCIA PEND-090: a fase 14 pode importar históricos sem o PDF emitido.
  return and(
    eq(documento.escritorioId, sessao.escritorioId),
    eq(atendimento.clienteId, sessao.pessoaId),
    isNull(documento.invalidadoEm),
    isNotNull(documento.arquivoPdfId),
    id === undefined ? undefined : eq(documento.id, id),
  );
}

const atendimentoDoDocumento = and(
  eq(atendimento.escritorioId, documento.escritorioId),
  eq(atendimento.id, documento.atendimentoId),
);

const pdfDoDocumento = and(
  eq(arquivo.escritorioId, documento.escritorioId),
  eq(arquivo.id, documento.arquivoPdfId),
  eq(arquivo.mime, "application/pdf"),
);

export function listarDocumentosPortal(
  sessao: SessaoPortal,
  pagina: ListaDocumentosPortal,
) {
  return lerNoPortal(sessao, async (tx) => {
    const base = tx
      .select({
        id: documento.id,
        nome: arquivo.nomeOriginal,
        modelo: modeloDocumento.nome,
        emitidoEm: documento.dtPreenchimento,
        validade: documento.dtValidade,
      })
      .from(documento)
      .innerJoin(atendimento, atendimentoDoDocumento)
      .innerJoin(arquivo, pdfDoDocumento)
      .leftJoin(
        modeloDocumento,
        and(
          eq(modeloDocumento.escritorioId, documento.escritorioId),
          eq(modeloDocumento.id, documento.modeloDocumentoId),
        ),
      )
      .where(documentosDoCliente(sessao))
      .as("documentos_portal");
    const titulo = sql`coalesce(${base.modelo}, ${base.nome})`;
    const filtro = and(
      pagina.q
        ? or(
            contemTexto(base.nome, pagina.q),
            contemTexto(base.modelo, pagina.q),
          )
        : undefined,
      pagina.f_nome ? contemTexto(titulo, pagina.f_nome) : undefined,
      limitarDias(
        sql`(${base.emitidoEm} AT TIME ZONE 'America/Sao_Paulo')::date`,
        pagina.f_emitido,
      ),
      limitarDias(base.validade, pagina.f_validade),
    );
    const campos = {
      nome: titulo,
      emitido: base.emitidoEm,
      validade: base.validade,
    };
    const ordem = pagina.sort
      ? (pagina.dir === "desc" ? desc : asc)(campos[pagina.sort])
      : desc(base.emitidoEm);
    const total = await tx.$count(base, filtro);
    const itens = await tx
      .select()
      .from(base)
      .where(filtro)
      .orderBy(ordem, desc(base.id))
      .limit(pagina.pageSize)
      .offset(deslocamento(pagina));
    return respostaPaginada(pagina, itens, total);
  });
}

export async function baixarDocumentoPortal(sessao: SessaoPortal, id: bigint) {
  const [registro] = await sessao.db
    .select({ pdf: documento.arquivoPdfId })
    .from(documento)
    .innerJoin(atendimento, atendimentoDoDocumento)
    .innerJoin(arquivo, pdfDoDocumento)
    .where(documentosDoCliente(sessao, id))
    .limit(1);
  if (!registro?.pdf)
    throw new ErroNegocio(
      "portal_documento_indisponivel",
      "Documento não encontrado.",
      404,
    );
  return abrirArquivo(sessao, registro.pdf, async (encontrado) => {
    if (encontrado.mime !== "application/pdf") return false;
    const [autorizado] = await sessao.db
      .select({ id: documento.id })
      .from(documento)
      .innerJoin(atendimento, atendimentoDoDocumento)
      .where(
        and(
          documentosDoCliente(sessao, id),
          eq(documento.arquivoPdfId, encontrado.id),
        ),
      )
      .limit(1);
    return Boolean(autorizado);
  });
}
