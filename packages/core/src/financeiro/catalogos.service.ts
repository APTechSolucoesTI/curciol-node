import {
  financeiroConfiguracao,
  tipoConta,
  tipoDocFinanceiroPadrao,
} from "@curciol/db/schema";
import type {
  CatalogoFinanceiro,
  ConfiguracaoFinanceira,
} from "@curciol/shared/financeiro";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, eq, isNull, sql, type SQL } from "drizzle-orm";
import { registrarAuditoria } from "../auditoria.ts";
import type { Contexto } from "../contexto.ts";
import {
  obterDocumento,
  validarCategoria,
  type TransacaoFinanceira,
} from "./conta.persistencia.ts";
import { invalido, conflito } from "./conta.regras.ts";

type CampoCatalogo =
  | "nome"
  | "codigo"
  | "regra"
  | "ativo"
  | "geraCodigo"
  | "tipoContaId"
  | "padraoId";
const colunas: Record<CampoCatalogo, string> = {
  nome: "nome",
  codigo: "codigo",
  regra: "regra",
  ativo: "ativo",
  geraCodigo: "gera_codigo",
  tipoContaId: "tipo_conta_id",
  padraoId: "padrao_id",
};
const catalogos: Record<
  CatalogoFinanceiro,
  { tabela: string; local: boolean; campos: CampoCatalogo[] }
> = {
  bancos: { tabela: "banco", local: false, campos: ["nome", "codigo"] },
  "categorias-de-conta": {
    tabela: "categoria_conta",
    local: true,
    campos: ["nome", "codigo", "tipoContaId"],
  },
  "tipos-de-pagamento": {
    tabela: "tipo_pagamento",
    local: true,
    campos: ["nome", "codigo", "ativo"],
  },
  "documentos-financeiros": {
    tabela: "tipo_documento_financeiro",
    local: true,
    campos: ["nome", "codigo", "tipoContaId", "padraoId", "geraCodigo"],
  },
  "beneficiarios-do-credito": {
    tabela: "beneficiario_credito",
    local: true,
    campos: ["nome", "regra", "ativo"],
  },
};

type Dados = Record<string, string | boolean | bigint | null | undefined>;
type Registro = Dados & { id: string };

function campos(secao: CatalogoFinanceiro) {
  return sql.join(
    [
      sql`id::text`,
      ...catalogos[secao].campos.map(
        (campo) =>
          sql`${sql.identifier(colunas[campo])} as ${sql.identifier(campo)}`,
      ),
    ],
    sql`, `,
  );
}

function escopo(ctx: Contexto, secao: CatalogoFinanceiro, id?: bigint) {
  const termos: SQL[] = [sql`excluido_em is null`];
  if (catalogos[secao].local)
    termos.push(sql`escritorio_id = ${BigInt(ctx.escritorioId)}`);
  if (id !== undefined) termos.push(sql`id = ${id}`);
  return sql.join(termos, sql` and `);
}

function falta(): never {
  throw new ErroNegocio(
    "cadastro_financeiro_nao_encontrado",
    "Cadastro financeiro não encontrado.",
    404,
  );
}

export async function listarCatalogoFinanceiro(
  ctx: Contexto,
  secao: CatalogoFinanceiro,
  q: {
    page: number;
    pageSize: number;
    q?: string;
    nome?: string;
    codigo?: string;
    sort?: string;
    dir?: string;
  },
) {
  const tabela = sql.identifier(catalogos[secao].tabela);
  const temCodigo = catalogos[secao].campos.includes("codigo");
  const contem = (valor: string, campo: "nome" | "codigo") =>
    sql`${sql.identifier(campo)} ilike ${"%" + valor.replace(/[\\%_]/g, "\\$&") + "%"}`;
  const filtro = and(
    escopo(ctx, secao),
    q.q ? contem(q.q, "nome") : undefined,
    q.nome ? contem(q.nome, "nome") : undefined,
    q.codigo && temCodigo ? contem(q.codigo, "codigo") : undefined,
  );
  const ordem = q.sort === "id" ? sql`id` : q.sort === "codigo" && temCodigo ? sql`codigo` : sql`nome`;
  const direcao = q.dir === "desc" ? sql`desc` : sql`asc`;
  const itens = await ctx.db
    .execute<Registro>(sql`select ${campos(secao)} from ${tabela}
    where ${filtro} order by ${ordem} ${direcao}, id limit ${q.pageSize} offset ${(q.page - 1) * q.pageSize}`);
  const [{ total }] = await ctx.db.execute<{ total: number }>(
    sql`select count(*)::int as total from ${tabela} where ${filtro}`,
  );
  return { itens, total, page: q.page, pageSize: q.pageSize };
}

export async function lerCatalogoFinanceiro(
  ctx: Contexto,
  secao: CatalogoFinanceiro,
  id: bigint,
  tx?: TransacaoFinanceira,
) {
  const [registro] = await (tx ?? ctx.db).execute<Registro>(sql`
    select ${campos(secao)} from ${sql.identifier(catalogos[secao].tabela)} where ${escopo(ctx, secao, id)}
    ${tx ? sql`for update` : sql.empty()}
  `);
  return registro ?? falta();
}

