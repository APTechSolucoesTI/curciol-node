import {
  agenda,
  agendaExcecao,
  agendamento,
  bloqueio,
  compromisso,
  convidadoCompromisso,
  estadoAgenda,
  tipoCompromisso,
  usuario,
  usuarioEscritorio,
} from "@curciol/db/schema";
import { semearAgenda } from "@curciol/db/seed/agenda";
import { and, eq } from "drizzle-orm";
import { expect, it } from "vitest";
import {
  criarCliente,
  criarEscritorio,
  criarProfissional,
} from "../../../packages/db/test/fixtures.ts";
import { dbTeste } from "../../../packages/db/test/setup.ts";
import { criarApiAgenda } from "../src/lib/api/agenda.ts";
import {
  emitirLinkAgendamento,
  limitarLinkAgendamento,
  responderLinkAgendamento,
  verLinkAgendamento,
} from "@curciol/core/agenda/link";

async function fixture(codigo: string) {
  const { id: escritorioId } = await criarEscritorio(dbTeste, { codigo });
  const profissional = await criarProfissional(dbTeste, escritorioId);
  const cliente = await criarCliente(dbTeste, escritorioId);
  await dbTeste.transaction((tx) => semearAgenda(tx, escritorioId));
  const [calendario] = await dbTeste
    .insert(agenda)
    .values({
      escritorioId,
      nome: "Agenda de teste",
      profissionalId: profissional.id,
    })
    .returning();
  const [estado] = await dbTeste
    .select()
    .from(estadoAgenda)
    .where(
      and(
        eq(estadoAgenda.escritorioId, escritorioId),
        eq(estadoAgenda.codigo, "agendado"),
      ),
    );
  const [registro] = await dbTeste
    .insert(agendamento)
    .values({
      escritorioId,
      clienteId: cliente.id,
      agendaId: calendario.id,
      estadoAgendaId: estado.id,
      dtInicial: new Date("2026-11-23T13:00:00Z"),
      dtFinal: new Date("2026-11-23T13:30:00Z"),
    })
    .returning();
  return { escritorioId, registro, profissional, calendario };
}

it("13/RN-SEG-001 02/RN-AG-080: as rotas exigem sessão, programa e escopo do escritório", async () => {
  const a = await fixture("agenda-api-a");
  const b = await fixture("agenda-api-b");
  const ctx = {
    db: dbTeste,
    escritorioId: Number(a.escritorioId),
    permissoes: new Set<string>(),
    usuario: { id: 1, nome: "Operador", isAdmin: false, isSocio: false },
  };
  const recursos = {
    params: Promise.resolve({
      recurso: "agendamentos",
      caminho: [String(b.registro.id)],
    }),
  };
  const url = "http://localhost/api/agenda/agendamentos/" + b.registro.id;
  expect(
    (await criarApiAgenda(async () => null).GET(new Request(url), recursos))
      .status,
  ).toBe(401);
  expect(
    (await criarApiAgenda(async () => ctx).GET(new Request(url), recursos))
      .status,
  ).toBe(403);
  ctx.permissoes.add("agenda:ver");
  expect(
    (await criarApiAgenda(async () => ctx).GET(new Request(url), recursos))
      .status,
  ).toBe(404);
});

it("13/RN-SEG-006 02/RN-AG-070 02/RN-AG-071: leitura mantém o estado e só uma resposta pode consumir o link", async () => {
  const f = await fixture("agenda-link");
  const contexto = {
    agora: new Date("2026-11-22T15:00:00Z"),
    requestId: "link-teste",
  };
  const token = await emitirLinkAgendamento(
    dbTeste,
    f.escritorioId,
    f.registro.id,
    "confirmar",
    contexto.agora,
  );
  await expect(
    verLinkAgendamento(dbTeste, token, "confirmar", contexto.agora),
  ).resolves.toMatchObject({ estado: "agendado" });
  expect(
    await verLinkAgendamento(dbTeste, token, "confirmar", contexto.agora),
  ).not.toHaveProperty("observacao");
  await expect(
    verLinkAgendamento(dbTeste, token, "cancelar", contexto.agora),
  ).rejects.toMatchObject({ status: 404 });
  await expect(
    verLinkAgendamento(dbTeste, token, "confirmar", contexto.agora),
  ).resolves.toMatchObject({ estado: "agendado" });
  const respostas = await Promise.allSettled([
    responderLinkAgendamento(dbTeste, contexto, token, "confirmar"),
    responderLinkAgendamento(dbTeste, contexto, token, "confirmar"),
  ]);
  expect(respostas.filter((v) => v.status === "fulfilled")).toHaveLength(1);
  expect(respostas).toContainEqual({
    status: "fulfilled",
    value: { estado: "confirmado" },
  });
});

