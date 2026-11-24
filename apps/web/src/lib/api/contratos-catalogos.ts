import { exigir } from "@curciol/core/autorizacao";
import { registrarAuditoria } from "@curciol/core/auditoria";
import { MAX_ARQUIVO, salvarArquivo } from "@curciol/core/arquivos";
import type { Contexto } from "@curciol/core/contexto";
import {
  area,
  clones,
  contratoConfig,
  contratoPagamentoEvento,
  contratoPagamentoIndexador,
  contratoPagamentoOpcao,
  contratoStatus,
  documentoBaseContrato,
  modeloDocAplicacao,
  modeloDocTipoAplicacao,
  modeloDocumento,
  modeloDocumentoMisto,
  modeloDocumentoPf,
  modeloDocumentoPfrep,
  modeloDocumentoPj,
  pessoa,
  tipoModeloDocumento,
  unidadeIndexador,
} from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, asc, eq, getTableColumns, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { lerFormulario } from "./arquivos";

const tabelas = {
  status: contratoStatus,
  "opcoes-de-pagamento": contratoPagamentoOpcao,
  eventos: contratoPagamentoEvento,
  indexadores: contratoPagamentoIndexador,
  unidades: unidadeIndexador,
  "tipos-de-modelo": tipoModeloDocumento,
  "modelos-de-documento": modeloDocumento,
} as const;
type Tabela = keyof typeof tabelas;
const variantes = {
  pf: modeloDocumentoPf,
  pj: modeloDocumentoPj,
  pfrep: modeloDocumentoPfrep,
  misto: modeloDocumentoMisto,
};
const usos = [
  "financeiro",
  "atendimento",
  "contrato",
  "processo",
  "gerar",
] as const;
const nome = z.string().trim().min(1).max(255);
const id = z
  .string()
  .regex(/^[1-9]\d{0,18}$/u)
  .transform(BigInt)
  .refine((valor) => valor <= 9223372036854775807n);
