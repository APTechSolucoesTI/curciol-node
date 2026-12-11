import {
  conta,
  contaCaixa,
  extrato,
  lancamento,
  lancamentoProfissional,
  pessoa,
  tipoConta,
  tipoExtrato,
  tipoPagamento,
  categoriaConta,
  tipoDocumentoFinanceiro,
  tipoDocFinanceiroPadrao,
  banco,
  tipoContaCaixa,
} from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import type {
  FiltrosContasFinanceiras,
  FiltrosExtratoFinanceiro,
} from "@curciol/shared/financeiro";
import {
  and,
  asc,
  desc,
  count,
  eq,
  isNull,
  gte,
  lte,
  inArray,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import type { Contexto } from "../contexto.ts";
import { filtroPapelPessoa } from "../pessoas/leitura.service.ts";
import { hojeFinanceiro, invalido } from "./conta.regras.ts";
import type { TipoConta } from "./conta.persistencia.ts";
import { filtroCaixa } from "./conta-caixa.service.ts";
import { filtroExtrato } from "./extrato.service.ts";

type Paginacao = {
  page: number;
  pageSize: number;
  sort?: string;
  dir?: string;
  q?: string;
};
const comAcentos = "áàâãäéèêëíìîïóòõôöúùûüçñ";
const semAcentos = "aaaaaeeeeiiiiooooouuuucn";

function busca(coluna: SQL, q: string) {
  const texto = q
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[\\%_]/g, "\\$&");
  return sql`translate(lower(${coluna}), ${comAcentos}, ${semAcentos}) like ${"%" + texto + "%"}`;
}

function fora(razao: string): never {
  throw new ErroNegocio("financeiro_nao_encontrado", razao, 404);
}

function conferirPeriodo({ inicio, fim }: { inicio?: string; fim?: string }) {
  if (inicio && fim && inicio > fim)
    invalido("A data inicial não pode ser maior que a final.");
}

