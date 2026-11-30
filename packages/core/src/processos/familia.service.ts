import { processoVinculo } from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, eq, or, sql } from "drizzle-orm";
import { registrarAuditoria } from "../auditoria.ts";
import type { Contexto } from "../contexto.ts";
import {
  autorProcessual,
  lerProcesso,
  transacaoProcessual,
  type ConsultaProcessual,
  type ContextoRegistroProcessual,
  type ContratosProcessuais,
  type TxProcessual,
} from "./dados-processo.ts";

type Ancestral = {
  id: bigint;
  nivel: number;
  exibirCliente: boolean;
  numeroCnjNumero: string | null;
  descricaoPreProcesso: string | null;
};

const LIMITE_ANCESTRAIS = 50;

async function ancestrais(
  db: ConsultaProcessual,
  escritorioId: bigint,
  ids: bigint[],
) {
  if (!ids.length) return [];
  const linhas = await db.execute<{
    origem: string;
    id: string;
    nivel: number;
    visivel: boolean;
    numero: string | null;
    descricao: string | null;
  }>(sql`
    with recursive arvore as (
      select p.id as origem, p.id, 0 as nivel, array[p.id] as caminho
      from processo p
      where p.escritorio_id = ${escritorioId}
        and p.id = any(array[${sql.join(
          ids.map((id) => sql`${id}`),
          sql`, `,
        )}]::bigint[])
      union all
      select a.origem, v.processo_principal_id, a.nivel + 1, a.caminho || v.processo_principal_id
      from arvore a
      join processo_vinculo v on v.escritorio_id = ${escritorioId} and v.processo_incidente_id = a.id
      where a.nivel <= ${LIMITE_ANCESTRAIS} and not (v.processo_principal_id = any(a.caminho))
    )
    select a.origem, p.id, a.nivel, p.exibir_cliente as visivel,
      p.numero_cnj_numero as numero, p.descricao_pre_processo as descricao
    from arvore a
    join processo p on p.escritorio_id = ${escritorioId} and p.id = a.id
    order by a.origem, a.nivel, a.id
  `);
  return linhas.map((p) => ({
    origem: BigInt(p.origem),
    id: BigInt(p.id),
    nivel: p.nivel,
    exibirCliente: p.visivel,
    numeroCnjNumero: p.numero,
    descricaoPreProcesso: p.descricao,
  }));
}

export async function ancestraisDoProcesso(ctx: Contexto, id: bigint) {
  const escritorioId = BigInt(ctx.escritorioId);
  await lerProcesso(ctx.db, escritorioId, id);
  return (await ancestrais(ctx.db, escritorioId, [id])).filter(
    ({ nivel }) => nivel > 0 && nivel <= LIMITE_ANCESTRAIS,
  );
}

export async function bloqueioDeExibicao(
  db: ConsultaProcessual,
  escritorioId: bigint,
  id: bigint,
  incluirProprio = false,
) {
  const arvore = await ancestrais(db, escritorioId, [id]);
  const ocultos = arvore.filter(
    (a) => (incluirProprio || a.nivel > 0) && !a.exibirCliente,
  );
  return {
    primeiroOculto: ocultos.at(0) ?? null,
    reexibir: ocultos.at(-1) ?? null,
    completo: (arvore.at(-1)?.nivel ?? 0) <= LIMITE_ANCESTRAIS,
  };
}

export async function visibilidadeDoProcesso(ctx: Contexto, id: bigint) {
  const escritorioId = BigInt(ctx.escritorioId);
  const registro = await lerProcesso(ctx.db, escritorioId, id);
  const bloqueio = await bloqueioDeExibicao(ctx.db, escritorioId, id);
  return {
    ...bloqueio,
    liberada:
      registro.exibirCliente && bloqueio.completo && !bloqueio.primeiroOculto,
  };
}

export async function familiaVisivel(
  ctx: Pick<Contexto, "db" | "escritorioId">,
  topoId: bigint,
  clienteId: bigint,
  contratos: Pick<ContratosProcessuais, "processosDoCliente">,
) {
  return (await familiasDoCliente(ctx, clienteId, contratos)).get(topoId) ?? [];
}

