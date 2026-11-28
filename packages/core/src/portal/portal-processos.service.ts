import { assunto, processo, tipoProcesso } from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import type {
  ListaProcessosPortal,
  PaginaPortal,
} from "@curciol/shared/portal";
import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  inArray,
  isNotNull,
  ne,
  or,
  sql,
} from "drizzle-orm";
import type { TransacaoAcesso } from "../acesso/token.service.ts";
import { contratosProcessuais } from "../contratos/vinculos-processuais.ts";
import { familiasDoCliente } from "../processos/familia.service.ts";
import {
  deslocamento,
  lerNoPortal,
  respostaPaginada,
} from "./portal-consulta.ts";
import {
  estadoDasEtapas,
  etapasDoPortal,
  movimentacoesDaFamilia,
  resumirEtapas,
  trilhaDoTopo,
} from "./portal-etapas.ts";
import type { SessaoPortal } from "./portal-sessao.ts";

const processoIndisponivel = () =>
  new ErroNegocio(
    "portal_processo_indisponivel",
    "Este processo não está disponível para acompanhamento.",
    404,
  );

const numeroDoProcesso = sql<
  string | null
>`coalesce(${processo.numeroCnjNumero}, ${processo.numeroOutro})`;

function toposDoCliente(tx: TransacaoAcesso, sessao: SessaoPortal) {
  return familiasDoCliente(
    { db: tx, escritorioId: sessao.escritorioId },
    sessao.pessoaId,
    contratosProcessuais,
  );
}

function dadosDosTopos(tx: TransacaoAcesso) {
  return tx
    .select({
      id: processo.id,
      numero: numeroDoProcesso,
      preProcesso: processo.preProcesso,
      descricao: processo.descricaoPreProcesso,
      distribuidoEm: processo.dataDistribuicaoProtocolo,
      codigoTipo: tipoProcesso.codigo,
      tipo: tipoProcesso.nome,
      assunto: assunto.nome,
    })
    .from(processo)
    .innerJoin(
      tipoProcesso,
      and(
        eq(tipoProcesso.escritorioId, processo.escritorioId),
        eq(tipoProcesso.id, processo.tipoProcessoId),
      ),
    )
    .leftJoin(
      assunto,
      and(
        eq(assunto.escritorioId, processo.escritorioId),
        eq(assunto.id, processo.assuntoId),
      ),
    );
}

async function lerTopo(tx: TransacaoAcesso, sessao: SessaoPortal, id: bigint) {
  const familia = (await toposDoCliente(tx, sessao)).get(id);
  if (!familia) throw processoIndisponivel();
  const [topo] = await dadosDosTopos(tx)
    .where(
      and(eq(processo.escritorioId, sessao.escritorioId), eq(processo.id, id)),
    )
    .limit(1);
  if (!topo) throw processoIndisponivel();
  return { topo, familia };
}

export function listarProcessosPortal(
  sessao: SessaoPortal,
  lista: ListaProcessosPortal,
) {
  return lerNoPortal(sessao, async (tx) => {
    const { escritorioId } = sessao;
    const familias = await toposDoCliente(tx, sessao);
    if (!familias.size) return respostaPaginada(lista, [], 0);
    const busca = lista.q
      ? "%" + lista.q.replace(/[\\%_]/gu, "\\$&") + "%"
      : undefined;
    const filtro = and(
      eq(processo.escritorioId, escritorioId),
      inArray(processo.id, [...familias.keys()]),
      lista.tipo ? eq(tipoProcesso.codigo, lista.tipo) : undefined,
      lista.assunto === undefined
        ? undefined
        : eq(processo.assuntoId, lista.assunto),
      busca
        ? or(
            ilike(numeroDoProcesso, busca),
            ilike(processo.descricaoPreProcesso, busca),
            ilike(assunto.nome, busca),
          )
        : undefined,
    );
    const coluna = {
      numero: numeroDoProcesso,
      assunto: assunto.nome,
      tipo: tipoProcesso.nome,
    }[lista.sort ?? "numero"];
    const ordenar = lista.dir === "desc" ? desc : asc;
    const total = await tx.$count(
      dadosDosTopos(tx).where(filtro).as("topos_portal"),
    );
    const topos = await dadosDosTopos(tx)
      .where(filtro)
      .orderBy(ordenar(coluna), asc(processo.id))
      .limit(lista.pageSize)
      .offset(deslocamento(lista));
    if (!topos.length) return respostaPaginada(lista, [], total);
    const ids = [...new Set(topos.flatMap(({ id }) => familias.get(id)!))];
    const { etapas, percorridas } = await estadoDasEtapas(
      tx,
      escritorioId,
      ids,
    );
    const itens = topos.map((topo) => ({
      ...topo,
      etapaAtual: resumirEtapas(
        trilhaDoTopo(etapas, topo.codigoTipo),
        familias.get(topo.id)!,
        percorridas,
        topo.preProcesso,
      ).etapaAtual,
    }));
    return respostaPaginada(lista, itens, total);
  });
}

