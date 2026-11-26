import { randomBytes } from "node:crypto";
import type { SessaoApi } from "@curciol/core/contexto";
import { decifrar } from "@curciol/core/cripto";
import {
  apchatContatoLog,
  apchatContatoIgnorado,
  apchatFila,
  apchatUsuario,
  escritorioIntegracao,
  pessoaContato,
  preferenciaLista,
  templateEscritorio,
} from "@curciol/db/schema";
import { ApchatApiFake, ApchatBancoFake } from "@curciol/integrations/apchat";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  criarEscritorio,
  criarPessoa,
  garantirUsuarioTeste,
} from "../../../packages/db/test/fixtures.ts";
import { dbTeste } from "../../../packages/db/test/setup.ts";
import { criarApiApchat } from "../src/lib/api/apchat.ts";

const base = "http://localhost/api/apchat/";
const csrf = {
  origin: "http://localhost",
  "x-csrf-token": "token-ficticio",
  cookie: "curciol_csrf=token-ficticio",
};

beforeEach(() => {
  vi.stubEnv("APP_URL", "http://localhost");
  vi.stubEnv("APP_ENCRYPTION_KEY", randomBytes(32).toString("hex"));
});
afterEach(() => vi.unstubAllEnvs());

it("13/RN-SEG-001: exporta integração de contatos com os filtros e neutraliza fórmulas no CSV", async () => {
  const { sessao, id, outro } = await sessoes();
  for (const [escritorioId, nome, email] of [
    [id, "=Contato fictício", "filtro@example.test"],
    [id, "Contato sem filtro", "fora@example.test"],
    [outro, "Outro escritório", "filtro@example.test"],
  ] as const) {
    const registro = await criarPessoa(dbTeste, escritorioId, { nome, email });
    await dbTeste.insert(pessoaContato).values({
      escritorioId,
      pessoaId: registro.id,
      telefone: "19998765432",
    });
  }
  const url = (escritorioId: bigint, formato: string) =>
    new Request(
      base +
        escritorioId +
        "/sincronizacao/exportar?formato=" +
        formato +
        "&email=filtro",
    );
  const exportar = (
    handler: ReturnType<typeof criarApiApchat>,
    escritorioId = id,
    formato = "csv",
  ) =>
    handler(url(escritorioId, formato), {
      params: Promise.resolve({
        escritorio: String(escritorioId),
        recurso: "sincronizacao",
        caminho: ["exportar"],
      }),
    });
  expect((await exportar(criarApiApchat(async () => null))).status).toBe(401);
  expect(
    (
      await exportar(
        criarApiApchat(async () => ({
          ...sessao,
          usuario: { ...sessao.usuario, isAdmin: false },
          permissoes: new Set(["configuracoes-apchat-integracao-contatos:ver"]),
        })),
      )
    ).status,
  ).toBe(403);
  const api = criarApiApchat(async () => sessao);
  expect((await exportar(api, outro)).status).toBe(404);
  const resposta = await exportar(api);
  expect(resposta.status).toBe(200);
  expect(resposta.headers.get("content-type")).toContain("text/csv");
  const csv = await resposta.text();
  expect(csv).toContain("'=Contato fictício");
  expect(csv).toContain("19998765432");
  expect(csv).not.toContain("Contato sem filtro");
  expect(csv).not.toContain("Outro escritório");
  for (const [formato, assinatura] of [
    ["pdf", "%PDF"],
    ["xlsx", "PK"],
  ]) {
    const arquivo = await exportar(api, id, formato);
    expect(arquivo.status).toBe(200);
    expect(arquivo.headers.get("content-disposition")).toContain("." + formato);
    expect(
      Buffer.from(await arquivo.arrayBuffer())
        .subarray(0, assinatura.length)
        .toString(),
    ).toBe(assinatura);
  }
  await dbTeste.insert(preferenciaLista).values({
    usuarioId: BigInt(sessao.usuario.id),
    listKey: "apchat-sincronizacao",
    config: {
      order: ["situacao", "nome", "telefone"],
      visibility: { email: false, telefone: false },
      pageSize: 10,
    },
  });
  const personalizado = await (await exportar(api)).text();
  expect(personalizado).toContain('"Situação";"Nome";"Código"');
  expect(personalizado).not.toContain("filtro@example.test");
  expect(personalizado).not.toContain("19998765432");
}, 15_000);