export async function familiasDoCliente(
  ctx: { db: ConsultaProcessual; escritorioId: number | bigint },
  clienteId: bigint,
  contratos: Pick<ContratosProcessuais, "processosDoCliente">,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const ids = [
    ...new Set(
      await contratos.processosDoCliente(ctx.db, escritorioId, clienteId),
    ),
  ];
  const arvores = new Map<bigint, Ancestral[]>();
  for (const { origem, ...ancestral } of await ancestrais(
    ctx.db,
    escritorioId,
    ids,
  )) {
    const arvore = arvores.get(origem) ?? [];
    arvore.push(ancestral);
    arvores.set(origem, arvore);
  }
  const visiveis = new Map(
    [...arvores].filter(([, arvore]) =>
      arvore.every((a) => a.exibirCliente && a.nivel <= LIMITE_ANCESTRAIS),
    ),
  );
  const familias = new Map<bigint, bigint[]>();
  for (const [id, arvore] of visiveis) {
    const temAncestralVisivel = arvore.slice(1).some(({ id: ancestral }) => {
      const caminho = visiveis.get(ancestral);
      return caminho && (ancestral < id || !caminho.some((a) => a.id === id));
    });
    if (!temAncestralVisivel) familias.set(id, [id]);
  }
  for (const [id, arvore] of visiveis) {
    for (const ancestral of new Set(arvore.slice(1).map((a) => a.id)))
      familias.get(ancestral)?.push(id);
  }
  return familias;
}

export type VinculoProcessual = { principalId: bigint; incidenteId: bigint };

export async function garantirVinculoPrincipal(
  tx: TxProcessual,
  ctx: ContextoRegistroProcessual,
  ids: VinculoProcessual,
  modo: "explicito" | "automatico",
) {
  const { principalId, incidenteId } = ids;
  if (principalId <= 0n || incidenteId <= 0n || principalId === incidenteId) {
    if (modo === "automatico") return null;
    throw new ErroNegocio(
      "vinculo_invalido",
      "Não é possível vincular um processo a ele mesmo.",
      422,
    );
  }
  const escritorioId = BigInt(ctx.escritorioId);
  await lerProcesso(tx, escritorioId, principalId);
  await lerProcesso(tx, escritorioId, incidenteId);
  const [existente] = await tx
    .select()
    .from(processoVinculo)
    .where(
      and(
        eq(processoVinculo.escritorioId, escritorioId),
        eq(processoVinculo.processoIncidenteId, incidenteId),
      ),
    );
  if (existente?.processoPrincipalId === principalId) return existente;
  if (existente) {
    if (modo === "automatico") return null;
    throw new ErroNegocio(
      "processo_ja_tem_principal",
      "Não é possível adicionar mais de um processo principal.",
      409,
    );
  }
  const caminho = await ancestrais(tx, escritorioId, [principalId]);
  if (
    caminho.some((a) => a.id === incidenteId) ||
    (caminho.at(-1)?.nivel ?? 0) >= LIMITE_ANCESTRAIS
  ) {
    if (modo === "automatico") return null;
    throw new ErroNegocio(
      "familia_invalida",
      "O vínculo criaria um ciclo ou excederia o limite da família.",
      409,
    );
  }
  const [novo] = await tx
    .insert(processoVinculo)
    .values({
      escritorioId,
      processoPrincipalId: principalId,
      processoIncidenteId: incidenteId,
      criadoEm: ctx.agora,
      criadoPor: autorProcessual(ctx),
    })
    .onConflictDoNothing({
      target: [
        processoVinculo.escritorioId,
        processoVinculo.processoIncidenteId,
      ],
    })
    .returning();
  if (!novo) {
    if (modo === "automatico") return null;
    throw new ErroNegocio(
      "processo_ja_tem_principal",
      "Não é possível adicionar mais de um processo principal.",
      409,
    );
  }
  await registrarAuditoria(tx, ctx, {
    entidade: "processo_vinculo",
    entidadeId: novo.id,
    acao: "criar",
    depois: novo,
  });
  return novo;
}

export function vincularProcessos(ctx: Contexto, ids: VinculoProcessual) {
  return transacaoProcessual(ctx, (tx) =>
    garantirVinculoPrincipal(tx, ctx, ids, "explicito"),
  );
}

export async function desvincularProcessos(
  ctx: Contexto,
  id: bigint,
  processoId?: bigint,
) {
  return transacaoProcessual(ctx, async (tx, escritorioId) => {
    const [anterior] = await tx
      .delete(processoVinculo)
      .where(
        and(
          eq(processoVinculo.escritorioId, escritorioId),
          eq(processoVinculo.id, id),
          processoId === undefined
            ? undefined
            : or(
                eq(processoVinculo.processoPrincipalId, processoId),
                eq(processoVinculo.processoIncidenteId, processoId),
              ),
        ),
      )
      .returning();
    if (!anterior)
      throw new ErroNegocio(
        "vinculo_nao_encontrado",
        "Vínculo não encontrado.",
        404,
      );
    await registrarAuditoria(tx, ctx, {
      entidade: "processo_vinculo",
      entidadeId: id,
      acao: "excluir",
      antes: anterior,
    });
  });
}
