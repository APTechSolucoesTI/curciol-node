import { randomUUID } from "node:crypto";
import {
  arquivo,
  clones,
  contratoConfig,
  contrato as tabelaContrato,
  contratoDocumento,
  contratoPagamentoParcela,
  contratoPessoa,
  contratoRepasse,
  documento,
  documentoBaseContrato,
  escritorio,
  pessoa,
  usuario,
} from "@curciol/db/schema";
import { preencherDocx } from "@curciol/documents/docx";
import { dataISOEmSP } from "@curciol/shared/datas";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import {
  abrirArquivo,
  MAX_ARQUIVO,
  salvarArquivosVinculados,
} from "../arquivos/arquivo.service.ts";
import { registrarAuditoria } from "../auditoria.ts";
import { exigir } from "../autorizacao.ts";
import type { Contexto } from "../contexto.ts";
import type { DocumentosAtendimento } from "../atendimento/documento.service.ts";
import { editarFicha } from "../atendimento/atendimento.service.ts";
import { filtroPapelPessoa } from "../pessoas/leitura.service.ts";
import type { ConsultaProcessual } from "../processos/dados-processo.ts";
import {
  autorContrato,
  buscarContrato,
  filtroContrato,
} from "./dados-contrato.ts";
import { converterDocxNoWorker } from "./conversao-documentos.service.ts";
import {
  carregarClientesDocumento,
  carregarModelosDocumento,
  carregarPessoasDocumento,
  carregarVarianteDocumento,
  documentoInvalido,
  validarDadosDocumento,
} from "./documento.dados.ts";
import {
  montarVariaveisDocumento,
  type VarianteModeloDocumento,
} from "./variaveis.ts";

type Conversor = (docx: Buffer) => Promise<Buffer>;
type Cliente = Awaited<ReturnType<typeof carregarClientesDocumento>>[number];
type Modelo = Awaited<ReturnType<typeof carregarModelosDocumento>>[number];
type FatoDocumento = {
  nomeEscritorio: string;
  objeto: string;
  pagamentos: string[];
  clausulaPagamento: number;
  profissional?: { nome: string; tratamento?: string | null };
  dataValidade?: string | null;
  atendimento?: { data: Date | null };
  limiteClones?: number;
};
type PedidoContrato = {
  modelosIds?: bigint[];
  clienteIds?: bigint[];
  usarRepresentantesIds?: bigint[];
  origem?: "assistente" | "contrato";
  signal?: AbortSignal;
};
type PedidoAvulso = {
  modelosIds: bigint[];
  clienteIds: bigint[];
  objeto?: string;
  dataValidade?: string | null;
  signal?: AbortSignal;
};

const ausente = () =>
  new ErroNegocio("documento_nao_encontrado", "Documento não encontrado.", 404);

async function nomeEscritorio(ctx: Contexto) {
  const [registro] = await ctx.db
    .select({ nome: escritorio.nome })
    .from(escritorio)
    .where(eq(escritorio.id, BigInt(ctx.escritorioId)));
  if (!registro) throw ausente();
  return registro.nome;
}

function varianteDe({
  cliente,
  representante,
}: Cliente): VarianteModeloDocumento {
  return cliente.tipo === "PJ" ? "pj" : representante ? "pfrep" : "pf";
}

function dataValidade(valor: string | null | undefined) {
  if (valor == null || valor === "") return null;
  try {
    if (/^\d{4}-\d{2}-\d{2}$/u.test(valor) && dataISOEmSP(valor) === valor)
      return valor;
  } catch (erro) {
    if (!(erro instanceof RangeError)) throw erro;
  }
  throw documentoInvalido("Informe uma data de validade válida.");
}