it("08/RN-CT-013: aplica os filtros de contatos remotos e protege tabulação e retorno no CSV", async () => {
  const { sessao, id, outro } = await sessoes();
  const banco = new ApchatBancoFake();
  banco.programar("listar", [
    {
      itens: [
        {
          id: 1,
          name: "\tNome de teste",
          number: "5519998765432",
          ultima_mensagem: "\rMensagem de teste",
          ultima_mensagem_em: new Date("2026-11-24T14:30:00Z"),
        },
      ],
      total: 1,
    },
  ]);
  const api = criarApiApchat(async () => sessao, {
    abrir: async () => ({
      banco,
      api: new ApchatApiFake(),
      espelho: undefined,
      servidor: "apchat.example.test",
      fechar: async () => {},
    }),
  });
  const resposta = await api(
    new Request(
      base +
        id +
        "/contatos/exportar?nome=Ana&q=1234&criado_de=2026-11-20&mensagem=ol%C3%A1&atendente=Bruno&fila=Agenda",
    ),
    {
      params: Promise.resolve({
        escritorio: String(id),
        recurso: "contatos",
        caminho: ["exportar"],
      }),
    },
  );
  expect(resposta.status).toBe(200);
  const csv = await resposta.text();
  expect(csv).toContain("'\tNome de teste");
  expect(csv).toContain("'\rMensagem de teste");
  expect(csv).toContain('"Data da última mensagem"');
  expect(csv).toMatch(/24\/11\/2026,?\s+11:30/u);
  expect(
    (
      await chamar(
        criarApiApchat(async () => null),
        id,
        "contatos",
        ["exportar"],
      )
    ).status,
  ).toBe(401);
  expect(
    (
      await chamar(
        criarApiApchat(async () => ({
          ...sessao,
          usuario: { ...sessao.usuario, isAdmin: false },
          permissoes: new Set([
            "configuracoes-apchat-contatos-sem-vinculo:ver",
          ]),
        })),
        id,
        "contatos",
        ["exportar"],
      )
    ).status,
  ).toBe(403);
  expect((await chamar(api, outro, "contatos", ["exportar"])).status).toBe(404);
  expect(
    banco.consultas.find(({ operacao }) => operacao === "listar")?.parametros,
  ).toEqual(
    expect.arrayContaining([
      "Ana",
      "2026-11-20",
      "olá",
      "Bruno",
      "Agenda",
      "1234",
    ]),
  );
});

it("08/RN-CT-013 13/RN-SEG-001: ignora e restaura contatos somente no escritório ativo", async () => {
  const { sessao, id, outro } = await sessoes();
  const banco = new ApchatBancoFake();
  banco.programar("contato", [
    { id: 91, name: "Contato de teste", number: "5519998765432" },
  ]);
  const abrir = async () => ({
    banco,
    api: new ApchatApiFake(),
    espelho: undefined,
    servidor: "apchat.example.test",
    fechar: async () => {},
  });
  const admin = criarApiApchat(async () => sessao, { abrir });
  const anonimo = criarApiApchat(async () => null, { abrir });
  const leitor = criarApiApchat(
    async () => ({
      ...sessao,
      usuario: { ...sessao.usuario, isAdmin: false },
      permissoes: new Set(["configuracoes-apchat-contatos-sem-vinculo:ver"]),
    }),
    { abrir },
  );
  await dbTeste.insert(apchatContatoIgnorado).values({
    escritorioId: outro,
    contatoId: 91n,
    usuarioId: BigInt(sessao.usuario.id),
  });
  const mutar = (
    api: typeof admin,
    metodo: "POST" | "DELETE",
    escritorio = id,
  ) => chamar(api, escritorio, "contatos", ["91", "ignorar"], metodo);
  for (const metodo of ["POST", "DELETE"] as const) {
    expect((await mutar(anonimo, metodo)).status).toBe(401);
    expect((await mutar(leitor, metodo)).status).toBe(403);
    expect((await mutar(admin, metodo, outro)).status).toBe(404);
  }
  expect((await mutar(admin, "DELETE")).status).toBe(404);
  expect((await mutar(admin, "POST")).ok).toBe(true);
  expect((await mutar(admin, "DELETE")).ok).toBe(true);
  const registros = await dbTeste.select().from(apchatContatoIgnorado);
  expect(registros).toHaveLength(1);
  expect(registros[0]?.escritorioId).toBe(outro);
});

