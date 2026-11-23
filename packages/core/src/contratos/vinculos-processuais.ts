import {
  contrato,
  contratoPessoa,
  contratoProcesso,
  pessoa,
} from "@curciol/db/schema";
import { and, asc, eq, inArray, isNull, notInArray } from "drizzle-orm";
import type { Contexto } from "../contexto.ts";
import { exigir, temPermissao } from "../autorizacao.ts";
import { registrarAuditoria } from "../auditoria.ts";
import type {
  ConsultaProcessual,
  ContratosProcessuais,
  TxProcessual,
} from "../processos/dados-processo.ts";
import { autorContrato, visibilidadeContrato } from "./dados-contrato.ts";

export function vinculosDoContrato(escritorioId: bigint, contratoId: bigint) {
  return and(
    eq(contratoProcesso.escritorioId, escritorioId),
    eq(contratoProcesso.contratoId, contratoId),
  );
}

function vinculosDoProcesso(escritorioId: bigint, processoId: bigint) {
  return and(
    eq(contratoProcesso.escritorioId, escritorioId),
    eq(contratoProcesso.processoId, processoId),
  );
}

function joinClientes() {
  return and(
    eq(contratoPessoa.escritorioId, contratoProcesso.escritorioId),
    eq(contratoPessoa.contratoId, contratoProcesso.contratoId),
  );
}

export const contratosProcessuais: ContratosProcessuais = {
  async buscar(tx, escritorioId, contratoId) {
    const [registro] = await tx
      .select()
      .from(contrato)
      .where(
        and(
          eq(contrato.escritorioId, escritorioId),
          eq(contrato.id, contratoId),
        ),
      );
    return registro ?? null;
  },
  async listarIds(tx, escritorioId, processoId) {
    const rows = await tx
      .select({ id: contratoProcesso.contratoId })
      .from(contratoProcesso)
      .where(vinculosDoProcesso(escritorioId, processoId))
      .orderBy(contratoProcesso.id);
    return rows.map(({ id }) => id);
  },
  async substituir(tx, escritorioId, processoId, ids, ctx) {
    const removidos = await tx
      .delete(contratoProcesso)
      .where(
        and(
          vinculosDoProcesso(escritorioId, processoId),
          ids.length ? notInArray(contratoProcesso.contratoId, ids) : undefined,
        ),
      )
      .returning();
    const inseridos = ids.length
      ? await tx
          .insert(contratoProcesso)
          .values(
            ids.map((contratoId) => ({
              escritorioId,
              contratoId,
              processoId,
              criadoEm: ctx.agora,
              criadoPor: autorContrato(ctx),
            })),
          )
          .onConflictDoNothing()
          .returning()
      : [];
    for (const antes of removidos)
      await registrarAuditoria(tx, ctx, {
        entidade: "contrato_processo",
        entidadeId: antes.id,
        acao: "excluir",
        antes,
      });
    for (const depois of inseridos)
      await registrarAuditoria(tx, ctx, {
        entidade: "contrato_processo",
        entidadeId: depois.id,
        acao: "criar",
        depois,
      });
  },
  async propagar(tx, escritorioId, processoId, dados) {
    const ids = tx
      .select({ id: contratoProcesso.contratoId })
      .from(contratoProcesso)
      .where(vinculosDoProcesso(escritorioId, processoId));
    await tx
      .update(contrato)
      .set(dados)
      .where(
        and(eq(contrato.escritorioId, escritorioId), inArray(contrato.id, ids)),
      );
  },
  async processosDoCliente(tx, escritorioId, clienteId) {
    const rows = await tx
      .selectDistinct({ id: contratoProcesso.processoId })
      .from(contratoProcesso)
      .innerJoin(contratoPessoa, joinClientes())
      .where(
        and(
          eq(contratoProcesso.escritorioId, escritorioId),
          eq(contratoPessoa.clienteId, clienteId),
        ),
      );
    return rows.map(({ id }) => id);
  },
  async processoDoContrato(tx, escritorioId, contratoId) {
    const [row] = await tx
      .select({ id: contratoProcesso.processoId })
      .from(contratoProcesso)
      .where(vinculosDoContrato(escritorioId, contratoId))
      .orderBy(contratoProcesso.id)
      .limit(1);
    return row?.id ?? null;
  },
};

