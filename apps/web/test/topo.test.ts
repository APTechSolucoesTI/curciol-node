import { eq } from "drizzle-orm";
import { notificacao } from "@curciol/db/schema";
import type { SessaoApi } from "@curciol/core/contexto";
import { afterEach, expect, it, vi } from "vitest";
import {
  criarEscritorio,
  garantirUsuarioTeste,
} from "../../../packages/db/test/fixtures";
import { dbTeste } from "../../../packages/db/test/setup";
import { notificar } from "@curciol/core/notificacoes";
import { ApchatBancoFake } from "@curciol/integrations/apchat";
import { abrirTicketApchat } from "@curciol/core/apchat/historico";
import {
  apchatUsuario,
  apchatWebhookEvento,
  mensagem,
  templateEscritorio,
} from "@curciol/db/schema";
import {
  consultarTopoApchat,
  abrirTopoApchat,
} from "@curciol/core/apchat/topo";
import { criarTopo, criarMarcacaoDeLeitura } from "../src/lib/api/topo";
import {
  criarLeituraDePreferencia,
  criarGravacaoDePreferencia,
} from "../src/lib/api/preferencias";

afterEach(() => vi.unstubAllEnvs());

async function sessao(idUsuario = 1, codigo = "teste"): Promise<SessaoApi> {
  await garantirUsuarioTeste(dbTeste, idUsuario);
  const office = await criarEscritorio(dbTeste, { codigo });
  return {
    db: dbTeste,
    escritorioId: Number(office.id),
    csrfToken: "token-teste",
    usuario: {
      id: idUsuario,
      nome: "Usuário de teste",
      isAdmin: false,
      isSocio: false,
    },
    permissoes: new Set(),
  };
}

const urlBase = "http://localhost/api/topo";
const csrf = {
  origin: "http://localhost",
  "x-csrf-token": "token-teste",
  cookie: "curciol_csrf=token-teste",
};

