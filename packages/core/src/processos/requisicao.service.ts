import {
  pessoa,
  requisicaoPagamento,
  requisicaoPagamentoCliente,
  requisicaoPagamentoEtapa2,
  requisicaoPagamentoEtapa3,
  tiposRequisicaoPagamento,
} from "@curciol/db/schema";
import { combinarDataHoraSP, dataISOEmSP } from "@curciol/shared/datas";
import { and, asc, eq, isNull } from "drizzle-orm";
import { registrarAuditoria } from "../auditoria.ts";
import type { Contexto } from "../contexto.ts";
import { filtroPapelPessoa } from "../pessoas/leitura.service.ts";
import {
  autorProcessual,
  lerProcesso,
  transacaoProcessual,
  type TxProcessual,
} from "./dados-processo.ts";
import {
  conflito,
  dataCivil,
  exigirRequisicaoOperacional,
  filtroCredor,
  invalida,
  lerRequisicao,
  moeda,
  naoEncontrado,
  resumirAuditoriaCredor,
  travarCredor,
  type Credor,
  type DependenciasRequisicao,
} from "./requisicao-dados.ts";
import {
  exigirPagamentoSemFinanceiro,
  filtroPagamentos,
  gravarExpedicao,
  gravarPagamento,
  listarPagamentos,
  type EntradaExpedicao,
  type EntradaPagamento,
} from "./requisicao-pagamentos.ts";
import { aplicarQuitacao, statusInicial } from "./requisicao-quitacao.ts";

export type { DependenciasRequisicao } from "./requisicao-dados.ts";
export { calcularMle } from "./requisicao-pagamentos.ts";
export { atualizarPorConta, motivoDaQuitacao } from "./requisicao-quitacao.ts";

type DadosCliente = {
  entidadeDevedoraId: bigint;
  contaIndicadaMle: string;
  dataBase: string;
  dataRequerimento: string;
  valor: string;
  obs?: string | null;
};

export type EntradaRequisicao = {
  id?: bigint;
  processoId: bigint;
  tipoId: bigint;
  clientes: (DadosCliente & { pessoaId: bigint })[];
};

export type EdicaoClienteRequisicao = Partial<DadosCliente> & {
  nascimentoAbertura?: string | null;
  expedicao?: EntradaExpedicao;
  pagamento?: EntradaPagamento;
  statusId?: bigint;
};

async function validarDevedor(
  tx: TxProcessual,
  escritorioId: bigint,
  id: bigint,
) {
  const [devedor] = await tx
    .select({ id: pessoa.id })
    .from(pessoa)
    .where(
      and(
        eq(pessoa.escritorioId, escritorioId),
        eq(pessoa.id, id),
        isNull(pessoa.excluidoEm),
        filtroPapelPessoa(tx, escritorioId, "contraparte"),
      ),
    );
  if (!devedor)
    throw invalida(
      "A entidade devedora/devedor selecionada não pertence ao grupo de Parte Contrária.",
    );
}

async function dadosDoCliente(
  tx: TxProcessual,
  escritorioId: bigint,
  dados: Partial<DadosCliente>,
  anterior?: Credor,
  dadosObrigatorios = true,
) {
  const entidadeDevedoraId =
    dados.entidadeDevedoraId ?? anterior?.entidadeDevedoraId;
  if (!entidadeDevedoraId)
    throw invalida("Selecione a entidade devedora/devedor.");
  if (dados.entidadeDevedoraId !== undefined || !anterior)
    await validarDevedor(tx, escritorioId, entidadeDevedoraId);
  const contaIndicadaMle =
    dados.contaIndicadaMle?.trim() ?? anterior?.contaIndicadaMle;
  if (
    (dadosObrigatorios || dados.contaIndicadaMle !== undefined) &&
    (!contaIndicadaMle || contaIndicadaMle.length > 255)
  )
    throw invalida(
      "Informe a Conta Indicada para Levantamento com até 255 caracteres.",
    );
  const base = dados.dataBase ?? anterior?.dataBase;
  if (!base && (dadosObrigatorios || dados.dataBase !== undefined))
    throw invalida("Informe a Data base do cálculo.");
  const requerimento =
    dados.dataRequerimento ??
    (anterior?.dataRequerimento && dataISOEmSP(anterior.dataRequerimento));
  if (
    !requerimento &&
    (dadosObrigatorios || dados.dataRequerimento !== undefined)
  )
    throw invalida("Informe a Data do requerimento.");
  const valor = moeda(dados.valor ?? anterior?.valor, "valor da requisição");
  if (valor === null && (dadosObrigatorios || dados.valor !== undefined))
    throw invalida("Informe o valor para todos os clientes.");
  if (requerimento) dataCivil(requerimento, "o requerimento");
  return {
    entidadeDevedoraId,
    contaIndicadaMle: contaIndicadaMle ?? null,
    valor,
    dataBase: dataCivil(base ?? null, "a base do cálculo"),
    dataRequerimento:
      dados.dataRequerimento === undefined && anterior?.dataRequerimento
        ? anterior.dataRequerimento
        : requerimento
          ? combinarDataHoraSP(requerimento, "00:00")
          : null,
    obs:
      dados.obs === undefined
        ? (anterior?.obs ?? null)
        : dados.obs?.trim() || null,
  };
}