async function prepararWord(
  ctx: Contexto,
  modelo: Modelo,
  grupo: Cliente[],
  variante: VarianteModeloDocumento,
  fato: FatoDocumento,
) {
  const configuracao = await carregarVarianteDocumento(
    ctx.db,
    BigInt(ctx.escritorioId),
    modelo.id,
    variante,
  );
  const clausulas = fato.pagamentos.map((texto, indice) => ({
    numero:
      (modelo.clausulaPagamento ?? fato.clausulaPagamento) + "." + (indice + 1),
    texto,
  }));
  const informacoesPagamento = clausulas
    .map(({ numero, texto }) => numero + " " + texto)
    .join("\n\n");
  for (const { cliente, representante } of grupo)
    validarDadosDocumento(
      configuracao,
      modelo.nome,
      variante,
      cliente,
      representante,
      fato.objeto,
      informacoesPagamento,
    );

  const arquivoModelo = await abrirArquivo(
    ctx,
    configuracao.arquivoDocxId,
    async () => true,
  );
  const template = Buffer.from(await arquivoModelo.arrayBuffer());
  const autenticador = randomUUID();
  const montarDados = ({ cliente, representante }: Cliente, indice: number) =>
    montarVariaveisDocumento({
      ...fato,
      cliente,
      representante,
      variante,
      indice: indice + 1,
      autenticador,
      informacoesPagamento,
    });
  const { raiz } = montarDados(grupo[0], 0);
  const word = preencherDocx(
    template,
    raiz,
    (bloco) => {
      if (variante !== "misto")
        return bloco.includes("_") ||
          Number(bloco.slice(5)) > (fato.limiteClones ?? 9)
          ? []
          : [raiz];
      const tipo = /_(PF|PJ)$/u.exec(bloco)?.[1];
      return grupo
        .filter(({ cliente }) => !tipo || cliente.tipo === tipo)
        .map((item, i) => montarDados(item, i).clone);
    },
    clausulas,
  );
  if (word.length > MAX_ARQUIVO)
    throw documentoInvalido("O Word gerado excede o tamanho permitido.");
  const titulo = [
    modelo.nome,
    grupo.length === 1 ? grupo[0].cliente.nome : "Misto",
  ].join(" ");
  const nome = [...titulo.replace(/[<>:"/\\|?*\u0000-\u001f]/gu, "-").trim()]
    .slice(0, 100)
    .join("");
  return { word, autenticador, modeloId: modelo.id, nome: nome || "documento" };
}

async function prepararLote(
  ctx: Contexto,
  modelos: Modelo[],
  clientes: Cliente[],
  fato: FatoDocumento,
  misturar: boolean,
  converter: Conversor,
  signal?: AbortSignal,
) {
  const misto =
    misturar && new Set(clientes.map(({ cliente }) => cliente.tipo)).size > 1;
  const palavras = [];
  for (const modelo of modelos) {
    if (misto)
      palavras.push(await prepararWord(ctx, modelo, clientes, "misto", fato));
    else
      for (const cliente of clientes)
        palavras.push(
          await prepararWord(ctx, modelo, [cliente], varianteDe(cliente), fato),
        );
  }
  const convertidos = [];
  for (const item of palavras) {
    signal?.throwIfAborted();
    const pdf = await converter(item.word);
    if (pdf.length > MAX_ARQUIVO)
      throw documentoInvalido("O PDF gerado excede o tamanho permitido.");
    convertidos.push({ ...item, pdf });
  }
  signal?.throwIfAborted();
  return convertidos;
}

function arquivosDoLote(lote: Awaited<ReturnType<typeof prepararLote>>) {
  return lote.flatMap(({ word, pdf, nome }) => [
    {
      nome: nome + ".docx",
      bytes: word,
      permitidos: ["docx"],
      maxBytes: MAX_ARQUIVO,
    },
    {
      nome: nome + ".pdf",
      bytes: pdf,
      permitidos: ["pdf"],
      maxBytes: MAX_ARQUIVO,
    },
  ]);
}

function registroDocumento(
  ctx: Contexto,
  arquivosIds: string[],
  indice: number,
  item: { autenticador: string; modeloId: bigint },
  validade: string | null,
) {
  return {
    escritorioId: BigInt(ctx.escritorioId),
    criadoPor: autorContrato(ctx),
    criadoEm: ctx.agora,
    dtPreenchimento: ctx.agora,
    dtValidade: validade,
    arquivoDocxId: arquivosIds[indice * 2],
    arquivoPdfId: arquivosIds[indice * 2 + 1],
    modeloDocumentoId: item.modeloId,
    autenticador: item.autenticador,
  };
}

async function profissionalDoContrato(ctx: Contexto, contratoId: bigint) {
  const esc = BigInt(ctx.escritorioId);
  const [profissional] = await ctx.db
    .select({ nome: pessoa.nome, tratamento: pessoa.tratamento })
    .from(contratoRepasse)
    .innerJoin(
      pessoa,
      and(
        eq(pessoa.escritorioId, esc),
        eq(pessoa.id, contratoRepasse.pessoaId),
        isNull(pessoa.excluidoEm),
      ),
    )
    .where(
      and(
        eq(contratoRepasse.escritorioId, esc),
        eq(contratoRepasse.contratoId, contratoId),
        filtroPapelPessoa(ctx.db, esc, "profissional"),
      ),
    )
    .orderBy(asc(contratoRepasse.id))
    .limit(1);
  return profissional;
}

async function idsDosModelosBase(ctx: Contexto, areaId: bigint | null) {
  const rows = await ctx.db
    .select({ id: documentoBaseContrato.modeloDocumentoId })
    .from(documentoBaseContrato)
    .where(
      and(
        eq(documentoBaseContrato.escritorioId, BigInt(ctx.escritorioId)),
        areaId === null
          ? isNull(documentoBaseContrato.areaId)
          : eq(documentoBaseContrato.areaId, areaId),
      ),
    )
    .orderBy(asc(documentoBaseContrato.id));
  return rows.map(({ id }) => id);
}

async function contratoParaDocumento(
  db: ConsultaProcessual,
  ctx: Contexto,
  id: bigint,
  origem: PedidoContrato["origem"],
) {
  if (origem !== "assistente") return buscarContrato(db, ctx, id);
  const [item] = await db
    .select()
    .from(tabelaContrato)
    .where(
      and(
        filtroContrato(BigInt(ctx.escritorioId), id),
        eq(tabelaContrato.criadoPor, autorContrato(ctx)),
      ),
    );
  if (!item) throw ausente();
  return item;
}

export async function gerarDocumentosContrato(
  ctx: Contexto,
  contratoId: bigint,
  pedido: PedidoContrato,
  converter: Conversor = (word) =>
    converterDocxNoWorker(ctx, word, pedido.signal),
) {
  exigir(
    ctx,
    pedido.origem === "assistente"
      ? "contratos-gerar:criar"
      : "contratos:editar",
  );
  const contrato = await contratoParaDocumento(
    ctx.db,
    ctx,
    contratoId,
    pedido.origem,
  );
  const esc = contrato.escritorioId;
  const podePdf =
    pedido.origem !== "assistente" || (await podeImprimirDocumento(ctx));
  const [
    vinculos,
    pagamentos,
    [config],
    modelos,
    nome,
    profissional,
    [limite],
  ] = await Promise.all([
    ctx.db
      .select({ id: contratoPessoa.clienteId })
      .from(contratoPessoa)
      .where(
        and(
          eq(contratoPessoa.escritorioId, esc),
          eq(contratoPessoa.contratoId, contratoId),
        ),
      )
      .orderBy(asc(contratoPessoa.id)),
    ctx.db
      .select({ descritivo: contratoPagamentoParcela.descritivo })
      .from(contratoPagamentoParcela)
      .where(
        and(
          eq(contratoPagamentoParcela.escritorioId, esc),
          eq(contratoPagamentoParcela.contratoId, contratoId),
        ),
      )
      .orderBy(
        asc(contratoPagamentoParcela.contratoOpcaoPagamentoId),
        asc(contratoPagamentoParcela.id),
      ),
    ctx.db
      .select({ clausulaPagamento: contratoConfig.clausulaPagamento })
      .from(contratoConfig)
      .where(eq(contratoConfig.escritorioId, esc)),
    carregarModelosDocumento(
      ctx.db,
      esc,
      [
        ...new Set(
          pedido.modelosIds ?? (await idsDosModelosBase(ctx, contrato.areaId)),
        ),
      ],
      pedido.origem === "assistente"
        ? "gerar"
        : pedido.modelosIds
          ? "contrato"
          : undefined,
    ),
    nomeEscritorio(ctx),
    pedido.origem === "assistente"
      ? undefined
      : profissionalDoContrato(ctx, contratoId),
    ctx.db
      .select({ qtd: clones.qtd })
      .from(clones)
      .where(eq(clones.escritorioId, esc)),
  ]);
  const vinculados = new Set(vinculos.map(({ id }) => id));
  const ids = [...new Set(pedido.clienteIds ?? vinculados)];
  if (ids.some((id) => !vinculados.has(id))) throw ausente();
  const clientes = await carregarClientesDocumento(ctx.db, esc, ids);
  const selecionados = new Set(pedido.usarRepresentantesIds ?? []);
  if (
    selecionados.size &&
    new Set(clientes.map(({ cliente }) => cliente.tipo)).size > 1
  )
    throw documentoInvalido("O modelo misto usa os próprios clientes.");
  for (const id of selecionados) {
    const item = clientes.find(({ cliente }) => cliente.id === id);
    if (!item?.representante)
      throw documentoInvalido(
        "O cliente selecionado precisa ter representante principal.",
      );
  }
  const destinatarios = clientes.map((item) =>
    selecionados.has(item.cliente.id)
      ? { cliente: item.representante!, representante: undefined }
      : item,
  );
  const lote = await prepararLote(
    ctx,
    modelos,
    destinatarios,
    {
      nomeEscritorio: nome,
      objeto: contrato.objeto,
      pagamentos: pagamentos.map(({ descritivo }) => descritivo ?? ""),
      clausulaPagamento: config?.clausulaPagamento ?? 1,
      profissional,
      limiteClones: limite?.qtd || 9,
    },
    true,
    converter,
    pedido.signal,
  );
  return salvarArquivosVinculados(
    ctx,
    arquivosDoLote(lote),
    async (tx, arquivosIds) => {
      await contratoParaDocumento(tx, ctx, contratoId, pedido.origem);
      const items = await tx
        .insert(contratoDocumento)
        .values(
          lote.map((item, i) => ({
            ...registroDocumento(ctx, arquivosIds, i, item, null),
            contratoId,
          })),
        )
        .returning();
      for (const item of items)
        await registrarAuditoria(tx, ctx, {
          entidade: "contrato_documento",
          entidadeId: item.id,
          acao: "criar",
          depois: item,
        });
      return items.map((item, i) => ({
        ...item,
        nome: lote[i].nome,
        arquivoPdfId: podePdf ? item.arquivoPdfId : null,
      }));
    },
  );
}

export async function gerarDocumentosAvulsos(
  ctx: Contexto,
  pedido: PedidoAvulso,
  converter: Conversor = (word) =>
    converterDocxNoWorker(ctx, word, pedido.signal),
) {
  exigir(ctx, "documentos-gerar:criar");
  const esc = BigInt(ctx.escritorioId);
  const validade = dataValidade(pedido.dataValidade);
  const [modelos, clientes, nome] = await Promise.all([
    carregarModelosDocumento(ctx.db, esc, [...new Set(pedido.modelosIds)]),
    carregarClientesDocumento(ctx.db, esc, [...new Set(pedido.clienteIds)]),
    nomeEscritorio(ctx),
  ]);
  const lote = await prepararLote(
    ctx,
    modelos,
    clientes,
    {
      nomeEscritorio: nome,
      objeto: pedido.objeto?.trim() ?? "",
      dataValidade: validade,
      pagamentos: [],
      clausulaPagamento: 1,
    },
    false,
    converter,
    pedido.signal,
  );
  return salvarArquivosVinculados(
    ctx,
    arquivosDoLote(lote),
    async (tx, arquivosIds) => {
      const items = await tx
        .insert(documento)
        .values(
          lote.map((item, i) =>
            registroDocumento(ctx, arquivosIds, i, item, validade),
          ),
        )
        .returning();
      for (const item of items)
        await registrarAuditoria(tx, ctx, {
          entidade: "documento",
          entidadeId: item.id,
          acao: "criar",
          depois: item,
        });
      return items;
    },
  );
}

function escopoAvulso(ctx: Contexto) {
  // PENDENCIA PEND-054: o histórico avulso pertence ao autor no escritório ativo.
  return and(
    eq(documento.escritorioId, BigInt(ctx.escritorioId)),
    eq(documento.criadoPor, autorContrato(ctx)),
    isNull(documento.atendimentoId),
  );
}

export async function listarDocumentosAvulsos(ctx: Contexto) {
  exigir(ctx, "documentos-gerar:ver");
  const rows = await ctx.db
    .select({ item: documento, nome: arquivo.nomeOriginal })
    .from(documento)
    .innerJoin(
      arquivo,
      and(
        eq(arquivo.escritorioId, documento.escritorioId),
        eq(arquivo.id, documento.arquivoDocxId),
      ),
    )
    .where(escopoAvulso(ctx))
    .orderBy(desc(documento.dtPreenchimento), desc(documento.id));
  const podeImprimir = rows.length > 0 && (await podeImprimirDocumento(ctx));
  return rows.map(({ item, nome }) => ({
    ...item,
    nome,
    arquivoPdfId: podeImprimir ? item.arquivoPdfId : null,
  }));
}

async function podeImprimirDocumento(ctx: Contexto) {
  if (ctx.usuario.isAdmin) return true;
  const esc = BigInt(ctx.escritorioId);
  const [profissional] = await ctx.db
    .select({ id: pessoa.id })
    .from(pessoa)
    .innerJoin(usuario, eq(usuario.pessoaId, pessoa.id))
    .where(
      and(
        eq(pessoa.escritorioId, esc),
        eq(usuario.id, autorContrato(ctx)),
        isNull(pessoa.excluidoEm),
        filtroPapelPessoa(ctx.db, esc, "profissional"),
      ),
    );
  return Boolean(profissional);
}

async function exigirPdf(ctx: Contexto, formato: "docx" | "pdf") {
  if (formato === "pdf" && !(await podeImprimirDocumento(ctx)))
    throw new ErroNegocio(
      "sem_permissao",
      "A impressão exige um profissional habilitado.",
      403,
    );
}

export async function abrirDocumentoAvulso(
  ctx: Contexto,
  id: bigint,
  formato: "docx" | "pdf",
) {
  exigir(ctx, "documentos-gerar:ver");
  await exigirPdf(ctx, formato);
  const [item] = await ctx.db
    .select()
    .from(documento)
    .where(and(escopoAvulso(ctx), eq(documento.id, id)));
  const arquivo = formato === "pdf" ? item?.arquivoPdfId : item?.arquivoDocxId;
  if (!arquivo || item.invalidadoEm) throw ausente();
  return abrirArquivo(ctx, arquivo, async () => true);
}

function escopoContrato(ctx: Contexto, contratoId: bigint) {
  return and(
    eq(contratoDocumento.escritorioId, BigInt(ctx.escritorioId)),
    eq(contratoDocumento.contratoId, contratoId),
  );
}

export async function listarDocumentosContrato(
  ctx: Contexto,
  contratoId: bigint,
) {
  exigir(ctx, "contratos:ver");
  await buscarContrato(ctx.db, ctx, contratoId);
  const rows = await ctx.db
    .select({ item: contratoDocumento, nome: arquivo.nomeOriginal })
    .from(contratoDocumento)
    .innerJoin(
      arquivo,
      and(
        eq(arquivo.escritorioId, contratoDocumento.escritorioId),
        eq(arquivo.id, contratoDocumento.arquivoDocxId),
      ),
    )
    .where(escopoContrato(ctx, contratoId))
    .orderBy(
      desc(contratoDocumento.dtPreenchimento),
      desc(contratoDocumento.id),
    );
  const podeImprimir = rows.length > 0 && (await podeImprimirDocumento(ctx));
  return rows.map(({ item, nome }) => ({
    ...item,
    nome,
    arquivoPdfId: podeImprimir ? item.arquivoPdfId : null,
  }));
}

export async function gerarDocumentosDaFicha(
  ctx: Contexto,
  id: bigint,
  pedidos: Parameters<NonNullable<DocumentosAtendimento["gerarLote"]>>[2],
  converter: Conversor = (word) => converterDocxNoWorker(ctx, word),
) {
  const esc = BigInt(ctx.escritorioId);
  const nome = await nomeEscritorio(ctx);
  const renderizados: (Awaited<ReturnType<typeof prepararLote>>[number] & {
    validade: string | null;
    observacao?: string;
  })[] = [];
  for (const pedido of pedidos) {
    const { registro } = pedido;
    if (registro.escritorioId !== esc || registro.id !== id) throw ausente();
    const [clientes, profissionais, modelos] = await Promise.all([
      carregarClientesDocumento(ctx.db, esc, [registro.clienteId]),
      carregarPessoasDocumento(ctx.db, esc, [registro.profissionalId]),
      carregarModelosDocumento(ctx.db, esc, [pedido.modeloId], "atendimento"),
    ]);
    const validade = dataValidade(pedido.validade);
    const [item] = await prepararLote(
      ctx,
      modelos,
      clientes,
      {
        nomeEscritorio: nome,
        objeto: pedido.observacao ?? registro.informacoes ?? "",
        profissional: profissionais.get(registro.profissionalId),
        dataValidade: validade,
        pagamentos: [],
        clausulaPagamento: 1,
        atendimento: { data: registro.dtInicio ?? registro.criadoEm },
      },
      false,
      converter,
    );
    renderizados.push({ ...item, validade, observacao: pedido.observacao });
  }
  return salvarArquivosVinculados(
    ctx,
    arquivosDoLote(renderizados),
    (tx, arquivosIds) =>
      editarFicha(
        ctx,
        id,
        async (_tx, atual) => {
          if (
            pedidos.some(
              ({ registro }) =>
                registro.clienteId !== atual.clienteId ||
                registro.profissionalId !== atual.profissionalId,
            )
          )
            throw new ErroNegocio(
              "ficha_alterada",
              "A ficha mudou durante a geração. Recarregue e tente novamente.",
              409,
            );
          const items = await tx
            .insert(documento)
            .values(
              renderizados.map((item, i) => ({
                ...registroDocumento(ctx, arquivosIds, i, item, item.validade),
                atendimentoId: id,
                observacao: item.observacao,
              })),
            )
            .returning({ id: documento.id });
          const ids = items.map(({ id }) => id);
          await registrarAuditoria(tx, ctx, {
            entidade: "atendimento",
            entidadeId: id,
            acao: "acao_especial",
            depois: { documentos: ids },
          });
          return ids;
        },
        "editar",
        tx,
      ),
  );
}

export async function abrirDocumentoContrato(
  ctx: Contexto,
  contratoId: bigint,
  id: bigint,
  formato: "docx" | "pdf",
  origem?: PedidoContrato["origem"],
) {
  exigir(
    ctx,
    origem === "assistente" ? "contratos-gerar:criar" : "contratos:ver",
  );
  await contratoParaDocumento(ctx.db, ctx, contratoId, origem);
  await exigirPdf(ctx, formato);
  const [item] = await ctx.db
    .select()
    .from(contratoDocumento)
    .where(
      and(
        escopoContrato(ctx, contratoId),
        eq(contratoDocumento.id, id),
        origem === "assistente"
          ? eq(contratoDocumento.criadoPor, autorContrato(ctx))
          : undefined,
      ),
    );
  const arquivo = formato === "pdf" ? item?.arquivoPdfId : item?.arquivoDocxId;
  if (!arquivo || item.invalidadoEm) throw ausente();
  return abrirArquivo(ctx, arquivo, async () => true);
}

export async function invalidarDocumentoContrato(
  ctx: Contexto,
  contratoId: bigint,
  id: bigint,
) {
  if (!ctx.usuario.isAdmin)
    throw new ErroNegocio(
      "sem_permissao",
      "Somente o administrador pode invalidar documentos.",
      403,
    );
  return ctx.db.transaction(async (tx) => {
    await buscarContrato(tx, ctx, contratoId);
    const filtro = and(
      escopoContrato(ctx, contratoId),
      eq(contratoDocumento.id, id),
    );
    const [antes] = await tx
      .select()
      .from(contratoDocumento)
      .where(filtro)
      .for("update");
    if (!antes) throw ausente();
    if (antes.invalidadoEm) return antes;
    // PENDENCIA PEND-054: a invalidação preserva os arquivos originais no histórico.
    const [depois] = await tx
      .update(contratoDocumento)
      .set({
        invalidadoEm: ctx.agora,
        invalidadoPor: autorContrato(ctx),
        dtValidade: dataISOEmSP(ctx.agora),
        autenticador: null,
        atualizadoPor: autorContrato(ctx),
        atualizadoEm: ctx.agora,
      })
      .where(filtro)
      .returning();
    await registrarAuditoria(tx, ctx, {
      entidade: "contrato_documento",
      entidadeId: id,
      acao: "acao_especial",
      antes,
      depois,
    });
    return depois;
  });
}
