import {
  auditoria,
  grupo,
  jobExecucao,
  logAcesso,
  sessao,
  usuario,
  usuarioEscritorio,
  usuarioGrupo,
} from "@curciol/db/schema";
import { inicioDoDiaSP, fimDoDiaSP } from "@curciol/shared/datas";
import { ErroNegocio } from "@curciol/shared/erros";
import {
  colunasComDataAdmin,
  secoesAdmin,
  type SecaoAdmin,
} from "@curciol/shared/administracao";
import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNull,
  lte,
  or,
  sql,
  type SQLWrapper,
} from "drizzle-orm";
import { registrarAuditoria } from "../auditoria.ts";
import { exigir } from "../autorizacao.ts";
import type { Contexto } from "../contexto.ts";
import { redigirDados } from "../log.ts";

type Consulta = {
  page: number;
  pageSize: number;
  sort?: string;
  dir?: "asc" | "desc";
  q?: string;
  entidade?: string;
  usuarioId?: number;
  de?: string;
  ate?: string;
  ativo?: "sim" | "nao";
  filtros?: Record<string, string | undefined>;
};
const total = sql<number>`count(*) over ()`.mapWith(Number);
const ipMascara = (campo: SQLWrapper) =>
  sql<string>`network(set_masklen(${campo}, case family(${campo}) when 4 then 24 else 48 end))::text`;
const intervalo = (q: Consulta, campo: SQLWrapper) =>
  and(
    q.de ? gte(campo, inicioDoDiaSP(q.de)) : undefined,
    q.ate ? lte(campo, fimDoDiaSP(q.ate)) : undefined,
  );
const normalizar = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const trecho = (q: string | undefined, ...campos: SQLWrapper[]) =>
  q?.trim()
    ? or(
        ...campos.map(
          (campo) =>
            sql`strpos(translate(lower(cast(${campo} as text)), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn'), ${normalizar(q.trim())}) > 0`,
        ),
      )
    : undefined;

function filtrosDasColunas(q: Consulta, campos: Record<string, SQLWrapper>) {
  return and(
    ...Object.entries(q.filtros ?? {}).map(([coluna, valor]) => {
      if (!valor || !Object.hasOwn(campos, coluna)) return undefined;
      const campo = campos[coluna];
      if ((colunasComDataAdmin as readonly string[]).includes(coluna)) {
        const [de, ate] = valor.split(",");
        return intervalo({ ...q, de, ate }, campo);
      }
      if (coluna === "ativo" || coluna === "totpAtivo")
        return eq(campo, valor === "sim");
      if (coluna === "status" || coluna === "acao")
        return inArray(campo, valor.split(","));
      return trecho(valor, campo);
    }),
  );
}

function ordem(
  q: Consulta,
  campos: Record<string, SQLWrapper>,
  padrao: SQLWrapper,
  id: SQLWrapper,
) {
  const escolhido =
    q.sort && Object.hasOwn(campos, q.sort) ? campos[q.sort] : undefined;
  return [
    escolhido
      ? q.dir === "desc"
        ? desc(escolhido)
        : asc(escolhido)
      : desc(padrao),
    desc(id),
  ];
}

async function paginar<T extends { total: number }>(
  q: Consulta,
  consulta: { limit(n: number): { offset(n: number): PromiseLike<T[]> } },
) {
  const limite = Math.min(q.page, 1_000_000);
  let pagina = limite;
  let linhas = await consulta
    .limit(q.pageSize)
    .offset((pagina - 1) * q.pageSize);
  if (!linhas.length && pagina > 1) {
    const [primeira] = await consulta.limit(1).offset(0);
    pagina = Math.max(1, Math.ceil((primeira?.total ?? 0) / q.pageSize));
    linhas = await consulta.limit(q.pageSize).offset((pagina - 1) * q.pageSize);
  }
  return {
    itens: linhas.map(({ total: _, ...item }) => item),
    total: linhas[0]?.total ?? 0,
    page: pagina,
    pageSize: q.pageSize,
  };
}

