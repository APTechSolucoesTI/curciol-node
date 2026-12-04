import { expect, it, vi } from "vitest";
import type { SessaoApi } from "@curciol/core/contexto";
import { contratoPagamentoEvento, usuario } from "@curciol/db/schema";
import { contratoConfig, contratoRepasse } from "@curciol/db/schema";
import { eq } from "drizzle-orm";
import {
  criarCliente,
  criarContratoTeste,
  criarEscritorio,
  criarProfissional,
  garantirUsuarioTeste,
} from "../../../packages/db/test/fixtures.ts";
import { dbTeste } from "../../../packages/db/test/setup.ts";
import { criarApiContratos } from "../src/lib/api/contratos";

const base = "http://localhost/api/contratos";

function chamar(
  api: ReturnType<typeof criarApiContratos>,
  recurso: string,
  caminho: string[],
  dados?: object,
) {
  const metodo = dados ? "POST" : "GET";
  return api[metodo](
    new Request(base + "/" + [recurso, ...caminho].join("/"), {
      method: metodo,
      headers: {
        origin: "http://localhost",
        "content-type": "application/json",
        "x-csrf-token": "contratos-teste",
        cookie: "curciol_csrf=contratos-teste",
      },
      ...(dados && { body: JSON.stringify(dados) }),
    }),
    { params: Promise.resolve({ recurso, caminho }) },
  );
}

async function preparar() {
  await garantirUsuarioTeste(dbTeste, 81);
  const local = await criarEscritorio(dbTeste, { codigo: "contratos-local" });
  const externo = await criarEscritorio(dbTeste, {
    codigo: "contratos-externo",
  });
  const outroContrato = await criarContratoTeste(dbTeste, externo.id);
  const cliente = await criarCliente(dbTeste, local.id, {
    nome: "Cliente fictício",
  });
  const sessao: SessaoApi = {
    db: dbTeste,
    escritorioId: Number(local.id),
    permissoes: new Set(),
    csrfToken: "contratos-teste",
    usuario: {
      id: 81,
      nome: "Pessoa de teste",
      isAdmin: false,
      isSocio: false,
    },
  };
  return { sessao, cliente, outroContrato };
}

it("13/RN-SEG-001 05/RN-CTR-040: exige sessão e programa e oculta contratos de outro escritório", async () => {
  const { sessao, outroContrato } = await preparar();
  const id = String(outroContrato.id);
  const semSessao = criarApiContratos(async () => null);
  const api = criarApiContratos(async () => sessao);
  expect((await chamar(semSessao, "registro", [id])).status).toBe(401);
  expect((await chamar(api, "registro", [id])).status).toBe(403);
  sessao.permissoes.add("contratos:ver");
  sessao.permissoes.add("contratos:ver-todos");
  expect((await chamar(api, "registro", [id])).status).toBe(404);
});

it("13/RN-SEG-001 13/RN-SEG-002: protege as operações de contratos, documentos e financeiro por ação e escritório", async () => {
  const { sessao, cliente, outroContrato } = await preparar();
  const profissional = await criarProfissional(
    dbTeste,
    BigInt(sessao.escritorioId),
  );
  await dbTeste
    .update(usuario)
    .set({ pessoaId: profissional.id })
    .where(eq(usuario.id, 81n));
  const semSessao = criarApiContratos(async () => null);
  const api = criarApiContratos(async () => sessao);
  const id = String(outroContrato.id);
  const confirmado = { confirmado: true };
  const casos: [string[], object?][] = [
    [
      [id],
      {
        objeto: "Alteração externa",
        clientes: [{ clienteId: String(cliente.id) }],
      },
    ],
    [[id, "status"], { status: "assinado" }],
    [[id, "excluir"], confirmado],
    [[id, "pre-processo"], {}],
    [[id, "vincular"], { processoId: "1" }],
    [[id, "desvincular", "1"], confirmado],
    [[id, "documentos"], {}],
    [[id, "documentos-assistente"], { modelosIds: ["1"] }],
    [[id, "documentos-assistente", "1", "docx"]],
    [[id, "documentos", "1", "docx"]],
    [[id, "documentos", "1", "invalidar"], {}],
    [[id, "pagamentos", "1", "gerar"]],
    [
      [id, "pagamentos", "1", "gerar"],
      {
        descricao: "Teste",
        valor: "100.00",
        primeiroVencimento: "2026-11-26",
        numeroParcelas: 1,
        solidario: true,
        categoriaContaId: "1",
        tipoPagamentoId: "1",
        profissionais: [],
      },
    ],
    [[id, "pagamentos", "1", "desfazer"]],
    [[id, "pagamentos", "1", "desfazer"], confirmado],
  ];
  vi.stubEnv("APP_URL", "http://localhost");
  try {
    for (const [caminho, dados] of casos) {
      expect(
        (await chamar(semSessao, "registro", caminho, dados)).status,
        caminho.join("/"),
      ).toBe(401);
      expect(
        (await chamar(api, "registro", caminho, dados)).status,
        caminho.join("/"),
      ).toBe(403);
    }
    sessao.usuario.isAdmin = true;
    for (const [caminho, dados] of casos)
      expect(
        (await chamar(api, "registro", caminho, dados)).status,
        caminho.join("/"),
      ).toBe(404);
  } finally {
    vi.unstubAllEnvs();
  }
});

