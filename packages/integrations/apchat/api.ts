import { setTimeout as aguardar } from "node:timers/promises";
import { transporteApchat, type TransporteApchat } from "./transporte.ts";

type Json = Record<string, unknown>;
type SessaoEnvio = { number: string; externalKey: string };
export type TextoApchat = SessaoEnvio & { body: string };
export type TemplateApchat = SessaoEnvio & {
  template: { name: string; language: { code: string }; components?: Json[] };
};
export type BotoesApchat = SessaoEnvio & {
  message: string;
  ticketId: number;
  botoes: readonly string[];
};
export type ContatoApchat = {
  number: string;
  name: string;
  email?: string;
  cpf?: string;
  firstName?: string;
  lastName?: string;
  businessName?: string;
  birthdayDate?: string;
};
export type RetornoEnvioApchat = { status: number; corpo: string; dados: Json };
export type ResultadoContatoApchat =
  | { situacao: "OK"; status: number; dados: Json }
  | {
      situacao:
        | "NAO_ENCONTRADO"
        | "JA_EXISTE"
        | "AUTENTICACAO"
        | "VALIDACAO"
        | "INDISPONIVEL"
        | "CONEXAO"
        | "INESPERADO";
      status: number;
      motivo: string;
    };

export interface ApchatApi {
  enviarTexto(entrada: TextoApchat): Promise<RetornoEnvioApchat>;
  enviarTemplate(entrada: TemplateApchat): Promise<RetornoEnvioApchat>;
  enviarBotoes(entrada: BotoesApchat): Promise<RetornoEnvioApchat>;
  mostrarContato(numero: string): Promise<ResultadoContatoApchat>;
  criarContato(entrada: ContatoApchat): Promise<ResultadoContatoApchat>;
  atualizarContato(entrada: ContatoApchat): Promise<ResultadoContatoApchat>;
  testarConexao(): Promise<boolean>;
}

export class ErroApchat extends Error {
  readonly status: number;
  readonly metaCode?: string | number;

  constructor(mensagem: string, status: number, metaCode?: string | number) {
    super(mensagem);
    this.name = "ErroApchat";
    this.status = status;
    this.metaCode = metaCode;
  }
}

function objeto(valor: unknown): Json | undefined {
  return valor !== null && typeof valor === "object" && !Array.isArray(valor)
    ? (valor as Json)
    : undefined;
}

function lerJson(corpo: string) {
  try {
    return objeto(JSON.parse(corpo));
  } catch {
    return undefined;
  }
}

type OpcoesApchat = {
  url: string;
  token: string;
  transporte?: TransporteApchat;
  pausar?: (duracao: number) => Promise<unknown>;
};

export class ApchatApiHttp implements ApchatApi {
  readonly #base: URL;
  readonly #token: string;
  readonly #transporte: TransporteApchat;
  readonly #pausar: (duracao: number) => Promise<unknown>;

  constructor({
    url,
    token,
    transporte = transporteApchat,
    pausar = aguardar,
  }: OpcoesApchat) {
    const base = new URL(url);
    if (
      !["http:", "https:"].includes(base.protocol) ||
      base.username ||
      base.password ||
      base.search ||
      base.hash
    )
      throw new Error("Endereço da API do APChat inválido.");
    if (!token.trim() || /[\r\n]/u.test(token))
      throw new Error("Token do APChat inválido.");
    this.#base = base;
    this.#token = token.trim();
    this.#transporte = transporte;
    this.#pausar = pausar;
  }