it("08/RN-CT-013 13/RN-SEG-001: lê conversa fictícia e troca apenas o telefone selecionado após confirmação", async () => {
  vi.stubEnv("APP_ENV", "desenvolvimento");
  const { sessao, id, outro } = await sessoes();
  const local = await criarPessoa(dbTeste, id);
  const alheia = await criarPessoa(dbTeste, outro);
  const [antigo, alheio] = await dbTeste
    .insert(pessoaContato)
    .values([
      {
        escritorioId: id,
        pessoaId: local.id,
        nome: "Telefone anterior",
        telefone: "19998765432",
      },
      {
        escritorioId: outro,
        pessoaId: alheia.id,
        nome: "Telefone alheio",
        telefone: "19998765434",
      },
    ])
    .returning();
  const banco = new ApchatBancoFake();
  banco.programar("contato", [
    { id: 90, name: "Contato remoto", number: "5519998765433" },
  ]);
  banco.programar("conversa", [
    {
      id: 3,
      body: "Mensagem fictícia",
      fromMe: false,
      createdAt: "2026-11-26T12:00:00Z",
      ticketId: 8,
      arquivada: true,
    },
  ]);
  const abrir = async () => ({
    banco,
    api: new ApchatApiFake(),
    espelho: undefined,
    servidor: "apchat.example.test",
    fechar: async () => {},
  });
  const admin = criarApiApchat(async () => sessao, { abrir });
  const semSessao = criarApiApchat(async () => null, { abrir });
  const operador = criarApiApchat(
    async () => ({
      ...sessao,
      usuario: { ...sessao.usuario, isAdmin: false },
      permissoes: new Set(["configuracoes-apchat-contatos-sem-vinculo:ver"]),
    }),
    { abrir },
  );
  expect((await chamar(semSessao, id, "contatos", ["90"])).status).toBe(401);
  const semPermissao = criarApiApchat(
    async () => ({
      ...sessao,
      usuario: { ...sessao.usuario, isAdmin: false },
    }),
    { abrir },
  );
  expect((await chamar(semPermissao, id, "contatos", ["90"])).status).toBe(403);
  expect((await chamar(operador, outro, "contatos", ["90"])).status).toBe(404);
  expect(
    await (await chamar(operador, id, "contatos", ["90"])).json(),
  ).toMatchObject({
    contato: { id: 90, nome: "Contato remoto" },
    telefoneCadastro: "19998765433",
    mensagens: [{ id: "3", texto: "Mensagem fictícia", arquivada: true }],
  });
  expect(
    (await chamar(semSessao, id, "contatos", ["90", "abrir"])).status,
  ).toBe(401);
  expect(
    (await chamar(semPermissao, id, "contatos", ["90", "abrir"])).status,
  ).toBe(403);
  expect((await chamar(operador, id, "contatos", ["90", "abrir"])).status).toBe(
    404,
  );
  expect(
    (await chamar(semSessao, id, "contatos", ["pessoas", String(local.id)]))
      .status,
  ).toBe(401);
  expect(
    (await chamar(operador, id, "contatos", ["pessoas", String(local.id)]))
      .status,
  ).toBe(403);
  expect(
    (await chamar(admin, id, "contatos", ["pessoas", String(alheia.id)]))
      .status,
  ).toBe(404);
  expect(
    await (
      await chamar(admin, id, "contatos", ["pessoas", String(local.id)])
    ).json(),
  ).toMatchObject([{ id: String(antigo.id) }]);
  const trocar = (handler = admin, contatoId = antigo.id, confirmado = false) =>
    chamar(handler, id, "contatos", ["90", "trocar"], "POST", {
      pessoaId: String(local.id),
      contatoLocalId: String(contatoId),
      confirmado,
      ...(confirmado && { anterior: "19998765432", novo: "5519998765433" }),
    });
  expect((await trocar(operador)).status).toBe(403);
  expect((await trocar(semSessao)).status).toBe(401);
  expect((await trocar(admin, alheio.id, true)).status).toBe(404);
  expect((await trocar()).status).toBe(409);
  banco.programar("contato", [
    { id: 90, name: "Contato remoto", number: "5519998765435" },
  ]);
  expect((await trocar(admin, antigo.id, true)).status).toBe(409);
  banco.programar("contato", [
    { id: 90, name: "Contato remoto", number: "5519998765433" },
  ]);
  vi.stubEnv("APP_ENV", "producao");
  expect((await trocar(admin, antigo.id, true)).status).toBe(200);
  const [atual] = await dbTeste
    .select()
    .from(pessoaContato)
    .where(eq(pessoaContato.id, antigo.id));
  expect(atual).toMatchObject({ telefone: "19998765433", idapchat: 90n });
  expect(
    await dbTeste
      .select()
      .from(apchatFila)
      .where(eq(apchatFila.escritorioId, id)),
  ).toMatchObject([
    {
      motivo: "TRANSFERENCIA",
      numero: "5519998765433",
      numeroAntigo: "5519998765432",
      encerradoEm: null,
    },
  ]);
});