export async function listarContas(
  ctx: Contexto,
  tipo: TipoConta,
  q: FiltrosContasFinanceiras,
) {
  conferirPeriodo(q);
  const escritorioId = BigInt(ctx.escritorioId);
  const hoje = hojeFinanceiro(ctx.agora);
  const cancelada = sql<boolean>`(${conta.canceladoEm} is not null or ${conta.totalParcelas} = 0)`;
  const aberta = and(eq(conta.quitada, false), sql`not ${cancelada}`);
  const campos = {
    id: conta.id,
    descricao: conta.descricao,
    numeroDocumento: conta.numeroDocumento,
    historica: conta.historica,
    pessoa: pessoa.nome,
    pessoaId: pessoa.id,
    totalConta: conta.totalConta,
    quitada: conta.quitada,
    vencimento: conta.proximoVencimentoLancamento,
    canceladoEm: conta.canceladoEm,
    cancelada,
    categoria: categoriaConta.nome,
    caixa: contaCaixa.nome,
    processoId: conta.processoId,
    requisicaoId: conta.requisicaoPagamentoId,
  };
  const status = {
    aberta,
    quitada: and(eq(conta.quitada, true), isNull(conta.canceladoEm)),
    vencida: and(
      aberta,
      sql`${conta.proximoVencimentoLancamento} < ${hoje}::date`,
    ),
    a_vencer: and(aberta, gte(conta.proximoVencimentoLancamento, hoje)),
    cancelada,
  };
  const filtro = and(
    eq(conta.escritorioId, escritorioId),
    eq(tipoConta.codigo, tipo),
    q.q
      ? or(
          busca(sql`${conta.descricao}`, q.q),
          busca(sql`${pessoa.nome}`, q.q),
          busca(sql`${conta.numeroDocumento}`, q.q),
          busca(sql`${conta.id}::text`, q.q),
        )
      : undefined,
    q.status ? status[q.status] : undefined,
    q.estados?.length
      ? or(...q.estados.map((estado) => status[estado]))
      : undefined,
    q.codigo ? eq(conta.id, q.codigo) : undefined,
    q.descricao ? busca(sql`${conta.descricao}`, q.descricao) : undefined,
    q.pessoa ? busca(sql`${pessoa.nome}`, q.pessoa) : undefined,
    q.total ? eq(conta.totalConta, q.total) : undefined,
    q.pessoaId ? eq(conta.pessoaId, q.pessoaId) : undefined,
    q.pessoas?.length ? inArray(conta.pessoaId, q.pessoas) : undefined,
    q.categoriaId ? eq(conta.categoriaContaId, q.categoriaId) : undefined,
    q.categorias?.length
      ? inArray(conta.categoriaContaId, q.categorias)
      : undefined,
    // PENDENCIA PEND-031: ligar os filtros aos vínculos dos processos e das requisições.
    q.requisicaoId
      ? eq(conta.requisicaoPagamentoId, q.requisicaoId)
      : undefined,
    q.processoId ? eq(conta.processoId, q.processoId) : undefined,
    q.caixaId ? eq(conta.contaCaixaId, q.caixaId) : undefined,
    q.caixas?.length ? inArray(conta.contaCaixaId, q.caixas) : undefined,
    q.inicio ? gte(conta.proximoVencimentoLancamento, q.inicio) : undefined,
    q.fim ? lte(conta.proximoVencimentoLancamento, q.fim) : undefined,
  );
  const colunas = {
    descricao: conta.descricao,
    pessoa: pessoa.nome,
    totalConta: conta.totalConta,
    vencimento: conta.proximoVencimentoLancamento,
    situacao: sql`case when ${cancelada} then 'Cancelada' when ${conta.quitada} then 'Quitada' else 'Em aberto' end`,
    categoria: categoriaConta.nome,
    caixa: contaCaixa.nome,
    processo: conta.processoId,
    requisicao: conta.requisicaoPagamentoId,
  };
  const coluna = colunas[q.sort as keyof typeof colunas] ?? conta.id;
  const itens = await ctx.db
    .select(campos)
    .from(conta)
    .innerJoin(
      tipoConta,
      and(
        eq(tipoConta.escritorioId, escritorioId),
        eq(tipoConta.id, conta.tipoContaId),
      ),
    )
    .innerJoin(
      pessoa,
      and(eq(pessoa.escritorioId, escritorioId), eq(pessoa.id, conta.pessoaId)),
    )
    .innerJoin(
      categoriaConta,
      and(
        eq(categoriaConta.escritorioId, escritorioId),
        eq(categoriaConta.id, conta.categoriaContaId),
      ),
    )
    .leftJoin(
      contaCaixa,
      and(
        eq(contaCaixa.escritorioId, escritorioId),
        eq(contaCaixa.id, conta.contaCaixaId),
      ),
    )
    .where(filtro)
    .orderBy(q.dir === "asc" ? asc(coluna) : desc(coluna), desc(conta.id))
    .limit(q.pageSize)
    .offset((q.page - 1) * q.pageSize);
  const [{ total }] = await ctx.db
    .select({ total: count() })
    .from(conta)
    .innerJoin(
      tipoConta,
      and(
        eq(tipoConta.escritorioId, escritorioId),
        eq(tipoConta.id, conta.tipoContaId),
      ),
    )
    .innerJoin(
      pessoa,
      and(eq(pessoa.escritorioId, escritorioId), eq(pessoa.id, conta.pessoaId)),
    )
    .where(filtro);
  return { itens, total, page: q.page, pageSize: q.pageSize };
}

export async function lerConta(ctx: Contexto, tipo: TipoConta, id: bigint) {
  const escritorioId = BigInt(ctx.escritorioId);
  const [registro] = await ctx.db
    .select({ conta, pessoa: pessoa.nome })
    .from(conta)
    .innerJoin(
      tipoConta,
      and(
        eq(tipoConta.escritorioId, escritorioId),
        eq(tipoConta.id, conta.tipoContaId),
      ),
    )
    .innerJoin(
      pessoa,
      and(eq(pessoa.escritorioId, escritorioId), eq(pessoa.id, conta.pessoaId)),
    )
    .where(
      and(
        eq(conta.escritorioId, escritorioId),
        eq(conta.id, id),
        eq(tipoConta.codigo, tipo),
      ),
    );
  return registro ?? fora("Conta não encontrada.");
}

