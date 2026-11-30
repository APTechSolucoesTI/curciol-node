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
import type { PaginaPortal } from "@curciol/shared/portal";
import { and, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { abrirArquivo } from "../arquivos/arquivo.service.ts";
import type { BancoPortal } from "./portal-dados.ts";
import type { SessaoPortal } from "./portal-sessao.ts";
import {
  deslocamento,
  lerNoPortal,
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
      agenda: agenda.nome,
      profissional: pessoa.nome,
      especialidade: especialidade.descricao,
      estado: estadoAgenda.nome,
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
  pagina: PaginaPortal,
) {
  return lerNoPortal(sessao, async (tx) => {
    const filtro = filtroAgendamento(sessao);
    const total = await tx.$count(agendamento, filtro);
    const itens = await dadosAgendamentos(tx)
      .where(filtro)
      .orderBy(desc(agendamento.dtInicial), desc(agendamento.id))
      .limit(pagina.pageSize)
      .offset(deslocamento(pagina));
    return respostaPaginada(pagina, itens, total);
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
  pagina: PaginaPortal,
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
    const total = await tx.$count(base);
    const itens = await tx
      .select()
      .from(base)
      .orderBy(desc(base.emitidoEm), desc(base.id))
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
