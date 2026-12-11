import {
  area,
  assunto,
  comarca,
  configBuscaAPartir,
  configBuscaPrazo,
  configBuscaPrazoTexto,
  envolvimento,
  escritorio,
  etapaPalavrasChaves,
  foro,
  jornal,
  orgao,
  pessoa,
  processo,
  publicacaoEtapa,
  statusProcessual,
  statusRequisicaoPagamento,
  tipoAndamento,
  tipoPrazo,
  tipoProcesso,
  tiposRequisicaoPagamento,
  tribunal,
  vara,
} from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import type {
  CatalogoProcessual,
  listaCatalogosSchema,
  schemasCatalogosProcessuais,
} from "@curciol/shared/processos";
import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  isNull,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";
import type { z } from "zod";
import { registrarAuditoria } from "../auditoria.ts";
import type { Contexto } from "../contexto.ts";
import { filtroPapelPessoa } from "../pessoas/leitura.service.ts";
import { excluirCadastroProcessual } from "./cadastros.service.ts";
import {
  autorProcessual,
  transacaoProcessual,
  type TxProcessual,
} from "./dados-processo.ts";

type Catalogo = PgTable & {
  id: AnyPgColumn;
  excluidoEm: AnyPgColumn;
  escritorioId?: AnyPgColumn;
};
type Opcao = { tabela: Catalogo; rotulo: AnyPgColumn };
const opcoes = {
  tribunais: { tabela: tribunal, rotulo: tribunal.nome },
  foros: { tabela: foro, rotulo: foro.nome },
  comarcas: { tabela: comarca, rotulo: comarca.nome },
  varas: { tabela: vara, rotulo: vara.nome },
  orgaos: { tabela: orgao, rotulo: orgao.nome },
  envolvimentos: { tabela: envolvimento, rotulo: envolvimento.nome },
  "areas-de-processo": { tabela: area, rotulo: area.nome },
  "assuntos-do-processo": { tabela: assunto, rotulo: assunto.nome },
  "status-processuais": {
    tabela: statusProcessual,
    rotulo: statusProcessual.nome,
  },
  "status-da-requisicao": {
    tabela: statusRequisicaoPagamento,
    rotulo: statusRequisicaoPagamento.nome,
  },
  "tipos-de-andamento": { tabela: tipoAndamento, rotulo: tipoAndamento.nome },
  "etapas-de-andamentos": {
    tabela: publicacaoEtapa,
    rotulo: publicacaoEtapa.etapaNome,
  },
  "prazos-padroes": {
    tabela: configBuscaPrazo,
    rotulo: configBuscaPrazo.titulo,
  },
  "contagem-de-prazo": {
    tabela: configBuscaAPartir,
    rotulo: configBuscaAPartir.nome,
  },
  "tipos-de-prazo": { tabela: tipoPrazo, rotulo: tipoPrazo.nome },
} satisfies Record<CatalogoProcessual, Opcao>;

const locais = {
  envolvimentos: "envolvimento",
  "areas-de-processo": "area",
  "assuntos-do-processo": "assunto",
  "status-processuais": "status_processual",
  "status-da-requisicao": "status_requisicao_pagamento",
  "tipos-de-andamento": "tipo_andamento",
  "etapas-de-andamentos": "publicacao_etapa",
  "prazos-padroes": "config_busca_prazo",
  "contagem-de-prazo": "config_busca_a_partir",
  "tipos-de-prazo": "tipo_prazo",
} as const;

function escopo(tabela: Catalogo, esc: bigint) {
  return and(
    isNull(tabela.excluidoEm),
    tabela.escritorioId ? eq(tabela.escritorioId, esc) : undefined,
  );
}

function contem(coluna: AnyPgColumn, busca: string) {
  return ilike(coluna, "%" + busca.replace(/[\\%_]/gu, "\\$&") + "%");
}

function naoEncontrado() {
  return new ErroNegocio(
    "cadastro_nao_encontrado",
    "Cadastro não encontrado.",
    404,
  );
}

export async function listarCatalogo(
  ctx: Contexto,
  chave: CatalogoProcessual,
  { q, nome, dir, page, pageSize }: z.output<typeof listaCatalogosSchema>,
) {
  const { tabela, rotulo }: Opcao = opcoes[chave];
  const filtro = and(
    escopo(tabela, BigInt(ctx.escritorioId)),
    q ? contem(rotulo, q) : undefined,
    nome ? contem(rotulo, nome) : undefined,
  );
  const [{ total }] = await ctx.db
    .select({ total: count() })
    .from(tabela)
    .where(filtro);
  const itens = await ctx.db
    .select({ id: tabela.id, nome: rotulo })
    .from(tabela)
    .where(filtro)
    .orderBy(dir === "desc" ? desc(rotulo) : asc(rotulo), asc(tabela.id))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  return { itens, total, page, pageSize };
}

