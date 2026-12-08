import {
  alterarEstadoAgendamento,
  criarAgendamento,
  editarAgendamento,
  excluirAgendamento,
} from "@curciol/core/agenda/agendamento";
import {
  inativarConfiguracaoAgenda,
  listarConfiguracaoAgenda,
  salvarConfiguracaoAgenda,
} from "@curciol/core/agenda/configuracao";
import {
  diasDisponiveis,
  horariosDisponiveis,
  selecionarHorario,
} from "@curciol/core/agenda/horarios";
import {
  agendaAusente,
  exigirAgendasAcessiveis,
  lerCalendario,
  lerDetalheAgendamento,
  listarAgendamentos,
  opcoesDaAgenda,
} from "@curciol/core/agenda/leitura";
import {
  desfazerFinanceiroAgendamento,
  gerarFinanceiroAgendamento,
  lerFinanceiroAgendamento,
  listarParceriasAgendamento,
  listarParceriasDoProfissional,
  preverDivisaoAgendamento,
  programaFinanceiroAgendamento,
} from "@curciol/core/agenda/financeiro";
import {
  excluirPeriodoAgenda,
  lerPeriodoAgenda,
  salvarPeriodoAgenda,
} from "@curciol/core/agenda/periodo";
import { exigir, temPermissao } from "@curciol/core/autorizacao";
import type { Contexto, ResolverSessao } from "@curciol/core/contexto";
import { opcoesFinanceiras } from "@curciol/core/financeiro/leitura";
import {
  cadastroAgenda,
  cadastroEstadoAgenda,
  cadastroTipoCompromisso,
  consultaHorarios,
  editarAgendamentoSchema,
  filtroAgenda,
  gerarFinanceiroAgenda,
  idAgenda,
  novoAgendamento,
  periodoAgenda,
  tipoPeriodoAgenda,
  transicaoAgenda,
} from "@curciol/shared/agenda";
import {
  combinarDataHoraSP,
  dataISOEmSP,
  formatarBR,
  horaEmSP,
  somarDiasEmSP,
} from "@curciol/shared/datas";
import { ErroNegocio } from "@curciol/shared/erros";
import { z } from "zod";
import { camposInvalidos, responder } from "./respostas";
import { rota } from "./rota";

type Params = { recurso: string; caminho?: string[] };
type Dados = Record<string, unknown>;
const objeto = z.record(z.string(), z.unknown());
const vazio = z.strictObject({});
const opcoes = z.strictObject({ q: z.string().trim().max(150).optional() });
const configuracoes = {
  agendas: "configuracoes-geral-agendas",
  estados: "configuracoes-geral-estados-de-agendamento",
  tipos: "configuracoes-geral-tipos-de-compromisso",
} as const;

class EntradaInvalida extends Error {
  constructor(readonly campos: Record<string, string[]>) {
    super("Entrada inválida");
  }
}

function validar<T extends z.ZodType>(schema: T, valor: unknown): z.output<T> {
  const r = schema.safeParse(valor);
  if (!r.success) throw new EntradaInvalida(camposInvalidos(r.error));
  return r.data;
}

function id(valor?: string) {
  const r = idAgenda.safeParse(valor);
  if (!r.success) agendaAusente();
  return BigInt(r.data);
}

function autorizar(ctx: Contexto, acao: string) {
  if (!temPermissao(ctx, "agendamentos:" + acao)) exigir(ctx, "agenda:" + acao);
}

function idOpcional(valor: string | undefined): bigint | undefined {
  return valor === undefined ? undefined : BigInt(valor);
}
function idNulo(valor: string | null | undefined) {
  return valor == null ? valor : BigInt(valor);
}

