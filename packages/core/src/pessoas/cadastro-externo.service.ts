import type { Banco } from "@curciol/db";
import { cepCache, cidade, estado } from "@curciol/db/schema";
import {
  CepNaoEncontrado,
  type BrasilApi,
} from "@curciol/integrations/brasilapi";
import { ErroNegocio } from "@curciol/shared/erros";
import { cnpjValido } from "@curciol/shared/escritorio";
import { and, eq, isNull } from "drizzle-orm";
import { normalizarTelefonePessoa } from "./telefone.rules.ts";

type Transacao = Parameters<Parameters<Banco["transaction"]>[0]>[0];
type Localidade = {
  codigoIbge: string | null;
  cidade: string | null;
  uf: string | null;
};

const estados = new Map<string, [string, string]>([
  ["11", ["RO", "Rondônia"]],
  ["12", ["AC", "Acre"]],
  ["13", ["AM", "Amazonas"]],
  ["14", ["RR", "Roraima"]],
  ["15", ["PA", "Pará"]],
  ["16", ["AP", "Amapá"]],
  ["17", ["TO", "Tocantins"]],
  ["21", ["MA", "Maranhão"]],
  ["22", ["PI", "Piauí"]],
  ["23", ["CE", "Ceará"]],
  ["24", ["RN", "Rio Grande do Norte"]],
  ["25", ["PB", "Paraíba"]],
  ["26", ["PE", "Pernambuco"]],
  ["27", ["AL", "Alagoas"]],
  ["28", ["SE", "Sergipe"]],
  ["29", ["BA", "Bahia"]],
  ["31", ["MG", "Minas Gerais"]],
  ["32", ["ES", "Espírito Santo"]],
  ["33", ["RJ", "Rio de Janeiro"]],
  ["35", ["SP", "São Paulo"]],
  ["41", ["PR", "Paraná"]],
  ["42", ["SC", "Santa Catarina"]],
  ["43", ["RS", "Rio Grande do Sul"]],
  ["50", ["MS", "Mato Grosso do Sul"]],
  ["51", ["MT", "Mato Grosso"]],
  ["52", ["GO", "Goiás"]],
  ["53", ["DF", "Distrito Federal"]],
]);

async function obterCidade(tx: Transacao, local: Localidade) {
  const { codigoIbge } = local;
  if (!codigoIbge || !/^\d{7}$/.test(codigoIbge) || !local.cidade) return null;
  const codigoUf = codigoIbge.slice(0, 2);
  const dadosUf = estados.get(codigoUf);
  if (!dadosUf || dadosUf[0] !== local.uf) return null;
  const procurarCidade = () =>
    tx
      .select({ id: cidade.id })
      .from(cidade)
      .innerJoin(estado, eq(estado.id, cidade.estadoId))
      .where(
        and(
          eq(cidade.codigoIbge, codigoIbge),
          eq(estado.exterior, false),
          isNull(cidade.excluidoEm),
          isNull(estado.excluidoEm),
        ),
      );
  const [existente] = await procurarCidade();
  if (existente) return existente.id;

  const [sigla, nome] = dadosUf;
  await tx
    .insert(estado)
    .values({ sigla, nome, codigoIbge: codigoUf })
    .onConflictDoNothing();
  const [uf] = await tx
    .select({ id: estado.id })
    .from(estado)
    .where(
      and(
        eq(estado.sigla, sigla),
        eq(estado.exterior, false),
        isNull(estado.excluidoEm),
      ),
    );
  if (!uf) return null;
  await tx
    .insert(cidade)
    .values({
      estadoId: uf.id,
      nome: local.cidade,
      codigoIbge,
    })
    .onConflictDoNothing({ target: cidade.codigoIbge });
  const [municipio] = await procurarCidade();
  return municipio?.id ?? null;
}

export async function consultarCepCadastro(
  db: Banco,
  api: BrasilApi,
  informado: string,
) {
  const cep = informado.replace(/\D/g, "");
  if (cep.length !== 8)
    throw new ErroNegocio(
      "cep_invalido",
      "CEP inválido: informe os 8 números.",
      400,
    );
  const filtro = eq(cepCache.cep, cep);
  const [cache] = await db.select().from(cepCache).where(filtro);
  if (cache?.cidadeId) {
    const [ativa] = await db
      .select({
        cidade: cidade.nome,
        codigoIbge: cidade.codigoIbge,
        uf: estado.sigla,
      })
      .from(cidade)
      .innerJoin(estado, eq(estado.id, cidade.estadoId))
      .where(
        and(
          eq(cidade.id, cache.cidadeId),
          eq(estado.exterior, false),
          isNull(cidade.excluidoEm),
          isNull(estado.excluidoEm),
        ),
      );
    return ativa ? { ...cache, ...ativa } : { ...cache, cidadeId: null };
  }

  const dados =
    cache ??
    (await api.consultarCep(cep).catch((erro: unknown) => {
      if (erro instanceof CepNaoEncontrado)
        throw new ErroNegocio("cep_nao_encontrado", erro.message, 404);
      return null;
    }));
  if (!dados) return null;
  return db.transaction(async (tx) => {
    const cidadeId = await obterCidade(tx, dados);
    if (cache) {
      if (cidadeId === null) return cache;
      const [atualizado] = await tx
        .update(cepCache)
        .set({ cidadeId })
        .where(filtro)
        .returning();
      return atualizado ?? null;
    }
    if (cidadeId === null) return null;
    await tx
      .insert(cepCache)
      .values({ ...dados, cep, cidadeId })
      .onConflictDoNothing({ target: cepCache.cep });
    const [gravado] = await tx.select().from(cepCache).where(filtro);
    return gravado ?? null;
  });
}

export async function consultarCnpjCadastro(
  db: Banco,
  api: BrasilApi,
  informado: string,
) {
  const cnpj = informado.replace(/\D/g, "");
  if (!cnpjValido(cnpj))
    throw new ErroNegocio("cnpj_invalido", "Informe um CNPJ válido.", 400);
  const empresa = await api.consultarCnpj(cnpj).catch(() => null);
  if (!empresa) return null;
  const { endereco } = empresa;
  const peloCep = endereco.cep
    ? await consultarCepCadastro(db, api, endereco.cep).catch(
        (erro: unknown) => {
          if (
            erro instanceof ErroNegocio &&
            erro.codigo === "cep_nao_encontrado"
          )
            return null;
          throw erro;
        },
      )
    : null;
  const cidadeId =
    peloCep?.cidadeId ??
    (await db.transaction((tx) => obterCidade(tx, endereco)));
  return {
    ...empresa,
    telefone: normalizarTelefonePessoa(empresa.telefone),
    endereco: {
      ...endereco,
      cidadeId,
      cidade: peloCep?.cidade ?? endereco.cidade,
      codigoIbge: peloCep?.codigoIbge ?? endereco.codigoIbge,
      rua: endereco.rua ?? peloCep?.rua ?? null,
      bairro: endereco.bairro ?? peloCep?.bairro ?? null,
    },
  };
}