export async function lerCatalogo(
  ctx: Contexto,
  chave: CatalogoProcessual,
  id: bigint,
) {
  const { tabela }: Opcao = opcoes[chave];
  const esc = BigInt(ctx.escritorioId);
  const [item] = await ctx.db
    .select()
    .from(tabela)
    .where(and(escopo(tabela, esc), eq(tabela.id, id)));
  if (!item) throw naoEncontrado();
  if (chave === "prazos-padroes") {
    const gatilhos = await ctx.db
      .select({ texto: configBuscaPrazoTexto.texto })
      .from(configBuscaPrazoTexto)
      .where(
        and(
          eq(configBuscaPrazoTexto.escritorioId, esc),
          eq(configBuscaPrazoTexto.configBuscaPrazoId, id),
        ),
      )
      .orderBy(asc(configBuscaPrazoTexto.id));
    return {
      ...item,
      nome: item.titulo,
      gatilhos: gatilhos.map(({ texto }) => texto),
    };
  }
  if (chave === "etapas-de-andamentos") {
    const palavras = await ctx.db
      .select({ texto: etapaPalavrasChaves.palavraChave })
      .from(etapaPalavrasChaves)
      .where(
        and(
          eq(etapaPalavrasChaves.escritorioId, esc),
          eq(etapaPalavrasChaves.publicacaoEtapaId, id),
        ),
      )
      .orderBy(asc(etapaPalavrasChaves.id));
    return {
      ...item,
      nome: item.etapaNome,
      palavras: palavras.map(({ texto }) => texto),
    };
  }
  return item;
}

type EntradaCatalogo = z.output<
  (typeof schemasCatalogosProcessuais)[CatalogoProcessual]
>;

async function validarOpcao(
  tx: TxProcessual,
  tabela: Catalogo,
  esc: bigint,
  id: string,
) {
  const [registro] = await tx
    .select({ id: tabela.id })
    .from(tabela)
    .where(and(escopo(tabela, esc), eq(tabela.id, BigInt(id))));
  if (!registro)
    throw new ErroNegocio(
      "referencia_invalida",
      "Selecione uma opção ativa do escritório.",
      422,
    );
  return BigInt(id);
}

async function atributosCatalogo(
  tx: TxProcessual,
  esc: bigint,
  dados: EntradaCatalogo,
) {
  if ("ordemPrioridade" in dados) {
    const { nome, palavras: _palavras, ...etapa } = dados;
    return { ...etapa, cor: etapa.cor.toLowerCase(), etapaNome: nome };
  }
  if ("gatilhos" in dados)
    return {
      titulo: dados.nome,
      prazo: dados.prazo,
      tipoPrazoId: await validarOpcao(tx, tipoPrazo, esc, dados.tipoPrazoId),
      configBuscaAPartirId: await validarOpcao(
        tx,
        configBuscaAPartir,
        esc,
        dados.configBuscaAPartirId,
      ),
    };
  if ("areaId" in dados)
    return {
      ...dados,
      areaId: await validarOpcao(tx, area, esc, dados.areaId),
    };
  if ("tipoProcessoId" in dados)
    return {
      ...dados,
      tipoProcessoId: await validarOpcao(
        tx,
        tipoProcesso,
        esc,
        dados.tipoProcessoId,
      ),
    };
  return dados;
}

async function liberarPadroes(
  tx: TxProcessual,
  ctx: Contexto,
  esc: bigint,
  dados: Extract<EntradaCatalogo, { palavras: string[] }>,
  id?: bigint,
) {
  const escopoEtapas = and(
    eq(publicacaoEtapa.escritorioId, esc),
    isNull(publicacaoEtapa.excluidoEm),
    id === undefined ? undefined : ne(publicacaoEtapa.id, id),
  );
  const prior = eq(publicacaoEtapa.ordemPrioridade, dados.ordemPrioridade);
  const cor = sql`lower(${publicacaoEtapa.cor}) = ${dados.cor.toLowerCase()}`;
  const [atual] = await tx
    .select({ prioridade: publicacaoEtapa.ordemPrioridade })
    .from(publicacaoEtapa)
    .where(and(escopoEtapas, or(prior, cor)))
    .orderBy(sql`${prior} desc`)
    .limit(1);
  if (atual)
    throw new ErroNegocio(
      "etapa_duplicada",
      atual.prioridade === dados.ordemPrioridade
        ? "Já existe uma etapa com esta prioridade!"
        : "Já existe uma etapa com esta cor!",
      409,
    );
  const auditoria = {
    atualizadoEm: ctx.agora,
    atualizadoPor: autorProcessual(ctx),
  };
  const trocadas: string[] = [];
  if (dados.padrao) {
    const antigos = await tx
      .update(publicacaoEtapa)
      .set({ ...auditoria, padrao: false })
      .where(and(escopoEtapas, eq(publicacaoEtapa.padrao, true)))
      .returning({ nome: publicacaoEtapa.etapaNome });
    trocadas.push(...antigos.map(({ nome }) => nome));
  }
  if (dados.padraoPreProcesso && (dados.judicial || dados.extrajudicial)) {
    const antigos = await tx
      .update(publicacaoEtapa)
      .set({ ...auditoria, padraoPreProcesso: false })
      .where(
        and(
          escopoEtapas,
          eq(publicacaoEtapa.padraoPreProcesso, true),
          or(
            dados.judicial ? eq(publicacaoEtapa.judicial, true) : undefined,
            dados.extrajudicial
              ? eq(publicacaoEtapa.extrajudicial, true)
              : undefined,
          ),
        ),
      )
      .returning({ nome: publicacaoEtapa.etapaNome });
    trocadas.push(...antigos.map(({ nome }) => nome));
  }
  return [...new Set(trocadas)];
}

