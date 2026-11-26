import postgres, { type TransactionSql } from "postgres";
import type { ContatoApchat } from "./api.ts";

export interface ApchatEspelho {
  espelhar(id: number, dados: ContatoApchat): Promise<void>;
  desligar(id: number): Promise<void>;
  transferir(antigo: number, novo: number): Promise<string>;
  fechar(): Promise<void>;
}

type Executar = <T>(acao: (tx: TransactionSql) => Promise<T>) => Promise<T>;
type Opcoes = { integracaoId: string } & (
  | { urlBanco: string; executar?: never }
  | { executar: Executar; urlBanco?: never }
);

export class ApchatEspelhoPostgres implements ApchatEspelho {
  readonly #id: string;
  readonly #executar: Executar;
  readonly #fechar: () => Promise<void>;

  constructor({ integracaoId, urlBanco, executar }: Opcoes) {
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu.test(integracaoId))
      throw new Error("Identificador da integração do APChat inválido.");
    this.#id = integracaoId;
    if (executar) {
      this.#executar = executar;
      this.#fechar = async () => {};
      return;
    }
    const cliente = postgres(urlBanco, {
      max: 1,
      connect_timeout: 5,
      idle_timeout: 30,
      onnotice: () => {},
    });
    this.#executar = async (acao) => {
      const { resultado } = await cliente.begin(async (tx) => {
        await tx`set local statement_timeout = '15s'`;
        return { resultado: await acao(tx) };
      });
      return resultado;
    };
    this.#fechar = () => cliente.end({ timeout: 5 });
  }

  #comContatos<T>(ids: number[], acao: (tx: TransactionSql) => Promise<T>) {
    if (process.env.APP_ENV !== "producao")
      throw new Error(
        "A alteração do espelho do APChat exige o ambiente de produção.",
      );
    if (
      ids.some((id) => !Number.isSafeInteger(id) || id <= 0 || id > 2147483647)
    )
      throw new Error("Identificador de contato do APChat inválido.");
    return this.#executar(async (tx) => {
      const [integracao] = await tx<
        { ativa: boolean }[]
      >`select curciol.f_integracao(${this.#id}::uuid) as ativa`;
      if (integracao?.ativa !== true)
        throw new Error(
          "A integração do APChat não pertence à empresa deste banco.",
        );
      const contatos = await tx<
        { id: number }[]
      >`select id from curciol.f_contatos(${tx.array(ids, 23)}::int[])`;
      if (ids.some((id) => !contatos.some((contato) => contato.id === id)))
        throw new Error("Contato indisponível para a empresa do APChat.");
      return acao(tx);
    });
  }

  async espelhar(id: number, dados: ContatoApchat) {
    await this.#comContatos([id], async (tx) => {
      const cpf = dados.cpf?.replace(/\D/gu, "") || null;
      await tx`
        insert into curciol.contato
          (contato_id, nome, numero, email, cpf, primeiro_nome, ultimo_nome, razao_social, nascimento, ligado, atualizado_em)
        values (${id}, ${dados.name}, ${dados.number}, ${dados.email ?? null}, ${cpf},
                ${dados.firstName ?? null}, ${dados.lastName ?? null}, ${dados.businessName ?? null},
                ${dados.birthdayDate ?? null}, true, now())
        on conflict (contato_id) do update set
          nome = excluded.nome, numero = excluded.numero, email = excluded.email, cpf = excluded.cpf,
          primeiro_nome = excluded.primeiro_nome, ultimo_nome = excluded.ultimo_nome,
          razao_social = excluded.razao_social, nascimento = excluded.nascimento, ligado = true, atualizado_em = now()
      `;
    });
  }

  async desligar(id: number) {
    await this.#comContatos([id], async (tx) => {
      await tx`update curciol.contato set ligado = false, atualizado_em = now() where contato_id = ${id}`;
    });
  }

  async transferir(antigo: number, novo: number) {
    if (antigo === novo) return "";
    return this.#comContatos([antigo, novo], async (tx) => {
      const [resultado] = await tx<
        { resumo: string }[]
      >`select curciol.transferir_contato(${antigo}::int, ${novo}::int) as resumo`;
      return resultado?.resumo ?? "";
    });
  }

  fechar() {
    return this.#fechar();
  }
}
