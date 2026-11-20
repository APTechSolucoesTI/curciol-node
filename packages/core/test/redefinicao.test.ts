import { createHash } from "node:crypto";
import {
  mensagemSaida,
  sessao,
  tokenUsoUnico,
  usuario,
  usuarioEscritorio,
  usuarioGrupo,
  grupo,
} from "@curciol/db/schema";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { generate } from "otplib";
import { criarEscritorio } from "../../db/test/fixtures.ts";
import { dbTeste } from "../../db/test/setup.ts";
import { hashSenha } from "../src/acesso/senha.service.ts";
import { login } from "../src/acesso/login.service.ts";
import { resolverSessaoEquipe } from "../src/acesso/sessao.service.ts";
import { confirmarTotp, iniciarTotp } from "../src/acesso/totp.service.ts";
import {
  redefinirSenha,
  solicitarRedefinicao,
} from "../src/acesso/redefinicao.service.ts";
import { despacharMensagens } from "../src/mensageria/outbox.ts";

const senha = "senha de teste comprida";
const nova = "nova senha com confiança";
const entrada = { login: "operador", senha, ip: "127.0.0.1", ua: "Fixture" };

beforeEach(() => {
  vi.stubEnv("APP_ENCRYPTION_KEY", "08".repeat(32));
  vi.stubEnv("APP_ENV", "homologacao");
  vi.stubEnv("DESTINOS_TESTE", "operador@example.test");
  vi.stubEnv("APP_URL", "https://curciol.example.test");
});
afterEach(() => vi.unstubAllEnvs());

async function preparar() {
  const office = await criarEscritorio(dbTeste);
  const [conta] = await dbTeste
    .insert(usuario)
    .values({
      nome: "Operador",
      login: entrada.login,
      email: "operador@example.test",
      senhaHash: await hashSenha(senha),
    })
    .returning();
  await dbTeste
    .insert(usuarioEscritorio)
    .values({ usuarioId: conta.id, escritorioId: office.id, padrao: true });
  return conta;
}

async function lerLinkEnfileirado() {
  const email = vi.fn(
    async (_entrada: { payload: Record<string, unknown> }) => {},
  );
  await despacharMensagens({
    db: dbTeste,
    email,
    agora: new Date(Date.now() + 3000),
  });
  expect(email).toHaveBeenCalledTimes(1);
  const payload = email.mock.calls[0][0].payload;
  const url = new URL(String(payload.link));
  expect(url.origin).toBe("https://curciol.example.test");
  return url.pathname.split("/").pop()!;
}

it("13/RN-SEG-010: redefine uma única vez mesmo em paralelo e revoga sessões", async () => {
  await preparar();
  const anterior = (await login(dbTeste, entrada)).sessaoToken!;
  const resposta = await solicitarRedefinicao(
    dbTeste,
    " Operador@Example.Test ",
  );
  expect(await solicitarRedefinicao(dbTeste, "desconhecido")).toEqual(resposta);
  const token = await lerLinkEnfileirado();
  const [registro] = await dbTeste.select().from(tokenUsoUnico);
  expect(registro.hash).toBe(createHash("sha256").update(token).digest("hex"));
  expect(
    JSON.stringify(
      await dbTeste
        .select({ payload: mensagemSaida.payload })
        .from(mensagemSaida),
    ),
  ).not.toContain(token);
  const tentativas = await Promise.allSettled([
    redefinirSenha(dbTeste, token, nova),
    redefinirSenha(dbTeste, token, nova),
  ]);
  expect(tentativas.filter((x) => x.status === "fulfilled")).toHaveLength(1);
  expect(tentativas.find((x) => x.status === "rejected")).toMatchObject({
    reason: { status: 410 },
  });
  expect(await resolverSessaoEquipe(dbTeste, anterior)).toBeNull();
  await expect(login(dbTeste, entrada)).rejects.toMatchObject({ status: 401 });
  expect(await login(dbTeste, { ...entrada, senha: nova })).toHaveProperty(
    "sessaoToken",
  );
});

it("13/RN-SEG-010: o token expira exatamente em uma hora", async () => {
  await preparar();
  const agora = new Date();
  await solicitarRedefinicao(dbTeste, entrada.login, agora);
  const token = await lerLinkEnfileirado();
  const [registro] = await dbTeste.select().from(tokenUsoUnico);
  expect(registro.expiraEm.getTime() - agora.getTime()).toBe(3600000);
  await expect(
    redefinirSenha(dbTeste, token, nova, registro.expiraEm),
  ).rejects.toMatchObject({ status: 410 });
});

it("permite TOTP opcional com sessão, rejeita código errado e guarda o segredo cifrado", async () => {
  const conta = await preparar();
  const agora = new Date();
  const { sessaoToken } = await login(dbTeste, entrada, agora);
  const resolvida = (await resolverSessaoEquipe(dbTeste, sessaoToken!, agora))!;
  const contexto = { ...resolvida, agora, requestId: "fixture-totp" };
  const uri = await iniciarTotp(contexto);
  const secret = new URL(uri).searchParams.get("secret")!;
  const code = await generate({
    secret,
    epoch: Math.floor(agora.getTime() / 1000),
  });
  await expect(
    confirmarTotp(contexto, code === "000000" ? "111111" : "000000"),
  ).rejects.toMatchObject({ status: 401 });
  await confirmarTotp(contexto, code);
  const [atual] = await dbTeste
    .select()
    .from(usuario)
    .where(eq(usuario.id, conta.id));
  expect(atual.totpAtivo).toBe(true);
  expect(atual.totpSegredoCifrado!.includes(Buffer.from(secret))).toBe(false);
  expect(await resolverSessaoEquipe(dbTeste, sessaoToken!, agora)).toBeNull();
  await expect(iniciarTotp(contexto)).rejects.toMatchObject({ status: 409 });
});

it("configuração inicial do Admin só autoriza TOTP e é consumida após confirmar", async () => {
  const conta = await preparar();
  const [admin] = await dbTeste
    .insert(grupo)
    .values({ codigo: "admin", nome: "Admin" })
    .returning();
  await dbTeste
    .insert(usuarioGrupo)
    .values({ usuarioId: conta.id, grupoId: admin.id });
  const agora = new Date();
  const resultado = await login(dbTeste, entrada, agora);
  expect(resultado).toMatchObject({ configurar2fa: true, exige2fa: true });
  const token = resultado.configuracaoTotpToken!;
  expect(await resolverSessaoEquipe(dbTeste, token, agora)).toBeNull();
  expect(await dbTeste.select().from(sessao)).toHaveLength(0);
  const restrito = { db: dbTeste, token, agora };
  const secret = new URL(await iniciarTotp(restrito)).searchParams.get(
    "secret",
  )!;
  const code = await generate({
    secret,
    epoch: Math.floor(agora.getTime() / 1000),
  });
  await confirmarTotp(restrito, code);
  await expect(iniciarTotp(restrito)).rejects.toMatchObject({ status: 401 });
  const proximo = new Date(agora.getTime() + 60000);
  const novoCodigo = await generate({
    secret,
    epoch: Math.floor(proximo.getTime() / 1000),
  });
  expect(
    await login(dbTeste, { ...entrada, totp: novoCodigo }, proximo),
  ).toHaveProperty("sessaoToken");
});