async function validarCatalogo(
  tx: TransacaoFinanceira,
  escritorioId: bigint,
  dados: Dados,
) {
  if (typeof dados.tipoContaId === "bigint") {
    const [tipo] = await tx
      .select({ id: tipoConta.id })
      .from(tipoConta)
      .where(
        and(
          eq(tipoConta.escritorioId, escritorioId),
          eq(tipoConta.id, dados.tipoContaId),
          isNull(tipoConta.excluidoEm),
        ),
      );
    if (!tipo) invalido("Tipo de conta inválido.");
  }
  if (typeof dados.padraoId === "bigint") {
    const [padrao] = await tx
      .select({ id: tipoDocFinanceiroPadrao.id })
      .from(tipoDocFinanceiroPadrao)
      .where(
        and(
          eq(tipoDocFinanceiroPadrao.escritorioId, escritorioId),
          eq(tipoDocFinanceiroPadrao.id, dados.padraoId),
          isNull(tipoDocFinanceiroPadrao.excluidoEm),
        ),
      );
    if (!padrao) invalido("Padrão de documento inválido.");
  }
}

export async function salvarCatalogoFinanceiro(
  ctx: Contexto,
  secao: CatalogoFinanceiro,
  dados: Dados,
  id?: bigint,
) {
  const cat = catalogos[secao];
  const tabela = sql.identifier(cat.tabela);
  const usuarioId = BigInt(ctx.usuario.id);
  const escritorioId = BigInt(ctx.escritorioId);
  const entrada = cat.campos.flatMap((campo) =>
    dados[campo] === undefined ? [] : [[colunas[campo], dados[campo]] as const],
  );
  try {
    return await ctx.db.transaction(async (tx) => {
      await validarCatalogo(tx, escritorioId, dados);
      const antes =
        id === undefined
          ? undefined
          : await lerCatalogoFinanceiro(ctx, secao, id, tx);
      let depois: Registro;
      if (!antes) {
        const valores = [
          ...entrada,
          ["criado_por", usuarioId] as const,
          ["criado_em", ctx.agora] as const,
        ];
        if (cat.local) valores.push(["escritorio_id", escritorioId]);
        [depois] = await tx.execute<Registro>(sql`insert into ${tabela}
          (${sql.join(
            valores.map(([campo]) => sql.identifier(campo)),
            sql`, `,
          )})
          values (${sql.join(
            valores.map(([, valor]) => sql`${valor}`),
            sql`, `,
          )})
          returning ${campos(secao)}`);
      } else {
        const valores = [
          ...entrada,
          ["atualizado_por", usuarioId] as const,
          ["atualizado_em", ctx.agora] as const,
        ];
        [depois] = await tx.execute<Registro>(sql`update ${tabela}
          set ${sql.join(
            valores.map(
              ([campo, valor]) => sql`${sql.identifier(campo)} = ${valor}`,
            ),
            sql`, `,
          )}
          where ${escopo(ctx, secao, id)} returning ${campos(secao)}`);
      }
      await registrarAuditoria(tx, ctx, {
        entidade: cat.tabela,
        entidadeId: depois.id,
        acao: antes ? "alterar" : "criar",
        antes,
        depois,
      });
      return depois;
    });
  } catch (erro) {
    const causa = erro instanceof Error && erro.cause;
    if (
      causa &&
      typeof causa === "object" &&
      "code" in causa &&
      causa.code === "23505"
    )
      conflito("Já existe um cadastro com esse código.");
    throw erro;
  }
}

export async function inativarCatalogoFinanceiro(
  ctx: Contexto,
  secao: CatalogoFinanceiro,
  id: bigint,
) {
  return ctx.db.transaction(async (tx) => {
    const antes = await lerCatalogoFinanceiro(ctx, secao, id, tx);
    const tabela = catalogos[secao].tabela;
    await tx.execute(sql`update ${sql.identifier(tabela)} set excluido_em=${ctx.agora},
      atualizado_em=${ctx.agora}, atualizado_por=${BigInt(ctx.usuario.id)} where ${escopo(ctx, secao, id)}`);
    await registrarAuditoria(tx, ctx, {
      entidade: tabela,
      entidadeId: id,
      acao: "excluir",
      antes,
    });
  });
}

export async function lerConfiguracaoFinanceira(ctx: Contexto) {
  const [registro] = await ctx.db
    .select()
    .from(financeiroConfiguracao)
    .where(eq(financeiroConfiguracao.escritorioId, BigInt(ctx.escritorioId)));
  return (
    registro ?? {
      pctNfPadrao: "16.00000000",
      repasseVencimentoTipo: "ULTIMO_DIA_MES" as const,
      repasseDiasVencimento: 0,
      repasseCategoriaContaId: null,
      repasseTipoDocumentoId: null,
    }
  );
}

export async function salvarConfiguracaoFinanceira(
  ctx: Contexto,
  dados: ConfiguracaoFinanceira,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const usuarioId = BigInt(ctx.usuario.id);
  return ctx.db.transaction(async (tx) => {
    if (dados.repasseCategoriaContaId !== null)
      await validarCategoria(
        tx,
        escritorioId,
        dados.repasseCategoriaContaId,
        "pagar",
      );
    if (dados.repasseTipoDocumentoId !== null)
      await obterDocumento(
        tx,
        escritorioId,
        "pagar",
        dados.repasseTipoDocumentoId,
      );
    const [antes] = await tx
      .select()
      .from(financeiroConfiguracao)
      .where(eq(financeiroConfiguracao.escritorioId, escritorioId))
      .for("update");
    const [depois] = await tx
      .insert(financeiroConfiguracao)
      .values({
        ...dados,
        escritorioId,
        criadoPor: usuarioId,
        criadoEm: ctx.agora,
      })
      .onConflictDoUpdate({
        target: financeiroConfiguracao.escritorioId,
        set: { ...dados, atualizadoEm: ctx.agora, atualizadoPor: usuarioId },
      })
      .returning();
    await registrarAuditoria(tx, ctx, {
      entidade: "financeiro_configuracao",
      entidadeId: depois.id,
      acao: antes ? "alterar" : "criar",
      antes,
      depois,
    });
    return depois;
  });
}
