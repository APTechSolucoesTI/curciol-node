import {
  agenda,
  agendamento,
  anexo,
  arquivo,
  atendimento,
  atendimentoContrato,
  atendimentoFichaHistorica,
  atendimentoHistorico,
  atendimentoProcedimento,
  atendimentoProcedimentoHistorico,
  pessoa,
  padraoAtendimentoDocumento,
  procedimento,
  tipoAtendimento,
  usuario,
  usuarioEscritorio,
} from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { alterarEstadoAgendamento } from "../agenda/agendamento.service.ts";
import { agendasAcessiveis } from "../agenda/leitura.service.ts";
import {
  abrirArquivo,
  MAX_ARQUIVO,
  salvarArquivo,
  TIPOS_DOCUMENTO,
} from "../arquivos/arquivo.service.ts";
import { registrarAuditoria } from "../auditoria.ts";
import { exigir } from "../autorizacao.ts";
import type { Contexto } from "../contexto.ts";
import { filtroPapelPessoa } from "../pessoas/leitura.service.ts";
import {
  calcularProcedimentos,
  exigirReabertura,
  faltaAtendimento,
  filtroAtendimento,
  garantirEditavel,
  gravarProcedimentos,
  idDoTipo,
  mudarCicloAtendimento,
  type Atendimento,
  type ItemAtendimento,
  type TxAtendimento,
} from "./ciclo.service.ts";
import { sincronizarContaAvulsa } from "./financeiro.service.ts";

type Consulta = Pick<Contexto["db"], "select">;
type Acao = "ver" | "criar" | "editar" | "excluir";
export type Anotacao = {
  id?: bigint;
  clienteId: bigint;
  profissionalId?: bigint;
  inicio?: Date;
  historico?: string;
  procedimentos?: readonly ItemAtendimento[];
};
export type Historico = { id?: bigint; data?: Date; historico: string };

export function exigirPermissaoAtendimento(ctx: Contexto, acao: Acao) {
  exigir(ctx, "atendimento:" + acao);
}

export function situacaoAtendimento(registro: Atendimento) {
  if (registro.dtFinal || registro.finalizadoEm) return "finalizado";
  return registro.dtInicio ? "em_andamento" : "aguardando_inicio";
}

async function lerRegistro(ctx: Contexto, id: bigint) {
  const [registro] = await ctx.db
    .select()
    .from(atendimento)
    .where(filtroAtendimento(BigInt(ctx.escritorioId), id));
  if (!registro) faltaAtendimento();
  return registro;
}

async function bloquearRegistro(tx: TxAtendimento, ctx: Contexto, id: bigint) {
  const [registro] = await tx
    .select()
    .from(atendimento)
    .where(filtroAtendimento(BigInt(ctx.escritorioId), id))
    .for("update");
  if (!registro) faltaAtendimento();
  return registro;
}

async function exigirVinculo(
  ctx: Contexto,
  db: Consulta,
  registro: Atendimento,
) {
  if (!registro.agendamentoId) return;
  const [reserva] = await db
    .select({ agendaId: agendamento.agendaId })
    .from(agendamento)
    .where(
      and(
        eq(agendamento.escritorioId, registro.escritorioId),
        eq(agendamento.id, registro.agendamentoId),
        isNull(agendamento.excluidoEm),
      ),
    );
  if (
    !reserva ||
    !(await agendasAcessiveis(ctx, db, reserva.agendaId)).some(
      (item) => item.podeManipularAtendimento,
    )
  )
    throw new ErroNegocio(
      "atendimento_sem_vinculo",
      "Você não pode manipular atendimentos nesta agenda.",
      403,
    );
}

export async function editarFicha<T>(
  ctx: Contexto,
  id: bigint,
  operacao: (tx: TxAtendimento, registro: Atendimento) => Promise<T>,
  acao: "editar" | "excluir" = "editar",
  transacao?: TxAtendimento,
) {
  exigirPermissaoAtendimento(ctx, acao);
  const executar = async (tx: TxAtendimento) => {
    const registro = await bloquearRegistro(tx, ctx, id);
    await exigirVinculo(ctx, tx, registro);
    garantirEditavel(registro);
    return operacao(tx, registro);
  };
  return transacao ? executar(transacao) : ctx.db.transaction(executar);
}

