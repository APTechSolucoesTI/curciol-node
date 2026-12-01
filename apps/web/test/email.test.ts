import type { SessaoApi } from "@curciol/core/contexto";
import { randomBytes } from "node:crypto";
import { lerEnvelopeApmail, processarConsultasApmail, salvarUsuariosApmail, solicitarConsultaApmail } from "@curciol/core/apmail/consultas";
import { salvarConfiguracaoApmail } from "@curciol/core/apmail";
import { consultarExtrasTemplateEmail, preverTemplateEmail, salvarAnexoEmail, salvarAssinaturaEmail } from "@curciol/core/email";
import { salvarTemplate } from "@curciol/core/mensageria/templates";
import { apmailConsulta, apmailConversa, apmailConversaEmail, apmailUsuario, atendimento, grupo, tipoAtendimento, usuario, usuarioEscritorio, usuarioGrupo } from "@curciol/db/schema";
import { ApmailFake, ErroApmail } from "@curciol/integrations/apmail";
import { and, eq } from "drizzle-orm";
import { afterEach, expect, it, vi } from "vitest";
import { criarCliente, criarEscritorio, criarProfissional, garantirUsuarioTeste } from "../../../packages/db/test/fixtures.ts";
import { dbTeste } from "../../../packages/db/test/setup.ts";
import { criarApiEmail } from "../src/lib/api/email.ts";
import { criarApiApmail } from "../src/lib/api/apmail.ts";
import { tamanhoEmail } from "@curciol/shared/email";
import { listarHistoricoCliente } from "../../../packages/core/src/atendimento/leitura.service.ts";
import { limparCorpoApmail, caminhoCaixaApmail } from "@curciol/core/apmail";
afterEach(() => vi.unstubAllEnvs());

it("09/RN-EML-029: formata 300 bytes como 1 KB e 1572864 bytes como 1,5 MB", () => {
  expect(tamanhoEmail(300)).toBe("1 KB");
  expect(tamanhoEmail(1572864)).toBe("1,5 MB");
});

it("09/RN-APM-005 09/RN-APM-007: links das caixas usam caminho relativo e protocolo do aplicativo", () => {
  expect(caminhoCaixaApmail("/caixas/atendimento?aba=pendentes")).toBe("/caixas/atendimento?aba=pendentes");
  for (const valor of ["//example.test", "/\\example.test", "/nome da caixa", "/\n/example.test", "https://example.test"]) {
    expect(caminhoCaixaApmail(valor)).toBe("/");
  }
});

it("09/RN-APM-040 13/RN-SEG-005: limpa HTML de e-mail recebido e bloqueia cargas remotas", () => {
  const html = limparCorpoApmail(
    '<script>bloqueado()</script><form>formulário</form><p onerror="x()" style="background:url(https://example.test)">Oi</p>' +
    '<a href="javascript:x()">texto</a><img src="https://example.test/tracker"><img src="cid:foto">' +
    '<img src="data:image/gif;base64,R0lGODlhAQABAIAAAAUEBA=="><button>Prosseguir</button>',
  );
  expect(html).toContain("<p>Oi</p>");
  expect(html).toContain("<a>texto</a>");
  expect(html).toContain("[imagem externa]");
  expect(html).toContain("[imagem do e-mail]");
  expect(html).toContain("data:image/gif;base64,");
  expect(html).toContain("<span>Prosseguir</span>");
  for (const valor of ["bloqueado", "formulário", "href=", "onerror=", "example.test", "cid:foto", "url("]) {
    expect(html).not.toContain(valor);
  }
});