it("11/RN-INT-001 11/RN-INT-002: explica o bloqueio do APChat sem retornar tickets nem contadores", async () => {
  const ativa = await sessao();
  const ctx = {
    ...ativa,
    agora: new Date("2026-11-28T12:00:00Z"),
    requestId: "integracao",
  };
  const banco = new ApchatBancoFake();
  const config = {
    urlApi: "https://chat.example.test/a9877070-5d29-4ab9-8239-50699d6637d5",
    urlBanco: "postgres://fake.example.test/apchat",
    token: "teste",
  };
  let atual: typeof config | null = null;
  let responde = true;
  const deps = {
    carregar: async () => atual,
    abrirBanco: () => banco,
    testarApi: async () => responde,
  };
  const ler = (s: number) =>
    consultarTopoApchat(
      {
        ...ctx,
        agora: new Date(ctx.agora.getTime() + s * 1000),
      },
      undefined,
      deps,
    );
  const bloqueio = async (
    s: number,
    situacao: string,
    motivo: string,
    rotulo = "Indisponível",
  ) => {
    expect(await ler(s)).toEqual({ situacao, motivo, rotulo });
  };
  await bloqueio(
    0,
    "sem_integracao",
    "A integração com o APChat não está configurada (Escritório › Configurações › APChat). Notificações e acessos bloqueados.",
  );
  atual = { ...config, urlBanco: "" };
  await bloqueio(
    1,
    "sem_servidor",
    "O servidor do APChat da URL do Escritório não tem banco cadastrado na Curciol. Notificações e acessos bloqueados.",
  );
  atual = { ...config, urlApi: "https://chat.example.test/sem-uuid" };
  await bloqueio(
    2,
    "outra_empresa",
    "A integração do Escritório (URL e token) não é da mesma empresa do banco do APChat ligado à Curciol. Notificações e acessos bloqueados até as duas configurações serem da mesma empresa.",
  );
  atual = config;
  await bloqueio(
    3,
    "sem_ligacao",
    "Seu usuário não está vinculado a um usuário do APChat (Administração › Usuários das integrações).",
  );
  await dbTeste.insert(apchatUsuario).values({
    escritorioId: BigInt(ctx.escritorioId),
    usuarioId: 1n,
    apchatUsuarioId: 9n,
    apchatServidor: "chat.example.test",
  });
  const conferir = vi
    .spyOn(banco, "integracaoDaEmpresa")
    .mockRejectedValueOnce(Object.assign(new Error(), { code: "42883" }));
  await bloqueio(
    4,
    "sem_conferencia",
    "Não foi possível conferir se a integração do Escritório é da mesma empresa do banco do APChat (as funções da Curciol no APChat precisam ser atualizadas). Notificações e acessos bloqueados.",
  );
  responde = false;
  await bloqueio(
    64,
    "erro",
    "O APChat não está respondendo. Notificações e acessos ficam bloqueados até a conexão voltar.",
    "Fora de serviço",
  );
  responde = true;
  await bloqueio(
    124,
    "sem_atendente",
    "O usuário do APChat vinculado a você não existe mais no APChat (Administração › Usuários das integrações).",
  );
  await dbTeste
    .update(apchatUsuario)
    .set({ avisos: false })
    .where(eq(apchatUsuario.escritorioId, BigInt(ctx.escritorioId)));
  expect(await ler(125)).toBeNull();
  expect(conferir).toHaveBeenCalledTimes(3);
  banco.programar("conferirTicket", [
    {
      ticket: { id: 7, status: "closed", whatsappId: 14 },
      acessos: { existe: true, canais: [14] },
      config: {},
      carteira: [],
    },
  ]);
  const clique = { ...ctx, agora: new Date(ctx.agora.getTime() + 126_000) };
  await expect(abrirTicketApchat(clique, 7, undefined, deps)).resolves.toBe(
    "web+apchat://ticket/7",
  );
  responde = false;
  await expect(
    abrirTicketApchat(clique, 7, undefined, deps),
  ).rejects.toMatchObject({
    status: 404,
    message:
      "O APChat não está respondendo. Notificações e acessos ficam bloqueados até a conexão voltar.",
  });
});

it("11/RN-INT-003: confere a empresa por 60 segundos e separa as mudanças de conexão", async () => {
  const ativa = await sessao();
  await dbTeste.insert(apchatUsuario).values({
    escritorioId: BigInt(ativa.escritorioId),
    usuarioId: 1n,
    apchatUsuarioId: 9n,
    apchatServidor: "chat.example.test",
  });
  const banco = new ApchatBancoFake();
  const conferir = vi
    .spyOn(banco, "integracaoDaEmpresa")
    .mockResolvedValue(false);
  let urlBanco = "postgres://fake.example.test/a";
  const deps = {
    carregar: async () => ({
      urlApi: "https://chat.example.test/a9877070-5d29-4ab9-8239-50699d6637d5",
      token: "teste",
      urlBanco,
    }),
    abrirBanco: () => banco,
    testarApi: vi.fn(async () => true),
  };
  const ler = (s: number) =>
    consultarTopoApchat(
      {
        ...ativa,
        agora: new Date(Date.UTC(2026, 10, 28, 12, 0, s)),
        requestId: "empresa",
      },
      undefined,
      deps,
    );
  expect(await ler(0)).toMatchObject({ situacao: "outra_empresa" });
  await ler(59);
  expect(conferir).toHaveBeenCalledTimes(1);
  await ler(60);
  expect(conferir).toHaveBeenCalledTimes(2);
  urlBanco = "postgres://fake.example.test/b";
  await ler(61);
  expect(conferir).toHaveBeenCalledTimes(3);
  expect(deps.testarApi).not.toHaveBeenCalled();
});

