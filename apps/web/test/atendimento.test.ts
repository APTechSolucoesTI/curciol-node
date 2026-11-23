import {
  criarApiAtendimento,
  type AdaptadoresAtendimento,
} from "../src/lib/api/atendimento.ts";
import {
  agenda,
  agendamento,
  atendimento,
  atendimentoHistorico,
  estadoAgenda,
  tipoAtendimento,
  usuario,
  usuarioEscritorio,
} from "@curciol/db/schema";
import { semearAgenda } from "@curciol/db/seed/agenda";
import type { SessaoApi } from "@curciol/core/contexto";
import { eq } from "drizzle-orm";
import { expect, it, vi } from "vitest";
import {
  criarCliente,
  criarContratoTeste,
  criarEscritorio,
  criarProfissional,
} from "../../../packages/db/test/fixtures.ts";
import { dbTeste } from "../../../packages/db/test/setup.ts";

const origem = "http://localhost";
const csrf = "atendimento-teste";

async function preparar(codigo: string) {
  const { id: escritorioId } = await criarEscritorio(dbTeste, { codigo });
  const cliente = await criarCliente(dbTeste, escritorioId, {
    nome: "Cliente " + codigo,
  });
  const profissional = await criarProfissional(dbTeste, escritorioId);
  const [tipo] = await dbTeste
    .insert(tipoAtendimento)
    .values({ codigo: "AVULSO", nome: "Avulso" })
    .onConflictDoUpdate({
      target: tipoAtendimento.codigo,
      set: { nome: "Avulso" },
    })
    .returning();
  const [ficha] = await dbTeste
    .insert(atendimento)
    .values({
      escritorioId,
      clienteId: cliente.id,
      profissionalId: profissional.id,
      tipoAtendimentoId: tipo.id,
    })
    .returning();
  const [ator] = await dbTeste
    .insert(usuario)
    .values({
      nome: "Operador",
      login: codigo,
      senhaHash: "fixture",
      pessoaId: profissional.id,
    })
    .returning();
  await dbTeste
    .insert(usuarioEscritorio)
    .values({ escritorioId, usuarioId: ator.id });
  const sessao: SessaoApi = {
    db: dbTeste,
    escritorioId: Number(escritorioId),
    csrfToken: csrf,
    permissoes: new Set(),
    usuario: {
      id: Number(ator.id),
      nome: ator.nome,
      isAdmin: false,
      isSocio: false,
    },
  };
  return { escritorioId, cliente, ficha, sessao, profissional };
}

function chamar(
  api: ReturnType<typeof criarApiAtendimento>,
  metodo: "GET" | "POST" | "DELETE",
  caminho: string[],
  corpo?: object,
  query = "",
  comCsrf = true,
) {
  return api[metodo](
    new Request(origem + "/api/atendimento/" + caminho.join("/") + query, {
      method: metodo,
      headers: {
        origin: origem,
        ...(comCsrf
          ? { cookie: "curciol_csrf=" + csrf, "x-csrf-token": csrf }
          : {}),
        "content-type": "application/json",
      },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    }),
    { params: Promise.resolve({ caminho }) },
  );
}

