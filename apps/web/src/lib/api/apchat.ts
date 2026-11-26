import {
  estadoConfiguracaoApchat,
  salvarConfiguracaoApchat,
  testarConfiguracaoApchat,
} from "@curciol/core/apchat/configuracao";
import {
  carregarIntegracaoContatos,
  lerDetalheSincronizacaoApchat,
  sincronizarLoteContatosApchat,
} from "@curciol/core/apchat/contatos";
import {
  abrirTicketApchat,
  lerConversaHistoricoApchat,
  listarHistoricoApchat,
} from "@curciol/core/apchat/historico";
import {
  ligarAtendenteApchat,
  ligarAutomaticamenteApchat,
  preferenciasApchat,
} from "@curciol/core/apchat/usuarios";
import {
  ignorarContatoApchat,
  lerConversaContatoApchat,
  listarContatosApchat,
  restaurarContatoApchat,
  ticketRecenteDoContatoApchat,
  vincularContatoApchat,
} from "@curciol/core/apchat/vinculos";
import { abrirTopoApchat } from "@curciol/core/apchat/topo";
import { normalizarIpWebhook } from "@curciol/core/apchat/webhook";
import { exigir, temPermissao } from "@curciol/core/autorizacao";
import type { Contexto, ResolverSessao } from "@curciol/core/contexto";
import { lerDetalheAgendamento } from "@curciol/core/agenda/leitura";
import {
  agendarLembreteWhatsapp,
  cancelarLembreteWhatsapp,
} from "@curciol/core/mensageria/lembretes";
import { sincronizarTemplatesMeta } from "@curciol/core/mensageria/meta";
import {
  enfileirarWhatsappAgendamento,
  listarTemplatesEnvio,
} from "@curciol/core/mensageria/mensagens";
import { listaDestinosTeste } from "@curciol/core/ambiente";
import {
  excluirTemplate,
  preverTemplateWhatsapp,
  salvarTemplate,
} from "@curciol/core/mensageria/templates";
import {
  apchatUsuario,
  apchatContatoLog,
  apchatFila,
  categoriasTemplate,
  mensagem,
  mensagemAgendada,
  mensagemSaida,
  pessoa,
  pessoaContato,
  templateEscritorio,
  usuario,
  usuarioEscritorio,
} from "@curciol/db/schema";
import type { ApchatBanco } from "@curciol/integrations/apchat";
import { ErroNegocio } from "@curciol/shared/erros";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  isNull,
  isNotNull,
  ne,
  or,
  ilike,
  exists,
  sql,
} from "drizzle-orm";
import { z } from "zod";
import { paginacao, rota } from "./rota";

type Params = { escritorio: string; recurso: string; caminho?: string[] };
type Dependencias = {
  criarApi?: Parameters<typeof testarConfiguracaoApchat>[1];
  abrir?: typeof carregarIntegracaoContatos;
};
const programas = {
  templates: "configuracoes-apchat-templates",
  contatos: "configuracoes-apchat-contatos-sem-vinculo",
  sincronizacao: "configuracoes-apchat-integracao-contatos",
};
const idSchema = z
  .string()
  .regex(/^[1-9]\d{0,18}$/u)
  .transform(BigInt)
  .refine((id) => id <= 9223372036854775807n);
const idRemotoSchema = z.int().min(1).max(2147483647);
const urlHttp = z.url({ protocol: /^https?$/u }).refine((url) => {
  const valor = new URL(url);
  return !valor.username && !valor.password && !valor.search && !valor.hash;
}, "Endereço inválido");
const configuracao = z.strictObject({
  urlApi: urlHttp.optional(),
  urlTela: urlHttp
    .refine((url) => new URL(url).protocol === "https:")
    .optional(),
  token: z.string().trim().min(1).max(3000).optional(),
  chaveWebhook: z.string().trim().min(32).max(512).optional(),
  ipsWebhook: z
    .array(z.string().refine((ip) => normalizarIpWebhook(ip) !== null))
    .max(100)
    .optional(),
  urlBanco: z.url({ protocol: /^postgres(?:ql)?$/u }).optional(),
  historicoSomenteNumeros: z
    .array(z.string().min(1).max(24))
    .max(100)
    .optional(),
});
const categoria = z.enum(categoriasTemplate);
const campoTexto = (limite: number) =>
  z.string().trim().max(limite).nullable().optional();