export function obterProcessoPortal(sessao: SessaoPortal, id: bigint) {
  return lerNoPortal(sessao, async (tx) => {
    const { topo, familia } = await lerTopo(tx, sessao, id);
    const { etapas, percorridas } = await estadoDasEtapas(
      tx,
      sessao.escritorioId,
      familia,
    );
    return {
      ...topo,
      ...resumirEtapas(
        trilhaDoTopo(etapas, topo.codigoTipo),
        familia,
        percorridas,
        topo.preProcesso,
      ),
    };
  });
}

export function listarTimelinePortal(
  sessao: SessaoPortal,
  id: bigint,
  pagina: PaginaPortal,
) {
  return lerNoPortal(sessao, async (tx) => {
    const { topo, familia } = await lerTopo(tx, sessao, id);
    const etapas = await etapasDoPortal(tx, sessao.escritorioId);
    const trilha = trilhaDoTopo(etapas, topo.codigoTipo);
    const abertura = trilha.etapas.find((etapa) => etapa[trilha.abertura]);
    const catalogo = new Map(trilha.etapas.map((etapa) => [etapa.id, etapa]));
    const origens = movimentacoesDaFamilia(tx, sessao.escritorioId, familia);
    const filtro = and(
      inArray(origens.etapaId, [...catalogo.keys()]),
      abertura
        ? or(ne(origens.etapaId, abertura.id), isNotNull(origens.andamentoId))
        : undefined,
    );
    const eventos = tx
      .$with("eventos_portal")
      .as(tx.select().from(origens).where(filtro));
    const aberturaRegistrada = abertura
      ? and(
          eq(eventos.etapaId, abertura.id),
          eq(eventos.processoId, topo.id),
          isNotNull(eventos.andamentoId),
        )
      : sql`false`;
    const resumo = tx
      .select({
        total: count().as("total"),
        temAbertura:
          sql<boolean>`coalesce(bool_or(${aberturaRegistrada}), false)`.as(
            "tem_abertura",
          ),
      })
      .from(eventos)
      .as("resumo");
    const offset = deslocamento(pagina);
    const lote = tx
      .select({
        id: eventos.id,
        etapaId: eventos.etapaId,
        data: eventos.data,
        complemento: eventos.complemento,
      })
      .from(eventos)
      .orderBy(sql`${eventos.data} desc nulls last`, desc(eventos.id))
      .limit(pagina.pageSize)
      .offset(offset)
      .as("lote");
    const linhas = await tx
      .with(eventos)
      .select({
        total: resumo.total,
        temAbertura: resumo.temAbertura,
        id: lote.id,
        etapaId: lote.etapaId,
        data: lote.data,
        complemento: lote.complemento,
      })
      .from(resumo)
      .leftJoin(lote, sql`true`)
      .orderBy(sql`${lote.data} desc nulls last`, desc(lote.id));
    const totalReal = linhas[0].total;
    const aberturaSintetica =
      abertura && !linhas[0].temAbertura ? abertura : undefined;
    const itens = linhas.flatMap((evento) => {
      if (evento.id === null || evento.etapaId === null) return [];
      const etapa = catalogo.get(evento.etapaId)!;
      return [
        {
          id: evento.id.toString(),
          etapa: etapa.nome,
          descricao: etapa.descricao,
          detalhamento: etapa.detalhamento,
          complemento: evento.complemento,
          data: evento.data?.toISOString() ?? null,
        },
      ];
    });
    if (
      aberturaSintetica &&
      offset <= totalReal &&
      totalReal < offset + pagina.pageSize
    ) {
      itens.push({
        id: "abertura",
        etapa: aberturaSintetica.nome,
        descricao: aberturaSintetica.descricao,
        detalhamento: aberturaSintetica.detalhamento,
        complemento: null,
        data: topo.distribuidoEm,
      });
    }
    return respostaPaginada(
      pagina,
      itens,
      totalReal + Number(Boolean(aberturaSintetica)),
    );
  });
}
