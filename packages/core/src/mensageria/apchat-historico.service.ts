import type { Banco } from "@curciol/db";
import {
  mensagem,
  pessoa,
  pessoaContato,
  pessoaGrupo,
  pessoaPapelTipo,
} from "@curciol/db/schema";
import type { ApchatBanco, LinhaApchat } from "@curciol/integrations/apchat";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, eq, exists, inArray, isNull, ne } from "drizzle-orm";
import { listaDestinosTeste } from "./ambiente.ts";
import { carregarConfiguracaoApchat } from "./apchat.ts";
import {
  comIntegracaoApchat,
  esquecerAcessosApchat,
  identidadeIntegracaoApchat,
  lerAcessosApchat,
  vinculoAcessoApchat,
  type DependenciasAcessoApchat,
} from "./apchat-acesso.service.ts";
import { criarBancoApchat } from "./apchat-canal.ts";
import {
  filtroNumerosLocais,
  numerosCanonicos,
  variantesLocais,
} from "./apchat-numeros.ts";
import {
  idApchat,
  opcaoApchatLigada,
  podeVerTicketApchat,
  urlAppApchat,
} from "./apchat-visibilidade.service.ts";
import { normalizarNumeroWhatsapp } from "./mensagem.service.ts";

type ContextoHistorico = {
  db: Banco;
  escritorioId: number;
  usuario: { id: number };
  agora?: Date;
};
type OrigemHistorico = {
  servidor: string;
  identidade?: string;
  urlTela?: string;
  numerosTeste?: readonly string[];
  banco: Pick<
    ApchatBanco,
    | "acessos"
    | "configuracoes"
    | "carteiras"
    | "ticketsFechadosDosNumeros"
    | "mensagensDoTicket"
    | "conferirTicket"
  >;
};
const midias = new Set([
  "audio",
  "ptt",
  "image",
  "video",
  "document",
  "application",
  "sticker",
  "location",
  "vcard",
  "contactmessage",
  "file",
  "voice",
]);
const texto = (valor: unknown) => (typeof valor === "string" ? valor : null);
const ausente = () =>
  new ErroNegocio(
    "apchat_ticket_nao_encontrado",
    "Ticket do APChat não encontrado.",
    404,
  );

async function consultarOrigem<T>(
  ctx: ContextoHistorico,
  origem: OrigemHistorico | undefined,
  consultar: (origem: OrigemHistorico) => Promise<T>,
  padrao: T,
) {
  if (origem) return consultar(origem);
  const config = await carregarConfiguracaoApchat(
    ctx.db,
    BigInt(ctx.escritorioId),
  );
  if (!config?.urlBanco) return padrao;
  const banco = criarBancoApchat(config);
  try {
    return await consultar({
      banco,
      identidade: identidadeIntegracaoApchat(config),
      servidor: new URL(config.urlApi).hostname,
      urlTela: config.urlTela,
      numerosTeste: config.historicoSomenteNumeros,
    });
  } finally {
    await banco.fechar();
  }
}