it("13/RN-SEG-001: exige sessão, permissão e escritório do recurso nas rotas de e-mail", async () => {
  vi.stubEnv("APP_URL", "http://localhost");
  const unidade = await criarEscritorio(dbTeste);
  const outra = await criarEscritorio(dbTeste, { codigo: "email-outra" });
  const sessao: SessaoApi = {
    db: dbTeste,
    escritorioId: Number(unidade.id),
    usuario: { id: 1, nome: "Usuário fictício", isAdmin: true, isSocio: false },
    permissoes: new Set(),
    csrfToken: "csrf-ficticio",
  };
  for (const [recurso, caminho, metodo, corpo] of [
    ["agendamentos", ["1"], "GET", undefined],
    ["agendamentos", ["1", "previa"], "POST", { templateId: "1" }],
    ["agendamentos", ["1"], "POST", { templateId: "1" }],
    ["agendamentos", ["1", "anexos"], "POST", undefined],
    ["agendamentos", ["1", "assinatura"], "POST", undefined],
    ["agendamentos", ["1", "historico", "1"], "GET", undefined],
    ["agendamentos", ["1", "anexos", "1", "3cf0fad5-ac91-4e6c-adcb-495bdae42e96"], "GET", undefined],
    ["smtp", [], "GET", undefined],
    ["smtp", [], "PUT", { host: "smtp.example.test", porta: 587, usuario: "ficticio", emailRemetente: "remetente@example.test", nomeRemetente: "Fictício" }],
    ["smtp", ["teste"], "POST", {}],
    ["smtp", ["assinatura"], "POST", undefined],
    ["smtp", ["assinatura"], "DELETE", undefined],
    ["templates", ["1"], "GET", undefined],
    ["templates", ["anexos"], "POST", undefined],
    ["templates", ["assinatura"], "POST", undefined],
  ] as const) {
    const acessar = (api: ReturnType<typeof criarApiEmail>, id: bigint) =>
      api(new Request("http://localhost/api/email", {
        method: metodo,
        headers: { origin: "http://localhost", "x-csrf-token": "csrf-ficticio", cookie: "curciol_csrf=csrf-ficticio" },
        body: corpo && JSON.stringify(corpo),
      }), { params: Promise.resolve({ escritorio: String(id), recurso, caminho: [...caminho] }) });
    expect((await acessar(criarApiEmail(async () => null), unidade.id)).status).toBe(401);
    expect((await acessar(criarApiEmail(async () => ({
      ...sessao, usuario: { ...sessao.usuario, isAdmin: false },
    })), unidade.id)).status).toBe(403);
    expect((await acessar(criarApiEmail(async () => sessao), outra.id)).status).toBe(404);
  }
});

it("13/RN-SEG-001: exige sessão, permissão e escritório nas rotas do APMail", async () => {
  vi.stubEnv("APP_URL", "http://localhost");
  const unidade = await criarEscritorio(dbTeste);
  const outra = await criarEscritorio(dbTeste, { codigo: "apmail-api-outra" });
  const sessao: SessaoApi = {
    db: dbTeste, escritorioId: Number(unidade.id),
    usuario: { id: 1, nome: "Admin fictício", isAdmin: true, isSocio: false },
    permissoes: new Set(), csrfToken: "csrf-ficticio",
  };
  for (const [recurso, caminho, metodo, corpo] of [
    ["historico", ["1"], "GET", undefined],
    ["historico", ["1", "1"], "GET", undefined],
    ["historico", ["1", "1", "abrir"], "POST", undefined],
    ["configuracao", [], "GET", undefined],
    ["configuracao", [], "PUT", { baseUrl: "https://apmail.example.test" }],
    ["configuracao", ["teste"], "POST", undefined],
    ["usuarios", [], "GET", undefined],
    ["usuarios", [], "PUT", { usuarios: [] }],
    ["usuarios", ["conferir"], "POST", undefined],
    ["usuarios", ["ligar"], "POST", undefined],
    ["envelope", [], "POST", {}],
    ["caixas", ["3154e13e-5314-46b2-9a60-e660c0fe9677"], "POST", undefined],
  ] as const) {
    const acessar = (api: ReturnType<typeof criarApiApmail>, escritorioId: bigint) =>
      api(new Request("http://localhost/api/apmail", {
        method: metodo,
        headers: { origin: "http://localhost", "x-csrf-token": "csrf-ficticio", cookie: "curciol_csrf=csrf-ficticio" },
        body: corpo && JSON.stringify(corpo),
      }), { params: Promise.resolve({ escritorio: String(escritorioId), recurso, caminho: [...caminho] }) });
    expect((await acessar(criarApiApmail(async () => null), unidade.id)).status).toBe(401);
    expect((await acessar(criarApiApmail(async () => ({
      ...sessao, usuario: { ...sessao.usuario, isAdmin: false },
    })), unidade.id)).status).toBe(403);
    expect((await acessar(criarApiApmail(async () => sessao), outra.id)).status).toBe(404);
  }
});