export async function listarAdministracao(
  ctx: Contexto,
  secao: SecaoAdmin,
  q: Consulta,
) {
  exigir(ctx, secoesAdmin[secao].programa + ":ver");
  if (secao === "grupos" && !ctx.usuario.isAdmin)
    throw new ErroNegocio(
      "sem_permissao",
      "Somente um administrador pode gerenciar grupos",
      403,
    );
  const office = BigInt(ctx.escritorioId);
  const db = ctx.db;
  switch (secao) {
    case "usuarios": {
      const campos = {
        nome: usuario.nome,
        login: usuario.login,
        email: usuario.email,
        ativo: usuario.ativo,
        totpAtivo: usuario.totpAtivo,
      };
      const perfilAdmin = db
        .select({ id: grupo.id })
        .from(usuarioGrupo)
        .innerJoin(grupo, eq(grupo.id, usuarioGrupo.grupoId))
        .where(
          and(
            eq(usuarioGrupo.usuarioId, usuario.id),
            eq(grupo.codigo, "admin"),
          ),
        );
      const consulta = db
        .select({
          id: usuario.id,
          ...campos,
          isAdmin: sql<boolean>`exists(${perfilAdmin})`,
          total,
        })
        .from(usuario)
        .innerJoin(
          usuarioEscritorio,
          eq(usuarioEscritorio.usuarioId, usuario.id),
        )
        .where(
          and(
            eq(usuarioEscritorio.escritorioId, office),
            q.ativo ? eq(usuario.ativo, q.ativo === "sim") : undefined,
            filtrosDasColunas(q, campos),
            trecho(q.q, usuario.nome, usuario.login, usuario.email, usuario.id),
          ),
        )
        .orderBy(...ordem(q, campos, usuario.id, usuario.id));
      return paginar(q, consulta);
    }
    case "grupos": {
      const campos = { nome: grupo.nome, descricao: grupo.descricao };
      return paginar(
        q,
        db
          .select({ id: grupo.id, ...campos, total })
          .from(grupo)
          .where(
            and(
              trecho(q.q, grupo.nome, grupo.descricao),
              filtrosDasColunas(q, campos),
            ),
          )
          .orderBy(...ordem(q, campos, grupo.id, grupo.id)),
      );
    }
    case "usuarios-on-line": {
      const campos = {
        nome: usuario.nome,
        login: usuario.login,
        ultimoUsoEm: sessao.ultimoUsoEm,
        ip: ipMascara(sessao.ip),
      };
      return paginar(
        q,
        db
          .select({ id: sessao.logAcessoId, ...campos, total })
          .from(sessao)
          .innerJoin(usuario, eq(usuario.id, sessao.usuarioId))
          .innerJoin(
            usuarioEscritorio,
            and(
              eq(usuarioEscritorio.usuarioId, usuario.id),
              eq(usuarioEscritorio.escritorioId, office),
            ),
          )
          .where(
            and(
              eq(sessao.escritorioId, office),
              eq(sessao.tipo, "equipe"),
              eq(usuario.ativo, true),
              isNull(sessao.revogadaEm),
              gt(sessao.expiraEm, ctx.agora),
              gt(
                sessao.ultimoUsoEm,
                new Date(ctx.agora.getTime() - 8 * 3600000),
              ),
              trecho(q.q, usuario.nome, usuario.login),
              filtrosDasColunas(q, campos),
            ),
          )
          .orderBy(...ordem(q, campos, sessao.ultimoUsoEm, sessao.logAcessoId)),
      );
    }
    case "logs-de-acesso": {
      const campos = {
        nome: usuario.nome,
        loginEm: logAcesso.loginEm,
        logoutEm: logAcesso.logoutEm,
        ip: ipMascara(logAcesso.ip),
      };
      return paginar(
        q,
        db
          .select({ id: logAcesso.id, ...campos, total })
          .from(logAcesso)
          .innerJoin(usuario, eq(usuario.id, logAcesso.usuarioId))
          .where(
            and(
              eq(logAcesso.escritorioId, office),
              intervalo(q, logAcesso.loginEm),
              filtrosDasColunas(q, campos),
              trecho(q.q, usuario.nome, usuario.login, logAcesso.ip),
            ),
          )
          .orderBy(...ordem(q, campos, logAcesso.loginEm, logAcesso.id)),
      );
    }
    case "logs-de-alteracao": {
      const campos = {
        entidade: auditoria.entidade,
        entidadeId: auditoria.entidadeId,
        nome: usuario.nome,
        acao: auditoria.acao,
        criadoEm: auditoria.criadoEm,
      };
      const pagina = await paginar(
        q,
        db
          .select({
            id: auditoria.id,
            ...campos,
            antes: auditoria.antes,
            depois: auditoria.depois,
            requestId: auditoria.requestId,
            total,
          })
          .from(auditoria)
          .leftJoin(usuario, eq(usuario.id, auditoria.usuarioId))
          .where(
            and(
              eq(auditoria.escritorioId, office),
              intervalo(q, auditoria.criadoEm),
              filtrosDasColunas(q, campos),
              q.entidade ? eq(auditoria.entidade, q.entidade) : undefined,
              q.usuarioId
                ? eq(auditoria.usuarioId, BigInt(q.usuarioId))
                : undefined,
              trecho(q.q, auditoria.entidade, usuario.nome),
            ),
          )
          .orderBy(...ordem(q, campos, auditoria.criadoEm, auditoria.id)),
      );
      return {
        ...pagina,
        itens: pagina.itens.map((item) => ({
          ...item,
          antes: redigirDados(item.antes),
          depois: redigirDados(item.depois),
        })),
      };
    }
    case "log-de-tarefas-agendadas": {
      const campos = {
        job: jobExecucao.job,
        inicio: jobExecucao.inicio,
        fim: jobExecucao.fim,
        status: sql<string>`coalesce(${jobExecucao.status}, 'executando')`,
        mensagem: jobExecucao.mensagem,
      };
      return paginar(
        q,
        db
          .select({ id: jobExecucao.id, ...campos, total })
          .from(jobExecucao)
          .where(
            and(
              or(
                eq(jobExecucao.escritorioId, office),
                isNull(jobExecucao.escritorioId),
              ),
              intervalo(q, jobExecucao.inicio),
              filtrosDasColunas(q, campos),
              trecho(q.q, jobExecucao.job, jobExecucao.status),
            ),
          )
          .orderBy(...ordem(q, campos, jobExecucao.inicio, jobExecucao.id)),
      );
    }
  }
}

