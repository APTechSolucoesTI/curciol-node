import { conta, lancamento, tipoConta } from "@curciol/db/schema";
import { formatarBR } from "@curciol/shared/datas";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, eq, inArray } from "drizzle-orm";
import { registrarAuditoria } from "../auditoria.ts";
import type { Contexto } from "../contexto.ts";
import { exigirContaGeradaEditavel } from "../levantamentos/levantamento-baixas.ts";
import {
  comPagamentoParcial,
  conflito,
  desdobrarAteFimDoAno,
  exigirContaContratoEditavel,
  gerarParcelas,
  hojeFinanceiro,
  invalido,
  normalizarVencimento,
  parcelaAberta,
  somarValores,
  validarDivisao,
  validarLinha,
  valorMonetario,
  type Parcela,
  type ParcelaEditavel,
  type PlanoParcelas,
  type ProfissionalConta,
} from "./conta.regras.ts";
import {
  distribuirParcelas,
  divisoesDaConta,
  filtroConta,
  filtroParcela,
  numerarDocumentos,
  obterBoleto,
  obterDocumento,
  obterParcelas,
  obterTipoConta,
  recalcularConta,
  removerParcelasSemMovimento,
  salvarDivisoes,
  travarConta,
  validarCaixa,
  validarCategoria,
  validarPessoa,
  validarProfissionais,
  validarTiposPagamento,
  type Conta,
  type TipoConta,
  type TransacaoFinanceira,
} from "./conta.persistencia.ts";

export type { ParcelaEditavel, PlanoParcelas, ProfissionalConta, TipoConta };
export { distribuirProfissionaisIgualmente } from "./conta.regras.ts";

export type NovaConta = {
  tipo: TipoConta;
  pessoaId: bigint;
  categoriaContaId: bigint;
  tipoDocumentoFinanceiroId?: bigint;
  numeroDocumento?: string;
  descricao: string;
  contaCaixaId?: bigint | null;
  plano: PlanoParcelas;
  profissionais?: ProfissionalConta[];
};

export type EdicaoConta = {
  descricao?: string;
  categoriaContaId?: bigint;
  contaCaixaId?: bigint | null;
  plano?: PlanoParcelas;
  profissionais?: ProfissionalConta[];
};

function descricaoObrigatoria(entrada: string) {
  const descricao = entrada?.trim();
  if (!descricao) invalido("O campo Descrição é obrigatório.");
  return descricao;
}

function validarVencimentoDaConta(atual: Conta, vencimento: string) {
  const minimo = atual.dataBaixaOrigem;
  if (minimo && vencimento < minimo) {
    invalido(
      "O vencimento não pode ser anterior a " +
        formatarBR(minimo) +
        ", data da baixa da conta a receber que gerou esta conta.",
    );
  }
}

function exigirContaEditavel(
  atual: Conta,
  parcelas: Parcela[],
  somenteVencimento = false,
) {
  exigirContaContratoEditavel(atual.contratoId, parcelas);
  const podeAlterarVencimento =
    somenteVencimento && atual.dataBaixaOrigem !== null;
  if (atual.requisicaoPagamentoId !== null && !podeAlterarVencimento) {
    conflito("Contas geradas pelo levantamento não podem ser editadas.");
  }
  if (atual.contaOrigemId !== null && !podeAlterarVencimento) {
    conflito("Esta conta acompanha a conta de origem que a gerou.");
  }
  if (atual.agendamentoId !== null && !podeAlterarVencimento) {
    conflito("Altere esta conta pelo agendamento de origem.");
  }
  if (atual.atendimentoId !== null && !podeAlterarVencimento) {
    conflito("Altere esta conta pelo atendimento de origem.");
  }
  if (atual.canceladoEm) conflito("Conta cancelada.");
  if (!parcelas.some(parcelaAberta)) {
    if (parcelas.some((p) => p.canceladoEm === null && p.dtPagamento)) {
      conflito("Conta quitada, não é possível editar.");
    }
    conflito("Lançamento cancelado, não é possível editar.");
  }
}

async function gerarPlano(
  tx: TransacaoFinanceira,
  ctx: Contexto,
  plano: PlanoParcelas,
  preservadas: Parcela[],
) {
  const boletoId =
    plano.forma === "parcelada" && !plano.tipoPagamentoId
      ? await obterBoleto(tx, BigInt(ctx.escritorioId))
      : undefined;
  return gerarParcelas(plano, preservadas, {
    hoje: hojeFinanceiro(ctx.agora),
    boletoId,
  });
}

