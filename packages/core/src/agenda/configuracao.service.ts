import {
  agenda,
  agendaProfissional,
  agendamento,
  estadoAgenda,
  pessoa,
  procedimento,
  tipoCompromisso,
} from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import type {
  cadastroAgenda,
  cadastroEstadoAgenda,
  cadastroTipoCompromisso,
} from "@curciol/shared/agenda";
import { and, eq, inArray, isNull } from "drizzle-orm";
import type { z } from "zod";
import { registrarAuditoria } from "../auditoria.ts";
import type { Contexto } from "../contexto.ts";
import { filtroPapelPessoa } from "../pessoas/leitura.service.ts";
import { agendaAusente } from "./leitura.service.ts";

export type CatalogoAgenda = "agendas" | "estados" | "tipos";
const tabelas = {
  agendas: agenda,
  estados: estadoAgenda,
  tipos: tipoCompromisso,
} as const;
type DadosAgenda = z.input<typeof cadastroAgenda>;
type DadosEstado = z.input<typeof cadastroEstadoAgenda>;
type DadosTipo = z.input<typeof cadastroTipoCompromisso>;
function invalido(mensagem: string): never {
  throw new ErroNegocio("configuracao_agenda_invalida", mensagem, 422);
}

export async function listarConfiguracaoAgenda(
  ctx: Contexto,
  tipo: CatalogoAgenda,
) {
  const tabela = tabelas[tipo];
  const e = BigInt(ctx.escritorioId);
  const itens = await ctx.db
    .select()
    .from(tabela)
    .where(and(eq(tabela.escritorioId, e), isNull(tabela.excluidoEm)))
    .orderBy(tabela.nome, tabela.id);
  if (tipo !== "agendas") return { itens };
  const [profissionais, procedimentos, relacionados] = await Promise.all([
    ctx.db
      .select({ id: pessoa.id, nome: pessoa.nome })
      .from(pessoa)
      .where(
        and(
          eq(pessoa.escritorioId, e),
          isNull(pessoa.excluidoEm),
          filtroPapelPessoa(ctx.db, e, "profissional"),
        ),
      )
      .orderBy(pessoa.nome),
    ctx.db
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
    ctx.db
      .select({
        agendaId: agendaProfissional.agendaId,
        pessoaId: agendaProfissional.profissionalId,
        manipulaAtendimento: agendaProfissional.manipulaAtendimento,
      })
      .from(agendaProfissional)
      .where(eq(agendaProfissional.escritorioId, e)),
  ]);
  return { itens, profissionais, procedimentos, relacionados };
}