export async function lerFichaAutorizada(ctx: Contexto, id: bigint) {
  exigirPermissaoAtendimento(ctx, "ver");
  const registro = await lerRegistro(ctx, id);
  await exigirVinculo(ctx, ctx.db, registro);
  return registro;
}

export function lerFichasLegadas(
  ctx: Contexto,
  clienteId: bigint,
  agendamentoId: bigint | null,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const ficha = atendimentoFichaHistorica;
  return ctx.db
    .select({
      id: ficha.id,
      reservaHistoricaId: ficha.agendamentoHistoricoId,
      inicio: sql<string | null>`${ficha.original}->>'dt_inicio'`,
      fim: sql<string | null>`${ficha.original}->>'dt_final'`,
      informacoes: sql<string | null>`${ficha.original}->>'informacoes'`,
      notas: sql<{ id: string; data: string | null; texto: string }[]>`coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', item->>'id', 'data', item->>'data_criacao', 'texto', item->>'historico'
        ) order by posicao)
        from jsonb_array_elements(${ficha.historicos}) with ordinality as h(item, posicao)
      ), '[]'::jsonb)`,
      procedimentos: sql<{ id: string; nome: string; quantidade: string; valor: string | null }[]>`coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', item->>'id', 'nome', coalesce(${procedimento.nome}, '#' || (item->>'procedimento_id')),
          'quantidade', item->>'quantidade', 'valor', item->>'valor'
        ) order by posicao)
        from jsonb_array_elements(${ficha.procedimentos}) with ordinality as i(item, posicao)
        left join ${procedimento} on ${procedimento.escritorioId} = ${escritorioId}
          and ${procedimento.id}::text = item->>'procedimento_id'
      ), '[]'::jsonb)`,
    })
    .from(ficha)
    .where(and(
      eq(ficha.escritorioId, escritorioId),
      eq(ficha.clienteId, clienteId),
      agendamentoId === null ? isNull(ficha.agendamentoId) : eq(ficha.agendamentoId, agendamentoId),
    ))
    .orderBy(sql`${ficha.original}->>'dt_inicio' desc nulls last`, ficha.id);
}

