import {
  atendimentoContrato,
  area,
  assunto,
  conta,
  contrato,
  contratoConfig,
  contratoDocumento,
  contratoPagamentoEvento,
  contratoPagamentoIndexador,
  contratoPagamentoOpcao,
  contratoPessoa,
  contratoProcesso,
  contratoRepasse,
  contratoRepresentante,
  contratoStatus,
  pessoa,
  pessoaGrupo,
  pessoaPapelTipo,
  pessoaRepresentantesLegais,
  unidadeIndexador,
} from "@curciol/db/schema";
import { dataISOEmSP } from "@curciol/shared/datas";
import { ErroNegocio } from "@curciol/shared/erros";
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  inArray,
  isNull,
  or,
  sql,
  type SQLWrapper,
} from "drizzle-orm";
import { registrarAuditoria } from "../auditoria.ts";
import { exigir, temPermissao } from "../autorizacao.ts";
import type { Contexto } from "../contexto.ts";
import {
  lerProcesso,
  transacaoProcessual,
  type TxProcessual,
} from "../processos/dados-processo.ts";
import { criarPreProcessoNaTransacao } from "../processos/pre-processo.service.ts";
import {
  autorContrato,
  buscarContrato,
  conflitoContrato,
  contratoNaoEncontrado,
  filtroContrato,
  joinStatusContrato,
  obterStatusContrato,
  proximoNumeroContrato,
  validarClassificacaoContrato,
  validarPercentuais,
  visibilidadeContrato,
  type ClassificacaoContrato,
  type StatusContrato,
} from "./dados-contrato.ts";
import {
  pagamentoComFinanceiro,
  pagamentosDoContrato,
  salvarPagamentosContrato,
} from "./pagamentos.persistencia.ts";
import {
  contratoInvalido,
  type EntradaPagamentoContrato,
} from "./pagamentos.ts";
import {
  contratosProcessuais,
  vinculosDoContrato,
} from "./vinculos-processuais.ts";

export type { EntradaPagamentoContrato, StatusContrato };
export { gerarParcelasContrato } from "./pagamentos.ts";

export function exigirStatusParaFinanceiro(
  status: StatusContrato | null,
  quitado = false,
): void {
  if (status === "assinado" || (status === "gerado" && !quitado)) return;
  throw new ErroNegocio(
    "status_contrato_bloqueia_financeiro",
    quitado
      ? "Somente contratos assinados permitem gerar o financeiro já quitado."
      : "O contrato precisa estar gerado ou assinado para gerar o financeiro.",
    409,
  );
}

type Percentual = { percentual?: string | null };
type EntradaContrato = ClassificacaoContrato & {
  ano?: number;
  id?: bigint;
  objeto: string;
  status?: StatusContrato;
  clientes: ({ clienteId: bigint } & Percentual)[];
  representantesIds?: bigint[];
  repasses?: ({ pessoaId: bigint } & Percentual)[];
  pagamentos?: EntradaPagamentoContrato[];
};
type EntradaAssistente = Omit<
  EntradaContrato,
  "ano" | "id" | "clientes" | "representantesIds" | "status"
> & {
  clientesIds: bigint[];
};

function exigirConfirmacao(confirmado: boolean) {
  if (!confirmado) contratoInvalido("Confirme a operação para continuar.");
}

function anoAtual(ctx: Contexto) {
  return Number(dataISOEmSP(ctx.agora).slice(0, 4));
}

function anoDoCadastro(ctx: Contexto, ano?: number) {
  const hoje = anoAtual(ctx);
  if (
    ano === undefined ||
    !Number.isInteger(ano) ||
    ano > hoje ||
    ano < hoje - 10
  )
    contratoInvalido(
      "Informe um ano de referência dos últimos dez anos ou o ano atual.",
    );
  return ano;
}