export async function derrubarSessao(ctx: Contexto, registro: number) {
  exigir(ctx, "admin-usuarios-online:editar");
  await ctx.db.transaction(async (tx) => {
    const office = BigInt(ctx.escritorioId);
    const logId = BigInt(registro);
    const [revogada] = await tx
      .update(sessao)
      .set({ revogadaEm: ctx.agora })
      .where(
        and(
          eq(sessao.logAcessoId, logId),
          eq(sessao.escritorioId, office),
          isNull(sessao.revogadaEm),
        ),
      )
      .returning({ usuarioId: sessao.usuarioId });
    if (!revogada)
      throw new ErroNegocio(
        "sessao_nao_encontrada",
        "Sessão não encontrada neste escritório",
        404,
      );
    await tx
      .update(logAcesso)
      .set({ logoutEm: ctx.agora })
      .where(
        and(
          eq(logAcesso.id, logId),
          eq(logAcesso.escritorioId, office),
          isNull(logAcesso.logoutEm),
        ),
      );
    await registrarAuditoria(tx, ctx, {
      entidade: "sessao",
      entidadeId: logId,
      acao: "acao_especial",
      depois: {
        usuarioId: revogada.usuarioId,
        revogadaEm: ctx.agora.toISOString(),
      },
    });
  });
}