it("08/RN-CT-010 13/RN-SEG-001: consulta fila e detalhes de sincronização no próprio escritório", async () => {
  const { sessao, id, outro } = await sessoes();
  const local = await criarPessoa(dbTeste, id, { telefone: "19998765432" });
  const alheia = await criarPessoa(dbTeste, outro);
  await dbTeste.insert(pessoaContato).values([
    {
      escritorioId: id,
      pessoaId: local.id,
      nome: "Contato fictício",
      telefone: "19998765432",
    },
    {
      escritorioId: id,
      pessoaId: local.id,
      nome: "Telefone alternativo",
      telefone: "19998765433",
    },
  ]);
  await dbTeste.insert(apchatContatoLog).values([
    {
      escritorioId: id,
      pessoaId: local.id,
      origem: "FILA",
      situacao: "PENDENTE",
      operacao: "UPDATE",
      mensagem: "Retentativa fictícia",
      numero: "5519998765432",
    },
    {
      escritorioId: id,
      pessoaId: local.id,
      origem: "FILA",
      situacao: "SUCESSO",
      operacao: "UPDATE",
      numero: "5519998765433",
    },
  ]);
  await dbTeste.insert(apchatFila).values(
    [id, outro].map((escritorioId) => ({
      escritorioId,
      motivo: "ENVIO" as const,
      numero: "5519998765432",
    })),
  );
  const api = criarApiApchat(async () => sessao);
  const consultar = (pessoaId: bigint, handler = api) =>
    chamar(handler, id, "sincronizacao", [String(pessoaId)]);
  expect(
    (
      await consultar(
        local.id,
        criarApiApchat(async () => null),
      )
    ).status,
  ).toBe(401);
  expect(
    (
      await consultar(
        local.id,
        criarApiApchat(async () => ({
          ...sessao,
          usuario: { ...sessao.usuario, isAdmin: false },
        })),
      )
    ).status,
  ).toBe(403);
  expect((await consultar(alheia.id)).status).toBe(404);
  expect(await (await consultar(local.id)).json()).toMatchObject({
    pessoa: { id: String(local.id) },
    historico: [{ situacao: "SUCESSO" }, { situacao: "PENDENTE" }],
  });
  expect(await (await chamar(api, id, "sincronizacao")).json()).toMatchObject({
    itens: [{ id: String(local.id), situacao: "PENDENTE" }],
    fila: { total: 1, itens: [{ motivo: "ENVIO" }] },
  });
  const listar = (consulta: string) =>
    api(new Request(base + id + "/sincronizacao?" + consulta), {
      params: Promise.resolve({
        escritorio: String(id),
        recurso: "sincronizacao",
      }),
    });
  expect(await (await listar("situacao=PENDENTE")).json()).toMatchObject({
    total: 1,
    itens: [{ id: String(local.id) }],
  });
  expect(await (await listar("q=19998765433")).json()).toMatchObject({
    total: 1,
    itens: [{ id: String(local.id), situacao: "PENDENTE" }],
  });
  expect(await (await listar("situacao=NUNCA")).json()).toMatchObject({
    total: 0,
    itens: [],
  });
  expect(await (await listar("lote=1&depois=" + local.id)).json()).toEqual({
    itens: [],
  });
  vi.stubEnv("APP_ENV", "desenvolvimento");
  expect(
    (
      await chamar(api, id, "sincronizacao", [], "POST", {
        ids: [String(alheia.id)],
      })
    ).status,
  ).toBe(404);
  expect(
    (
      await chamar(api, id, "sincronizacao", [], "POST", {
        ids: [String(local.id)],
      })
    ).status,
  ).toBe(422);
});