export async function detalharConta(
  ctx: Contexto,
  tipo: TipoConta,
  id: bigint,
) {
  const registro = await lerConta(ctx, tipo, id);
  const escritorioId = BigInt(ctx.escritorioId);
  const parcelas = await ctx.db
    .select()
    .from(lancamento)
    .where(
      and(
        eq(lancamento.escritorioId, escritorioId),
        eq(lancamento.contaId, id),
      ),
    )
    .orderBy(asc(lancamento.parcela));
  const ids = parcelas.map((p) => p.id);
  const [movimentos, profissionais] = !ids.length
    ? [[], []]
    : await Promise.all([
        ctx.db
          .select()
          .from(extrato)
          .where(
            and(
              eq(extrato.escritorioId, escritorioId),
              inArray(extrato.lancamentoId, ids),
            ),
          )
          .orderBy(asc(extrato.id)),
        ctx.db
          .select({
            parcelaId: lancamentoProfissional.lancamentoId,
            pessoaId: lancamentoProfissional.pessoaId,
            nome: pessoa.nome,
          })
          .from(lancamentoProfissional)
          .innerJoin(
            pessoa,
            and(
              eq(pessoa.escritorioId, escritorioId),
              eq(pessoa.id, lancamentoProfissional.pessoaId),
            ),
          )
          .where(
            and(
              eq(lancamentoProfissional.escritorioId, escritorioId),
              inArray(lancamentoProfissional.lancamentoId, ids),
            ),
          )
          .orderBy(asc(lancamentoProfissional.id)),
      ]);
  return { ...registro, parcelas, movimentos, profissionais };
}

function whereExtrato(escritorioId: bigint, q: FiltrosExtratoFinanceiro) {
  conferirPeriodo(q);
  const data =
    q.porData === "lancamento"
      ? sql`e.data_lancamento`
      : q.porData === "previsao"
        ? sql`e.data_previsao_compensacao`
        : sql`e.data_compensacao`;
  const clausulas = [sql`e.escritorio_id = ${escritorioId}`];
  if (q.inicio) clausulas.push(sql`${data} >= ${q.inicio}::date`);
  if (q.fim) clausulas.push(sql`${data} <= ${q.fim}::date`);
  if (q.q) clausulas.push(busca(sql`e.historico`, q.q));
  if (q.historico) clausulas.push(busca(sql`e.historico`, q.historico));
  if (q.caixaId?.length)
    clausulas.push(
      sql`e.conta_caixa_id in (${sql.join(
        q.caixaId.map((id) => sql`${id}`),
        sql`, `,
      )})`,
    );
  if (q.tipoId?.length)
    clausulas.push(
      sql`e.tipo_extrato_id in (${sql.join(
        q.tipoId.map((id) => sql`${id}`),
        sql`, `,
      )})`,
    );
  if (q.pagamentoIds?.length)
    clausulas.push(sql`coalesce(lp.tipo_pagamento_id, l.tipo_pagamento_id) in (${sql.join(q.pagamentoIds.map((id) => sql`${id}`), sql`, `)})`);
  if (q.entrada) clausulas.push(sql`e.entrada_valor = ${q.entrada}::numeric`);
  if (q.saida) clausulas.push(sql`e.saida_valor = ${q.saida}::numeric`);
  if (q.pessoaId) clausulas.push(sql`c.pessoa_id = ${q.pessoaId}`);
  if (q.pessoas?.length)
    clausulas.push(
      sql`c.pessoa_id in (${sql.join(
        q.pessoas.map((id) => sql`${id}`),
        sql`, `,
      )})`,
    );
  if (q.processoId)
    clausulas.push(sql`(
      c.processo_id in (select id from processos_filtrados)
      or (c.processo_id is null and exists (
        select 1 from contrato_processo cp
        join processos_filtrados pf on pf.id = cp.processo_id
        where cp.escritorio_id = ${escritorioId} and cp.contrato_id = c.contrato_id
      ))
    )`);
  const condicao = (situacao: "estornado" | "compensado" | "pendente") =>
    situacao === "estornado"
      ? sql`(e.cancelado_em is not null or e.estorno_de_id is not null)`
      : sql`(e.cancelado_em is null and e.estorno_de_id is null and e.compensado = ${situacao === "compensado"})`;
  if (q.situacao) clausulas.push(condicao(q.situacao));
  if (q.estados?.length)
    clausulas.push(sql`(${sql.join(q.estados.map(condicao), sql` or `)})`);
  return { data, filtro: sql.join(clausulas, sql` and `) };
}

