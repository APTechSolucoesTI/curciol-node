import {
  area,
  categoriaConta,
  conta,
  contaCaixa,
  contratoConfig,
  contratoPagamentoParcela,
  contratoPessoa,
  contratoRepasse,
  lancamento,
  pessoa,
  pessoaGrupo,
  pessoaPapelTipo,
  statusContratoPagamento,
  tipoConta,
  usuario,
} from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { Money } from "@curciol/shared/money";
import { and, asc, desc, eq, exists, inArray, isNull, or } from "drizzle-orm";
import { exigir, temPermissao } from "../autorizacao.ts";
import type { Contexto } from "../contexto.ts";
import { somarValores } from "../financeiro/conta.regras.ts";
import type {
  ConsultaProcessual,
  TxProcessual,
} from "../processos/dados-processo.ts";
import { exigirStatusParaFinanceiro } from "./contrato.service.ts";
import {
  autorContrato,
  buscarContrato,
  conflitoContrato,
  contratoNaoEncontrado,
} from "./dados-contrato.ts";
import { contratoInvalido } from "./pagamentos.ts";
import { filtroPagamentos } from "./pagamentos.persistencia.ts";

type EstadoPagamento = typeof statusContratoPagamento.$inferSelect.codigo;

function papeisDaPessoa(
  tx: ConsultaProcessual,
  escritorioId: bigint,
  papeis: string[],
) {
  return tx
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
}

export async function exigirFinanceiroContrato(
  tx: TxProcessual,
  ctx: Contexto,
) {
  exigir(ctx, "contratos:gerar-financeiro");
  if (!(await profissionalDoContrato(tx, ctx)))
    throw new ErroNegocio(
      "sem_permissao",
      "Somente profissionais autorizados podem gerar ou desfazer o financeiro.",
      403,
    );
}

type AcessoFinanceiro = Pick<
  Contexto,
  "db" | "escritorioId" | "usuario" | "permissoes"
>;

async function profissionalDoContrato(
  tx: ConsultaProcessual,
  ctx: AcessoFinanceiro,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const [profissional] = await tx
    .select({ id: pessoa.id })
    .from(pessoa)
    .innerJoin(usuario, eq(usuario.pessoaId, pessoa.id))
    .where(
      and(
        eq(pessoa.escritorioId, escritorioId),
        eq(usuario.id, BigInt(ctx.usuario.id)),
        isNull(pessoa.excluidoEm),
        inArray(pessoa.id, papeisDaPessoa(tx, escritorioId, ["profissional"])),
      ),
    );
  return Boolean(profissional);
}

export async function podeGerarFinanceiroContrato(ctx: AcessoFinanceiro) {
  return (
    temPermissao(ctx, "contratos:gerar-financeiro") &&
    profissionalDoContrato(ctx.db, ctx)
  );
}

export function filtroContasContrato(escritorioId: bigint, contratoId: bigint) {
  return and(
    eq(conta.escritorioId, escritorioId),
    eq(conta.contratoId, contratoId),
    isNull(conta.requisicaoPagamentoId),
    isNull(conta.canceladoEm),
  );
}

async function contaReceberDoContrato(
  db: ConsultaProcessual,
  escritorioId: bigint,
  contratoId: bigint,
  ordenacao: typeof asc,
) {
  const [item] = await db
    .select({
      id: conta.id,
      descricao: conta.descricao,
      categoriaContaId: conta.categoriaContaId,
      contaCaixaId: contaCaixa.id,
    })
    .from(conta)
    .innerJoin(
      tipoConta,
      and(
        eq(tipoConta.escritorioId, escritorioId),
        eq(tipoConta.id, conta.tipoContaId),
        eq(tipoConta.codigo, "receber"),
      ),
    )
    .leftJoin(
      contaCaixa,
      and(
        eq(contaCaixa.escritorioId, escritorioId),
        eq(contaCaixa.id, conta.contaCaixaId),
        eq(contaCaixa.ativo, true),
        isNull(contaCaixa.excluidoEm),
      ),
    )
    .where(filtroContasContrato(escritorioId, contratoId))
    .orderBy(ordenacao(conta.id))
    .limit(1);
  return item;
}

