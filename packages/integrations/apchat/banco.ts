import postgres from "postgres";
import { consultasApchat } from "./consultas-banco.ts";

export type LinhaApchat = Record<string, unknown>;
export type OperacaoBancoApchat = keyof typeof consultasApchat;
export type ValorConsultaApchat =
  string | number | boolean | null | readonly number[] | readonly string[];
export type ConsultaApchat = (
  operacao: OperacaoBancoApchat,
  sql: string,
  parametros?: readonly ValorConsultaApchat[],
) => Promise<LinhaApchat[]>;
export type ExecutarLeituraApchat = <T>(
  ler: (consulta: ConsultaApchat) => Promise<T>,
) => Promise<T>;

export type ContatoBancoApchat = LinhaApchat & {
  id: number;
  number: string | null;
  name: string | null;
};
export type MensagemBancoApchat = LinhaApchat & {
  id: string | number;
  body: string | null;
  fromMe: boolean;
  createdAt: Date | string;
};
export type AcessosApchat = LinhaApchat & {
  canais: number[];
  filas: number[];
  perfil: string | null;
  configs: LinhaApchat;
  ver_todos: boolean;
  existe: boolean;
};
export type WabaApchat = LinhaApchat & {
  canal_id: number;
  canal: string | null;
  tipo: string;
  waba_id: string | null;
  token: string | null;
  versao: string | null;
};
export type ListaApchat = {
  situacao: "IGNORADOS" | "VINCULADOS" | "SEM_VINCULO";
  ids?: readonly number[];
  numeros?: readonly string[];
  ignorados?: readonly number[];
  filtros?: {
    busca?: string;
    nome?: string;
    numero?: string;
    criado_de?: string;
    criado_ate?: string;
    mensagem?: string;
    atendente?: string;
    fila?: string;
  };
  ordem?:
    "name" | "number" | "criado_em" | "ultima_mensagem" | "atendente" | "fila";
  direcao?: "asc" | "desc";
  offset?: number;
  limite?: number;
};
type ResultadoListaApchat = LinhaApchat & {
  itens: ContatoBancoApchat[];
  total: number;
};
export type ConferenciaApchat = LinhaApchat & {
  ticket: LinhaApchat;
  acessos: AcessosApchat;
  config: LinhaApchat;
  carteira: number[];
};

export interface ApchatBanco {
  integracaoDaEmpresa(): Promise<boolean>;
  contatosPorNumeros(numeros: readonly string[]): Promise<ContatoBancoApchat[]>;
  contato(id: number): Promise<ContatoBancoApchat | null>;
  listar(entrada: ListaApchat): Promise<ResultadoListaApchat>;
  conversa(contatoId: number, limite?: number): Promise<MensagemBancoApchat[]>;
  impressaoTickets(): Promise<string>;
  ticketsAbertosComUltima(limite?: number): Promise<LinhaApchat[]>;
  mensagensEnviadasPara(
    numeros: readonly string[],
    desde: string,
    ate: string,
  ): Promise<MensagemBancoApchat[]>;
  ticketsFechadosDosNumeros(numeros: readonly string[]): Promise<LinhaApchat[]>;
  mensagensDoTicket(
    ticket: number,
    arquivado: boolean,
  ): Promise<MensagemBancoApchat[]>;
  acessos(atendente: number): Promise<AcessosApchat>;
  conferirTicket(
    ticket: number,
    atendente: number,
  ): Promise<ConferenciaApchat | null>;
  chatNaoLidas(atendentes: readonly number[]): Promise<LinhaApchat[]>;
  atendentes(): Promise<LinhaApchat[]>;
  contatosForaDoEspelho(limite?: number): Promise<ContatoBancoApchat[]>;
  conversaDepois(
    numeros: readonly string[],
    desde: string,
    limite?: number,
  ): Promise<MensagemBancoApchat[]>;
  ultimoTicket(
    numeros: readonly string[],
    canal: number,
  ): Promise<number | null>;
  mensagemClienteRecente(
    numeros: readonly string[],
    canal: number,
    desde: string,
    ate: string,
  ): Promise<boolean>;
  wabaDaIntegracao(): Promise<WabaApchat | null>;
  configuracoes(): Promise<LinhaApchat>;
  carteiras(contatos: readonly number[]): Promise<Map<number, number[]>>;
  fechar(): Promise<void>;
}

type OpcoesBanco = { integracaoId: string } & (
  | { urlBanco: string; executar?: never }
  | { executar: ExecutarLeituraApchat; urlBanco?: never }
);

const acessosVazios = (): AcessosApchat => ({
  canais: [],
  filas: [],
  perfil: null,
  configs: {},
  ver_todos: false,
  existe: false,
});
const numeroInteiro = (
  valor: number | undefined,
  padrao: number,
  minimo: number,
  maximo: number,
) =>
  valor === undefined || !Number.isSafeInteger(valor)
    ? padrao
    : Math.max(minimo, Math.min(maximo, valor));