function baseExtrato(escritorioId: bigint, q: FiltrosExtratoFinanceiro) {
  const { data, filtro } = whereExtrato(escritorioId, q);
  const familia = q.processoId
    ? sql`with recursive processos_filtrados(id) as (
        select p.id from processo p
        where p.escritorio_id = ${escritorioId} and p.id = ${q.processoId}
        union
        select v.processo_incidente_id from processo_vinculo v
        join processos_filtrados pf on pf.id = v.processo_principal_id
        where v.escritorio_id = ${escritorioId}
      )`
    : sql``;
  return sql`
    ${familia}
    select e.id, e.lote_pagamento_id as lote, e.conta_caixa_id as caixa_id, cc.nome as caixa,
      e.lancamento_id as parcela_id, c.id as conta_id, c.processo_id, p.nome as pessoa,
      e.historico, lp.historico as complemento, e.entrada_valor as entrada, e.saida_valor as saida,
      ${data} as dia, e.data_compensacao, e.compensado,
      e.cancelado_em is not null or e.estorno_de_id is not null as estornado, te.codigo as tipo, te.nome as tipo_nome,
      tp.nome as tipo_pagamento
    from extrato e
    join conta_caixa cc on cc.escritorio_id=e.escritorio_id and cc.id=e.conta_caixa_id
    join tipo_extrato te on te.escritorio_id=e.escritorio_id and te.id=e.tipo_extrato_id
    left join lote_pagamento lp on lp.escritorio_id=e.escritorio_id and lp.id=e.lote_pagamento_id
    left join lancamento l on l.escritorio_id=e.escritorio_id and l.id=e.lancamento_id
    left join tipo_pagamento tp on tp.escritorio_id=e.escritorio_id and tp.id=coalesce(lp.tipo_pagamento_id, l.tipo_pagamento_id)
    left join conta c on c.escritorio_id=l.escritorio_id and c.id=l.conta_id
    left join pessoa p on p.escritorio_id=c.escritorio_id and p.id=c.pessoa_id
    where ${filtro}
  `;
}

type LinhaExtrato = {
  id: string;
  loteId: string | null;
  caixaId: string;
  caixa: string;
  pessoa: string | null;
  parcelaId: string | null;
  contaId: string | null;
  processoId: string | null;
  historico: string | null;
  entrada: string;
  saida: string;
  data: string | null;
  dataCompensacao: string | null;
  situacao: string;
  tipo: string;
  tipoNome: string;
  tipoPagamento: string | null;
  quantidade: number;
};

export async function listarExtrato(
  ctx: Contexto,
  q: FiltrosExtratoFinanceiro,
) {
  const base = baseExtrato(BigInt(ctx.escritorioId), q);
  const colunas = {
    data: sql`resumo.dia`,
    descricao: sql`historico`,
    pessoa: sql`resumo.pessoa`,
    caixa: sql`resumo.caixa`,
    tipo: sql`resumo.tipo_nome`,
    tipoPagamento: sql`resumo.tipo_pagamento`,
    entrada: sql`resumo.soma_entrada`,
    saida: sql`resumo.soma_saida`,
    situacao: sql`situacao`,
    processo: sql`resumo.processo_id`,
  };
  const coluna = colunas[q.sort as keyof typeof colunas] ?? sql`resumo.id`;
  const dir = q.dir === "asc" ? sql`asc` : sql`desc`;
  const consulta = sql`
    with base as (${base}), resumo as (
      select *,
        row_number() over janela as representante, count(*) over janela as quantidade,
        sum(entrada) over janela as soma_entrada, sum(saida) over janela as soma_saida,
        bool_and(compensado) over janela as todos, bool_or(compensado) over janela as algum,
        bool_and(estornado) over janela as todos_estornados, max(data_compensacao) over janela as ultima
      from base
      window janela as (partition by (lote is null), coalesce(lote, id)
        order by id rows between unbounded preceding and unbounded following)
    )
    select id::text, lote::text as "loteId", caixa_id::text as "caixaId", caixa, pessoa,
      parcela_id::text as "parcelaId", conta_id::text as "contaId", processo_id::text as "processoId",
      case when lote is null then historico else 'LOTE Nº ' || lote || coalesce(' - ' || complemento, '') end as historico,
      soma_entrada::text as entrada, soma_saida::text as saida, dia::text as data,
      case when todos then ultima::text else null end as "dataCompensacao",
      case when todos_estornados then 'Estornado' when todos then 'Compensado' when algum then 'Parcial' else 'Pendente' end as situacao,
      tipo, tipo_nome as "tipoNome", tipo_pagamento as "tipoPagamento", quantidade::int, count(*) over ()::int as total
    from resumo where representante=1 order by ${coluna} ${dir} nulls last, resumo.id desc
    limit ${q.pageSize} offset ${(q.page - 1) * q.pageSize}
  `;
  const resultado = await ctx.db.execute<LinhaExtrato & { total: number }>(
    consulta,
  );
  const total =
    resultado[0]?.total ??
    (q.page === 1
      ? 0
      : (
          await ctx.db.execute<{ total: number }>(sql`
    select count(*)::int as total from (select distinct (lote is null), coalesce(lote, id) from (${base}) movimento) grupos
  `)
        )[0].total);
  return {
    itens: resultado.map(({ total: _, ...linha }) => linha),
    total,
    page: q.page,
    pageSize: q.pageSize,
  };
}

