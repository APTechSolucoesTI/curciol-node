import {
  andamento,
  processo,
  processoPublicacoes,
  publicacaoEtapa,
  tipoAndamento,
  tipoProcesso,
} from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { registrarAuditoria } from "../auditoria.ts";
import type { Contexto } from "../contexto.ts";
import {
  bloquearEscritorioProcessual,
  filtroProcesso,
  lerProcesso,
  transacaoProcessual,
  type ConsultaProcessual,
  type ContratosProcessuais,
  type Processo,
  type TxProcessual,
} from "./dados-processo.ts";
import { garantirVinculoPrincipal } from "./familia.service.ts";
import {
  exigirNumeroDisponivel,
  salvarProcessoNaTransacao,
} from "./processo.service.ts";
import {
  adotarPublicacoesOrfas,
  lerPublicacao,
  registrarMovimentacaoPublicacao,
  vincularIncidentesDoNumero,
  vincularPublicacaoAoProcesso,
  type NivelPublicacao,
} from "./publicacao-vinculo.service.ts";

type Identificacao = Pick<
  Processo,
  "id" | "numeroCnjNumero" | "preProcesso" | "descricaoPreProcesso"
>;

export function estadoProcesso(
  dados: Pick<Processo, "preProcesso" | "dataConversao">,
) {
  if (dados.preProcesso) return "Aguardando distribuição";
  return dados.dataConversao ? "Convertido em processo" : "Processo";
}

export function rotuloNumeroProcesso(
  dados: Pick<Identificacao, "numeroCnjNumero" | "preProcesso">,
) {
  return (
    dados.numeroCnjNumero ??
    (dados.preProcesso ? "Aguardando distribuição" : "-")
  );
}

export function identificacaoProcesso(dados: Identificacao) {
  return `#${dados.id} - ${dados.numeroCnjNumero || dados.descricaoPreProcesso || "sem número e sem descrição"}`;
}

async function etapasDaTrilha(
  db: ConsultaProcessual,
  escritorioId: bigint,
  tipoId: bigint,
  soPadrao: boolean,
) {
  const [tipo] = await db
    .select({ codigo: tipoProcesso.codigo })
    .from(tipoProcesso)
    .where(
      and(
        eq(tipoProcesso.escritorioId, escritorioId),
        eq(tipoProcesso.id, tipoId),
        isNull(tipoProcesso.excluidoEm),
      ),
    );
  if (!tipo)
    throw new ErroNegocio(
      "tipo_processo_nao_encontrado",
      "Tipo de processo não encontrado.",
      404,
    );
  return db
    .select()
    .from(publicacaoEtapa)
    .where(
      and(
        eq(publicacaoEtapa.escritorioId, escritorioId),
        isNull(publicacaoEtapa.excluidoEm),
        eq(
          tipo.codigo === "JUDICIAL"
            ? publicacaoEtapa.judicial
            : publicacaoEtapa.extrajudicial,
          true,
        ),
        soPadrao ? eq(publicacaoEtapa.padraoPreProcesso, true) : undefined,
      ),
    )
    .orderBy(asc(publicacaoEtapa.ordemPrioridade), asc(publicacaoEtapa.id));
}

export function listarEtapasDaTrilha(ctx: Contexto, tipoId: bigint) {
  return etapasDaTrilha(ctx.db, BigInt(ctx.escritorioId), tipoId, false);
}

