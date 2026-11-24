import { exigir, temPermissao } from "@curciol/core/autorizacao";
import {
  clientesDoProcesso,
  contratosDoProcesso,
  contratosParaProcessos,
  contratosProcessuais,
} from "@curciol/core/contratos/vinculos-processuais";
import { conferirFinanceiroLevantamento } from "@curciol/core/levantamentos";
import { salvarAndamento } from "@curciol/core/processos/andamento";
import {
  listarEtapasDaTrilha,
  converterPreProcesso,
} from "@curciol/core/processos/pre-processo";
import {
  excluirProcesso,
  salvarProcesso,
  type ContratosProcessuais,
} from "@curciol/core/processos";
import {
  desvincularProcessos,
  vincularProcessos,
} from "@curciol/core/processos/familia";
import {
  criarProcessoDaPublicacao,
  vincularPublicacao,
} from "@curciol/core/processos/publicacoes";
import {
  inativarCatalogo,
  lerCatalogo,
  listarCatalogo,
  opcoesProcessuais,
  salvarCatalogo,
} from "@curciol/core/processos/configuracao";
import {
  detalharProcesso,
  detalharPublicacao,
  detalharRequisicao,
  listarProcessos,
  listarPublicacoes,
  listarRequisicoes,
  nomesDePessoas,
  salvarComplemento,
} from "@curciol/core/processos/leitura";
import {
  editarClienteRequisicao,
  excluirPagamentoRequisicao,
  salvarRequisicao,
  type DependenciasRequisicao,
} from "@curciol/core/processos/requisicoes";
import {
  alterarEtapaPublicacao,
  alternarEtapaVerificada,
  classificarEtapas,
  confirmarSemPrazo,
  excluirClassificacao,
  prepararTarefaDaPublicacao,
  removerPrazo,
} from "@curciol/core/publicacoes";
import {
  confirmarPrazoSugerido,
  listarSugestoesPrazo,
  propagarPrazoParaTarefas,
  salvarPrazoManual,
  type TarefasDaPublicacao,
} from "@curciol/core/publicacoes/prazos";
import type { Contexto, ResolverSessao } from "@curciol/core/contexto";
import { ErroNegocio } from "@curciol/shared/erros";
import { combinarDataHoraSP } from "@curciol/shared/datas";
import {
  andamentoSchema,
  complementoSchema,
  dataPrazoSchema,
  definirPrazoSchema,
  eCatalogoProcessual,
  editarCredorSchema,
  idProcessual,
  listaCatalogosSchema,
  listaProcessosSchema,
  listaPublicacoesSchema,
  listaRequisicoesSchema,
  processoSchema,
  programaCatalogoProcessual,
  referenciaProcessualSchema,
  requisicaoSchema,
  schemasCatalogosProcessuais,
  vinculoPublicacaoSchema,
  vinculoSchema,
} from "@curciol/shared/processos";
import { z } from "zod";
import { camposInvalidos, responder } from "./respostas";
import { rota } from "./rota";

type Params = { recurso: string; caminho?: string[] };
type Dados = Record<string, unknown>;
const objeto = z.record(z.string(), z.unknown());
const vazio = z.strictObject({});
const opcoes = z.strictObject({
  q: z.string().trim().max(150).optional(),
  pai: idProcessual.optional(),
});
const opcoesPorModulo = {
  processo: {
    programa: "processos",
    grupos: [
      "tribunais",
      "foros",
      "comarcas",
      "varas",
      "orgaos",
      "envolvimentos",
      "areas-de-processo",
      "assuntos-do-processo",
      "status-processuais",
      "tipos-de-processo",
      "profissionais",
      "contrapartes",
      "processos",
      "tipos-de-andamento",
    ],
  },
  publicacao: {
    programa: "publicacoes",
    grupos: ["etapas-de-andamentos", "jornais", "processos", "pre-processos"],
  },
  requisicao: {
    programa: "requisicoes-pagamento",
    grupos: [
      "processos",
      "tipos-de-requisicao",
      "status-da-requisicao",
      "contrapartes",
    ],
  },
};
const opcoesPorCatalogo: Partial<
  Record<keyof typeof schemasCatalogosProcessuais, string[]>
