import {
  agenda,
  auditoria,
  notificacao,
  publicacao,
  tarefaStatus,
  usuarioEscritorio,
} from "@curciol/db/schema";
import type { SessaoApi } from "@curciol/core/contexto";
import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  criarEscritorio,
  criarPessoa,
  garantirUsuarioTeste,
} from "../../../packages/db/test/fixtures";
import { dbTeste } from "../../../packages/db/test/setup";
import { criarApiTarefas } from "../src/lib/api/tarefas";
import { criarApiProcessos } from "../src/lib/api/processos";

beforeEach(() => vi.stubEnv("APP_URL", "http://localhost"));
afterEach(() => vi.unstubAllEnvs());

const csrf = {
  origin: "http://localhost",
  "x-csrf-token": "token-tarefas",
  cookie: "curciol_csrf=token-tarefas",
  "content-type": "application/json",
};

async function unidade(codigo: string) {
  const { id: escritorioId } = await criarEscritorio(dbTeste, { codigo });
  for (const id of [1, 2]) {
    await garantirUsuarioTeste(dbTeste, id);
    await dbTeste
      .insert(usuarioEscritorio)
      .values({ escritorioId, usuarioId: BigInt(id) });
  }
  const [, final] = await dbTeste
    .insert(tarefaStatus)
    .values([
      {
        escritorioId,
        nome: "A fazer",
        kanban: 1,
        cor: "#1686A7",
        inicial: true,
      },
      { escritorioId, nome: "Concluída", kanban: 2, cor: "#1686A7", fim: true },
    ])
    .returning();
  const [edital] = await dbTeste
    .insert(publicacao)
    .values({ escritorioId })
    .returning();
  const profissional = await criarPessoa(dbTeste, escritorioId);
  const [reserva] = await dbTeste
    .insert(agenda)
    .values({ escritorioId, nome: "Agenda", profissionalId: profissional.id })
    .returning();
  const sessao: SessaoApi = {
    db: dbTeste,
    escritorioId: Number(escritorioId),
    csrfToken: "token-tarefas",
    usuario: { id: 1, nome: "Operador", isAdmin: false, isSocio: false },
    permissoes: new Set([
      "tarefas:ver",
      "tarefas:criar",
      "tarefas:exportar",
      "tarefas-kanban:ver",
      "tarefas-gantt:ver",
      "dashboard-agendamento:ver",
      "dashboard-atendimento:ver",
    ]),
  };
  return { sessao, final, edital, reserva };
}

function chamar(
  sessao: SessaoApi | null,
  caminho: string[],
  entrada?: unknown,
  query = "",
) {
  const api = criarApiTarefas(async () => sessao);
  const metodo = entrada === undefined ? "GET" : "POST";
  return api[metodo](
    new Request("http://localhost/api/tarefas/" + caminho.join("/") + query, {
      method: metodo,
      headers: csrf,
      body: entrada === undefined ? undefined : JSON.stringify(entrada),
    }),
    { params: Promise.resolve({ caminho }) },
  );
}

const nova = {
  titulo: "Revisar publicação",
  usuarioDestinatarioId: "1",
  prazoEntrega: "2099-11-20",
};