async function sessoes() {
  const { id } = await criarEscritorio(dbTeste);
  const outro = await criarEscritorio(dbTeste, { codigo: "outro-apchat" });
  await garantirUsuarioTeste(dbTeste, 1);
  const sessao: SessaoApi = {
    db: dbTeste,
    escritorioId: Number(id),
    usuario: { id: 1, nome: "Operador", isAdmin: true, isSocio: false },
    permissoes: new Set(),
    csrfToken: "token-ficticio",
  };
  return { sessao, id, outro: outro.id };
}

function chamar(
  api: ReturnType<typeof criarApiApchat>,
  id: bigint,
  recurso: string,
  caminho: string[] = [],
  method = "GET",
  corpo?: object,
) {
  return api(
    new Request(base + id + "/" + recurso + "/" + caminho.join("/"), {
      method,
      headers: { ...csrf, "content-type": "application/json" },
      body: corpo && JSON.stringify(corpo),
    }),
    { params: Promise.resolve({ escritorio: String(id), recurso, caminho }) },
  );
}

it("protege configurações, templates, contatos, usuários, histórico, tickets e mensagens por sessão e escritório", async () => {
  const { sessao, id, outro } = await sessoes();
  const semSessao = criarApiApchat(async () => null);
  const semPermissao = criarApiApchat(async () => ({
    ...sessao,
    usuario: { ...sessao.usuario, isAdmin: false },
  }));
  const admin = criarApiApchat(async () => sessao);
  for (const [recurso, caminho] of [
    ["configuracao", []],
    ["templates", []],
    ["contatos", []],
    ["sincronizacao", []],
    ["usuarios", []],
    ["historico", ["1"]],
    ["tickets", ["1"]],
    ["mensagens", ["1"]],
  ] as const) {
    expect((await chamar(semSessao, id, recurso, [...caminho])).status).toBe(
      401,
    );
    expect((await chamar(semPermissao, id, recurso, [...caminho])).status).toBe(
      403,
    );
    expect((await chamar(admin, outro, recurso, [...caminho])).status).toBe(
      404,
    );
  }
});

it("13/RN-SEG-001: atendente altera a própria preferência do balão pelo vínculo", async () => {
  const { sessao, id, outro } = await sessoes();
  const operador = {
    ...sessao,
    usuario: { ...sessao.usuario, isAdmin: false },
  };
  const api = criarApiApchat(async () => operador);
  const preferir = (escritorioId: bigint, despachar = api) =>
    chamar(despachar, escritorioId, "preferencias", [], "PUT", {
      mostrarAbertos: true,
    });
  expect(
    (
      await preferir(
        id,
        criarApiApchat(async () => null),
      )
    ).status,
  ).toBe(401);
  expect((await preferir(id)).status).toBe(403);
  expect((await preferir(outro)).status).toBe(404);
  await dbTeste.insert(apchatUsuario).values(
    [id, outro].map((escritorioId) => ({
      escritorioId,
      usuarioId: BigInt(operador.usuario.id),
      apchatUsuarioId: 42n,
      apchatServidor: "apchat.example.test",
      avisos: false,
    })),
  );
  const resposta = await preferir(id);
  expect(resposta.status).toBe(200);
  expect(await resposta.json()).toEqual({ mostrarAbertos: true });
  const vinculos = await dbTeste.select().from(apchatUsuario);
  expect(vinculos).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        escritorioId: id,
        mostrarAbertos: true,
        avisos: false,
      }),
      expect.objectContaining({
        escritorioId: outro,
        mostrarAbertos: false,
        avisos: false,
      }),
    ]),
  );
});

