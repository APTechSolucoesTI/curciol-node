import {
  cepCache,
  cidade,
  estado,
  escritorio,
  classificacoes,
  classificacoesCliente,
  classificacoesContraparteDados,
  especialidade,
  escritorioParceiro,
  parceiro,
  pessoa,
  pessoaEndereco,
  pessoaEspecialidade,
  tipoProfissional,
} from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import type {
  CadastroGeral,
  SecaoCadastro,
} from "@curciol/shared/cadastros-gerais";
import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  getTableColumns,
  ilike,
  isNull,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import type {
  PgColumn,
  PgInsertValue,
  PgTable,
  PgUpdateSetSource,
} from "drizzle-orm/pg-core";
import { registrarAuditoria } from "../auditoria.ts";
import type { Contexto } from "../contexto.ts";
import { contemTexto } from "../busca-textual.ts";
import { inativarClassificacaoContraparte } from "./inativacao.service.ts";

const tabelas = {
  especialidades: especialidade,
  "tipos-de-profissional": tipoProfissional,
  "classificacao-clientes": classificacoes,
  "classificacao-parte-contraria": classificacoesContraparteDados,
  parceiros: parceiro,
  cidades: cidade,
  estados: estado,
  ceps: cepCache,
} as const;
const camposBusca = {
  especialidades: especialidade.descricao,
  "tipos-de-profissional": tipoProfissional.nome,
  "classificacao-clientes": classificacoes.nome,
  "classificacao-parte-contraria": classificacoesContraparteDados.nome,
  parceiros: parceiro.nome,
  cidades: cidade.nome,
  estados: estado.nome,
  ceps: cepCache.cep,
} as const;

type Tabela = (typeof tabelas)[SecaoCadastro];
type Transacao = Parameters<Parameters<Contexto["db"]["transaction"]>[0]>[0];
type Consulta = {
  page: number;
  pageSize: number;
  sort?: string;
  dir?: "asc" | "desc";
  q?: string;
  id?: string;
  nome?: string;
  descricao?: string;
  exigeRegistro?: "true" | "false";
  pessoaId?: string;
  percentual?: string;
  sigla?: string;
  codigoIbge?: string;
  estadoId?: string[];
  cidadeId?: string;
  cep?: string;
  rua?: string;
  bairro?: string;
};

function escopo(tabela: Tabela, escritorioId: bigint, id?: bigint) {
  return and(
    "escritorioId" in tabela
      ? eq(tabela.escritorioId, escritorioId)
      : undefined,
    "excluidoEm" in tabela ? isNull(tabela.excluidoEm) : undefined,
    id !== undefined ? eq(tabela.id, id) : undefined,
  );
}
function naoEncontrado(): never {
  throw new ErroNegocio(
    "cadastro_nao_encontrado",
    "Cadastro não encontrado.",
    404,
  );
}

export async function listarCadastrosGerais(
  ctx: Contexto,
  secao: SecaoCadastro,
  q: Consulta,
) {
  const tabela = tabelas[secao];
  const principal = camposBusca[secao];
  const campos: Record<string, PgColumn | undefined> = getTableColumns(tabela);
  const textos = {
    nome: q.nome,
    descricao: q.descricao,
    sigla: q.sigla,
    codigoIbge: q.codigoIbge,
    cep: q.cep?.replace(/\D/g, ""),
    rua: q.rua,
    bairro: q.bairro,
  };
  const filtrosTexto = Object.entries(textos).flatMap(([campo, valor]) => {
    const coluna = campos[campo];
    return valor && coluna ? [contemTexto(coluna, valor)] : [];
  });
  const termo = q.q?.trim();
  const padrao = termo && "%" + termo.replace(/[\\%_]/g, "\\$&") + "%";
  const filtro = and(
    escopo(tabela, BigInt(ctx.escritorioId)),
    q.id ? eq(tabela.id, BigInt(q.id)) : undefined,
    ...filtrosTexto,
    tabela === tipoProfissional && q.exigeRegistro !== undefined
      ? eq(tipoProfissional.exigeRegistro, q.exigeRegistro === "true")
      : undefined,
    tabela === parceiro && q.pessoaId
      ? eq(parceiro.pessoaId, BigInt(q.pessoaId))
      : undefined,
    tabela === parceiro && q.percentual
      ? contemTexto(
          sql`${parceiro.percentual}::text`,
          q.percentual.replace(",", "."),
        )
      : undefined,
    tabela === cidade && q.estadoId
      ? inArray(cidade.estadoId, q.estadoId.map(BigInt))
      : undefined,
    tabela === cepCache && q.cidadeId
      ? contemTexto(cepCache.cidade, q.cidadeId)
      : undefined,
    padrao
      ? or(
          ilike(principal, padrao),
          "codigoIbge" in tabela ? ilike(tabela.codigoIbge, padrao) : undefined,
          secao === "ceps" && termo?.replace(/\D/g, "")
            ? ilike(cepCache.cep, "%" + termo.replace(/\D/g, "") + "%")
            : undefined,
        )
      : undefined,
  );
  const coluna =
    tabela === cepCache && q.sort === "cidadeId"
      ? cepCache.cidade
      : (campos[q.sort ?? ""] ?? principal);
  const itens = await ctx.db
    .select()
    .from(tabela)
    .where(filtro)
    .orderBy(q.dir === "desc" ? desc(coluna) : asc(coluna), asc(tabela.id))
    .limit(q.pageSize)
    .offset((q.page - 1) * q.pageSize);
  const [{ total }] = await ctx.db
    .select({ total: count() })
    .from(tabela)
    .where(filtro);
  return { itens, total, page: q.page, pageSize: q.pageSize };
}

