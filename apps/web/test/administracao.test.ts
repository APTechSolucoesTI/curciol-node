import {
  auditoria,
  grupo,
  grupoPrograma,
  logAcesso,
  sessao,
  programa,
  usuario,
  usuarioEscritorio,
  usuarioGrupo,
} from "@curciol/db/schema";
import type { SessaoApi } from "@curciol/core/contexto";
import { eq } from "drizzle-orm";
import { afterEach, expect, it, vi } from "vitest";
import { criarEscritorio } from "../../../packages/db/test/fixtures.ts";
import { dbTeste } from "../../../packages/db/test/setup.ts";
import { criarAdministracaoApi } from "../src/lib/api/administracao";

const origem = "http://127.0.0.1";
afterEach(() => vi.unstubAllEnvs());
async function preparar() {
  vi.stubEnv("APP_URL", origem);
  await dbTeste
    .insert(usuario)
    .values(
      [1, 2].map((id) => ({
        nome: "Teste " + id,
        login: "fixture-" + id,
        senhaHash: "hash-fixture",
      })),
    );
  const ativo = await criarEscritorio(dbTeste);
  const externo = await criarEscritorio(dbTeste, { codigo: "externo" });
  await dbTeste.insert(usuarioEscritorio).values([
    { usuarioId: 1n, escritorioId: ativo.id },
    { usuarioId: 2n, escritorioId: externo.id },
  ]);
  const sessao: SessaoApi = {
    db: dbTeste,
    usuario: { id: 1, nome: "Administrador", isAdmin: true, isSocio: false },
    escritorioId: Number(ativo.id),
    permissoes: new Set(),
    csrfToken: "fixture-csrf",
  };
  const api = criarAdministracaoApi(async () => sessao);
  const negado = criarAdministracaoApi(async () => ({
    ...sessao,
    usuario: { ...sessao.usuario, isAdmin: false },
  }));
  const anonimo = criarAdministracaoApi(async () => null);
  return { api, negado, anonimo, ativo, externo };
}
const get = (consulta = "") =>
  new Request(origem + "/api/administracao" + consulta);
const params = (secao: string) => ({ params: Promise.resolve({ secao }) });
const post = (dados: unknown) =>
  new Request(origem + "/api/administracao/acoes", {
    method: "POST",
    headers: {
      origin: origem,
      cookie: "curciol_csrf=fixture-csrf",
      "x-csrf-token": "fixture-csrf",
      "content-type": "application/json",
    },
    body: JSON.stringify(dados),
  });

it("13/RN-SEG-001: autentica as rotas e mantém dados administrativos no escritório ativo", async () => {
  const { api, negado, anonimo, ativo, externo } = await preparar();
  const secoes = [
    "usuarios",
    "grupos",
    "usuarios-on-line",
    "logs-de-acesso",
    "logs-de-alteracao",
    "log-de-tarefas-agendadas",
  ];
  for (const secao of secoes) {
    expect((await anonimo.listar(get(), params(secao))).status).toBe(401);
    expect((await negado.listar(get(), params(secao))).status).toBe(403);
    expect((await api.listar(get(), params(secao))).status).toBe(200);
  }
  expect((await api.listar(get(), params("desconhecida"))).status).toBe(404);
  expect((await anonimo.opcoes(get(), params("usuarios"))).status).toBe(401);
  expect((await negado.opcoes(get(), params("usuarios"))).status).toBe(403);
  expect((await api.opcoes(get("?id=2"), params("usuarios"))).status).toBe(404);
  expect((await anonimo.perfil(get())).status).toBe(401);
  await dbTeste.insert(auditoria).values([
    {
      escritorioId: ativo.id,
      entidade: "do_proprio",
      entidadeId: "1",
      acao: "criar",
      requestId: "fixture",
    },
    {
      escritorioId: externo.id,
      entidade: "do_externo",
      entidadeId: "2",
      acao: "criar",
      requestId: "fixture",
    },
  ]);
  const logs = await (
    await api.listar(get(), params("logs-de-alteracao"))
  ).json();
  expect(logs.itens).toMatchObject([{ entidade: "do_proprio" }]);
  expect(logs.itens).toHaveLength(1);
  const filtros = (valores: Record<string, string>) =>
    "?" + new URLSearchParams(Object.entries(valores).map(([chave, valor]) => ["f_" + chave, valor]));
  expect(await (await api.listar(get(filtros({ acao: "criar,alterar", entidade: "próprio" })), params("logs-de-alteracao"))).json())
    .toMatchObject({ total: 1, pageSize: 20 });
  expect(await (await api.listar(get(filtros({ entidade: "externo" })), params("logs-de-alteracao"))).json())
    .toMatchObject({ total: 0, itens: [] });
  expect((await api.listar(get(filtros({ acao: "criar" })), params("usuarios"))).status).toBe(400);
});