export async function salvarCatalogo(
  ctx: Contexto,
  chave: CatalogoProcessual,
  dados: EntradaCatalogo,
  id?: bigint,
) {
  const { tabela }: Opcao = opcoes[chave];
  try {
    return await transacaoProcessual(ctx, async (tx, esc) => {
      const filtro = and(
        escopo(tabela, esc),
        id === undefined ? undefined : eq(tabela.id, id),
      );
      const [antes] =
        id === undefined ? [] : await tx.select().from(tabela).where(filtro);
      if (id !== undefined && !antes) throw naoEncontrado();
      const registro = await atributosCatalogo(tx, esc, dados);
      const padroesSubstituidos =
        "palavras" in dados
          ? await liberarPadroes(tx, ctx, esc, dados, id)
          : [];
      const [depois] = antes
        ? await tx
            .update(tabela)
            .set({
              ...registro,
              atualizadoEm: ctx.agora,
              atualizadoPor: autorProcessual(ctx),
            })
            .where(filtro)
            .returning()
        : await tx
            .insert(tabela)
            .values({
              ...registro,
              ...(tabela.escritorioId ? { escritorioId: esc } : {}),
              criadoEm: ctx.agora,
              criadoPor: autorProcessual(ctx),
            })
            .returning();
      const idSalvo = depois.id;
      if (typeof idSalvo !== "bigint")
        throw new Error("Identificador do cadastro indisponível.");
      if ("palavras" in dados) {
        await tx
          .delete(etapaPalavrasChaves)
          .where(
            and(
              eq(etapaPalavrasChaves.escritorioId, esc),
              eq(etapaPalavrasChaves.publicacaoEtapaId, idSalvo),
            ),
          );
        await tx.insert(etapaPalavrasChaves).values(
          [...new Set(dados.palavras)].map((palavraChave) => ({
            escritorioId: esc,
            publicacaoEtapaId: idSalvo,
            palavraChave,
            criadoPor: autorProcessual(ctx),
            criadoEm: ctx.agora,
          })),
        );
      }
      if ("gatilhos" in dados) {
        await tx
          .delete(configBuscaPrazoTexto)
          .where(
            and(
              eq(configBuscaPrazoTexto.escritorioId, esc),
              eq(configBuscaPrazoTexto.configBuscaPrazoId, idSalvo),
            ),
          );
        if (dados.gatilhos.length)
          await tx.insert(configBuscaPrazoTexto).values(
            [...new Set(dados.gatilhos)].map((texto) => ({
              escritorioId: esc,
              configBuscaPrazoId: idSalvo,
              texto,
              criadoPor: autorProcessual(ctx),
              criadoEm: ctx.agora,
            })),
          );
      }
      await registrarAuditoria(tx, ctx, {
        entidade: chave,
        entidadeId: idSalvo,
        acao: antes ? "alterar" : "criar",
        antes,
        depois,
      });
      return { ...depois, padroesSubstituidos };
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
        "Já existe um cadastro com este código ou valor.",
        409,
      );
    throw erro;
  }
}

export function inativarCatalogo(
  ctx: Contexto,
  chave: CatalogoProcessual,
  id: bigint,
) {
  if (Object.hasOwn(locais, chave))
    return excluirCadastroProcessual(
      ctx,
      locais[chave as keyof typeof locais],
      id,
    );
  const globais = {
    tribunais: processo.tribunalId,
    foros: processo.foroId,
    comarcas: processo.comarcaId,
    varas: processo.varaId,
    orgaos: processo.orgaoId,
  } as const;
  const coluna = globais[chave as keyof typeof globais];
  const { tabela }: Opcao = opcoes[chave];
  return transacaoProcessual(ctx, async (tx, esc) => {
    const filtro = and(escopo(tabela, esc), eq(tabela.id, id));
    const [antes] = await tx.select().from(tabela).where(filtro);
    if (!antes) throw naoEncontrado();
    // O catálogo é global. A verificação só retorna existência e protege vínculos de todos os escritórios.
    const [vinculo] = await tx
      .select({ id: processo.id })
      .from(escritorio)
      .innerJoin(
        processo,
        and(eq(processo.escritorioId, escritorio.id), eq(coluna, id)),
      )
      .limit(1);
    if (vinculo)
      throw new ErroNegocio(
        "cadastro_em_uso",
        "Este cadastro está em uso em processos.",
        409,
      );
    const [depois] = await tx
      .update(tabela)
      .set({
        excluidoEm: ctx.agora,
        atualizadoEm: ctx.agora,
        atualizadoPor: autorProcessual(ctx),
      })
      .where(filtro)
      .returning();
    await registrarAuditoria(tx, ctx, {
      entidade: chave,
      entidadeId: id,
      acao: "excluir",
      antes,
      depois,
    });
    return depois;
  });
}

export async function opcoesProcessuais(
  ctx: Contexto,
  grupo: string,
  q?: string,
  pai?: bigint,
) {
  const esc = BigInt(ctx.escritorioId);
  if (
    grupo === "profissionais" ||
    grupo === "contrapartes" ||
    grupo === "clientes"
  ) {
    const papel =
      grupo === "profissionais"
        ? "profissional"
        : grupo === "clientes"
          ? "cliente"
          : "contraparte";
    return ctx.db
      .select({ id: pessoa.id, nome: pessoa.nome })
      .from(pessoa)
      .where(
        and(
          eq(pessoa.escritorioId, esc),
          isNull(pessoa.excluidoEm),
          filtroPapelPessoa(ctx.db, esc, papel),
          q ? contem(pessoa.nome, q) : undefined,
        ),
      )
      .orderBy(asc(pessoa.nome), asc(pessoa.id))
      .limit(100);
  }
  if (grupo === "processos" || grupo === "pre-processos")
    return ctx.db
      .select({
        id: processo.id,
        nome: sql<string>`coalesce(${processo.numeroCnjNumero}, ${processo.descricaoPreProcesso}, '# ' || ${processo.id})`,
        tipoId: processo.tipoProcessoId,
      })
      .from(processo)
      .where(
        and(
          eq(processo.escritorioId, esc),
          grupo === "pre-processos"
            ? eq(processo.preProcesso, true)
            : undefined,
          q
            ? or(
                contem(processo.numeroCnjNumero, q),
                contem(processo.descricaoPreProcesso, q),
              )
            : undefined,
        ),
      )
      .orderBy(asc(processo.numeroCnjNumero), asc(processo.id))
      .limit(100);
  const adicionais = {
    "tipos-de-processo": { tabela: tipoProcesso, rotulo: tipoProcesso.nome },
    "tipos-de-requisicao": {
      tabela: tiposRequisicaoPagamento,
      rotulo: tiposRequisicaoPagamento.nome,
    },
    jornais: { tabela: jornal, rotulo: jornal.nome },
  } satisfies Record<string, Opcao>;
  const completa: Record<string, Opcao> = { ...opcoes, ...adicionais };
  if (!Object.hasOwn(completa, grupo)) throw naoEncontrado();
  const { tabela, rotulo } = completa[grupo];
  let restricao: SQL | undefined;
  if (pai !== undefined) {
    if (grupo === "envolvimentos")
      restricao = eq(envolvimento.tipoProcessoId, pai);
    if (grupo === "status-processuais")
      restricao = eq(statusProcessual.tipoProcessoId, pai);
    if (grupo === "assuntos-do-processo") restricao = eq(assunto.areaId, pai);
  }
  const codigo =
    grupo === "tipos-de-processo"
      ? tipoProcesso.codigo
      : grupo === "tipos-de-requisicao"
        ? tiposRequisicaoPagamento.codigo
        : grupo === "status-da-requisicao"
          ? statusRequisicaoPagamento.codigo
          : sql<null>`null`;
  return ctx.db
    .select({
      id: tabela.id,
      nome: rotulo,
      codigo,
      cor: grupo === "status-da-requisicao" ? statusRequisicaoPagamento.cor
        : grupo === "etapas-de-andamentos" ? publicacaoEtapa.cor : sql<null>`null`,
    })
    .from(tabela)
    .where(
      and(escopo(tabela, esc), restricao, q ? contem(rotulo, q) : undefined),
    )
    .orderBy(asc(rotulo), asc(tabela.id))
    .limit(100);
}