  async #post(caminho: string, dados: Json, tempoTotalMs: number) {
    const url = new URL(this.#base);
    url.pathname = url.pathname.replace(/\/+$/u, "") + caminho || "/";
    const pedido = {
      metodo: "POST" as const,
      corpo: JSON.stringify(dados),
      cabecalhos: {
        Authorization: "Bearer " + this.#token,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      tempoConexaoMs: 5_000,
      tempoTotalMs,
    };
    const resposta = await this.#transporte(url, pedido).catch(() => ({
      status: 0,
      corpo: "",
    }));
    return { ...resposta, dados: lerJson(resposta.corpo) };
  }

  #redigir(texto: string) {
    return texto
      .replaceAll(this.#token, "[oculto]")
      .replace(/[\r\n]+/gu, " ")
      .slice(0, 250);
  }

  #motivo(status: number, dados?: Json) {
    if (status === 0) return "o APChat não respondeu.";
    if (status === 401 || status === 403)
      return "token recusado. Confira o token nas configurações do escritório.";
    if (status === 404 && !dados) return "endereço da API não encontrado.";
    const mensagem =
      typeof dados?.message === "string" ? dados.message : dados?.error;
    return (
      "HTTP " +
      status +
      (typeof mensagem === "string" ? " - " + this.#redigir(mensagem) : "")
    );
  }

  async #enviar(
    caminho: string,
    dados: Json,
    tipo: "mensagem" | "template" | "mensagem com botões",
  ) {
    const resposta = await this.#post(caminho, dados, 20_000);
    const { status } = resposta;
    if (status >= 200 && status < 300)
      return { ...resposta, dados: resposta.dados ?? {} };
    const metaCode = resposta.dados?.metaCode;
    const codigo =
      typeof metaCode === "number"
        ? metaCode
        : typeof metaCode === "string"
          ? this.#redigir(metaCode)
          : undefined;
    const motivo =
      tipo === "template" && codigo !== undefined
        ? "a Meta recusou (código " +
          this.#redigir(String(codigo)) +
          "): " +
          this.#motivo(status, resposta.dados)
        : this.#motivo(status, resposta.dados);
    const artigo = tipo === "template" ? "o " : "a ";
    throw new ErroApchat(
      "O APChat não enviou " + artigo + tipo + ": " + motivo,
      status,
      codigo,
    );
  }

  enviarTexto({ number, externalKey, body }: TextoApchat) {
    return this.#enviar(
      "",
      { number, body, externalKey, isClosed: true },
      "mensagem",
    );
  }

  enviarTemplate({ number, externalKey, template }: TemplateApchat) {
    const temComponentes = Boolean(template.components?.length);
    const { components, ...metadados } = template;
    return this.#enviar(
      temComponentes ? "/templateBody" : "/template",
      {
        number,
        isClosed: true,
        externalKey,
        templateData: {
          messaging_product: "whatsapp",
          to: number,
          type: "template",
          template: temComponentes ? { ...metadados, components } : metadados,
        },
      },
      "template",
    );
  }

  async enviarBotoes({
    number,
    message,
    ticketId,
    externalKey,
    botoes,
  }: BotoesApchat) {
    const [button1, button2] = botoes
      .map((texto) => texto.trim())
      .filter(Boolean);
    if (!button1 || !Number.isSafeInteger(ticketId) || ticketId <= 0)
      throw new ErroApchat(
        "Mensagem com botões sem botões ou sem atendimento.",
        422,
      );
    return this.#enviar(
      "/sendButtonWABA",
      {
        number,
        message,
        ticketId,
        externalKey,
        isClosed: true,
        button1,
        button2,
      },
      "mensagem com botões",
    );
  }

  async #contato(
    caminho: "/showcontact" | "/createContact" | "/updateContact",
    entrada: Json,
  ): Promise<ResultadoContatoApchat> {
    let resposta = await this.#post(caminho, entrada, 15_000);
    const transitora =
      [429, 502, 503, 504].includes(resposta.status) ||
      (resposta.status === 0 && caminho !== "/createContact");
    if (transitora) {
      await this.#pausar(1_500);
      resposta = await this.#post(caminho, entrada, 15_000);
    }
    const { status, dados } = resposta;
    if ((status === 200 || status === 201) && dados?.success === true)
      return { situacao: "OK", status, dados: objeto(dados.data) ?? {} };
    const motivo = this.#motivo(status, dados);
    if (status === 404 && dados?.error === "ERR_CONTACT_NOT_FOUND")
      return { situacao: "NAO_ENCONTRADO", status, motivo };
    if (status === 409 && dados?.error === "ERR_CONTACT_EXISTS")
      return { situacao: "JA_EXISTE", status, motivo };
    if (status === 401 || status === 403)
      return { situacao: "AUTENTICACAO", status, motivo };
    if (status === 400 || status === 422)
      return { situacao: "VALIDACAO", status, motivo };
    if (status >= 500) return { situacao: "INDISPONIVEL", status, motivo };
    return {
      situacao: status === 0 ? "CONEXAO" : "INESPERADO",
      status,
      motivo,
    };
  }

  mostrarContato(number: string) {
    return this.#contato("/showcontact", { number });
  }
  criarContato(entrada: ContatoApchat) {
    return this.#contato("/createContact", entrada);
  }
  atualizarContato(entrada: ContatoApchat) {
    return this.#contato("/updateContact", entrada);
  }

  async testarConexao() {
    const { status, dados } = await this.#post(
      "/showcontact",
      { number: "5500000000000" },
      8_000,
    );
    return (
      status === 200 ||
      (status === 404 && dados?.error === "ERR_CONTACT_NOT_FOUND")
    );
  }
}