const dadosTemplate = z.strictObject({
  descricao: z.string().trim().min(1).max(180),
  tipoTemplate: z.enum(["WHATSAPP", "EMAIL"]),
  categoria: categoria.nullable().optional(),
  habilitado: z.boolean().optional(),
  titulo: campoTexto(255),
  template: campoTexto(20000),
  rodape: campoTexto(60),
  botoes: campoTexto(255),
  observacao: campoTexto(4000),
  respostasConfirmar: campoTexto(2000),
  respostasCancelar: campoTexto(2000),
  ignorarMaiusculas: z.boolean().optional(),
  templateConfirmadoId: idSchema.nullable().optional(),
  templateCanceladoId: idSchema.nullable().optional(),
});
const consultaTemplates = paginacao(
  z.object({
    categoria: z.union([categoria, z.literal("SEM_CATEGORIA")]).optional(),
    canal: z.enum(["WHATSAPP", "EMAIL"]).optional(),
    origem: z.enum(["CURCIOL", "META"]).optional(),
    habilitado: z.enum(["0", "1"]).optional(),
  }),
  ["descricao", "categoria", "tipoTemplate"],
);
const consultaContatos = paginacao(
  z.object({
    situacao: z
      .enum(["SEM_VINCULO", "VINCULADOS", "IGNORADOS"])
      .default("SEM_VINCULO"),
    numero: z.string().max(40).optional(),
  }),
  ["name", "number", "criado_em", "ultima_mensagem", "atendente", "fila"],
);
const envio = z.strictObject({
  templateId: idSchema,
  destino: z.string().trim().max(30).optional(),
  textoManual: z.string().trim().max(20000).optional(),
  enviarEm: z.iso
    .datetime({ offset: true })
    .transform((valor) => new Date(valor))
    .optional(),
});
const inexistente = () =>
  new ErroNegocio(
    "apchat_recurso_nao_encontrado",
    "Recurso do APChat não encontrado.",
    404,
  );
const semBanco = () =>
  new ErroNegocio(
    "apchat_sem_banco",
    "Configure a conexão com o banco do APChat deste escritório.",
    422,
  );

function validar<S extends z.ZodType>(schema: S, dados: unknown): z.output<S> {
  const resultado = schema.safeParse(dados);
  if (!resultado.success)
    throw new ErroNegocio(
      "entrada_invalida",
      "Confira os dados informados.",
      400,
    );
  return resultado.data;
}

async function json<S extends z.ZodType>(request: Request, schema: S) {
  const dados: unknown = await request.json().catch(() => null);
  return validar(schema, dados);
}

function id(valor?: string): bigint {
  const resultado = idSchema.safeParse(valor);
  if (!resultado.success) throw inexistente();
  return resultado.data;
}

function idRemoto(valor?: string) {
  if (valor == null || !/^\d{1,10}$/u.test(valor)) throw inexistente();
  return validar(idRemotoSchema, Number(valor));
}

function administrador(ctx: Contexto) {
  if (!ctx.usuario.isAdmin)
    throw new ErroNegocio(
      "sem_permissao",
      "Somente administradores acessam esta opção.",
      403,
    );
}

async function comApchat<T>(
  ctx: Contexto,
  dependencias: Dependencias,
  consultar: (
    fonte: NonNullable<
      Awaited<ReturnType<typeof carregarIntegracaoContatos>>
    > & { banco: ApchatBanco },
  ) => Promise<T>,
) {
  const fonte = await (dependencias.abrir ?? carregarIntegracaoContatos)(
    ctx.db,
    BigInt(ctx.escritorioId),
  );
  try {
    const banco = fonte?.banco;
    if (!fonte || !banco) throw semBanco();
    return await consultar({ ...fonte, banco });
  } finally {
    await fonte?.fechar();
  }
}

