import { exigir } from "@curciol/core/autorizacao";
import {
  listarNotificacoes,
  marcarNotificacaoLida,
} from "@curciol/core/notificacoes";
import type { Contexto, ResolverSessao } from "@curciol/core/contexto";
import {
  alterarStatusTarefa,
  arquivarTarefa,
  confirmarEntregaPublicacao,
  consultarTarefa,
  criarTarefa,
  editarTarefa,
  excluirTarefa,
  registrarComentario,
  registrarHoras,
} from "@curciol/core/tarefas";
import {
  listarTarefas,
  opcoesDashboard,
  pesquisarVinculosTarefa,
  type FiltroTarefas,
} from "@curciol/core/tarefas/leitura";
import {
  consultarConfiguracaoTarefas,
  opcoesTarefa,
  salvarConfiguracaoTarefas,
  salvarStatusTarefa,
} from "@curciol/core/tarefas/configuracao";
import {
  lerPreferenciaSistema,
  salvarPreferenciaSistema,
} from "@curciol/core/preferencias/sistema";
import { consultarDashboardAgenda } from "@curciol/core/dashboards/agendamento";
import { consultarDashboardAtendimento } from "@curciol/core/dashboards/atendimento";
import { relatorioPdf } from "@curciol/documents/agenda";
import { relatorioTabela } from "@curciol/documents/tabela";
import { filtroDashboardSchema } from "@curciol/shared/dashboards";
import { formatarBR } from "@curciol/shared/datas";
import { ErroNegocio } from "@curciol/shared/erros";
import {
  alterarStatusTarefaSchema,
  arquivoTarefaSchema,
  comentarioTarefaSchema,
  configuracaoTarefasSchema,
  dadosTarefaSchema,
  filtroTarefaSchema,
  horasTarefaSchema,
  idTarefa,
  novaTarefaSchema,
  preferenciaSistemaSchema,
  statusTarefaSchema,
} from "@curciol/shared/tarefas";
import { z } from "zod";
import { rota } from "./rota";

type Params = { caminho?: string[] };
const vazio = z.strictObject({});
const objeto = z.record(z.string(), z.unknown());
const filtroNotificacao = z.strictObject({
  q: z.string().trim().max(255).optional(),
  titulo: z.string().trim().max(255).optional(),
  mensagem: z.string().trim().max(255).optional(),
  remetente: z.string().trim().max(255).optional(),
  inicio: z.iso.date().optional(),
  fim: z.iso.date().optional(),
  lida: z.enum(["sim", "nao"]).optional(),
  sort: z.enum(["titulo", "mensagem", "remetente", "criadoEm", "lida"]).optional(),
  dir: z.enum(["asc", "desc"]).optional(),
  page: z
    .string()
    .regex(/^[1-9]\d{0,6}$/)
    .default("1")
    .transform(Number),
  pageSize: z
    .enum(["10", "20", "30", "50", "100"])
    .default("20")
    .transform(Number),
});
const buscaVinculo = z.strictObject({
  tipo: z.enum(["publicacao", "processo", "cliente"]),
  q: z.string().trim().max(255).default(""),
});

const naoEncontrado = () =>
  new ErroNegocio("tarefa_nao_encontrada", "Registro não encontrado.", 404);

function validar<T extends z.ZodType>(
  schema: T,
  entrada: unknown,
): z.output<T> {
  const resultado = schema.safeParse(entrada);
  if (!resultado.success) {
    const primeira = resultado.error.issues[0];
    const texto =
      primeira?.code === "custom"
        ? primeira.message
        : "Confira os dados informados.";
    throw new ErroNegocio("entrada_tarefa_invalida", texto, 400);
  }
  return resultado.data;
}

function identificar(valor?: string) {
  const resultado = idTarefa.safeParse(valor);
  if (!resultado.success) throw naoEncontrado();
  return BigInt(resultado.data);
}

const opcional = (id?: string | null) => (id == null ? undefined : BigInt(id));
function filtroDosDados(dados: unknown): FiltroTarefas {
  const entrada = validar(filtroTarefaSchema, dados);
  return {
    ...entrada,
    publicacaoId: opcional(entrada.publicacaoId),
    processoId: opcional(entrada.processoId),
    clienteId: opcional(entrada.clienteId),
    andamentoId: opcional(entrada.andamentoId),
    destinatarios: entrada.destinatarios?.map(BigInt),
    criadores: entrada.criadores?.map(BigInt),
    statusIds: entrada.statusIds?.map(BigInt),
    ids: entrada.ids?.map(BigInt),
  };
}