export function ultimaContaReceberDoContrato(
  db: ConsultaProcessual,
  escritorioId: bigint,
  contratoId: bigint,
) {
  return contaReceberDoContrato(db, escritorioId, contratoId, desc);
}

export async function lerPagamentoFinanceiro(
  tx: TxProcessual,
  ctx: Contexto,
  contratoId: bigint,
  pagamentoId: bigint,
) {
  await exigirFinanceiroContrato(tx, ctx);
  const registro = await buscarContrato(tx, ctx, contratoId);
  const escritorioId = BigInt(ctx.escritorioId);
  const [pagamento] = await tx
    .select()
    .from(contratoPagamentoParcela)
    .where(
      and(
        filtroPagamentos(escritorioId, contratoId),
        eq(contratoPagamentoParcela.id, pagamentoId),
      ),
    )
    .for("update");
  if (!pagamento) contratoNaoEncontrado();
  const [status] =
    pagamento.statusContratoPagamentoId === null
      ? []
      : await tx
          .select({ codigo: statusContratoPagamento.codigo })
          .from(statusContratoPagamento)
          .where(
            and(
              eq(statusContratoPagamento.escritorioId, escritorioId),
              eq(
                statusContratoPagamento.id,
                pagamento.statusContratoPagamentoId,
              ),
            ),
          );
  return { registro, pagamento, status: status?.codigo ?? "aberto" } as const;
}

export async function gravarSaldoDoPagamento(
  tx: TxProcessual,
  ctx: Contexto,
  pagamento: typeof contratoPagamentoParcela.$inferSelect,
  codigo: EstadoPagamento,
  saldo: string | null,
) {
  const { escritorioId } = pagamento;
  const nomes = {
    aberto: "Em aberto",
    gerado_com_saldo: "Gerado com saldo",
    gerado: "Gerado",
  };
  const condicao = and(
    eq(statusContratoPagamento.escritorioId, escritorioId),
    eq(statusContratoPagamento.codigo, codigo),
  );
  const [existente] = await tx
    .select({ id: statusContratoPagamento.id })
    .from(statusContratoPagamento)
    .where(condicao);
  const statusId =
    existente?.id ??
    (
      await tx
        .insert(statusContratoPagamento)
        .values({
          escritorioId,
          codigo,
          nome: nomes[codigo],
          criadoEm: ctx.agora,
          criadoPor: autorContrato(ctx),
        })
        .returning({ id: statusContratoPagamento.id })
    )[0].id;
  const [depois] = await tx
    .update(contratoPagamentoParcela)
    .set({
      statusContratoPagamentoId: statusId,
      saldo,
      atualizadoEm: ctx.agora,
      atualizadoPor: autorContrato(ctx),
    })
    .where(
      and(
        filtroPagamentos(escritorioId, pagamento.contratoId),
        eq(contratoPagamentoParcela.id, pagamento.id),
      ),
    )
    .returning();
  return { ...depois, status: codigo };
}

export async function carregarDadosDaGeracao(
  tx: TxProcessual,
  ctx: Contexto,
  contratoId: bigint,
  pagamentoId: bigint,
  quitado: boolean,
) {
  const dados = await lerPagamentoFinanceiro(tx, ctx, contratoId, pagamentoId);
  exigirStatusParaFinanceiro(dados.registro.status, quitado);
  if (dados.status === "gerado")
    conflitoContrato("Este pagamento já foi gerado integralmente.");
  const quantia =
    dados.status === "gerado_com_saldo"
      ? dados.pagamento.saldo
      : dados.pagamento.valor;
  const disponivel = Money.of(quantia ?? "0");
  if (disponivel.compare("0") <= 0)
    conflitoContrato(
      "O pagamento não tem saldo disponível para gerar financeiro.",
    );
  const { escritorioId } = dados.registro;
  const recebedores = await tx
    .select({
      id: pessoa.id,
      nome: pessoa.nome,
      percentual: contratoPessoa.percentual,
      excluidoEm: pessoa.excluidoEm,
    })
    .from(contratoPessoa)
    .innerJoin(
      pessoa,
      and(
        eq(pessoa.escritorioId, contratoPessoa.escritorioId),
        eq(pessoa.id, contratoPessoa.clienteId),
      ),
    )
    .where(
      and(
        eq(contratoPessoa.escritorioId, escritorioId),
        eq(contratoPessoa.contratoId, contratoId),
      ),
    )
    .orderBy(asc(contratoPessoa.id));
  if (!recebedores.length)
    conflitoContrato("Nenhum cliente vinculado ao contrato.");
  const validos = recebedores.filter(({ excluidoEm }) => excluidoEm === null);
  if (validos.length !== recebedores.length)
    conflitoContrato("Existe um vínculo de cliente inválido no contrato.");
  const principal = validos.reduce((maior, cliente) =>
    Money.of(maior.percentual ?? "0").compare(cliente.percentual ?? "0") > 0
      ? maior
      : cliente,
  );
  const [config] = await tx
    .select({ pessoaId: contratoConfig.pessoaEscritorioId })
    .from(contratoConfig)
    .where(eq(contratoConfig.escritorioId, escritorioId));
  return {
    ...dados,
    disponivel,
    clientes: validos,
    principal,
    pessoaEscritorioId: config?.pessoaId ?? null,
  };
}

