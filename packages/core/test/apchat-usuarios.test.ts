import { apchatUsuario, usuario, usuarioEscritorio } from "@curciol/db/schema";
import { ApchatBancoFake } from "@curciol/integrations/apchat";
import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { criarEscritorio } from "../../db/test/fixtures.ts";
import { dbTeste } from "../../db/test/setup.ts";
import {
  ligarAtendenteApchat,
  ligarAutomaticamenteApchat,
  lerVinculoApchat,
} from "../src/mensageria/apchat-usuarios.service.ts";

it("08/RN-US-001: liga por e-mail ou nome único e respeita vínculos manuais e por servidor", async () => {
  const { id: escritorioId } = await criarEscritorio(dbTeste);
  const outro = await criarEscritorio(dbTeste, { codigo: "apchat-outro" });
  const nomes = [
    "Maria Silva",
    "João Chaves",
    "Ana Souza",
    "Ana Lima",
    "Nome Bloqueado",
    "Fora do Escritório",
    "Sandra Dias",
  ];
  const pessoas = await dbTeste
    .insert(usuario)
    .values(
      nomes.map((nome, i) => ({
        nome,
        email: "usuario" + i + "@example.test",
        login: "usuario" + i,
        senhaHash: "fixture",
      })),
    )
    .returning();
  await dbTeste.insert(usuarioEscritorio).values(
    pessoas.map(({ id: usuarioId }, i) => ({
      escritorioId: i === 5 ? outro.id : escritorioId,
      usuarioId,
    })),
  );
  await dbTeste.insert(apchatUsuario).values([
    {
      escritorioId,
      usuarioId: pessoas[4].id,
      apchatServidor: "chat.example.test",
    },
    {
      escritorioId,
      usuarioId: pessoas[6].id,
      apchatServidor: "outro.example.test",
      apchatUsuarioId: 99n,
    },
  ]);
  const banco = new ApchatBancoFake();
  banco.programar("atendentes", [
    {
      id: 10,
      name: "Nome diferente",
      email: "USUARIO0@EXAMPLE.TEST",
      inactive: false,
    },
    { id: 11, name: " JOAO   CHAVES ", inactive: false },
    { id: 12, name: "Ana", inactive: false },
    { id: 13, name: "Nome Bloqueado", inactive: false },
    { id: 14, name: "Fora do Escritório", inactive: false },
    { id: 15, name: "Sandra", inactive: false },
    { id: 16, name: "Ana Souza", inactive: true },
  ]);
  const host = "chat.example.test";
  expect(
    await lerVinculoApchat(dbTeste, escritorioId, pessoas[6].id, host),
  ).toMatchObject({ apchatUsuarioId: null });
  expect(
    await ligarAutomaticamenteApchat(dbTeste, escritorioId, host, banco),
  ).toBe(3);
  expect(
    await ligarAutomaticamenteApchat(dbTeste, escritorioId, host, banco),
  ).toBe(0);
  const atuais = await dbTeste
    .select()
    .from(apchatUsuario)
    .where(eq(apchatUsuario.escritorioId, escritorioId));
  expect(
    atuais.map(({ usuarioId, apchatUsuarioId }) => [
      usuarioId,
      apchatUsuarioId,
    ]),
  ).toEqual(
    expect.arrayContaining([
      [pessoas[0].id, 10n],
      [pessoas[1].id, 11n],
      [pessoas[4].id, null],
      [pessoas[6].id, 15n],
    ]),
  );
  const ctx = {
    db: dbTeste,
    escritorioId: Number(escritorioId),
    agora: new Date(),
    requestId: "apchat-usuarios",
    usuario: {
      id: Number(pessoas[0].id),
      nome: pessoas[0].nome,
      isAdmin: true,
      isSocio: false,
    },
    permissoes: new Set<string>(),
  };
  await expect(
    ligarAtendenteApchat(ctx, host, pessoas[2].id, 10, banco),
  ).rejects.toMatchObject({ status: 409 });
  await expect(
    ligarAtendenteApchat(ctx, host, pessoas[5].id, 12, banco),
  ).rejects.toMatchObject({ status: 404 });
  await expect(
    ligarAtendenteApchat(
      { ...ctx, usuario: { ...ctx.usuario, isAdmin: false } },
      host,
      pessoas[2].id,
      12,
      banco,
    ),
  ).rejects.toMatchObject({ status: 403 });
});