async function calcularDivisoes(
  tx: TransacaoFinanceira,
  tipo: TipoConta,
  escritorioId: bigint,
  profissionais: ProfissionalConta[],
  valores: string[],
  permitirZero = false,
) {
  if (tipo === "pagar") {
    if (profissionais.length)
      invalido("Só contas a receber têm divisão de profissionais.");
    return [];
  }
  const divisoes = validarDivisao(profissionais, somarValores(valores), permitirZero);
  await validarProfissionais(tx, escritorioId, divisoes);
  return divisoes;
}

function erroDuplicidadeDocumento(erro: unknown): boolean {
  if (!(erro instanceof Error)) return false;
  const causa = erro.cause;
  return (
    typeof causa === "object" &&
    causa !== null &&
    "code" in causa &&
    causa.code === "23505" &&
    "constraint_name" in causa &&
    causa.constraint_name === "conta_documento_numero_unique"
  );
}

export async function criarConta(
  ctx: Contexto,
  dados: NovaConta,
  origem?: { tx: TransacaoFinanceira; profissionalId: bigint } & (
    | { agendamentoId: bigint; atendimentoId?: never }
    | { atendimentoId: bigint; agendamentoId?: never }
  ),
): Promise<Conta[]> {
  const escritorioId = BigInt(ctx.escritorioId);
  const descricao = descricaoObrigatoria(dados.descricao);
  try {
    const criar = async (tx: TransacaoFinanceira) => {
      const documento = await obterDocumento(
        tx,
        escritorioId,
        dados.tipo,
        dados.tipoDocumentoFinanceiroId,
      );
      const codigo = documento.codigo.toLowerCase();
      const papel =
        dados.tipo === "receber" || codigo === "cust" || codigo === "rep"
          ? "cliente"
          : "fornecedor";
      await validarPessoa(tx, escritorioId, dados.pessoaId, papel);
      const categoriaContaId = await validarCategoria(
        tx,
        escritorioId,
        dados.categoriaContaId,
        dados.tipo,
      );
      const tipoContaId = await obterTipoConta(tx, escritorioId, dados.tipo);
      const contaCaixaId = await validarCaixa(
        tx,
        escritorioId,
        dados.contaCaixaId,
      );
      const linhas = await gerarPlano(tx, ctx, dados.plano, []);
      await validarTiposPagamento(
        tx,
        escritorioId,
        linhas.map((p) => p.tipoPagamentoId),
      );
      const divisoes = await calcularDivisoes(
        tx,
        dados.tipo,
        escritorioId,
        dados.profissionais ?? [],
        linhas.map((p) => p.valor),
        Boolean(origem),
      );
      const grupos =
        dados.plano.forma === "simples" && dados.plano.repetirAteFimDoAno
          ? desdobrarAteFimDoAno(linhas[0]).map((p) => [p])
          : [linhas];
      const numeros = await numerarDocumentos(
        tx,
        documento,
        dados.numeroDocumento,
        grupos.length,
      );

      const contas: Conta[] = [];
      for (const [i, grupo] of grupos.entries()) {
        const [nova] = await tx
          .insert(conta)
          .values({
            escritorioId,
            pessoaId: dados.pessoaId,
            categoriaContaId,
            tipoContaId,
            contaCaixaId,
            tipoDocumentoFinanceiroId: documento.id,
            numeroDocumento: numeros[i],
            descricao,
            agendamentoId: origem?.agendamentoId,
            atendimentoId: origem?.atendimentoId,
            profissionalId: origem?.profissionalId,
            dataEmissao: hojeFinanceiro(ctx.agora),
            tipoLancamento: dados.plano.forma,
            totalConta: valorMonetario(somarValores(grupo.map((p) => p.valor))),
            totalParcelas: grupo.length,
            proximoVencimentoLancamento: grupo
              .map((p) => p.vencimento)
              .sort()[0],
            criadoPor: BigInt(ctx.usuario.id),
            criadoEm: ctx.agora,
          })
          .returning();
        const parcelas = await persistirGrade(tx, ctx, nova, [], grupo);
        if (divisoes.length) await salvarDivisoes(tx, ctx, nova, divisoes);
        await distribuirParcelas(tx, ctx, nova, parcelas, divisoes);
        await registrarAuditoria(tx, ctx, {
          entidade: "conta",
          entidadeId: nova.id,
          acao: "criar",
          depois: nova,
        });
        contas.push(nova);
      }
      return contas;
    };
    return await (origem ? criar(origem.tx) : ctx.db.transaction(criar));
  } catch (erro) {
    if (erroDuplicidadeDocumento(erro))
      conflito("O número do documento já existe para este tipo.");
    throw erro;
  }
}