> = {
  envolvimentos: ["tipos-de-processo"],
  "status-processuais": ["tipos-de-processo"],
  "assuntos-do-processo": ["areas-de-processo"],
  "prazos-padroes": ["tipos-de-prazo", "contagem-de-prazo"],
};

class EntradaInvalida extends Error {
  constructor(readonly campos: Record<string, string[]>) {
    super("Entrada inválida");
  }
}
function validar<S extends z.ZodType>(schema: S, dados: unknown): z.output<S> {
  const resultado = schema.safeParse(dados);
  if (!resultado.success)
    throw new EntradaInvalida(camposInvalidos(resultado.error));
  return resultado.data;
}
function desconhecido(): never {
  throw new ErroNegocio(
    "recurso_nao_encontrado",
    "Recurso não encontrado.",
    404,
  );
}
function identificar(id?: string) {
  if (!id || !idProcessual.safeParse(id).success) return desconhecido();
  return BigInt(id);
}
const bigintOpcional = (v: string | null | undefined) =>
  v == null ? v : BigInt(v);

export type AdaptadoresProcessos = {
  contratos: ContratosProcessuais;
  requisicoes: DependenciasRequisicao;
  tarefas: TarefasDaPublicacao;
  gerarTarefa: (
    ctx: Contexto,
    dados: ReturnType<typeof prepararTarefaDaPublicacao>,
  ) => Promise<{ id: string }>;
};

// PENDENCIA PEND-044: tarefas de publicações entram na fase 12.
const semTarefas: TarefasDaPublicacao = {
  listar: async () => [],
  atualizarPrazo: async () => {},
};

function dependenciasRequisicao(
  ctx: Contexto,
  portas: Partial<AdaptadoresProcessos>,
): DependenciasRequisicao {
  return (
    portas.requisicoes ?? {
      clientesDoProcesso,
      conferirFinanceiro:
        ctx.financeiroRequisicao?.conferirFinanceiro ?? conferirFinanceiroLevantamento,
    }
  );
}

function camposProcesso(dados: Dados) {
  const p = validar(processoSchema, dados);
  return {
    ...p,
    tipoProcessoId: BigInt(p.tipoProcessoId),
    principalId: p.principalId ? BigInt(p.principalId) : undefined,
    tribunalId: bigintOpcional(p.tribunalId),
    foroId: bigintOpcional(p.foroId),
    comarcaId: bigintOpcional(p.comarcaId),
    varaId: bigintOpcional(p.varaId),
    orgaoId: bigintOpcional(p.orgaoId),
    areaId: bigintOpcional(p.areaId),
    assuntoId: bigintOpcional(p.assuntoId),
    responsavelId: bigintOpcional(p.responsavelId),
    envolvimentoId: bigintOpcional(p.envolvimentoId),
    statusProcessualId: bigintOpcional(p.statusProcessualId),
    contrapartesIds: p.contrapartesIds?.map(BigInt),
    contratosIds: p.contratosIds?.map(BigInt),
  };
}