async function numerosDoCliente(
  ctx: ContextoHistorico,
  pessoaId: bigint,
  numerosTeste?: readonly string[],
) {
  const { db } = ctx;
  const escritorioId = BigInt(ctx.escritorioId);
  const papelCliente = exists(
    db
      .select({ id: pessoaGrupo.id })
      .from(pessoaGrupo)
      .innerJoin(
        pessoaPapelTipo,
        and(
          eq(pessoaPapelTipo.escritorioId, escritorioId),
          eq(pessoaPapelTipo.id, pessoaGrupo.grupoId),
          eq(pessoaPapelTipo.codigo, "cliente"),
        ),
      )
      .where(
        and(
          eq(pessoaGrupo.escritorioId, escritorioId),
          eq(pessoaGrupo.pessoaId, pessoa.id),
        ),
      ),
  );
  const [cliente] = await db
    .select({ id: pessoa.id })
    .from(pessoa)
    .where(
      and(
        eq(pessoa.escritorioId, escritorioId),
        eq(pessoa.id, pessoaId),
        isNull(pessoa.excluidoEm),
        papelCliente,
      ),
    );
  if (!cliente)
    throw new ErroNegocio(
      "cliente_nao_encontrado",
      "Cliente não encontrado.",
      404,
    );
  const contatos = await db
    .select({
      telefone: pessoaContato.telefone,
      principal: pessoaContato.principal,
    })
    .from(pessoaContato)
    .where(
      and(
        eq(pessoaContato.escritorioId, escritorioId),
        eq(pessoaContato.pessoaId, pessoaId),
      ),
    );
  const auxiliares = numerosCanonicos(
    contatos
      .filter(({ principal }) => !principal)
      .map(({ telefone }) => telefone),
  );
  const principaisDeOutros = auxiliares.length
    ? await db
        .select({ telefone: pessoaContato.telefone })
        .from(pessoaContato)
        .innerJoin(
          pessoa,
          and(
            eq(pessoa.escritorioId, escritorioId),
            eq(pessoa.id, pessoaContato.pessoaId),
            isNull(pessoa.excluidoEm),
            papelCliente,
          ),
        )
        .where(
          and(
            eq(pessoaContato.escritorioId, escritorioId),
            ne(pessoaContato.pessoaId, pessoaId),
            eq(pessoaContato.principal, true),
            filtroNumerosLocais(pessoaContato.telefone, auxiliares),
          ),
        )
    : [];
  const indisponiveis = new Set(
    numerosCanonicos(principaisDeOutros.map(({ telefone }) => telefone)),
  );
  const numeros = new Set([
    ...numerosCanonicos(
      contatos
        .filter(({ principal }) => principal)
        .map(({ telefone }) => telefone),
    ),
    ...auxiliares.filter((numero) => !indisponiveis.has(numero)),
  ]);
  // PENDENCIA PEND-072: sem lista específica, o histórico de teste usa os destinos de teste do ambiente.
  const liberados = new Set(
    numerosCanonicos(numerosTeste ?? listaDestinosTeste()),
  );
  return [...numeros].filter(
    (numero) => process.env.APP_ENV === "producao" || liberados.has(numero),
  );
}

async function atendenteDoUsuario(ctx: ContextoHistorico, servidor: string) {
  return (await vinculoAcessoApchat(ctx, servidor))?.atendente ?? null;
}

function resumirTicket(item: LinhaApchat, id: number) {
  return {
    id,
    arquivado: opcaoApchatLigada(item.arquivado),
    numero: texto(item.numero),
    contato: texto(item.contato),
    fechadoEm: texto(item.fechado_em),
    abertoEm: texto(item.aberto_em),
    canal: texto(item.canal),
    fila: texto(item.fila),
    atendente: texto(item.atendente),
    fechou: texto(item.fechou),
    profissionais: texto(item.atendentes)?.split("|").filter(Boolean) ?? [],
  };
}

