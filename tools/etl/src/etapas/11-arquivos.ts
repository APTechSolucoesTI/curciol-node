import { realpath, unlink } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { TransactionSql } from "postgres";
import { abrirAcervo, caminhosDocumentoLegado, copiarArquivoLegado } from "../acervo-legado.ts";
import {
  desvincularAssinaturas,
  importarAssinaturas,
  tabelasDeAssinatura,
} from "../assinaturas-legadas.ts";
import { copiarTabela } from "../copiar-tabela.ts";
import { ErroEtl } from "../erro.ts";
import { identificarEscritorioLegado } from "../escritorio-legado.ts";
import {
  copiasComArquivo,
  documentosComArquivo,
  referenciasArquivos,
} from "../mapas/arquivos.ts";
import { registrarQuarentena } from "../quarentena.ts";
import type { Etapa, RegistrarRollback } from "./tipos.ts";

const raizProjeto = fileURLToPath(new URL("../../../../", import.meta.url));
const tabelas = [
  ...copiasComArquivo.map(({ origem }) => origem),
  ...tabelasDeAssinatura,
];

type Acervo = Awaited<ReturnType<typeof abrirAcervo>>;
type Entrada = Parameters<typeof copiarArquivoLegado>[1];

async function registrarArquivo(
  tx: TransactionSql,
  acervo: Acervo,
  entrada: Entrada,
  tabela: string,
  legacyId: string,
  campo: string,
  registrarRollback: RegistrarRollback,
) {
  const arquivo = await copiarArquivoLegado(acervo, entrada, (local) => {
    registrarRollback(async () => {
      if ((await realpath(local)) === local) await unlink(local);
    });
  });
  if (!arquivo) return null;
  await tx`insert into public.arquivo ${tx(arquivo)} on conflict (id) do nothing`;
  await tx`
    insert into etl.arquivo_legado (escritorio_id, tabela, legacy_id, campo, arquivo_id)
    values (${entrada.escritorio}::bigint, ${tabela}, ${legacyId}::bigint, ${campo}, ${arquivo.id}::uuid)
    on conflict (escritorio_id, tabela, legacy_id, campo) do update set arquivo_id = excluded.arquivo_id
  `;
  return arquivo;
}

async function mapearReferencias(
  tx: TransactionSql,
  escritorio: string,
  acervo: Acervo,
  registrarRollback: RegistrarRollback,
) {
  await tx`
    create table if not exists etl.arquivo_legado (
      escritorio_id bigint not null,
      tabela text not null,
      legacy_id bigint not null,
      campo text not null,
      arquivo_id uuid not null references public.arquivo (id) on delete cascade,
      primary key (escritorio_id, tabela, legacy_id, campo)
    )
  `;
  await tx`delete from etl.arquivo_legado where escritorio_id = ${escritorio}::bigint`;
  for (const referencia of referenciasArquivos) {
    const filtro =
      referencia.tabela === "escritorio"
        ? tx`id = ${escritorio}::bigint`
        : tx`true`;
    const nome = referencia.nomeOriginal
      ? tx`${tx(referencia.nomeOriginal)}`
      : tx`null::text`;
    const linhas = await tx<
      { id: string; caminho: string | null; nome_original: string | null }[]
    >`
      select id::text, ${tx(referencia.fonte)} as caminho, ${nome} as nome_original
      from legacy.${tx(referencia.tabela)} where ${filtro} order by id
    `;
    for (const linha of linhas) {
      const caminho = linha.caminho?.trim();
      if (!caminho && !referencia.obrigatorio) continue;
      const caminhos = caminho && referencia.coluna === "arquivo_docx_id" &&
        documentosComArquivo.some((tabela) => tabela === referencia.tabela)
        ? caminhosDocumentoLegado(caminho)
        : null;
      const arquivo = caminho
        ? await registrarArquivo(
            tx,
            acervo,
            {
              escritorio,
              caminho: caminhos?.docx ?? caminho,
              destino: referencia.tipo,
              nomeOriginal: linha.nome_original,
            },
            referencia.tabela,
            linha.id,
            referencia.coluna,
            registrarRollback,
          )
        : null;
      if (!arquivo) {
        await registrarQuarentena(
          tx,
          referencia.tabela,
          linha.id,
          `Arquivo ausente ou inválido em ${referencia.fonte}.`,
        );
        continue;
      }
      if (caminhos) {
        await registrarArquivo(
          tx,
          acervo,
          {
            escritorio,
            caminho: caminhos.pdf,
            destino: "pdf",
          },
          referencia.tabela,
          linha.id,
          "arquivo_pdf_id",
          registrarRollback,
        );
      }
    }
  }
}

async function atualizarVinculos(tx: TransactionSql, escritorio: string) {
  for (const coluna of ["foto_arquivo_id", "assinatura_arquivo_id"]) {
    await tx`
      update public.pessoa p set ${tx(coluna)} = m.arquivo_id
      from legacy.pessoa l
      left join etl.arquivo_legado m on m.escritorio_id = ${escritorio}::bigint
        and m.tabela = 'pessoa' and m.legacy_id = l.id and m.campo = ${coluna}
      where p.id = l.id and p.escritorio_id = ${escritorio}::bigint
    `;
  }
  await tx`
    update public.escritorio e set logo_documento = a.caminho
    from legacy.escritorio l
    left join etl.arquivo_legado m on m.escritorio_id = l.id and m.legacy_id = l.id
      and m.tabela = 'escritorio' and m.campo = 'logo_documento'
    left join public.arquivo a on a.id = m.arquivo_id and a.escritorio_id = m.escritorio_id
    where e.id = l.id and e.id = ${escritorio}::bigint
  `;
}

export const arquivos: Etapa = {
  numero: "11",
  nome: "arquivos",
  tabelas,
  async limpar(tx) {
    const escritorio = await identificarEscritorioLegado(tx);
    await desvincularAssinaturas(tx, escritorio);
    await tx`delete from etl.quarentena where tabela in ('pessoa', 'escritorio')
      and motivo like 'Arquivo ausente ou inválido em %'`;
    for (const tabela of [...tabelas].reverse()) {
      await tx`delete from public.${tx(tabela)} where escritorio_id = ${escritorio}::bigint`;
    }
  },
  async importar(tx, registrarRollback) {
    const pastaLegado = process.env.LEGADO_FILES_DIR;
    if (!pastaLegado)
      throw new ErroEtl(
        "Defina LEGADO_FILES_DIR com a pasta local que contém files e assinaturas.",
      );
    const escritorio = await identificarEscritorioLegado(tx);
    const acervo = await abrirAcervo(
      resolve(raizProjeto, pastaLegado),
      resolve(raizProjeto, process.env.FILES_DIR || "./files"),
    );
    await mapearReferencias(tx, escritorio, acervo, registrarRollback);
    for (const copia of copiasComArquivo)
      await copiarTabela(tx, copia, escritorio);
    await atualizarVinculos(tx, escritorio);
    await importarAssinaturas(
      tx,
      escritorio,
      acervo.destino,
      (id, campo, caminho) =>
        registrarArquivo(
          tx,
          acervo,
          { escritorio, caminho, destino: "imagem" },
          "email_assinatura",
          id,
          campo,
          registrarRollback,
        ),
    );
  },
};