it("08/RN-TPL-004 13/RN-SEG-001: controla a criação e edição de respostas por ação e escritório", async () => {
  const { sessao, id, outro } = await sessoes();
  const admin = criarApiApchat(async () => sessao);
  const semSessao = criarApiApchat(async () => null);
  const leitor = criarApiApchat(async () => ({
    ...sessao,
    usuario: { ...sessao.usuario, isAdmin: false },
    permissoes: new Set(["configuracoes-apchat-templates:ver"]),
  }));
  const dados = {
    descricao: "RESPOSTA DE TESTE",
    titulo: "RESPOSTA DE TESTE",
    template: "Olá {{cliente}}",
    tipoTemplate: "WHATSAPP",
    categoria: "CONFIRMADO",
    habilitado: true,
  };
  const [alheio] = await dbTeste
    .insert(templateEscritorio)
    .values({
      ...dados,
      tipoTemplate: "WHATSAPP",
      categoria: "CONFIRMADO",
      escritorioId: outro,
      chave: "RESPOSTA_TESTE_OUTRO_ESCRITORIO",
    })
    .returning();
  const criar = (api: typeof admin, escritorio = id) =>
    chamar(api, escritorio, "templates", [], "POST", dados);
  const editar = (api: typeof admin, templateId: string) =>
    chamar(api, id, "templates", [templateId], "PUT", dados);
  expect((await criar(semSessao)).status).toBe(401);
  expect((await criar(leitor)).status).toBe(403);
  expect((await criar(admin, outro)).status).toBe(404);
  const criado = await criar(admin);
  expect(criado.ok).toBe(true);
  const local = await criado.json();
  expect(local).toMatchObject({ ...dados, escritorioId: String(id) });
  expect((await editar(semSessao, local.id)).status).toBe(401);
  expect((await editar(leitor, local.id)).status).toBe(403);
  expect((await editar(admin, String(alheio.id))).status).toBe(404);
});

it("filtra origem e habilitação dos templates, com ordem recente e escopo do escritório", async () => {
  const { sessao, id, outro } = await sessoes();
  const api = criarApiApchat(async () => sessao);
  await dbTeste.insert(templateEscritorio).values([
    {
      escritorioId: id,
      chave: "LOCAL",
      descricao: "Curciol",
      tipoTemplate: "WHATSAPP",
    },
    {
      escritorioId: id,
      chave: "META_ATIVO",
      descricao: "Meta habilitado",
      tipoTemplate: "WHATSAPP",
      origem: "META",
      metaStatus: "APPROVED",
    },
    {
      escritorioId: id,
      chave: "META_INATIVO",
      descricao: "Meta desabilitado",
      tipoTemplate: "WHATSAPP",
      origem: "META",
      metaStatus: "PENDING",
      habilitado: false,
    },
    {
      escritorioId: id,
      chave: "META_REMOVIDO",
      descricao: "Meta removido",
      tipoTemplate: "WHATSAPP",
      origem: "META",
      metaStatus: "REMOVIDO",
      habilitado: false,
    },
    {
      escritorioId: outro,
      chave: "META_OUTRO",
      descricao: "Outro escritório",
      tipoTemplate: "WHATSAPP",
      origem: "META",
      metaStatus: "PENDING",
      habilitado: false,
    },
  ]);
  const listar = (filtros = "") =>
    api(new Request(base + id + "/templates" + filtros), {
      params: Promise.resolve({ escritorio: String(id), recurso: "templates" }),
    });
  const filtrado = await listar("?origem=META&habilitado=0");
  expect(filtrado.status).toBe(200);
  expect((await filtrado.json()).itens).toMatchObject([
    { chave: "META_INATIVO" },
  ]);
  const todos = await listar();
  expect((await todos.json()).itens).toMatchObject([
    { chave: "META_INATIVO" },
    { chave: "META_ATIVO" },
    { chave: "LOCAL" },
  ]);
});

it("13/RN-SEG-001: exclusão de template exige permissão e respeita o cadastro protegido", async () => {
  const { sessao, id, outro } = await sessoes();
  const admin = criarApiApchat(async () => sessao);
  const operador = criarApiApchat(async () => ({
    ...sessao,
    usuario: { ...sessao.usuario, isAdmin: false },
    permissoes: new Set(["configuracoes-apchat-templates:ver"]),
  }));
  const [protegido, alheio] = await dbTeste
    .insert(templateEscritorio)
    .values([
      {
        escritorioId: id,
        chave: "PROTEGIDO",
        descricao: "Protegido",
        tipoTemplate: "EMAIL",
        readonly: true,
      },
      {
        escritorioId: outro,
        chave: "PROTEGIDO",
        descricao: "Alheio",
        tipoTemplate: "EMAIL",
      },
    ])
    .returning({ id: templateEscritorio.id });
  expect(
    (await chamar(operador, id, "templates", [String(protegido.id)], "DELETE"))
      .status,
  ).toBe(403);
  expect(
    (await chamar(admin, id, "templates", [String(alheio.id)], "DELETE"))
      .status,
  ).toBe(404);
  expect(
    (await chamar(admin, id, "templates", [String(protegido.id)], "DELETE"))
      .status,
  ).toBe(422);
});

