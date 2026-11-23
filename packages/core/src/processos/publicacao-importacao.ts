import {
  escritorioIntegracao,
  jornal,
  pessoa,
  pessoaGrupo,
  pessoaPapelTipo,
  processo,
  publicacao,
  publicacaoProfissional,
} from "@curciol/db/schema";
import type { Intimacao } from "@curciol/integrations/publicacoes";
import { combinarDataHoraSP } from "@curciol/shared/datas";
import { and, asc, eq, inArray, isNull, or } from "drizzle-orm";
import { decifrar } from "../cripto.ts";
import type { ContextoPublicacoes } from "./publicacao.service.ts";
import {
  autorProcessual,
  type ContextoRegistroProcessual,
  type TxProcessual,
} from "./dados-processo.ts";
import {
  adotarPublicacoesOrfas,
  lerPublicacao,
  registrarMovimentacaoPublicacao,
  vincularPublicacaoAoPrincipal,
} from "./publicacao-vinculo.service.ts";
import {
  extrairNumerosPublicacao,
  limparTextoImportado,
  textoPublicacaoSimples,
} from "./publicacao-texto.ts";

export async function buscarChavesAasp(ctx: ContextoPublicacoes) {
  // PENDENCIA PEND-043: o ETL agrupa e cifra as chaves individuais do escritório.
  const escritorioId = BigInt(ctx.escritorioId);
  const [config] = await ctx.db
    .select({ segredo: escritorioIntegracao.segredoCifrado })
    .from(escritorioIntegracao)
    .where(
      and(
        eq(escritorioIntegracao.escritorioId, escritorioId),
        eq(escritorioIntegracao.tipo, "publicacoes"),
      ),
    );
  if (!config) return [];
  const dados: unknown = JSON.parse(decifrar(config.segredo));
  if (!dados || typeof dados !== "object" || Array.isArray(dados))
    throw new Error("Configuração de publicações inválida.");
  const chaves = new Map(
    Object.entries(dados).flatMap(([id, chave]) =>
      /^[1-9]\d{0,18}$/u.test(id) &&
      BigInt(id) <= 9223372036854775807n &&
      typeof chave === "string" &&
      chave.trim()
        ? [[BigInt(id), chave.trim()] as const]
        : [],
    ),
  );
  if (!chaves.size) return [];
  const profissionais = await ctx.db
    .selectDistinct({ id: pessoa.id })
    .from(pessoa)
    .innerJoin(
      pessoaGrupo,
      and(
        eq(pessoaGrupo.escritorioId, escritorioId),
        eq(pessoaGrupo.pessoaId, pessoa.id),
      ),
    )
    .innerJoin(
      pessoaPapelTipo,
      and(
        eq(pessoaPapelTipo.escritorioId, escritorioId),
        eq(pessoaPapelTipo.id, pessoaGrupo.grupoId),
      ),
    )
    .where(
      and(
        eq(pessoa.escritorioId, escritorioId),
        isNull(pessoa.excluidoEm),
        eq(pessoaPapelTipo.codigo, "profissional"),
        inArray(pessoa.id, [...chaves.keys()]),
      ),
    )
    .orderBy(asc(pessoa.id));
  return profissionais.map(({ id }) => ({ id, chave: chaves.get(id)! }));
}

function dataDaFonte(valor: string | null) {
  if (!valor) return null;
  const v = valor.trim();
  const br = /^(\d{2})\/(\d{2})\/(\d{4})(.*)$/u.exec(v);
  const iso = br ? `${br[3]}-${br[2]}-${br[1]}${br[4]}` : v;
  const data = iso.slice(0, 10);
  if (
    !/^\d{4}-\d{2}-\d{2}$/u.test(data) ||
    new Date(data + "T00:00:00Z").toISOString().slice(0, 10) !== data
  )
    throw new Error("Data da publicação inválida.");
  return { iso, data };
}

function dataTratamento(valor: string | null) {
  const campo = dataDaFonte(valor);
  if (!campo) return null;
  const local = combinarDataHoraSP(campo.data, "00:00");
  const sufixo = campo.iso.slice(10).trim().replace(/^T/u, "");
  if (!sufixo) return local;
  if (/(Z|[+-]\d{2}:?\d{2})$/iu.test(sufixo))
    return new Date(campo.data + "T" + sufixo);
  return new Date(local.getTime() + Date.parse("1970-01-01T" + sufixo + "Z"));
}

