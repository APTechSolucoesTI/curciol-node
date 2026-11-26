import { createHash } from "node:crypto";
import { apchatWebhookEvento } from "@curciol/db/schema";
import {
  ApchatApiHttp,
  type ApchatBanco,
  type LinhaApchat,
} from "@curciol/integrations/apchat";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import type { Contexto } from "../contexto.ts";
import { numerosAguardandoApchat } from "./respostas-apchat.service.ts";
import { carregarConfiguracaoApchat } from "./apchat.ts";
import { criarBancoApchat } from "./apchat-canal.ts";
import { lerVinculoApchat } from "./apchat-usuarios.service.ts";
import {
  idApchat,
  opcaoApchatLigada,
  podeVerTicketApchat,
  urlAppApchat,
} from "./apchat-visibilidade.service.ts";
import { normalizarNumeroWhatsapp } from "./mensagem.service.ts";

type Origem = {
  servidor: string;
  identidade?: string;
  banco: Pick<
    ApchatBanco,
    | "acessos"
    | "configuracoes"
    | "carteiras"
    | "impressaoTickets"
    | "ticketsAbertosComUltima"
    | "chatNaoLidas"
    | "conferirTicket"
  >;
};
type Tipo = "ticket" | "usuario" | "equipe" | "inicio";
const cachesSaude = new WeakMap<
  Contexto["db"],
  Map<number, { chave: string; ate: number; ativo: Promise<boolean> }>
>();
type EstadoTickets = {
  evento: bigint | undefined;
  impressao: string;
  atualizadoEm: number;
  tickets: LinhaApchat[];
};
type EntradaTickets = {
  origem: string | Origem["banco"];
  consultarEm: number;
  estado: Promise<EstadoTickets>;
};
const cachesTickets = new WeakMap<
  Contexto["db"],
  Map<number, EntradaTickets>
>();
const texto = (valor: unknown) =>
  typeof valor === "string" ? valor.trim() : "";
const total = (valor: unknown) => Math.min(9999, idApchat(valor) ?? 0);
const indisponivel = () =>
  new ErroNegocio(
    "apchat_item_indisponivel",
    "Este item do APChat não está mais disponível.",
    404,
  );

async function comAcesso<T>(
  ctx: Contexto,
  origem: Origem | undefined,
  consultar: (
    fonte: Origem,
    atendente: number,
    mostrarAbertos: boolean,
  ) => Promise<T>,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const config = origem
    ? null
    : await carregarConfiguracaoApchat(ctx.db, escritorioId);
  const servidor =
    origem?.servidor ??
    (config?.urlBanco ? new URL(config.urlApi).hostname : null);
  if (!servidor) return null;
  const vinculo = await lerVinculoApchat(
    ctx.db,
    escritorioId,
    BigInt(ctx.usuario.id),
    servidor,
  );
  const atendente = idApchat(vinculo?.apchatUsuarioId?.toString());
  if (atendente == null || !vinculo?.avisos) return null;
  if (origem) return consultar(origem, atendente, vinculo.mostrarAbertos);
  if (!config) return null;
  let cache = cachesSaude.get(ctx.db);
  if (!cache) {
    cache = new Map();
    cachesSaude.set(ctx.db, cache);
  }
  const chave = createHash("sha256")
    .update(JSON.stringify([config.urlApi, config.token, config.urlBanco]))
    .digest("hex");
  let teste = cache.get(ctx.escritorioId);
  if (!teste || teste.chave !== chave || teste.ate <= ctx.agora.getTime()) {
    const api = new ApchatApiHttp({ url: config.urlApi, token: config.token });
    teste = {
      chave,
      ate: ctx.agora.getTime() + 60_000,
      ativo: api.testarConexao().catch(() => false),
    };
    cache.set(ctx.escritorioId, teste);
  }
  if (!(await teste.ativo)) return null;
  const banco = criarBancoApchat(config);
  try {
    return await consultar(
      { servidor, banco, identidade: chave },
      atendente,
      vinculo.mostrarAbertos,
    );
  } finally {
    await banco.fechar();
  }
}

async function atualizarTickets(
  ctx: Contexto,
  banco: Origem["banco"],
  anterior: Promise<EstadoTickets> | undefined,
): Promise<EstadoTickets> {
  const [estado, eventos, impressao] = await Promise.all([
    anterior?.catch(() => undefined),
    ctx.db
      .select({ id: apchatWebhookEvento.id })
      .from(apchatWebhookEvento)
      .where(
        and(
          eq(apchatWebhookEvento.escritorioId, BigInt(ctx.escritorioId)),
          isNotNull(apchatWebhookEvento.ticketId),
        ),
      )
      .orderBy(desc(apchatWebhookEvento.id))
      .limit(1),
    banco.impressaoTickets(),
  ]);
  const evento = eventos[0]?.id;
  const agora = ctx.agora.getTime();
  if (
    estado &&
    evento === estado.evento &&
    impressao === estado.impressao &&
    agora - estado.atualizadoEm < 60_000
  )
    return estado;
  return {
    evento,
    impressao,
    atualizadoEm: agora,
    tickets: await banco.ticketsAbertosComUltima(500),
  };
}

async function consultarTickets(ctx: Contexto, fonte: Origem) {
  let cache = cachesTickets.get(ctx.db);
  if (!cache) {
    cache = new Map();
    cachesTickets.set(ctx.db, cache);
  }
  const identidade = fonte.identidade ?? fonte.banco;
  const entrada = cache.get(ctx.escritorioId);
  const anterior = entrada?.origem === identidade ? entrada : undefined;
  const agora = ctx.agora.getTime();
  if (anterior && agora < anterior.consultarEm)
    return (await anterior.estado).tickets;
  const nova: EntradaTickets = {
    origem: identidade,
    consultarEm: agora + 5_000,
    estado: atualizarTickets(ctx, fonte.banco, anterior?.estado).catch(
      (erro) => {
        nova.consultarEm = agora + 60_000;
        throw erro;
      },
    ),
  };
  cache.set(ctx.escritorioId, nova);
  return (await nova.estado).tickets;
}