export class ErroBancoApchat extends Error {
  readonly motivo?: "outra_empresa" | "sem_conferencia";

  constructor(
    mensagem: string,
    motivo?: "outra_empresa" | "sem_conferencia",
  ) {
    super(mensagem);
    this.motivo = motivo;
  }
}

function motivoBanco(erro: unknown) {
  return typeof erro === "object" &&
    erro !== null &&
    "code" in erro &&
    erro.code === "42883"
    ? ("sem_conferencia" as const)
    : undefined;
}

export function variantesNumeroApchat(numero: string): string[] {
  if (/^55\d{2}9\d{8}$/u.test(numero))
    return [numero, numero.slice(0, 4) + numero.slice(5)];
  if (/^55\d{2}[6-9]\d{7}$/u.test(numero))
    return [numero, numero.slice(0, 4) + "9" + numero.slice(4)];
  return [numero];
}

export class ApchatBancoPostgres implements ApchatBanco {
  readonly #integracaoId: string;
  readonly #executar: ExecutarLeituraApchat;
  readonly #encerrar: () => Promise<void>;

  constructor({ integracaoId, urlBanco, executar }: OpcoesBanco) {
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu.test(integracaoId))
      throw new ErroBancoApchat(
        "Identificador da integração do APChat inválido.",
      );
    this.#integracaoId = integracaoId;
    if (executar) {
      this.#executar = executar;
      this.#encerrar = async () => {};
      return;
    }
    if (!urlBanco?.trim())
      throw new ErroBancoApchat("Informe a conexão do banco do APChat.");
    const conexao = postgres(urlBanco, {
      max: 2,
      connect_timeout: 5,
      idle_timeout: 30,
      onnotice: () => {},
    });
    this.#executar = async (ler) => {
      const { resultado } = await conexao.begin("read only", async (tx) => {
        await tx`set local time zone 'America/Sao_Paulo'`;
        await tx`set local statement_timeout = '15s'`;
        const consulta: ConsultaApchat = async (
          _operacao,
          texto,
          parametros = [],
        ) =>
          tx.unsafe<LinhaApchat[]>(
            texto,
            parametros.map((valor) => {
              if (typeof valor === "object" && valor !== null)
                return tx.array(
                  [...valor],
                  typeof valor[0] === "number" ? 23 : 25,
                );
              return valor;
            }),
          );
        return { resultado: await ler(consulta) };
      });
      return resultado;
    };
    this.#encerrar = async () => {
      await conexao.end({ timeout: 5 });
    };
  }

  async #validarEmpresa(consultar: ConsultaApchat) {
    const [integracao] = await consultar(
      "integracaoDaEmpresa",
      consultasApchat.integracaoDaEmpresa,
      [this.#integracaoId],
    );
    return integracao?.ativa === true;
  }

  async #ler<T extends LinhaApchat>(
    operacao: Exclude<OperacaoBancoApchat, "integracaoDaEmpresa">,
    parametros: readonly ValorConsultaApchat[] = [],
  ) {
    try {
      return await this.#executar(async (consultar) => {
        if (!(await this.#validarEmpresa(consultar)))
          throw new ErroBancoApchat(
            "A integração do APChat não pertence à empresa deste banco.",
            "outra_empresa",
          );
        return (await consultar(
          operacao,
          consultasApchat[operacao],
          parametros,
        )) as T[];
      });
    } catch (erro) {
      if (erro instanceof ErroBancoApchat) throw erro;
      throw new ErroBancoApchat(
        "Não foi possível ler o banco do APChat.",
        motivoBanco(erro),
      );
    }
  }

  integracaoDaEmpresa() {
    return this.#executar((consulta) => this.#validarEmpresa(consulta)).catch(
      (erro: unknown) => {
        throw new ErroBancoApchat(
          "Não foi possível conferir a integração do APChat.",
          motivoBanco(erro),
        );
      },
    );
  }

  async contatosPorNumeros(numeros: readonly string[]) {
    if (!numeros.length) return [];
    const variantes = [...new Set(numeros.flatMap(variantesNumeroApchat))];
    return this.#ler<ContatoBancoApchat>("contatosPorNumeros", [variantes]);
  }

  async contato(id: number) {
    const [registro] = await this.#ler<ContatoBancoApchat>("contato", [id]);
    return registro ?? null;
  }

  async listar({
    situacao,
    ids = [],
    numeros = [],
    ignorados = [],
    filtros = {},
    ordem,
    direcao,
    offset,
    limite,
  }: ListaApchat) {
    const [resultado] = await this.#ler<ResultadoListaApchat>("listar", [
      situacao,
      ids,
      numeros,
      ignorados,
      filtros.nome?.trim() ?? "",
      filtros.numero?.replace(/\D/gu, "") ?? "",
      filtros.criado_de ?? null,
      filtros.criado_ate ?? null,
      filtros.mensagem?.trim() ?? "",
      filtros.atendente?.trim() ?? "",
      filtros.fila?.trim() ?? "",
      ordem ?? null,
      direcao === "asc",
      numeroInteiro(limite, 10, 1, 100),
      numeroInteiro(offset, 0, 0, 2147483647),
      filtros.busca?.trim() ?? "",
    ]);
    return resultado ?? { itens: [], total: 0 };
  }

  conversa(contato: number, limite?: number) {
    return this.#ler<MensagemBancoApchat>("conversa", [
      contato,
      numeroInteiro(limite, 3000, 1, 3000),
    ]);
  }

  async impressaoTickets() {
    const [registro] = await this.#ler<{ impressao: string }>(
      "impressaoTickets",
    );
    return registro?.impressao ?? "";
  }

  ticketsAbertosComUltima(limite?: number) {
    return this.#ler("ticketsAbertosComUltima", [
      numeroInteiro(limite, 500, 1, 500),
    ]);
  }

  async mensagensEnviadasPara(
    numeros: readonly string[],
    desde: string,
    ate: string,
  ) {
    if (!numeros.length) return [];
    return this.#ler<MensagemBancoApchat>("mensagensEnviadasPara", [
      numeros,
      desde,
      ate,
    ]);
  }

  async ticketsFechadosDosNumeros(numeros: readonly string[]) {
    if (!numeros.length) return [];
    return this.#ler("ticketsFechadosDosNumeros", [numeros]);
  }

  mensagensDoTicket(ticket: number, arquivado: boolean) {
    return this.#ler<MensagemBancoApchat>("mensagensDoTicket", [
      ticket,
      arquivado,
    ]);
  }

  async acessos(atendente: number) {
    const [registro] = await this.#ler<AcessosApchat>("acessos", [atendente]);
    return registro ?? acessosVazios();
  }

  async conferirTicket(ticket: number, atendente: number) {
    const [registro] = await this.#ler<ConferenciaApchat>("conferirTicket", [
      ticket,
      atendente,
    ]);
    return registro ?? null;
  }

  async chatNaoLidas(atendentes: readonly number[]) {
    if (!atendentes.length) return [];
    return this.#ler("chatNaoLidas", [atendentes]);
  }

  atendentes() {
    return this.#ler("atendentes");
  }

  contatosForaDoEspelho(limite?: number) {
    return this.#ler<ContatoBancoApchat>("contatosForaDoEspelho", [
      numeroInteiro(limite, 200, 1, 200),
    ]);
  }

  async conversaDepois(
    numeros: readonly string[],
    desde: string,
    limite?: number,
  ) {
    if (!numeros.length) return [];
    return this.#ler<MensagemBancoApchat>("conversaDepois", [
      numeros,
      desde,
      numeroInteiro(limite, 50, 1, 3000),
    ]);
  }

  async ultimoTicket(numeros: readonly string[], canal: number) {
    if (!numeros.length) return null;
    const [registro] = await this.#ler<{ id: number }>("ultimoTicket", [
      numeros,
      canal,
    ]);
    return registro?.id ?? null;
  }

  async wabaDaIntegracao() {
    const [registro] = await this.#ler<WabaApchat>("wabaDaIntegracao", [
      this.#integracaoId,
    ]);
    return registro ?? null;
  }

  async mensagemClienteRecente(
    numeros: readonly string[],
    canal: number,
    desde: string,
    ate: string,
  ) {
    if (!numeros.length || !Number.isSafeInteger(canal) || canal <= 0)
      return false;
    const [registro] = await this.#ler<{ recente: boolean }>(
      "mensagemClienteRecente",
      [numeros, canal, desde, ate],
    );
    return registro?.recente === true;
  }

  async configuracoes() {
    const [registro] = await this.#ler<{ config: LinhaApchat }>(
      "configuracoes",
    );
    return registro?.config ?? {};
  }

  async carteiras(contatos: readonly number[]) {
    if (!contatos.length) return new Map<number, number[]>();
    const registros = await this.#ler<{ contactId: number; walletId: number }>(
      "carteiras",
      [contatos],
    );
    const carteiras = new Map<number, number[]>();
    for (const { contactId, walletId } of registros) {
      const atual = carteiras.get(contactId) ?? [];
      atual.push(walletId);
      carteiras.set(contactId, atual);
    }
    return carteiras;
  }

  fechar() {
    return this.#encerrar();
  }
}