it("02/RN-AG-020 02/RN-AG-021: exige confirmação para remover exceção e protege horários confirmados", async () => {
  const f = await fixture("agenda-remover-excecao");
  const [operador] = await dbTeste
    .insert(usuario)
    .values({
      nome: "Operador de teste",
      login: "agenda-remover-excecao",
      senhaHash: "fixture",
      pessoaId: f.profissional.id,
    })
    .returning();
  await dbTeste
    .insert(usuarioEscritorio)
    .values({ escritorioId: f.escritorioId, usuarioId: operador.id });
  const faixa = {
    escritorioId: f.escritorioId,
    agendaId: f.calendario.id,
    dtInicio: f.registro.dtInicial,
    dtFinal: f.registro.dtFinal,
    observacao: "Período excepcional",
  };
  const [excecao] = await dbTeste
    .insert(agendaExcecao)
    .values(faixa)
    .returning();
  const [intervalo] = await dbTeste.insert(bloqueio).values(faixa).returning();
  const { excluirPeriodoAgenda } = await import("@curciol/core/agenda/periodo");
  const ctx = {
    db: dbTeste,
    escritorioId: Number(f.escritorioId),
    permissoes: new Set<string>(),
    usuario: {
      id: Number(operador.id),
      nome: "Operador",
      isAdmin: true,
      isSocio: false,
    },
    agora: new Date("2026-11-22T15:00:00Z"),
    requestId: "teste",
  };
  await expect(
    excluirPeriodoAgenda(ctx, "excecao", excecao.id),
  ).rejects.toMatchObject({ codigo: "confirmar_exclusao_excecao" });
  const token = await emitirLinkAgendamento(
    dbTeste,
    f.escritorioId,
    f.registro.id,
    "confirmar",
    ctx.agora,
  );
  await responderLinkAgendamento(dbTeste, ctx, token, "confirmar");
  await expect(
    excluirPeriodoAgenda(ctx, "excecao", excecao.id, true),
  ).rejects.toMatchObject({ codigo: "excecao_com_agendamento_confirmado" });
  await expect(
    excluirPeriodoAgenda(ctx, "bloqueio", intervalo.id),
  ).resolves.toMatchObject({ excluidoEm: ctx.agora });
});

it("02/RN-AG-071: assina a finalidade do cancelamento e expira no início do agendamento", async () => {
  const f = await fixture("agenda-link-cancelar");
  const agora = new Date("2026-11-22T15:00:00Z");
  const token = await emitirLinkAgendamento(
    dbTeste,
    f.escritorioId,
    f.registro.id,
    "cancelar",
    agora,
  );
  await expect(
    verLinkAgendamento(dbTeste, token, "cancelar", f.registro.dtInicial),
  ).rejects.toMatchObject({ status: 404 });
  await expect(
    responderLinkAgendamento(
      dbTeste,
      { agora, requestId: "cancelar" },
      token,
      "cancelar",
    ),
  ).resolves.toEqual({ estado: "cancelado" });
});