it("09/RN-EML-001 09/RN-EML-023: grava SMTP e assinatura juntos e preserva a senha fora da resposta", async () => {
  vi.stubEnv("APP_URL", "http://localhost");
  vi.stubEnv("APP_ENCRYPTION_KEY", randomBytes(32).toString("hex"));
  const unidade = await criarEscritorio(dbTeste);
  await garantirUsuarioTeste(dbTeste, 1);
  const api = criarApiEmail(async () => ({
    db: dbTeste, escritorioId: Number(unidade.id),
    usuario: { id: 1, nome: "Admin fictício", isAdmin: true, isSocio: false },
    permissoes: new Set(), csrfToken: "csrf-ficticio",
  }));
  const params = { params: Promise.resolve({ escritorio: String(unidade.id), recurso: "smtp" }) };
  const config = {
    host: "smtp.example.test", porta: 587, usuario: "ficticio", senha: "credencial-ficticia",
    emailRemetente: "origem@example.test", nomeRemetente: "Escritório fictício",
  };
  const configurar = (nome: string) => {
    const body = new FormData();
    body.append("config", JSON.stringify(config));
    body.append("assinatura", new File(["<p>Assinatura de teste</p>"], nome));
    return api(new Request("http://localhost/api/email", {
      method: "PUT", body,
      headers: { origin: "http://localhost", "x-csrf-token": "csrf-ficticio", cookie: "curciol_csrf=csrf-ficticio" },
    }), params);
  };
  const consultar = () => api(new Request("http://localhost/api/email"), params);
  expect((await configurar("assinatura.txt")).status).toBe(422);
  expect(await (await consultar()).json()).toEqual({ smtp: null });
  expect((await configurar("assinatura.html")).status).toBe(204);
  const saida = await (await consultar()).json();
  expect(saida).toMatchObject({ smtp: { porta: 587 }, senhaSalva: true, assinatura: { nome: "assinatura.html" } });
  expect(saida.smtp).not.toHaveProperty("senha");
  expect(JSON.stringify(saida)).not.toContain(config.senha);
});

