import { randomBytes } from "node:crypto";
import { hash as bcrypt } from "bcryptjs";
import {
  loginTentativa,
  mensagemSaida,
  pessoaRepresentantesLegais,
  portalAcesso,
  sessao,
  tokenUsoUnico,
  tipoPessoa,
} from "@curciol/db/schema";
import { and, desc, eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  criarCliente,
  criarEscritorio,
  criarPessoa,
  garantirUsuarioTeste,
} from "../../db/test/fixtures.ts";
import { dbTeste } from "../../db/test/setup.ts";
import { hashSenha } from "../src/acesso/senha.service.ts";
import { hashToken } from "../src/acesso/token.service.ts";
import type { Contexto } from "../src/contexto.ts";
import { decifrar } from "../src/cripto.ts";
import { salvarPessoa } from "../src/pessoas/pessoa.service.ts";
import {
  aceitarRepresentacaoPortal,
  definirSenhaPortal,
  enviarPrimeiroAcesso,
  loginPortal,
  logoutPortal,
  resolverSessaoPortal,
  solicitarRedefinicaoPortal,
} from "../src/portal/portal.service.ts";

const agora = new Date("2026-11-27T14:00:00Z");
const cpf = "52998224725";
const senha = "senha sintética para portal";
const navegador = { ip: "127.0.0.9", ua: "Fixture de autenticação" };
const depois = (minutos: number) =>
  new Date(agora.getTime() + minutos * 60_000);

beforeEach(() => {
  vi.stubEnv("APP_URL", "http://127.0.0.1:3102");
  vi.stubEnv("APP_ENCRYPTION_KEY", randomBytes(32).toString("hex"));
});
afterEach(() => vi.unstubAllEnvs());

async function preparar(codigo: string) {
  await garantirUsuarioTeste(dbTeste, 1);
  const { id: escritorioId } = await criarEscritorio(dbTeste, { codigo });
  const cliente = await criarCliente(dbTeste, escritorioId, {
    cpfCnpj: cpf,
    email: "portal@example.test",
  });
  const ctx: Contexto = {
    db: dbTeste,
    escritorioId: Number(escritorioId),
    agora,
    requestId: "portal-teste",
    usuario: { id: 1, nome: "Operador", isAdmin: false, isSocio: false },
    permissoes: new Set(["pessoas.clientes:enviar-acesso-portal"]),
  };
  const login = (documento = cpf, valor = senha, momento = agora) =>
    loginPortal(
      dbTeste,
      { ...navegador, escritorioId, documento, senha: valor },
      momento,
    );
  return { escritorioId, cliente, ctx, login };
}

async function linkEnfileirado(escritorioId: bigint, pessoaId: bigint) {
  const [saida] = await dbTeste
    .select()
    .from(mensagemSaida)
    .where(
      and(
        eq(mensagemSaida.escritorioId, escritorioId),
        eq(mensagemSaida.origemId, pessoaId),
      ),
    )
    .orderBy(desc(mensagemSaida.id))
    .limit(1);
  expect(saida.payloadCifrado).toBe(true);
  const payload = JSON.parse(
    decifrar(Buffer.from(String(saida.payload.conteudo), "base64")),
  ) as { texto: string };
  const link = new URL(
    payload.texto
      .split(/\s+/)
      .find((palavra) => palavra.startsWith("http://127.0.0.1:3102/"))!,
  );
  return { saida, link, token: link.pathname.split("/").at(-1)! };
}

