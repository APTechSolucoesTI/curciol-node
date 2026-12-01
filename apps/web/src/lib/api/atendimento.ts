import {
  baixarAnexo,
  enviarAnexo,
  finalizarAtendimento,
  iniciarAtendimentoAgendado,
  lerAtendimento,
  lerFichaAutorizada,
  reabrirAtendimento,
  removerAnexo,
  salvarAnotacao,
  salvarHistorico,
  situacaoAtendimento,
} from "@curciol/core/atendimento";
import { abrirArquivo } from "@curciol/core/arquivos";
import {
  vincularContratoAtendimento,
  type ContratosAtendimento,
} from "@curciol/core/atendimento/contratos";
import {
  gerarDocumentosAtendimento,
  invalidarDocumentoAtendimento,
  listarModelosAtendimento,
  obterArquivoDocumentoAtendimento,
  podeBaixarDocumentoEditavel,
  type DocumentosAtendimento,
} from "@curciol/core/atendimento/documentos";
import {
  listarAtendimentos,
  listarHistoricoCliente,
  listarOpcoesAtendimento,
} from "@curciol/core/atendimento/leitura";
import { exigir } from "@curciol/core/autorizacao";
import type { Contexto, ResolverSessao } from "@curciol/core/contexto";
import { idAgenda } from "@curciol/shared/agenda";
import {
  entradaAnotacao,
  entradaContratoAtendimento,
  entradaDocumentoAtendimento,
  entradaHistorico,
  filtroAtendimentos,
  opcoesAtendimento,
} from "@curciol/shared/atendimento";
import {
  combinarDataHoraSP,
  formatarBR,
  horaEmSP,
} from "@curciol/shared/datas";
import { ErroNegocio } from "@curciol/shared/erros";
import { z } from "zod";
import { lerFormulario } from "./arquivos";
import { rota } from "./rota";

type Params = { caminho: string[] };
type EscopoFicha = {
  escritorioId: bigint;
  atendimentoId: bigint;
  clienteId: bigint;
};
export type AdaptadoresAtendimento = {
  documentos?: DocumentosAtendimento & {
    listar(
      db: Contexto["db"],
      escopo: EscopoFicha,
    ): Promise<
      readonly {
        id: bigint;
        modelo: string;
        emitidoEm: Date;
        emitidoPor?: string;
        autenticador?: string;
        possuiPdf: boolean;
        possuiDocx: boolean;
        invalidado: boolean;
      }[]
    >;
  };
  contratos?: {
    existe(
      tx: Parameters<ContratosAtendimento["existe"]>[0],
      escopo: Parameters<ContratosAtendimento["existe"]>[1],
      ctx: Contexto,
    ): Promise<boolean>;
    listar(
      db: Contexto["db"],
      escopo: EscopoFicha,
      ctx: Contexto,
    ): Promise<readonly { id: bigint; numero: string; objeto: string }[]>;
  };
};
const vazio = z.strictObject({});
const objeto = z.record(z.string(), z.unknown());
const observacaoAnexo = z.string().trim().max(4000).optional();

function naoEncontrado(): never {
  throw new ErroNegocio(
    "atendimento_nao_encontrado",
    "Registro de atendimento não encontrado.",
    404,
  );
}

function validar<T extends z.ZodType>(
  schema: T,
  entrada: unknown,
): z.output<T> {
  const r = schema.safeParse(entrada);
  if (!r.success)
    throw new ErroNegocio(
      "entrada_invalida",
      "Confira os dados informados.",
      400,
    );
  return r.data;
}

function identificador(valor?: string) {
  const r = idAgenda.safeParse(valor);
  if (!r.success) naoEncontrado();
  return BigInt(r.data);
}

async function caminhoDe(recursos?: { params: Promise<Params> }) {
  return (await recursos?.params)?.caminho ?? [];
}

async function exportar(
  ctx: Contexto,
  filtros: z.output<typeof filtroAtendimentos>,
) {
  exigir(ctx, "atendimento:exportar");
  const { formato, ...entrada } = filtros;
  if (!formato)
    throw new ErroNegocio(
      "formato_obrigatorio",
      "Selecione o formato de exportação.",
      400,
    );
  const linhas: string[][] = [];
  const data = (v: Date) => formatarBR(v) + " " + horaEmSP(v);
  for (let page = 1; ; page++) {
    const { itens, total } = await consultarLista(ctx, {
      ...entrada,
      page,
      pageSize: 100,
    });
    for (const item of itens)
      linhas.push([
        String(item.registro.id),
        item.atendimentoId?.toString() ?? "",
        item.cliente,
        item.agenda,
        item.especialidade ?? "",
        data(item.registro.dtInicial),
        data(item.registro.dtFinal),
        item.situacao,
      ]);
    if (page * 100 >= total || !itens.length) break;
  }
  const { relatorioAtendimento } =
    await import("@curciol/documents/atendimento");
  return relatorioAtendimento(formato, linhas);
}