async function persistirGrade(
  tx: TransacaoFinanceira,
  ctx: Contexto,
  atual: Conta,
  anteriores: Parcela[],
  linhas: ParcelaEditavel[],
  primeiroNumero = 1,
) {
  const existentes = new Map(anteriores.map((p) => [p.id, p]));
  const ids = new Set(
    linhas.flatMap((p) => (p.id === undefined ? [] : [p.id])),
  );
  const removidas = anteriores.filter(
    (p) => parcelaAberta(p) && !ids.has(p.id),
  );
  const parcial = removidas.find(comPagamentoParcial);
  if (parcial) {
    conflito(
      "A parcela " +
        parcial.parcela +
        " tem recebimento parcial e não pode ser removida. Desquite o recebimento antes.",
    );
  }
  await removerParcelasSemMovimento(tx, ctx, atual, removidas);
  const numerosOcupados = new Set(
    anteriores
      .filter((p) => !parcelaAberta(p) || comPagamentoParcial(p))
      .map((p) => p.parcela),
  );
  let numero = primeiroNumero;
  const grade = linhas.map((linha) => {
    const antes = linha.id === undefined ? undefined : existentes.get(linha.id);
    if (antes && comPagamentoParcial(antes))
      return { linha, antes, numero: antes.parcela };
    while (numerosOcupados.has(numero)) numero += 1;
    return { linha, antes, numero: numero++ };
  });
  let temporario = Math.max(numero, 0, ...anteriores.map((p) => p.parcela)) + 1;
  for (const item of grade) {
    if (item.antes && item.antes.parcela !== item.numero) {
      // Libera o número atual sem colidir com outra parcela da mesma conta.
      await tx
        .update(lancamento)
        .set({ parcela: temporario++ })
        .where(filtroParcela(atual.escritorioId, item.antes.id));
    }
  }
  const parcelas: Parcela[] = [];
  for (const { linha, antes, numero } of grade) {
    const valores = {
      parcela: numero,
      valor: linha.valor,
      valorTotal: linha.valor,
      saldo: null,
      dtVencimento: linha.vencimento,
      tipoPagamentoId: linha.tipoPagamentoId,
    };
    const iguais =
      antes &&
      antes.valor === linha.valor &&
      antes.dtVencimento === linha.vencimento &&
      antes.tipoPagamentoId === linha.tipoPagamentoId &&
      antes.parcela === numero;
    if (iguais) {
      parcelas.push(antes);
      continue;
    }
    validarVencimentoDaConta(atual, linha.vencimento);
    if (antes && comPagamentoParcial(antes))
      conflito("Desquite o pagamento parcial antes de editar a parcela.");
    let depois: Parcela;
    if (antes) {
      [depois] = await tx
        .update(lancamento)
        .set({
          ...valores,
          atualizadoEm: ctx.agora,
          atualizadoPor: BigInt(ctx.usuario.id),
        })
        .where(filtroParcela(atual.escritorioId, antes.id))
        .returning();
    } else {
      [depois] = await tx
        .insert(lancamento)
        .values({
          ...valores,
          escritorioId: atual.escritorioId,
          contaId: atual.id,
          criadoEm: ctx.agora,
          criadoPor: BigInt(ctx.usuario.id),
        })
        .returning();
    }
    await registrarAuditoria(tx, ctx, {
      entidade: "lancamento",
      entidadeId: depois.id,
      acao: antes ? "alterar" : "criar",
      antes,
      depois,
    });
    parcelas.push(depois);
  }
  return parcelas;
}

async function registrarAtualizacao(
  tx: TransacaoFinanceira,
  ctx: Contexto,
  atual: Conta,
  base = atual,
) {
  const depois = await recalcularConta(tx, ctx, base);
  await registrarAuditoria(tx, ctx, {
    entidade: "conta",
    entidadeId: atual.id,
    acao: "alterar",
    antes: atual,
    depois,
  });
  return depois;
}