export async function criarAndamentoInicial(
  tx: TxProcessual,
  ctx: Contexto,
  registro: Processo,
) {
  const { escritorioId, id, tipoProcessoId } = registro;
  const [etapa] = await etapasDaTrilha(tx, escritorioId, tipoProcessoId, true);
  if (!etapa) return null;
  const [existente] = await tx
    .select()
    .from(andamento)
    .where(
      and(
        eq(andamento.escritorioId, escritorioId),
        eq(andamento.processoId, id),
        eq(andamento.publicacaoEtapaId, etapa.id),
      ),
    )
    .orderBy(asc(andamento.id))
    .limit(1);
  let inicial = existente;
  if (!inicial) {
    const [tipo] = await tx
      .select({ id: tipoAndamento.id })
      .from(tipoAndamento)
      .where(
        and(
          eq(tipoAndamento.escritorioId, escritorioId),
          isNull(tipoAndamento.excluidoEm),
        ),
      )
      .orderBy(
        sql`case when ${tipoAndamento.nome} ilike '%organiza%' then 0
      when ${tipoAndamento.nome} ilike '%outro%' then 1 else 2 end`,
        asc(tipoAndamento.id),
      )
      .limit(1);
    if (!tipo) return null;
    [inicial] = await tx
      .insert(andamento)
      .values({
        escritorioId,
        processoId: id,
        tipoAndamentoId: tipo.id,
        dataAndamento: ctx.agora,
        titulo: etapa.etapaNome,
        texto:
          etapa.descricao?.trim() ||
          "O escritório iniciou o trabalho contratado.",
        publicacaoEtapaId: etapa.id,
        etapaVerificada: true,
        criadoEm: ctx.agora,
        criadoPor: BigInt(ctx.usuario.id),
      })
      .returning();
  }
  await tx
    .insert(processoPublicacoes)
    .values({
      escritorioId,
      processoId: id,
      andamentoId: inicial.id,
      publicacaoEtapaId: etapa.id,
      dateLog: inicial.dataAndamento,
      criadoEm: ctx.agora,
      criadoPor: BigInt(ctx.usuario.id),
    })
    .onConflictDoUpdate({
      target: [
        processoPublicacoes.escritorioId,
        processoPublicacoes.andamentoId,
      ],
      set: {
        processoId: id,
        publicacaoEtapaId: etapa.id,
        dateLog: inicial.dataAndamento,
      },
    });
  return inicial;
}

function descricaoDoContrato(objeto: string | null, numero: string) {
  const nome = objeto
    ?.replace(/<[^>]*>/gu, " ")
    .replace(/&nbsp;/giu, " ")
    .replace(/\s+/gu, " ")
    .trim();
  if (!nome) return `Contrato ${numero}`;
  const caracteres = [...nome];
  return caracteres.length > 180
    ? caracteres.slice(0, 179).join("") + "…"
    : nome;
}

export async function criarPreProcessoNaTransacao(
  tx: TxProcessual,
  ctx: Contexto,
  contratoId: bigint,
  contratos: ContratosProcessuais,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  await bloquearEscritorioProcessual(tx, escritorioId);
  const contrato = await contratos.buscar(tx, escritorioId, contratoId);
  if (!contrato)
    throw new ErroNegocio(
      "contrato_nao_encontrado",
      "Contrato não encontrado. O pré-processo não foi criado.",
      404,
    );
  const existente = await contratos.processoDoContrato(
    tx,
    escritorioId,
    contratoId,
  );
  if (existente !== null) return lerProcesso(tx, escritorioId, existente);
  const [tipoPadrao] =
    contrato.tipoProcessoId === null
      ? await tx
          .select({ id: tipoProcesso.id })
          .from(tipoProcesso)
          .where(
            and(
              eq(tipoProcesso.escritorioId, escritorioId),
              eq(tipoProcesso.codigo, "JUDICIAL"),
              isNull(tipoProcesso.excluidoEm),
            ),
          )
      : [];
  const { processo: novo } = await salvarProcessoNaTransacao(
    tx,
    ctx,
    {
      tipoProcessoId: contrato.tipoProcessoId ?? tipoPadrao?.id,
      envolvimentoId: contrato.envolvimentoId,
      areaId: contrato.areaId,
      assuntoId: contrato.assuntoId,
      descricaoPreProcesso: descricaoDoContrato(
        contrato.objeto,
        contrato.numero,
      ),
      preProcesso: true,
      exibirCliente: true,
      contratosIds: [contratoId],
    },
    contratos,
  );
  return novo;
}