async function imprimirTarefas(ctx: Contexto, filtro: FiltroTarefas) {
  exigir(ctx, "tarefas:exportar");
  const selecionadas = filtro.ids ? [...new Set(filtro.ids)] : undefined;
  const linhas = [];
  for (let page = 1; ; page++) {
    const resultado = await listarTarefas(ctx, {
      ...(selecionadas ? { ids: selecionadas, arquivadas: "todas" } : filtro),
      page,
      pageSize: 100,
    });
    if (selecionadas && resultado.total !== selecionadas.length)
      throw naoEncontrado();
    linhas.push(...resultado.itens);
    if (page * 100 >= resultado.total || !resultado.itens.length) break;
  }
  linhas.sort(
    (a, b) =>
      a.destinatario.localeCompare(b.destinatario, "pt-BR") ||
      a.prazoEntrega.localeCompare(b.prazoEntrega),
  );
  const grupos = new Map<string, typeof linhas>();
  for (const item of linhas) {
    const grupo = grupos.get(item.destinatario);
    if (grupo) grupo.push(item);
    else grupos.set(item.destinatario, [item]);
  }
  return relatorioPdf("tarefas", "portrait", [
    {
      text: "Tarefas por destinatário",
      bold: true,
      fontSize: 16,
      margin: [0, 0, 0, 12],
    },
    ...(grupos.size === 0
      ? [{ text: "Nenhuma tarefa para os filtros selecionados." }]
      : []),
    ...[...grupos].flatMap(([nome, itens]) => [
      { text: nome, bold: true, fontSize: 13, margin: [0, 8, 0, 6] },
      ...itens.map((item) => ({
        margin: [0, 0, 0, 8],
        stack: [
          { text: "#" + item.id + " " + item.titulo, bold: true },
          "Prazo " + formatarBR(item.prazoEntrega) + " · " + item.status.nome,
          "Prazo processual " + (item.prazoProcessual ? "Sim" : "Não"),
          ...(item.numeroProcesso ? ["Processo " + item.numeroProcesso] : []),
          ...(item.observacao ? [item.observacao] : []),
        ],
      })),
    ]),
  ]);
}

