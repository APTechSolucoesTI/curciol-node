import { apchatWebhookEvento } from "@curciol/db/schema";
import {
  type ApchatBanco,
  type LinhaApchat,
} from "@curciol/integrations/apchat";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import type { Contexto } from "../contexto.ts";
import { numerosAguardandoApchat } from "./respostas-apchat.service.ts";
import {
  bloqueioApchat,
  comIntegracaoApchat,
  esquecerAcessosApchat,
  lerAcessosApchat,
  vinculoAcessoApchat,
  type BloqueioApchat,
  type DependenciasAcessoApchat,
} from "./apchat-acesso.service.ts";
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
  dependencias?: DependenciasAcessoApchat,
  revalidarApi = false,
) {
  if (origem) {
    const vinculo = await vinculoAcessoApchat(ctx, origem.servidor);
    if (!vinculo) return bloqueioApchat("sem_ligacao");
    if (!vinculo.avisos) return null;
    return consultar(origem, vinculo.atendente, vinculo.mostrarAbertos);
  }
  const resultado = await comIntegracaoApchat(
    ctx,
    { avisos: true, dependencias, revalidarApi },
    (fonte) => consultar(fonte, fonte.atendente, fonte.mostrarAbertos),
  );
  return resultado && "valor" in resultado ? resultado.valor : resultado;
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

export async function consultarTopoApchat(
  ctx: Contexto,
  origem?: Origem,
  dependencias?: DependenciasAcessoApchat,
) {
  return comAcesso(
    ctx,
    origem,
    async (fonte, atendente, mostrarAbertos) => {
      const { banco } = fonte;
      const escritorioId = BigInt(ctx.escritorioId);
      const { acessos, config } = await lerAcessosApchat(
        ctx,
        banco,
        atendente,
        fonte.identidade,
      );
      if (!acessos.existe) return bloqueioApchat("sem_atendente");
      const [tickets, aguardando, conversas] = await Promise.all([
        consultarTickets(ctx, fonte),
        numerosAguardandoApchat(ctx.db, escritorioId),
        banco.chatNaoLidas([atendente]).catch(() => null),
      ]);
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
        situacao: "ok" as const,
        escritorioId: ctx.escritorioId,
        abertos: abertos.slice(0, 20),
        pendentes: pendentes.slice(0, 20),
        chat: chat.slice(0, 20),
        chatIndisponivel: conversas == null,
        total: totalAtendimentos + totalChat,
        mostrarAbertos,
      };
    },
    dependencias,
  );
}

export type TopoApchatDados = Exclude<
  Awaited<ReturnType<typeof consultarTopoApchat>>,
  BloqueioApchat | null
>;
export type TopoApchat = TopoApchatDados | BloqueioApchat;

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
    undefined,
    true,
  );
  if (!url || typeof url !== "string") {
    cachesTickets.get(ctx.db)?.delete(ctx.escritorioId);
    esquecerAcessosApchat(ctx);
    if (url && typeof url !== "string")
      throw new ErroNegocio("apchat_item_indisponivel", url.motivo, 404);
    throw indisponivel();
  }
  return url;
}