it("11/RN-INT-001 11/RN-INT-002 09/RN-APM-003 09/RN-APM-004 09/RN-APM-006 09/RN-APM-008: revalida a caixa e limpa o envelope se o provedor falhar", async () => {
  vi.stubEnv("APP_ENCRYPTION_KEY", randomBytes(32).toString("hex"));
  const { id: escritorioId } = await criarEscritorio(dbTeste);
  const usuarioId = 1n;
  await garantirUsuarioTeste(dbTeste, Number(usuarioId));
  await dbTeste.update(usuario).set({ email: "pessoal@example.test" }).where(eq(usuario.id, usuarioId));
  await dbTeste.insert(usuarioEscritorio).values({ escritorioId, usuarioId });
  await salvarConfiguracaoApmail(dbTeste, escritorioId, { baseUrl: "https://apmail.example.test", token: "credencial-ficticia" });
  const agora = new Date();
  const ctx = {
    db: dbTeste, escritorioId: Number(escritorioId),
    usuario: { id: Number(usuarioId), nome: "Usuário fictício", isAdmin: false, isSocio: false },
    permissoes: new Set<string>(), requestId: "fixture", agora,
  };
  const id = "3154e13e-5314-46b2-9a60-e660c0fe9677";
  let status = 200;
  const fake = new ApmailFake({
    notificacoes: () => {
      if (status !== 200) throw new ErroApmail(status);
      return {
        totals: { pending: 20, unread: 23 },
        mailboxes: [{ id, name: "Atendimento", pending: 20, unread: 23, url: "/caixas/atendimento" }],
      };
    },
  });
  await dbTeste.insert(apmailConsulta).values([
    { escritorioId, usuarioId, operacao: "envelope", criadoEm: agora },
    { escritorioId, usuarioId, operacao: "caixa", alvo: id, criadoEm: agora },
  ]);
  expect(await processarConsultasApmail(dbTeste, agora, () => fake)).toBe(2);
  const topo = await lerEnvelopeApmail(ctx);
  expect(topo).toEqual({ situacao: "ok", pendentes: 20, naoLidos: 23,
    caixas: [{ id, nome: "Atendimento", email: null, pendentes: 20, naoLidos: 23 }],
  });
  await expect(solicitarConsultaApmail(ctx, "envelope")).resolves.toEqual(topo);
  await dbTeste.update(apmailUsuario).set({ avisos: false })
    .where(and(eq(apmailUsuario.escritorioId, escritorioId), eq(apmailUsuario.usuarioId, usuarioId)));
  expect(await lerEnvelopeApmail(ctx)).toEqual({ situacao: "desligado" });
  expect(await solicitarConsultaApmail(ctx, "envelope")).toEqual({ situacao: "desligado" });
  await dbTeste.update(apmailUsuario).set({ avisos: true })
    .where(and(eq(apmailUsuario.escritorioId, escritorioId), eq(apmailUsuario.usuarioId, usuarioId)));
  const [caixa] = await dbTeste.select().from(apmailConsulta).where(and(
    eq(apmailConsulta.escritorioId, escritorioId), eq(apmailConsulta.operacao, "caixa"),
  ));
  expect(caixa?.resultado?.url).toBe("web+apmail://abrir?caminho=%2Fcaixas%2Fatendimento");
  for (const erro of [429, 503]) {
    status = erro;
    await dbTeste.update(apmailConsulta).set({ concluidaEm: null })
      .where(and(eq(apmailConsulta.escritorioId, escritorioId), eq(apmailConsulta.operacao, "envelope")));
    await processarConsultasApmail(dbTeste, agora, () => fake);
    expect(await lerEnvelopeApmail(ctx)).toEqual(erro === 429 ? topo : { situacao: "indisponivel" });
  }
  await dbTeste.update(apmailConsulta).set({ concluidaEm: null })
    .where(and(eq(apmailConsulta.escritorioId, escritorioId), eq(apmailConsulta.operacao, "envelope")));
  const troca = new ApmailFake();
  troca.notificacoes = async () => {
    await salvarUsuariosApmail(ctx, [{ id: usuarioId, email: "novo@example.test", avisos: true }]);
    return { mailboxes: [{ id }] };
  };
  await processarConsultasApmail(dbTeste, agora, () => troca);
  const [vinculo] = await dbTeste.select().from(apmailUsuario).where(and(
    eq(apmailUsuario.escritorioId, escritorioId), eq(apmailUsuario.usuarioId, usuarioId),
  ));
  expect(vinculo).toMatchObject({ email: "novo@example.test", caixas: [] });
  expect(await lerEnvelopeApmail(ctx)).toEqual({ situacao: "indisponivel" });
});