export async function lerCadastroGeral(
  ctx: Contexto,
  secao: SecaoCadastro,
  id: bigint,
) {
  const tabela = tabelas[secao];
  const [registro] = await ctx.db
    .select()
    .from(tabela)
    .where(escopo(tabela, BigInt(ctx.escritorioId), id));
  if (!registro) naoEncontrado();
  if (
    secao === "parceiros" &&
    "pessoaId" in registro &&
    registro.pessoaId !== null
  ) {
    const [referencia] = await ctx.db
      .select({ nome: pessoa.nome })
      .from(pessoa)
      .where(
        and(
          eq(pessoa.escritorioId, BigInt(ctx.escritorioId)),
          eq(pessoa.id, registro.pessoaId),
        ),
      );
    return { ...registro, referenciaNome: referencia?.nome };
  }
  if (secao === "ceps" && "cidade" in registro)
    return {
      ...registro,
      referenciaNome: [registro.cidade, registro.uf]
        .filter(Boolean)
        .join(" - "),
    };
  return registro;
}

async function persistir<T extends PgTable>(
  tx: Transacao,
  tabela: T,
  filtro: SQL | undefined,
  dados: PgInsertValue<T> & PgUpdateSetSource<T>,
  id?: bigint,
) {
  const [registro] =
    id === undefined
      ? await tx.insert(tabela).values(dados).returning()
      : await tx.update(tabela).set(dados).where(filtro).returning();
  if (!registro) naoEncontrado();
  if (typeof registro.id !== "bigint")
    throw new Error("Identificador de catálogo inválido.");
  return { ...registro, id: registro.id };
}