async function templates(ctx: Contexto, request: Request, caminho: string[]) {
  const tabela = templateEscritorio;
  const escritorioId = BigInt(ctx.escritorioId);
  const [recurso] = caminho;
  const metodo = request.method;
  if (metodo === "GET" && caminho.length === 0) {
    exigir(ctx, programas.templates + ":ver");
    const filtros = validar(
      consultaTemplates,
      Object.fromEntries(new URL(request.url).searchParams),
    );
    const termo = filtros.q
      ?.trim()
      .slice(0, 120)
      .replace(/[\\%_]/gu, "\\$&");
    const where = and(
      eq(tabela.escritorioId, escritorioId),
      isNull(tabela.excluidoEm),
      or(isNull(tabela.metaStatus), ne(tabela.metaStatus, "REMOVIDO")),
      filtros.categoria === "SEM_CATEGORIA"
        ? isNull(tabela.categoria)
        : filtros.categoria
          ? eq(tabela.categoria, filtros.categoria)
          : undefined,
      filtros.canal ? eq(tabela.tipoTemplate, filtros.canal) : undefined,
      filtros.origem ? eq(tabela.origem, filtros.origem) : undefined,
      filtros.habilitado
        ? eq(tabela.habilitado, filtros.habilitado === "1")
        : undefined,
      termo ? ilike(tabela.descricao, "%" + termo + "%") : undefined,
    );
    const coluna =
      filtros.sort === "categoria"
        ? tabela.categoria
        : filtros.sort === "tipoTemplate"
          ? tabela.tipoTemplate
          : tabela.descricao;
    const [itens, total] = await Promise.all([
      ctx.db
        .select()
        .from(tabela)
        .where(where)
        .orderBy(
          ...(filtros.sort
            ? [(filtros.dir === "desc" ? desc : asc)(coluna), asc(tabela.id)]
            : [desc(tabela.id)]),
        )
        .limit(filtros.pageSize)
        .offset((filtros.page - 1) * filtros.pageSize),
      ctx.db.$count(tabela, where),
    ]);
    const ramos = await ctx.db
      .select({
        id: tabela.id,
        descricao: tabela.descricao,
        categoria: tabela.categoria,
      })
      .from(tabela)
      .where(
        and(
          eq(tabela.escritorioId, escritorioId),
          isNull(tabela.excluidoEm),
          eq(tabela.habilitado, true),
          eq(tabela.tipoTemplate, "WHATSAPP"),
          or(
            eq(tabela.categoria, "CONFIRMADO"),
            eq(tabela.categoria, "CANCELAMENTO"),
          ),
        ),
      )
      .orderBy(asc(tabela.descricao));
    return {
      itens: itens.map(({ metaComponentes: _componentes, ...item }) => item),
      total,
      page: filtros.page,
      pageSize: filtros.pageSize,
      ramos,
    };
  }
  if (metodo === "POST" && caminho.length === 0) {
    exigir(ctx, programas.templates + ":criar");
    return salvarTemplate(
      ctx.db,
      escritorioId,
      await json(request, dadosTemplate),
    );
  }
  if (metodo === "POST" && recurso === "previa" && caminho.length === 1) {
    exigir(ctx, programas.templates + ":ver");
    const dados = await json(request, dadosTemplate);
    return preverTemplateWhatsapp(
      { ...dados, categoria: dados.categoria ?? null },
      {
        cliente: "Maria Silva",
        profissional: "João Pereira",
        data_inicial: "25/11/2026 14:00",
        escritorio: "Escritório",
        agenda_nome: "Consultas",
      },
    );
  }
  if (metodo === "PUT" && caminho.length === 1) {
    exigir(ctx, programas.templates + ":editar");
    return salvarTemplate(
      ctx.db,
      escritorioId,
      await json(request, dadosTemplate),
      id(recurso),
    );
  }
  if (metodo === "DELETE" && caminho.length === 1) {
    exigir(ctx, programas.templates + ":excluir");
    return excluirTemplate(ctx.db, escritorioId, id(recurso), ctx.agora);
  }
  throw inexistente();
}