function consultarLista(
  ctx: Contexto,
  filtros: z.output<typeof filtroAtendimentos>,
) {
  const proximos = filtros.modo === "proximos";
  return listarAtendimentos(
    ctx,
    {
      ...filtros,
      sort: filtros.sort ?? (proximos ? "inicio" : "id"),
      dir: filtros.dir ?? (proximos ? "asc" : "desc"),
      agendamentoId: filtros.agendamentoId
        ? BigInt(filtros.agendamentoId)
        : undefined,
      atendimentoId: filtros.atendimentoId
        ? BigInt(filtros.atendimentoId)
        : undefined,
    },
    filtros.modo,
  );
}

async function gravar(
  ctx: Contexto,
  caminho: string[],
  corpo: unknown,
  adaptadores: AdaptadoresAtendimento,
) {
  const [recurso, valor, acao, extra, detalhe, excedente] = caminho;
  if (
    excedente ||
    (extra &&
      !(
        recurso === "fichas" &&
        acao === "documentos" &&
        detalhe === "invalidar"
      ))
  )
    naoEncontrado();
  if (recurso === "anotacoes" && !acao) {
    exigir(ctx, valor ? "atendimento:editar" : "atendimento:criar");
    const dados = validar(entradaAnotacao, corpo);
    const registro = await salvarAnotacao(ctx, {
      ...dados,
      id: valor ? identificador(valor) : undefined,
      clienteId: BigInt(dados.clienteId),
      profissionalId: dados.profissionalId
        ? BigInt(dados.profissionalId)
        : undefined,
      procedimentos: dados.procedimentos?.map((item) => ({
        ...item,
        procedimentoId: BigInt(item.procedimentoId),
      })),
    });
    return { ...registro, situacao: situacaoAtendimento(registro) };
  }
  if (recurso === "agendamentos" && acao === "iniciar") {
    exigir(ctx, "atendimento:editar");
    validar(vazio, corpo);
    return iniciarAtendimentoAgendado(ctx, identificador(valor));
  }
  if (recurso === "fichas" && acao === "historico") {
    exigir(ctx, "atendimento:editar");
    const dados = validar(entradaHistorico, corpo);
    return salvarHistorico(ctx, identificador(valor), {
      historico: dados.historico,
      id: dados.id ? BigInt(dados.id) : undefined,
      data: dados.dia ? combinarDataHoraSP(dados.dia, "12:00") : undefined,
    });
  }
  if (recurso === "fichas" && (acao === "finalizar" || acao === "reabrir")) {
    exigir(
      ctx,
      acao === "reabrir" ? "atendimento:reabrir" : "atendimento:editar",
    );
    validar(vazio, corpo);
    return acao === "reabrir"
      ? reabrirAtendimento(ctx, identificador(valor))
      : finalizarAtendimento(ctx, identificador(valor));
  }
  if (recurso === "fichas" && acao === "documentos") {
    exigir(ctx, "atendimento:editar");
    if (extra && !ctx.usuario.isAdmin)
      throw new ErroNegocio(
        "sem_permissao",
        "Somente Admin pode invalidar documentos.",
        403,
      );
    const id = identificador(valor);
    const porta = adaptadores.documentos;
    if (!porta) return indisponivel(ctx, id);
    if (extra) {
      validar(vazio, corpo);
      return invalidarDocumentoAtendimento(
        ctx,
        id,
        identificador(extra),
        porta,
      );
    }
    const dados = validar(entradaDocumentoAtendimento, corpo);
    return gerarDocumentosAtendimento(
      ctx,
      id,
      "padraoId" in dados
        ? { padraoId: BigInt(dados.padraoId) }
        : { ...dados, modeloId: BigInt(dados.modeloId) },
      porta,
    );
  }
  if (recurso === "fichas" && acao === "contratos") {
    exigir(ctx, "atendimento:editar");
    const id = identificador(valor);
    const { contratoId } = validar(entradaContratoAtendimento, corpo);
    const contratos = adaptadores.contratos;
    return contratos
      ? vincularContratoAtendimento(
          ctx,
          id,
          BigInt(contratoId),
          { existe: (tx, escopo) => contratos.existe(tx, escopo, ctx) },
        )
      : indisponivel(ctx, id);
  }
  naoEncontrado();
}

async function indisponivel(ctx: Contexto, id: bigint) {
  await lerFichaAutorizada(ctx, id);
  return Response.json(
    {
      erro: {
        codigo: "modulo_indisponivel",
        mensagem: "O módulo necessário para esta operação está indisponível.",
      },
    },
    { status: 503 },
  );
}

