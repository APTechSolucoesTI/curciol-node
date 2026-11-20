import {
  contaCaixa,
  grupo,
  notificacao,
  usuarioEscritorio,
  usuarioGrupo,
} from "@curciol/db/schema";
import { and, eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { fixture } from "../../../packages/core/test/financeiro-fixtures.ts";
import { dbTeste } from "../../../packages/db/test/setup.ts";
import { criarAgendador } from "../src/agendador.ts";
import { jobConferirSaldos } from "../src/jobs/conferir-saldos.ts";

it("13/RN-PERF-004: alerta os administradores do escritório com divergência", async () => {
  const a = await fixture("job-saldo-divergente");
  const b = await fixture("job-saldo-correto");
  const [admin] = await dbTeste
    .insert(grupo)
    .values({ codigo: "admin", nome: "Admin" })
    .returning();
  await dbTeste
    .insert(usuarioGrupo)
    .values({ grupoId: admin.id, usuarioId: 1n });
  await dbTeste.insert(usuarioEscritorio).values([
    { escritorioId: a.escritorioId, usuarioId: 1n },
    { escritorioId: b.escritorioId, usuarioId: 1n },
  ]);
  await dbTeste
    .update(contaCaixa)
    .set({ saldo: "0.01" })
    .where(
      and(
        eq(contaCaixa.escritorioId, a.escritorioId),
        eq(contaCaixa.id, a.principal.id),
      ),
    );
  expect(
    await criarAgendador({ db: dbTeste }).executarJob(jobConferirSaldos),
  ).toBe("ok");
  const avisos = await dbTeste
    .select()
    .from(notificacao)
    .where(eq(notificacao.escritorioId, a.escritorioId));
  expect(avisos).toMatchObject([
    { titulo: "Divergência no saldo de caixa", usuarioId: 1n },
  ]);
  expect(
    await dbTeste
      .select()
      .from(notificacao)
      .where(eq(notificacao.escritorioId, b.escritorioId)),
  ).toEqual([]);
});