async function gravarCadastro(
  tx: Transacao,
  ctx: Contexto,
  dados: CadastroGeral,
  filtro: SQL | undefined,
  id?: bigint,
): Promise<{ id: bigint }> {
  const escritorioId = BigInt(ctx.escritorioId);
  const autor = BigInt(ctx.usuario.id);
  const metadados = {
    atualizadoEm: ctx.agora,
    atualizadoPor: autor,
    ...(id === undefined ? { criadoEm: ctx.agora, criadoPor: autor } : {}),
  };
  const local = { escritorioId, ...metadados };
  switch (dados.secao) {
    case "especialidades":
      return persistir(
        tx,
        especialidade,
        filtro,
        { ...local, descricao: dados.descricao },
        id,
      );
    case "tipos-de-profissional":
      return persistir(
        tx,
        tipoProfissional,
        filtro,
        { ...local, nome: dados.nome, exigeRegistro: dados.exigeRegistro },
        id,
      );
    case "classificacao-clientes":
      return persistir(
        tx,
        classificacoes,
        filtro,
        { ...local, nome: dados.nome },
        id,
      );
    case "classificacao-parte-contraria":
      return persistir(
        tx,
        classificacoesContraparteDados,
        filtro,
        { ...local, nome: dados.nome },
        id,
      );
    case "parceiros": {
      const pessoaId = dados.pessoaId ? BigInt(dados.pessoaId) : null;
      if (pessoaId) {
        const [referencia] = await tx
          .select({ id: pessoa.id })
          .from(pessoa)
          .where(
            and(
              eq(pessoa.escritorioId, escritorioId),
              eq(pessoa.id, pessoaId),
              isNull(pessoa.excluidoEm),
            ),
          )
          .for("share");
        if (!referencia) naoEncontrado();
      }
      return persistir(
        tx,
        parceiro,
        filtro,
        {
          ...local,
          nome: dados.nome,
          pessoaId,
          percentual: dados.percentual?.replace(",", ".") || null,
        },
        id,
      );
    }
    case "estados":
      return persistir(
        tx,
        estado,
        filtro,
        {
          ...metadados,
          nome: dados.nome,
          sigla: dados.sigla.toUpperCase(),
          codigoIbge: dados.codigoIbge,
        },
        id,
      );
    case "cidades": {
      const estadoId = BigInt(dados.estadoId);
      const [referencia] = await tx
        .select({ codigo: estado.codigoIbge })
        .from(estado)
        .where(escopo(estado, escritorioId, estadoId))
        .for("share");
      if (!referencia) naoEncontrado();
      if (referencia.codigo && !dados.codigoIbge.startsWith(referencia.codigo))
        throw new ErroNegocio(
          "codigo_ibge_invalido",
          "O código IBGE da cidade precisa pertencer ao estado selecionado.",
          400,
        );
      return persistir(
        tx,
        cidade,
        filtro,
        {
          ...metadados,
          nome: dados.nome,
          estadoId,
          codigoIbge: dados.codigoIbge,
        },
        id,
      );
    }
    case "ceps": {
      const cidadeId = BigInt(dados.cidadeId);
      const [referencia] = await tx
        .select({
          nome: cidade.nome,
          codigoIbge: cidade.codigoIbge,
          uf: estado.sigla,
        })
        .from(cidade)
        .innerJoin(estado, eq(estado.id, cidade.estadoId))
        .where(
          and(
            escopo(cidade, escritorioId, cidadeId),
            isNull(estado.excluidoEm),
          ),
        )
        .for("share", { of: [cidade, estado] });
      if (!referencia) naoEncontrado();
      return persistir(
        tx,
        cepCache,
        filtro,
        {
          cep: dados.cep.replace(/\D/g, ""),
          cidadeId,
          cidade: referencia.nome,
          codigoIbge: referencia.codigoIbge,
          uf: referencia.uf,
          rua: dados.rua || null,
          bairro: dados.bairro || null,
        },
        id,
      );
    }
  }
}

export async function salvarCadastroGeral(
  ctx: Contexto,
  dados: CadastroGeral,
  id?: bigint,
) {
  const tabela = tabelas[dados.secao];
  const filtro = escopo(tabela, BigInt(ctx.escritorioId), id);
  try {
    return await ctx.db.transaction(async (tx) => {
      const [antes] =
        id === undefined
          ? []
          : await tx.select().from(tabela).where(filtro).for("update");
      if (id !== undefined && !antes) naoEncontrado();
      const registro = await gravarCadastro(tx, ctx, dados, filtro, id);
      await registrarAuditoria(tx, ctx, {
        entidade: dados.secao,
        entidadeId: registro.id,
        acao: antes ? "alterar" : "criar",
        antes,
        depois: registro,
      });
      return registro;
    });
  } catch (erro) {
    const causa = erro instanceof Error ? erro.cause : undefined;
    if (
      causa &&
      typeof causa === "object" &&
      "code" in causa &&
      causa.code === "23505"
    )
      throw new ErroNegocio(
        "cadastro_duplicado",
        "Já existe um cadastro com esses dados.",
        409,
      );
    throw erro;
  }
}

