import {
  cidade,
  estado,
  estadoCivil,
  nacionalidade,
  pessoa,
  pessoaEndereco,
  tipoPessoa,
  pessoaRepresentantesLegais,
  modeloDocumento,
  modeloDocAplicacao,
  modeloDocTipoAplicacao,
  tipoModeloDocumento,
  modeloDocumentoPf,
  modeloDocumentoPfrep,
  modeloDocumentoPj,
  modeloDocumentoMisto,
} from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, asc, eq, exists, inArray, isNull } from "drizzle-orm";
import type { ConsultaProcessual } from "../processos/dados-processo.ts";
import type {
  PessoaModeloDocumento,
  VarianteModeloDocumento,
} from "./variaveis.ts";

export type PessoaDocumento = PessoaModeloDocumento & { id: bigint };
export const modeloAusente = () =>
  new ErroNegocio(
    "modelo_nao_encontrado",
    "Modelo de documento não encontrado.",
    404,
  );
export const documentoInvalido = (mensagem: string) =>
  new ErroNegocio("documento_invalido", mensagem, 422);

export async function carregarPessoasDocumento(
  db: ConsultaProcessual,
  escritorioId: bigint,
  ids: bigint[],
) {
  if (!ids.length) return new Map<bigint, PessoaDocumento>();
  const registros = await db
    .select({
      id: pessoa.id,
      nome: pessoa.nome,
      tratamento: pessoa.tratamento,
      tipo: tipoPessoa.sigla,
      cpfCnpj: pessoa.cpfCnpj,
      dtNascimentoAbertura: pessoa.dtNascimentoAbertura,
      rgIe: pessoa.rgIe,
      orgaoEmissor: pessoa.orgaoEmissor,
      profissao: pessoa.profissao,
      nacionalidade: nacionalidade.nome,
      estadoCivil: estadoCivil.nome,
      endereco: {
        id: pessoaEndereco.id,
        rua: pessoaEndereco.rua,
        numero: pessoaEndereco.numero,
        bairro: pessoaEndereco.bairro,
        cep: pessoaEndereco.cep,
        complemento: pessoaEndereco.complemento,
        cidade: cidade.nome,
        uf: estado.sigla,
      },
    })
    .from(pessoa)
    .innerJoin(
      tipoPessoa,
      and(
        eq(tipoPessoa.escritorioId, escritorioId),
        eq(tipoPessoa.id, pessoa.tipoPessoaId),
      ),
    )
    .leftJoin(nacionalidade, eq(nacionalidade.id, pessoa.nacionalidadeId))
    .leftJoin(estadoCivil, eq(estadoCivil.id, pessoa.estadoCivilId))
    .leftJoin(
      pessoaEndereco,
      and(
        eq(pessoaEndereco.escritorioId, escritorioId),
        eq(pessoaEndereco.pessoaId, pessoa.id),
        eq(pessoaEndereco.principal, true),
      ),
    )
    .leftJoin(cidade, eq(cidade.id, pessoaEndereco.cidadeId))
    .leftJoin(estado, eq(estado.id, cidade.estadoId))
    .where(
      and(
        eq(pessoa.escritorioId, escritorioId),
        inArray(pessoa.id, ids),
        isNull(pessoa.excluidoEm),
      ),
    )
    .orderBy(asc(pessoaEndereco.id));
  const pessoas = new Map<bigint, PessoaDocumento>();
  for (const registro of registros) {
    if (
      pessoas.has(registro.id) ||
      (registro.tipo !== "PF" && registro.tipo !== "PJ")
    )
      continue;
    pessoas.set(registro.id, {
      ...registro,
      tipo: registro.tipo,
      endereco: registro.endereco?.id ? registro.endereco : null,
    });
  }
  return pessoas;
}

export async function carregarClientesDocumento(
  db: ConsultaProcessual,
  escritorioId: bigint,
  ids: bigint[],
) {
  if (!ids.length) throw documentoInvalido("Selecione pelo menos um cliente.");
  const vinculos = await db
    .select()
    .from(pessoaRepresentantesLegais)
    .where(
      and(
        eq(pessoaRepresentantesLegais.escritorioId, escritorioId),
        inArray(pessoaRepresentantesLegais.pessoaJuridicaId, ids),
        eq(pessoaRepresentantesLegais.principal, true),
      ),
    )
    .orderBy(asc(pessoaRepresentantesLegais.id));
  const pessoas = await carregarPessoasDocumento(db, escritorioId, [
    ...new Set([
      ...ids,
      ...vinculos.map(({ representanteId }) => representanteId),
    ]),
  ]);
  return ids.map((id) => {
    const cliente = pessoas.get(id);
    if (!cliente)
      throw new ErroNegocio(
        "cliente_nao_encontrado",
        "Cliente não encontrado.",
        404,
      );
    const vinculo = vinculos.find(
      (item) =>
        item.pessoaJuridicaId === id && pessoas.has(item.representanteId),
    );
    return {
      cliente,
      representante: vinculo ? pessoas.get(vinculo.representanteId) : undefined,
    };
  });
}

