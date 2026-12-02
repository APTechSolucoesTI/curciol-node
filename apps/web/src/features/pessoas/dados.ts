import type { detalharPessoa, listarPessoas } from "@curciol/core/pessoas";
import {
  cepPessoaValido,
  formatarCepPessoa,
  formatarDocumentoPessoa,
  type FormularioPessoaDados,
  type SecaoPessoa,
} from "@curciol/shared/pessoas";
import { formatarTelefonePessoa } from "@curciol/shared/telefone";

type Json<T> = T extends bigint | Date
  ? string
  : T extends Array<infer I>
    ? Json<I>[]
    : T extends object
      ? { [K in keyof T]: Json<T[K]> }
      : T;
export type PessoaDetalhe = Json<Awaited<ReturnType<typeof detalharPessoa>>>;
export type PessoaListagem = Json<Awaited<ReturnType<typeof listarPessoas>>> & {
  acoes: { criar: boolean; editar: boolean; excluir: boolean };
};
export type PessoaLinha = PessoaListagem["itens"][number];
export type Opcao = { id: string; nome: string };
export type OpcoesPessoa = {
  nacionalidades: Opcao[];
  sexos: Opcao[];
  estadosCivis: Opcao[];
  situacoes: Opcao[];
  tipos: (Opcao & { exigeRegistro: boolean })[];
  especialidades: Opcao[];
  usuarios: Opcao[];
  classificacoes: Opcao[];
};
export type RetornoPessoa = {
  pessoaId: string;
  conflito?: "cpf" | "registro";
  jaTemPapel?: boolean;
  aviso?: string;
  avisosContato?: string[];
  homonimoId?: string;
};
export const apiPessoas = (secao: SecaoPessoa) => "/api/pessoas/" + secao;
export const json = (method: string, dados?: unknown): RequestInit => ({
  method,
  body: dados === undefined ? undefined : JSON.stringify(dados),
});
export const abaInicial = "dados";

export function valoresPessoa(
  secao: SecaoPessoa,
  registro?: PessoaDetalhe,
): FormularioPessoaDados {
  const campos = [
    "nome",
    "cpfCnpj",
    "rgIe",
    "orgaoEmissor",
    "telefone",
    "email",
    "dtNascimentoAbertura",
    "dtFalecimento",
    "sexoId",
    "nacionalidadeId",
    "estadoCivilId",
    "orgao",
    "unidade",
    "profissao",
    "nit",
    "ctps",
    "situacaoProfissionalId",
    "observacao",
    "tratamento",
    "tipoProfissionalId",
    "orgaoRegistroProfissional",
    "registroProfissional",
    "usuarioId",
  ] as const;
  const valores = Object.fromEntries(
    campos.map((campo) => [campo, registro?.[campo] ?? ""]),
  ) as Pick<FormularioPessoaDados, (typeof campos)[number]>;
  return {
    ...valores,
    nome: valores.nome ?? "",
    cpfCnpj: formatarDocumentoPessoa(valores.cpfCnpj ?? ""),
    telefone: formatarTelefonePessoa(valores.telefone ?? ""),
    tipo: registro?.tipo === "PJ" ? "PJ" : "PF",
    aceitaReceberMensagensWhatsapp:
      registro?.aceitaReceberMensagensWhatsapp ?? false,
    corProfissional: registro?.corProfissional ?? "#ffffff",
    especialidadesIds:
      secao === "profissionais"
        ? (registro?.especialidadesIds ?? [])
        : undefined,
    classificacoesIds:
      secao === "clientes" || secao === "parte-contraria"
        ? (registro?.classificacoesIds ?? [])
        : undefined,
    representantes:
      secao === "clientes"
        ? (registro?.representantes ?? []).map(
            ({ representanteId, descricao, principal }) => ({
              representanteId,
              descricao,
              principal,
            }),
          )
        : undefined,
    contatos: (registro?.contatos ?? [])
      .filter((c) => !c.representanteId)
      .map(({ representanteId, ...c }) => ({
        ...c,
        telefone: formatarTelefonePessoa(c.telefone ?? ""),
      })),
    enderecos: (registro?.enderecos ?? []).map(({ cidade, uf, ...e }) => ({
      ...e,
      cep: cepPessoaValido.test(e.cep) ? formatarCepPessoa(e.cep) : e.cep,
    })),
  };
}