async function validarPessoas(
  tx: TxProcessual,
  escritorioId: bigint,
  ids: bigint[],
  papeis?: string[],
) {
  if (!ids.length) return;
  const distintas = [...new Set(ids)];
  const papeisValidos =
    papeis &&
    tx
      .select({ id: pessoaGrupo.pessoaId })
      .from(pessoaGrupo)
      .innerJoin(
        pessoaPapelTipo,
        and(
          eq(pessoaPapelTipo.escritorioId, pessoaGrupo.escritorioId),
          eq(pessoaPapelTipo.id, pessoaGrupo.grupoId),
        ),
      )
      .where(
        and(
          eq(pessoaGrupo.escritorioId, escritorioId),
          inArray(pessoaPapelTipo.codigo, papeis),
        ),
      );
  const encontradas = await tx
    .select({ id: pessoa.id })
    .from(pessoa)
    .where(
      and(
        eq(pessoa.escritorioId, escritorioId),
        inArray(pessoa.id, distintas),
        isNull(pessoa.excluidoEm),
        papeisValidos ? inArray(pessoa.id, papeisValidos) : undefined,
      ),
    );
  if (encontradas.length !== distintas.length) contratoNaoEncontrado();
}

async function salvarDetalhes(
  tx: TxProcessual,
  ctx: Contexto,
  id: bigint,
  entrada: EntradaContrato,
  doAssistente: boolean,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const clientes = validarPercentuais(entrada.clientes, "clientes");
  const representantes = entrada.representantesIds && [
    ...new Set(entrada.representantesIds),
  ];
  const repasses =
    entrada.repasses && validarPercentuais(entrada.repasses, "repasse");
  if (
    repasses &&
    new Set(repasses.map(({ pessoaId }) => pessoaId)).size !== repasses.length
  )
    contratoInvalido("Uma pessoa foi repetida no repasse.");
  const [config] = repasses?.length
    ? await tx
        .select()
        .from(contratoConfig)
        .where(eq(contratoConfig.escritorioId, escritorioId))
    : [];
  await Promise.all([
    validarPessoas(
      tx,
      escritorioId,
      clientes.map(({ clienteId }) => clienteId),
      ["cliente"],
    ),
    validarPessoas(
      tx,
      escritorioId,
      representantes ?? [],
      doAssistente ? undefined : ["representante_legal"],
    ),
    validarPessoas(
      tx,
      escritorioId,
      repasses
        ?.filter(({ pessoaId }) => pessoaId !== config?.pessoaEscritorioId)
        .map(({ pessoaId }) => pessoaId) ?? [],
      ["parceiro", "profissional"],
    ),
    validarPessoas(
      tx,
      escritorioId,
      repasses
        ?.filter(({ pessoaId }) => pessoaId === config?.pessoaEscritorioId)
        .map(({ pessoaId }) => pessoaId) ?? [],
    ),
  ]);
  const base = {
    escritorioId,
    contratoId: id,
    criadoEm: ctx.agora,
    criadoPor: autorContrato(ctx),
  };
  await tx
    .delete(contratoPessoa)
    .where(
      and(
        eq(contratoPessoa.escritorioId, escritorioId),
        eq(contratoPessoa.contratoId, id),
      ),
    );
  await tx
    .insert(contratoPessoa)
    .values(clientes.map((linha) => ({ ...linha, ...base })));
  if (representantes) {
    await tx
      .delete(contratoRepresentante)
      .where(
        and(
          eq(contratoRepresentante.escritorioId, escritorioId),
          eq(contratoRepresentante.contratoId, id),
        ),
      );
    if (representantes.length)
      await tx.insert(contratoRepresentante).values(
        representantes.map((representanteId) => ({
          ...base,
          representanteId,
        })),
      );
  }
  if (repasses) {
    await tx
      .delete(contratoRepasse)
      .where(
        and(
          eq(contratoRepasse.escritorioId, escritorioId),
          eq(contratoRepasse.contratoId, id),
        ),
      );
    if (repasses.length)
      await tx
        .insert(contratoRepasse)
        .values(repasses.map((repasse) => ({ ...repasse, ...base })));
  }
  if (entrada.pagamentos)
    await salvarPagamentosContrato(tx, ctx, id, entrada.pagamentos);
}