it("11/RN-INT-004: conserva os acessos por 300 segundos e usa o último conhecido durante falha", async () => {
  const ativa = await sessao();
  await dbTeste.insert(apchatUsuario).values({
    escritorioId: BigInt(ativa.escritorioId),
    usuarioId: 1n,
    apchatUsuarioId: 9n,
    apchatServidor: "chat.example.test",
  });
  const banco = new ApchatBancoFake();
  const ler = (s: number) =>
    consultarTopoApchat(
      {
        ...ativa,
        agora: new Date(Date.UTC(2026, 10, 28, 12, 0, s)),
        requestId: "acessos",
      },
      { banco, servidor: "chat.example.test" },
    );
  banco.programar("ticketsAbertosComUltima", [
    { id: 7, status: "pending", whatsappId: 14 },
  ]);
  banco.programar("acessos", [{ existe: true, canais: [14] }]);
  const acessos = vi.spyOn(banco, "acessos");
  expect(await ler(0)).toMatchObject({ pendentes: [{ id: 7 }] });
  expect(await ler(299)).toMatchObject({ pendentes: [{ id: 7 }] });
  expect(acessos).toHaveBeenCalledTimes(1);
  acessos.mockRejectedValueOnce(new Error("falha simulada"));
  expect(await ler(300)).toMatchObject({ pendentes: [{ id: 7 }] });
  expect(acessos).toHaveBeenCalledTimes(2);
  banco.programar("acessos", []);
  expect(await ler(301)).toMatchObject({ situacao: "sem_atendente" });
  expect(acessos).toHaveBeenCalledTimes(3);
});

it("08/RN-RS-012 08/RN-VI-001: esconde confirmação pendente e revalida o ticket ao abrir no app", async () => {
  const ativa = await sessao();
  const escritorioId = BigInt(ativa.escritorioId);
  await dbTeste.insert(apchatUsuario).values({
    escritorioId,
    usuarioId: 1n,
    apchatUsuarioId: 9n,
    apchatServidor: "chat.example.test",
  });
  const [modelo] = await dbTeste
    .insert(templateEscritorio)
    .values({
      escritorioId,
      chave: "CONFIRMACAO",
      descricao: "Confirma?",
      tipoTemplate: "WHATSAPP",
      categoria: "CONFIRMACAO",
      respostasConfirmar: "Sim",
      respostasCancelar: "Não",
    })
    .returning();
  await dbTeste.insert(mensagem).values({
    escritorioId,
    tipoMensagem: "WHATSAPP",
    templateEscritorioId: modelo.id,
    destino: "5519998765432",
    entrega: "A",
  });
  const banco = new ApchatBancoFake();
  const acessos = {
    canais: [14],
    filas: [],
    perfil: "user",
    configs: {},
    ver_todos: false,
    existe: true,
  };
  banco.programar("acessos", [acessos]);
  const ticket = {
    id: 42,
    status: "pending",
    whatsappId: 14,
    numero: "551998765432",
    nao_respondidas: 1,
  };
  const visivel = { ...ticket, id: 43, numero: "5519998755555" };
  banco.programar("ticketsAbertosComUltima", [
    ticket,
    visivel,
    { ...visivel, id: 44, whatsappId: 15 },
  ]);
  banco.programar("chatNaoLidas", [
    { tipo: "equipe", conversa_id: 90, nome: "Equipe", qtd: 2 },
  ]);
  const origem = { banco, servidor: "chat.example.test" };
  const ctx = { ...ativa, agora: new Date(), requestId: "topo-apchat" };
  const rodar = criarTopo(
    async () => ativa,
    (contexto) => consultarTopoApchat(contexto, origem),
  );
  const topo = await (await rodar(new Request(urlBase))).json();
  expect(topo.apchat).toMatchObject({
    total: 3,
    pendentes: [{ id: 43 }],
    chat: [{ id: 90 }],
  });
  banco.programar("conferirTicket", [
    { ticket, acessos, config: {}, carteira: [] },
  ]);
  await expect(
    abrirTopoApchat(ctx, "ticket", 42, origem),
  ).rejects.toMatchObject({ status: 404 });
  banco.programar("conferirTicket", [
    { ticket: visivel, acessos, config: {}, carteira: [] },
  ]);
  expect(await abrirTopoApchat(ctx, "ticket", 43, origem)).toBe(
    "web+apchat://ticket/43",
  );
  expect(await abrirTopoApchat(ctx, "equipe", 90, origem)).toBe(
    "web+apchat://chat/equipe/90",
  );
});