async function contatos(
  ctx: Contexto,
  request: Request,
  caminho: string[],
  dependencias: Dependencias,
) {
  const [recurso, acao] = caminho;
  const escritorioId = BigInt(ctx.escritorioId);
  exigir(
    ctx,
    programas.contatos + (request.method === "GET" ? ":ver" : ":editar"),
  );
  if (
    request.method === "GET" &&
    recurso === "pessoas" &&
    caminho.length === 1
  ) {
    exigir(ctx, programas.contatos + ":editar");
    const q = new URL(request.url).searchParams
      .get("q")
      ?.trim()
      .slice(0, 100)
      .replace(/[\\%_]/gu, "\\$&");
    if (!q || q.length < 2) return [];
    return ctx.db
      .select({ id: pessoa.id, nome: pessoa.nome, telefone: pessoa.telefone })
      .from(pessoa)
      .where(
        and(
          eq(pessoa.escritorioId, escritorioId),
          isNull(pessoa.excluidoEm),
          or(
            ilike(pessoa.nome, "%" + q + "%"),
            ilike(pessoa.telefone, "%" + q + "%"),
          ),
        ),
      )
      .orderBy(asc(pessoa.nome), asc(pessoa.id))
      .limit(20);
  }
  if (
    request.method === "GET" &&
    recurso === "pessoas" &&
    caminho.length === 2
  ) {
    exigir(ctx, programas.contatos + ":editar");
    const pessoaId = id(acao);
    const [cadastro] = await ctx.db
      .select({ id: pessoa.id })
      .from(pessoa)
      .where(
        and(
          eq(pessoa.escritorioId, escritorioId),
          eq(pessoa.id, pessoaId),
          isNull(pessoa.excluidoEm),
        ),
      );
    if (!cadastro) throw inexistente();
    return ctx.db
      .select({
        id: pessoaContato.id,
        nome: pessoaContato.nome,
        telefone: pessoaContato.telefone,
      })
      .from(pessoaContato)
      .where(
        and(
          eq(pessoaContato.escritorioId, escritorioId),
          eq(pessoaContato.pessoaId, pessoaId),
          isNull(pessoaContato.representanteId),
          isNotNull(pessoaContato.telefone),
        ),
      )
      .orderBy(desc(pessoaContato.principal), asc(pessoaContato.id));
  }
  if (request.method === "GET" && !caminho.length) {
    const filtros = validar(
      consultaContatos,
      Object.fromEntries(new URL(request.url).searchParams),
    );
    const lista = await comApchat(ctx, dependencias, ({ banco }) =>
      listarContatosApchat(ctx.db, escritorioId, banco, {
        situacao: filtros.situacao,
        filtros: { nome: filtros.q?.slice(0, 120), numero: filtros.numero },
        ordem: filtros.sort as Parameters<
          typeof listarContatosApchat
        >[3]["ordem"],
        direcao: filtros.dir,
        offset: (filtros.page - 1) * filtros.pageSize,
        limite: filtros.pageSize,
      }),
    );
    return { ...lista, page: filtros.page, pageSize: filtros.pageSize };
  }
  if (request.method === "DELETE" && acao === "ignorar" && caminho.length === 2)
    return restaurarContatoApchat(ctx, idRemoto(recurso));
  if (request.method === "GET" && caminho.length === 1)
    return comApchat(ctx, dependencias, ({ banco }) =>
      lerConversaContatoApchat(ctx, idRemoto(recurso), banco),
    );
  if (request.method === "GET" && acao === "abrir" && caminho.length === 2)
    return comApchat(ctx, dependencias, async ({ banco, servidor }) => {
      const ticketId = await ticketRecenteDoContatoApchat(
        ctx,
        idRemoto(recurso),
        banco,
      );
      return {
        url: await abrirTicketApchat(ctx, ticketId, { banco, servidor }),
      };
    });
  if (request.method === "POST" && caminho.length === 2) {
    const contatoId = idRemoto(recurso);
    if (acao === "ignorar")
      return comApchat(ctx, dependencias, ({ banco }) =>
        ignorarContatoApchat(ctx, contatoId, banco),
      );
    if (acao === "vincular") {
      const { pessoaId, ...dados } = await json(
        request,
        z.strictObject({
          pessoaId: idSchema,
          nome: z.string().max(180).optional(),
          descricao: z.string().max(255).optional(),
          principal: z.boolean().optional(),
        }),
      );
      return comApchat(ctx, dependencias, ({ banco }) =>
        vincularContatoApchat(ctx, pessoaId, contatoId, dados, banco),
      );
    }
    if (acao === "trocar") {
      const { pessoaId, ...troca } = await json(
        request,
        z.strictObject({
          pessoaId: idSchema,
          contatoLocalId: idSchema,
          confirmado: z.boolean(),
          anterior: z.string().max(30).optional(),
          novo: z.string().max(30).optional(),
        }),
      );
      return comApchat(ctx, dependencias, ({ banco }) =>
        vincularContatoApchat(ctx, pessoaId, contatoId, { troca }, banco),
      );
    }
  }
  throw inexistente();
}