export async function lerExtrato(ctx: Contexto, id: bigint) {
  const [movimento] = await ctx.db
    .select({ movimento: extrato, tipo: tipoExtrato.codigo })
    .from(extrato)
    .innerJoin(
      tipoExtrato,
      and(
        eq(tipoExtrato.escritorioId, extrato.escritorioId),
        eq(tipoExtrato.id, extrato.tipoExtratoId),
      ),
    )
    .where(filtroExtrato(BigInt(ctx.escritorioId), id));
  return movimento ?? fora("Movimento do extrato não encontrado.");
}

export async function lerContaCaixa(ctx: Contexto, id: bigint) {
  const [caixa] = await ctx.db
    .select()
    .from(contaCaixa)
    .where(
      and(
        filtroCaixa(BigInt(ctx.escritorioId), id),
        isNull(contaCaixa.excluidoEm),
      ),
    );
  return caixa ?? fora("Conta-caixa não encontrada.");
}

export async function listarContasCaixa(ctx: Contexto, q: Paginacao & { nome?: string; saldo?: string; saldoNaoCompensado?: string; ativo?: "sim" | "nao" }) {
  const filtro = and(
    eq(contaCaixa.escritorioId, BigInt(ctx.escritorioId)),
    isNull(contaCaixa.excluidoEm),
    q.q ? busca(sql`${contaCaixa.nome}`, q.q) : undefined,
    q.nome ? busca(sql`${contaCaixa.nome}`, q.nome) : undefined,
    q.saldo ? eq(contaCaixa.saldo, q.saldo) : undefined,
    q.saldoNaoCompensado ? eq(contaCaixa.saldoNaoCompensado, q.saldoNaoCompensado) : undefined,
    q.ativo ? eq(contaCaixa.ativo, q.ativo === "sim") : undefined,
  );
  const campos = { id: contaCaixa.id, saldo: contaCaixa.saldo, saldoNaoCompensado: contaCaixa.saldoNaoCompensado, ativo: contaCaixa.ativo };
  const campo = campos[q.sort as keyof typeof campos] ?? contaCaixa.nome;
  const [{ total }] = await ctx.db
    .select({ total: count() })
    .from(contaCaixa)
    .where(filtro);
  const itens = await ctx.db
    .select()
    .from(contaCaixa)
    .where(filtro)
    .orderBy(q.dir === "desc" ? desc(campo) : asc(campo), asc(contaCaixa.id))
    .limit(q.pageSize)
    .offset((q.page - 1) * q.pageSize);
  return { itens, total, page: q.page, pageSize: q.pageSize };
}