it("13/RN-PERF-005: usa ETag e devolve 304 enquanto o topo está igual", async () => {
  const ativa = await sessao();
  const executar = criarTopo(async () => ativa);
  const resposta = await executar(new Request(urlBase));
  const etag = resposta.headers.get("etag");
  expect(etag).toBeTruthy();
  expect(
    (
      await executar(
        new Request(urlBase, { headers: { "if-none-match": etag! } }),
      )
    ).status,
  ).toBe(304);
});

it("13/RN-PERF-005: releitura dos tickets reage ao webhook do escritório e à impressão digital", async () => {
  const ativa = await sessao();
  const outra = await sessao(1, "outro-topo");
  const escritorioId = BigInt(ativa.escritorioId);
  await dbTeste.insert(apchatUsuario).values({
    escritorioId,
    usuarioId: 1n,
    apchatUsuarioId: 9n,
    apchatServidor: "chat.example.test",
  });
  const banco = new ApchatBancoFake();
  banco.programar("acessos", [
    {
      canais: [14],
      filas: [],
      perfil: "user",
      configs: {},
      ver_todos: false,
      existe: true,
    },
  ]);
  banco.programar("impressaoTickets", [{ impressao: "primeira" }]);
  const ticket = {
    id: 42,
    status: "pending",
    whatsappId: 14,
    numero: "5519998765432",
    nao_respondidas: 1,
  };
  banco.programar("ticketsAbertosComUltima", [ticket]);
  const origem = { banco, servidor: "chat.example.test" };
  const inicio = new Date("2026-11-26T12:00:00Z");
  const ler = (segundos: number) =>
    consultarTopoApchat(
      {
        ...ativa,
        requestId: "topo-webhook",
        agora: new Date(inicio.getTime() + segundos * 1_000),
      },
      origem,
    );
  const consultas = () =>
    banco.consultas.filter(
      ({ operacao }) => operacao === "ticketsAbertosComUltima",
    );
  expect(await ler(0)).toMatchObject({ pendentes: [{ id: 42 }] });
  banco.programar("ticketsAbertosComUltima", [{ ...ticket, id: 43 }]);
  expect(await ler(3)).toMatchObject({ pendentes: [{ id: 42 }] });
  await dbTeste.insert(apchatWebhookEvento).values({
    escritorioId: BigInt(outra.escritorioId),
    eventoId: "outra-unidade",
    metodo: "message",
    ticketId: 42n,
    recebidoEm: inicio,
  });
  expect(await ler(6)).toMatchObject({ pendentes: [{ id: 42 }] });
  expect(consultas()).toHaveLength(1);
  await dbTeste.insert(apchatWebhookEvento).values({
    escritorioId,
    eventoId: "mensagem-local",
    metodo: "message",
    ticketId: 43n,
    recebidoEm: inicio,
  });
  expect(await ler(12)).toMatchObject({ pendentes: [{ id: 43 }] });
  banco.programar("impressaoTickets", [{ impressao: "segunda" }]);
  banco.programar("ticketsAbertosComUltima", []);
  expect(await ler(18)).toMatchObject({ pendentes: [] });
  expect(consultas()).toHaveLength(3);
  banco.programar("ticketsAbertosComUltima", [ticket]);
  banco.programar("chatNaoLidas", new Error("Chat fictício indisponível."));
  expect(await ler(79)).toMatchObject({
    pendentes: [{ id: 42 }],
    chatIndisponivel: true,
  });
  expect(consultas()).toHaveLength(4);
});