function mudaramDadosMle(antes: Credor | undefined, depois: Credor) {
  return (
    !antes ||
    antes.valor !== depois.valor ||
    antes.dataBase !== depois.dataBase ||
    antes.contaIndicadaMle !== depois.contaIndicadaMle ||
    antes.dataRequerimento?.getTime() !== depois.dataRequerimento?.getTime()
  );
}

async function removerCredor(
  tx: TxProcessual,
  credor: Credor,
  deps: Pick<DependenciasRequisicao, "conferirFinanceiro">,
) {
  const pagamentos = await listarPagamentos(tx, credor);
  await exigirPagamentoSemFinanceiro(
    tx,
    credor,
    pagamentos.map(({ id }) => id),
    deps,
  );
  await tx
    .delete(requisicaoPagamentoEtapa2)
    .where(
      and(
        eq(requisicaoPagamentoEtapa2.escritorioId, credor.escritorioId),
        eq(requisicaoPagamentoEtapa2.requisicaoPagamentoClienteId, credor.id),
      ),
    );
  await tx.delete(requisicaoPagamentoEtapa3).where(filtroPagamentos(credor));
  await tx
    .delete(requisicaoPagamentoCliente)
    .where(
      filtroCredor(
        credor.escritorioId,
        credor.requisicaoPagamentoId,
        credor.id,
      ),
    );
}