it("13/RN-SEG-001 10/RN-TAR-009: exige ação própria para trocar líderes e audita o conjunto local", async () => {
  const local = await unidade("config-tarefas-local");
  const outro = await unidade("config-tarefas-outro");
  const configurar = "configuracoes-tarefas-configuracao";
  const status = "configuracoes-tarefas-status-de-tarefas";
  const permissaoBase = new Set([
    configurar + ":ver",
    configurar + ":editar",
    status + ":ver",
    status + ":editar",
    status + ":exportar",
  ]);
  const operador = { ...local.sessao, permissoes: permissaoBase };
  const tarefaConfig = {
    temDtvalidacao: true,
    dtvalidacaoObrigatoria: true,
    masterIds: ["2"],
  };
  expect((await chamar(null, ["configuracao"], tarefaConfig)).status).toBe(401);
  expect((await chamar(operador, ["configuracao"], tarefaConfig)).status).toBe(
    403,
  );
  const comPermissao = {
    ...operador,
    permissoes: new Set([...permissaoBase, configurar + ":gerenciar-masters"]),
  };
  expect(
    (
      await chamar(comPermissao, ["configuracao"], {
        ...tarefaConfig,
        masterIds: ["9999"],
      })
    ).status,
  ).toBe(404);
  expect(
    (await chamar(comPermissao, ["configuracao"], tarefaConfig)).status,
  ).toBe(200);
  expect(
    await (await chamar(comPermissao, ["configuracao"])).json(),
  ).toMatchObject({ masterIds: ["2"] });
  const [evento] = await dbTeste
    .select()
    .from(auditoria)
    .where(
      and(
        eq(auditoria.escritorioId, BigInt(local.sessao.escritorioId)),
        eq(auditoria.entidade, "tarefa_usuario_master"),
      ),
    );
  expect(evento.depois).toMatchObject({ usuarioIds: ["2"] });
  const dados = {
    nome: "Ajuste",
    cor: "#1686A7",
    kanban: 2,
    fim: true,
    cancelado: false,
    inicial: false,
  };
  expect(
    (await chamar(operador, ["status", String(outro.final.id)], dados)).status,
  ).toBe(404);
  expect(
    (
      await chamar(operador, ["status", "exportar"], undefined, "?formato=csv")
    ).headers.get("content-type"),
  ).toContain("text/csv");
});

it("10/RN-NOT-004: lista e alterna somente notificações do destinatário no escritório ativo", async () => {
  const local = await unidade("notificacao-tarefas-local");
  const externo = await unidade("notificacao-tarefas-externo");
  const escritorioId = BigInt(local.sessao.escritorioId);
  const [aviso] = await dbTeste
    .insert(notificacao)
    .values([
      {
        escritorioId,
        usuarioId: 1n,
        titulo: "Revisão",
        mensagem: "Tarefa atribuída",
        criadoPor: 2n,
        criadoEm: new Date("2026-01-01T10:00:00Z"),
      },
      {
        escritorioId,
        usuarioId: 2n,
        titulo: "Outro operador",
        mensagem: "Não deve aparecer",
        criadoEm: new Date("2026-01-01T10:00:00Z"),
      },
    ])
    .returning();
  expect((await chamar(null, ["notificacoes"])).status).toBe(401);
  expect(
    await (
      await chamar(local.sessao, ["notificacoes"], undefined, "?titulo=Revisao")
    ).json(),
  ).toMatchObject({
    total: 1,
    itens: [{ id: String(aviso.id), lidaEm: null }],
  });
  const caminho = ["notificacoes", String(aviso.id)];
  expect((await chamar(externo.sessao, caminho, { lida: true })).status).toBe(
    404,
  );
  expect(
    (
      await chamar(
        { ...local.sessao, usuario: { ...local.sessao.usuario, id: 2 } },
        caminho,
        { lida: true },
      )
    ).status,
  ).toBe(404);
  expect((await chamar(local.sessao, caminho, { lida: true })).status).toBe(
    204,
  );
  expect((await chamar(local.sessao, caminho, { lida: false })).status).toBe(
    204,
  );
  expect(
    await (await chamar(local.sessao, ["notificacoes"])).json(),
  ).toMatchObject({ total: 1, itens: [{ lidaEm: null }] });
});