it("10/RN-NOT-004: leitura reduz contagem e só o destinatário do escritório pode marcar", async () => {
  vi.stubEnv("APP_URL", "http://localhost");
  const a = await sessao();
  const b = await sessao(1, "outro");
  await dbTeste.transaction((tx) =>
    notificar(tx, {
      escritorioId: a.escritorioId,
      usuarioIds: [1, 1],
      titulo: "Atualização",
      mensagem: "Mensagem de teste",
    }),
  );
  const topo = criarTopo(async () => a);
  const antes = await topo(new Request(urlBase));
  const conteudo = await antes.json();
  expect(conteudo.notificacoes.naoLidas).toBe(1);
  const { id } = conteudo.notificacoes.itens[0];
  const params = { params: Promise.resolve({ id }) };
  const marcar = () =>
    new Request(urlBase + "/notificacoes/" + id, {
      method: "PATCH",
      headers: csrf,
    });

  const outroUsuario = { ...a, usuario: { ...a.usuario, id: 2 } };
  expect(
    (await criarTopo(async () => outroUsuario)(new Request(urlBase))).status,
  ).toBe(200);
  expect(
    (
      await (
        await criarTopo(async () => outroUsuario)(new Request(urlBase))
      ).json()
    ).notificacoes.itens,
  ).toEqual([]);
  expect(
    (await criarMarcacaoDeLeitura(async () => outroUsuario)(marcar(), params))
      .status,
  ).toBe(404);
  expect(
    (await criarMarcacaoDeLeitura(async () => b)(marcar(), params)).status,
  ).toBe(404);
  expect(
    (await criarMarcacaoDeLeitura(async () => a)(marcar(), params)).status,
  ).toBe(204);

  const depois = await topo(
    new Request(urlBase, {
      headers: { "if-none-match": antes.headers.get("etag")! },
    }),
  );
  expect(depois.status).toBe(200);
  expect((await depois.json()).notificacoes.naoLidas).toBe(0);
});

it("10/RN-NOT-003: notificações futuras só aparecem depois da data", async () => {
  const a = await sessao();
  await dbTeste.transaction((tx) =>
    notificar(tx, {
      escritorioId: a.escritorioId,
      usuarioIds: [1],
      titulo: "Futura",
      mensagem: "",
    }),
  );
  await dbTeste
    .update(notificacao)
    .set({ criadoEm: new Date("2099-01-01") })
    .where(eq(notificacao.escritorioId, BigInt(a.escritorioId)));
  const get = await criarTopo(async () => a)(new Request(urlBase));
  expect((await get.json()).notificacoes.naoLidas).toBe(0);
});

it("13/RN-SEG-001: preferências isoladas por usuário e listKey", async () => {
  vi.stubEnv("APP_URL", "http://localhost");
  const a = await sessao();
  const outro = { ...a, usuario: { ...a.usuario, id: 2 } };
  const params = { params: Promise.resolve({ listKey: "clientes" }) };
  const url = "http://localhost/api/preferencias/clientes";
  const config = {
    order: ["nome", "cidade"],
    visibility: { cidade: false },
    pageSize: 50,
  };
  const gravar = () =>
    new Request(url, {
      method: "PUT",
      headers: csrf,
      body: JSON.stringify(config),
    });

  expect((await criarGravacaoDePreferencia()(gravar(), params)).status).toBe(
    401,
  );
  expect(
    (await criarGravacaoDePreferencia(async () => a)(gravar(), params)).status,
  ).toBe(204);
  const ler = criarLeituraDePreferencia(async () => a);
  expect(await (await ler(new Request(url), params)).json()).toEqual(config);
  expect(
    await (
      await ler(new Request(url), {
        params: Promise.resolve({ listKey: "parceiros" }),
      })
    ).json(),
  ).toBeNull();
  expect(
    await (
      await criarLeituraDePreferencia(async () => outro)(
        new Request(url),
        params,
      )
    ).json(),
  ).toBeNull();
});
