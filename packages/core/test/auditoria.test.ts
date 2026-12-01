import { eq } from "drizzle-orm";
import { auditoria, logAcesso, sessao } from "@curciol/db/schema";
import { expect, it } from "vitest";
import { criarEscritorio, garantirUsuarioTeste } from "../../db/test/fixtures";
import { dbTeste } from "../../db/test/setup";
import { expurgarLogs, registrarAuditoria } from "../src/auditoria";
import type { Contexto } from "../src/contexto";

async function contextoDeTeste(): Promise<Contexto> {
  await garantirUsuarioTeste(dbTeste, 2);
  const office = await criarEscritorio(dbTeste);
  return {
    db: dbTeste,
    usuario: { id: 2, nome: "Pessoa de teste", isAdmin: false, isSocio: false },
    escritorioId: Number(office.id),
    permissoes: new Set(),
    agora: new Date("2026-11-19T15:00:00Z"),
    requestId: "requisicao-de-teste",
  };
}

it("13/RN-ARQ-002: auditoria reverte com a transação de negócio", async () => {
  const ctx = await contextoDeTeste();
  await expect(
    dbTeste.transaction(async (tx) => {
      await registrarAuditoria(tx, ctx, {
        entidade: "contrato",
        entidadeId: 7n,
        acao: "alterar",
      });
      throw new Error("rollback esperado");
    }),
  ).rejects.toThrow("rollback esperado");
  const registros = await dbTeste
    .select()
    .from(auditoria)
    .where(eq(auditoria.escritorioId, BigInt(ctx.escritorioId)));
  expect(registros).toEqual([]);
});

it("grava usuário, escritório, rastreio e alterações com dados sensíveis redigidos", async () => {
  const ctx = await contextoDeTeste();
  await dbTeste.transaction((tx) =>
    registrarAuditoria(tx, ctx, {
      entidade: "contrato",
      entidadeId: 7n,
      acao: "alterar",
      antes: { etapa: "aberto", cpf: "12345678900" },
      depois: { etapa: "encerrado", id: 7n },
    }),
  );
  const [registro] = await dbTeste
    .select()
    .from(auditoria)
    .where(eq(auditoria.escritorioId, BigInt(ctx.escritorioId)));
  expect(registro).toMatchObject({
    usuarioId: 2n,
    entidadeId: "7",
    requestId: ctx.requestId,
    criadoEm: ctx.agora,
    antes: { etapa: "aberto", cpf: "[Redacted]" },
    depois: { etapa: "encerrado", id: "7" },
  });
});

it("13/RN-SEG-018: expurga acesso após 12 meses e auditoria após cinco anos sem remover sessões", async () => {
  const ctx = await contextoDeTeste();
  const outro = await criarEscritorio(dbTeste, { codigo: "outro-escritorio" });
  const agora = new Date("2026-11-19T15:00:00Z");
  const [expirado, limite] = await dbTeste
    .insert(logAcesso)
    .values([
      {
        escritorioId: BigInt(ctx.escritorioId),
        usuarioId: 2n,
        ip: "192.0.2.1",
        userAgent: "teste",
        loginEm: new Date("2025-11-19T14:59:59.999Z"),
      },
      {
        escritorioId: outro.id,
        usuarioId: 2n,
        ip: "192.0.2.2",
        userAgent: "teste",
        loginEm: new Date("2025-11-19T15:00:00Z"),
      },
    ])
    .returning({ id: logAcesso.id });
  await dbTeste.insert(sessao).values({
    id: "a".repeat(64),
    tipo: "equipe",
    escritorioId: BigInt(ctx.escritorioId),
    usuarioId: 2n,
    ip: "192.0.2.1",
    userAgent: "teste",
    logAcessoId: expirado.id,
    expiraEm: new Date("2026-11-19T16:00:00Z"),
  });
  await dbTeste.insert(auditoria).values([
    {
      escritorioId: BigInt(ctx.escritorioId),
      entidade: "conta",
      entidadeId: "7",
      acao: "alterar",
      requestId: "expirada",
      criadoEm: new Date("2021-11-19T14:59:59.999Z"),
    },
    {
      escritorioId: outro.id,
      entidade: "pessoa",
      entidadeId: "5",
      acao: "alterar",
      requestId: "no-limite",
      criadoEm: new Date("2021-11-19T15:00:00Z"),
    },
  ]);

  await expect(expurgarLogs(dbTeste, agora)).resolves.toEqual({
    acessos: 1,
    alteracoes: 1,
  });
  await expect(expurgarLogs(dbTeste, agora)).resolves.toEqual({
    acessos: 0,
    alteracoes: 0,
  });
  expect(await dbTeste.select({ id: logAcesso.id }).from(logAcesso)).toEqual([
    limite,
  ]);
  expect(
    await dbTeste.select({ requestId: auditoria.requestId }).from(auditoria),
  ).toEqual([{ requestId: "no-limite" }]);
  expect(
    await dbTeste.select({ logAcessoId: sessao.logAcessoId }).from(sessao),
  ).toEqual([{ logAcessoId: null }]);
});
