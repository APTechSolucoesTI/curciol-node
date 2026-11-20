import { createHash } from "node:crypto";
import {
  escritorio,
  grupo,
  logAcesso,
  loginTentativa,
  sessao,
  usuario,
  usuarioEscritorio,
  usuarioGrupo,
} from "@curciol/db/schema";
import { and, eq } from "drizzle-orm";
import { afterEach, expect, it, vi } from "vitest";
import { criarEscritorio } from "../../db/test/fixtures.ts";
import { dbTeste } from "../../db/test/setup.ts";
import { cifrar } from "../src/cripto.ts";
import { login } from "../src/acesso/login.service.ts";
import {
  hashSenha,
  trocarSenha,
  validarNovaSenha,
} from "../src/acesso/senha.service.ts";
import {
  escolherEscritorio,
  logout,
  resolverSessaoEquipe,
  trocarEscritorio,
} from "../src/acesso/sessao.service.ts";

const senha = "senha longa de fixture";
const agora = new Date("2026-10-01T10:00:00Z");
const entrada = { login: " Operador ", senha, ip: "127.0.0.1", ua: "Teste" };
const horas = (horas: number) => new Date(agora.getTime() + horas * 3600000);
const hash = (token: string) =>
  createHash("sha256").update(token).digest("hex");
const entrar = (dados = entrada) => login(dbTeste, dados, agora);

it("13/RN-SEG-007: senha nova exige 12 caracteres e recusa senhas comuns", () => {
  expect(() => validarNovaSenha("abcde123456")).toThrow("12 caracteres");
  expect(() => validarNovaSenha("password1234")).toThrow("menos comum");
  expect(() => validarNovaSenha("Café com pão")).not.toThrow();
});

afterEach(() => vi.unstubAllEnvs());

async function preparar(dados?: Partial<typeof usuario.$inferInsert>) {
  const office = await criarEscritorio(dbTeste);
  const [pessoa] = await dbTeste
    .insert(usuario)
    .values({
      nome: "Operador de teste",
      login: "operador",
      senhaHash: dados?.senhaHash ?? (await hashSenha(senha)),
      ...dados,
    })
    .returning();
  await dbTeste
    .insert(usuarioEscritorio)
    .values({ escritorioId: office.id, usuarioId: pessoa.id });
  return { office, pessoa };
}

it("11/RN-ACE-001: credenciais válidas entram e falhas têm mensagem genérica", async () => {
  const { office, pessoa } = await preparar();
  for (const login of ["operador", "ausente"])
    await expect(
      entrar({ ...entrada, login, senha: "incorreta" }),
    ).rejects.toMatchObject({
      status: 401,
      message: "Usuário ou senha inválidos",
    });
  const resultado = await entrar();
  expect(resultado.escritorios).toEqual([
    { id: Number(office.id), nome: office.nome },
  ]);
  expect(
    await resolverSessaoEquipe(dbTeste, resultado.sessaoToken!, agora),
  ).toMatchObject({ escritorioId: Number(office.id) });
  await dbTeste
    .update(usuario)
    .set({ ativo: false })
    .where(eq(usuario.id, pessoa.id));
  await expect(entrar()).rejects.toMatchObject({
    status: 401,
    message: "Usuário ou senha inválidos",
  });
});

it("13/RN-SEG-008 e 11/RN-ACE-004: aplica limites exatos por identificador e IP", async () => {
  await preparar();
  for (let tentativa = 0; tentativa < 10; tentativa++)
    await expect(
      entrar({ ...entrada, senha: "incorreta" }),
    ).rejects.toMatchObject({ status: 401 });
  await expect(entrar()).rejects.toMatchObject({ status: 401 });
  expect(
    await login(dbTeste, entrada, new Date(agora.getTime() + 15 * 60000)),
  ).toHaveProperty("sessaoToken");
  await dbTeste.insert(loginTentativa).values(
    Array.from({ length: 100 }, (_, i) => ({
      identificador: "outro-" + i,
      ip: "192.0.2.1",
      sucesso: false,
      criadoEm: agora,
    })),
  );
  await expect(entrar({ ...entrada, ip: "192.0.2.1" })).rejects.toMatchObject({
    status: 401,
  });
});

it("11/RN-ACE-002: login PHP bcrypt válido é regravado como Argon2id", async () => {
  const { hashSync } = await import("bcryptjs");
  const { pessoa } = await preparar({
    senhaAlgoritmo: "bcrypt_legado",
    senhaHash: hashSync(senha, 4).replace("$2b$", "$2y$"),
  });
  await entrar();
  const [atual] = await dbTeste
    .select()
    .from(usuario)
    .where(eq(usuario.id, pessoa.id));
  expect(atual.senhaAlgoritmo).toBe("argon2id");
  expect(atual.senhaHash).toMatch(/^\$argon2id\$/);
  await entrar();
});

it("13/RN-SEG-007 e 11/RN-ACE-003: MD5 é marcado para redefinição sem autorizar o login", async () => {
  const { pessoa } = await preparar({
    senhaAlgoritmo: "md5_legado",
    senhaHash: createHash("md5").update(senha).digest("hex"),
  });
  await expect(entrar()).rejects.toMatchObject({ status: 401 });
  const [atual] = await dbTeste
    .select()
    .from(usuario)
    .where(eq(usuario.id, pessoa.id));
  expect(atual.precisaRedefinir).toBe(true);
});