it("05/RN-CTR-002 05/RN-CTR-013: grava pelo assistente e muda status com a ação específica", async () => {
  const { sessao, cliente } = await preparar();
  const api = criarApiContratos(async () => sessao);
  vi.stubEnv("APP_URL", "http://localhost");
  try {
    sessao.permissoes.add("contratos-gerar:criar");
    const resposta = await chamar(api, "registro", ["gerar"], {
      objeto: "Contrato fictício",
      clientesIds: [String(cliente.id)],
    });
    const criado = await resposta.json();
    expect(resposta.status, JSON.stringify(criado)).toBe(200);
    expect(criado).toMatchObject({
      id: expect.any(String),
      status: "gerado",
      objeto: "Contrato fictício",
    });
    expect(
      (
        await chamar(api, "registro", [criado.id, "status"], {
          status: "assinado",
        })
      ).status,
    ).toBe(403);
    sessao.permissoes.add("contratos:alterar-status");
    sessao.permissoes.add("contratos:ver-todos");
    expect(
      await (
        await chamar(api, "registro", [criado.id, "status"], {
          status: "assinado",
        })
      ).json(),
    ).toMatchObject({ status: "assinado" });
  } finally {
    vi.unstubAllEnvs();
  }
});

it("05/RN-CTR-040: edição geral preserva repasses e requer a permissão específica para consultá-los ou substituí-los", async () => {
  const { sessao, cliente } = await preparar();
  const escritorioId = BigInt(sessao.escritorioId);
  const profissional = await criarProfissional(dbTeste, escritorioId);
  await dbTeste.insert(contratoConfig).values({
    escritorioId,
    pessoaEscritorioId: profissional.id,
    clausulaPagamento: 1,
  });
  const api = criarApiContratos(async () => sessao);
  vi.stubEnv("APP_URL", "http://localhost");
  try {
    sessao.permissoes.add("contratos-gerar:criar");
    const resposta = await chamar(api, "registro", ["gerar"], {
      objeto: "Contrato",
      clientesIds: [String(cliente.id)],
    });
    const { id } = await resposta.json();
    expect(resposta.status).toBe(200);
    sessao.permissoes.add("contratos:ver");
    sessao.permissoes.add("contratos:ver-todos");
    sessao.permissoes.add("contratos:editar");
    expect(await (await chamar(api, "registro", [id])).json()).toMatchObject({
      repasses: [],
    });
    const edicao = {
      objeto: "Contrato revisto",
      clientes: [{ clienteId: String(cliente.id) }],
    };
    expect(
      (await chamar(api, "registro", [id], { ...edicao, repasses: [] })).status,
    ).toBe(403);
    expect((await chamar(api, "registro", [id], edicao)).status).toBe(200);
    const [repasse] = await dbTeste
      .select()
      .from(contratoRepasse)
      .where(eq(contratoRepasse.contratoId, BigInt(id)));
    expect(repasse).toMatchObject({
      pessoaId: profissional.id,
      percentual: expect.stringMatching(/^100(?:\.0+)?$/u),
    });
  } finally {
    vi.unstubAllEnvs();
  }
});

it("13/RN-SEG-001: cadastros exigem a ação do programa e ocultam itens externos", async () => {
  const { sessao, outroContrato } = await preparar();
  const [externo] = await dbTeste
    .insert(contratoPagamentoEvento)
    .values({
      escritorioId: outroContrato.escritorioId,
      nome: "Evento externo",
    })
    .returning();
  const api = criarApiContratos(async () => sessao);
  vi.stubEnv("APP_URL", "http://localhost");
  try {
    expect((await chamar(api, "catalogos", ["eventos"])).status).toBe(403);
    sessao.permissoes.add("configuracoes-contratos-eventos:ver");
    expect(
      (await chamar(api, "catalogos", ["eventos", String(externo.id)])).status,
    ).toBe(404);
    sessao.permissoes.add("configuracoes-contratos-eventos:criar");
    const novo = await chamar(api, "catalogos", ["eventos"], {
      nome: "Assinatura",
    });
    expect(await novo.json()).toMatchObject({
      id: expect.any(String),
      nome: "Assinatura",
    });
    expect(
      await (await chamar(api, "catalogos", ["eventos"])).json(),
    ).toMatchObject([{ nome: "Assinatura" }]);
  } finally {
    vi.unstubAllEnvs();
  }
});

it("13/RN-SEG-001: exporta a busca de contratos na íntegra com permissão e sem dados de outro escritório", async () => {
  const { sessao, outroContrato } = await preparar();
  const local = await criarContratoTeste(dbTeste, BigInt(sessao.escritorioId), {
    numero: "0000101/2026",
  });
  const api = criarApiContratos(async () => sessao);
  const baixar = (formato: string, perm = api) =>
    perm.GET(new Request(`${base}/exportacao?formato=${formato}`), {
      params: Promise.resolve({ recurso: "exportacao" }),
    });
  expect(
    (
      await baixar(
        "csv",
        criarApiContratos(async () => null),
      )
    ).status,
  ).toBe(401);
  sessao.permissoes.add("contratos:ver");
  sessao.permissoes.add("contratos:ver-todos");
  expect((await baixar("csv")).status).toBe(403);
  sessao.permissoes.add("contratos:exportar");
  const csv = await baixar("csv");
  expect(csv.headers.get("content-type")).toContain("text/csv");
  const conteudo = await csv.text();
  expect(conteudo).toContain(local.numero);
  expect(conteudo).not.toContain(outroContrato.numero);
  const xml = await baixar("xml");
  expect(xml.headers.get("content-type")).toContain("application/xml");
  expect(await xml.text()).toContain(local.numero);
  expect((await baixar("xlsx")).headers.get("content-disposition")).toContain(
    "contratos.xlsx",
  );
  const pdf = await baixar("pdf");
  expect(
    Buffer.from(await pdf.arrayBuffer())
      .subarray(0, 4)
      .toString(),
  ).toBe("%PDF");
});
