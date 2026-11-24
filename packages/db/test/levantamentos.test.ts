import { and, eq, sql } from "drizzle-orm";
import { expect, it } from "vitest";
import {
  parceriaLevantamento,
  parceriaLevantamentoParticipante,
} from "../src/schema/index.ts";
import { criarEscritorio, criarPessoa } from "./fixtures.ts";
import { dbTeste } from "./setup.ts";

it("07/RN-LEV-030: instala fichas, contas do cliente e repasses por escritório, com um levantamento por pagamento", async () => {
  const tabelas = [
    "levantamento_financeiro",
    "levantamento_financeiro_repasse",
    "levantamento_conta_cliente",
    "parceria_levantamento",
    "parceria_levantamento_participante",
    "repasse_colaborador",
  ];
  const linhas = await dbTeste.execute<{ tabela: string }>(sql`
    select table_name as tabela from information_schema.columns
    where table_schema = 'public' and column_name = 'escritorio_id' and is_nullable = 'NO'
  `);
  expect(linhas.map(({ tabela }) => tabela)).toEqual(
    expect.arrayContaining(tabelas),
  );
  const valores = await dbTeste.execute<{
    nome: string;
    precisao: number;
    escala: number;
  }>(sql`
    select column_name as nome, numeric_precision as precisao, numeric_scale as escala
    from information_schema.columns where table_schema = 'public'
    and table_name = 'levantamento_financeiro'
    and column_name in ('bruto_depositado','valor_mle','descontos','valor_levantado','u','v','w','z','aa','ac','ad')
  `);
  expect(valores).toHaveLength(11);
  for (const { precisao, escala } of valores)
    expect([precisao, escala]).toEqual([14, 2]);
  const restricoes = await dbTeste.execute<{ definicao: string }>(sql`
    select pg_get_constraintdef(oid) as definicao from pg_constraint
    where conrelid = 'levantamento_financeiro'::regclass and contype = 'u'
  `);
  expect(restricoes.map(({ definicao }) => definicao)).toContain(
    "UNIQUE (escritorio_id, requisicao_pagamento_etapa3_id)",
  );
});

it("07/RN-LEV-011 07/RN-LEV-015: exige um participante marcado para receber o resíduo ao concluir a transação", async () => {
  const { id: escritorioId } = await criarEscritorio(dbTeste);
  const a = await criarPessoa(dbTeste, escritorioId, {
    nome: "Participante A",
  });
  const b = await criarPessoa(dbTeste, escritorioId, {
    nome: "Participante B",
  });
  await expect(
    dbTeste
      .insert(parceriaLevantamento)
      .values({ escritorioId, nome: "Sem participante" }),
  ).rejects.toMatchObject({
    cause: { code: "23514", constraint_name: "parceria_exige_residuo" },
  });
  const parceria = await dbTeste.transaction(async (tx) => {
    const [parceria] = await tx
      .insert(parceriaLevantamento)
      .values({ escritorioId, nome: "Válida" })
      .returning();
    await tx.insert(parceriaLevantamentoParticipante).values([
      {
        escritorioId,
        parceriaLevantamentoId: parceria.id,
        pessoaId: a.id,
        percentual: "0.6",
        recebeResiduo: true,
      },
      {
        escritorioId,
        parceriaLevantamentoId: parceria.id,
        pessoaId: b.id,
        percentual: "0.4",
      },
    ]);
    return parceria;
  });
  const escopo = and(
    eq(parceriaLevantamentoParticipante.escritorioId, escritorioId),
    eq(parceriaLevantamentoParticipante.parceriaLevantamentoId, parceria.id),
  );
  await expect(
    dbTeste
      .update(parceriaLevantamentoParticipante)
      .set({ recebeResiduo: false })
      .where(escopo),
  ).rejects.toMatchObject({
    cause: { code: "23514", constraint_name: "parceria_exige_residuo" },
  });
  await dbTeste.transaction(async (tx) => {
    await tx
      .update(parceriaLevantamentoParticipante)
      .set({ recebeResiduo: false })
      .where(and(escopo, eq(parceriaLevantamentoParticipante.pessoaId, a.id)));
    await tx
      .update(parceriaLevantamentoParticipante)
      .set({ recebeResiduo: true })
      .where(and(escopo, eq(parceriaLevantamentoParticipante.pessoaId, b.id)));
  });
  const marcados = await dbTeste
    .select({ pessoaId: parceriaLevantamentoParticipante.pessoaId })
    .from(parceriaLevantamentoParticipante)
    .where(
      and(escopo, eq(parceriaLevantamentoParticipante.recebeResiduo, true)),
    );
  expect(marcados).toEqual([{ pessoaId: b.id }]);
});