async function listarComOrigem(
  ctx: ContextoHistorico,
  pessoaId: bigint,
  origem: OrigemHistorico,
) {
  const numeros = await numerosDoCliente(ctx, pessoaId, origem.numerosTeste);
  const atendente = await atendenteDoUsuario(ctx, origem.servidor);
  if (atendente == null || !numeros.length) return [];
  const { banco } = origem;
  const { acessos, config } = await lerAcessosApchat(
    ctx,
    banco,
    atendente,
    origem.identidade,
  );
  if (!acessos.existe) return [];
  const tickets = await banco.ticketsFechadosDosNumeros(
    variantesLocais(numeros),
  );
  const permitidos = new Set(numeros);
  const potenciais = tickets.slice(0, 500).flatMap((ticket) => {
    const id = idApchat(ticket.id);
    const numero = normalizarNumeroWhatsapp(texto(ticket.numero) ?? "");
    return id != null &&
      ticket.status === "closed" &&
      numero &&
      permitidos.has(numero)
      ? [{ ticket, id }]
      : [];
  });
  if (!potenciais.length) return [];
  const ids = [...new Set(potenciais.map(({ id }) => BigInt(id)))];
  const contatos = [
    ...new Set(
      potenciais.flatMap(({ ticket }) => {
        const id = idApchat(ticket.contactId);
        return id == null ? [] : [id];
      }),
    ),
  ];
  const [historico, carteiras] = await Promise.all([
    ctx.db
      .select({ ticketId: mensagem.apchatTicketId })
      .from(mensagem)
      .where(
        and(
          eq(mensagem.escritorioId, BigInt(ctx.escritorioId)),
          eq(mensagem.tipoMensagem, "WHATSAPP"),
          inArray(mensagem.apchatTicketId, ids),
        ),
      ),
    banco.carteiras(contatos),
  ]);
  const originados = new Set(historico.map(({ ticketId }) => ticketId));
  return potenciais.flatMap(({ ticket, id }) => {
    if (originados.has(BigInt(id)) && !opcaoApchatLigada(ticket.do_cliente))
      return [];
    const contatoId = idApchat(ticket.contactId);
    return podeVerTicketApchat(atendente, {
      ticket,
      acessos,
      config,
      carteira: contatoId == null ? [] : (carteiras.get(contatoId) ?? []),
    })
      ? [resumirTicket(ticket, id)]
      : [];
  });
}

export function listarHistoricoApchat(
  ctx: ContextoHistorico,
  clienteId: bigint,
  origem?: OrigemHistorico,
) {
  return consultarOrigem(
    ctx,
    origem,
    (o) => listarComOrigem(ctx, clienteId, o),
    [],
  );
}

export async function lerConversaHistoricoApchat(
  ctx: ContextoHistorico,
  clienteId: bigint,
  ticketId: number,
  arquivado: boolean,
  origem?: OrigemHistorico,
) {
  const conversa = await consultarOrigem(
    ctx,
    origem,
    async (o) => {
      const tickets = await listarComOrigem(ctx, clienteId, o);
      if (
        !tickets.some(
          ({ id, arquivado: arquivo }) =>
            id === ticketId && arquivo === arquivado,
        )
      )
        return null;
      const mensagens = await o.banco.mensagensDoTicket(ticketId, arquivado);
      return mensagens
        .filter(
          (item) =>
            item.body?.trim() &&
            !opcaoApchatLigada(item.isDeleted) &&
            !item.fileName &&
            !midias.has(String(item.mediaType).toLowerCase()),
        )
        .map(({ id, body, fromMe, createdAt, atendente }) => ({
          id,
          body,
          fromMe,
          createdAt,
          atendente: texto(atendente),
        }));
    },
    null,
  );
  if (!conversa) throw ausente();
  return conversa;
}

export async function abrirTicketApchat(
  ctx: ContextoHistorico,
  ticketId: number,
  origem?: OrigemHistorico,
  dependencias?: DependenciasAcessoApchat,
) {
  if (!idApchat(ticketId)) throw ausente();
  async function conferir(banco: OrigemHistorico["banco"], atendente: number) {
    const resultado = await banco.conferirTicket(ticketId, atendente);
    return resultado && podeVerTicketApchat(atendente, resultado)
      ? urlAppApchat("ticket", ticketId)
      : null;
  }
  let link: string | null = null;
  if (origem) {
    const atendente = await atendenteDoUsuario(ctx, origem.servidor);
    if (atendente != null) link = await conferir(origem.banco, atendente);
  } else {
    const resultado = await comIntegracaoApchat(
      ctx,
      { avisos: false, revalidarApi: true, dependencias },
      ({ banco, atendente }) => conferir(banco, atendente),
    );
    if (resultado && "motivo" in resultado)
      throw new ErroNegocio("apchat_item_indisponivel", resultado.motivo, 404);
    link = resultado?.valor ?? null;
  }
  if (!link) {
    esquecerAcessosApchat(ctx);
    throw ausente();
  }
  return link;
}