export async function carregarModelosDocumento(
  db: ConsultaProcessual,
  escritorioId: bigint,
  ids: bigint[],
  aplicacao?: typeof modeloDocTipoAplicacao.$inferSelect.codigo,
) {
  if (!ids.length) throw documentoInvalido("Selecione pelo menos um modelo.");
  const uso = aplicacao
    ? exists(
        db
          .select({ id: modeloDocAplicacao.modeloDocumentoId })
          .from(modeloDocAplicacao)
          .innerJoin(
            modeloDocTipoAplicacao,
            and(
              eq(modeloDocTipoAplicacao.escritorioId, escritorioId),
              eq(modeloDocTipoAplicacao.id, modeloDocAplicacao.tipoAplicacaoId),
            ),
          )
          .where(
            and(
              eq(modeloDocAplicacao.escritorioId, escritorioId),
              eq(modeloDocAplicacao.modeloDocumentoId, modeloDocumento.id),
              eq(modeloDocTipoAplicacao.codigo, aplicacao),
            ),
          ),
      )
    : undefined;
  const modelos = await db
    .select({
      id: modeloDocumento.id,
      nome: modeloDocumento.nome,
      clausulaPagamento: modeloDocumento.clausulaPagamento,
    })
    .from(modeloDocumento)
    .innerJoin(
      tipoModeloDocumento,
      and(
        eq(tipoModeloDocumento.escritorioId, escritorioId),
        eq(tipoModeloDocumento.id, modeloDocumento.tipoModeloDocumentoId),
        isNull(tipoModeloDocumento.excluidoEm),
      ),
    )
    .where(
      and(
        eq(modeloDocumento.escritorioId, escritorioId),
        inArray(modeloDocumento.id, ids),
        eq(modeloDocumento.ativo, true),
        isNull(modeloDocumento.excluidoEm),
        uso,
      ),
    );
  const porId = new Map(modelos.map((modelo) => [modelo.id, modelo]));
  return ids.map((id) => {
    const modelo = porId.get(id);
    if (!modelo) throw modeloAusente();
    return modelo;
  });
}

export async function carregarVarianteDocumento(
  db: ConsultaProcessual,
  escritorioId: bigint,
  modeloId: bigint,
  variante: VarianteModeloDocumento,
) {
  const tabela = {
    pf: modeloDocumentoPf,
    pj: modeloDocumentoPj,
    pfrep: modeloDocumentoPfrep,
    misto: modeloDocumentoMisto,
  }[variante];
  const [registro] = await db
    .select()
    .from(tabela)
    .where(
      and(
        eq(tabela.escritorioId, escritorioId),
        eq(tabela.modeloDocumentoId, modeloId),
      ),
    );
  if (!registro)
    throw documentoInvalido(
      "Configure o arquivo da variante " +
        variante.toUpperCase() +
        " no modelo.",
    );
  return registro;
}

export function validarDadosDocumento(
  configuracao: Awaited<ReturnType<typeof carregarVarianteDocumento>>,
  modelo: string,
  variante: VarianteModeloDocumento,
  cliente: PessoaDocumento,
  representante: PessoaDocumento | undefined,
  objeto: string,
  pagamento: string,
) {
  const flags = configuracao as unknown as Record<string, unknown>;
  const misto = variante === "misto";
  const fisica = cliente.tipo === "PF";
  const prefixo = misto ? (fisica ? "pf" : "pj") : "";
  const chave = (prefixo: string, nome: string) =>
    prefixo ? prefixo + nome[0].toUpperCase() + nome.slice(1) : nome;
  const campos: [string, string, unknown][] = [
    ["objeto", "objeto", objeto],
    ["informacoesPagamento", "informações de pagamento", pagamento],
    [
      chave(prefixo, fisica ? "cpf" : "cnpj"),
      fisica ? "CPF" : "CNPJ",
      cliente.cpfCnpj,
    ],
    [
      chave(prefixo, fisica ? "dataNascimento" : "dataAbertura"),
      fisica ? "data de nascimento" : "data de abertura",
      cliente.dtNascimentoAbertura,
    ],
    [chave(prefixo, "endereco"), "endereço principal", cliente.endereco],
  ];
  if (fisica)
    campos.push(
      [chave(prefixo, "rg"), "RG", cliente.rgIe],
      [chave(prefixo, "rg"), "órgão emissor do RG", cliente.orgaoEmissor],
      [chave(prefixo, "nacionalidade"), "nacionalidade", cliente.nacionalidade],
      [chave(prefixo, "estadoCivil"), "estado civil", cliente.estadoCivil],
      [chave(prefixo, "profissao"), "profissão", cliente.profissao],
    );
  const faltantes: string[] = [];
  if (
    !representante &&
    !fisica &&
    (!misto ||
      Object.keys(flags).some(
        (k) => k.startsWith("pjRep") && flags[k] === true,
      ))
  )
    faltantes.push("representante");
  if (representante && (!misto || !fisica)) {
    const rep = (nome: string) => (misto ? chave("pjRep", nome) : nome + "Rep");
    campos.push(
      [rep("cpf"), "CPF do representante", representante.cpfCnpj],
      [
        rep("dataNascimento"),
        "data de nascimento do representante",
        representante.dtNascimentoAbertura,
      ],
      [
        rep("endereco"),
        "endereço principal do representante",
        representante.endereco,
      ],
    );
    if (representante.tipo === "PF")
      campos.push(
        [rep("rg"), "RG do representante", representante.rgIe],
        [
          rep("rg"),
          "órgão emissor do RG do representante",
          representante.orgaoEmissor,
        ],
        [
          rep("nacionalidade"),
          "nacionalidade do representante",
          representante.nacionalidade,
        ],
        [
          rep("estadoCivil"),
          "estado civil do representante",
          representante.estadoCivil,
        ],
        [
          rep("profissao"),
          "profissão do representante",
          representante.profissao,
        ],
      );
  }
  for (const [flag, nome, valor] of campos)
    if (
      flags[flag] === true &&
      (!valor || (typeof valor === "string" && !valor.trim()))
    )
      faltantes.push(nome);
  if (faltantes.length)
    throw documentoInvalido(
      "Não é possível gerar " +
        modelo +
        " para " +
        cliente.nome +
        ". Cadastre " +
        faltantes.join(", ") +
        ".",
    );
}