async function lerModulo(
  ctx: Contexto,
  id: bigint,
  modulo: "documentos" | "contratos",
  adaptadores: AdaptadoresAtendimento,
) {
  const ficha = await lerFichaAutorizada(ctx, id);
  const escopo = {
    atendimentoId: id,
    escritorioId: ficha.escritorioId,
    clienteId: ficha.clienteId,
  };
  if (modulo === "contratos") {
    const porta = adaptadores.contratos;
    return {
      disponivel: Boolean(porta),
      itens: porta ? await porta.listar(ctx.db, escopo, ctx) : [],
    };
  }
  const porta = adaptadores.documentos;
  if (!porta) return { disponivel: false, itens: [], modelos: [] };
  const [itens, modelos, podeBaixarWord] = await Promise.all([
    porta.listar(ctx.db, escopo),
    listarModelosAtendimento(ctx, id, porta),
    podeBaixarDocumentoEditavel(ctx),
  ]);
  return {
    disponivel: true,
    itens: itens.map((item) => ({
      ...item,
      possuiDocx: item.possuiDocx && podeBaixarWord,
    })),
    modelos,
  };
}

export function criarApiAtendimento(
  resolverSessao?: ResolverSessao,
  adaptadores: AdaptadoresAtendimento = {},
) {
  const GET = rota<typeof objeto, Params>(
    { entrada: objeto, permissao: "atendimento:ver", resolverSessao },
    async (ctx, dados, _, recursos) => {
      const [recurso, id, secao, arquivo, extra, excedente] =
        await caminhoDe(recursos);
      if (!id && recurso === "lista")
        return consultarLista(
          ctx,
          validar(filtroAtendimentos.omit({ formato: true }), dados),
        );
      if (!id && recurso === "exportacao")
        return exportar(ctx, validar(filtroAtendimentos, dados));
      if (!id && recurso === "opcoes")
        return listarOpcoesAtendimento(
          ctx,
          validar(opcoesAtendimento, dados).q,
        );
      if (recurso === "clientes" && id && !secao) {
        const pagina = validar(
          filtroAtendimentos.pick({ page: true, pageSize: true }),
          dados,
        );
        return listarHistoricoCliente(ctx, identificador(id), pagina);
      }
      validar(vazio, dados);
      if (recurso === "fichas" && id && !secao)
        return lerAtendimento(ctx, identificador(id));
      if (recurso === "fichas" && id && secao === "anexos" && arquivo && !extra)
        return baixarAnexo(ctx, identificador(id), identificador(arquivo));
      if (
        recurso === "fichas" &&
        id &&
        !arquivo &&
        (secao === "documentos" || secao === "contratos")
      )
        return lerModulo(ctx, identificador(id), secao, adaptadores);
      if (
        recurso === "fichas" &&
        id &&
        secao === "documentos" &&
        arquivo &&
        !excedente &&
        (extra === "pdf" || extra === "docx")
      ) {
        const porta = adaptadores.documentos;
        if (!porta) return indisponivel(ctx, identificador(id));
        const doc = await obterArquivoDocumentoAtendimento(
          ctx,
          identificador(id),
          identificador(arquivo),
          extra,
          porta,
        );
        return abrirArquivo(ctx, doc, async (registro) => registro.id === doc);
      }
      naoEncontrado();
    },
  );
  const json = rota<typeof objeto, Params>(
    { permissao: null, entrada: objeto, resolverSessao },
    async (ctx, corpo, _, recursos) =>
      gravar(ctx, await caminhoDe(recursos), corpo, adaptadores),
  );
  const upload = rota<undefined, Params>(
    { permissao: "atendimento:editar", resolverSessao },
    async (ctx, _, request, recursos) => {
      const [, id] = await caminhoDe(recursos);
      const form = await lerFormulario(request);
      if (
        form.getAll("arquivo").length !== 1 ||
        form.getAll("observacao").length > 1 ||
        [...form.keys()].some(
          (nome) => nome !== "arquivo" && nome !== "observacao",
        )
      )
        throw new ErroNegocio("upload_invalido", "Selecione um arquivo.", 400);
      const anexo = form.get("arquivo");
      if (!(anexo instanceof File))
        throw new ErroNegocio("upload_invalido", "Selecione um arquivo.", 400);
      return enviarAnexo(ctx, identificador(id), {
        nome: anexo.name,
        bytes: new Uint8Array(await anexo.arrayBuffer()),
        observacao: validar(
          observacaoAnexo,
          form.get("observacao") ?? undefined,
        ),
      });
    },
  );
  async function POST(request: Request, recursos: { params: Promise<Params> }) {
    const [recurso, id, acao, extra] = await caminhoDe(recursos);
    if (recurso === "fichas" && id && acao === "anexos" && !extra)
      return upload(request, recursos);
    return json(request, recursos);
  }
  const DELETE = rota<undefined, Params>(
    { permissao: "atendimento:excluir", resolverSessao },
    async (ctx, _, __, recursos) => {
      const [recurso, id, acao, arquivo, extra] = await caminhoDe(recursos);
      if (recurso !== "fichas" || !id || acao !== "anexos" || !arquivo || extra)
        naoEncontrado();
      return removerAnexo(ctx, identificador(id), identificador(arquivo));
    },
  );
  return { GET, POST, DELETE };
}