export async function opcoesFinanceiras(ctx: Contexto) {
  const id = BigInt(ctx.escritorioId);
  const db = ctx.db;
  const nomes = (tabela: typeof pessoa | typeof contaCaixa) =>
    db
      .select({ id: tabela.id, nome: tabela.nome })
      .from(tabela)
      .where(
        and(
          eq(tabela.escritorioId, id),
          isNull(tabela.excluidoEm),
          tabela === contaCaixa ? eq(contaCaixa.ativo, true) : undefined,
        ),
      )
      .orderBy(asc(tabela.nome))
      .limit(1000);
  const [
    pessoas,
    profissionais,
    caixas,
    pagamentos,
    categorias,
    documentos,
    tiposConta,
    tiposCaixa,
    tiposExtrato,
    padroes,
    bancos,
  ] = await Promise.all([
    nomes(pessoa),
    db
      .select({ id: pessoa.id, nome: pessoa.nome })
      .from(pessoa)
      .where(
        and(
          eq(pessoa.escritorioId, id),
          isNull(pessoa.excluidoEm),
          or(
            filtroPapelPessoa(db, id, "profissional"),
            sql`exists(select 1 from parceiro pr where pr.escritorio_id = ${id} and pr.pessoa_id = ${pessoa.id} and pr.excluido_em is null)`,
          ),
        ),
      )
      .orderBy(asc(pessoa.nome))
      .limit(1000),
    nomes(contaCaixa),
    db
      .select({
        id: tipoPagamento.id,
        nome: tipoPagamento.nome,
        codigo: tipoPagamento.codigo,
      })
      .from(tipoPagamento)
      .where(
        and(
          eq(tipoPagamento.escritorioId, id),
          isNull(tipoPagamento.excluidoEm),
          eq(tipoPagamento.ativo, true),
        ),
      )
      .orderBy(asc(tipoPagamento.nome)),
    db
      .select({
        id: categoriaConta.id,
        nome: categoriaConta.nome,
        tipoContaId: categoriaConta.tipoContaId,
      })
      .from(categoriaConta)
      .where(
        and(
          eq(categoriaConta.escritorioId, id),
          isNull(categoriaConta.excluidoEm),
        ),
      )
      .orderBy(asc(categoriaConta.nome)),
    db
      .select({
        id: tipoDocumentoFinanceiro.id,
        nome: tipoDocumentoFinanceiro.nome,
        tipoContaId: tipoDocumentoFinanceiro.tipoContaId,
        geraCodigo: tipoDocumentoFinanceiro.geraCodigo,
        codigo: tipoDocumentoFinanceiro.codigo,
      })
      .from(tipoDocumentoFinanceiro)
      .where(
        and(
          eq(tipoDocumentoFinanceiro.escritorioId, id),
          isNull(tipoDocumentoFinanceiro.excluidoEm),
        ),
      )
      .orderBy(asc(tipoDocumentoFinanceiro.nome)),
    db
      .select({
        id: tipoConta.id,
        nome: tipoConta.nome,
        codigo: tipoConta.codigo,
      })
      .from(tipoConta)
      .where(and(eq(tipoConta.escritorioId, id), isNull(tipoConta.excluidoEm)))
      .orderBy(asc(tipoConta.nome)),
    db
      .select({
        id: tipoContaCaixa.id,
        nome: tipoContaCaixa.nome,
        codigo: tipoContaCaixa.codigo,
      })
      .from(tipoContaCaixa)
      .where(
        and(
          eq(tipoContaCaixa.escritorioId, id),
          isNull(tipoContaCaixa.excluidoEm),
        ),
      )
      .orderBy(asc(tipoContaCaixa.nome)),
    db
      .select({
        id: tipoExtrato.id,
        nome: tipoExtrato.nome,
        codigo: tipoExtrato.codigo,
      })
      .from(tipoExtrato)
      .where(
        and(eq(tipoExtrato.escritorioId, id), isNull(tipoExtrato.excluidoEm)),
      )
      .orderBy(asc(tipoExtrato.nome)),
    db
      .select({
        id: tipoDocFinanceiroPadrao.id,
        nome: tipoDocFinanceiroPadrao.nome,
      })
      .from(tipoDocFinanceiroPadrao)
      .where(
        and(
          eq(tipoDocFinanceiroPadrao.escritorioId, id),
          isNull(tipoDocFinanceiroPadrao.excluidoEm),
        ),
      )
      .orderBy(asc(tipoDocFinanceiroPadrao.nome)),
    db
      .select({ id: banco.id, nome: banco.nome })
      .from(banco)
      .where(isNull(banco.excluidoEm))
      .orderBy(asc(banco.nome)),
  ]);
  return {
    pessoas,
    profissionais,
    caixas,
    pagamentos,
    categorias,
    documentos,
    tiposConta,
    tiposCaixa,
    tiposExtrato,
    padroes,
    bancos,
  };
}

type CaixaDoRelatorio = {
  id: string;
  nome: string;
  tipo: string;
  dtInicial: string;
  agencia: string | null;
  conta: string | null;
  banco: string | null;
  saldoAnterior: string;
  saldoPosterior: string;
};