async function usuarios(
  ctx: Contexto,
  request: Request,
  caminho: string[],
  dependencias: Dependencias,
) {
  administrador(ctx);
  const escritorioId = BigInt(ctx.escritorioId);
  const [recurso] = caminho;
  if (request.method === "GET" && !caminho.length) {
    const dados = await comApchat(
      ctx,
      dependencias,
      async ({ banco, servidor }) => {
        const [membros, vinculos, atendentes] = await Promise.all([
          ctx.db
            .select({
              id: usuario.id,
              nome: usuario.nome,
              email: usuario.email,
            })
            .from(usuarioEscritorio)
            .innerJoin(usuario, eq(usuario.id, usuarioEscritorio.usuarioId))
            .where(
              and(
                eq(usuarioEscritorio.escritorioId, escritorioId),
                eq(usuario.ativo, true),
              ),
            )
            .orderBy(asc(usuario.nome)),
          ctx.db
            .select()
            .from(apchatUsuario)
            .where(eq(apchatUsuario.escritorioId, escritorioId)),
          banco.atendentes(),
        ]);
        return {
          membros: membros.map((membro) => ({
            ...membro,
            atendente:
              vinculos.find(
                (v) =>
                  v.usuarioId === membro.id &&
                  (!v.apchatServidor || v.apchatServidor === servidor),
              )?.apchatUsuarioId ?? null,
          })),
          atendentes: atendentes
            .filter((item) => item.inactive !== true)
            .map(({ id, name }) => ({ id, nome: name })),
        };
      },
    );
    return dados;
  }
  if (
    request.method === "POST" &&
    recurso === "automatico" &&
    caminho.length === 1
  )
    return comApchat(ctx, dependencias, async ({ banco, servidor }) => ({
      vinculados: await ligarAutomaticamenteApchat(
        ctx.db,
        escritorioId,
        servidor,
        banco,
        ctx.agora,
      ),
    }));
  if (request.method === "PUT" && caminho.length === 1) {
    const { atendenteId } = await json(
      request,
      z.strictObject({ atendenteId: idRemotoSchema.nullable() }),
    );
    return comApchat(ctx, dependencias, ({ banco, servidor }) =>
      ligarAtendenteApchat(ctx, servidor, id(recurso), atendenteId, banco),
    );
  }
  throw inexistente();
}