async function gravarContrato(
  tx: TxProcessual,
  ctx: Contexto,
  entrada: EntradaContrato,
  doAssistente = false,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const anterior =
    entrada.id === undefined ? null : await buscarContrato(tx, ctx, entrada.id);
  const objeto = entrada.objeto.trim();
  if (!objeto || !entrada.clientes.length)
    contratoInvalido("Informe o objeto e pelo menos um cliente.");
  const classificacao = {
    tipoProcessoId:
      entrada.tipoProcessoId === undefined
        ? anterior?.tipoProcessoId
        : entrada.tipoProcessoId,
    envolvimentoId:
      entrada.envolvimentoId === undefined
        ? anterior?.envolvimentoId
        : entrada.envolvimentoId,
    areaId: entrada.areaId === undefined ? anterior?.areaId : entrada.areaId,
    assuntoId:
      entrada.assuntoId === undefined ? anterior?.assuntoId : entrada.assuntoId,
  };
  await validarClassificacaoContrato(tx, escritorioId, classificacao);
  const autor = autorContrato(ctx);
  const statusAnterior = anterior ? anterior.status : "gerado";
  const status = entrada.status ?? statusAnterior;
  if (status !== statusAnterior) exigir(ctx, "contratos:alterar-status");
  const statusId =
    status !== null && (!anterior || status !== statusAnterior)
      ? await obterStatusContrato(tx, ctx, status)
      : undefined;
  const [registro] = anterior
    ? await tx
        .update(contrato)
        .set({
          ...classificacao,
          objeto,
          contratoStatusId: statusId,
          atualizadoEm: ctx.agora,
          atualizadoPor: autor,
        })
        .where(filtroContrato(escritorioId, anterior.id))
        .returning()
    : await tx
        .insert(contrato)
        .values({
          ...classificacao,
          escritorioId,
          objeto,
          numero: await proximoNumeroContrato(
            tx,
            escritorioId,
            anoDoCadastro(ctx, entrada.ano),
          ),
          contratoStatusId: statusId,
          criadoEm: ctx.agora,
          criadoPor: autor,
        })
        .returning();
  await salvarDetalhes(tx, ctx, registro.id, entrada, doAssistente);
  await registrarAuditoria(tx, ctx, {
    entidade: "contrato",
    entidadeId: registro.id,
    acao: anterior ? "alterar" : "criar",
    antes: anterior,
    depois: registro,
  });
  return { ...registro, status };
}

export async function salvarContrato(ctx: Contexto, entrada: EntradaContrato) {
  exigir(
    ctx,
    entrada.id === undefined ? "contratos:criar" : "contratos:editar",
  );
  return transacaoProcessual(ctx, (tx) => gravarContrato(tx, ctx, entrada));
}

export async function gerarContrato(ctx: Contexto, entrada: EntradaAssistente) {
  exigir(ctx, "contratos-gerar:criar");
  const { clientesIds, ...campos } = entrada;
  if (!clientesIds.length || new Set(clientesIds).size !== clientesIds.length)
    contratoInvalido("Selecione pelo menos um cliente sem repetir pessoas.");
  const base = Math.floor(100 / clientesIds.length);
  const clientes = clientesIds.map((clienteId, i) => ({
    clienteId,
    percentual: String(i === clientesIds.length - 1 ? 100 - base * i : base),
  }));
  return transacaoProcessual(ctx, async (tx, escritorioId) => {
    const [config] = await tx
      .select()
      .from(contratoConfig)
      .where(eq(contratoConfig.escritorioId, escritorioId));
    const representantes = await tx
      .selectDistinct({ id: pessoaRepresentantesLegais.representanteId })
      .from(pessoaRepresentantesLegais)
      .innerJoin(
        pessoa,
        and(
          eq(pessoa.escritorioId, pessoaRepresentantesLegais.escritorioId),
          eq(pessoa.id, pessoaRepresentantesLegais.representanteId),
          isNull(pessoa.excluidoEm),
        ),
      )
      .where(
        and(
          eq(pessoaRepresentantesLegais.escritorioId, escritorioId),
          inArray(pessoaRepresentantesLegais.pessoaJuridicaId, clientesIds),
          eq(pessoaRepresentantesLegais.principal, true),
        ),
      );
    return gravarContrato(
      tx,
      ctx,
      {
        ...campos,
        ano: anoAtual(ctx),
        status: "gerado",
        clientes,
        representantesIds: representantes.map(({ id }) => id),
        repasses:
          campos.repasses ??
          (config?.pessoaEscritorioId
            ? [{ pessoaId: config.pessoaEscritorioId, percentual: "100" }]
            : []),
      },
      true,
    );
  });
}