type MovimentoDoRelatorio = {
  id: string;
  dia: string | null;
  dataCompensacao: string | null;
  tipo: string;
  historico: string | null;
  entrada: string;
  saida: string;
  compensado: boolean;
};

export type DadosRelatorioExtrato = {
  caixas: CaixaDoRelatorio[];
  movimentos: (caixaId: string) => AsyncIterable<MovimentoDoRelatorio>;
  porCompensacao: boolean;
  filtrado: boolean;
  limitado: boolean;
};

const limiteLinhasRelatorio = 20_000;
const tamanhoBlocoRelatorio = 250;

export async function extratoParaRelatorio(
  ctx: Contexto,
  q: FiltrosExtratoFinanceiro,
  consumir: (relatorio: DadosRelatorioExtrato) => Promise<void>,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const base = baseExtrato(escritorioId, q);
  const hoje = hojeFinanceiro(ctx.agora);
  await ctx.db.transaction(
    async (tx) => {
      const caixas = await tx.execute<CaixaDoRelatorio>(sql`
      select cc.id::text, cc.nome, tc.nome as tipo, cc.dt_inicial::text as "dtInicial", cc.codigo_agencia as agencia,
        cc.codigo_conta as conta, b.nome as banco,
        (cc.saldo_inicial + coalesce(sum(e.entrada_valor - e.saida_valor) filter (where e.data_compensacao < ${q.inicio ?? null}::date), 0))::text as "saldoAnterior",
        (cc.saldo_inicial + coalesce(sum(e.entrada_valor - e.saida_valor) filter (where e.data_compensacao <= ${(q.porData === "compensacao" ? q.fim : null) ?? hoje}::date), 0))::text as "saldoPosterior"
      from conta_caixa cc join tipo_conta_caixa tc on tc.escritorio_id=cc.escritorio_id and tc.id=cc.tipo_conta_caixa_id
      left join banco b on b.id=cc.banco_id
      left join extrato e on e.escritorio_id=cc.escritorio_id and e.conta_caixa_id=cc.id and e.compensado
      where cc.escritorio_id = ${escritorioId}
        ${
          q.caixaId?.length
            ? sql`and cc.id in (${sql.join(
                q.caixaId.map((id) => sql`${id}`),
                sql`, `,
              )})`
            : sql`and cc.excluido_em is null`
        }
      group by cc.id, tc.nome, b.nome order by cc.nome, cc.id
    `);
      const idsCaixas = caixas.map((caixa) => sql`${caixa.id}::bigint`);
      const [{ quantidade }] = idsCaixas.length
        ? await tx.execute<{ quantidade: number }>(sql`
      select count(*)::int as quantidade from (
        select 1 from (${base}) linhas where caixa_id in (${sql.join(idsCaixas, sql`, `)})
        limit ${limiteLinhasRelatorio + 1}
      ) limitadas
    `)
        : [{ quantidade: 0 }];

      let restantes = limiteLinhasRelatorio;
      async function* movimentos(caixaId: string) {
        let anterior: MovimentoDoRelatorio | undefined;
        while (restantes > 0) {
          const limite = Math.min(tamanhoBlocoRelatorio, restantes);
          const bloco: MovimentoDoRelatorio[] =
            await tx.execute<MovimentoDoRelatorio>(sql`
          select id::text, dia::text, data_compensacao::text as "dataCompensacao",
            tipo, historico, entrada::text, saida::text, compensado
          from (${base}) projecao
          where caixa_id = ${caixaId}::bigint
          ${
            anterior
              ? sql`and (coalesce(dia, 'infinity'::date), projecao.id) >
            (coalesce(${anterior.dia}::date, 'infinity'::date), ${anterior.id}::bigint)`
              : sql.empty()
          }
          order by projecao.dia nulls last, projecao.id limit ${limite}
        `);
          for (const linha of bloco) {
            restantes -= 1;
            yield linha;
          }
          if (bloco.length < limite) break;
          anterior = bloco.at(-1);
        }
      }
      await consumir({
        caixas,
        movimentos,
        limitado: quantidade > limiteLinhasRelatorio,
        porCompensacao:
          q.porData === "compensacao" && Boolean(q.inicio || q.fim),
        filtrado: Boolean(
          q.q ||
          q.situacao ||
          q.entrada ||
          q.saida ||
          q.tipoId?.length ||
          q.pessoaId ||
          q.processoId,
        ),
      });
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