async function mensagens(ctx: Contexto, request: Request, caminho: string[]) {
  if (
    !temPermissao(
      ctx,
      "agendamentos:" + (request.method === "GET" ? "ver" : "editar"),
    )
  )
    exigir(ctx, "agenda:" + (request.method === "GET" ? "ver" : "editar"));
  if (!caminho.length) throw inexistente();
  const agendamentoId = id(caminho[0]);
  const detalhes = await lerDetalheAgendamento(ctx, agendamentoId);
  const escritorioId = BigInt(ctx.escritorioId);
  if (request.method === "GET" && caminho.length === 1) {
    const estado = detalhes.estado;
    const [modelos, enviados, lembretes, clientes, contatos] =
      await Promise.all([
        estado === "agendado" || estado === "confirmado"
          ? listarTemplatesEnvio(ctx.db, escritorioId, "WHATSAPP", estado)
          : [],
        ctx.db
          .select({ item: mensagem, fila: mensagemSaida.status })
          .from(mensagem)
          .leftJoin(
            mensagemSaida,
            and(
              eq(mensagemSaida.escritorioId, escritorioId),
              eq(mensagemSaida.origemTipo, "mensagem"),
              eq(mensagemSaida.origemId, mensagem.id),
            ),
          )
          .where(
            and(
              eq(mensagem.escritorioId, escritorioId),
              eq(mensagem.agendamentoId, agendamentoId),
              eq(mensagem.tipoMensagem, "WHATSAPP"),
            ),
          )
          .orderBy(desc(mensagem.enviadoEm))
          .limit(50),
        ctx.db
          .select()
          .from(mensagemAgendada)
          .where(
            and(
              eq(mensagemAgendada.escritorioId, escritorioId),
              eq(mensagemAgendada.agendamentoId, agendamentoId),
              eq(mensagemAgendada.tipoMensagem, "WHATSAPP"),
            ),
          )
          .orderBy(desc(mensagemAgendada.enviarEm))
          .limit(50),
        ctx.db
          .select({
            aceitou: pessoa.aceitaReceberMensagensWhatsapp,
            telefone: pessoa.telefone,
          })
          .from(pessoa)
          .where(
            and(
              eq(pessoa.escritorioId, escritorioId),
              eq(pessoa.id, detalhes.registro.clienteId),
              isNull(pessoa.excluidoEm),
            ),
          ),
        ctx.db
          .select({
            telefone: pessoaContato.telefone,
            nome: pessoaContato.nome,
            principal: pessoaContato.principal,
          })
          .from(pessoaContato)
          .where(
            and(
              eq(pessoaContato.escritorioId, escritorioId),
              eq(pessoaContato.pessoaId, detalhes.registro.clienteId),
            ),
          )
          .orderBy(desc(pessoaContato.principal), asc(pessoaContato.id)),
      ]);
    const ambienteTeste = process.env.APP_ENV !== "producao";
    const testes = ambienteTeste
      ? listaDestinosTeste().filter((valor) =>
          /^[+\d() .-]{10,24}$/u.test(valor),
        )
      : [];
    const destinos = new Map<string, string>();
    for (const contato of contatos) {
      if (contato.telefone && !destinos.has(contato.telefone))
        destinos.set(
          contato.telefone,
          [contato.nome, contato.telefone, contato.principal ? "Principal" : ""]
            .filter(Boolean)
            .join(" · "),
        );
    }
    const telefone = clientes[0]?.telefone;
    if (telefone && !destinos.has(telefone))
      destinos.set(telefone, telefone + " · Dados do cadastro");
    return {
      modelos: modelos.map(
        ({ id, descricao, titulo, template, categoria, origem }) => ({
          id,
          descricao,
          titulo,
          template,
          categoria,
          origem,
        }),
      ),
      enviados: enviados.map(
        ({
          item: {
            id,
            template,
            destino,
            enviadoEm,
            entrega,
            resposta,
            respostaObs,
          },
          fila,
        }) => ({
          id,
          template,
          destino,
          enviadoEm,
          entrega,
          resposta,
          respostaObs,
          fila,
        }),
      ),
      lembretes: lembretes.map(
        ({ id, destino, enviarEm, situacao, motivo }) => ({
          id,
          destino,
          enviarEm,
          situacao,
          motivo,
        }),
      ),
      podeEditar: detalhes.podeEditarAgenda,
      aceitou: clientes[0]?.aceitou === true,
      ambienteTeste,
      destinoTeste: testes.length === 1 ? testes[0] : null,
      destinos: ambienteTeste
        ? []
        : [...destinos].map(([telefone, nome]) => ({ telefone, nome })),
    };
  }
  if (!detalhes.podeEditarAgenda)
    throw new ErroNegocio(
      "sem_permissao",
      "Você não pode alterar este agendamento.",
      403,
    );
  if (request.method === "POST" && caminho.length === 1) {
    const entrada = await json(request, envio);
    if (entrada.enviarEm)
      return agendarLembreteWhatsapp(ctx, {
        agendamentoId,
        templateId: entrada.templateId,
        destino: entrada.destino,
        enviarEm: entrada.enviarEm,
        texto: entrada.textoManual,
      });
    return enfileirarWhatsappAgendamento(
      ctx.db,
      escritorioId,
      {
        ...entrada,
        agendamentoId,
        usuarioId: BigInt(ctx.usuario.id),
      },
      { agora: ctx.agora },
    );
  }
  if (
    request.method === "DELETE" &&
    caminho[1] === "lembretes" &&
    caminho.length === 3
  )
    return cancelarLembreteWhatsapp(ctx, agendamentoId, id(caminho[2]));
  throw inexistente();
}