it("13/RN-SEG-001 13/RN-SEG-006: exige sessão, programa, CSRF e vínculo por escritório em cada operação com registro", async () => {
  vi.stubEnv("APP_URL", origem);
  try {
    const a = await preparar("atd-api-a");
    const b = await preparar("atd-api-b");
    const fora = String(b.ficha.id);
    const cenarios = [
      ["GET", ["fichas", fora], undefined],
      ["GET", ["fichas", fora, "anexos", "1"], undefined],
      ["GET", ["clientes", String(b.cliente.id)], undefined],
      ["GET", ["fichas", fora, "documentos"], undefined],
      ["GET", ["fichas", fora, "documentos", "1", "pdf"], undefined],
      ["GET", ["fichas", fora, "contratos"], undefined],
      ["POST", ["anotacoes", fora], { clienteId: String(a.cliente.id) }],
      ["POST", ["fichas", fora, "historico"], { historico: "Texto de teste" }],
      ["POST", ["fichas", fora, "documentos"], { modeloId: "1" }],
      ["POST", ["fichas", fora, "documentos", "1", "invalidar"], {}],
      ["POST", ["fichas", fora, "contratos"], { contratoId: "1" }],
      ["POST", ["fichas", fora, "finalizar"], {}],
      ["POST", ["fichas", fora, "reabrir"], {}],
      ["POST", ["agendamentos", fora, "iniciar"], {}],
      ["DELETE", ["fichas", fora, "anexos", "1"], undefined],
    ] as const;
    const anonimo = criarApiAtendimento(async () => null);
    const comum = criarApiAtendimento(async () => a.sessao);
    const autorizado = criarApiAtendimento(async () => ({
      ...a.sessao,
      usuario: { ...a.sessao.usuario, isAdmin: true },
    }));
    for (const [metodo, caminho, corpo] of cenarios) {
      expect((await chamar(anonimo, metodo, [...caminho], corpo)).status).toBe(
        401,
      );
      expect((await chamar(comum, metodo, [...caminho], corpo)).status).toBe(
        403,
      );
      expect(
        (await chamar(autorizado, metodo, [...caminho], corpo)).status,
      ).toBe(404);
    }
    const local = ["fichas", String(a.ficha.id), "historico"];
    const upload = (api: ReturnType<typeof criarApiAtendimento>) => {
      const form = new FormData();
      form.set(
        "arquivo",
        new File(["Texto sintético"], "teste.txt", { type: "text/plain" }),
      );
      const caminho = ["fichas", fora, "anexos"];
      return api.POST(
        new Request(origem + "/api/atendimento/" + caminho.join("/"), {
          method: "POST",
          headers: {
            origin: origem,
            cookie: "curciol_csrf=" + csrf,
            "x-csrf-token": csrf,
          },
          body: form,
        }),
        { params: Promise.resolve({ caminho }) },
      );
    };
    expect((await upload(anonimo)).status).toBe(401);
    expect((await upload(comum)).status).toBe(403);
    expect((await upload(autorizado)).status).toBe(404);
    expect(
      (
        await chamar(
          autorizado,
          "POST",
          local,
          { historico: "Sem CSRF" },
          "",
          false,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await chamar(autorizado, "POST", local, {
          historico: "Entrada",
          campo: true,
        })
      ).status,
    ).toBe(400);
    expect(
      (await chamar(autorizado, "POST", local, { historico: "Entrada válida" }))
        .status,
    ).toBe(200);
    expect(
      (await chamar(autorizado, "GET", ["fichas", String(a.ficha.id)])).status,
    ).toBe(200);
    expect(
      (
        await dbTeste
          .select()
          .from(atendimentoHistorico)
          .where(eq(atendimentoHistorico.escritorioId, a.escritorioId))
      ).map((h) => h.historico),
    ).toEqual(["Entrada válida"]);
  } finally {
    vi.unstubAllEnvs();
  }
});

it("03/RN-ATD-011 03/RN-ATD-017: salva a anotação e o texto inicial antes de bloquear a ficha", async () => {
  const a = await preparar("atd-api-anotacao");
  vi.stubEnv("APP_URL", origem);
  try {
    const api = criarApiAtendimento(async () => ({
      ...a.sessao,
      permissoes: new Set(["atendimento:criar"]),
    }));
    const r = await chamar(api, "POST", ["anotacoes"], {
      clienteId: String(a.cliente.id),
      historico: "Consulta registrada",
      procedimentos: [],
    });
    expect(r.status).toBe(200);
    const registro = await r.json();
    expect(registro).toMatchObject({ situacao: "finalizado" });
    expect(
      await dbTeste
        .select()
        .from(atendimentoHistorico)
        .where(eq(atendimentoHistorico.atendimentoId, BigInt(registro.id))),
    ).toEqual([expect.objectContaining({ historico: "Consulta registrada" })]);
  } finally {
    vi.unstubAllEnvs();
  }
});

it("03/RN-ATD-010 13/RN-SEG-003: aplica os mesmos filtros nas três exportações e rejeita ordenação desconhecida", async () => {
  const a = await preparar("atd-api-exportar");
  const b = await preparar("atd-api-outro");
  for (const f of [a, b]) {
    await dbTeste.transaction(async (tx) => {
      await semearAgenda(tx, f.escritorioId);
      const [g] = await tx
        .insert(agenda)
        .values({
          escritorioId: f.escritorioId,
          profissionalId: f.profissional.id,
          nome: "Agenda " + f.cliente.nome,
        })
        .returning();
      const [estado] = await tx
        .select()
        .from(estadoAgenda)
        .where(eq(estadoAgenda.escritorioId, f.escritorioId));
      await tx.insert(agendamento).values({
        escritorioId: f.escritorioId,
        clienteId: f.cliente.id,
        agendaId: g.id,
        estadoAgendaId: estado.id,
        dtInicial: new Date("2026-11-21T13:00:00Z"),
        dtFinal: new Date("2026-11-21T13:30:00Z"),
      });
    });
  }
  const api = criarApiAtendimento(async () => ({
    ...a.sessao,
    permissoes: new Set(["atendimento:ver", "atendimento:exportar"]),
  }));
  const somenteLeitura = criarApiAtendimento(async () => ({
    ...a.sessao,
    permissoes: new Set(["atendimento:ver"]),
  }));
  expect(
    (await chamar(api, "GET", ["lista"], undefined, "?sort=inesperado")).status,
  ).toBe(400);
  expect(
    (
      await chamar(
        somenteLeitura,
        "GET",
        ["exportacao"],
        undefined,
        "?formato=csv",
      )
    ).status,
  ).toBe(403);
  const lista = await chamar(api, "GET", ["lista"], undefined, "?q=exportar");
  expect(await lista.json()).toMatchObject({
    total: 1,
    itens: [{ cliente: a.cliente.nome }],
  });
  for (const [formato, prefixo] of [
    ["csv", '"Agendamento"'],
    ["pdf", "%PDF"],
    ["xlsx", "PK"],
  ]) {
    const r = await chamar(
      api,
      "GET",
      ["exportacao"],
      undefined,
      "?q=exportar&formato=" + formato,
    );
    expect(r.status).toBe(200);
    const bytes = Buffer.from(await r.arrayBuffer());
    if (formato === "csv") {
      const texto = bytes.toString("utf8").replace(/^\ufeff/, "");
      expect(texto.startsWith(prefixo)).toBe(true);
      expect(texto).toContain(a.cliente.nome);
      expect(texto).not.toContain(b.cliente.nome);
    } else
      expect(bytes.subarray(0, prefixo.length).toString("ascii")).toBe(prefixo);
  }
}, 15_000);

it("03/RN-ATD-033 03/RN-ATD-035 03/RN-ATD-037: liga os formulários à geração e ao vínculo com adaptadores simulados", async () => {
  const a = await preparar("atd-api-integracoes");
  await criarContratoTeste(dbTeste, a.escritorioId, { id: 21n });
  vi.stubEnv("APP_URL", origem);
  try {
    const listarDocumentos = vi.fn().mockResolvedValue([]);
    const gerar = vi.fn().mockResolvedValue(17n);
    const invalidar = vi.fn().mockResolvedValue(undefined);
    const escopo = {
      atendimentoId: a.ficha.id,
      clienteId: a.cliente.id,
      escritorioId: a.escritorioId,
    };
    const porta: AdaptadoresAtendimento = {
      documentos: {
        listar: listarDocumentos,
        listarModelos: async () => [
          { id: 7n, nome: "Declaração", ativo: true, aplicacao: "atendimento" },
        ],
        validar: async () => null,
        gerar,
        obter: async () => ({
          id: 17n,
          atendimentoId: a.ficha.id,
          escritorioId: a.escritorioId,
          pdfId: null,
          docxId: null,
        }),
        invalidar,
      },
      contratos: {
        listar: async (_, dados) => {
          expect(dados).toEqual(escopo);
          return [{ id: 21n, numero: "21", objeto: "Contrato de teste" }];
        },
        existe: async (_, dados) =>
          dados.clienteId === a.cliente.id &&
          dados.escritorioId === a.escritorioId &&
          dados.contratoId === 21n,
      },
    };
    const admin = {
      ...a.sessao,
      usuario: { ...a.sessao.usuario, isAdmin: true },
    };
    const api = criarApiAtendimento(async () => admin, porta);
    const base = ["fichas", String(a.ficha.id)];
    const documento = [...base, "documentos"];
    const contratos = [...base, "contratos"];
    expect(
      (await (await chamar(api, "GET", documento)).json()).modelos[0].nome,
    ).toBe("Declaração");
    expect(listarDocumentos).toHaveBeenCalledWith(dbTeste, escopo);
    expect(
      await (await chamar(api, "POST", documento, { modeloId: "7" })).json(),
    ).toEqual(["17"]);
    expect(gerar).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ modeloId: 7n }),
    );
    expect(
      (await chamar(api, "POST", [...documento, "17", "invalidar"], {})).status,
    ).toBe(204);
    expect(invalidar).toHaveBeenCalledOnce();
    expect(
      (await (await chamar(api, "GET", contratos)).json()).itens[0].id,
    ).toBe("21");
    expect(
      await (await chamar(api, "POST", contratos, { contratoId: "21" })).json(),
    ).toMatchObject({ contratoId: "21" });
    expect(
      (
        await chamar(
          criarApiAtendimento(async () => admin),
          "POST",
          documento,
          { modeloId: "7" },
        )
      ).status,
    ).toBe(503);
  } finally {
    vi.unstubAllEnvs();
  }
});