async function ler(
  ctx: Contexto,
  { recurso, caminho = [] }: Params,
  dados: Dados,
  portas: Partial<AdaptadoresProcessos>,
) {
  const [a, b, c] = caminho;
  if (caminho.length > 3) return desconhecido();
  if (recurso === "registro") {
    exigir(ctx, "processos:ver");
    if (!a) return listarProcessos(ctx, validar(listaProcessosSchema, dados));
    validar(vazio, dados);
    if (b === "etapas" && !c) {
      const { registro } = await detalharProcesso(ctx, identificar(a));
      return listarEtapasDaTrilha(ctx, registro.tipoProcessoId);
    }
    if (!b) {
      const id = identificar(a);
      const ficha = await detalharProcesso(
        ctx,
        id,
        temPermissao(ctx, "publicacoes:ver"),
      );
      const [contratos, ids] = await Promise.all([
        contratosDoProcesso(ctx, id),
        ctx.db.transaction((tx) =>
          dependenciasRequisicao(ctx, portas).clientesDoProcesso(
            tx,
            BigInt(ctx.escritorioId),
            id,
          ),
        ),
      ]);
      return { ...ficha, contratos, clientes: await nomesDePessoas(ctx, ids) };
    }
  }
  if (recurso === "publicacoes") {
    exigir(ctx, "publicacoes:ver");
    if (!a)
      return listarPublicacoes(ctx, validar(listaPublicacoesSchema, dados));
    validar(vazio, dados);
    if (b === "sugestoes" && !c)
      return listarSugestoesPrazo(ctx, identificar(a));
    if (!b) return detalharPublicacao(ctx, identificar(a));
  }
  if (recurso === "requisicoes") {
    exigir(ctx, "requisicoes-pagamento:ver");
    if (!a)
      return listarRequisicoes(ctx, validar(listaRequisicoesSchema, dados));
    validar(vazio, dados);
    const deps = dependenciasRequisicao(ctx, portas);
    if (b === "cliente" && c)
      return detalharRequisicao(ctx, identificar(a), deps, identificar(c));
    if (b === "candidatos" && !c) {
      const { registro } = await detalharProcesso(ctx, identificar(a));
      const ids = await ctx.db.transaction((tx) =>
        deps.clientesDoProcesso(tx, BigInt(ctx.escritorioId), registro.id),
      );
      return nomesDePessoas(ctx, ids);
    }
    if (!b) return detalharRequisicao(ctx, identificar(a), deps);
  }
  if (recurso === "catalogos" && eCatalogoProcessual(a) && !c) {
    exigir(ctx, programaCatalogoProcessual(a) + ":ver");
    if (!b) return listarCatalogo(ctx, a, validar(listaCatalogosSchema, dados));
    validar(vazio, dados);
    return lerCatalogo(ctx, a, identificar(b));
  }
  if (recurso === "opcoes" && a && !c) {
    if (!b) return desconhecido();
    if (Object.hasOwn(opcoesPorModulo, a)) {
      const { programa, grupos } =
        opcoesPorModulo[a as keyof typeof opcoesPorModulo];
      exigir(ctx, programa + ":ver");
      if (!grupos.includes(b)) return desconhecido();
    } else if (eCatalogoProcessual(a)) {
      exigir(ctx, programaCatalogoProcessual(a) + ":ver");
      if (!opcoesPorCatalogo[a]?.includes(b)) return desconhecido();
    } else return desconhecido();
    const { q, pai } = validar(opcoes, dados);
    return opcoesProcessuais(ctx, b, q, pai ? BigInt(pai) : undefined);
  }
  return desconhecido();
}

async function operarRegistro(
  ctx: Contexto,
  caminho: string[],
  dados: Dados,
  deps: ContratosProcessuais,
) {
  const [a, b, c] = caminho;
  if (!a) {
    exigir(ctx, "processos:criar");
    return salvarProcesso(ctx, camposProcesso(dados), deps);
  }
  const id = identificar(a);
  exigir(ctx, b === "excluir" ? "processos:excluir" : "processos:editar");
  if (!b) return salvarProcesso(ctx, { ...camposProcesso(dados), id }, deps);
  if (b === "excluir" && !c) {
    validar(vazio, dados);
    return excluirProcesso(ctx, id, deps);
  }
  if (b === "vincular" && !c) {
    const { outroId, papel } = validar(vinculoSchema, dados);
    return vincularProcessos(
      ctx,
      papel === "principal"
        ? { principalId: BigInt(outroId), incidenteId: id }
        : { principalId: id, incidenteId: BigInt(outroId) },
    );
  }
  if (b === "desvincular" && c) {
    validar(vazio, dados);
    return desvincularProcessos(ctx, identificar(c), id);
  }
  if (b === "andamento") {
    const item = validar(andamentoSchema, dados);
    return salvarAndamento(ctx, {
      id: c ? identificar(c) : undefined,
      processoId: id,
      tipoAndamentoId: BigInt(item.tipoAndamentoId),
      titulo: item.titulo,
      texto: item.texto ?? null,
      dataAndamento: combinarDataHoraSP(item.data, "00:00"),
      etapaVerificada: item.etapaVerificada,
      publicacaoEtapaId: bigintOpcional(item.publicacaoEtapaId) ?? null,
    });
  }
  return desconhecido();
}