export async function lerAtendimento(ctx: Contexto, id: bigint) {
  const registro = await lerFichaAutorizada(ctx, id);
  const { escritorioId } = registro;
  const profissional = alias(pessoa, "profissional_atendimento");
  const procedimentoAntigo = atendimentoProcedimentoHistorico;
  const [cabecalho, historicos, procedimentos, anexos, padroes, contratos, fichasLegadas, procedimentosHistoricos] =
    await Promise.all([
      ctx.db
        .select({
          tipo: tipoAtendimento.codigo,
          cliente: pessoa.nome,
          profissional: profissional.nome,
          agenda: agenda.nome,
          observacao: agendamento.observacao,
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
            eq(pessoa.id, atendimento.clienteId),
          ),
        )
        .innerJoin(
          profissional,
          and(
            eq(profissional.escritorioId, escritorioId),
            eq(profissional.id, atendimento.profissionalId),
          ),
        )
        .leftJoin(
          agendamento,
          and(
            eq(agendamento.escritorioId, escritorioId),
            eq(agendamento.id, atendimento.agendamentoId),
          ),
        )
        .leftJoin(
          agenda,
          and(
            eq(agenda.escritorioId, escritorioId),
            eq(agenda.id, agendamento.agendaId),
          ),
        )
        .where(filtroAtendimento(escritorioId, id)),
      ctx.db
        .select()
        .from(atendimentoHistorico)
        .where(
          and(
            eq(atendimentoHistorico.escritorioId, escritorioId),
            eq(atendimentoHistorico.atendimentoId, id),
          ),
        )
        .orderBy(atendimentoHistorico.data, atendimentoHistorico.id),
      ctx.db
        .select({ item: atendimentoProcedimento, nome: procedimento.nome })
        .from(atendimentoProcedimento)
        .innerJoin(
          procedimento,
          and(
            eq(procedimento.escritorioId, escritorioId),
            eq(procedimento.id, atendimentoProcedimento.procedimentoId),
          ),
        )
        .where(
          and(
            eq(atendimentoProcedimento.escritorioId, escritorioId),
            eq(atendimentoProcedimento.atendimentoId, id),
          ),
        )
        .orderBy(atendimentoProcedimento.id),
      ctx.db
        .select({ item: anexo, nome: arquivo.nomeOriginal })
        .from(anexo)
        .innerJoin(
          arquivo,
          and(
            eq(arquivo.escritorioId, escritorioId),
            eq(arquivo.id, anexo.arquivoId),
          ),
        )
        .where(
          and(
            eq(anexo.escritorioId, escritorioId),
            eq(anexo.atendimentoId, id),
          ),
        )
        .orderBy(anexo.id),
      ctx.db
        .select({
          id: padraoAtendimentoDocumento.id,
          nome: padraoAtendimentoDocumento.nome,
        })
        .from(padraoAtendimentoDocumento)
        .where(
          and(
            eq(padraoAtendimentoDocumento.escritorioId, escritorioId),
            isNull(padraoAtendimentoDocumento.excluidoEm),
          ),
        )
        .orderBy(padraoAtendimentoDocumento.nome),
      ctx.db
        .select({
          id: atendimentoContrato.id,
          contratoId: atendimentoContrato.contratoId,
        })
        .from(atendimentoContrato)
        .where(
          and(
            eq(atendimentoContrato.escritorioId, escritorioId),
            eq(atendimentoContrato.atendimentoId, id),
          ),
        )
        .orderBy(atendimentoContrato.id),
      registro.agendamentoId === null
        ? []
        : lerFichasLegadas(ctx, registro.clienteId, registro.agendamentoId),
      ctx.db
        .select({
          id: procedimentoAntigo.id,
          nome: procedimento.nome,
          quantidade: sql<string | null>`${procedimentoAntigo.original}->>'quantidade'`,
          valor: sql<string | null>`${procedimentoAntigo.original}->>'valor'`,
          total: sql<string | null>`${procedimentoAntigo.original}->>'valor_total'`,
        })
        .from(procedimentoAntigo)
        .innerJoin(procedimento, and(
          eq(procedimento.escritorioId, escritorioId),
          eq(procedimento.id, procedimentoAntigo.procedimentoId),
        ))
        .where(and(
          eq(procedimentoAntigo.escritorioId, escritorioId),
          eq(procedimentoAntigo.atendimentoId, id),
        ))
        .orderBy(procedimentoAntigo.id),
    ]);
  return {
    registro,
    ...cabecalho[0],
    situacao: situacaoAtendimento(registro),
    historicos,
    procedimentos,
    procedimentosHistoricos,
    anexos,
    padroes,
    contratos,
    fichasLegadas,
  };
}

export async function finalizarAtendimento(ctx: Contexto, id: bigint) {
  exigirPermissaoAtendimento(ctx, "editar");
  const registro = await lerRegistro(ctx, id);
  if (registro.agendamentoId) {
    await exigirVinculo(ctx, ctx.db, registro);
    await alterarEstadoAgendamento(ctx, registro.agendamentoId, "finalizar");
    return lerRegistro(ctx, id);
  }
  return ctx.db.transaction(async (tx) =>
    mudarCicloAtendimento(
      tx,
      ctx,
      await bloquearRegistro(tx, ctx, id),
      "finalizar",
    ),
  );
}

export async function iniciarAtendimentoAgendado(ctx: Contexto, id: bigint) {
  exigirPermissaoAtendimento(ctx, "editar");
  return alterarEstadoAgendamento(ctx, id, "iniciar");
}

export async function reabrirAtendimento(ctx: Contexto, id: bigint) {
  exigirReabertura(ctx);
  const registro = await lerRegistro(ctx, id);
  if (registro.agendamentoId) {
    await alterarEstadoAgendamento(ctx, registro.agendamentoId, "reabrir");
    return lerRegistro(ctx, id);
  }
  return ctx.db.transaction(async (tx) =>
    mudarCicloAtendimento(
      tx,
      ctx,
      await bloquearRegistro(tx, ctx, id),
      "reabrir",
    ),
  );
}