export function contratosParaProcessos(ctx: Contexto): ContratosProcessuais {
  return {
    ...contratosProcessuais,
    async buscar(tx, escritorioId, contratoId) {
      if (
        escritorioId !== BigInt(ctx.escritorioId) ||
        !temPermissao(ctx, "contratos:ver")
      )
        return null;
      const [registro] = await tx
        .select()
        .from(contrato)
        .where(
          and(
            eq(contrato.escritorioId, escritorioId),
            eq(contrato.id, contratoId),
            visibilidadeContrato(tx, ctx),
          ),
        );
      return registro ?? null;
    },
    async substituir(tx, escritorioId, processoId, ids, autor) {
      if (escritorioId !== BigInt(ctx.escritorioId)) return;
      if (!temPermissao(ctx, "contratos:ver")) return;
      const existentes = await consultarContratosDoProcesso(
        tx,
        ctx,
        processoId,
      );
      const visiveis = new Set(existentes.map(({ id }) => id));
      if (ids.length === visiveis.size && ids.every((id) => visiveis.has(id)))
        return;
      exigir(ctx, "contratos:editar");
      const todos = await contratosProcessuais.listarIds(
        tx,
        escritorioId,
        processoId,
      );
      const ocultos = todos.filter((id) => !visiveis.has(id));
      await contratosProcessuais.substituir(
        tx,
        escritorioId,
        processoId,
        [...ocultos, ...ids],
        autor,
      );
    },
  };
}

export async function clientesDoProcesso(
  tx: TxProcessual,
  escritorioId: bigint,
  processoId: bigint,
) {
  const rows = await tx
    .selectDistinct({ id: pessoa.id, nome: pessoa.nome })
    .from(contratoProcesso)
    .innerJoin(contratoPessoa, joinClientes())
    .innerJoin(
      pessoa,
      and(
        eq(pessoa.escritorioId, contratoPessoa.escritorioId),
        eq(pessoa.id, contratoPessoa.clienteId),
      ),
    )
    .where(
      and(
        vinculosDoProcesso(escritorioId, processoId),
        isNull(pessoa.excluidoEm),
      ),
    )
    .orderBy(asc(pessoa.nome), asc(pessoa.id));
  return rows.map(({ id }) => id);
}

function consultarContratosDoProcesso(
  db: ConsultaProcessual,
  ctx: Contexto,
  processoId: bigint,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  return db
    .select({
      id: contrato.id,
      numero: contrato.numero,
      objeto: contrato.objeto,
    })
    .from(contratoProcesso)
    .innerJoin(
      contrato,
      and(
        eq(contrato.escritorioId, contratoProcesso.escritorioId),
        eq(contrato.id, contratoProcesso.contratoId),
      ),
    )
    .where(
      and(
        vinculosDoProcesso(escritorioId, processoId),
        visibilidadeContrato(db, ctx),
      ),
    )
    .orderBy(asc(contrato.numero), asc(contrato.id));
}

export async function contratosDoProcesso(ctx: Contexto, processoId: bigint) {
  if (!temPermissao(ctx, "contratos:ver")) return [];
  return consultarContratosDoProcesso(ctx.db, ctx, processoId);
}

export async function contratosDoCliente(
  db: ConsultaProcessual,
  ctx: Contexto,
  escopo: { escritorioId: bigint; clienteId: bigint },
  contratoId?: bigint,
) {
  if (
    escopo.escritorioId !== BigInt(ctx.escritorioId) ||
    !temPermissao(ctx, "contratos:ver")
  )
    return [];
  return db
    .selectDistinct({
      id: contrato.id,
      numero: contrato.numero,
      objeto: contrato.objeto,
    })
    .from(contratoPessoa)
    .innerJoin(
      contrato,
      and(
        eq(contrato.escritorioId, contratoPessoa.escritorioId),
        eq(contrato.id, contratoPessoa.contratoId),
      ),
    )
    .where(
      and(
        eq(contratoPessoa.escritorioId, escopo.escritorioId),
        eq(contratoPessoa.clienteId, escopo.clienteId),
        visibilidadeContrato(db, ctx),
        contratoId === undefined
          ? undefined
          : eq(contratoPessoa.contratoId, contratoId),
      ),
    )
    .orderBy(asc(contrato.numero), asc(contrato.id));
}