async function operarPublicacoes(
  ctx: Contexto,
  caminho: string[],
  dados: Dados,
  portas: Partial<AdaptadoresProcessos>,
) {
  if (caminho.length !== 2) return desconhecido();
  const [a, acao] = caminho;
  exigir(ctx, acao === "tarefa" ? "publicacoes:ver" : "publicacoes:editar");
  const id = identificar(a);
  const tarefas = portas.tarefas ?? semTarefas;
  switch (acao) {
    case "prazo":
      return salvarPrazoManual(
        ctx,
        { id, ...validar(definirPrazoSchema, dados) },
        tarefas,
      );
    case "propagar-prazo":
      return propagarPrazoParaTarefas(
        ctx,
        id,
        validar(dataPrazoSchema, dados).data,
        tarefas,
      );
    case "confirmar-sugestao":
      return confirmarPrazoSugerido(
        ctx,
        id,
        BigInt(validar(referenciaProcessualSchema, dados).id),
      );
    case "sem-prazo":
      validar(vazio, dados);
      return confirmarSemPrazo(ctx, id);
    case "remover-prazo": {
      validar(vazio, dados);
      const total = await ctx.db.transaction(
        async (tx) =>
          (await tarefas.listar(tx, BigInt(ctx.escritorioId), id)).length,
      );
      return removerPrazo(ctx, id, total);
    }
    case "verificar":
      validar(vazio, dados);
      return alternarEtapaVerificada(ctx, id);
    case "etapa":
      return alterarEtapaPublicacao(
        ctx,
        id,
        BigInt(validar(referenciaProcessualSchema, dados).id),
      );
    case "complemento":
      return salvarComplemento(
        ctx,
        id,
        validar(complementoSchema, dados).complemento,
      );
    case "vincular": {
      const entrada = validar(vinculoPublicacaoSchema, dados);
      if (entrada.nivel === "PRINCIPAL") exigir(ctx, "processos:editar");
      return vincularPublicacao(ctx, {
        publicacaoId: id,
        processoId: BigInt(entrada.processoId),
        nivel: entrada.nivel,
      });
    }
    case "converter": {
      exigir(ctx, "processos:editar");
      const entrada = validar(vinculoPublicacaoSchema, dados);
      return converterPreProcesso(ctx, {
        publicacaoId: id,
        id: BigInt(entrada.processoId),
        nivel: entrada.nivel,
      });
    }
    case "criar-processo":
      exigir(ctx, "processos:criar");
      return criarProcessoDaPublicacao(
        ctx,
        id,
        portas.contratos ?? contratosParaProcessos(ctx),
        Object.keys(dados).length ? camposProcesso(dados) : undefined,
        portas.contratos ?? contratosProcessuais,
      );
    case "tarefa": {
      exigir(ctx, "tarefas:criar");
      validar(vazio, dados);
      const { registro } = await detalharPublicacao(ctx, id);
      const rascunho = prepararTarefaDaPublicacao(registro);
      if (!portas.gerarTarefa) return { rascunho, id: null };
      return { ...(await portas.gerarTarefa(ctx, rascunho)), rascunho };
    }
    default:
      return desconhecido();
  }
}

