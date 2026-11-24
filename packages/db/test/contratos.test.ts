import { sql } from "drizzle-orm";
import { expect, it } from "vitest";
import {
  arquivo,
  contratoDocumento,
  contratoPessoa,
  modeloDocumento,
  tipoModeloDocumento,
} from "../src/schema/index.ts";
import {
  criarCliente,
  criarContratoTeste,
  criarEscritorio,
} from "./fixtures.ts";
import { dbTeste } from "./setup.ts";

const tabelas = [
  "contrato",
  "contrato_config",
  "contrato_status",
  "contrato_pessoa",
  "contrato_processo",
  "contrato_representante",
  "contrato_repasse",
  "clones",
  "contrato_pagamento_opcao",
  "contrato_pagamento_evento",
  "contrato_pagamento_indexador",
  "contrato_pagamento_parcela",
  "status_contrato_pagamento",
  "unidade_indexador",
  "contrato_documento",
  "documento",
  "documento_base_contrato",
  "modelo_documento",
  "modelo_documento_pf",
  "modelo_documento_pj",
  "modelo_documento_pfrep",
  "modelo_documento_misto",
  "modelo_doc_aplicacao",
  "modelo_doc_tipo_aplicacao",
  "tipo_modelo_documento",
];

it("instala cadastros, contratos, condições de pagamento e documentos com escopo de escritório", async () => {
  const colunas = await dbTeste.execute<{ tabela: string }>(sql`
    select table_name as tabela from information_schema.columns
    where table_schema = 'public' and column_name = 'escritorio_id'
      and data_type = 'bigint' and is_nullable = 'NO'
  `);
  expect(colunas.map(({ tabela }) => tabela)).toEqual(
    expect.arrayContaining(tabelas),
  );
  const [descritivo] = await dbTeste.execute<{
    tipo: string;
    padrao: string;
  }>(sql`
    select data_type as tipo, column_default as padrao from information_schema.columns
    where table_schema = 'public' and table_name = 'contrato_pagamento_parcela'
      and column_name = 'descritivo_editado'
  `);
  expect(descritivo).toEqual({ tipo: "boolean", padrao: "false" });
});

it("reconhece códigos estáveis de contrato e rejeita status e dados de outro escritório", async () => {
  const local = await criarEscritorio(dbTeste, { codigo: "contrato-local" });
  const externo = await criarEscritorio(dbTeste, {
    codigo: "contrato-externo",
  });
  const [status] = await dbTeste.execute<{ id: string }>(sql`
    insert into contrato_status (escritorio_id, nome, codigo)
    values (${local.id}, 'Gerado', 'gerado') returning id
  `);
  await expect(
    dbTeste.execute(sql`
    insert into contrato_status (escritorio_id, nome, codigo)
    values (${local.id}, 'Inválido', 'indefinido')
  `),
  ).rejects.toMatchObject({ cause: { code: "23514" } });
  await expect(
    dbTeste.execute(sql`
    insert into contrato (escritorio_id, numero, objeto, contrato_status_id)
    values (${externo.id}, '0000001/2026', 'Objeto de outro escritório', ${status.id})
  `),
  ).rejects.toMatchObject({ cause: { code: "23503" } });
  await dbTeste.execute(sql`
    insert into contrato (escritorio_id, numero, objeto, contrato_status_id)
    values (${local.id}, '0000001/2026', 'Objeto de teste', ${status.id})
  `);
});

it("isola os arquivos do contrato e mantém o histórico de gerações do mesmo modelo", async () => {
  const local = await criarEscritorio(dbTeste, { codigo: "documentos-local" });
  const externo = await criarEscritorio(dbTeste, {
    codigo: "documentos-externo",
  });
  const contrato = await criarContratoTeste(dbTeste, local.id);
  const [tipo] = await dbTeste
    .insert(tipoModeloDocumento)
    .values({ escritorioId: local.id, nome: "Minutas" })
    .returning();
  const [modelo] = await dbTeste
    .insert(modeloDocumento)
    .values({
      escritorioId: local.id,
      tipoModeloDocumentoId: tipo.id,
      nome: "CONTRATO",
    })
    .returning();
  const [primeiroDocx, primeiroPdf, segundoDocx, segundoPdf, pdfExterno] =
    await dbTeste
      .insert(arquivo)
      .values(
        [local.id, local.id, local.id, local.id, externo.id].map(
          (escritorioId, indice) => ({
            escritorioId,
            nomeOriginal: "artefato-" + indice,
            mime: indice % 2 ? "application/pdf" : "application/octet-stream",
            tamanho: 1,
            sha256: "arquivo-de-teste",
            caminho: "teste/" + indice,
          }),
        ),
      )
      .returning();
  const dados = {
    escritorioId: local.id,
    contratoId: contrato.id,
    modeloDocumentoId: modelo.id,
  };
  await expect(
    dbTeste.insert(contratoDocumento).values({
      ...dados,
      arquivoDocxId: primeiroDocx.id,
      arquivoPdfId: pdfExterno.id,
    }),
  ).rejects.toMatchObject({ cause: { code: "23503" } });
  const historico = await dbTeste
    .insert(contratoDocumento)
    .values([
      {
        ...dados,
        arquivoDocxId: primeiroDocx.id,
        arquivoPdfId: primeiroPdf.id,
      },
      { ...dados, arquivoDocxId: segundoDocx.id, arquivoPdfId: segundoPdf.id },
    ])
    .returning();
  expect(historico.map(({ arquivoDocxId }) => arquivoDocxId)).toEqual([
    primeiroDocx.id,
    segundoDocx.id,
  ]);
  expect(historico[0].id).not.toEqual(historico[1].id);
});

it("preserva os percentuais de vínculos repetidos do histórico para a validação financeira", async () => {
  const { id: escritorioId } = await criarEscritorio(dbTeste, {
    codigo: "vinculos-historicos",
  });
  const contrato = await criarContratoTeste(dbTeste, escritorioId);
  const cliente = await criarCliente(dbTeste, escritorioId);
  const vinculo = {
    escritorioId,
    contratoId: contrato.id,
    clienteId: cliente.id,
  };
  const linhas = await dbTeste
    .insert(contratoPessoa)
    .values([
      { ...vinculo, percentual: "40.00000000" },
      { ...vinculo, percentual: "60.00000000" },
    ])
    .returning();
  expect(linhas.map(({ percentual }) => percentual)).toEqual([
    "40.00000000",
    "60.00000000",
  ]);
});