it("09/RN-APM-020 09/RN-APM-021: salva vínculos normalizados e usa candidatos distintos no vínculo automático", async () => {
  vi.stubEnv("APP_ENCRYPTION_KEY", randomBytes(32).toString("hex"));
  const { id: escritorioId } = await criarEscritorio(dbTeste);
  const usuarioId = 1n;
  await garantirUsuarioTeste(dbTeste, Number(usuarioId));
  await dbTeste.update(usuario).set({ email: "pessoal@example.test", login: "login@example.test" }).where(eq(usuario.id, usuarioId));
  await dbTeste.insert(usuarioEscritorio).values({ escritorioId, usuarioId });
  const [admin] = await dbTeste.insert(grupo).values({ nome: "Admin", codigo: "admin" }).returning();
  await dbTeste.insert(usuarioGrupo).values({ grupoId: admin.id, usuarioId });
  await salvarConfiguracaoApmail(dbTeste, escritorioId, { baseUrl: "https://apmail.example.test", token: "credencial-ficticia" });
  const agora = new Date();
  const ctx = {
    db: dbTeste, escritorioId: Number(escritorioId),
    usuario: { id: Number(usuarioId), nome: "Admin fictício", isAdmin: true, isSocio: false },
    permissoes: new Set<string>(), requestId: "fixture", agora,
  };
  const vinculo = async () => (await dbTeste.select().from(apmailUsuario)
    .where(and(eq(apmailUsuario.escritorioId, escritorioId), eq(apmailUsuario.usuarioId, usuarioId))))[0];
  await expect(salvarUsuariosApmail(ctx, [{ id: usuarioId, email: "inválido", avisos: false }])).rejects.toMatchObject({ status: 422 });
  await salvarUsuariosApmail(ctx, [{ id: usuarioId, email: " PESSOAL@example.test ", avisos: false }]);
  expect(await vinculo()).toMatchObject({ email: null, avisos: false });
  await salvarUsuariosApmail(ctx, [{ id: usuarioId, email: " PRIMARIO@example.test ", avisos: false }]);
  expect(await vinculo()).toMatchObject({ email: "primario@example.test", situacao: null, conferidoEm: null });
  const fake = new ApmailFake({ notificacoes: (email) => {
    if (email !== "login@example.test") throw new ErroApmail(404);
    return { mailboxes: [] };
  } });
  await dbTeste.insert(apmailConsulta).values({ escritorioId, usuarioId, operacao: "ligar", criadoEm: agora });
  await processarConsultasApmail(dbTeste, agora, () => fake);
  expect(fake.chamadas.map(({ email }) => email)).toEqual(["primario@example.test", "pessoal@example.test", "login@example.test"]);
  expect(await vinculo()).toMatchObject({ email: "login@example.test", situacao: true, avisos: false });
});

it("09/RN-EML-015 09/RN-EML-022 09/RN-EML-026: salva assinatura avulsa, ordena anexos e desmarca todos explicitamente", async () => {
  const { id: escritorioId } = await criarEscritorio(dbTeste);
  const usuarioId = 1n;
  await garantirUsuarioTeste(dbTeste, Number(usuarioId));
  const ctx = {
    db: dbTeste, escritorioId: Number(escritorioId),
    usuario: { id: Number(usuarioId), nome: "Usuário fictício", isAdmin: true, isSocio: false },
    permissoes: new Set<string>(), requestId: "fixture", agora: new Date(),
  };
  const base = { descricao: "Modelo fictício", titulo: "Assunto", template: "<p>Olá, {{cliente}}.</p>{{botoes}}",
    tipoTemplate: "EMAIL", categoria: "CONFIRMACAO" } as const;
  await expect(salvarTemplate(dbTeste, escritorioId, { ...base, email: { assinaturaModo: "OUTRA" } }, undefined, usuarioId)).rejects.toMatchObject({ status: 422 });
  const assinatura = await salvarAssinaturaEmail(ctx, "origem@example.test", {
    nome: "assinatura.html", bytes: Buffer.from("<p>Assinatura fictícia</p>"),
  }, "avulsa");
  const primeiro = await salvarAnexoEmail(ctx, { nome: "primeiro.txt", bytes: Buffer.from("primeiro") });
  const segundo = await salvarAnexoEmail(ctx, { nome: "segundo.txt", bytes: Buffer.from("segundo") });
  const modelo = await salvarTemplate(dbTeste, escritorioId, { ...base, email: {
    assinaturaModo: "OUTRA", assinaturaVersaoId: String(assinatura.id), novos: [segundo.id, primeiro.id, segundo.id],
  } }, undefined, usuarioId);
  expect(modelo.assinaturaVersaoId).toBe(assinatura.id);
  const previa = await preverTemplateEmail(ctx, { ...base, email: { assinaturaModo: "OUTRA" } }, modelo.id);
  expect(previa.html).toContain("<mark>{{cliente}}</mark>");
  expect(previa.html).toContain("Assinatura fictícia");
  expect(previa.html).toContain("href=\"#\"");
  expect(previa.anexos.map(({ nomeOriginal }) => nomeOriginal)).toEqual(["segundo.txt", "primeiro.txt"]);
  await salvarTemplate(dbTeste, escritorioId, { ...base, email: { assinaturaModo: "OUTRA", manter: [] } }, modelo.id, usuarioId);
  const extras = await consultarExtrasTemplateEmail(ctx, modelo.id);
  expect(extras).toMatchObject({ assinatura: "assinatura.html", anexos: [] });
  const convertido = await salvarTemplate(dbTeste, escritorioId, { ...base,
    tipoTemplate: "WHATSAPP", categoria: "OUTROS",
  }, modelo.id, usuarioId);
  expect(convertido).toMatchObject({ assinaturaModo: "PADRAO", assinaturaVersaoId: null });
});

