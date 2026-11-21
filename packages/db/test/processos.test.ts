import { sql } from "drizzle-orm";
import { expect, it } from "vitest";
import { criarEscritorio } from "./fixtures.ts";
import { dbTeste } from "./setup.ts";

const globais = ["tribunal", "foro", "comarca", "vara", "orgao"];
const locais = [
  "processo",
  "processo_vinculo",
  "envolvimento",
  "area",
  "assunto",
  "status_processual",
  "tipo_processo",
  "andamento",
  "tipo_andamento",
  "jornal",
  "publicacao",
  "processo_publicacoes",
  "publicacao_movimentacao",
  "publicacao_profissional",
  "publicacao_sugestao_prazo",
  "publicacao_etapa",
  "etapa_palavras_chaves",
  "config_busca_prazo",
  "config_busca_prazo_texto",
  "config_busca_a_partir",
  "tipo_prazo",
  "requisicao_pagamento",
  "requisicao_pagamento_cliente",
  "requisicao_pagamento_etapa2",
  "requisicao_pagamento_etapa3",
  "status_requisicao_pagamento",
  "tipos_requisicao_pagamento",
];

it("instala os catálogos globais e os registros com escritório e auditoria", async () => {
  const colunas = await dbTeste.execute<{
    table_name: string;
    column_name: string;
    data_type: string;
    is_nullable: string;
  }>(sql`
    select table_name, column_name, data_type, is_nullable
    from information_schema.columns where table_schema = 'public'
  `);
  for (const tabela of globais) {
    const nomes = colunas
      .filter((c) => c.table_name === tabela)
      .map((c) => c.column_name);
    expect(nomes, tabela).toContain("nome");
    expect(nomes, tabela).not.toContain("escritorio_id");
  }
  for (const tabela of locais) {
    const porNome = new Map(
      colunas
        .filter((c) => c.table_name === tabela)
        .map((c) => [c.column_name, c]),
    );
    expect(porNome.get("escritorio_id"), tabela).toMatchObject({
      data_type: "bigint",
      is_nullable: "NO",
    });
    expect(porNome.get("criado_em"), tabela).toMatchObject({
      data_type: "timestamp with time zone",
      is_nullable: "NO",
    });
    expect([...porNome.keys()], tabela).toEqual(
      expect.arrayContaining(["criado_por", "atualizado_em", "atualizado_por"]),
    );
  }
  expect(colunas.some((c) => c.table_name === "movimentacao")).toBe(false);
  for (const flag of [
    "oculta_cliente",
    "abertura_extrajudicial",
    "abertura_judicial",
    "padrao",
  ]) {
    expect(colunas).toContainEqual(
      expect.objectContaining({
        table_name: "publicacao_etapa",
        column_name: flag,
        data_type: "boolean",
      }),
    );
  }
});

it("04/RN-VIN-001 04/RN-VIN-004 04/RN-VIN-008: impede autovínculo, segundo principal e vínculo entre escritórios", async () => {
  const a = await criarEscritorio(dbTeste);
  const b = await criarEscritorio(dbTeste, { codigo: "processos-outro" });
  async function cadastrar(escritorioId: bigint, numeros: string[]) {
    const [tipo] = await dbTeste.execute<{ id: string }>(sql`
      insert into tipo_processo (escritorio_id, codigo, nome)
      values (${escritorioId}, 'JUDICIAL', 'Judicial') returning id
    `);
    const ids = [];
    for (const numero of numeros) {
      const [processo] = await dbTeste.execute<{ id: string }>(sql`
        insert into processo (escritorio_id, tipo_processo_id, numero_cnj_numero)
        values (${escritorioId}, ${tipo.id}, ${numero}) returning id
      `);
      ids.push(processo.id);
    }
    return ids;
  }
  const [principal, incidente, outroPrincipal] = await cadastrar(a.id, [
    "001",
    "002",
    "003",
  ]);
  const [estrangeiro] = await cadastrar(b.id, ["001"]);
  const vincular = (pai: string, filho: string) =>
    dbTeste.execute(sql`
    insert into processo_vinculo (escritorio_id, processo_principal_id, processo_incidente_id)
    values (${a.id}, ${pai}, ${filho})
  `);
  await vincular(principal, incidente);
  await expect(vincular(incidente, incidente)).rejects.toMatchObject({
    cause: { code: "23514" },
  });
  await expect(vincular(outroPrincipal, incidente)).rejects.toMatchObject({
    cause: { code: "23505" },
  });
  await expect(vincular(principal, estrangeiro)).rejects.toMatchObject({
    cause: { code: "23503" },
  });
});