export function criarApiApchat(
  resolverSessao?: ResolverSessao,
  dependencias: Dependencias = {},
) {
  return rota<undefined, Params>(
    { resolverSessao },
    async (ctx, _, request, chamada) => {
      const params = await chamada?.params;
      if (!params || id(params.escritorio) !== BigInt(ctx.escritorioId))
        throw inexistente();
      const caminho = params.caminho ?? [];
      const [recurso, item] = caminho;
      switch (params.recurso) {
        case "configuracao":
          administrador(ctx);
          if (request.method === "GET" && !caminho.length)
            return estadoConfiguracaoApchat(ctx);
          if (request.method === "PUT" && !caminho.length)
            return salvarConfiguracaoApchat(
              ctx,
              await json(request, configuracao),
            );
          if (
            request.method === "POST" &&
            recurso === "testar" &&
            caminho.length === 1
          )
            return testarConfiguracaoApchat(ctx, dependencias.criarApi);
          break;
        case "templates":
          if (
            request.method === "POST" &&
            recurso === "importar" &&
            caminho.length === 1
          ) {
            exigir(ctx, programas.templates + ":editar");
            return comApchat(ctx, dependencias, ({ banco }) =>
              sincronizarTemplatesMeta(ctx.db, BigInt(ctx.escritorioId), banco),
            );
          }
          return templates(ctx, request, caminho);
        case "contatos":
          return contatos(ctx, request, caminho, dependencias);
        case "sincronizacao":
          exigir(
            ctx,
            programas.sincronizacao +
              (request.method === "POST" ? ":editar" : ":ver"),
          );
          if (request.method === "GET" && caminho.length === 1)
            return lerDetalheSincronizacaoApchat(ctx, id(recurso));
          if (request.method === "GET" && !caminho.length) {
            const consulta = validar(
              paginacao(
                z.object({
                  lote: z.literal("1").optional(),
                  depois: idSchema.optional(),
                  situacao: z
                    .enum(["NUNCA", "SUCESSO", "PENDENTE", "ERRO", "IGNORADO"])
                    .optional(),
                }),
                ["nome", "telefone"],
              ),
              Object.fromEntries(new URL(request.url).searchParams),
            );
            const escritorioId = BigInt(ctx.escritorioId);
            const q = consulta.q
              ?.trim()
              .slice(0, 120)
              .replace(/[\\%_]/gu, "\\$&");
            const telefonesDaPessoa = and(
              eq(pessoaContato.escritorioId, escritorioId),
              eq(pessoaContato.pessoaId, pessoa.id),
              isNotNull(pessoaContato.telefone),
            );
            const digitosContato = sql<string>`ltrim(regexp_replace(${pessoaContato.telefone}, '[^0-9]', '', 'g'), '0')`;
            const semPais = sql<string>`case when ${digitosContato} ~ '^55[0-9]{10,11}$'
              then substring(${digitosContato} from 3) else ${digitosContato} end`;
            const telefoneCanonico = sql<string>`case when (${semPais}) ~ '^[1-9]{2}[6-9][0-9]{7}$'
              then '55' || left((${semPais}), 2) || '9' || substring((${semPais}) from 3)
              else '55' || (${semPais}) end`;
            const where = and(
              eq(pessoa.escritorioId, escritorioId),
              isNull(pessoa.excluidoEm),
              consulta.lote && consulta.depois
                ? gt(pessoa.id, consulta.depois)
                : undefined,
              exists(
                ctx.db
                  .select({ id: pessoaContato.id })
                  .from(pessoaContato)
                  .where(
                    and(
                      telefonesDaPessoa,
                      sql`${digitosContato} ~ '^(55)?[1-9]{2}([0-9]{8}|9[0-9]{8})$'`,
                    ),
                  ),
              ),
              q
                ? or(
                    ilike(pessoa.nome, "%" + q + "%"),
                    ilike(pessoa.telefone, "%" + q + "%"),
                    ilike(pessoa.cpfCnpj, "%" + q + "%"),
                    ilike(pessoa.email, "%" + q + "%"),
                    exists(
                      ctx.db
                        .select({ id: pessoaContato.id })
                        .from(pessoaContato)
                        .where(
                          and(
                            telefonesDaPessoa,
                            ilike(pessoaContato.telefone, "%" + q + "%"),
                          ),
                        ),
                    ),
                  )
                : undefined,
            );
            if (consulta.lote) {
              const itens = await ctx.db
                .select({ id: pessoa.id })
                .from(pessoa)
                .where(where)
                .orderBy(asc(pessoa.id))
                .limit(consulta.pageSize);
              return { itens };
            }
            const coluna =
              consulta.sort === "telefone" ? pessoa.telefone : pessoa.nome;
            const porNumero = ctx.db
              .selectDistinctOn([apchatContatoLog.numero], {
                id: apchatContatoLog.id,
                situacao: apchatContatoLog.situacao,
                data: apchatContatoLog.criadoEm,
                detalhe: apchatContatoLog.mensagem,
              })
              .from(apchatContatoLog)
              .where(
                and(
                  eq(apchatContatoLog.escritorioId, escritorioId),
                  eq(apchatContatoLog.pessoaId, pessoa.id),
                  or(
                    isNull(apchatContatoLog.numero),
                    exists(
                      ctx.db
                        .select({ id: pessoaContato.id })
                        .from(pessoaContato)
                        .where(
                          and(
                            telefonesDaPessoa,
                            eq(telefoneCanonico, apchatContatoLog.numero),
                          ),
                        ),
                    ),
                  ),
                ),
              )
              .orderBy(asc(apchatContatoLog.numero), desc(apchatContatoLog.id))
              .as("sincronizacao_por_numero");
            const ultimo = ctx.db
              .select({
                situacao: porNumero.situacao,
                data: sql<Date>`max(${porNumero.data}) over ()`
                  .mapWith(apchatContatoLog.criadoEm)
                  .as("ultima_data"),
                detalhe: porNumero.detalhe,
              })
              .from(porNumero)
              .orderBy(
                sql`case ${porNumero.situacao} when 'ERRO' then 0
              when 'PENDENTE' then 1 when 'SUCESSO' then 2 else 3 end`,
                desc(porNumero.id),
              )
              .limit(1)
              .as("ultimo_envio");
            const situacao = consulta.situacao;
            const filtro = and(
              where,
              situacao === "NUNCA"
                ? isNull(ultimo.situacao)
                : situacao
                  ? eq(ultimo.situacao, situacao)
                  : undefined,
            );
            const pendente = and(
              eq(apchatFila.escritorioId, escritorioId),
              isNull(apchatFila.encerradoEm),
            );
            const [itens, total, totalFila, fila] = await Promise.all([
              ctx.db
                .select({
                  id: pessoa.id,
                  nome: pessoa.nome,
                  telefone: pessoa.telefone,
                  cpfCnpj: pessoa.cpfCnpj,
                  email: pessoa.email,
                  situacao: ultimo.situacao,
                  ultimaSincronizacao: ultimo.data,
                  detalhe: ultimo.detalhe,
                })
                .from(pessoa)
                .leftJoinLateral(ultimo, sql`true`)
                .where(filtro)
                .orderBy(
                  (consulta.dir === "desc" ? desc : asc)(coluna),
                  asc(pessoa.id),
                )
                .limit(consulta.pageSize)
                .offset((consulta.page - 1) * consulta.pageSize),
              situacao
                ? ctx.db
                    .select({ total: count() })
                    .from(pessoa)
                    .leftJoinLateral(ultimo, sql`true`)
                    .where(filtro)
                    .then(([resultado]) => resultado?.total ?? 0)
                : ctx.db.$count(pessoa, where),
              ctx.db.$count(apchatFila, pendente),
              ctx.db
                .select({
                  id: apchatFila.id,
                  motivo: apchatFila.motivo,
                  numero: apchatFila.numero,
                  proximaTentativa: apchatFila.proximaTentativa,
                })
                .from(apchatFila)
                .where(pendente)
                .orderBy(asc(apchatFila.proximaTentativa), asc(apchatFila.id))
                .limit(5),
            ]);
            return {
              itens,
              total,
              page: consulta.page,
              pageSize: consulta.pageSize,
              fila: { total: totalFila, itens: fila },
            };
          }
          if (request.method === "POST" && !caminho.length) {
            const { ids } = await json(
              request,
              z.strictObject({ ids: z.array(idSchema).min(1).max(100) }),
            );
            return sincronizarLoteContatosApchat(ctx, ids, {
              usuarioId: BigInt(ctx.usuario.id),
            });
          }
          break;
        case "usuarios":
          return usuarios(ctx, request, caminho, dependencias);
        case "historico":
          exigir(ctx, "pessoas.clientes:ver");
          if (request.method === "GET" && caminho.length === 1)
            return listarHistoricoApchat(ctx, id(recurso));
          if (request.method === "GET" && caminho.length === 2) {
            const arquivado =
              new URL(request.url).searchParams.get("arquivado") === "1";
            return lerConversaHistoricoApchat(
              ctx,
              id(recurso),
              idRemoto(item),
              arquivado,
            );
          }
          break;
        case "tickets":
          if (!temPermissao(ctx, "pessoas.clientes:ver"))
            exigir(ctx, programas.contatos + ":ver");
          if (request.method === "GET" && caminho.length === 1)
            return { url: await abrirTicketApchat(ctx, idRemoto(recurso)) };
          break;
        case "topo":
          if (
            request.method === "GET" &&
            recurso === "inicio" &&
            caminho.length === 1
          )
            return { url: await abrirTopoApchat(ctx, "inicio") };
          if (
            request.method === "GET" &&
            (recurso === "ticket" ||
              recurso === "usuario" ||
              recurso === "equipe") &&
            caminho.length === 2
          )
            return { url: await abrirTopoApchat(ctx, recurso, idRemoto(item)) };
          break;
        case "preferencias":
          if (request.method === "PUT" && !caminho.length) {
            const dados = await json(
              request,
              z.strictObject({
                mostrarAbertos: z.boolean(),
              }),
            );
            return preferenciasApchat(ctx, dados.mostrarAbertos);
          }
          break;
        case "mensagens":
          return mensagens(ctx, request, caminho);
      }
      throw inexistente();
    },
  );
}

export const apiApchat = criarApiApchat();