export function salvarRequisicao(
  ctx: Contexto,
  entrada: EntradaRequisicao,
  deps: DependenciasRequisicao,
) {
  return transacaoProcessual(ctx, async (tx, escritorioId) => {
    const antigo =
      entrada.id === undefined
        ? undefined
        : (await lerRequisicao(tx, escritorioId, entrada.id)).requisicao;
    if (antigo) exigirRequisicaoOperacional(antigo);
    if (!entrada.processoId) throw invalida("Selecione o processo.");
    const principal = await lerProcesso(tx, escritorioId, entrada.processoId);
    if (
      [principal.numeroCnjNumero, principal.numeroOutro].some((numero) =>
        /\/\d+$/u.test(numero?.trim() ?? ""),
      )
    )
      throw invalida(
        "O processo selecionado não parece ser um processo principal. Selecione um processo sem final /01, /02, /03 etc.",
      );
    const [tipo] = await tx
      .select()
      .from(tiposRequisicaoPagamento)
      .where(
        and(
          eq(tiposRequisicaoPagamento.escritorioId, escritorioId),
          eq(tiposRequisicaoPagamento.id, entrada.tipoId),
          isNull(tiposRequisicaoPagamento.excluidoEm),
        ),
      );
    if (!tipo) throw invalida("Selecione o tipo da requisição.");
    if (!entrada.clientes.length)
      throw invalida("Selecione pelo menos um cliente para continuar.");
    const disponiveis = new Set(
      await deps.clientesDoProcesso(tx, escritorioId, principal.id),
    );
    const idsClientes = new Set(
      entrada.clientes.map(({ pessoaId }) => pessoaId),
    );
    if (
      entrada.clientes.length !== idsClientes.size ||
      [...idsClientes].some((id) => !disponiveis.has(id))
    )
      throw invalida("Selecione clientes dos contratos do processo.");
    const [outro] = await tx
      .select({ id: requisicaoPagamento.id })
      .from(requisicaoPagamento)
      .where(
        and(
          eq(requisicaoPagamento.escritorioId, escritorioId),
          eq(requisicaoPagamento.processoId, principal.id),
          eq(requisicaoPagamento.tiposRequisicaoPagamentoId, tipo.id),
          eq(requisicaoPagamento.historica, false),
        ),
      );
    if (outro && outro.id !== antigo?.id)
      throw conflito("Já existe uma requisição desse tipo para o processo.");
    const campos = {
      processoId: principal.id,
      tiposRequisicaoPagamentoId: tipo.id,
    };
    const [requisicao] = antigo
      ? await tx
          .update(requisicaoPagamento)
          .set({
            ...campos,
            atualizadoEm: ctx.agora,
            atualizadoPor: autorProcessual(ctx),
          })
          .where(
            and(
              eq(requisicaoPagamento.escritorioId, escritorioId),
              eq(requisicaoPagamento.id, antigo.id),
            ),
          )
          .returning()
      : await tx
          .insert(requisicaoPagamento)
          .values({
            ...campos,
            escritorioId,
            criadoEm: ctx.agora,
            criadoPor: autorProcessual(ctx),
          })
          .returning();
    const anteriores = await tx
      .select()
      .from(requisicaoPagamentoCliente)
      .where(
        and(
          eq(requisicaoPagamentoCliente.escritorioId, escritorioId),
          eq(requisicaoPagamentoCliente.requisicaoPagamentoId, requisicao.id),
        ),
      )
      .orderBy(asc(requisicaoPagamentoCliente.id))
      .for("update");
    const mudancaDeOrigem =
      antigo &&
      (antigo.processoId !== principal.id ||
        antigo.tiposRequisicaoPagamentoId !== tipo.id);
    if (mudancaDeOrigem && anteriores.length)
      throw conflito(
        "A requisição já possui clientes. O processo e o tipo devem ser preservados.",
      );
    for (const atual of anteriores)
      if (!idsClientes.has(atual.pessoaId))
        await removerCredor(tx, atual, deps);
    const clientes: Credor[] = [];
    for (const entradaCliente of entrada.clientes) {
      const antes = anteriores.find(
        (item) => item.pessoaId === entradaCliente.pessoaId,
      );
      const dados = await dadosDoCliente(
        tx,
        escritorioId,
        entradaCliente,
        antes,
      );
      const [credor] = antes
        ? await tx
            .update(requisicaoPagamentoCliente)
            .set({
              ...dados,
              atualizadoEm: ctx.agora,
              atualizadoPor: autorProcessual(ctx),
            })
            .where(filtroCredor(escritorioId, requisicao.id, antes.id))
            .returning()
        : await tx
            .insert(requisicaoPagamentoCliente)
            .values({
              ...dados,
              escritorioId,
              requisicaoPagamentoId: requisicao.id,
              pessoaId: entradaCliente.pessoaId,
              statusRequisicaoPagamentoId: await statusInicial(
                tx,
                escritorioId,
              ),
              criadoEm: ctx.agora,
              criadoPor: autorProcessual(ctx),
            })
            .returning();
      if (tipo.codigo === "MLE")
        await gravarPagamento(
          tx,
          ctx,
          requisicao,
          credor,
          true,
          mudaramDadosMle(antes, credor) ? {} : undefined,
          deps,
        );
      clientes.push(await aplicarQuitacao(tx, ctx, credor, deps));
    }
    await registrarAuditoria(tx, ctx, {
      entidade: "requisicao_pagamento",
      entidadeId: requisicao.id,
      acao: antigo ? "alterar" : "criar",
      antes: antigo,
      depois: { requisicao, clientes: clientes.map(({ id }) => id) },
    });
    return { requisicao, clientes };
  });
}