export function criarPreProcesso(
  ctx: Contexto,
  contratoId: bigint,
  contratos: ContratosProcessuais,
) {
  return ctx.db.transaction((tx) =>
    criarPreProcessoNaTransacao(tx, ctx, contratoId, contratos),
  );
}

export function converterPreProcesso(
  ctx: Contexto,
  entrada: { id: bigint; publicacaoId: bigint; nivel: NivelPublicacao },
) {
  return transacaoProcessual(ctx, async (tx, escritorioId) => {
    const anterior = await lerProcesso(tx, escritorioId, entrada.id);
    if (!anterior.preProcesso)
      throw new ErroNegocio(
        "pre_processo_ja_convertido",
        "O processo não é um pré-processo pendente.",
        409,
      );
    const fonte = await lerPublicacao(tx, escritorioId, entrada.publicacaoId);
    const numero = (
      entrada.nivel === "PROCESSO"
        ? fonte.numeroProcesso
        : fonte.numeroProcessoPrincipal
    )?.trim();
    if (!numero)
      throw new ErroNegocio(
        "publicacao_sem_numero",
        "A publicação não traz o número do processo selecionado.",
        422,
      );
    await exigirNumeroDisponivel(tx, escritorioId, numero, anterior.id);
    if (
      entrada.nivel === "PROCESSO" &&
      fonte.processoId &&
      fonte.processoId !== anterior.id
    ) {
      throw new ErroNegocio(
        "publicacao_ja_vinculada",
        "A publicação já está vinculada a outro processo.",
        409,
      );
    }
    const autor = BigInt(ctx.usuario.id);
    const [convertido] = await tx
      .update(processo)
      .set({
        numeroCnjNumero: numero,
        preProcesso: false,
        dataConversao: ctx.agora,
        conversaoUserId: autor,
        atualizadoEm: ctx.agora,
        atualizadoPor: autor,
      })
      .where(filtroProcesso(escritorioId, anterior.id))
      .returning();
    if (entrada.nivel === "PROCESSO")
      await vincularPublicacaoAoProcesso(tx, ctx, fonte, convertido);
    if (
      entrada.nivel === "PRINCIPAL" &&
      fonte.processoId &&
      fonte.processoId !== anterior.id
    ) {
      await garantirVinculoPrincipal(
        tx,
        ctx,
        { principalId: anterior.id, incidenteId: fonte.processoId },
        "explicito",
      );
    }
    await adotarPublicacoesOrfas(tx, ctx, convertido);
    await vincularIncidentesDoNumero(tx, ctx, convertido);
    await registrarMovimentacaoPublicacao(
      tx,
      ctx,
      fonte.id,
      convertido.id,
      "Pré-processo vinculado e convertido em processo definitivo.",
    );
    await registrarAuditoria(tx, ctx, {
      entidade: "processo",
      entidadeId: convertido.id,
      acao: "alterar",
      antes: anterior,
      depois: convertido,
    });
    return convertido;
  });
}

export function listarPreProcessos(
  ctx: Contexto,
  busca = "",
  pagina = 1,
  porPagina = 10,
) {
  const consulta = busca
    .trim()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
  const semMarcas = "[\u0300-\u036f]";
  return ctx.db
    .select()
    .from(processo)
    .where(
      and(
        eq(processo.escritorioId, BigInt(ctx.escritorioId)),
        eq(processo.preProcesso, true),
        consulta
          ? sql`strpos(regexp_replace(lower(normalize(${processo.descricaoPreProcesso}, NFD)), ${semMarcas}, '', 'g'), ${consulta}) > 0`
          : undefined,
      ),
    )
    .orderBy(asc(processo.descricaoPreProcesso), asc(processo.id))
    .limit(porPagina)
    .offset((pagina - 1) * porPagina);
}