function agendamentoConvertido(d: z.output<typeof editarAgendamentoSchema>) {
  const {
    agendaId,
    clienteId,
    inicio,
    fim,
    convidados,
    especialidadeId,
    parceriaLevantamentoId,
    procedimentos,
    ...campos
  } = d;
  return {
    ...campos,
    agendaId: idOpcional(agendaId),
    clienteId: idOpcional(clienteId),
    inicio: inicio ? new Date(inicio) : undefined,
    fim: fim ? new Date(fim) : undefined,
    convidados: convidados?.map(BigInt),
    especialidadeId: idNulo(especialidadeId),
    parceriaLevantamentoId: idNulo(parceriaLevantamentoId),
    procedimentos: procedimentos?.map((p) => ({
      ...p,
      procedimentoId: BigInt(p.procedimentoId),
    })),
  };
}

function tipoCatalogo(recurso: string): recurso is keyof typeof configuracoes {
  return Object.hasOwn(configuracoes, recurso);
}

async function ler(
  ctx: Contexto,
  { recurso, caminho = [] }: Params,
  dados: Dados,
) {
  const [primeiro, segundo, terceiro] = caminho;
  if (terceiro) return agendaAusente();
  if (tipoCatalogo(recurso)) {
    exigir(ctx, configuracoes[recurso] + ":ver");
    if (segundo) return agendaAusente();
    validar(vazio, dados);
    const todos = await listarConfiguracaoAgenda(ctx, recurso);
    return primeiro
      ? (todos.itens.find((linha) => linha.id === id(primeiro)) ??
          agendaAusente())
      : todos;
  }
  if (recurso === "agendamentos" && primeiro && segundo === "financeiro") {
    exigir(ctx, programaFinanceiroAgendamento + ":ver");
    validar(vazio, dados);
    const agendamentoId = id(primeiro);
    const financeiro = await lerFinanceiroAgendamento(ctx, agendamentoId);
    const [parcerias, cadastros] = await Promise.all([
      listarParceriasAgendamento(ctx, agendamentoId),
      opcoesFinanceiras(ctx),
    ]);
    const { caixas, pagamentos, categorias, documentos, tiposConta, bancos } =
      cadastros;
    return {
      ...financeiro,
      parcerias,
      cadastros: {
        caixas,
        pagamentos,
        categorias,
        documentos,
        tiposConta,
        bancos,
      },
    };
  }
  autorizar(ctx, "ver");
  if (recurso === "opcoes" && primeiro === "parcerias" && segundo) {
    validar(vazio, dados);
    const agendaId = id(segundo);
    const agendas = await exigirAgendasAcessiveis(ctx, [agendaId]);
    return listarParceriasDoProfissional(
      ctx,
      agendas.find((a) => a.agenda.id === agendaId)!.agenda.profissionalId,
    );
  }
  if (recurso === "opcoes" && !primeiro)
    return opcoesDaAgenda(ctx, validar(opcoes, dados).q);
  if (recurso === "calendario" && !primeiro)
    return lerCalendario(
      ctx,
      validar(filtroAgenda.required({ inicio: true, fim: true }), dados),
    );
  if (recurso === "agendamentos") {
    if (!primeiro) return listarAgendamentos(ctx, validar(filtroAgenda, dados));
    if (primeiro === "relatorio" && !segundo) {
      exigir(ctx, "agendamentos:exportar");
      const { imprimir, ...consulta } = dados;
      const abrirParaImpressao = validar(z.literal("true").optional(), imprimir) === "true";
      const filtros = validar(filtroAgenda, consulta);
      const linhas: string[][] = [];
      const pageSize = 100;
      let page = 1;
      do {
        const { itens, total } = await listarAgendamentos(ctx, {
          ...filtros,
          page,
          pageSize,
        });
        for (const item of itens)
          linhas.push([
            formatarBR(item.registro.dtInicial) +
              " " +
              horaEmSP(item.registro.dtInicial),
            horaEmSP(item.registro.dtFinal),
            item.cliente,
            item.agenda,
            item.especialidade ?? "—",
            item.situacao,
          ]);
        if (page * pageSize >= total || itens.length === 0) break;
        page++;
      } while (true);
      const { relatorioAgenda } = await import("@curciol/documents/agenda");
      const pdf = relatorioAgenda(linhas);
      if (abrirParaImpressao) pdf.headers.set("Content-Disposition", 'inline; filename="agendamentos.pdf"');
      return pdf;
    }
    if (segundo) return agendaAusente();
    validar(vazio, dados);
    return lerDetalheAgendamento(ctx, id(primeiro));
  }
  if (recurso === "periodos" && primeiro && segundo) {
    validar(vazio, dados);
    return lerPeriodoAgenda(
      ctx,
      validar(tipoPeriodoAgenda, primeiro),
      id(segundo),
    );
  }
  return agendaAusente();
}