export async function lerContrato(ctx: Contexto, id: bigint) {
  exigir(ctx, "contratos:ver");
  return buscarContrato(ctx.db, ctx, id);
}

function consultaPessoasDaLista(
  db: Contexto["db"],
  esc: bigint,
  vinculos: typeof contratoPessoa | typeof contratoRepasse,
) {
  const pessoaId =
    "clienteId" in vinculos ? vinculos.clienteId : vinculos.pessoaId;
  return db
    .select({ contratoId: vinculos.contratoId, nome: pessoa.nome })
    .from(vinculos)
    .innerJoin(
      pessoa,
      and(eq(pessoa.escritorioId, esc), eq(pessoa.id, pessoaId)),
    );
}

function nomesPorContrato(vinculos: { contratoId: bigint; nome: string }[]) {
  const agrupados = new Map<bigint, string[]>();
  for (const { contratoId, nome } of vinculos) {
    const nomes = agrupados.get(contratoId);
    if (nomes) nomes.push(nome);
    else agrupados.set(contratoId, [nome]);
  }
  return agrupados;
}

function contemTexto(coluna: SQLWrapper, termo: string) {
  const busca = termo
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[\\%_]/gu, "\\$&");
  return sql`translate(lower(${coluna}), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn') like ${`%${busca}%`}`;
}