export function editarClienteRequisicao(
  ctx: Contexto,
  requisicaoId: bigint,
  credorId: bigint,
  entrada: EdicaoClienteRequisicao,
  deps: Pick<DependenciasRequisicao, "conferirFinanceiro">,
) {
  return transacaoProcessual(ctx, async (tx, escritorioId) => {
    const { requisicao, tipo } = await lerRequisicao(
      tx,
      escritorioId,
      requisicaoId,
    );
    exigirRequisicaoOperacional(requisicao);
    const anterior = await travarCredor(
      tx,
      escritorioId,
      requisicaoId,
      credorId,
    );
    const dados = await dadosDoCliente(
      tx,
      escritorioId,
      entrada,
      anterior,
      false,
    );
    const mle = tipo === "MLE";
    if (mle && entrada.expedicao)
      throw invalida(
        "A etapa de expedição fica disponível para as requisições com requisitório.",
      );
    if (entrada.nascimentoAbertura !== undefined)
      await tx
        .update(pessoa)
        .set({
          dtNascimentoAbertura: dataCivil(
            entrada.nascimentoAbertura,
            "o nascimento ou a abertura",
          ),
          atualizadoEm: ctx.agora,
          atualizadoPor: autorProcessual(ctx),
        })
        .where(
          and(
            eq(pessoa.escritorioId, escritorioId),
            eq(pessoa.id, anterior.pessoaId),
          ),
        );
    const [base] = await tx
      .update(requisicaoPagamentoCliente)
      .set({
        ...dados,
        atualizadoEm: ctx.agora,
        atualizadoPor: autorProcessual(ctx),
      })
      .where(filtroCredor(escritorioId, requisicaoId, credorId))
      .returning();
    const expedicao = mle
      ? null
      : await gravarExpedicao(tx, ctx, base, entrada.expedicao);
    const mudouMle = mle && mudaramDadosMle(anterior, base);
    const pagamento = await gravarPagamento(
      tx,
      ctx,
      requisicao,
      base,
      mle,
      entrada.pagamento ?? (mudouMle ? {} : undefined),
      deps,
    );
    let atual = base;
    if (
      mle &&
      pagamento?.valorMle !== null &&
      pagamento?.valorMle !== undefined &&
      base.valor !== pagamento.valorMle
    ) {
      [atual] = await tx
        .update(requisicaoPagamentoCliente)
        .set({ valor: pagamento.valorMle })
        .where(filtroCredor(escritorioId, requisicaoId, credorId))
        .returning();
    }
    const cliente = await aplicarQuitacao(
      tx,
      ctx,
      atual,
      deps,
      entrada.statusId,
    );
    await registrarAuditoria(tx, ctx, {
      entidade: "requisicao_pagamento_cliente",
      entidadeId: credorId,
      acao: "alterar",
      antes: resumirAuditoriaCredor(anterior),
      depois: resumirAuditoriaCredor(cliente),
    });
    return {
      cliente,
      expedicao,
      pagamentos: await listarPagamentos(tx, cliente),
    };
  });
}

export function excluirPagamentoRequisicao(
  ctx: Contexto,
  requisicaoId: bigint,
  credorId: bigint,
  pagamentoId: bigint,
  deps: Pick<DependenciasRequisicao, "conferirFinanceiro">,
) {
  return transacaoProcessual(ctx, async (tx, escritorioId) => {
    const { requisicao } = await lerRequisicao(tx, escritorioId, requisicaoId);
    exigirRequisicaoOperacional(requisicao);
    const credor = await travarCredor(tx, escritorioId, requisicaoId, credorId);
    const filtro = and(
      filtroPagamentos(credor),
      eq(requisicaoPagamentoEtapa3.id, pagamentoId),
    );
    const [pagamento] = await tx
      .select()
      .from(requisicaoPagamentoEtapa3)
      .where(filtro)
      .for("update");
    if (!pagamento)
      throw naoEncontrado("Pagamento da requisição não encontrado.");
    await exigirPagamentoSemFinanceiro(tx, credor, [pagamento.id], deps);
    await tx.delete(requisicaoPagamentoEtapa3).where(filtro);
    await registrarAuditoria(tx, ctx, {
      entidade: "requisicao_pagamento_etapa3",
      entidadeId: pagamentoId,
      acao: "excluir",
      antes: {
        numeroCiclo: pagamento.numeroCiclo,
        credorId,
        dataDeposito: pagamento.dataDeposito,
        valorMle: pagamento.valorMle,
      },
    });
    return aplicarQuitacao(tx, ctx, credor, deps);
  });
}