it("11/RN-POR-001 11/RN-POR-002 11/RN-POR-003: emite primeiro acesso só para cliente com documento válido, sem enviar senha", async () => {
  const { ctx, escritorioId, cliente, login } =
    await preparar("portal-primeiro");
  const externo = await preparar("portal-outro");
  const terceiro = await criarPessoa(dbTeste, escritorioId, {
    cpfCnpj: "11144477735",
  });
  const invalido = await criarCliente(dbTeste, escritorioId, {
    cpfCnpj: "11111111111",
  });
  await expect(
    enviarPrimeiroAcesso(
      { ...ctx, permissoes: new Set() },
      { pessoaId: cliente.id },
    ),
  ).rejects.toMatchObject({ status: 403 });
  await expect(
    enviarPrimeiroAcesso(ctx, { pessoaId: terceiro.id }),
  ).rejects.toMatchObject({ status: 404 });
  await expect(
    enviarPrimeiroAcesso(ctx, { pessoaId: externo.cliente.id }),
  ).rejects.toMatchObject({ status: 404 });
  await expect(
    enviarPrimeiroAcesso(ctx, { pessoaId: invalido.id }),
  ).rejects.toMatchObject({ status: 422 });
  await enviarPrimeiroAcesso(ctx, { pessoaId: cliente.id });
  const [acesso] = await dbTeste
    .select()
    .from(portalAcesso)
    .where(eq(portalAcesso.escritorioId, escritorioId));
  expect(acesso).toMatchObject({
    pessoaId: cliente.id,
    login: cpf,
    senhaHash: null,
    senhaAlgoritmo: null,
  });
  const { saida, link, token } = await linkEnfileirado(
    escritorioId,
    cliente.id,
  );
  expect(saida).toMatchObject({ canal: "email", destino: cliente.email });
  expect(link.pathname).toBe("/portal/primeiro-acesso/" + token);
  const [registro] = await dbTeste
    .select()
    .from(tokenUsoUnico)
    .where(eq(tokenUsoUnico.hash, hashToken(token)));
  expect(registro).toMatchObject({
    finalidade: "primeiro_acesso",
    expiraEm: depois(72 * 60),
    usadoEm: null,
  });
  await expect(login()).rejects.toMatchObject({ status: 401 });
  await expect(
    definirSenhaPortal(dbTeste, { token, senha }, depois(72 * 60)),
  ).rejects.toMatchObject({ status: 410 });
  await expect(
    definirSenhaPortal(dbTeste, { token, senha: "curta" }, agora),
  ).rejects.toMatchObject({ status: 422 });
  await definirSenhaPortal(dbTeste, { token, senha }, agora);
  await expect(
    definirSenhaPortal(dbTeste, { token, senha }, agora),
  ).rejects.toMatchObject({ status: 410 });
  const [gravado] = await dbTeste
    .select()
    .from(portalAcesso)
    .where(eq(portalAcesso.escritorioId, escritorioId));
  expect(gravado.senhaHash).toMatch(/^\$argon2id\$/);
  const autenticado = await login("529.982.247-25");
  expect(autenticado.pessoaId).toBe(cliente.id);
  await expect(externo.login()).rejects.toMatchObject({ status: 401 });
  await salvarPessoa(
    { ...ctx, agora: depois(1) },
    {
      id: cliente.id,
      papel: "cliente",
      nome: cliente.nome,
      cpfCnpj: "123.456.789-09",
    },
  );
  await expect(
    resolverSessaoPortal(dbTeste, autenticado.token, depois(2)),
  ).resolves.toBeNull();
  await expect(login(cpf, senha, depois(2))).rejects.toMatchObject({
    status: 401,
  });
  await expect(
    login("123.456.789-09", senha, depois(2)),
  ).resolves.toMatchObject({ pessoaId: cliente.id });
});