it("11/RN-ACE-006: seleção e troca validam vínculo e atividade e renovam o token", async () => {
  const { office, pessoa } = await preparar();
  const unidade = await criarEscritorio(dbTeste, { codigo: "unidade-b" });
  const outro = await criarEscritorio(dbTeste, { codigo: "externo" });
  await dbTeste
    .insert(usuarioEscritorio)
    .values({ escritorioId: unidade.id, usuarioId: pessoa.id });
  const { sessaoToken, escritorios } = await entrar();
  expect(escritorios).toHaveLength(2);
  expect(await resolverSessaoEquipe(dbTeste, sessaoToken!, agora)).toBeNull();
  await expect(
    escolherEscritorio({ db: dbTeste, token: sessaoToken!, agora }, outro.id),
  ).rejects.toMatchObject({ status: 403 });
  const selecionada = await escolherEscritorio(
    { db: dbTeste, token: sessaoToken!, agora },
    office.id,
  );
  expect(selecionada).not.toBe(sessaoToken);
  expect(await resolverSessaoEquipe(dbTeste, sessaoToken!, agora)).toBeNull();
  const contexto = (await resolverSessaoEquipe(dbTeste, selecionada, agora))!;
  const trocada = await trocarEscritorio(
    { ...contexto, token: selecionada, agora },
    unidade.id,
  );
  expect(await resolverSessaoEquipe(dbTeste, selecionada, agora)).toBeNull();
  expect(await resolverSessaoEquipe(dbTeste, trocada, agora)).toMatchObject({
    escritorioId: Number(unidade.id),
  });
  await dbTeste
    .update(escritorio)
    .set({ excluidoEm: agora })
    .where(eq(escritorio.id, unidade.id));
  expect(await resolverSessaoEquipe(dbTeste, trocada, agora)).toBeNull();
});

it("13/RN-SEG-009, 11/RN-ACE-005 e 11/RN-ACE-009: sessões simultâneas, expiração, logout e troca de senha", async () => {
  const { pessoa } = await preparar();
  const [a, b, c] = await Promise.all([entrar(), entrar(), entrar()]);
  expect(new Set([a.sessaoToken, b.sessaoToken, c.sessaoToken]).size).toBe(3);
  expect(await dbTeste.select({ id: sessao.id }).from(sessao)).toContainEqual({
    id: hash(a.sessaoToken!),
  });
  expect(
    await resolverSessaoEquipe(dbTeste, a.sessaoToken!, horas(8)),
  ).toBeNull();
  expect(
    await resolverSessaoEquipe(dbTeste, b.sessaoToken!, horas(7)),
  ).not.toBeNull();
  expect(
    await resolverSessaoEquipe(dbTeste, b.sessaoToken!, horas(12)),
  ).toBeNull();
  await logout({ db: dbTeste, token: c.sessaoToken!, agora });
  expect(await resolverSessaoEquipe(dbTeste, c.sessaoToken!, agora)).toBeNull();
  const { sessaoToken } = await entrar();
  const contexto = (await resolverSessaoEquipe(dbTeste, sessaoToken!, agora))!;
  await trocarSenha(
    { ...contexto, requestId: "fixture", agora },
    { atual: senha, nova: "uma nova senha de fixture" },
  );
  expect(await resolverSessaoEquipe(dbTeste, sessaoToken!, agora)).toBeNull();
  expect(
    await dbTeste
      .select()
      .from(sessao)
      .where(and(eq(sessao.usuarioId, pessoa.id), eq(sessao.tipo, "equipe"))),
  ).toEqual(
    expect.arrayContaining([expect.objectContaining({ revogadaEm: agora })]),
  );
  expect(
    await dbTeste
      .select()
      .from(logAcesso)
      .where(eq(logAcesso.usuarioId, pessoa.id)),
  ).toEqual(
    expect.arrayContaining([expect.objectContaining({ logoutEm: agora })]),
  );
});

it("Admin com TOTP ativo precisa de código válido e rejeita reutilização", async () => {
  vi.stubEnv("APP_ENCRYPTION_KEY", "01".repeat(32));
  const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
  const { pessoa } = await preparar({
    totpAtivo: true,
    totpSegredoCifrado: cifrar(secret),
  });
  const [admin] = await dbTeste
    .insert(grupo)
    .values({ codigo: "admin", nome: "Admin" })
    .returning();
  await dbTeste
    .insert(usuarioGrupo)
    .values({ usuarioId: pessoa.id, grupoId: admin.id });
  expect(await entrar()).toEqual({ exige2fa: true, escritorios: [] });
  const { generate } = await import("otplib");
  const totp = await generate({ secret, epoch: agora.getTime() / 1000 });
  expect(await entrar({ ...entrada, totp } as typeof entrada)).toHaveProperty(
    "sessaoToken",
  );
  await expect(
    entrar({ ...entrada, totp } as typeof entrada),
  ).rejects.toMatchObject({ status: 401 });
});

it.each(["admin", "financeiro"])(
  "perfil %s exige 2FA antes de abrir sessão",
  async (codigo) => {
    vi.stubEnv("APP_ENCRYPTION_KEY", "01".repeat(32));
    const { pessoa } = await preparar();
    const [perfil] = await dbTeste
      .insert(grupo)
      .values({ nome: codigo, codigo })
      .returning();
    await dbTeste
      .insert(usuarioGrupo)
      .values({ usuarioId: pessoa.id, grupoId: perfil.id });
    expect(await entrar()).toMatchObject({
      exige2fa: true,
      configurar2fa: true,
      escritorios: [],
    });
    expect(await dbTeste.select().from(sessao)).toHaveLength(0);
  },
);
