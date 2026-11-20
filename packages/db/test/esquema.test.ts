import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  escritorioIntegracao,
  mensagemSaida,
} from "../src/schema/plataforma.ts";
import { criarEscritorio } from "./fixtures.ts";
import { dbTeste } from "./setup.ts";

describe("migrações da plataforma em PostgreSQL", () => {
  it("instala as oito tabelas e as colunas de escritório", async () => {
    const tabelas = await dbTeste.execute<{ table_name: string }>(sql`
      select table_name from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE'
    `);

    expect(tabelas.map(({ table_name }) => table_name)).toEqual(
      expect.arrayContaining([
        "escritorio",
        "escritorio_integracao",
        "auditoria",
        "arquivo",
        "notificacao",
        "job_execucao",
        "mensagem_saida",
        "preferencia_lista",
      ]),
    );

    const registro = await criarEscritorio(dbTeste);
    expect(registro.id).toEqual(expect.any(BigInt));
    expect(registro.apchatAbrirApp).toBe(false);
    expect(registro.cronAvisoWhatsapp).toBe("5519988790174");
  });

  it("13/RN-PERF-003: toda chave estrangeira tem índice de cobertura", async () => {
    const semIndice = await dbTeste.execute<{ constraint_name: string }>(sql`
      select c.conname as constraint_name
      from pg_constraint c
      join pg_class relation on relation.oid = c.conrelid
      join pg_namespace n on n.oid = relation.relnamespace
      where c.contype = 'f' and n.nspname = 'public'
        and not exists (
          select 1 from pg_index i
          where i.indrelid = c.conrelid and i.indisvalid and i.indisready
            and i.indpred is null and i.indnkeyatts >= cardinality(c.conkey)
            and array(
              select idx.attnum
              from unnest(i.indkey) with ordinality as idx(attnum, ord)
              where idx.ord <= cardinality(c.conkey)
              order by idx.attnum
            ) = array(select attnum from unnest(c.conkey) as attnum order by attnum)
        )
    `);
    expect([...semIndice]).toEqual([]);
  });

  it("mantém colunas de produção livres de double precision", async () => {
    const colunas = await dbTeste.execute(sql`
      select table_name, column_name from information_schema.columns
      where table_schema = 'public' and data_type = 'double precision'
    `);
    expect([...colunas]).toEqual([]);
  });

  it("13/RN-SEG-014: a coluna de segredo é binária e tokens legados não estão no escritório", async () => {
    const colunas = await dbTeste.execute<{
      column_name: string;
      data_type: string;
    }>(sql`
      select column_name, data_type from information_schema.columns
      where table_schema = 'public' and (
        (table_name = 'escritorio' and column_name in ('token_apchat', 'token_apmail', 'webhook_apchat_chave'))
        or (table_name = 'escritorio_integracao' and column_name = 'segredo_cifrado')
      )
    `);
    expect([...colunas]).toEqual([
      { column_name: "segredo_cifrado", data_type: "bytea" },
    ]);
  });

  it("a integração é única por tipo e por escritório", async () => {
    const a = await criarEscritorio(dbTeste);
    const b = await criarEscritorio(dbTeste, { codigo: "outro-teste" });
    const integracao = {
      escritorioId: a.id,
      tipo: "apchat" as const,
      config: {},
      segredoCifrado: Buffer.from([1, 2]),
    };
    await dbTeste.insert(escritorioIntegracao).values(integracao);
    await expect(
      dbTeste.insert(escritorioIntegracao).values(integracao),
    ).rejects.toThrow();
    await dbTeste
      .insert(escritorioIntegracao)
      .values({ ...integracao, escritorioId: b.id });
  });

  it("a fila de saída inicia pendente e com zero tentativas", async () => {
    const office = await criarEscritorio(dbTeste);
    const [nova] = await dbTeste
      .insert(mensagemSaida)
      .values({
        escritorioId: office.id,
        canal: "email",
        destino: "teste@example.test",
        payload: {},
      })
      .returning();
    expect(nova).toMatchObject({ status: "pendente", tentativas: 0 });
  });
});
