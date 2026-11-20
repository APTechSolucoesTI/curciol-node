import { hashSenha } from "@curciol/core/acesso";
import {
  grupo,
  usuario,
  usuarioEscritorio,
  usuarioGrupo,
} from "@curciol/db/schema";
import { afterEach, expect, it, vi } from "vitest";
import { criarEscritorio } from "../../../packages/db/test/fixtures.ts";
import { dbTeste } from "../../../packages/db/test/setup.ts";
import { criarAcessoApi } from "../src/lib/api/acesso";
import { criarResolvedorSessao } from "../src/lib/api/sessao";

afterEach(() => vi.unstubAllEnvs());
const origem = "http://localhost";

function post(
  corpo: unknown,
  cookies: string[] = [],
  csrf?: string,
  host = origem,
) {
  return new Request(origem + "/api/acesso", {
    method: "POST",
    headers: {
      origin: host,
      "content-type": "application/json",
      cookie: cookies.join("; "),
      ...(csrf ? { "x-csrf-token": csrf } : {}),
    },
    body: JSON.stringify(corpo),
  });
}

it("11/RN-ACE-010: recuperação responde igual para e-mail válido e inexistente e protege a origem", async () => {
  vi.stubEnv("APP_URL", origem);
  vi.stubEnv("APP_ENCRYPTION_KEY", "22".repeat(32));
  const office = await criarEscritorio(dbTeste);
  const [conta] = await dbTeste
    .insert(usuario)
    .values({
      nome: "Equipe",
      login: "equipe",
      email: "equipe@example.test",
      senhaHash: "fixture",
    })
    .returning();
  await dbTeste
    .insert(usuarioEscritorio)
    .values({ usuarioId: conta.id, escritorioId: office.id });
  const api = criarAcessoApi(() => dbTeste);
  const validado = await api.solicitarRedefinicao(
    post({ identificador: "equipe@example.test" }),
  );
  const inexistente = await api.solicitarRedefinicao(
    post({ identificador: "desconhecido@example.test" }),
  );
  expect(validado.status).toBe(202);
  expect(inexistente.status).toBe(202);
  expect(await validado.json()).toEqual(await inexistente.json());
  expect(
    (
      await api.solicitarRedefinicao(
        post(
          { identificador: "equipe" },
          [],
          undefined,
          "https://outro.example.test",
        ),
      )
    ).status,
  ).toBe(403);
  expect(
    (
      await api.redefinirSenha(
        post({ token: "inválido", senha: "uma senha de teste nova" }),
      )
    ).status,
  ).toBe(410);
});

it("token do primeiro TOTP é restrito, exige CSRF e recusa código incorreto", async () => {
  vi.stubEnv("APP_URL", origem);
  vi.stubEnv("APP_ENCRYPTION_KEY", "22".repeat(32));
  const office = await criarEscritorio(dbTeste);
  const senha = "senha para conta financeira";
  const [conta] = await dbTeste
    .insert(usuario)
    .values({
      nome: "Financeiro",
      login: "financeiro",
      senhaHash: await hashSenha(senha),
    })
    .returning();
  const [perfil] = await dbTeste
    .insert(grupo)
    .values({ nome: "Financeiro", codigo: "financeiro" })
    .returning();
  await dbTeste
    .insert(usuarioGrupo)
    .values({ usuarioId: conta.id, grupoId: perfil.id });
  await dbTeste
    .insert(usuarioEscritorio)
    .values({ usuarioId: conta.id, escritorioId: office.id });

  const api = criarAcessoApi(() => dbTeste);
  const resolver = criarResolvedorSessao(() => dbTeste);
  const login = await api.entrar(post({ login: "financeiro", senha }));
  const corpo = await login.json();
  expect(corpo).toEqual({
    exige2fa: true,
    configurar2fa: true,
    escritorios: [],
  });
  const cookies = login.headers
    .getSetCookie()
    .map((valor) => valor.split(";")[0]);
  const acessoTotp = login.headers
    .getSetCookie()
    .find((valor) => valor.startsWith("curciol_totp="));
  expect(acessoTotp).toMatch(/HttpOnly/);
  const csrf = cookies
    .find((item) => item.startsWith("curciol_csrf="))!
    .split("=")[1];
  expect(await resolver(post({}, cookies, csrf))).toBeNull();
  expect((await api.totpIniciar(post({}))).status).toBe(401);
  expect((await api.totpIniciar(post({}, cookies))).status).toBe(403);
  const inicio = await api.totpIniciar(post({}, cookies, csrf));
  expect(inicio.status).toBe(200);
  expect((await inicio.json()).uri).toMatch(/^otpauth:\/\/totp\//);
  expect(
    (await api.totpConfirmar(post({ codigo: "000000" }, cookies, csrf))).status,
  ).toBe(401);
});