it("02/RN-AG-080: busca e pagina por agenda do profissional com nome sem acento", async () => {
  const f = await fixture("agenda-lista-autorizada");
  const alheio = await fixture("agenda-lista-isolada");
  const { pessoa } = await import("@curciol/db/schema");
  const [operador] = await dbTeste
    .insert(usuario)
    .values({
      nome: "Operador",
      login: "agenda-lista-autorizada",
      senhaHash: "fixture",
      pessoaId: f.profissional.id,
    })
    .returning();
  await dbTeste
    .insert(usuarioEscritorio)
    .values({ escritorioId: f.escritorioId, usuarioId: operador.id });
  await dbTeste
    .update(pessoa)
    .set({ nome: "Márcia de Teste", nomeBusca: "marcia de teste" })
    .where(
      and(
        eq(pessoa.escritorioId, f.escritorioId),
        eq(pessoa.id, f.registro.clienteId),
      ),
    );
  const ctx = {
    db: dbTeste,
    escritorioId: Number(f.escritorioId),
    permissoes: new Set(["agendamentos:ver"]),
    usuario: {
      id: Number(operador.id),
      nome: "Operador",
      isAdmin: false,
      isSocio: false,
    },
  };
  const api = criarApiAgenda(async () => ctx);
  const chamada = { params: Promise.resolve({ recurso: "agendamentos" }) };
  const lista = await api.GET(
    new Request(
      "http://localhost/api/agenda/agendamentos?q=marcia&inicio=2026-11-23&pageSize=10",
    ),
    chamada,
  );
  expect(lista.status).toBe(200);
  expect(await lista.json()).toMatchObject({
    total: 1,
    page: 1,
    itens: [{ cliente: "Márcia de Teste" }],
  });
  const outroCliente = await criarCliente(dbTeste, f.escritorioId, {
    nome: "Segundo cliente",
  });
  const [segundo] = await dbTeste
    .insert(agendamento)
    .values({
      escritorioId: f.escritorioId,
      clienteId: outroCliente.id,
      agendaId: f.calendario.id,
      estadoAgendaId: f.registro.estadoAgendaId,
      dtInicial: new Date("2026-11-23T14:00:00Z"),
      dtFinal: new Date("2026-11-23T14:30:00Z"),
    })
    .returning();
  for (const recurso of ["agendamentos", "calendario"]) {
    const params = new URLSearchParams({
      inicio: "2026-11-23",
      fim: "2026-11-23",
    });
    for (const clienteId of [
      f.registro.clienteId,
      outroCliente.id,
      alheio.registro.clienteId,
    ])
      params.append("clientes", String(clienteId));
    const resposta = await api.GET(
      new Request(`http://localhost/api/agenda/${recurso}?${params}`),
      {
        params: Promise.resolve({ recurso }),
      },
    );
    expect(resposta.status).toBe(200);
    const { itens } = await resposta.json();
    expect(
      itens.map((item: { registro: { id: string } }) => item.registro.id),
    ).toEqual([String(f.registro.id), String(segundo.id)]);
  }
  const [titular] = await dbTeste
    .insert(agenda)
    .values({
      escritorioId: f.escritorioId,
      profissionalId: (await criarProfissional(dbTeste, f.escritorioId)).id,
      nome: "Agenda anfitriã",
    })
    .returning();
  const [tipo] = await dbTeste
    .insert(tipoCompromisso)
    .values({ escritorioId: f.escritorioId, nome: "Reunião" })
    .returning();
  const [reuniao] = await dbTeste
    .insert(compromisso)
    .values({
      escritorioId: f.escritorioId,
      agendaId: titular.id,
      tipoCompromissoId: tipo.id,
      dtInicio: new Date("2026-11-23T15:00:00Z"),
      dtFinal: new Date("2026-11-23T16:00:00Z"),
    })
    .returning();
  await dbTeste.insert(convidadoCompromisso).values({
    escritorioId: f.escritorioId,
    compromissoId: reuniao.id,
    agendaId: f.calendario.id,
  });
  const calendario = await api.GET(
    new Request(
      `http://localhost/api/agenda/calendario?inicio=2026-11-23&fim=2026-11-23&agendas=${f.calendario.id}`,
    ),
    { params: Promise.resolve({ recurso: "calendario" }) },
  );
  expect(calendario.status).toBe(200);
  expect(await calendario.json()).toMatchObject({
    agendas: [{ propria: true, agenda: { id: String(f.calendario.id) } }],
    compromissos: [
      {
        registro: { id: String(reuniao.id) },
        convidados: [String(f.calendario.id)],
      },
    ],
  });
  expect(
    (
      await api.GET(
        new Request(
          "http://localhost/api/agenda/agendamentos?agendas=" +
            alheio.calendario.id,
        ),
        chamada,
      )
    ).status,
  ).toBe(404);
});

it("limita a origem do link com concorrência e reabre na próxima janela", async () => {
  const agora = new Date("2026-11-22T15:00:00Z");
  const tentativas = await Promise.all(
    Array.from({ length: 121 }, () =>
      limitarLinkAgendamento(dbTeste, "192.0.2.15", agora),
    ),
  );
  expect(tentativas.filter(Boolean)).toHaveLength(120);
  expect(await limitarLinkAgendamento(dbTeste, "192.0.2.16", agora)).toBe(true);
  expect(
    await limitarLinkAgendamento(
      dbTeste,
      "192.0.2.15",
      new Date("2026-11-22T15:01:00Z"),
    ),
  ).toBe(true);
});