it("guarda credenciais cifradas e usa apenas consulta ao testar a conexão", async () => {
  const { sessao, id } = await sessoes();
  const fake = new ApchatApiFake();
  const api = criarApiApchat(async () => sessao, { criarApi: () => fake });
  const token = "chave-ficticia-da-integracao";
  const resposta = await chamar(api, id, "configuracao", [], "PUT", {
    urlApi: "https://apchat.example.test/integracao",
    token,
    chaveWebhook: "w".repeat(64),
    ipsWebhook: ["192.0.2.1"],
  });
  expect(resposta.status).toBe(200);
  expect(await resposta.json()).toEqual({ configurado: true });
  const [registro] = await dbTeste.select().from(escritorioIntegracao);
  expect(registro.segredoCifrado.toString()).not.toContain(token);
  expect(JSON.parse(decifrar(registro.segredoCifrado))).toMatchObject({
    token,
    ipsWebhook: ["192.0.2.1"],
  });
  expect(await (await chamar(api, id, "configuracao")).json()).toEqual({
    configurado: true,
  });
  const testada = await chamar(api, id, "configuracao", ["testar"], "POST");
  expect(testada.status).toBe(200);
  expect(await testada.json()).toEqual({ conectado: true });
  expect(fake.requisicoes.map(({ caminho }) => caminho)).toEqual([
    "/showcontact",
  ]);
});

it("preserva preferências e desvincula atendentes ao trocar a origem no mesmo servidor", async () => {
  const { sessao, id, outro } = await sessoes();
  const api = criarApiApchat(async () => sessao);
  expect(
    (
      await chamar(api, id, "configuracao", [], "PUT", {
        urlApi: "https://apchat.example.test/empresa-a",
        token: "token-ficticio-a",
      })
    ).status,
  ).toBe(200);
  await dbTeste.insert(apchatUsuario).values(
    [id, outro].map((escritorioId) => ({
      escritorioId,
      usuarioId: BigInt(sessao.usuario.id),
      apchatServidor: "apchat.example.test",
      apchatUsuarioId: 42n,
      avisos: false,
      mostrarAbertos: true,
    })),
  );
  expect(
    (
      await chamar(api, id, "configuracao", [], "PUT", {
        ipsWebhook: ["192.0.2.1"],
      })
    ).status,
  ).toBe(200);
  const ler = async (escritorioId: bigint) =>
    (
      await dbTeste
        .select()
        .from(apchatUsuario)
        .where(eq(apchatUsuario.escritorioId, escritorioId))
    )[0];
  expect(await ler(id)).toMatchObject({ apchatUsuarioId: 42n });
  await dbTeste.insert(apchatFila).values(
    [id, outro].map((escritorioId) => ({
      escritorioId,
      motivo: "TRANSFERENCIA" as const,
      numero: "5519998765432",
      numeroAntigo: "5519998765433",
    })),
  );
  expect(
    (
      await chamar(api, id, "configuracao", [], "PUT", {
        urlApi: "https://apchat.example.test/empresa-b",
        token: "token-ficticio-b",
      })
    ).status,
  ).toBe(200);
  expect(await ler(id)).toMatchObject({
    apchatUsuarioId: null,
    apchatServidor: null,
    avisos: false,
    mostrarAbertos: true,
  });
  expect(await ler(outro)).toMatchObject({ apchatUsuarioId: 42n });
  const lerFila = (escritorioId: bigint) =>
    dbTeste
      .select()
      .from(apchatFila)
      .where(eq(apchatFila.escritorioId, escritorioId));
  expect(await lerFila(id)).toMatchObject([{ encerradoEm: expect.any(Date) }]);
  expect(await lerFila(outro)).toMatchObject([{ encerradoEm: null }]);
});