async function buscarJornal(
  tx: TxProcessual,
  ctx: ContextoRegistroProcessual,
  nome: string,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const filtro = and(
    eq(jornal.escritorioId, escritorioId),
    eq(jornal.nome, nome),
    isNull(jornal.excluidoEm),
  );
  const [atual] = await tx.select({ id: jornal.id }).from(jornal).where(filtro);
  if (atual) return atual.id;
  const [novo] = await tx
    .insert(jornal)
    .values({
      escritorioId,
      nome,
      criadoEm: ctx.agora,
      criadoPor: autorProcessual(ctx),
    })
    .returning({ id: jornal.id });
  return novo.id;
}

export async function importarIntimacao(
  tx: TxProcessual,
  ctx: ContextoRegistroProcessual,
  profissionalId: bigint,
  fonte: Intimacao,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const { unico, principal } = extrairNumerosPublicacao(
    fonte.numeroUnicoProcesso,
    fonte.textoPublicacao,
  );
  const [anterior] = await tx
    .select()
    .from(publicacao)
    .where(
      and(
        eq(publicacao.escritorioId, escritorioId),
        eq(publicacao.numeroPublicacao, fonte.numeroPublicacao),
        eq(publicacao.numeroArquivo, fonte.numeroArquivo),
        or(
          unico === null ? undefined : eq(publicacao.numeroProcesso, unico),
          isNull(publicacao.numeroProcesso),
        ),
      ),
    )
    .orderBy(asc(publicacao.id))
    .limit(1);
  let item = anterior;
  if (!item) {
    const simples = (texto: string | null) =>
      texto === null ? null : textoPublicacaoSimples(texto);
    [item] = await tx
      .insert(publicacao)
      .values({
        escritorioId,
        numeroPublicacao: fonte.numeroPublicacao,
        numeroArquivo: fonte.numeroArquivo,
        texto: limparTextoImportado(fonte.textoPublicacao),
        titulo: simples(fonte.titulo),
        cabecalho: simples(fonte.cabecalho),
        rodape: simples(fonte.rodape),
        numeroProcesso: unico,
        numeroProcessoPrincipal: principal,
        jornalId: await buscarJornal(tx, ctx, fonte.jornal.nomeJornal),
        dataTratamento: dataTratamento(fonte.jornal.dataTratamento),
        dataDisponibilizacao:
          dataDaFonte(fonte.jornal.dataDisponibilizacao_Publicacao)?.data ??
          null,
        termoRefData: fonte.jornal.termoReferenciaData,
        criadoEm: ctx.agora,
        criadoPor: autorProcessual(ctx),
      })
      .returning();
    await registrarMovimentacaoPublicacao(
      tx,
      ctx,
      item.id,
      null,
      "Publicação sincronizada.",
    );
  }
  const numero = item.numeroProcesso ?? unico;
  const principalDoItem = item.numeroProcessoPrincipal;
  const numeros = [numero, principalDoItem].filter(
    (v): v is string => v !== null,
  );
  if (numeros.length) {
    const encontrados = await tx
      .select()
      .from(processo)
      .where(
        and(
          eq(processo.escritorioId, escritorioId),
          inArray(processo.numeroCnjNumero, numeros),
        ),
      );
    const destino = encontrados.find((p) => p.numeroCnjNumero === numero);
    if (destino) {
      await adotarPublicacoesOrfas(
        tx,
        ctx,
        destino,
        item.numeroProcesso === null ? item.id : undefined,
      );
      if (item.processoId === null)
        item = await lerPublicacao(tx, escritorioId, item.id);
    }
    const pai = encontrados.find((p) => p.numeroCnjNumero === principalDoItem);
    if (pai && item.processoId !== null && numero)
      await vincularPublicacaoAoPrincipal(
        tx,
        ctx,
        item.processoId,
        pai,
        "automatico",
      );
  }
  await tx
    .insert(publicacaoProfissional)
    .values({
      escritorioId,
      publicacaoId: item.id,
      profissionalId,
      codigoRelacionamento: fonte.codigoRelacionamento,
      criadoEm: ctx.agora,
      criadoPor: autorProcessual(ctx),
    })
    .onConflictDoNothing({
      target: [
        publicacaoProfissional.escritorioId,
        publicacaoProfissional.publicacaoId,
        publicacaoProfissional.profissionalId,
        publicacaoProfissional.codigoRelacionamento,
      ],
    });
  return { item, nova: !anterior };
}