async function operarRequisicoes(
  ctx: Contexto,
  caminho: string[],
  dados: Dados,
  deps: DependenciasRequisicao,
) {
  const [a, b, c, d] = caminho;
  if (caminho.length > 4) return desconhecido();
  exigir(
    ctx,
    !a
      ? "requisicoes-pagamento:criar"
      : d
        ? "requisicoes-pagamento:excluir"
        : "requisicoes-pagamento:editar",
  );
  if (!b) {
    const r = validar(requisicaoSchema, dados);
    return salvarRequisicao(
      ctx,
      {
        id: a ? identificar(a) : undefined,
        processoId: BigInt(r.processoId),
        tipoId: BigInt(r.tipoId),
        clientes: r.clientes.map((item) => ({
          ...item,
          pessoaId: BigInt(item.pessoaId),
          entidadeDevedoraId: BigInt(item.entidadeDevedoraId),
        })),
      },
      deps,
    );
  }
  if (b !== "cliente" || !c) return desconhecido();
  if (d) {
    validar(vazio, dados);
    return excluirPagamentoRequisicao(
      ctx,
      identificar(a),
      identificar(c),
      identificar(d),
      deps,
    );
  }
  const { expedicao, pagamento, ...credor } = validar(
    editarCredorSchema,
    dados,
  );
  const { processoFilhoId: filhoExpedicao, ...camposExpedicao } =
    expedicao ?? {};
  const {
    id,
    processoFilhoId: filhoPagamento,
    ...camposPagamento
  } = pagamento ?? {};
  return editarClienteRequisicao(
    ctx,
    identificar(a),
    identificar(c),
    {
      ...credor,
      entidadeDevedoraId: credor.entidadeDevedoraId
        ? BigInt(credor.entidadeDevedoraId)
        : undefined,
      statusId: credor.statusId ? BigInt(credor.statusId) : undefined,
      expedicao: expedicao && {
        ...camposExpedicao,
        ...(filhoExpedicao ? { processoFilhoId: BigInt(filhoExpedicao) } : {}),
      },
      pagamento: pagamento && {
        ...camposPagamento,
        id: id ? BigInt(id) : undefined,
        ...(filhoPagamento ? { processoFilhoId: BigInt(filhoPagamento) } : {}),
      },
    },
    deps,
  );
}

async function operar(
  ctx: Contexto,
  { recurso, caminho = [] }: Params,
  dados: Dados,
  portas: Partial<AdaptadoresProcessos>,
) {
  if (recurso === "registro" && caminho.length <= 3)
    return operarRegistro(
      ctx,
      caminho,
      dados,
      portas.contratos ?? contratosParaProcessos(ctx),
    );
  if (recurso === "publicacoes")
    return operarPublicacoes(ctx, caminho, dados, portas);
  if (recurso === "requisicoes")
    return operarRequisicoes(
      ctx,
      caminho,
      dados,
      dependenciasRequisicao(ctx, portas),
    );
  const [a, b, c] = caminho;
  if (
    recurso === "catalogos" &&
    eCatalogoProcessual(a) &&
    caminho.length <= 3
  ) {
    const programa = programaCatalogoProcessual(a);
    if (
      a === "etapas-de-andamentos" &&
      !c &&
      (b === "classificar" || b === "excluir-classificacao")
    ) {
      exigir(ctx, programa + (b === "classificar" ? ":editar" : ":excluir"));
      exigir(
        ctx,
        b === "classificar" ? "publicacoes:editar" : "publicacoes:excluir",
      );
      validar(vazio, dados);
      return b === "classificar"
        ? classificarEtapas(ctx)
        : excluirClassificacao(ctx);
    }
    if (c === "inativar" && b) {
      exigir(ctx, programa + ":excluir");
      validar(vazio, dados);
      return inativarCatalogo(ctx, a, identificar(b));
    }
    if (!c) {
      exigir(ctx, programa + (b ? ":editar" : ":criar"));
      return salvarCatalogo(
        ctx,
        a,
        validar(schemasCatalogosProcessuais[a], dados),
        b ? identificar(b) : undefined,
      );
    }
  }
  return desconhecido();
}

export function criarApiProcessos(
  resolverSessao?: ResolverSessao,
  portas: Partial<AdaptadoresProcessos> = {},
) {
  const handler = (
    acao: (
      ctx: Contexto,
      params: Params,
      dados: Dados,
      portas: Partial<AdaptadoresProcessos>,
    ) => Promise<unknown>,
  ) =>
    rota<typeof objeto, Params>(
      { entrada: objeto, resolverSessao },
      async (ctx, dados, _request, params) => {
        if (!params) return desconhecido();
        try {
          return await acao(ctx, await params.params, dados, portas);
        } catch (erro) {
          if (!(erro instanceof EntradaInvalida)) throw erro;
          return responder(
            {
              erro: {
                codigo: "entrada_invalida",
                mensagem: erro.message,
                campos: erro.campos,
              },
            },
            ctx.requestId,
            400,
          );
        }
      },
    );
  return { GET: handler(ler), POST: handler(operar) };
}

export const apiProcessos = criarApiProcessos();