const camposPorTabela = {
  status: z.strictObject({
    nome,
    cor: z
      .string()
      .regex(/^#[0-9a-f]{6}$/iu)
      .nullish(),
    codigo: z.enum(["gerado", "assinado", "cancelado"]).nullish(),
  }),
  "opcoes-de-pagamento": z.strictObject({
    nome,
    descricao1: z.string().trim().min(1).max(50000),
    descricaon: z.string().trim().min(1).max(50000),
    recebeValor: z.boolean(),
    recebeData: z.boolean(),
    recebeEvento: z.boolean(),
    recebeIndexador: z.boolean(),
  }),
  eventos: z.strictObject({ nome }),
  indexadores: z.strictObject({ nome }),
  unidades: z.strictObject({
    nome,
    simbolo: z.string().max(10).nullish(),
    extenso: z.string().max(255).nullish(),
  }),
  "tipos-de-modelo": z.strictObject({ nome }),
  "modelos-de-documento": z.strictObject({
    nome,
    ativo: z.boolean(),
    tipoModeloDocumentoId: id,
    clausulaPagamento: z.number().int().positive().nullish(),
    aplicacoes: z.array(z.enum(usos)).max(5).optional(),
    areasIds: z.array(id.nullable()).max(100).optional(),
  }),
};
const naoEncontrado = () =>
  new ErroNegocio("cadastro_nao_encontrado", "Cadastro não encontrado.", 404);
function dados<S extends z.ZodType>(schema: S, valor: unknown): z.output<S> {
  const validado = schema.safeParse(valor);
  if (!validado.success)
    throw new ErroNegocio(
      "dados_invalidos",
      validado.error.issues[0]?.message ?? "Dados inválidos.",
      422,
    );
  return validado.data;
}
function tabelaDo(recurso: string): Tabela {
  if (!Object.hasOwn(tabelas, recurso)) throw naoEncontrado();
  return recurso as Tabela;
}
function programa(recurso: string) {
  if (recurso === "unidades") return "configuracoes-contratos-indexadores";
  return (
    "configuracoes-" +
    (recurso === "tipos-de-modelo" || recurso === "modelos-de-documento"
      ? "documentos"
      : "contratos") +
    "-" +
    recurso
  );
}

export async function lerCatalogosContratos(
  ctx: Contexto,
  recurso: string,
  registroId?: bigint,
) {
  exigir(ctx, programa(recurso) + ":ver");
  const escritorioId = BigInt(ctx.escritorioId);
  const { db } = ctx;
  if (recurso === "configuracao" || recurso === "clones") {
    if (registroId) throw naoEncontrado();
    const tabela = recurso === "clones" ? clones : contratoConfig;
    const [registro] = await db
      .select()
      .from(tabela)
      .where(eq(tabela.escritorioId, escritorioId));
    return (
      registro ??
      (recurso === "clones"
        ? { qtd: 9 }
        : { clausulaPagamento: 1, pessoaEscritorioId: null })
    );
  }
  const tabela = tabelas[tabelaDo(recurso)];
  const linhas = await db
    .select()
    .from(tabela)
    .where(
      and(
        eq(tabela.escritorioId, escritorioId),
        registroId ? eq(tabela.id, registroId) : undefined,
        isNull(tabela.excluidoEm),
      ),
    )
    .orderBy(asc(tabela.nome), asc(tabela.id));
  if (!registroId) return linhas;
  if (!linhas[0]) throw naoEncontrado();
  if (recurso !== "modelos-de-documento") return linhas[0];
  const [aplicacoes, areas, linhasVariantes, tipos] = await Promise.all([
    db
      .select({ codigo: modeloDocTipoAplicacao.codigo })
      .from(modeloDocAplicacao)
      .innerJoin(
        modeloDocTipoAplicacao,
        and(
          eq(modeloDocTipoAplicacao.escritorioId, escritorioId),
          eq(modeloDocTipoAplicacao.id, modeloDocAplicacao.tipoAplicacaoId),
        ),
      )
      .where(
        and(
          eq(modeloDocAplicacao.escritorioId, escritorioId),
          eq(modeloDocAplicacao.modeloDocumentoId, registroId),
        ),
      ),
    db
      .select({ id: documentoBaseContrato.areaId })
      .from(documentoBaseContrato)
      .where(
        and(
          eq(documentoBaseContrato.escritorioId, escritorioId),
          eq(documentoBaseContrato.modeloDocumentoId, registroId),
        ),
      ),
    Promise.all(
      Object.entries(variantes).map(async ([tipo, tabela]) => {
        const [variante] = await db
          .select()
          .from(tabela)
          .where(
            and(
              eq(tabela.escritorioId, escritorioId),
              eq(tabela.modeloDocumentoId, registroId),
            ),
          );
        return [tipo, variante ?? null] as const;
      }),
    ),
    db
      .select({ id: tipoModeloDocumento.id, nome: tipoModeloDocumento.nome })
      .from(tipoModeloDocumento)
      .where(
        and(
          eq(tipoModeloDocumento.escritorioId, escritorioId),
          isNull(tipoModeloDocumento.excluidoEm),
        ),
      )
      .orderBy(asc(tipoModeloDocumento.nome)),
  ]);
  return {
    ...linhas[0],
    aplicacoes: aplicacoes.map(({ codigo }) => codigo),
    areasIds: areas.map(({ id }) => id),
    variantes: Object.fromEntries(linhasVariantes),
    tipos,
  };
}

export async function opcoesModelosContrato(ctx: Contexto) {
  exigir(ctx, programa("modelos-de-documento") + ":ver");
  const esc = BigInt(ctx.escritorioId);
  const [tipos, areas] = await Promise.all([
    ctx.db
      .select({ id: tipoModeloDocumento.id, nome: tipoModeloDocumento.nome })
      .from(tipoModeloDocumento)
      .where(
        and(
          eq(tipoModeloDocumento.escritorioId, esc),
          isNull(tipoModeloDocumento.excluidoEm),
        ),
      )
      .orderBy(asc(tipoModeloDocumento.nome)),
    ctx.db
      .select({ id: area.id, nome: area.nome })
      .from(area)
      .where(and(eq(area.escritorioId, esc), isNull(area.excluidoEm)))
      .orderBy(asc(area.nome)),
  ]);
  return { tipos, areas };
}

export async function salvarCatalogoContrato(
  ctx: Contexto,
  recurso: string,
  valor: unknown,
  registroId?: bigint,
  inativar = false,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const usuario = BigInt(ctx.usuario.id);
  const criacao = { criadoEm: ctx.agora, criadoPor: usuario };
  const alteracao = { atualizadoEm: ctx.agora, atualizadoPor: usuario };
  if (recurso === "configuracao" || recurso === "clones") {
    exigir(ctx, programa(recurso) + ":editar");
    if (registroId || inativar) throw naoEncontrado();
    return ctx.db.transaction(async (tx) => {
      if (recurso === "clones") {
        const campos = dados(
          z.strictObject({ qtd: z.number().int().min(1).max(99) }),
          valor,
        );
        const [item] = await tx
          .insert(clones)
          .values({ ...campos, escritorioId, ...criacao })
          .onConflictDoUpdate({
            target: clones.escritorioId,
            set: { ...campos, ...alteracao },
          })
          .returning();
        await registrarAuditoria(tx, ctx, {
          entidade: "clones",
          entidadeId: item.id,
          acao: "alterar",
          depois: item,
        });
        return item;
      }
      const campos = dados(
        z.strictObject({
          clausulaPagamento: z.number().int().positive(),
          pessoaEscritorioId: id.nullish(),
        }),
        valor,
      );
      if (campos.pessoaEscritorioId) {
        const [sede] = await tx
          .select({ id: pessoa.id })
          .from(pessoa)
          .where(
            and(
              eq(pessoa.escritorioId, escritorioId),
              eq(pessoa.id, campos.pessoaEscritorioId),
              isNull(pessoa.excluidoEm),
            ),
          );
        if (!sede) throw naoEncontrado();
      }
      const [item] = await tx
        .insert(contratoConfig)
        .values({ ...campos, escritorioId, ...criacao })
        .onConflictDoUpdate({
          target: contratoConfig.escritorioId,
          set: { ...campos, ...alteracao },
        })
        .returning();
      await registrarAuditoria(tx, ctx, {
        entidade: "contrato_config",
        entidadeId: item.id,
        acao: "alterar",
        depois: item,
      });
      return item;
    });
  }
  const chave = tabelaDo(recurso);
  const tabela = tabelas[chave];
  exigir(
    ctx,
    programa(recurso) +
      ":" +
      (inativar ? "excluir" : registroId ? "editar" : "criar"),
  );
  return ctx.db.transaction(async (tx) => {
    const filtro = registroId
      ? and(
          eq(tabela.escritorioId, escritorioId),
          eq(tabela.id, registroId),
          isNull(tabela.excluidoEm),
        )
      : undefined;
    const [antes] = registroId
      ? await tx.select().from(tabela).where(filtro).for("update")
      : [];
    if (registroId && !antes) throw naoEncontrado();
    if (inativar) {
      if (!registroId) throw naoEncontrado();
      if (
        chave === "status" &&
        antes &&
        "codigo" in antes &&
        antes.codigo !== null
      )
        throw new ErroNegocio(
          "status_em_uso",
          "O status operacional é usado pelas transições dos contratos.",
          409,
        );
      const [item] = await tx
        .update(tabela)
        .set({ excluidoEm: ctx.agora, ...alteracao })
        .where(filtro)
        .returning();
      await registrarAuditoria(tx, ctx, {
        entidade: programa(recurso),
        entidadeId: item.id,
        acao: "excluir",
        antes,
        depois: item,
      });
      return item;
    }
    const campos = dados(camposPorTabela[chave], valor);
    const { aplicacoes, areasIds, ...salvar } = campos as typeof campos & {
      aplicacoes?: (typeof usos)[number][];
      areasIds?: (bigint | null)[];
    };
    if ("tipoModeloDocumentoId" in salvar) {
      const [tipo] = await tx
        .select({ id: tipoModeloDocumento.id })
        .from(tipoModeloDocumento)
        .where(
          and(
            eq(tipoModeloDocumento.escritorioId, escritorioId),
            eq(tipoModeloDocumento.id, salvar.tipoModeloDocumentoId),
            isNull(tipoModeloDocumento.excluidoEm),
          ),
        );
      if (!tipo) throw naoEncontrado();
    }
    if (
      chave === "status" &&
      antes &&
      "codigo" in antes &&
      antes.codigo &&
      "codigo" in salvar &&
      salvar.codigo !== antes.codigo
    )
      throw new ErroNegocio(
        "status_em_uso",
        "O código operacional do status precisa ser preservado.",
        409,
      );
    const [item] = registroId
      ? await tx
          .update(tabela)
          .set({ ...salvar, ...alteracao })
          .where(filtro)
          .returning()
      : await tx
          .insert(tabela)
          .values({ ...salvar, escritorioId, ...criacao })
          .returning();
    if (aplicacoes) {
      const selecionadas = [...new Set(aplicacoes)];
      if (selecionadas.length)
        await tx
          .insert(modeloDocTipoAplicacao)
          .values(
            selecionadas.map((codigo) => ({
              escritorioId,
              codigo,
              nome: codigo,
              ...criacao,
            })),
          )
          .onConflictDoNothing();
      const tipos = selecionadas.length
        ? await tx
            .select()
            .from(modeloDocTipoAplicacao)
            .where(
              and(
                eq(modeloDocTipoAplicacao.escritorioId, escritorioId),
                inArray(modeloDocTipoAplicacao.codigo, selecionadas),
              ),
            )
        : [];
      await tx
        .delete(modeloDocAplicacao)
        .where(
          and(
            eq(modeloDocAplicacao.escritorioId, escritorioId),
            eq(modeloDocAplicacao.modeloDocumentoId, item.id),
          ),
        );
      if (tipos.length)
        await tx
          .insert(modeloDocAplicacao)
          .values(
            tipos.map(({ id }) => ({
              escritorioId,
              modeloDocumentoId: item.id,
              tipoAplicacaoId: id,
              ...criacao,
            })),
          );
    }
    if (areasIds) {
      const selecao = [...new Set(areasIds)];
      const ids = selecao.filter((id): id is bigint => id !== null);
      const encontradas = ids.length
        ? await tx
            .select({ id: area.id })
            .from(area)
            .where(
              and(
                eq(area.escritorioId, escritorioId),
                inArray(area.id, ids),
                isNull(area.excluidoEm),
              ),
            )
        : [];
      if (encontradas.length !== ids.length) throw naoEncontrado();
      await tx
        .delete(documentoBaseContrato)
        .where(
          and(
            eq(documentoBaseContrato.escritorioId, escritorioId),
            eq(documentoBaseContrato.modeloDocumentoId, item.id),
          ),
        );
      if (selecao.length)
        await tx
          .insert(documentoBaseContrato)
          .values(
            selecao.map((areaId) => ({
              escritorioId,
              areaId,
              modeloDocumentoId: item.id,
              ...criacao,
            })),
          );
    }
    await registrarAuditoria(tx, ctx, {
      entidade: programa(recurso),
      entidadeId: item.id,
      acao: antes ? "alterar" : "criar",
      antes,
      depois: item,
    });
    return item;
  });
}

export async function salvarVarianteContrato(
  ctx: Contexto,
  modeloId: bigint,
  tipo: string,
  request: Request,
) {
  exigir(ctx, programa("modelos-de-documento") + ":editar");
  if (!Object.hasOwn(variantes, tipo)) throw naoEncontrado();
  const tabela = variantes[tipo as keyof typeof variantes];
  const escritorioId = BigInt(ctx.escritorioId);
  const formulario = await lerFormulario(request);
  const enviado = formulario.get("arquivo");
  if (
    enviado !== null &&
    (!(enviado instanceof File) || enviado.size > MAX_ARQUIVO)
  )
    throw new ErroNegocio(
      "arquivo_invalido",
      "Envie um Word de até 10 MiB.",
      422,
    );
  const flags = Object.fromEntries(
    Object.entries(getTableColumns(tabela))
      .filter(([, coluna]) => coluna.dataType === "boolean")
      .map(([nome]) => [nome, formulario.get(nome) === "true"]),
  );
  const gravar = async (
    tx: Parameters<Parameters<Contexto["db"]["transaction"]>[0]>[0],
    idDoNovoArquivo?: string,
  ) => {
    const [modelo] = await tx
      .select({ id: modeloDocumento.id })
      .from(modeloDocumento)
      .where(
        and(
          eq(modeloDocumento.escritorioId, escritorioId),
          eq(modeloDocumento.id, modeloId),
          isNull(modeloDocumento.excluidoEm),
        ),
      );
    if (!modelo) throw naoEncontrado();
    const autor = BigInt(ctx.usuario.id);
    const filtro = and(
      eq(tabela.escritorioId, escritorioId),
      eq(tabela.modeloDocumentoId, modeloId),
    );
    const [antes] = await tx.select().from(tabela).where(filtro).for("update");
    const arquivoDocxId = idDoNovoArquivo ?? antes?.arquivoDocxId;
    if (!arquivoDocxId)
      throw new ErroNegocio(
        "arquivo_invalido",
        "Envie o Word desta variante.",
        422,
      );
    const [item] = await tx
      .insert(tabela)
      .values({
        escritorioId,
        modeloDocumentoId: modeloId,
        arquivoDocxId,
        ...flags,
        criadoEm: ctx.agora,
        criadoPor: autor,
      })
      .onConflictDoUpdate({
        target: [tabela.escritorioId, tabela.modeloDocumentoId],
        set: {
          arquivoDocxId,
          ...flags,
          atualizadoEm: ctx.agora,
          atualizadoPor: autor,
        },
      })
      .returning();
    await registrarAuditoria(tx, ctx, {
      entidade: "modelo_documento",
      entidadeId: modeloId,
      acao: "alterar",
      antes,
      depois: { tipo, arquivoDocxId, varianteId: item.id },
    });
  };
  if (enviado instanceof File)
    await salvarArquivo(
      ctx,
      {
        nome: enviado.name,
        bytes: new Uint8Array(await enviado.arrayBuffer()),
        permitidos: ["docx"],
        maxBytes: MAX_ARQUIVO,
      },
      gravar,
    );
  else await ctx.db.transaction((tx) => gravar(tx));
}