export async function conferirParcelasAnteriores(
  tx: TxProcessual,
  escritorioId: bigint,
  contratoId: bigint,
) {
  const [anterior] = await tx
    .select({ contaId: conta.id })
    .from(conta)
    .innerJoin(
      tipoConta,
      and(
        eq(tipoConta.escritorioId, conta.escritorioId),
        eq(tipoConta.id, conta.tipoContaId),
      ),
    )
    .where(
      and(
        eq(conta.escritorioId, escritorioId),
        eq(conta.contratoId, contratoId),
        eq(tipoConta.codigo, "receber"),
        isNull(conta.canceladoEm),
        exists(
          tx
            .select({ id: lancamento.id })
            .from(lancamento)
            .where(
              and(
                eq(lancamento.escritorioId, conta.escritorioId),
                eq(lancamento.contaId, conta.id),
                eq(lancamento.anteriorPublicacao, true),
                isNull(lancamento.dtPagamento),
                isNull(lancamento.canceladoEm),
              ),
            ),
        ),
      ),
    )
    .orderBy(asc(conta.id))
    .limit(1);
  if (anterior)
    conflitoContrato(
      `A conta ${anterior.contaId} tem parcelas anteriores à publicação ainda em aberto.`,
    );
}

function indiceDoResiduo(
  profissionais: { pessoaId: bigint }[],
  pessoaEscritorioId: bigint | null,
) {
  const indice = profissionais.findIndex(
    ({ pessoaId }) => pessoaId === pessoaEscritorioId,
  );
  return indice < 0 ? profissionais.length - 1 : indice;
}

export function ratearHonorarios(
  total: Money,
  profissionais: { pessoaId: bigint; percentual: string }[],
  pessoaEscritorioId: bigint | null,
) {
  const indice = indiceDoResiduo(profissionais, pessoaEscritorioId);
  const pagamentos = profissionais.map(({ percentual }) =>
    total.times(percentual).div("100").round(),
  );
  const soma = somarValores(profissionais.map(({ percentual }) => percentual));
  if (soma.compare("99.99") >= 0 && soma.compare("100.01") <= 0) {
    pagamentos[indice] = pagamentos[indice].plus(
      total.minus(
        pagamentos.reduce((acc, valor) => acc.plus(valor), Money.of("0")),
      ),
    );
    if (pagamentos[indice].compare("0") < 0)
      return total.ratear(
        profissionais.map(({ percentual }) => percentual),
        indice,
      );
  }
  return pagamentos;
}