export function criarApiTarefas(resolverSessao?: ResolverSessao) {
  const GET = rota<typeof objeto, Params>(
    { permissao: null, entrada: objeto, resolverSessao },
    async (ctx, dados, _req, chamada) => {
      const caminho = (await chamada?.params)?.caminho ?? [];
      const [recurso, acao] = caminho;
      if (recurso === "status" && acao === "exportar" && caminho.length === 2) {
        exigir(ctx, "configuracoes-tarefas-status-de-tarefas:exportar");
        const { formato, q } = validar(
          z.strictObject({
            formato: z.enum(["pdf", "xlsx", "csv", "xml"]),
            q: z.string().trim().max(255).default(""),
          }),
          dados,
        );
        const { colunas } = await opcoesTarefa(ctx);
        const itens = colunas.filter(
          ({ nome, kanban }) =>
            nome
              .toLocaleLowerCase("pt-BR")
              .includes(q.toLocaleLowerCase("pt-BR")) || String(kanban) === q,
        );
        return relatorioTabela(
          formato,
          {
            titulo: "Status de tarefas",
            nome: "status-de-tarefas",
            colunas: ["Nome", "Kanban", "Cor", "Inicial", "Final", "Cancelado"],
            larguras: ["*", 55, 65, 55, 55, 65],
          },
          itens.map(({ nome, kanban, cor, inicial, fim, cancelado }) => [
            nome,
            String(kanban),
            cor,
            ...[inicial, fim, cancelado].map((flag) => (flag ? "Sim" : "Não")),
          ]),
        );
      }
      if (
        recurso === "dashboard" &&
        caminho.length === 3 &&
        caminho[2] === "agendas" &&
        (acao === "agendamento" || acao === "atendimento")
      ) {
        validar(vazio, dados);
        return opcoesDashboard(ctx, acao);
      }
      if (recurso === "dashboard" && caminho.length === 2) {
        if (acao === "agendamento")
          return consultarDashboardAgenda(
            ctx,
            validar(filtroDashboardSchema, dados),
          );
        if (acao === "atendimento")
          return consultarDashboardAtendimento(
            ctx,
            validar(filtroDashboardSchema, dados),
          );
        throw naoEncontrado();
      }
      if (caminho.length > 1) throw naoEncontrado();
      switch (recurso) {
        case undefined:
          return listarTarefas(ctx, filtroDosDados(dados));
        case "kanban":
          return listarTarefas(ctx, filtroDosDados(dados), "tarefas-kanban");
        case "gantt":
          return listarTarefas(ctx, filtroDosDados(dados), "tarefas-gantt");
        case "imprimir":
          return imprimirTarefas(ctx, filtroDosDados(dados));
        case "opcoes":
          validar(vazio, dados);
          return opcoesTarefa(ctx);
        case "vinculos": {
          const { tipo, q } = validar(buscaVinculo, dados);
          exigir(ctx, "tarefas:ver");
          return q.length >= 2 ? pesquisarVinculosTarefa(ctx, tipo, q) : [];
        }
        case "configuracao":
          validar(vazio, dados);
          return consultarConfiguracaoTarefas(ctx);
        case "preferencias":
          validar(vazio, dados);
          return lerPreferenciaSistema(ctx);
        case "notificacoes":
          return listarNotificacoes(ctx, validar(filtroNotificacao, dados));
        default:
          validar(vazio, dados);
          return consultarTarefa(ctx, identificar(recurso));
      }
    },
  );
  const POST = rota<typeof objeto, Params>(
    { permissao: null, entrada: objeto, resolverSessao },
    async (ctx, dados, _req, chamada) => {
      const caminho = (await chamada?.params)?.caminho ?? [];
      const [recurso, acao] = caminho;
      if (caminho.length === 0) {
        const entrada = validar(novaTarefaSchema, dados);
        return criarTarefa(ctx, {
          ...entrada,
          usuarioDestinatarioId: BigInt(entrada.usuarioDestinatarioId),
          clienteIds: entrada.clienteIds?.map(BigInt),
          publicacaoId: opcional(entrada.publicacaoId),
          processoId: opcional(entrada.processoId),
          andamentoId: opcional(entrada.andamentoId),
          tarefaPrincipalId: opcional(entrada.tarefaPrincipalId),
        });
      }
      if (caminho.length === 1) {
        if (recurso === "preferencias")
          return salvarPreferenciaSistema(
            ctx,
            validar(preferenciaSistemaSchema, dados),
          );
        if (recurso === "configuracao") {
          const entrada = validar(configuracaoTarefasSchema, dados);
          return salvarConfiguracaoTarefas(ctx, {
            ...entrada,
            masterIds: entrada.masterIds?.map(BigInt),
          });
        }
        if (recurso === "status")
          return salvarStatusTarefa(ctx, validar(statusTarefaSchema, dados));
      }
      if (caminho.length !== 2) throw naoEncontrado();
      if (recurso === "notificacoes")
        return marcarNotificacaoLida(
          ctx,
          String(identificar(acao)),
          validar(z.strictObject({ lida: z.boolean() }), dados).lida,
        );
      if (recurso === "status")
        return salvarStatusTarefa(ctx, {
          ...validar(statusTarefaSchema, dados),
          id: identificar(acao),
        });
      const id = identificar(recurso);
      switch (acao) {
        case "editar": {
          const entrada = validar(dadosTarefaSchema, dados);
          return editarTarefa(ctx, id, {
            ...entrada,
            usuarioDestinatarioId: BigInt(entrada.usuarioDestinatarioId),
            clienteIds: entrada.clienteIds?.map(BigInt),
          });
        }
        case "status":
          return alterarStatusTarefa(
            ctx,
            id,
            BigInt(validar(alterarStatusTarefaSchema, dados).statusId),
          );
        case "comentario":
          return registrarComentario(
            ctx,
            id,
            validar(comentarioTarefaSchema, dados).texto,
          );
        case "horas": {
          const { inicio, fim, observacao } = validar(horasTarefaSchema, dados);
          return registrarHoras(ctx, id, {
            inicio: new Date(inicio),
            fim: fim ? new Date(fim) : null,
            observacao,
          });
        }
        case "arquivo":
          return arquivarTarefa(
            ctx,
            id,
            validar(arquivoTarefaSchema, dados).arquivar,
          );
        case "entrega":
          validar(vazio, dados);
          return confirmarEntregaPublicacao(ctx, id);
        case "excluir":
          validar(vazio, dados);
          return excluirTarefa(ctx, id);
        default:
          throw naoEncontrado();
      }
    },
  );
  return { GET, POST };
}

export const apiTarefas = criarApiTarefas();