export async function editarConta(
  ctx: Contexto,
  contaId: bigint,
  dados: EdicaoConta,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  return ctx.db.transaction(async (tx) => {
    const atual = await travarConta(tx, escritorioId, contaId);
    const anteriores = await obterParcelas(tx, atual);
    await exigirContaGeradaEditavel(tx, escritorioId, contaId);
    exigirContaEditavel(atual, anteriores);
    const [tipoAtual] = await tx
      .select({ codigo: tipoConta.codigo })
      .from(tipoConta)
      .where(
        and(
          eq(tipoConta.escritorioId, escritorioId),
          eq(tipoConta.id, atual.tipoContaId),
        ),
      );
    if (!tipoAtual || tipoAtual.codigo === "ambos")
      conflito("Tipo da conta inválido.");
    const tipo = tipoAtual.codigo;
    const descricao =
      dados.descricao === undefined
        ? atual.descricao
        : descricaoObrigatoria(dados.descricao);
    const categoriaContaId =
      dados.categoriaContaId === undefined
        ? atual.categoriaContaId
        : await validarCategoria(
            tx,
            escritorioId,
            dados.categoriaContaId,
            tipo,
          );
    const contaCaixaId =
      dados.contaCaixaId === undefined
        ? atual.contaCaixaId
        : await validarCaixa(tx, escritorioId, dados.contaCaixaId);
    if (dados.plano)
      await reconstruirParcelas(tx, ctx, atual, anteriores, dados.plano);
    const parcelas = await obterParcelas(tx, atual);
    const ativas = parcelas.filter((p) => p.canceladoEm === null);
    const divisoes =
      dados.profissionais === undefined
        ? await divisoesDaConta(tx, atual)
        : await calcularDivisoes(
            tx,
            tipo,
            escritorioId,
            dados.profissionais,
            ativas.map((p) => p.valorTotal),
          );
    if (dados.profissionais !== undefined)
      await salvarDivisoes(tx, ctx, atual, divisoes);
    await distribuirParcelas(tx, ctx, atual, ativas, divisoes);
    const [base] = await tx
      .update(conta)
      .set({
        descricao,
        categoriaContaId,
        contaCaixaId,
        tipoLancamento: dados.plano?.forma ?? atual.tipoLancamento,
      })
      .where(filtroConta(escritorioId, contaId))
      .returning();
    return registrarAtualizacao(tx, ctx, atual, base);
  });
}

async function reconstruirParcelas(
  tx: TransacaoFinanceira,
  ctx: Contexto,
  atual: Conta,
  anteriores: Parcela[],
  plano: PlanoParcelas,
) {
  if (anteriores.some((p) => p.canceladoEm !== null))
    conflito("Lançamento cancelado, não é possível editar.");
  if (plano.forma === "simples" && plano.repetirAteFimDoAno) {
    invalido("A repetição até o fim do ano está disponível ao criar a conta.");
  }
  const protegidas = anteriores.filter(
    (p) => !parcelaAberta(p) || comPagamentoParcial(p),
  );
  const editaveis = anteriores.filter((p) => !protegidas.includes(p));
  const linhas = await gerarPlano(tx, ctx, plano, protegidas);
  await validarTiposPagamento(
    tx,
    atual.escritorioId,
    linhas.map((p) => p.tipoPagamentoId),
  );
  const primeiroNumero = Math.max(0, ...protegidas.map((p) => p.parcela)) + 1;
  const grade = linhas.map((p, i) => ({ ...p, id: editaveis[i]?.id }));
  const parciais = protegidas.filter(comPagamentoParcial).map((p) => ({
    id: p.id,
    valor: p.valor,
    vencimento: p.dtVencimento,
    tipoPagamentoId: p.tipoPagamentoId,
  }));
  await persistirGrade(
    tx,
    ctx,
    atual,
    anteriores,
    [...parciais, ...grade],
    primeiroNumero,
  );
}