it("13/RN-SEG-001 10/RN-TAR-011: protege as rotas de tarefas e confirma a entrega pelo fluxo próprio", async () => {
  const local = await unidade("tarefas-api-local");
  const externo = await unidade("tarefas-api-externo");
  const naoAutorizada = { ...local.sessao, permissoes: new Set<string>() };
  expect((await chamar(null, [], nova)).status).toBe(401);
  expect((await chamar(naoAutorizada, [], nova)).status).toBe(403);
  expect(
    (
      await chamar(local.sessao, [], {
        ...nova,
        publicacaoId: String(externo.edital.id),
      })
    ).status,
  ).toBe(404);
  const resposta = await chamar(local.sessao, [], {
    ...nova,
    publicacaoId: String(local.edital.id),
  });
  expect(resposta.status).toBe(200);
  const { id } = await resposta.json();
  const publicacoes = criarApiProcessos(async () => ({
    ...local.sessao,
    permissoes: new Set([...local.sessao.permissoes, "publicacoes:ver"]),
  }));
  const paginaPublicacoes = await publicacoes.GET(
    new Request(
      "http://localhost/api/processos/publicacoes?tratamento=andamento",
    ),
    { params: Promise.resolve({ recurso: "publicacoes" }) },
  );
  expect(await paginaPublicacoes.json()).toMatchObject({
    itens: [{ id: String(local.edital.id), status: "Em andamento" }],
    contadores: { naoTratado: 0 },
  });
  for (const caminho of [[], ["kanban"], ["gantt"]]) {
    const query = "?ids=" + id;
    expect((await chamar(null, caminho, undefined, query)).status).toBe(401);
    expect(
      (await chamar(naoAutorizada, caminho, undefined, query)).status,
    ).toBe(403);
    expect(
      await (await chamar(externo.sessao, caminho, undefined, query)).json(),
    ).toMatchObject({ total: 0, itens: [] });
    expect(
      await (await chamar(local.sessao, caminho, undefined, query)).json(),
    ).toMatchObject({ total: 1, itens: [{ id }] });
  }
  expect((await chamar(local.sessao, ["gantt"], {})).status).toBe(404);
  for (const [caminho, corpo] of [
    [[id], undefined],
    [[id, "editar"], nova],
    [[id, "status"], { statusId: String(local.final.id) }],
    [[id, "comentario"], { texto: "Revisado" }],
    [[id, "horas"], { inicio: "2026-11-27T11:00:00Z" }],
    [[id, "arquivo"], { arquivar: true }],
    [[id, "excluir"], {}],
    [[id, "entrega"], {}],
  ] as const) {
    expect((await chamar(null, [...caminho], corpo)).status).toBe(401);
    expect((await chamar(naoAutorizada, [...caminho], corpo)).status).toBe(403);
    expect((await chamar(externo.sessao, [...caminho], corpo)).status).toBe(
      404,
    );
  }
  const movimento = await chamar(local.sessao, [id, "status"], {
    statusId: String(local.final.id),
  });
  expect(await movimento.json()).toMatchObject({
    confirmarEntregaPublicacaoId: String(local.edital.id),
  });
  expect((await chamar(local.sessao, [id, "entrega"], {})).status).toBe(200);
  const selecao = "?ids=" + id;
  expect((await chamar(null, ["imprimir"], undefined, selecao)).status).toBe(
    401,
  );
  expect(
    (await chamar(naoAutorizada, ["imprimir"], undefined, selecao)).status,
  ).toBe(403);
  expect(
    (await chamar(local.sessao, ["imprimir"], undefined, selecao)).headers.get(
      "content-type",
    ),
  ).toContain("application/pdf");
  expect(
    (await chamar(externo.sessao, ["imprimir"], undefined, selecao)).status,
  ).toBe(404);
});

it("13/RN-SEG-001 10/RN-PRF-001: mantém filtros dos painéis e preferências no escritório ativo", async () => {
  const local = await unidade("dashboard-api-local");
  const externo = await unidade("dashboard-api-externo");
  for (const painel of ["agendamento", "atendimento"]) {
    const rota = ["dashboard", painel];
    const query = "?agendaId=" + local.reserva.id;
    expect((await chamar(null, rota, undefined, query)).status).toBe(401);
    expect(
      (
        await chamar(
          { ...local.sessao, permissoes: new Set() },
          rota,
          undefined,
          query,
        )
      ).status,
    ).toBe(403);
    expect((await chamar(externo.sessao, rota, undefined, query)).status).toBe(
      404,
    );
    expect(
      (await chamar(local.sessao, rota, undefined, "?mes=13")).status,
    ).toBe(400);
  }
  expect(
    await (await chamar(local.sessao, ["preferencias"])).json(),
  ).toMatchObject({ zoom: 100, menuFixado: false });
  expect(
    (
      await chamar(local.sessao, ["preferencias"], {
        zoom: 110,
        menuFixado: true,
      })
    ).status,
  ).toBe(200);
  expect(
    await (await chamar(externo.sessao, ["preferencias"])).json(),
  ).toMatchObject({ zoom: 100, menuFixado: false });
});