async function exigirPessoa(
  tx: TxAtendimento,
  escritorioId: bigint,
  id: bigint,
  papel: "cliente" | "profissional",
) {
  const [registro] = await tx
    .select({ id: pessoa.id })
    .from(pessoa)
    .where(
      and(
        eq(pessoa.escritorioId, escritorioId),
        eq(pessoa.id, id),
        isNull(pessoa.excluidoEm),
        filtroPapelPessoa(tx, escritorioId, papel),
      ),
    );
  if (!registro)
    throw new ErroNegocio(
      "pessoa_nao_encontrada",
      "Pessoa não encontrada neste escritório.",
      404,
    );
}

export async function salvarAnotacao(ctx: Contexto, dados: Anotacao) {
  exigirPermissaoAtendimento(ctx, dados.id === undefined ? "criar" : "editar");
  const escritorioId = BigInt(ctx.escritorioId);
  const usuarioId = BigInt(ctx.usuario.id);
  return ctx.db.transaction(async (tx) => {
    const anterior =
      dados.id === undefined
        ? undefined
        : await bloquearRegistro(tx, ctx, dados.id);
    if (anterior) {
      if (anterior.agendamentoId)
        throw new ErroNegocio(
          "atendimento_agendado",
          "Procedimentos de atendimento agendado são somente leitura.",
          409,
        );
      garantirEditavel(anterior);
    }
    await exigirPessoa(tx, escritorioId, dados.clienteId, "cliente");
    const profissionalInformado =
      dados.profissionalId ?? anterior?.profissionalId;
    const [operador] = profissionalInformado
      ? []
      : await tx
          .select({ pessoaId: usuario.pessoaId })
          .from(usuario)
          .innerJoin(
            usuarioEscritorio,
            and(
              eq(usuarioEscritorio.escritorioId, escritorioId),
              eq(usuarioEscritorio.usuarioId, usuario.id),
            ),
          )
          .where(and(eq(usuario.id, usuarioId), eq(usuario.ativo, true)));
    const profissionalId = profissionalInformado ?? operador?.pessoaId;
    if (!profissionalId)
      throw new ErroNegocio(
        "profissional_obrigatorio",
        "Informe o profissional da anotação.",
        422,
      );
    await exigirPessoa(tx, escritorioId, profissionalId, "profissional");
    const inicio = dados.inicio ?? anterior?.dtInicio ?? ctx.agora;
    if (!Number.isFinite(inicio.getTime()) || inicio > ctx.agora)
      throw new ErroNegocio(
        "inicio_invalido",
        "Informe uma data de início válida, até o momento atual.",
        422,
      );
    const itens = dados.procedimentos ?? [];
    const ids = [...new Set(itens.map((item) => item.procedimentoId))];
    if (ids.length) {
      const ativos = await tx
        .select({ id: procedimento.id })
        .from(procedimento)
        .where(
          and(
            eq(procedimento.escritorioId, escritorioId),
            eq(procedimento.ativo, true),
            isNull(procedimento.excluidoEm),
            inArray(procedimento.id, ids),
          ),
        );
      if (ativos.length !== ids.length)
        throw new ErroNegocio(
          "procedimento_nao_encontrado",
          "Procedimento não encontrado.",
          404,
        );
    }
    const { linhas, total } = calcularProcedimentos(itens);
    const campos = {
      clienteId: dados.clienteId,
      profissionalId,
      dtInicio: inicio,
      dtFinal: ctx.agora,
      finalizadoEm: ctx.agora,
      finalizadoPor: usuarioId,
      valorTotal:
        anterior && dados.procedimentos === undefined
          ? anterior.valorTotal
          : total,
    };
    const [registro] = anterior
      ? await tx
          .update(atendimento)
          .set({ ...campos, atualizadoEm: ctx.agora, atualizadoPor: usuarioId })
          .where(filtroAtendimento(escritorioId, anterior.id))
          .returning()
      : await tx
          .insert(atendimento)
          .values({
            ...campos,
            escritorioId,
            tipoAtendimentoId: await idDoTipo(tx, "AVULSO"),
            criadoEm: ctx.agora,
            criadoPor: usuarioId,
          })
          .returning();
    if (!anterior || dados.procedimentos !== undefined) {
      if (anterior)
        await tx
          .delete(atendimentoProcedimento)
          .where(
            and(
              eq(atendimentoProcedimento.escritorioId, escritorioId),
              eq(atendimentoProcedimento.atendimentoId, registro.id),
            ),
          );
      await gravarProcedimentos(tx, registro, linhas, ctx);
    }
    await sincronizarContaAvulsa(tx, ctx, registro);
    if (dados.historico !== undefined) {
      const entrada = await inserirHistorico(
        tx,
        ctx,
        registro.id,
        ctx.agora,
        textoDoHistorico(dados.historico),
      );
      await registrarAuditoria(tx, ctx, {
        entidade: "atendimento_historico",
        entidadeId: entrada.id,
        acao: "criar",
        depois: { atendimentoId: registro.id, data: entrada.data },
      });
    }
    await registrarAuditoria(tx, ctx, {
      entidade: "atendimento",
      entidadeId: registro.id,
      acao: anterior ? "alterar" : "criar",
      antes: anterior,
      depois: registro,
    });
    return registro;
  });
}