export async function editarParcelasEmAberto(
  ctx: Contexto,
  contaId: bigint,
  entrada: ParcelaEditavel[],
) {
  const escritorioId = BigInt(ctx.escritorioId);
  return ctx.db.transaction(async (tx) => {
    const atual = await travarConta(tx, escritorioId, contaId);
    const anteriores = await obterParcelas(tx, atual);
    await exigirContaGeradaEditavel(tx, escritorioId, contaId);
    exigirContaEditavel(atual, anteriores);
    if (!entrada.length || entrada.length > 1200)
      invalido("Informe de 1 a 1200 parcelas.");
    const linhas = entrada.map(validarLinha);
    const abertas = anteriores.filter(parcelaAberta);
    const ids = linhas.flatMap((p) => (p.id === undefined ? [] : [p.id]));
    const abertasPorId = new Map(abertas.map((p) => [p.id, p]));
    if (
      new Set(ids).size !== ids.length ||
      ids.some((id) => !abertasPorId.has(id))
    ) {
      invalido("Parcela inválida para esta conta.");
    }
    const valorAberto = somarValores(abertas.map((p) => p.valorTotal));
    const valorInformado = somarValores(linhas.map((p) => p.valor));
    if (!valorAberto.equals(valorInformado)) {
      invalido("A soma dos valores informados é diferente do valor em aberto.");
    }
    const tiposAlterados = linhas
      .filter(
        (p) =>
          p.id === undefined ||
          abertasPorId.get(p.id)?.tipoPagamentoId !== p.tipoPagamentoId,
      )
      .map((p) => p.tipoPagamentoId);
    await validarTiposPagamento(tx, escritorioId, tiposAlterados);
    const parcelas = await persistirGrade(tx, ctx, atual, anteriores, linhas);
    await distribuirParcelas(
      tx,
      ctx,
      atual,
      parcelas,
      await divisoesDaConta(tx, atual),
    );
    return registrarAtualizacao(tx, ctx, atual);
  });
}

export async function cancelarParcelasEmAberto(
  ctx: Contexto,
  contaId: bigint,
  entradaMotivo: string,
) {
  const motivo = entradaMotivo?.trim();
  if (!motivo || motivo.length > 300)
    invalido("Informe o motivo do cancelamento com até 300 caracteres.");
  const escritorioId = BigInt(ctx.escritorioId);
  return ctx.db.transaction(async (tx) => {
    const atual = await travarConta(tx, escritorioId, contaId);
    const anteriores = await obterParcelas(tx, atual);
    await exigirContaGeradaEditavel(tx, escritorioId, contaId);
    exigirContaEditavel(atual, anteriores);
    const abertas = anteriores.filter(parcelaAberta);
    if (abertas.some(comPagamentoParcial))
      conflito("Desquite o pagamento parcial antes");
    const canceladas = await tx
      .update(lancamento)
      .set({
        canceladoEm: ctx.agora,
        canceladoPor: BigInt(ctx.usuario.id),
        motivoCancelamento: motivo,
        atualizadoEm: ctx.agora,
        atualizadoPor: BigInt(ctx.usuario.id),
      })
      .where(
        and(
          eq(lancamento.escritorioId, escritorioId),
          eq(lancamento.contaId, atual.id),
          inArray(
            lancamento.id,
            abertas.map((p) => p.id),
          ),
        ),
      )
      .returning();
    const canceladasPorId = new Map(canceladas.map((p) => [p.id, p]));
    for (const antes of abertas) {
      await registrarAuditoria(tx, ctx, {
        entidade: "lancamento",
        entidadeId: antes.id,
        acao: "acao_especial",
        antes,
        depois: canceladasPorId.get(antes.id),
      });
    }
    return registrarAtualizacao(tx, ctx, atual);
  });
}

export async function alterarVencimentoParcela(
  ctx: Contexto,
  contaId: bigint,
  parcelaId: bigint,
  entradaVencimento: string,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  return ctx.db.transaction(async (tx) => {
    const atual = await travarConta(tx, escritorioId, contaId);
    const parcelas = await obterParcelas(tx, atual);
    const p = parcelas.find((parcela) => parcela.id === parcelaId);
    if (!p)
      throw new ErroNegocio(
        "parcela_nao_encontrada",
        "Parcela não encontrada.",
        404,
      );
    if (!parcelaAberta(p))
      conflito(
        "Só é possível alterar o vencimento de parcela que ainda não foi quitada.",
      );
    await exigirContaGeradaEditavel(tx, escritorioId, contaId);
    exigirContaEditavel(atual, parcelas, true);
    const vencimento = normalizarVencimento(entradaVencimento);
    validarVencimentoDaConta(atual, vencimento);
    const [depois] = await tx
      .update(lancamento)
      .set({
        dtVencimento: vencimento,
        atualizadoEm: ctx.agora,
        atualizadoPor: BigInt(ctx.usuario.id),
      })
      .where(filtroParcela(escritorioId, p.id))
      .returning();
    await registrarAuditoria(tx, ctx, {
      entidade: "lancamento",
      entidadeId: p.id,
      acao: "alterar",
      antes: p,
      depois,
    });
    return registrarAtualizacao(tx, ctx, atual);
  });
}
