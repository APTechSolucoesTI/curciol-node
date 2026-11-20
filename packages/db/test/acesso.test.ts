import { sql } from "drizzle-orm";
import { expect, it } from "vitest";
import {
  loginTentativa,
  logAcesso,
  sessao,
  tokenUsoUnico,
  usuario,
  usuarioEscritorio,
} from "../src/schema/acesso.ts";
import {
  auditoria,
  notificacao,
  preferenciaLista,
} from "../src/schema/plataforma.ts";
import { criarEscritorio, criarPessoa } from "./fixtures.ts";
import { dbTeste } from "./setup.ts";

const usuarioInicial = {
  nome: "Usuário de teste",
  login: "joao",
  email: "joao@example.test",
  senhaHash: "hash-de-fixture",
};

it("instala as onze tabelas do acesso no PostgreSQL", async () => {
  const linhas = await dbTeste.execute<{ table_name: string }>(sql`
    select table_name from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE'
  `);
  expect(linhas.map(({ table_name }) => table_name)).toEqual(
    expect.arrayContaining([
      "usuario",
      "usuario_escritorio",
      "grupo",
      "programa",
      "grupo_programa",
      "usuario_grupo",
      "usuario_programa",
      "sessao",
      "login_tentativa",
      "token_uso_unico",
      "log_acesso",
    ]),
  );
});

it("verifica o usuário nas novas gravações da plataforma", async () => {
  const escritorio = await criarEscritorio(dbTeste);
  const usuarioId = 999999n;
  await expect(
    dbTeste.insert(auditoria).values({
      escritorioId: escritorio.id,
      usuarioId,
      entidade: "teste",
      entidadeId: "1",
      acao: "criar",
        requestId: "pedir-teste",
    }),
  ).rejects.toMatchObject({ cause: { code: "23503" } });
  await expect(
    dbTeste.insert(notificacao).values({
      escritorioId: escritorio.id,
      usuarioId,
      titulo: "Teste",
      mensagem: "Teste",
    }),
  ).rejects.toMatchObject({ cause: { code: "23503" } });
  await expect(
    dbTeste.insert(preferenciaLista).values({
      usuarioId,
      listKey: "teste",
      config: {},
    }),
  ).rejects.toMatchObject({ cause: { code: "23503" } });
});

it("11/RN-ACE-013: login e e-mail são únicos sem distinguir maiúsculas", async () => {
  await dbTeste.insert(usuario).values(usuarioInicial);
  await expect(
    dbTeste.insert(usuario).values({
      ...usuarioInicial,
      login: "JOAO",
      email: "outro@example.test",
    }),
  ).rejects.toThrow();
  await expect(
    dbTeste.insert(usuario).values({
      ...usuarioInicial,
      login: "outro",
      email: "JOAO@EXAMPLE.TEST",
    }),
  ).rejects.toThrow();
  await dbTeste.insert(usuario).values([
    { ...usuarioInicial, login: "outro", email: null },
    { ...usuarioInicial, login: "sem-email", email: null },
  ]);
});

it("controla vínculos e registra tentativas e log de acesso", async () => {
  const unidade = await criarEscritorio(dbTeste);
  const [equipe] = await dbTeste
    .insert(usuario)
    .values(usuarioInicial)
    .returning();
  const vinculo = {
    usuarioId: equipe.id,
    escritorioId: unidade.id,
    padrao: true,
  };
  await dbTeste.insert(usuarioEscritorio).values(vinculo);
  await expect(
    dbTeste.insert(usuarioEscritorio).values(vinculo),
  ).rejects.toThrow();
  await expect(
    dbTeste
      .insert(usuarioEscritorio)
      .values({ ...vinculo, usuarioId: 999999n }),
  ).rejects.toThrow();
  await dbTeste
    .insert(loginTentativa)
    .values({ identificador: "joao", ip: "127.0.0.1", sucesso: false });
  await dbTeste
    .insert(logAcesso)
    .values({ ...vinculo, ip: "127.0.0.1", userAgent: "fixture" });
  expect(await dbTeste.select().from(loginTentativa)).toMatchObject([
    { sucesso: false, criadoEm: expect.any(Date) },
  ]);
  expect(await dbTeste.select().from(logAcesso)).toMatchObject([
    { escritorioId: unidade.id, loginEm: expect.any(Date), logoutEm: null },
  ]);
});

it("persiste somente hashes válidos na sessão e no registro de token", async () => {
  const unidade = await criarEscritorio(dbTeste);
  const titularPortal = await criarPessoa(dbTeste, unidade.id);
  const [equipe] = await dbTeste
    .insert(usuario)
    .values(usuarioInicial)
    .returning();
  const expiraEm = new Date("2099-01-01T00:00:00Z");
  const entrada = {
    usuarioId: equipe.id,
    expiraEm,
    tipo: "equipe" as const,
    ip: "127.0.0.1",
    userAgent: "fixture",
  };
  await expect(
    dbTeste.insert(sessao).values({ ...entrada, id: "token-bruto" }),
  ).rejects.toThrow();
  await dbTeste.insert(sessao).values({ ...entrada, id: "a".repeat(64) });
  await dbTeste.insert(sessao).values({
    id: "c".repeat(64),
    pessoaId: titularPortal.id,
    escritorioId: unidade.id,
    expiraEm,
    tipo: "portal",
    ip: "127.0.0.1",
    userAgent: "fixture",
  });
  await expect(
    dbTeste.insert(sessao).values({
      id: "d".repeat(64),
      pessoaId: titularPortal.id,
      expiraEm,
      tipo: "portal",
      ip: "127.0.0.1",
      userAgent: "fixture",
    }),
  ).rejects.toThrow();
  await expect(
    dbTeste.insert(tokenUsoUnico).values({
      hash: "token-bruto",
      finalidade: "redefinir_senha",
      usuarioId: equipe.id,
      expiraEm,
    }),
  ).rejects.toThrow();
  await dbTeste.insert(tokenUsoUnico).values({
    hash: "b".repeat(64),
    finalidade: "redefinir_senha",
    usuarioId: equipe.id,
    expiraEm,
  });
  expect(await dbTeste.select().from(tokenUsoUnico)).toMatchObject([
    { finalidade: "redefinir_senha", usadoEm: null },
  ]);
});