it("11/RN-POR-004 13/RN-SEG-009: autentica hash legado e mantém sessão de portal com 30 min de inatividade", async () => {
  const { escritorioId, cliente, login } = await preparar("portal-login");
  await dbTeste.insert(portalAcesso).values({
    escritorioId,
    pessoaId: cliente.id,
    login: cpf,
    senhaHash: await bcrypt(senha, 4),
    senhaAlgoritmo: "bcrypt_legado",
  });
  const primeiro = await login();
  const segundo = await login();
  expect(primeiro.token).not.toBe(segundo.token);
  const [gravado] = await dbTeste
    .select()
    .from(portalAcesso)
    .where(eq(portalAcesso.escritorioId, escritorioId));
  expect(gravado).toMatchObject({
    senhaAlgoritmo: "argon2id",
    ultimoAcessoEm: agora,
  });
  const [registro] = await dbTeste
    .select()
    .from(sessao)
    .where(eq(sessao.id, hashToken(primeiro.token)));
  expect(registro).toMatchObject({
    tipo: "portal",
    pessoaId: cliente.id,
    escritorioId,
    usuarioId: null,
    expiraEm: depois(720),
  });
  await expect(
    resolverSessaoPortal(dbTeste, primeiro.token, depois(29)),
  ).resolves.toMatchObject({ pessoaId: cliente.id, escritorioId });
  await expect(
    resolverSessaoPortal(dbTeste, primeiro.token, depois(59)),
  ).resolves.toBeNull();
  await logoutPortal(dbTeste, segundo.token, depois(1));
  await expect(
    resolverSessaoPortal(dbTeste, segundo.token, depois(2)),
  ).resolves.toBeNull();
});

it("11/RN-POR-005 13/RN-SEG-008: bloqueia após 10 falhas por documento em 15 min e mantém o limite por IP", async () => {
  const { escritorioId, cliente, login } = await preparar("portal-limite");
  const outroCpf = "11144477735";
  const outro = await criarCliente(dbTeste, escritorioId, {
    cpfCnpj: outroCpf,
  });
  const hash = await hashSenha(senha);
  await dbTeste.insert(portalAcesso).values([
    {
      escritorioId,
      pessoaId: cliente.id,
      login: cpf,
      senhaHash: hash,
      senhaAlgoritmo: "argon2id",
    },
    {
      escritorioId,
      pessoaId: outro.id,
      login: outroCpf,
      senhaHash: hash,
      senhaAlgoritmo: "argon2id",
    },
  ]);
  for (let i = 0; i < 9; i++)
    await expect(login(cpf, "inválida")).rejects.toMatchObject({ status: 401 });
  await expect(login()).resolves.toMatchObject({ pessoaId: cliente.id });
  for (let i = 0; i < 10; i++)
    await expect(login(cpf, "inválida")).rejects.toMatchObject({ status: 401 });
  await expect(login()).rejects.toMatchObject({ status: 401 });
  await expect(login(outroCpf)).resolves.toMatchObject({ pessoaId: outro.id });
  await expect(login(cpf, senha, depois(15))).resolves.toMatchObject({
    pessoaId: cliente.id,
  });
  await dbTeste.insert(loginTentativa).values(
    Array.from({ length: 100 }, (_, i) => ({
      identificador: "fixture-" + i,
      ip: navegador.ip,
      sucesso: false,
      criadoEm: depois(20),
    })),
  );
  await expect(login(cpf, senha, depois(21))).rejects.toMatchObject({
    status: 401,
  });
});

it("11/RN-POR-004: recuperação por documento mantém resposta genérica, consome o link e revoga as sessões anteriores", async () => {
  const { escritorioId, cliente, login } = await preparar("portal-recuperar");
  await dbTeste.insert(portalAcesso).values({
    escritorioId,
    pessoaId: cliente.id,
    login: cpf,
    senhaHash: await hashSenha(senha),
    senhaAlgoritmo: "argon2id",
  });
  const anterior = await login();
  await expect(
    solicitarRedefinicaoPortal(
      dbTeste,
      { escritorioId, documento: "11144477735", ip: navegador.ip },
      agora,
    ),
  ).resolves.toBeUndefined();
  expect(
    await dbTeste
      .select()
      .from(mensagemSaida)
      .where(eq(mensagemSaida.escritorioId, escritorioId)),
  ).toHaveLength(0);
  await solicitarRedefinicaoPortal(
    dbTeste,
    { escritorioId, documento: cpf, ip: navegador.ip },
    agora,
  );
  const { link, token } = await linkEnfileirado(escritorioId, cliente.id);
  expect(link.pathname).toBe("/portal/redefinir-senha/" + token);
  const nova = "outra senha de teste do portal";
  await definirSenhaPortal(dbTeste, { token, senha: nova }, depois(1));
  await expect(
    resolverSessaoPortal(dbTeste, anterior.token, depois(2)),
  ).resolves.toBeNull();
  await expect(login(cpf, senha, depois(2))).rejects.toMatchObject({
    status: 401,
  });
  await expect(login(cpf, nova, depois(2))).resolves.toMatchObject({
    pessoaId: cliente.id,
  });
});

