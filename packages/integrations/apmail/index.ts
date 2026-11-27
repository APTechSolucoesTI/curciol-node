import { createHash } from "node:crypto";
import { z } from "zod";
import { transporteHttp, type TransporteHttp } from "../http/transporte.ts";

const idApmail = z.uuid().transform((id) => id.toLowerCase());
const texto = z.string().nullish();
const endereco = z.object({ name: texto, email: texto });
const caixa = endereco.extend({
  id: idApmail,
  pending: z.number().int().nonnegative().optional(),
  unread: z.number().int().nonnegative().optional(),
  url: texto,
});
const contadores = z.object({
  pending: z.number().int().nonnegative().optional(),
  unread: z.number().int().nonnegative().optional(),
});
const notificacoes = contadores.extend({
  totals: contadores.optional(),
  mailboxes: z.array(caixa),
});
const item = z.object({ id: idApmail, threadId: idApmail });
const mensagem = item.extend({
  direction: texto,
  subject: texto,
  from: endereco.nullish(),
  to: z.array(endereco).nullish(),
  cc: z.array(endereco).nullish(),
  messageAt: texto,
  mailbox: caixa.nullish(),
  status: texto,
  assignedToUser: endereco.nullish(),
  sentByUser: endereco.nullish(),
  attachmentCount: z.number().int().min(0).max(2147483647).nullish(),
  attachments: z.array(z.object({
    contentType: texto,
    filename: texto,
    inline: z.boolean().nullish(),
    contentId: texto,
  })).nullish(),
  body: z.object({ sanitizedHtml: texto, html: texto, text: texto }).nullish(),
});

function pagina<S extends z.ZodType>(schema: S, limite: number) {
  return z.object({
    items: z.array(schema).max(limite),
    nextCursor: z.string().min(1).max(8192).nullish(),
    hasMore: z.boolean().optional().default(false),
  }).refine((dados) => !dados.hasMore || !!dados.nextCursor);
}

const listaMensagens = pagina(item, 100);
const listaConversa = pagina(mensagem, 50);
const envelopeResposta = z.object({ success: z.literal(true), data: z.unknown() });
export type MensagemApmail = z.infer<typeof mensagem>;
export type NotificacoesApmail = z.infer<typeof notificacoes>;

export interface Apmail {
  notificacoes(email: string): Promise<NotificacoesApmail>;
  mensagens(email: string, cursor?: string): Promise<z.infer<typeof listaMensagens>>;
  conversa(email: string, threadId: string, cursor?: string): Promise<z.infer<typeof listaConversa>>;
}

export function criarLimitadorApmail(agora = Date.now) {
  const baldes = new Map<string, { consultas: number[]; pausaAte: number }>();
  const chave = (token: string) => createHash("sha256").update(token).digest("hex");
  let proximaLimpeza = 0;
  return {
    consumir(token: string) {
      const instante = agora();
      if (instante >= proximaLimpeza) {
        for (const [id, balde] of baldes) {
          const expiraEm = (balde.consultas.at(-1) ?? -Infinity) + 60000;
          if (instante >= expiraEm && instante >= balde.pausaAte) baldes.delete(id);
        }
        proximaLimpeza = instante + 60000;
      }
      const id = chave(token);
      const balde = baldes.get(id) ?? { consultas: [], pausaAte: 0 };
      if (balde.pausaAte > instante) return balde.pausaAte - instante;
      while (balde.consultas.length && balde.consultas[0]! + 60000 <= instante) {
        balde.consultas.shift();
      }
      if (balde.consultas.length >= 300) return balde.consultas[0]! + 60000 - instante;
      balde.consultas.push(instante);
      baldes.set(id, balde);
      return 0;
    },
    pausar(token: string, segundos: number) {
      const id = chave(token);
      const balde = baldes.get(id) ?? { consultas: [], pausaAte: 0 };
      balde.pausaAte = Math.max(balde.pausaAte, agora() + segundos * 1000);
      baldes.set(id, balde);
    },
  };
}

export class ErroApmail extends Error {
  readonly status: number;
  readonly retryAfter: number | undefined;