async function operar(
  ctx: Contexto,
  { recurso, caminho = [] }: Params,
  dados: Dados,
) {
  const [primeiro, segundo, terceiro, quarto] = caminho;
  if (quarto) return agendaAusente();
  if (
    recurso === "opcoes" &&
    primeiro === "parcerias" &&
    segundo === "previa" &&
    !terceiro
  ) {
    autorizar(ctx, "ver");
    const d = validar(
      z.strictObject({
        agendaId: idAgenda,
        parceriaId: idAgenda,
        valor: gerarFinanceiroAgenda.shape.valor,
      }),
      dados,
    );
    const agendaId = BigInt(d.agendaId);
    const agendas = await exigirAgendasAcessiveis(ctx, [agendaId]);
    return preverDivisaoAgendamento(
      ctx,
      agendas.find((a) => a.agenda.id === agendaId)!.agenda.profissionalId,
      BigInt(d.parceriaId),
      d.valor,
    );
  }
  if (tipoCatalogo(recurso)) {
    exigir(
      ctx,
      configuracoes[recurso] +
        (segundo === "excluir" ? ":excluir" : primeiro ? ":editar" : ":criar"),
    );
    if (terceiro) return agendaAusente();
    if (primeiro && segundo === "excluir" && recurso !== "estados") {
      validar(vazio, dados);
      return inativarConfiguracaoAgenda(ctx, recurso, id(primeiro));
    }
    if (segundo) return agendaAusente();
    const alvo = primeiro ? id(primeiro) : undefined;
    if (recurso === "agendas")
      return salvarConfiguracaoAgenda(
        ctx,
        recurso,
        validar(cadastroAgenda, dados),
        alvo,
      );
    if (recurso === "estados")
      return salvarConfiguracaoAgenda(
        ctx,
        recurso,
        validar(cadastroEstadoAgenda, dados),
        alvo,
      );
    return salvarConfiguracaoAgenda(
      ctx,
      recurso,
      validar(cadastroTipoCompromisso, dados),
      alvo,
    );
  }
  if (recurso === "horarios" && !primeiro) {
    autorizar(ctx, "ver");
    const d = validar(consultaHorarios, dados);
    const agendaId = BigInt(d.agendaId);
    const convidados = d.convidados.map(BigInt);
    const acessiveis = await exigirAgendasAcessiveis(ctx, [
      agendaId,
      ...convidados,
    ]);
    const hoje = dataISOEmSP(ctx.agora);
    if (!d.dia) {
      const hojeLivre = await horariosDisponiveis(ctx, {
        agendaId,
        convidados,
        dia: hoje,
      });
      const dia = hojeLivre.some(
        (hora) => combinarDataHoraSP(hoje, hora) >= ctx.agora,
      )
        ? hoje
        : dataISOEmSP(somarDiasEmSP(hoje, 1));
      return diasDisponiveis(ctx, { agendaId, convidados, dia });
    }
    if (d.horas) {
      const principal =
        acessiveis.find((item) => item.agenda.id === agendaId)?.agenda ??
        agendaAusente();
      const periodo = selecionarHorario(d.dia, d.horas, principal.duracao);
      if (periodo.inicio < ctx.agora)
        throw new ErroNegocio(
          "horario_passado",
          "Escolha um horário a partir de agora.",
          422,
        );
      return periodo;
    }
    if (d.dia < hoje) return [];
    const horarios = await horariosDisponiveis(ctx, {
      agendaId,
      convidados,
      dia: d.dia,
    });
    return horarios.filter(
      (hora) => combinarDataHoraSP(d.dia!, hora) >= ctx.agora,
    );
  }
  if (recurso === "agendamentos") {
    if (!primeiro) {
      autorizar(ctx, "criar");
      const d = validar(novoAgendamento, dados);
      return criarAgendamento(ctx, {
        ...agendamentoConvertido(d),
        agendaId: BigInt(d.agendaId),
        clienteId: BigInt(d.clienteId),
        inicio: new Date(d.inicio),
        fim: new Date(d.fim),
        repeticao: d.repeticao,
      });
    }
    if (segundo === "financeiro") {
      exigir(
        ctx,
        programaFinanceiroAgendamento +
          (terceiro === "desfazer" ? ":excluir" : ":criar"),
      );
      const alvo = id(primeiro);
      if (terceiro === "desfazer") {
        validar(vazio, dados);
        return desfazerFinanceiroAgendamento(ctx, alvo);
      }
      if (terceiro) return agendaAusente();
      const d = validar(gerarFinanceiroAgenda, dados);
      return gerarFinanceiroAgendamento(ctx, {
        ...d,
        agendamentoId: alvo,
        contaCaixaId: BigInt(d.contaCaixaId),
        tipoPagamentoId: BigInt(d.tipoPagamentoId),
        categoriaContaId: BigInt(d.categoriaContaId),
        tipoDocumentoFinanceiroId: BigInt(d.tipoDocumentoFinanceiroId),
        parceriaLevantamentoId: idOpcional(d.parceriaLevantamentoId),
        chequeBancoId: idOpcional(d.chequeBancoId),
      });
    }
    autorizar(ctx, segundo === "excluir" ? "excluir" : "editar");
    if (terceiro) return agendaAusente();
    const alvo = id(primeiro);
    if (segundo === "estado") {
      const d = validar(transicaoAgenda, dados);
      return alterarEstadoAgendamento(ctx, alvo, d.acao, {
        observacao: d.observacao,
      });
    }
    if (segundo === "excluir") {
      validar(vazio, dados);
      return excluirAgendamento(ctx, alvo);
    }
    if (segundo) return agendaAusente();
    return editarAgendamento(
      ctx,
      alvo,
      agendamentoConvertido(validar(editarAgendamentoSchema, dados)),
    );
  }
  if (recurso === "periodos" && primeiro) {
    autorizar(
      ctx,
      terceiro === "excluir" ? "excluir" : segundo ? "editar" : "criar",
    );
    const tipo = validar(tipoPeriodoAgenda, primeiro);
    const alvo = segundo ? id(segundo) : undefined;
    if (alvo && terceiro === "excluir") {
      const { confirmar } = validar(
        z.strictObject({ confirmar: z.boolean().optional() }),
        dados,
      );
      return excluirPeriodoAgenda(ctx, tipo, alvo, confirmar);
    }
    if (terceiro) return agendaAusente();
    const d = validar(periodoAgenda, dados);
    return salvarPeriodoAgenda(
      ctx,
      tipo,
      {
        ...d,
        agendas: d.agendas.map(BigInt),
        inicio: new Date(d.inicio),
        fim: new Date(d.fim),
        tipoCompromissoId: idOpcional(d.tipoCompromissoId),
        convidados: d.convidados?.map(BigInt),
      },
      alvo,
    );
  }
  throw new ErroNegocio(
    "agenda_registro_nao_encontrado",
    "Registro não encontrado na agenda.",
    404,
  );
}

export function criarApiAgenda(resolverSessao?: ResolverSessao) {
  const handler = (
    executar: (ctx: Contexto, params: Params, dados: Dados) => Promise<unknown>,
  ) =>
    rota<typeof objeto, Params>(
      { permissao: null, resolverSessao, entrada: objeto },
      async (ctx, dados, _request, chamada) => {
        const params = await chamada?.params;
        if (!params) agendaAusente();
        try {
          return await executar(ctx, params, dados);
        } catch (erro) {
          if (erro instanceof EntradaInvalida)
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
          throw erro;
        }
      },
    );
  return { GET: handler(ler), POST: handler(operar) };
}
export const apiAgenda = criarApiAgenda();
