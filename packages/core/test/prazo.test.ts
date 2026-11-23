import {
  configBuscaAPartir,
  configBuscaPrazo,
  configBuscaPrazoTexto,
  publicacao,
  publicacaoMovimentacao,
  publicacaoSugestaoPrazo,
  tipoPrazo,
} from "@curciol/db/schema";
import { and, eq } from "drizzle-orm";
import { expect, it, vi } from "vitest";
import { criarEscritorio } from "../../db/test/fixtures.ts";
import { dbTeste } from "../../db/test/setup.ts";
import {
  calcularPrazoSugerido,
  confirmarPrazoSugerido,
  listarSugestoesPrazo,
  propagarPrazoParaTarefas,
  recalcularSugestoesDaPublicacao,
  salvarPrazoManual,
  type TarefasDaPublicacao,
} from "../src/processos/prazo.service.ts";

async function preparar(codigo: string) {
  const { id: escritorioId } = await criarEscritorio(dbTeste, { codigo });
  const ctx = {
    db: dbTeste,
    escritorioId: Number(escritorioId),
    agora: new Date("2026-11-21T11:00:00Z"),
    requestId: codigo,
  };
  const [item] = await dbTeste
    .insert(publicacao)
    .values({
      escritorioId,
      texto:
        "APRESENTAR defesa. Depois: apresentar defesa. Intimação em maiúsculas.",
      dataDisponibilizacao: "2026-11-13",
      dataEntrega: "2026-11-20",
    })
    .returning();
  const [util, corrido] = await dbTeste
    .insert(tipoPrazo)
    .values([
      { escritorioId, codigo: "UTIL", nome: "Útil" },
      { escritorioId, codigo: "CORRIDO", nome: "Corrido" },
    ])
    .returning();
  const [inicio] = await dbTeste
    .insert(configBuscaAPartir)
    .values({
      escritorioId,
      nome: "Contagem",
      addDias: 1,
    })
    .returning();
  const [defesa, outras] = await dbTeste
    .insert(configBuscaPrazo)
    .values([
      {
        escritorioId,
        titulo: "Defesa",
        tipoPrazoId: util.id,
        configBuscaAPartirId: inicio.id,
        prazo: 15,
        pont: 4,
      },
      {
        escritorioId,
        titulo: "Outras",
        tipoPrazoId: corrido.id,
        configBuscaAPartirId: inicio.id,
        prazo: 15,
        pont: 3,
      },
    ])
    .returning();
  await dbTeste.insert(configBuscaPrazoTexto).values([
    { escritorioId, configBuscaPrazoId: defesa.id, texto: "apresentar defesa" },
    { escritorioId, configBuscaPrazoId: outras.id, texto: "outras" },
    { escritorioId, configBuscaPrazoId: outras.id, texto: "DEFESA" },
    { escritorioId, configBuscaPrazoId: outras.id, texto: "intimacao" },
  ]);
  return { ctx, item, escritorioId, defesa, outras };
}

it.each([
  ["2026-11-13", "UTIL", 1, 15, "2026-12-04"],
  ["2026-11-13", "CORRIDO", 1, 15, "2026-11-28"],
  ["2026-11-13", "UTIL", 0, 0, "2026-11-16"],
  ["2026-11-13", "CORRIDO", 0, 0, "2026-11-14"],
  ["2026-11-13", "UTIL", 2, 1, "2026-11-17"],
] as const)(
  "04/RN-PRZ-002 04/RN-PRZ-006: %s %s, início %d e prazo %d vence em %s",
  (data, tipo, addDias, prazo, esperado) => {
    expect(calcularPrazoSugerido(data, { tipo, addDias, prazo })).toBe(
      esperado,
    );
  },
);