export async function listarContratos(
  ctx: Contexto,
  entrada: {
    busca?: string;
    buscaParceiro?: string;
    buscaCliente?: string;
    buscaNumero?: string;
    buscaObjeto?: string;
    cadastro?: string;
    clienteId?: bigint;
    areaId?: bigint;
    assuntoId?: bigint;
    areas?: bigint[];
    assuntos?: bigint[];
    pagina?: number;
    porPagina?: number;
    status?: StatusContrato;
    estados?: StatusContrato[];
    ordenacao?:
      | "numero"
      | "objeto"
      | "status"
      | "criado"
      | "area"
      | "assunto"
      | "clientes"
      | "parceiros";
    direcao?: "asc" | "desc";
  } = {},
) {
  exigir(ctx, "contratos:ver");
  const pagina = entrada.pagina ?? 1;
  const porPagina = entrada.porPagina ?? 20;
  if (
    !Number.isSafeInteger(pagina) ||
    pagina < 1 ||
    pagina > 1_000_000 ||
    ![10, 20, 30, 50, 100].includes(porPagina)
  )
    contratoInvalido("Informe uma paginação válida.");
  const termo = entrada.busca?.trim();
  const esc = BigInt(ctx.escritorioId);
  const parceiro = entrada.buscaParceiro?.trim();
  if (parceiro || entrada.ordenacao === "parceiros")
    exigir(ctx, "contratos:ver-repasses");
  const porParceiro = parceiro
    ? exists(
        consultaPessoasDaLista(ctx.db, esc, contratoRepasse).where(
          and(
            eq(contratoRepasse.escritorioId, esc),
            eq(contratoRepasse.contratoId, contrato.id),
            contemTexto(pessoa.nome, parceiro),
          ),
        ),
      )
    : undefined;
  const clienteId = entrada.clienteId;
  const clienteSelecionado =
    clienteId === undefined
      ? undefined
      : exists(
          ctx.db
            .select({ id: contratoPessoa.id })
            .from(contratoPessoa)
            .where(
              and(
                eq(contratoPessoa.escritorioId, esc),
                eq(contratoPessoa.contratoId, contrato.id),
                eq(contratoPessoa.clienteId, clienteId),
              ),
            ),
        );
  const porNomeCliente = (nome?: string) =>
    nome
      ? exists(
          consultaPessoasDaLista(ctx.db, esc, contratoPessoa).where(
            and(
              eq(contratoPessoa.escritorioId, esc),
              eq(contratoPessoa.contratoId, contrato.id),
              contemTexto(pessoa.nome, nome),
            ),
          ),
        )
      : undefined;
  const filtro = and(
    eq(contrato.escritorioId, esc),
    visibilidadeContrato(ctx.db, ctx),
    porParceiro,
    clienteSelecionado,
    porNomeCliente(entrada.buscaCliente),
    entrada.buscaNumero
      ? contemTexto(contrato.numero, entrada.buscaNumero)
      : undefined,
    entrada.buscaObjeto
      ? contemTexto(contrato.objeto, entrada.buscaObjeto)
      : undefined,
    entrada.cadastro
      ? sql`to_char(${contrato.criadoEm} AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD') = ${entrada.cadastro}`
      : undefined,
    entrada.areaId ? eq(contrato.areaId, entrada.areaId) : undefined,
    entrada.assuntoId ? eq(contrato.assuntoId, entrada.assuntoId) : undefined,
    entrada.areas?.length ? inArray(contrato.areaId, entrada.areas) : undefined,
    entrada.assuntos?.length
      ? inArray(contrato.assuntoId, entrada.assuntos)
      : undefined,
    termo
      ? or(
          contemTexto(contrato.numero, termo),
          contemTexto(contrato.objeto, termo),
          porNomeCliente(termo),
        )
      : undefined,
    entrada.status ? eq(contratoStatus.codigo, entrada.status) : undefined,
    entrada.estados?.length
      ? inArray(contratoStatus.codigo, entrada.estados)
      : undefined,
  );
  const primeiroVinculo = (
    vinculos: typeof contratoPessoa | typeof contratoRepasse,
  ) =>
    sql`(${ctx.db
      .select({ nome: pessoa.nome })
      .from(vinculos)
      .innerJoin(
        pessoa,
        and(
          eq(pessoa.escritorioId, esc),
          eq(
            pessoa.id,
            "clienteId" in vinculos ? vinculos.clienteId : vinculos.pessoaId,
          ),
        ),
      )
      .where(
        and(
          eq(vinculos.escritorioId, esc),
          eq(vinculos.contratoId, contrato.id),
        ),
      )
      .orderBy(asc(vinculos.id))
      .limit(1)})`;
  const colunas = {
    numero: contrato.numero,
    objeto: contrato.objeto,
    status: contratoStatus.nome,
    criado: contrato.criadoEm,
    area: area.nome,
    assunto: assunto.nome,
    clientes: primeiroVinculo(contratoPessoa),
    parceiros: primeiroVinculo(contratoRepasse),
  };
  const coluna = colunas[entrada.ordenacao ?? "criado"];
  const ordem = entrada.direcao === "asc" ? asc(coluna) : desc(coluna);
  const [items, [contagem]] = await Promise.all([
    ctx.db
      .select({
        id: contrato.id,
        numero: contrato.numero,
        objeto: contrato.objeto,
        status: contratoStatus.codigo,
        statusNome: contratoStatus.nome,
        statusCor: contratoStatus.cor,
        areaNome: area.nome,
        assuntoNome: assunto.nome,
        criadoEm: contrato.criadoEm,
      })
      .from(contrato)
      .leftJoin(contratoStatus, joinStatusContrato())
      .leftJoin(
        area,
        and(eq(area.escritorioId, esc), eq(area.id, contrato.areaId)),
      )
      .leftJoin(
        assunto,
        and(eq(assunto.escritorioId, esc), eq(assunto.id, contrato.assuntoId)),
      )
      .where(filtro)
      .orderBy(ordem, desc(contrato.id))
      .limit(porPagina)
      .offset((pagina - 1) * porPagina),
    ctx.db
      .select({ total: count() })
      .from(contrato)
      .leftJoin(contratoStatus, joinStatusContrato())
      .where(filtro),
  ]);
  const ids = items.map(({ id }) => id);
  if (!ids.length)
    return { items: [], total: contagem.total, pagina, porPagina };
  const [clientes, parceiros] = await Promise.all([
    consultaPessoasDaLista(ctx.db, esc, contratoPessoa)
      .where(
        and(
          eq(contratoPessoa.escritorioId, esc),
          inArray(contratoPessoa.contratoId, ids),
        ),
      )
      .orderBy(asc(contratoPessoa.id)),
    temPermissao(ctx, "contratos:ver-repasses")
      ? consultaPessoasDaLista(ctx.db, esc, contratoRepasse)
          .where(
            and(
              eq(contratoRepasse.escritorioId, esc),
              inArray(contratoRepasse.contratoId, ids),
            ),
          )
          .orderBy(asc(contratoRepasse.id))
      : [],
  ]);
  const clientesPorContrato = nomesPorContrato(clientes);
  const parceirosPorContrato = nomesPorContrato(parceiros);
  return {
    items: items.map((item) => ({
      ...item,
      clientesNomes: clientesPorContrato.get(item.id) ?? [],
      parceirosNomes: parceirosPorContrato.get(item.id) ?? [],
    })),
    total: contagem.total,
    pagina,
    porPagina,
  };
}