async function vinculos(
  tx: Transacao,
  secao: SecaoCadastro,
  id: bigint,
  escritorioId: bigint,
) {
  switch (secao) {
    case "estados":
      return (
        await tx
          .select({ id: cidade.id })
          .from(cidade)
          .where(eq(cidade.estadoId, id))
          .limit(1)
      ).length
        ? ["cidades"]
        : [];
    case "cidades": {
      const [oficios, enderecos, ceps] = await Promise.all([
        tx
          .select({ id: escritorio.id })
          .from(escritorio)
          .where(
            and(eq(escritorio.id, escritorioId), eq(escritorio.cidadeId, id)),
          )
          .limit(1),
        tx
          .select({ id: pessoaEndereco.id })
          .from(pessoaEndereco)
          .where(
            and(
              eq(pessoaEndereco.escritorioId, escritorioId),
              eq(pessoaEndereco.cidadeId, id),
            ),
          )
          .limit(1),
        tx
          .select({ id: cepCache.id })
          .from(cepCache)
          .where(eq(cepCache.cidadeId, id))
          .limit(1),
      ]);
      return [
        ...(oficios.length ? ["escritório"] : []),
        ...(enderecos.length ? ["endereços"] : []),
        ...(ceps.length ? ["CEPs"] : []),
      ];
    }
    case "especialidades":
      return (
        await tx
          .select({ id: pessoaEspecialidade.id })
          .from(pessoaEspecialidade)
          .where(
            and(
              eq(pessoaEspecialidade.escritorioId, escritorioId),
              eq(pessoaEspecialidade.especialidadeId, id),
            ),
          )
          .limit(1)
      ).length
        ? ["profissionais"]
        : [];
    case "tipos-de-profissional":
      return (
        await tx
          .select({ id: pessoa.id })
          .from(pessoa)
          .where(
            and(
              eq(pessoa.escritorioId, escritorioId),
              eq(pessoa.tipoProfissionalId, id),
            ),
          )
          .limit(1)
      ).length
        ? ["profissionais"]
        : [];
    case "classificacao-clientes":
      return (
        await tx
          .select({ id: classificacoesCliente.id })
          .from(classificacoesCliente)
          .where(
            and(
              eq(classificacoesCliente.escritorioId, escritorioId),
              eq(classificacoesCliente.classificacoesId, id),
            ),
          )
          .limit(1)
      ).length
        ? ["clientes"]
        : [];
    case "parceiros":
      return (
        await tx
          .select({ id: escritorioParceiro.id })
          .from(escritorioParceiro)
          .where(
            and(
              eq(escritorioParceiro.escritorioId, escritorioId),
              eq(escritorioParceiro.parceiroId, id),
            ),
          )
          .limit(1)
      ).length
        ? ["escritório"]
        : [];
    default:
      return [];
  }
}

export async function inativarCadastroGeral(
  ctx: Contexto,
  secao: SecaoCadastro,
  id: bigint,
) {
  if (secao === "classificacao-parte-contraria") {
    await inativarClassificacaoContraparte(ctx, id);
    return { usos: [] };
  }
  const tabela = tabelas[secao];
  const escritorioId = BigInt(ctx.escritorioId);
  const filtro = escopo(tabela, escritorioId, id);
  return ctx.db.transaction(async (tx) => {
    const [registro] = await tx
      .select()
      .from(tabela)
      .where(filtro)
      .for("update");
    if (!registro) naoEncontrado();
    const usos = await vinculos(tx, secao, id, escritorioId);
    if ("excluidoEm" in tabela)
      await tx
        .update(tabela)
        .set({
          excluidoEm: ctx.agora,
          atualizadoEm: ctx.agora,
          atualizadoPor: BigInt(ctx.usuario.id),
        })
        .where(filtro);
    else await tx.delete(cepCache).where(eq(cepCache.id, id));
    await registrarAuditoria(tx, ctx, {
      entidade: secao,
      entidadeId: id,
      acao: "excluir",
      antes: registro,
      depois: { usos },
    });
    return { usos };
  });
}

export async function opcoesCadastrosGerais(
  ctx: Contexto,
  secao: SecaoCadastro,
  busca: string,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const padrao = "%" + busca.trim().replace(/[\\%_]/g, "\\$&") + "%";
  if (secao === "cidades")
    return ctx.db
      .select({ id: estado.id, nome: estado.nome })
      .from(estado)
      .where(escopo(estado, escritorioId))
      .orderBy(asc(estado.nome));
  if (secao === "ceps")
    return ctx.db
      .select({ id: cidade.id, nome: cidade.nome })
      .from(cidade)
      .innerJoin(estado, eq(estado.id, cidade.estadoId))
      .where(
        and(
          escopo(cidade, escritorioId),
          isNull(estado.excluidoEm),
          ilike(cidade.nome, padrao),
        ),
      )
      .orderBy(asc(cidade.nome))
      .limit(30);
  if (secao === "parceiros")
    return ctx.db
      .select({ id: pessoa.id, nome: pessoa.nome })
      .from(pessoa)
      .where(
        and(
          eq(pessoa.escritorioId, escritorioId),
          isNull(pessoa.excluidoEm),
          ilike(pessoa.nome, padrao),
        ),
      )
      .orderBy(asc(pessoa.nome))
      .limit(30);
  return [];
}
