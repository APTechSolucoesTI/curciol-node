import {
  apchatFila,
  grupo,
  notificacao,
  usuario,
  usuarioEscritorio,
  usuarioGrupo,
} from "@curciol/db/schema";
import { eq } from "drizzle-orm";
import { expect, it, vi } from "vitest";
import { criarEscritorio } from "../../db/test/fixtures.ts";
import { dbTeste } from "../../db/test/setup.ts";
import { executarFilaContatosApchat } from "../src/mensageria/apchat-fila.service.ts";

it("08/RN-CT-011: reprograma em dez minutos e avisa o Admin uma vez na 24ª falha", async () => {
  const { id: escritorioId } = await criarEscritorio(dbTeste);
  const [operador] = await dbTeste
    .insert(usuario)
    .values({ nome: "Admin", login: "admin-fila", senhaHash: "fixture" })
    .returning();
  const [admin] = await dbTeste
    .insert(grupo)
    .values({ codigo: "admin", nome: "Admin" })
    .returning();
  await dbTeste
    .insert(usuarioEscritorio)
    .values({ escritorioId, usuarioId: operador.id });
  await dbTeste
    .insert(usuarioGrupo)
    .values({ usuarioId: operador.id, grupoId: admin.id });
  const agora = new Date("2026-11-25T12:00:00Z");
  const [primeiro, ultimo] = await dbTeste
    .insert(apchatFila)
    .values([
      {
        escritorioId,
        motivo: "ENVIO",
        numero: "5519998765432",
        proximaTentativa: agora,
      },
      {
        escritorioId,
        motivo: "ENVIO",
        numero: "5519998999999",
        tentativas: 23,
        proximaTentativa: agora,
      },
    ])
    .returning();
  const falha = vi.fn(async () => {
    throw new Error("Provedor fictício indisponível");
  });
  await executarFilaContatosApchat(dbTeste, escritorioId, agora, falha);
  await executarFilaContatosApchat(dbTeste, escritorioId, agora, falha);
  expect(falha).toHaveBeenCalledTimes(2);
  const registros = await dbTeste
    .select()
    .from(apchatFila)
    .where(eq(apchatFila.escritorioId, escritorioId));
  expect(registros).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        id: primeiro.id,
        tentativas: 1,
        proximaTentativa: new Date("2026-11-25T12:10:00Z"),
      }),
      expect.objectContaining({
        id: ultimo.id,
        tentativas: 24,
        encerradoEm: agora,
      }),
    ]),
  );
  expect(await dbTeste.select().from(notificacao)).toMatchObject([
    { escritorioId, usuarioId: operador.id },
  ]);
});