it("usa chave de paginação decrescente, índice de número e tipos exatos de DEPRE e valores", async () => {
  const indices = await dbTeste.execute<{ indexdef: string }>(sql`
    select indexdef from pg_indexes where schemaname = 'public' and tablename = 'publicacao'
  `);
  const definicoes = indices.map(({ indexdef }) => indexdef);
  expect(definicoes).toEqual(
    expect.arrayContaining([
      expect.stringContaining(
        "(escritorio_id, data_disponibilizacao DESC NULLS LAST, id DESC",
      ),
      expect.stringContaining("(escritorio_id, numero_processo)"),
    ]),
  );
  const colunas = await dbTeste.execute<{
    column_name: string;
    data_type: string;
    numeric_precision: number | null;
    numeric_scale: number | null;
  }>(sql`
    select column_name, data_type, numeric_precision, numeric_scale
    from information_schema.columns where table_schema = 'public'
      and ((table_name = 'requisicao_pagamento_etapa2' and column_name like 'protocolo_depre_%')
        or (table_name = 'requisicao_pagamento_etapa3' and column_name in (
          'valor_bruto_depositado', 'valor_mle', 'saldo_bruto',
          'desconto_previdenciario', 'desconto_assistencial', 'desconto_irrf'
        ))
        or (table_name = 'requisicao_pagamento_cliente' and column_name = 'valor')
        or (table_name = 'processo' and column_name = 'valor_causa'))
  `);
  expect(colunas).toHaveLength(10);
  const porNome = new Map(colunas.map((c) => [c.column_name, c]));
  expect(porNome.get("protocolo_depre_numero")?.data_type).toBe("text");
  expect(porNome.get("protocolo_depre_data")?.data_type).toBe("date");
  for (const coluna of colunas.filter(
    (c) => !c.column_name.startsWith("protocolo_"),
  )) {
    expect(coluna).toMatchObject({
      data_type: "numeric",
      numeric_precision: 14,
      numeric_scale: 2,
    });
  }
});

it("vincula as origens de contas e partes contrárias no próprio escritório", async () => {
  const vinculos = await dbTeste.execute<{
    origem: string;
    destino: string;
    definicao: string;
  }>(sql`
    select conrelid::regclass::text as origem, confrelid::regclass::text as destino,
      pg_get_constraintdef(oid) as definicao
    from pg_constraint
    where contype = 'f' and conname in (
      'conta_processo_fk', 'conta_requisicao_fk', 'contraparte_processo_fk'
    )
  `);
  expect([...vinculos]).toHaveLength(3);
  expect([...vinculos]).toEqual(
    expect.arrayContaining([
      {
        origem: "conta",
        destino: "processo",
        definicao:
          "FOREIGN KEY (escritorio_id, processo_id) REFERENCES processo(escritorio_id, id)",
      },
      {
        origem: "conta",
        destino: "requisicao_pagamento",
        definicao:
          "FOREIGN KEY (escritorio_id, requisicao_pagamento_id) REFERENCES requisicao_pagamento(escritorio_id, id)",
      },
      {
        origem: "contraparte",
        destino: "processo",
        definicao:
          "FOREIGN KEY (escritorio_id, processo_id) REFERENCES processo(escritorio_id, id)",
      },
    ]),
  );
});