function textoDoHistorico(valor: string) {
  // PENDENCIA PEND-039: a ficha apresenta o conteúdo armazenado como texto.
  const texto = valor.trim();
  if (!texto || texto.length > 50_000 || texto.includes("\0"))
    throw new ErroNegocio(
      "historico_invalido",
      "Informe o texto do histórico com até 50.000 caracteres.",
      422,
    );
  return texto;
}

async function inserirHistorico(
  tx: TxAtendimento,
  ctx: Contexto,
  atendimentoId: bigint,
  data: Date,
  historico: string,
) {
  const [registro] = await tx
    .insert(atendimentoHistorico)
    .values({
      data,
      historico,
      atendimentoId,
      escritorioId: BigInt(ctx.escritorioId),
      criadoEm: ctx.agora,
      criadoPor: BigInt(ctx.usuario.id),
    })
    .returning();
  return registro;
}

export async function salvarHistorico(
  ctx: Contexto,
  atendimentoId: bigint,
  dados: Historico,
) {
  const texto = textoDoHistorico(dados.historico);
  if (dados.data && !Number.isFinite(dados.data.getTime()))
    throw new ErroNegocio(
      "data_invalida",
      "Informe uma data válida para o histórico.",
      422,
    );
  return editarFicha(ctx, atendimentoId, async (tx, { escritorioId }) => {
    const usuarioId = BigInt(ctx.usuario.id);
    const filtro = and(
      eq(atendimentoHistorico.escritorioId, escritorioId),
      eq(atendimentoHistorico.atendimentoId, atendimentoId),
      dados.id === undefined
        ? undefined
        : eq(atendimentoHistorico.id, dados.id),
    );
    const [anterior] =
      dados.id === undefined
        ? []
        : await tx.select().from(atendimentoHistorico).where(filtro);
    if (dados.id !== undefined && !anterior) faltaAtendimento();
    const data = dados.data ?? anterior?.data ?? ctx.agora;
    const registro = anterior
      ? (
          await tx
            .update(atendimentoHistorico)
            .set({
              data,
              historico: texto,
              atualizadoEm: ctx.agora,
              atualizadoPor: usuarioId,
            })
            .where(filtro)
            .returning()
        )[0]
      : await inserirHistorico(tx, ctx, atendimentoId, data, texto);
    await tx
      .update(atendimento)
      .set({ atualizadoEm: ctx.agora, atualizadoPor: usuarioId })
      .where(filtroAtendimento(escritorioId, atendimentoId));
    await registrarAuditoria(tx, ctx, {
      entidade: "atendimento_historico",
      entidadeId: registro.id,
      acao: anterior ? "alterar" : "criar",
      antes: anterior && { atendimentoId, data: anterior.data },
      depois: { atendimentoId, data },
    });
    return registro;
  });
}

