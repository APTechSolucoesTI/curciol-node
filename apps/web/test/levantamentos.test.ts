import { expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import {
  beneficiarioCredito,
  conta as contaFinanceira,
  levantamentoFinanceiro,
  levantamentoFinanceiroRepasse,
  parceriaLevantamento,
  processo,
  processoVinculo,
  requisicaoPagamento,
  requisicaoPagamentoCliente,
  requisicaoPagamentoEtapa3,
  statusRequisicaoPagamento,
  tipoProcesso,
  tiposRequisicaoPagamento,
  usuario,
} from "@curciol/db/schema";
import {
  criarContratoTeste,
  garantirUsuarioTeste,
} from "../../../packages/db/test/fixtures.ts";
import {
  fixture,
  parcelas,
} from "../../../packages/core/test/financeiro-fixtures.ts";
import { salvarParceria } from "../../../packages/core/src/levantamentos/parceria.service.ts";
import { criarConta } from "@curciol/core/financeiro/contas";
import { quitarParcelaParcial } from "@curciol/core/financeiro/quitacao";
import { listarRepasses } from "@curciol/core/levantamentos/repasses";
import { criarApiLevantamentos } from "../src/lib/api/levantamentos";

const origem = "http://127.0.0.1:3000";
const csrf = "teste-levantamentos";
const entrada = {
  beneficiarioCreditoId: "1",
  valorLevantado: "12019.57",
  dataLevantamento: "2026-02-10",
  pctNf: "16",
};

async function pagamentoDeTeste(base: Awaited<ReturnType<typeof fixture>>) {
  const {
    ctx: { db },
    escritorioId,
    cliente,
    profissional,
  } = base;
  const [tipo] = await db
    .insert(tipoProcesso)
    .values({ escritorioId, codigo: "JUDICIAL", nome: "Judicial" })
    .returning();
  const [acao] = await db
    .insert(processo)
    .values({
      escritorioId,
      tipoProcessoId: tipo.id,
      numeroOutro: "Incidente de teste",
    })
    .returning();
  const [reqTipo] = await db
    .insert(tiposRequisicaoPagamento)
    .values({ escritorioId, codigo: "RPV", nome: "RPV" })
    .returning();
  const [status] = await db
    .insert(statusRequisicaoPagamento)
    .values({ escritorioId, codigo: "CADASTRADO", nome: "Cadastrado" })
    .returning();
  const [req] = await db
    .insert(requisicaoPagamento)
    .values({
      escritorioId,
      processoId: acao.id,
      tiposRequisicaoPagamentoId: reqTipo.id,
    })
    .returning();
  const [credor] = await db
    .insert(requisicaoPagamentoCliente)
    .values({
      escritorioId,
      pessoaId: cliente.id,
      entidadeDevedoraId: profissional.id,
      requisicaoPagamentoId: req.id,
      statusRequisicaoPagamentoId: status.id,
    })
    .returning();
  const pagamento = (
    await db
      .insert(requisicaoPagamentoEtapa3)
      .values({
        escritorioId,
        requisicaoPagamentoClienteId: credor.id,
        processoFilhoId: acao.id,
      })
      .returning()
  )[0];
  return { ...pagamento, requisicaoId: req.id, tipoProcessoId: tipo.id };
}

it("07/RN-LEV-001: recusa simulação de pagamento sem depósito lançado", async () => {
  vi.stubEnv("APP_URL", origem);
  try {
    const base = await fixture("lev-api-elegivel");
    const pagamento = await pagamentoDeTeste(base);
    const api = criarApiLevantamentos(async () => ({
      ...base.ctx,
      csrfToken: csrf,
    }));
    const re = await api.POST(
      new Request(
        origem + "/api/levantamentos/pagamentos/" + pagamento.id + "/simular",
        {
          method: "POST",
          headers: {
            origin: origem,
            cookie: "curciol_csrf=" + csrf,
            "x-csrf-token": csrf,
            "content-type": "application/json",
          },
          body: JSON.stringify(entrada),
        },
      ),
      {
        params: Promise.resolve({
          recurso: "pagamentos",
          caminho: [String(pagamento.id), "simular"],
        }),
      },
    );
    expect(re.status).toBe(422);
    expect(await re.json()).toMatchObject({
      erro: { mensagem: "Pagamento sem depósito lançado." },
    });
  } finally {
    vi.unstubAllEnvs();
  }
});

it("07/RN-LEV-031: a ficha respeita o acesso individual ao repasse", async () => {
  const base = await fixture("ficha-repasse-individual");
  const {
    ctx: { db },
    escritorioId,
    cliente,
    profissional,
  } = base;
  const pagamento = await pagamentoDeTeste(base);
  const [beneficiario] = await db
    .insert(beneficiarioCredito)
    .values({ escritorioId, nome: "Honorários", regra: "SOMENTE_HONORARIOS" })
    .returning();
  const [ficha] = await db
    .insert(levantamentoFinanceiro)
    .values({
      escritorioId,
      requisicaoPagamentoEtapa3Id: pagamento.id,
      requisicaoPagamentoId: pagamento.requisicaoId,
      requisicaoPagamentoClienteId: pagamento.requisicaoPagamentoClienteId,
      beneficiarioCreditoId: beneficiario.id,
      regra: beneficiario.regra,
      pctNf: "0",
      dataLevantamento: "2026-02-10",
      brutoDepositado: "100.00",
      valorMle: "100.00",
      descontos: "0.00",
      valorLevantado: "100.00",
      aa: "100.00",
      ac: "0.00",
      ad: "100.00",
      z: "0.00",
    })
    .returning();
  await db.insert(levantamentoFinanceiroRepasse).values(
    [profissional.id, cliente.id].map((pessoaId) => ({
      escritorioId,
      levantamentoFinanceiroId: ficha.id,
      pessoaId,
      percentual: "50",
      valor: "50.00",
    })),
  );
  await garantirUsuarioTeste(db, 993);
  await db
    .update(usuario)
    .set({ pessoaId: profissional.id })
    .where(eq(usuario.id, 993n));
  const sessao = {
    ...base.ctx,
    usuario: { ...base.ctx.usuario, id: 993, isAdmin: false },
    permissoes: new Set(["levantamentos:ver", "repasses:ver"]),
  };
  const api = criarApiLevantamentos(async () => sessao);
  const caminho = [String(pagamento.id), "ficha"];
  const ler = async () => {
    const resposta = await api.GET(
      new Request(
        origem + "/api/levantamentos/pagamentos/" + caminho.join("/"),
      ),
      {
        params: Promise.resolve({ recurso: "pagamentos", caminho }),
      },
    );
    expect(resposta.status).toBe(200);
    return (await resposta.json()).repasses.map(
      ({ pessoa }: { pessoa: string }) => pessoa,
    );
  };
  expect(await ler()).toEqual([profissional.nome]);
  sessao.permissoes.add("repasses:ver_todos");
  expect(await ler()).toEqual([profissional.nome, cliente.nome]);
  sessao.permissoes.delete("repasses:ver");
  expect(await ler()).toEqual([]);
});

it("13/RN-SEG-001 13/RN-SEG-002 07/RN-LEV-030: protege cada rota de ficha, geração e documentos", async () => {
  vi.stubEnv("APP_URL", origem);
  try {
    const a = await fixture("lev-api-a");
    const b = await fixture("lev-api-b");
    const externo = String((await pagamentoDeTeste(a)).id);
    let sessao: (typeof a.ctx & { csrfToken: string }) | null = null;
    const api = criarApiLevantamentos(async () => sessao);
    const casos: ["GET" | "POST", string[], Record<string, unknown>?][] = [
      ["GET", ["1"]],
      ["GET", ["1", "ficha"]],
      ["GET", ["1", "prestacao", "pdf"]],
      ["GET", ["1", "prestacao", "docx"]],
      ["POST", ["1", "simular"], entrada],
      [
        "POST",
        ["1", "gerar"],
        {
          ...entrada,
          contaCaixaId: "1",
          tipoPagamentoId: "1",
          tipoDocumentoFinanceiroId: "1",
          categoriaContaId: "1",
          compensado: false,
        },
      ],
      ["POST", ["1", "desquitar"], { motivo: "Teste de estorno" }],
      ["POST", ["1", "desfazer"], { confirmado: true }],
    ];
    for (const [metodo, caminho, corpo] of casos) {
      const executar = () =>
        api[metodo](
          new Request(
            origem + "/api/levantamentos/pagamentos/" + caminho.join("/"),
            {
              method: metodo,
              headers: {
                origin: origem,
                cookie: "curciol_csrf=" + csrf,
                "x-csrf-token": csrf,
                "content-type": "application/json",
              },
              body: corpo ? JSON.stringify(corpo) : undefined,
            },
          ),
          {
            params: Promise.resolve({
              recurso: "pagamentos",
              caminho: [externo, ...caminho.slice(1)],
            }),
          },
        );
      sessao = null;
      expect((await executar()).status).toBe(401);
      sessao = {
        ...a.ctx,
        csrfToken: csrf,
        usuario: { ...a.ctx.usuario, isAdmin: false },
      };
      expect((await executar()).status).toBe(403);
      sessao = { ...b.ctx, csrfToken: csrf };
      expect((await executar()).status).toBe(404);
    }
  } finally {
    vi.unstubAllEnvs();
  }
});

it("13/RN-SEG-001 07/RN-LEV-012: lista, grava e protege parcerias por escritório", async () => {
  vi.stubEnv("APP_URL", origem);
  try {
    const a = await fixture("parc-api-a");
    const b = await fixture("parc-api-b");
    const fechar = (pessoaId: bigint) => ({
      nome: "Parceria fictícia",
      tipo: "FIXA" as const,
      participantes: [{ pessoaId, percentual: "100", recebeResiduo: true }],
    });
    const parceriaExterna = await salvarParceria(b.ctx, {
      ...fechar(b.profissional.id),
      nome: "Parceria externa",
    });
    let sessao: (typeof a.ctx & { csrfToken: string }) | null = {
      ...a.ctx,
      csrfToken: csrf,
    };
    const api = criarApiLevantamentos(async () => sessao);
    const executar = (
      metodo: "GET" | "POST",
      caminho: string[],
      corpo?: Record<string, unknown>,
      busca = "",
    ) =>
      api[metodo](
        new Request(
          origem + "/api/levantamentos/parcerias/" + caminho.join("/") + busca,
          {
            method: metodo,
            headers: {
              origin: origem,
              cookie: "curciol_csrf=" + csrf,
              "x-csrf-token": csrf,
              "content-type": "application/json",
            },
            body: corpo ? JSON.stringify(corpo) : undefined,
          },
        ),
        { params: Promise.resolve({ recurso: "parcerias", caminho }) },
      );
    const nova = fechar(a.profissional.id);
    const criada = await executar("POST", [], {
      ...nova,
      participantes: nova.participantes.map((linha) => ({
        ...linha,
        pessoaId: String(linha.pessoaId),
      })),
    });
    expect(criada.status).toBe(200);
    const cadastro = await criada.json();
    expect(cadastro).toMatchObject({ nome: "PARCERIA FICTÍCIA" });
    expect(await (await executar("GET", [])).json()).toMatchObject({
      itens: [expect.objectContaining({ id: cadastro.id })],
      total: 1,
    });
    const filtradas = await executar("GET", [], undefined,
      "?nome=ficticia&participantes=1&ativo=sim&sort=participantes&dir=desc");
    expect(filtradas.ok).toBe(true);
    expect(await filtradas.json()).toMatchObject({ total: 1, pageSize: 20 });
    const semParticipantes = await executar("GET", [], undefined, "?participantes=0");
    expect(await semParticipantes.json()).toMatchObject({ total: 0, itens: [] });
    for (const formato of ["csv", "pdf", "xlsx"]) {
      const caminho = ["relatorio", formato];
      sessao = null;
      expect((await executar("GET", caminho)).status).toBe(401);
      sessao = {
        ...a.ctx,
        csrfToken: csrf,
        usuario: { ...a.ctx.usuario, isAdmin: false },
      };
      expect((await executar("GET", caminho)).status).toBe(403);
      sessao = { ...a.ctx, csrfToken: csrf };
      const exportado = await executar("GET", caminho);
      expect(exportado.status).toBe(200);
      if (formato === "csv") {
        const conteudo = await exportado.text();
        expect(conteudo).toContain("PARCERIA FICTÍCIA");
        expect(conteudo).not.toContain("PARCERIA EXTERNA");
      }
    }
    await a.ctx.db
      .update(parceriaLevantamento)
      .set({ nome: "PARCERIA FICTÍCIA".normalize("NFD") })
      .where(
        and(
          eq(parceriaLevantamento.escritorioId, a.escritorioId),
          eq(parceriaLevantamento.id, BigInt(cadastro.id)),
        ),
      );
    expect(
      await (await executar("GET", [], undefined, "?q=ficticia")).json(),
    ).toMatchObject({
      itens: [expect.objectContaining({ id: cadastro.id })],
      total: 1,
    });
    for (const [metodo, caminho, corpo] of [
      ["GET", [String(parceriaExterna.id)], undefined],
      [
        "POST",
        [String(parceriaExterna.id)],
        {
          ...nova,
          participantes: [
            {
              pessoaId: String(a.profissional.id),
              percentual: "100",
              recebeResiduo: true,
            },
          ],
        },
      ],
      ["POST", [String(parceriaExterna.id), "excluir"], { confirmado: true }],
    ] as const) {
      sessao = null;
      expect((await executar(metodo, [...caminho], corpo)).status).toBe(401);
      sessao = {
        ...a.ctx,
        csrfToken: csrf,
        usuario: { ...a.ctx.usuario, isAdmin: false },
      };
      expect((await executar(metodo, [...caminho], corpo)).status).toBe(403);
      sessao = { ...a.ctx, csrfToken: csrf };
      expect((await executar(metodo, [...caminho], corpo)).status).toBe(404);
    }
  } finally {
    vi.unstubAllEnvs();
  }
});

it("13/RN-SEG-001 07/RN-LEV-031: protege consulta e relatórios de repasse", async () => {
  vi.stubEnv("APP_URL", origem);
  try {
    const a = await fixture("repasse-api-a");
    const b = await fixture("repasse-api-b");
    const incidente = await pagamentoDeTeste(a);
    const contrato = await criarContratoTeste(a.ctx.db, a.escritorioId);
    const [principal] = await a.ctx.db
      .insert(processo)
      .values({
        escritorioId: a.escritorioId,
        tipoProcessoId: incidente.tipoProcessoId,
        numeroOutro: "Processo principal de teste",
      })
      .returning();
    await a.ctx.db.insert(processoVinculo).values({
      escritorioId: a.escritorioId,
      processoPrincipalId: principal.id,
      processoIncidenteId: incidente.processoFilhoId!,
    });
    const [conta] = await criarConta(a.ctx, a.dados);
    const [parcela] = await parcelas(a.escritorioId, conta.id);
    await quitarParcelaParcial(a.ctx, conta.id, parcela.id, {
      ...a.dadosBaixa,
      valor: "40.00",
    });
    await a.ctx.db
      .update(contaFinanceira)
      .set({
        processoId: incidente.processoFilhoId,
        contratoId: contrato.id,
      })
      .where(
        and(
          eq(contaFinanceira.escritorioId, a.escritorioId),
          eq(contaFinanceira.id, conta.id),
        ),
      );
    const externo = (await listarRepasses(a.ctx)).itens[0].id;
    let sessao: typeof a.ctx | null = null;
    const api = criarApiLevantamentos(async () => sessao);
    const path = (caminho: string[], busca = "") =>
      api.GET(
        new Request(
          origem + "/api/levantamentos/repasses/" + caminho.join("/") + busca,
        ),
        {
          params: Promise.resolve({ recurso: "repasses", caminho }),
        },
      );
    for (const caminho of [
      [],
      [String(externo)],
      ["opcoes", "pessoas"],
      ["opcoes", "contratos"],
      ["opcoes", "processos"],
      ["relatorio", "pdf"],
      ["relatorio", "xlsx"],
    ]) {
      sessao = null;
      expect((await path(caminho)).status).toBe(401);
      sessao = { ...a.ctx, usuario: { ...a.ctx.usuario, isAdmin: false } };
      expect((await path(caminho)).status).toBe(403);
    }
    sessao = b.ctx;
    expect((await path([String(externo)])).status).toBe(404);
    expect(await (await path([])).json()).toMatchObject({
      itens: [],
      total: 0,
    });
    expect(await (await path(["opcoes", "pessoas"])).json()).toEqual([]);
    sessao = a.ctx;
    expect(await (await path(["opcoes", "pessoas"])).json()).toEqual([
      { id: String(a.profissional.id), nome: a.profissional.nome },
    ]);
    expect(await (await path(["opcoes", "contratos"])).json()).toEqual([
      { id: String(contrato.id), nome: contrato.numero },
    ]);
    expect(
      await (await path(["opcoes", "processos"], "?q=principal")).json(),
    ).toEqual([{ id: String(principal.id), nome: principal.numeroOutro }]);
    expect(
      await (await path([], "?processoId=" + principal.id)).json(),
    ).toMatchObject({
      itens: [{ id: String(externo) }],
      total: 1,
    });
  } finally {
    vi.unstubAllEnvs();
  }
});