export async function sugerirFinanceiro(
  tx: TxProcessual,
  dados: Awaited<ReturnType<typeof carregarDadosDaGeracao>>,
) {
  const {
    registro,
    pagamento,
    principal,
    clientes,
    disponivel,
    pessoaEscritorioId,
  } = dados;
  const { escritorioId } = registro;
  const contaExistente = await contaReceberDoContrato(
    tx,
    escritorioId,
    registro.id,
    asc,
  );
  const [areaContrato] =
    registro.areaId === null
      ? []
      : await tx
          .select({ nome: area.nome })
          .from(area)
          .where(
            and(
              eq(area.escritorioId, escritorioId),
              eq(area.id, registro.areaId),
            ),
          );
  const categorias = await tx
    .select({ id: categoriaConta.id, codigo: categoriaConta.codigo })
    .from(categoriaConta)
    .innerJoin(
      tipoConta,
      and(
        eq(tipoConta.escritorioId, categoriaConta.escritorioId),
        eq(tipoConta.id, categoriaConta.tipoContaId),
      ),
    )
    .where(
      and(
        eq(categoriaConta.escritorioId, escritorioId),
        isNull(categoriaConta.excluidoEm),
        isNull(tipoConta.excluidoEm),
        inArray(tipoConta.codigo, ["receber", "ambos"]),
      ),
    )
    .orderBy(asc(categoriaConta.id));
  const repasses = await tx
    .select({
      pessoaId: pessoa.id,
      nome: pessoa.nome,
      percentual: contratoRepasse.percentual,
    })
    .from(contratoRepasse)
    .innerJoin(
      pessoa,
      and(
        eq(pessoa.escritorioId, contratoRepasse.escritorioId),
        eq(pessoa.id, contratoRepasse.pessoaId),
      ),
    )
    .where(
      and(
        eq(contratoRepasse.escritorioId, escritorioId),
        eq(contratoRepasse.contratoId, registro.id),
        isNull(pessoa.excluidoEm),
        or(
          inArray(
            pessoa.id,
            papeisDaPessoa(tx, escritorioId, ["parceiro", "profissional"]),
          ),
          pessoaEscritorioId === null
            ? undefined
            : eq(pessoa.id, pessoaEscritorioId),
        ),
      ),
    )
    .orderBy(asc(contratoRepasse.id));
  const sugestoes = repasses.map(({ percentual, ...pessoa }) => ({
    ...pessoa,
    percentual:
      Money.of(percentual ?? "0")
        .toString(8)
        .replace(/\.?0+$/u, "") || "0",
  }));
  const valores = sugestoes.length
    ? ratearHonorarios(disponivel, sugestoes, pessoaEscritorioId)
    : [];
  return {
    disponivel: disponivel.toString(),
    pessoaId: principal.id,
    dataPagamento: pagamento.dataPagamento,
    descricao:
      contaExistente?.descricao ??
      `Contrato${areaContrato ? " " + areaContrato.nome : ""} #${registro.numero} - ${principal.nome}${clientes.length > 1 ? " e outros" : ""}.`,
    numeroParcelas: pagamento.numeroParcelas ?? 1,
    solidario: true,
    categoriaContaId:
      categorias.find(({ id }) => id === contaExistente?.categoriaContaId)
        ?.id ??
      categorias.find(({ codigo }) => codigo === "receita-servicos")?.id ??
      categorias[0]?.id ??
      null,
    contaCaixaId: contaExistente?.contaCaixaId ?? null,
    profissionais: sugestoes.map((p, i) => ({
      ...p,
      valor: valores[i].toString(),
    })),
  };
}

export function dividirEntreClientes(
  dados: Awaited<ReturnType<typeof carregarDadosDaGeracao>>,
  total: Money,
) {
  const clientes = dados.clientes.map(({ id, nome, percentual }) => ({
    id,
    nome,
    percentual: percentual ?? "0",
  }));
  if (new Set(clientes.map(({ id }) => id)).size !== clientes.length)
    contratoInvalido(
      "O mesmo cliente está vinculado mais de uma vez ao contrato.",
    );
  if (
    clientes.some(
      ({ percentual }) =>
        Money.of(percentual).compare("0") <= 0 ||
        Money.of(percentual).compare("100") > 0,
    )
  )
    contratoInvalido(
      "Informe percentuais dos clientes maiores que zero e até 100%.",
    );
  const soma = somarValores(clientes.map(({ percentual }) => percentual));
  if (soma.compare("99.99") < 0 || soma.compare("100.01") > 0)
    contratoInvalido("Os percentuais dos clientes devem somar 100%.");
  let restante = total;
  return clientes.map((cliente, i) => {
    const valor =
      i === clientes.length - 1
        ? restante
        : total.times(cliente.percentual).div("100").truncar();
    if (valor.compare("0") <= 0)
      contratoInvalido(
        `O rateio do cliente ${cliente.nome} resultou em valor zerado.`,
      );
    restante = restante.minus(valor);
    return { ...cliente, valor };
  });
}