async function aplicarStatus(
  tx: TxProcessual,
  ctx: Contexto,
  anterior: Awaited<ReturnType<typeof buscarContrato>>,
  status: StatusContrato,
) {
  if (anterior.status === status) return anterior;
  const contratoStatusId = await obterStatusContrato(tx, ctx, status);
  const [registro] = await tx
    .update(contrato)
    .set({
      contratoStatusId,
      atualizadoEm: ctx.agora,
      atualizadoPor: autorContrato(ctx),
    })
    .where(filtroContrato(BigInt(ctx.escritorioId), anterior.id))
    .returning();
  await registrarAuditoria(tx, ctx, {
    entidade: "contrato",
    entidadeId: registro.id,
    acao: "alterar",
    antes: { status: anterior.status },
    depois: { status },
  });
  return { ...registro, status };
}

export async function alterarStatusContrato(
  ctx: Contexto,
  id: bigint,
  status: StatusContrato,
) {
  exigir(ctx, "contratos:alterar-status");
  return transacaoProcessual(ctx, async (tx) =>
    aplicarStatus(tx, ctx, await buscarContrato(tx, ctx, id), status),
  );
}

export async function excluirContrato(
  ctx: Contexto,
  id: bigint,
  confirmado: boolean,
) {
  exigir(ctx, "contratos:excluir");
  exigirConfirmacao(confirmado);
  return transacaoProcessual(ctx, async (tx, escritorioId) => {
    const anterior = await buscarContrato(tx, ctx, id);
    const [temConta, temDocumento, vinculo, atendimento] = await Promise.all([
      tx
        .select({ id: conta.id })
        .from(conta)
        .where(
          and(eq(conta.escritorioId, escritorioId), eq(conta.contratoId, id)),
        )
        .limit(1),
      tx
        .select({ id: contratoDocumento.id })
        .from(contratoDocumento)
        .where(
          and(
            eq(contratoDocumento.escritorioId, escritorioId),
            eq(contratoDocumento.contratoId, id),
          ),
        )
        .limit(1),
      tx
        .select({ id: contratoProcesso.id })
        .from(contratoProcesso)
        .where(vinculosDoContrato(escritorioId, id))
        .limit(1),
      tx
        .select({ id: atendimentoContrato.id })
        .from(atendimentoContrato)
        .where(
          and(
            eq(atendimentoContrato.escritorioId, escritorioId),
            eq(atendimentoContrato.contratoId, id),
          ),
        )
        .limit(1),
    ]);
    if (
      temConta.length ||
      temDocumento.length ||
      (await pagamentosDoContrato(tx, escritorioId, id)).some(
        pagamentoComFinanceiro,
      )
    ) {
      exigir(ctx, "contratos:alterar-status");
      return aplicarStatus(tx, ctx, anterior, "cancelado");
    }
    if (vinculo.length || atendimento.length)
      conflitoContrato("O contrato tem vínculo com processo ou atendimento.");
    await salvarPagamentosContrato(tx, ctx, id, []);
    await tx
      .delete(contratoPessoa)
      .where(
        and(
          eq(contratoPessoa.escritorioId, escritorioId),
          eq(contratoPessoa.contratoId, id),
        ),
      );
    await tx
      .delete(contratoRepresentante)
      .where(
        and(
          eq(contratoRepresentante.escritorioId, escritorioId),
          eq(contratoRepresentante.contratoId, id),
        ),
      );
    await tx
      .delete(contratoRepasse)
      .where(
        and(
          eq(contratoRepasse.escritorioId, escritorioId),
          eq(contratoRepasse.contratoId, id),
        ),
      );
    await tx.delete(contrato).where(filtroContrato(escritorioId, id));
    await registrarAuditoria(tx, ctx, {
      entidade: "contrato",
      entidadeId: id,
      acao: "excluir",
      antes: anterior,
    });
    return null;
  });
}