export async function salvarConfiguracaoAgenda(
  ctx: Contexto,
  tipo: "agendas",
  dados: DadosAgenda,
  id?: bigint,
): Promise<unknown>;
export async function salvarConfiguracaoAgenda(
  ctx: Contexto,
  tipo: "estados",
  dados: DadosEstado,
  id?: bigint,
): Promise<unknown>;
export async function salvarConfiguracaoAgenda(
  ctx: Contexto,
  tipo: "tipos",
  dados: DadosTipo,
  id?: bigint,
): Promise<unknown>;
export async function salvarConfiguracaoAgenda(
  ctx: Contexto,
  tipo: CatalogoAgenda,
  dados: DadosAgenda | DadosEstado | DadosTipo,
  id?: bigint,
) {
  const e = BigInt(ctx.escritorioId);
  const usuarioId = BigInt(ctx.usuario.id);
  const cadastro = {
    escritorioId: e,
    criadoPor: usuarioId,
    criadoEm: ctx.agora,
  };
  const alteracao = { atualizadoPor: usuarioId, atualizadoEm: ctx.agora };
  const tabela = tabelas[tipo];
  return ctx.db.transaction(async (tx) => {
    const [anterior] =
      id === undefined
        ? []
        : await tx
            .select()
            .from(tabela)
            .where(
              and(
                eq(tabela.escritorioId, e),
                eq(tabela.id, id),
                isNull(tabela.excluidoEm),
              ),
            )
            .for("update");
    if (id !== undefined && !anterior) agendaAusente();
    let registro;
    if (tipo === "agendas" && "profissionalId" in dados) {
      const {
        relacionados,
        relacionadosComAtendimento,
        profissionalId,
        procedimentoId,
        ...campos
      } = dados;
      if (campos.horarioInicial >= campos.horarioFinal)
        invalido("O início do expediente deve ser anterior ao fim.");
      const inicio = campos.horarioInicioIntervalo;
      const fim = campos.horarioFimIntervalo;
      if ((inicio === null) !== (fim === null))
        invalido("Preencha o início e o fim do intervalo.");
      if (
        inicio &&
        fim &&
        (inicio >= fim ||
          inicio < campos.horarioInicial ||
          fim > campos.horarioFinal)
      )
        invalido(
          "O intervalo deve estar dentro do expediente e terminar depois do início.",
        );
      const principal = BigInt(profissionalId);
      const outros = [...new Set(relacionados.map(BigInt))].filter(
        (p) => p !== principal,
      );
      const autorizados = await tx
        .select({ id: pessoa.id })
        .from(pessoa)
        .where(
          and(
            eq(pessoa.escritorioId, e),
            inArray(pessoa.id, [principal, ...outros]),
            isNull(pessoa.excluidoEm),
            filtroPapelPessoa(tx, e, "profissional"),
          ),
        );
      if (autorizados.length !== outros.length + 1) agendaAusente();
      const idProcedimento = procedimentoId ? BigInt(procedimentoId) : null;
      if (idProcedimento !== null) {
        const [encontrado] = await tx
          .select({ id: procedimento.id })
          .from(procedimento)
          .where(
            and(
              eq(procedimento.escritorioId, e),
              eq(procedimento.id, idProcedimento),
              isNull(procedimento.excluidoEm),
            ),
          );
        if (!encontrado) agendaAusente();
      }
      const anteriorVinculos = anterior
        ? await tx
            .select({
              pessoaId: agendaProfissional.profissionalId,
              manipulaAtendimento: agendaProfissional.manipulaAtendimento,
            })
            .from(agendaProfissional)
            .where(
              and(
                eq(agendaProfissional.escritorioId, e),
                eq(agendaProfissional.agendaId, anterior.id),
              ),
            )
        : [];
      const anterioresComAtendimento = anteriorVinculos
        .filter(({ manipulaAtendimento }) => manipulaAtendimento)
        .map(({ pessoaId }) => pessoaId);
      const autorizadosParaAtendimento = new Set(
        relacionadosComAtendimento?.map(BigInt) ?? anterioresComAtendimento,
      );
      const outrosComAtendimento = outros.filter((p) =>
        autorizadosParaAtendimento.has(p),
      );
      const valores = {
        ...campos,
        profissionalId: principal,
        procedimentoId: idProcedimento,
        dias: [...new Set(campos.dias)].sort((a, b) => a - b),
      };
      const [linha] = anterior
        ? await tx
            .update(agenda)
            .set({ ...valores, ...alteracao })
            .where(and(eq(agenda.escritorioId, e), eq(agenda.id, anterior.id)))
            .returning()
        : await tx
            .insert(agenda)
            .values({ ...valores, ...cadastro })
            .returning();
      await tx
        .delete(agendaProfissional)
        .where(
          and(
            eq(agendaProfissional.escritorioId, e),
            eq(agendaProfissional.agendaId, linha.id),
          ),
        );
      if (outros.length)
        await tx.insert(agendaProfissional).values(
          outros.map((profissionalId) => ({
            escritorioId: e,
            agendaId: linha.id,
            profissionalId,
            manipulaAtendimento: autorizadosParaAtendimento.has(profissionalId),
          })),
        );
      await registrarAuditoria(tx, ctx, {
        entidade: "agenda",
        entidadeId: linha.id,
        acao: anterior ? "alterar" : "criar",
        antes: anterior
          ? {
              ...anterior,
              relacionados: anteriorVinculos.map(({ pessoaId }) => pessoaId),
              relacionadosComAtendimento: anterioresComAtendimento,
            }
          : undefined,
        depois: {
          ...linha,
          relacionados: outros,
          relacionadosComAtendimento: outrosComAtendimento,
        },
      });
      return linha;
    } else if (tipo === "estados" && anterior && "inicial" in dados) {
      [registro] = await tx
        .update(estadoAgenda)
        .set({ ...dados, ...alteracao })
        .where(
          and(
            eq(estadoAgenda.escritorioId, e),
            eq(estadoAgenda.id, anterior.id),
          ),
        )
        .returning();
    } else if (tipo === "tipos") {
      [registro] = anterior
        ? await tx
            .update(tipoCompromisso)
            .set({ nome: dados.nome, ...alteracao })
            .where(
              and(
                eq(tipoCompromisso.escritorioId, e),
                eq(tipoCompromisso.id, anterior.id),
              ),
            )
            .returning()
        : await tx
            .insert(tipoCompromisso)
            .values({ nome: dados.nome, ...cadastro })
            .returning();
    } else {
      invalido("Escolha um estado existente para editar.");
    }
    await registrarAuditoria(tx, ctx, {
      entidade: tipo === "estados" ? "estado_agenda" : "tipo_compromisso",
      entidadeId: registro.id,
      acao: anterior ? "alterar" : "criar",
      antes: anterior,
      depois: registro,
    });
    return registro;
  });
}

export async function inativarConfiguracaoAgenda(
  ctx: Contexto,
  tipo: Exclude<CatalogoAgenda, "estados">,
  id: bigint,
) {
  const e = BigInt(ctx.escritorioId);
  const tabela = tabelas[tipo];
  return ctx.db.transaction(async (tx) => {
    const filtro = and(
      eq(tabela.escritorioId, e),
      eq(tabela.id, id),
      isNull(tabela.excluidoEm),
    );
    const [antes] = await tx.select().from(tabela).where(filtro).for("update");
    if (!antes) agendaAusente();
    if (tipo === "agendas") {
      const [emUso] = await tx
        .select({ id: agendamento.id })
        .from(agendamento)
        .where(
          and(
            eq(agendamento.escritorioId, e),
            eq(agendamento.agendaId, id),
            isNull(agendamento.excluidoEm),
          ),
        )
        .limit(1);
      if (emUso)
        throw new ErroNegocio(
          "agenda_em_uso",
          "A agenda tem agendamentos vinculados.",
          409,
        );
    }
    const [depois] = await tx
      .update(tabela)
      .set({
        excluidoEm: ctx.agora,
        atualizadoEm: ctx.agora,
        atualizadoPor: BigInt(ctx.usuario.id),
      })
      .where(filtro)
      .returning();
    await registrarAuditoria(tx, ctx, {
      entidade: tipo === "agendas" ? "agenda" : "tipo_compromisso",
      entidadeId: id,
      acao: "excluir",
      antes,
      depois,
    });
    return depois;
  });
}