function resumoTicket(item: LinhaApchat, id: number) {
  const ultima = texto(item.ultima_texto);
  return {
    id,
    nome: texto(item.contato) || texto(item.numero) || "Contato",
    canal: texto(item.canal),
    fila: texto(item.fila),
    atendente: texto(item.atendente),
    ultima:
      (opcaoApchatLigada(item.ultima_nossa)
        ? ultima.replace(/^\s*\*[^*\r\n]{1,80}\*:\s*/u, "")
        : ultima
      ).slice(0, 80) || "[arquivo]",
    naoLidas: total(item.nao_respondidas),
  };
}

export async function consultarTopoApchat(ctx: Contexto, origem?: Origem) {
  return comAcesso(ctx, origem, async (fonte, atendente, mostrarAbertos) => {
    const { banco } = fonte;
    const escritorioId = BigInt(ctx.escritorioId);
    const [tickets, acessos, config, aguardando, conversas] = await Promise.all(
      [
        consultarTickets(ctx, fonte),
        banco.acessos(atendente),
        banco.configuracoes(),
        numerosAguardandoApchat(ctx.db, escritorioId),
        banco.chatNaoLidas([atendente]).catch(() => null),
      ],
    );
    if (!acessos.existe) return null;
    const emConfirmacao = new Set(aguardando.map(normalizarNumeroWhatsapp));
    const carteiras = await banco.carteiras([
      ...new Set(
        tickets.flatMap(({ contactId }) => {
          const contato = idApchat(contactId);
          return contato == null ? [] : [contato];
        }),
      ),
    ]);
    const abertos: ReturnType<typeof resumoTicket>[] = [];
    const pendentes: ReturnType<typeof resumoTicket>[] = [];
    for (const ticket of tickets) {
      const id = idApchat(ticket.id);
      if (id == null) continue;
      const contato = idApchat(ticket.contactId);
      if (
        !podeVerTicketApchat(atendente, {
          ticket,
          acessos,
          config,
          carteira: contato == null ? [] : (carteiras.get(contato) ?? []),
        })
      )
        continue;
      if (
        mostrarAbertos &&
        ticket.status === "open" &&
        idApchat(ticket.userId) === atendente
      )
        abertos.push(resumoTicket(ticket, id));
      if (
        ticket.status === "pending" &&
        !emConfirmacao.has(normalizarNumeroWhatsapp(texto(ticket.numero)))
      )
        pendentes.push(resumoTicket(ticket, id));
    }
    const chat = (conversas ?? []).flatMap((item) => {
      const id = idApchat(item.conversa_id);
      const naoLidas = total(item.qtd);
      if (id == null || !naoLidas) return [];
      const tipo =
        item.tipo === "equipe" ? ("equipe" as const) : ("usuario" as const);
      return [
        {
          id,
          tipo,
          nome: texto(item.nome) || "Chat",
          ultima: texto(item.ultima).slice(0, 80) || "[arquivo]",
          naoLidas,
        },
      ];
    });
    const totalAtendimentos = [...abertos, ...pendentes].filter(
      ({ naoLidas }) => naoLidas > 0,
    ).length;
    const totalChat = chat.reduce((soma, { naoLidas }) => soma + naoLidas, 0);
    return {
      escritorioId: ctx.escritorioId,
      abertos: abertos.slice(0, 20),
      pendentes: pendentes.slice(0, 20),
      chat: chat.slice(0, 20),
      chatIndisponivel: conversas == null,
      total: totalAtendimentos + totalChat,
      mostrarAbertos,
    };
  });
}

export type TopoApchatDados = NonNullable<
  Awaited<ReturnType<typeof consultarTopoApchat>>
>;

export async function abrirTopoApchat(
  ctx: Contexto,
  tipo: Tipo,
  id?: number,
  origem?: Origem,
) {
  const url = await comAcesso(
    ctx,
    origem,
    async ({ banco }, atendente, mostrarAbertos) => {
      if (tipo === "inicio") {
        return (await banco.acessos(atendente)).existe
          ? urlAppApchat("inicio")
          : null;
      }
      if (id == null || !idApchat(id)) return null;
      if (tipo === "ticket") {
        const resultado = await banco.conferirTicket(id, atendente);
        if (!resultado || !podeVerTicketApchat(atendente, resultado))
          return null;
        const { ticket } = resultado;
        if (ticket.status === "open")
          return mostrarAbertos && idApchat(ticket.userId) === atendente
            ? urlAppApchat("ticket", id)
            : null;
        if (ticket.status !== "pending") return null;
        const aguardando = await numerosAguardandoApchat(
          ctx.db,
          BigInt(ctx.escritorioId),
        );
        const numero = normalizarNumeroWhatsapp(texto(ticket.numero));
        return numero &&
          aguardando.some((item) => normalizarNumeroWhatsapp(item) === numero)
          ? null
          : urlAppApchat("ticket", id);
      }
      if (!(await banco.acessos(atendente)).existe) return null;
      const chat = await banco.chatNaoLidas([atendente]);
      return chat.some(
        (item) =>
          idApchat(item.conversa_id) === id &&
          item.tipo === tipo &&
          total(item.qtd) > 0,
      )
        ? urlAppApchat(tipo, id)
        : null;
    },
  );
  if (!url) {
    cachesTickets.get(ctx.db)?.delete(ctx.escritorioId);
    throw indisponivel();
  }
  return url;
}