export async function vincularProcessoAoContrato(
  ctx: Contexto,
  id: bigint,
  processoId: bigint,
) {
  exigir(ctx, "contratos:editar");
  return transacaoProcessual(ctx, async (tx, escritorioId) => {
    await buscarContrato(tx, ctx, id);
    const { tipoProcessoId, envolvimentoId, areaId, assuntoId } =
      await lerProcesso(tx, escritorioId, processoId);
    const [vinculo] = await tx
      .insert(contratoProcesso)
      .values({
        escritorioId,
        contratoId: id,
        processoId,
        criadoEm: ctx.agora,
        criadoPor: autorContrato(ctx),
      })
      .onConflictDoNothing()
      .returning();
    if (!vinculo)
      conflitoContrato("Este processo já está vinculado ao contrato.");
    await tx
      .update(contrato)
      .set({
        tipoProcessoId,
        envolvimentoId,
        areaId,
        assuntoId,
        atualizadoEm: ctx.agora,
        atualizadoPor: autorContrato(ctx),
      })
      .where(filtroContrato(escritorioId, id));
    await registrarAuditoria(tx, ctx, {
      entidade: "contrato_processo",
      entidadeId: vinculo.id,
      acao: "criar",
      depois: vinculo,
    });
    return vinculo;
  });
}

export async function desvincularProcessoDoContrato(
  ctx: Contexto,
  id: bigint,
  processoId: bigint,
  confirmado: boolean,
) {
  exigir(ctx, "contratos:editar");
  exigirConfirmacao(confirmado);
  return transacaoProcessual(ctx, async (tx, escritorioId) => {
    await buscarContrato(tx, ctx, id);
    const [vinculo] = await tx
      .delete(contratoProcesso)
      .where(
        and(
          vinculosDoContrato(escritorioId, id),
          eq(contratoProcesso.processoId, processoId),
        ),
      )
      .returning();
    if (!vinculo) contratoNaoEncontrado();
    await registrarAuditoria(tx, ctx, {
      entidade: "contrato_processo",
      entidadeId: vinculo.id,
      acao: "excluir",
      antes: vinculo,
    });
  });
}

export async function criarPreProcessoDoContrato(ctx: Contexto, id: bigint) {
  exigir(ctx, "contratos:editar");
  exigir(ctx, "processos:criar");
  return transacaoProcessual(ctx, async (tx) => {
    await buscarContrato(tx, ctx, id);
    return criarPreProcessoNaTransacao(tx, ctx, id, contratosProcessuais);
  });
}

export async function opcoesDePagamento(ctx: Contexto) {
  if (!temPermissao(ctx, "contratos-gerar:criar")) exigir(ctx, "contratos:ver");
  const escritorioId = BigInt(ctx.escritorioId);
  const [opcoes, eventos, indexadores, unidades] = await Promise.all([
    ctx.db
      .select()
      .from(contratoPagamentoOpcao)
      .where(
        and(
          eq(contratoPagamentoOpcao.escritorioId, escritorioId),
          isNull(contratoPagamentoOpcao.excluidoEm),
        ),
      )
      .orderBy(asc(contratoPagamentoOpcao.nome)),
    ctx.db
      .select()
      .from(contratoPagamentoEvento)
      .where(
        and(
          eq(contratoPagamentoEvento.escritorioId, escritorioId),
          isNull(contratoPagamentoEvento.excluidoEm),
        ),
      )
      .orderBy(asc(contratoPagamentoEvento.nome)),
    ctx.db
      .select()
      .from(contratoPagamentoIndexador)
      .where(
        and(
          eq(contratoPagamentoIndexador.escritorioId, escritorioId),
          isNull(contratoPagamentoIndexador.excluidoEm),
        ),
      )
      .orderBy(asc(contratoPagamentoIndexador.nome)),
    ctx.db
      .select()
      .from(unidadeIndexador)
      .where(
        and(
          eq(unidadeIndexador.escritorioId, escritorioId),
          isNull(unidadeIndexador.excluidoEm),
        ),
      )
      .orderBy(asc(unidadeIndexador.nome)),
  ]);
  return { opcoes, eventos, indexadores, unidades };
}