it("11/RN-POR-006: representante recebe acesso delegado ao cliente e perde a sessão quando o vínculo é removido", async () => {
  const { escritorioId, ctx } = await preparar("portal-representante");
  const [tipo] = await dbTeste
    .insert(tipoPessoa)
    .values({ escritorioId, sigla: "PJ", nome: "Jurídica" })
    .returning();
  const empresa = await criarCliente(dbTeste, escritorioId, {
    tipoPessoaId: tipo.id,
    cpfCnpj: "11222333000181",
    email: "empresa@example.test",
  });
  const rep = await criarPessoa(dbTeste, escritorioId, {
    cpfCnpj: "11144477735",
    telefone: "11987654321",
    aceitaReceberMensagensWhatsapp: true,
  });
  await expect(
    enviarPrimeiroAcesso(ctx, {
      pessoaId: empresa.id,
      representanteId: rep.id,
    }),
  ).rejects.toMatchObject({ status: 404 });
  await dbTeste.insert(pessoaRepresentantesLegais).values({
    escritorioId,
    pessoaJuridicaId: empresa.id,
    representanteId: rep.id,
    descricao: "Representante",
  });
  await enviarPrimeiroAcesso(ctx, {
    pessoaId: empresa.id,
    representanteId: rep.id,
    canal: "whatsapp",
  });
  const { saida, link, token } = await linkEnfileirado(
    escritorioId,
    empresa.id,
  );
  expect(saida).toMatchObject({ canal: "whatsapp", destino: "5511987654321" });
  expect(link.pathname).toBe("/portal/representar/" + token);
  await expect(
    definirSenhaPortal(dbTeste, { token, senha }, agora),
  ).rejects.toMatchObject({ status: 410 });
  const delegado = await aceitarRepresentacaoPortal(
    dbTeste,
    { ...navegador, token },
    agora,
  );
  expect(delegado).toMatchObject({
    pessoaId: empresa.id,
    representanteId: rep.id,
  });
  await expect(
    aceitarRepresentacaoPortal(dbTeste, { ...navegador, token }, agora),
  ).rejects.toMatchObject({ status: 410 });
  await expect(
    resolverSessaoPortal(dbTeste, delegado.token, depois(1)),
  ).resolves.toMatchObject({ pessoaId: empresa.id, representanteId: rep.id });
  await dbTeste
    .delete(pessoaRepresentantesLegais)
    .where(eq(pessoaRepresentantesLegais.escritorioId, escritorioId));
  await expect(
    resolverSessaoPortal(dbTeste, delegado.token, depois(2)),
  ).resolves.toBeNull();
  await enviarPrimeiroAcesso(ctx, { pessoaId: empresa.id });
  const primeiroAcesso = await linkEnfileirado(escritorioId, empresa.id);
  await definirSenhaPortal(
    dbTeste,
    { token: primeiroAcesso.token, senha },
    depois(3),
  );
  const autenticar = (documento: string) =>
    loginPortal(
      dbTeste,
      {
        ...navegador,
        escritorioId,
        documento,
        senha,
      },
      depois(4),
    );
  await expect(autenticar("11.222.333/0001-81")).resolves.toMatchObject({
    pessoaId: empresa.id,
    representanteId: null,
  });
  await expect(autenticar("111.444.777-35")).rejects.toMatchObject({
    status: 401,
  });
});
