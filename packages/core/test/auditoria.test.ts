import { eq } from "drizzle-orm";
import { auditoria } from "@curciol/db/schema";
import { expect, it } from "vitest";
import { criarEscritorio, garantirUsuarioTeste } from "../../db/test/fixtures";
import { dbTeste } from "../../db/test/setup";
import { registrarAuditoria } from "../src/auditoria";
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