it("09/RN-APM-030 09/RN-APM-031: pagina atendimentos e e-mails na mesma ordem, respeitando acesso à caixa", async () => {
  const { id: escritorioId } = await criarEscritorio(dbTeste);
  const usuarioId = 1n;
  const caixaId = "3154e13e-5314-46b2-9a60-e660c0fe9677";
  await garantirUsuarioTeste(dbTeste, Number(usuarioId));
  await dbTeste.insert(usuarioEscritorio).values({ escritorioId, usuarioId });
  await dbTeste.insert(apmailUsuario).values({ escritorioId, usuarioId, caixas: [caixaId] });
  const cliente = await criarCliente(dbTeste, escritorioId, { email: "cliente@example.test" });
  const profissional = await criarProfissional(dbTeste, escritorioId);
  const [tipo] = await dbTeste.insert(tipoAtendimento).values({ nome: "Anotação", codigo: "AVULSO" }).returning();
  await dbTeste.insert(atendimento).values({
    escritorioId, clienteId: cliente.id, profissionalId: profissional.id, tipoAtendimentoId: tipo.id,
    dtInicio: new Date("2026-11-26T12:00:00Z"),
  });
  const [conversa] = await dbTeste.insert(apmailConversa).values({
    escritorioId, threadId: "448dbe10-e6f2-4b5e-901d-266f223aedab",
    caixaId, assunto: "Histórico de e-mail", inicioEm: new Date("2026-11-26T13:00:00Z"),
  }).returning();
  await dbTeste.insert(apmailConversaEmail).values({ escritorioId, conversaId: conversa.id, email: "cliente@example.test" });
  const ctx = {
    db: dbTeste, escritorioId: Number(escritorioId),
    usuario: { id: Number(usuarioId), nome: "Usuário fictício", isAdmin: true, isSocio: false },
    permissoes: new Set<string>(), requestId: "fixture", agora: new Date(),
  };
  const primeira = await listarHistoricoCliente(ctx, cliente.id, { page: 1, pageSize: 1 });
  const segunda = await listarHistoricoCliente(ctx, cliente.id, { page: 2, pageSize: 1 });
  expect(primeira).toMatchObject({ total: 2, itens: [{ tipo: "APMAIL", assunto: "Histórico de e-mail" }] });
  expect(segunda).toMatchObject({ total: 2, itens: [{ tipo: "AVULSO" }] });
  await dbTeste.update(apmailUsuario).set({ caixas: [] }).where(eq(apmailUsuario.escritorioId, escritorioId));
  await expect(listarHistoricoCliente(ctx, cliente.id)).resolves.toMatchObject({ total: 1, itens: [{ tipo: "AVULSO" }] });
});