  constructor(status: number, retryAfter?: number, mensagem?: string) {
    const mensagens: Record<number, string> = {
      0: "O APMail não respondeu.",
      200: "O APMail retornou uma resposta inválida.",
      400: "O APMail recusou o e-mail informado (formato inválido).",
      401: "Token do APMail ausente, inválido, expirado ou revogado.",
      403: "A rota não está autorizada para este token no APMail.",
      404: "O e-mail não está liberado para esta integração no APMail.",
      429: "Limite de consultas do APMail atingido; tente de novo em instantes.",
    };
    super(mensagem ?? mensagens[status] ?? "Falha no APMail (HTTP " + status + ").");
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

function retryAfter(valor: string | undefined, agora: number) {
  if (valor && /^\d{1,9}$/.test(valor.trim())) return Math.max(1, Number(valor));
  const data = valor ? Date.parse(valor) : NaN;
  return Number.isFinite(data) ? Math.max(1, Math.ceil((data - agora) / 1000)) : 60;
}

const limitadorPadrao = criarLimitadorApmail();

export function criarApmailHttp({
  baseUrl,
  token,
  transporte = transporteHttp,
  limitador = limitadorPadrao,
  agora = Date.now,
}: {
  baseUrl: string;
  token: string;
  transporte?: TransporteHttp;
  limitador?: ReturnType<typeof criarLimitadorApmail>;
  agora?: () => number;
}): Apmail {
  const base = z.url({ protocol: /^https?$/ }).safeParse(baseUrl);
  if (!base.success || !token.trim()) throw new ErroApmail(401);
  const origem = new URL(base.data);
  if (origem.username || origem.password) {
    throw new ErroApmail(400, undefined, "URL do APMail inválida.");
  }

  async function consultar<S extends z.ZodType>(
    caminho: string,
    pesquisa: Record<string, string>,
    schema: S,
  ): Promise<z.output<S>> {
    const espera = limitador.consumir(token);
    if (espera) throw new ErroApmail(429, Math.ceil(espera / 1000));
    const url = new URL("/api/integrations/" + caminho, origem);
    url.search = new URLSearchParams(pesquisa).toString();
    const resposta = await transporte(url, {
      metodo: "GET",
      cabecalhos: { Accept: "application/json", Authorization: "Bearer " + token },
      corpo: "",
      tempoConexaoMs: 5000,
      tempoTotalMs: 8000,
    }).catch(() => { throw new ErroApmail(0); });
    if (resposta.status === 429) {
      const espera = retryAfter(resposta.retryAfter, agora());
      limitador.pausar(token, espera);
      throw new ErroApmail(429, espera);
    }
    if (resposta.status !== 200) throw new ErroApmail(resposta.status);
    let json: unknown;
    try {
      json = JSON.parse(resposta.corpo);
    } catch {
      throw new ErroApmail(200);
    }
    const envelope = envelopeResposta.safeParse(json);
    if (!envelope.success) throw new ErroApmail(200);
    const dados = schema.safeParse(envelope.data.data);
    if (!dados.success) throw new ErroApmail(200);
    return dados.data;
  }

  return {
    notificacoes: (email) => consultar("notifications", { email }, notificacoes),
    mensagens: (email, cursor) => consultar("messages", {
      email, direction: "all", limit: "100", ...(cursor ? { cursor } : {}),
    }, listaMensagens),
    async conversa(email, threadId, cursor) {
      const id = idApmail.safeParse(threadId);
      if (!id.success) throw new ErroApmail(400, undefined, "Conversa do APMail inválida.");
      return consultar("threads/" + id.data, {
        email, limit: "50", ...(cursor ? { cursor } : {}),
      }, listaConversa);
    },
  };
}

type OperacoesFake = {
  [K in keyof Apmail]: (...args: Parameters<Apmail[K]>) => Awaited<ReturnType<Apmail[K]>>;
};

export class ApmailFake implements Apmail {
  readonly chamadas: {
    operacao: keyof Apmail;
    email: string;
    threadId?: string;
    cursor?: string;
  }[] = [];
  readonly #operacoes: Partial<OperacoesFake>;

  constructor(operacoes: Partial<OperacoesFake> = {}) {
    this.#operacoes = operacoes;
  }

  async notificacoes(email: string) {
    this.chamadas.push({ operacao: "notificacoes", email });
    return this.#operacoes.notificacoes?.(email) ?? { mailboxes: [] };
  }

  async mensagens(email: string, cursor?: string) {
    this.chamadas.push({ operacao: "mensagens", email, cursor });
    return this.#operacoes.mensagens?.(email, cursor) ?? { items: [], hasMore: false };
  }

  async conversa(email: string, threadId: string, cursor?: string) {
    this.chamadas.push({ operacao: "conversa", email, threadId, cursor });
    return this.#operacoes.conversa?.(email, threadId, cursor) ?? { items: [], hasMore: false };
  }
}