it("04/RN-PRZ-001 04/RN-PRZ-003 04/RN-PRZ-004 04/RN-PRZ-005: busca, ordena, destaca e confirma a primeira sugestão", async () => {
  const { ctx, item, escritorioId, defesa, outras } =
    await preparar("prazo-sugestoes");
  expect(await listarSugestoesPrazo(ctx, item.id)).toMatchObject({
    itens: [],
    mensagem: "Não há prazos sugeridos nessa publicação.",
  });
  await recalcularSugestoesDaPublicacao(ctx, item.id);
  const lista = await listarSugestoesPrazo(ctx, item.id);
  expect(lista.itens.map(({ regraId }) => regraId)).toEqual([
    defesa.id,
    outras.id,
  ]);
  expect(lista.itens[0].trechos.filter(({ destaque }) => destaque)).toEqual([
    { texto: "apresentar defesa", destaque: true },
    { texto: "apresentar defesa", destaque: true },
  ]);
  expect(lista.itens[0].data).toBe("2026-12-04");
  const primeira = lista.itens[0];
  const externo = await preparar("prazo-sugestoes-outro");
  await expect(
    confirmarPrazoSugerido(externo.ctx, item.id, primeira.id),
  ).rejects.toMatchObject({ status: 404 });
  await expect(
    confirmarPrazoSugerido(ctx, item.id, primeira.id),
  ).resolves.toMatchObject({
    id: item.id,
    prazo: "2026-12-04",
    dataEntrega: "2026-11-20",
  });
  const [regra] = await dbTeste
    .select()
    .from(configBuscaPrazo)
    .where(
      and(
        eq(configBuscaPrazo.escritorioId, escritorioId),
        eq(configBuscaPrazo.id, defesa.id),
      ),
    );
  expect(regra.pont).toBe(5);
  expect(
    await dbTeste
      .select()
      .from(publicacaoMovimentacao)
      .where(eq(publicacaoMovimentacao.escritorioId, escritorioId)),
  ).toMatchObject([{ publicacaoId: item.id, descricao: "Prazo adicionado." }]);
  await recalcularSugestoesDaPublicacao(ctx, item.id);
  expect(
    await dbTeste
      .select()
      .from(publicacaoSugestaoPrazo)
      .where(eq(publicacaoSugestaoPrazo.escritorioId, escritorioId)),
  ).toHaveLength(2);
});

it("04/RN-PRZ-010 04/RN-PRZ-011: protege prazos das tarefas e atualiza só após aceite", async () => {
  const { ctx, item, escritorioId } = await preparar("prazo-manual");
  const tarefas = {
    listar: vi.fn<TarefasDaPublicacao["listar"]>(async () => [
      { id: 15n, titulo: "Providência", prazo: "2026-11-30" },
      { id: 18n, titulo: "Outra providência", prazo: null },
    ]),
    atualizarPrazo: vi.fn<TarefasDaPublicacao["atualizarPrazo"]>(
      async () => {},
    ),
  } satisfies TarefasDaPublicacao;
  await expect(
    salvarPrazoManual(ctx, { id: item.id, tipo: "entrega", data: "" }, tarefas),
  ).rejects.toThrow("O campo Data de entrega é obrigatório.");
  await expect(
    salvarPrazoManual(ctx, { id: item.id, tipo: "prazo", data: "" }, tarefas),
  ).rejects.toThrow("O campo Prazo é obrigatório.");
  await expect(
    salvarPrazoManual(
      ctx,
      { id: item.id, tipo: "prazo", data: "2026-11-29" },
      tarefas,
    ),
  ).rejects.toThrow(/#15.*Providência.*30\/11\/2026/u);
  const salvo = await salvarPrazoManual(
    ctx,
    { id: item.id, tipo: "prazo", data: "2026-11-30" },
    tarefas,
  );
  expect(salvo.publicacao.prazo).toBe("2026-11-30");
  expect(salvo.tarefas.map(({ id }) => id)).toEqual([15n, 18n]);
  expect(tarefas.atualizarPrazo).not.toHaveBeenCalled();
  await expect(
    propagarPrazoParaTarefas(ctx, item.id, "2026-12-01", tarefas),
  ).rejects.toMatchObject({ status: 409 });
  await propagarPrazoParaTarefas(ctx, item.id, "2026-11-30", tarefas);
  expect(tarefas.atualizarPrazo).toHaveBeenCalledExactlyOnceWith(
    expect.anything(),
    escritorioId,
    item.id,
    [15n, 18n],
    "2026-11-30",
  );
  expect(
    (
      await salvarPrazoManual(
        ctx,
        { id: item.id, tipo: "entrega", data: "2026-11-25" },
        tarefas,
      )
    ).publicacao,
  ).toMatchObject({ prazo: "2026-11-30", dataEntrega: "2026-11-25" });
  expect(
    await dbTeste
      .select()
      .from(publicacaoMovimentacao)
      .where(eq(publicacaoMovimentacao.escritorioId, escritorioId)),
  ).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ descricao: "Data de entrega adicionada." }),
    ]),
  );
});