export async function adicionarAnexo(
  ctx: Contexto,
  atendimentoId: bigint,
  dados: { arquivoId: string; observacao?: string },
) {
  return editarFicha(ctx, atendimentoId, async (tx, { escritorioId }) => {
    const [ref] = await tx
      .select({ id: arquivo.id })
      .from(arquivo)
      .where(
        and(
          eq(arquivo.escritorioId, escritorioId),
          eq(arquivo.id, dados.arquivoId),
        ),
      );
    if (!ref)
      throw new ErroNegocio(
        "arquivo_nao_encontrado",
        "Arquivo não encontrado.",
        404,
      );
    return gravarAnexo(tx, ctx, atendimentoId, ref.id, dados.observacao);
  });
}

async function gravarAnexo(
  tx: TxAtendimento,
  ctx: Contexto,
  atendimentoId: bigint,
  arquivoId: string,
  observacao?: string,
) {
  const [registro] = await tx
    .insert(anexo)
    .values({
      escritorioId: BigInt(ctx.escritorioId),
      atendimentoId,
      arquivoId,
      observacao: observacao?.trim() || null,
      criadoEm: ctx.agora,
      criadoPor: BigInt(ctx.usuario.id),
    })
    .returning();
  await registrarAuditoria(tx, ctx, {
    entidade: "anexo",
    entidadeId: registro.id,
    acao: "criar",
    depois: { atendimentoId, arquivoId },
  });
  return registro;
}

export async function enviarAnexo(
  ctx: Contexto,
  atendimentoId: bigint,
  dados: { nome: string; bytes: Uint8Array; observacao?: string },
) {
  exigirPermissaoAtendimento(ctx, "editar");
  const registro = await lerRegistro(ctx, atendimentoId);
  await exigirVinculo(ctx, ctx.db, registro);
  garantirEditavel(registro);
  return salvarArquivo(
    ctx,
    { ...dados, maxBytes: MAX_ARQUIVO, permitidos: TIPOS_DOCUMENTO },
    async (tx, arquivoId) => {
      const atual = await bloquearRegistro(tx, ctx, atendimentoId);
      await exigirVinculo(ctx, tx, atual);
      garantirEditavel(atual);
      await gravarAnexo(tx, ctx, atendimentoId, arquivoId, dados.observacao);
    },
  );
}

export async function baixarAnexo(
  ctx: Contexto,
  atendimentoId: bigint,
  id: bigint,
) {
  const { escritorioId } = await lerFichaAutorizada(ctx, atendimentoId);
  const [vinculo] = await ctx.db
    .select({ arquivoId: anexo.arquivoId })
    .from(anexo)
    .where(
      and(
        eq(anexo.escritorioId, escritorioId),
        eq(anexo.atendimentoId, atendimentoId),
        eq(anexo.id, id),
      ),
    );
  if (!vinculo)
    throw new ErroNegocio("anexo_nao_encontrado", "Anexo não encontrado.", 404);
  return abrirArquivo(ctx, vinculo.arquivoId, async (registro) => {
    const [atual] = await ctx.db
      .select({ id: anexo.id })
      .from(anexo)
      .where(
        and(
          eq(anexo.escritorioId, escritorioId),
          eq(anexo.atendimentoId, atendimentoId),
          eq(anexo.id, id),
          eq(anexo.arquivoId, registro.id),
        ),
      );
    return Boolean(atual);
  });
}

export async function removerAnexo(
  ctx: Contexto,
  atendimentoId: bigint,
  id: bigint,
) {
  return editarFicha(
    ctx,
    atendimentoId,
    async (tx, { escritorioId }) => {
      const [registro] = await tx
        .delete(anexo)
        .where(
          and(
            eq(anexo.escritorioId, escritorioId),
            eq(anexo.atendimentoId, atendimentoId),
            eq(anexo.id, id),
          ),
        )
        .returning();
      if (!registro)
        throw new ErroNegocio(
          "anexo_nao_encontrado",
          "Anexo não encontrado.",
          404,
        );
      await registrarAuditoria(tx, ctx, {
        entidade: "anexo",
        entidadeId: registro.id,
        acao: "excluir",
        antes: { atendimentoId, arquivoId: registro.arquivoId },
      });
    },
    "excluir",
  );
}
