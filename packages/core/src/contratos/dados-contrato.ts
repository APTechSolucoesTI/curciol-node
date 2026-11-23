import {
  area,
  assunto,
  contrato,
  contratoRepasse,
  contratoStatus,
  envolvimento,
  pessoa,
  tipoProcesso,
  usuario,
} from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { Money } from "@curciol/shared/money";
import { and, eq, exists, isNull, sql } from "drizzle-orm";
import { temPermissao } from "../autorizacao.ts";
import type { Contexto } from "../contexto.ts";
import type {
  ConsultaProcessual,
  TxProcessual,
} from "../processos/dados-processo.ts";
import { contratoInvalido } from "./pagamentos.ts";

export type StatusContrato = NonNullable<
  typeof contratoStatus.$inferSelect.codigo
>;
export type ClassificacaoContrato = Pick<
  typeof contrato.$inferInsert,
  "tipoProcessoId" | "envolvimentoId" | "areaId" | "assuntoId"
>;

const nomesStatus = {
  gerado: "Gerado",
  assinado: "Assinado",
  cancelado: "Cancelado",
};

export function contratoNaoEncontrado(): never {
  throw new ErroNegocio(
    "contrato_nao_encontrado",
    "Contrato não encontrado.",
    404,
  );
}

export function conflitoContrato(mensagem: string): never {
  throw new ErroNegocio("contrato_em_conflito", mensagem, 409);
}

export function autorContrato(ctx: Contexto) {
  return BigInt(ctx.usuario.id);
}

export function filtroContrato(escritorioId: bigint, id: bigint) {
  return and(eq(contrato.escritorioId, escritorioId), eq(contrato.id, id));
}

export function joinStatusContrato() {
  return and(
    eq(contratoStatus.escritorioId, contrato.escritorioId),
    eq(contratoStatus.id, contrato.contratoStatusId),
  );
}

export function visibilidadeContrato(db: ConsultaProcessual, ctx: Contexto) {
  if (temPermissao(ctx, "contratos:ver-todos")) return undefined;
  return exists(
    db
      .select({ id: contratoRepasse.id })
      .from(contratoRepasse)
      .innerJoin(
        pessoa,
        and(
          eq(pessoa.id, contratoRepasse.pessoaId),
          eq(pessoa.escritorioId, contratoRepasse.escritorioId),
          isNull(pessoa.excluidoEm),
        ),
      )
      .innerJoin(usuario, eq(usuario.pessoaId, pessoa.id))
      .where(
        and(
          eq(contratoRepasse.escritorioId, contrato.escritorioId),
          eq(contratoRepasse.contratoId, contrato.id),
          eq(usuario.id, autorContrato(ctx)),
        ),
      ),
  );
}

export async function buscarContrato(
  db: ConsultaProcessual,
  ctx: Contexto,
  id: bigint,
) {
  const [registro] = await db
    .select({ registro: contrato, status: contratoStatus.codigo })
    .from(contrato)
    .leftJoin(contratoStatus, joinStatusContrato())
    .where(
      and(
        filtroContrato(BigInt(ctx.escritorioId), id),
        visibilidadeContrato(db, ctx),
      ),
    );
  if (!registro) contratoNaoEncontrado();
  return { ...registro.registro, status: registro.status };
}

export async function obterStatusContrato(
  tx: TxProcessual,
  ctx: Contexto,
  codigo: StatusContrato,
) {
  if (!Object.hasOwn(nomesStatus, codigo))
    contratoInvalido("Informe um status de contrato válido.");
  const escritorioId = BigInt(ctx.escritorioId);
  const filtro = and(
    eq(contratoStatus.escritorioId, escritorioId),
    eq(contratoStatus.codigo, codigo),
  );
  const [existente] = await tx.select().from(contratoStatus).where(filtro);
  if (existente) {
    if (existente.excluidoEm)
      conflitoContrato("O status escolhido está inativo.");
    return existente.id;
  }
  const [novo] = await tx
    .insert(contratoStatus)
    .values({
      escritorioId,
      codigo,
      nome: nomesStatus[codigo],
      criadoEm: ctx.agora,
      criadoPor: autorContrato(ctx),
    })
    .returning({ id: contratoStatus.id });
  return novo.id;
}

export async function proximoNumeroContrato(
  tx: TxProcessual,
  escritorioId: bigint,
  ano: number,
) {
  const formato = `^[0-9]+/${ano}$`;
  const [resultado] = await tx
    .select({
      maior: sql<string>`coalesce(max(case when ${contrato.numero} ~ ${formato} then split_part(${contrato.numero}, '/', 1)::numeric end), 0)::text`,
    })
    .from(contrato)
    .where(eq(contrato.escritorioId, escritorioId));
  return `${(BigInt(resultado.maior) + 1n).toString().padStart(7, "0")}/${ano}`;
}

export function validarPercentuais<T extends { percentual?: string | null }>(
  linhas: T[],
  rotulo: string,
) {
  const normalizadas = linhas.map((linha) => {
    const valor = linha.percentual
      ?.trim()
      .replace(/\s*%$/u, "")
      .replace(",", ".");
    if (
      valor &&
      (!/^\d+(?:\.\d{1,8})?$/u.test(valor) ||
        Money.of(valor).compare("100") > 0)
    )
      contratoInvalido(`Informe um percentual de ${rotulo} entre 0 e 100.`);
    return { ...linha, percentual: valor || null };
  });
  const total = normalizadas.reduce(
    (soma, linha) => soma.plus(linha.percentual ?? "0"),
    Money.of("0"),
  );
  if (
    !total.isZero() &&
    (total.compare("99.9999") < 0 || total.compare("100.0001") > 0)
  )
    contratoInvalido(
      `A soma do percentual de ${rotulo} deve ser igual a 100. Total atual: ${total.toString().replace(".", ",")}.`,
    );
  return normalizadas;
}

export async function validarClassificacaoContrato(
  tx: TxProcessual,
  escritorioId: bigint,
  dados: ClassificacaoContrato,
) {
  for (const [tabela, id] of [
    [tipoProcesso, dados.tipoProcessoId],
    [area, dados.areaId],
  ] as const) {
    if (id == null) continue;
    const [encontrado] = await tx
      .select({ id: tabela.id })
      .from(tabela)
      .where(
        and(
          eq(tabela.escritorioId, escritorioId),
          eq(tabela.id, id),
          isNull(tabela.excluidoEm),
        ),
      );
    if (!encontrado) contratoNaoEncontrado();
  }
  if (dados.envolvimentoId != null) {
    const [item] = await tx
      .select()
      .from(envolvimento)
      .where(
        and(
          eq(envolvimento.escritorioId, escritorioId),
          eq(envolvimento.id, dados.envolvimentoId),
          isNull(envolvimento.excluidoEm),
        ),
      );
    if (!item) contratoNaoEncontrado();
    if (item.tipoProcessoId !== dados.tipoProcessoId)
      contratoInvalido(
        "O envolvimento deve pertencer ao tipo de processo escolhido.",
      );
  }
  if (dados.assuntoId != null) {
    const [item] = await tx
      .select()
      .from(assunto)
      .where(
        and(
          eq(assunto.escritorioId, escritorioId),
          eq(assunto.id, dados.assuntoId),
          isNull(assunto.excluidoEm),
        ),
      );
    if (!item) contratoNaoEncontrado();
    if (item.areaId !== dados.areaId)
      contratoInvalido("O assunto deve pertencer à área escolhida.");
  }
}