it("11/RN-ACE-023: mutações verificam origem e escopo e salvam a matriz do grupo", async () => {
  const { api, negado, anonimo } = await preparar();
  const [tela] = await dbTeste
    .insert(programa)
    .values({
      codigo: "contas-receber",
      nome: "Contas a receber",
      modulo: "financeiro",
      acoes: ["ver", "editar"],
    })
    .returning();
  const entrada = {
    operacao: "grupo",
    nome: "Contas",
    descricao: "",
    permissoes: [{ programaId: Number(tela.id), acoes: ["ver"] }],
  };
  expect((await anonimo.gravar(post(entrada))).status).toBe(401);
  expect((await negado.gravar(post(entrada))).status).toBe(403);
  expect(
    (
      await api.gravar(
        post({ operacao: "estado_usuario", id: 2, ativo: false }),
      )
    ).status,
  ).toBe(404);
  const req = post(entrada);
  req.headers.delete("origin");
  expect((await api.gravar(req)).status).toBe(403);
  const resposta = await api.gravar(post(entrada));
  expect(resposta.status).toBe(200);
  const { id } = await resposta.json();
  expect(
    await dbTeste
      .select()
      .from(grupoPrograma)
      .where(eq(grupoPrograma.grupoId, BigInt(id))),
  ).toMatchObject([{ programaId: tela.id, acoes: ["ver"] }]);
});

it("11/RN-ACE-012: exige senha no cadastro e mantém o hash quando a edição envia senha vazia", async () => {
  const { api, ativo } = await preparar();
  const [papel] = await dbTeste
    .insert(grupo)
    .values({ nome: "Equipe" })
    .returning();
  const entrada = {
    operacao: "usuario",
    nome: "Pessoa Nova",
    login: "pessoa",
    email: "pessoa@example.test",
    senha: "uma senha de teste longa",
    escritorios: [Number(ativo.id)],
    grupos: [Number(papel.id)],
    permissoes: [],
  };
  expect((await api.gravar(post({ ...entrada, senha: "" }))).status).toBe(422);
  const resposta = await api.gravar(post(entrada));
  expect(resposta.status).toBe(200);
  const { id } = await resposta.json();
  const [conta] = await dbTeste
    .select()
    .from(usuario)
    .where(eq(usuario.id, BigInt(id)));
  expect(conta.senhaHash).toMatch(/^\$argon2id\$/);
  expect(
    await dbTeste
      .select()
      .from(usuarioGrupo)
      .where(eq(usuarioGrupo.usuarioId, conta.id)),
  ).toMatchObject([{ grupoId: papel.id }]);
  const leitura = await (
    await api.opcoes(get("?id=" + id), params("usuarios"))
  ).json();
  expect(leitura.registro).not.toHaveProperty("senhaHash");
  expect(
    (
      await api.gravar(
        post({
          ...entrada,
          id: Number(id),
          senha: "",
          nome: "Pessoa atualizada",
        }),
      )
    ).status,
  ).toBe(200);
  const [alterada] = await dbTeste
    .select()
    .from(usuario)
    .where(eq(usuario.id, conta.id));
  expect(alterada.senhaHash).toBe(conta.senhaHash);
});

it("11/RN-INF-013: mostra apenas sessões vigentes, mascara IP e revoga pelo escritório", async () => {
  const { api, negado, anonimo, ativo, externo } = await preparar();
  const agora = new Date();
  const expiraEm = new Date(agora.getTime() + 60000);
  const [proprio, outro, velho] = await dbTeste
    .insert(logAcesso)
    .values([
      {
        usuarioId: 1n,
        escritorioId: ativo.id,
        ip: "192.0.2.42",
        userAgent: "Teste",
      },
      {
        usuarioId: 2n,
        escritorioId: externo.id,
        ip: "192.0.2.42",
        userAgent: "Teste",
      },
      {
        usuarioId: 1n,
        escritorioId: ativo.id,
        ip: "192.0.2.42",
        userAgent: "Teste",
      },
    ])
    .returning();
  await dbTeste.insert(sessao).values(
    [proprio, outro, velho].map((registro, i) => ({
      id: String(i + 1).repeat(64),
      usuarioId: registro.usuarioId,
      escritorioId: registro.escritorioId,
      tipo: "equipe" as const,
      logAcessoId: registro.id,
      ip: registro.ip,
      userAgent: "Teste",
      expiraEm,
      ultimoUsoEm: i === 2 ? new Date(agora.getTime() - 9 * 3600000) : agora,
    })),
  );
  const leitura = await (
    await api.listar(get(), params("usuarios-on-line"))
  ).json();
  expect(leitura.itens).toHaveLength(1);
  expect(leitura.itens[0]).toMatchObject({
    id: String(proprio.id),
    ip: "192.0.2.0/24",
  });
  const acao = (id: bigint) =>
    post({ operacao: "derrubar_sessao", id: Number(id) });
  expect((await anonimo.gravar(acao(proprio.id))).status).toBe(401);
  expect((await negado.gravar(acao(proprio.id))).status).toBe(403);
  expect((await api.gravar(acao(outro.id))).status).toBe(404);
  expect((await api.gravar(acao(proprio.id))).status).toBe(204);
  expect(
    (await (await api.listar(get(), params("usuarios-on-line"))).json()).itens,
  ).toEqual([]);
});
