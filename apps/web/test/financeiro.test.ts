import { expect, it, vi } from "vitest";
import { adicionarMeses, hojeSP } from "@curciol/shared/datas";
import { criarConta } from "@curciol/core/financeiro/contas";
import { quitarParcela } from "@curciol/core/financeiro/quitacao";
import { registrarMovimentoManual } from "@curciol/core/financeiro/extrato";
import { extratoParaRelatorio } from "@curciol/core/financeiro/leitura";
import { sql } from "drizzle-orm";
import { dbTeste } from "../../../packages/db/test/setup.ts";
import type { SessaoApi } from "@curciol/core/contexto";
import {
  fixture,
  parcelas,
} from "../../../packages/core/test/financeiro-fixtures.ts";
import { criarApiFinanceiro } from "../src/lib/api/financeiro.ts";

const origem = "http://localhost";

it("06/RN-FIN-061: uma baixa vencida não mantém a conta entre as vencidas", async () => {
  const { ctx, escritorioId, dados, dadosBaixa, boleto } =
    await fixture("fin-api-vencimento");
  const hoje = hojeSP();
  const [conta] = await criarConta(ctx, {
    ...dados,
    plano: {
      forma: "recorrente",
      valor: "50.00",
      quantidade: 2,
      vencimento: adicionarMeses(hoje, -1),
      tipoPagamentoId: boleto.id,
    },
  });
  const [primeira] = await parcelas(escritorioId, conta.id);
  const atual = { ...ctx, agora: new Date() };
  await quitarParcela(atual, conta.id, primeira.id, {
    ...dadosBaixa,
    dataBaixa: hoje,
  });
  const api = criarApiFinanceiro(async () => atual);
  for (const [status, total] of [
    ["vencida", 0],
    ["a_vencer", 1],
  ]) {
    const res = await api.GET(
      new Request(origem + "/api/financeiro/contas-a-receber?status=" + status),
      {
        params: Promise.resolve({ recurso: "contas-a-receber" }),
      },
    );
    expect(await res.json()).toMatchObject({ total });
  }
});

it("13/RN-SEG-001 06/RN-FIN-110 06/RN-FIN-112: protege as rotas financeiras e combina filtros", async () => {
  vi.stubEnv("APP_URL", origem);
  try {
    const a = await fixture("fin-api-a");
    const b = await fixture("fin-api-b");
    let atual: SessaoApi | null = null;
    const api = criarApiFinanceiro(async () => atual);
    const chamar = (
      metodo: "GET" | "POST",
      recurso: string,
      caminho: string[] = [],
      entrada?: unknown,
      busca = "",
    ) => {
      return api[metodo](
        new Request(origem + "/api/financeiro/" + recurso + busca, {
          method: metodo,
          headers: {
            origin: origem,
            "x-csrf-token": "financeiro",
            cookie: "curciol_csrf=financeiro",
            "content-type": "application/json",
          },
          body:
            entrada === undefined
              ? undefined
              : JSON.stringify(entrada, (_, v: unknown) =>
                  typeof v === "bigint" ? String(v) : v,
                ),
        }),
        { params: Promise.resolve({ recurso, caminho }) },
      );
    };
    for (const recurso of [
      "contas-a-receber",
      "contas-a-pagar",
      "extrato",
      "contas-caixa",
      "fluxo-de-caixa",
      "dashboard-contas-caixa",
      "bancos",
      "categorias-de-conta",
      "tipos-de-pagamento",
      "documentos-financeiros",
      "beneficiarios-do-credito",
      "configuracao",
    ]) {
      atual = null;
      expect((await chamar("GET", recurso)).status).toBe(401);
      atual = {
        ...a.ctx,
        csrfToken: "financeiro",
        usuario: { ...a.ctx.usuario, isAdmin: false },
      };
      expect((await chamar("GET", recurso)).status).toBe(403);
    }
    atual = { ...b.ctx, csrfToken: "financeiro" };
    const entrada = { ...b.dados };
    const criado = await chamar("POST", "contas-a-receber", [], entrada);
    expect(criado.status).toBe(201);
    const [conta] = await criado.json();
    atual = { ...a.ctx, csrfToken: "financeiro" };
    expect((await chamar("GET", "contas-a-receber", [conta.id])).status).toBe(
      404,
    );
    expect(
      (await chamar("GET", "contas-caixa", [String(b.principal.id)])).status,
    ).toBe(404);
    expect((await chamar("GET", "lotes", ["99999"])).status).toBe(404);
    expect(
      (
        await chamar("POST", "contas-a-receber", [conta.id, "quitar"], {
          ...a.dadosBaixa,
          parcelaId: "1",
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await chamar("POST", "contas-a-receber", [], {
          ...a.dados,
          requisicaoPagamentoId: "7",
        })
      ).status,
    ).toBe(400);
    atual = { ...b.ctx, csrfToken: "financeiro" };
    const [p] = await parcelas(b.escritorioId, BigInt(conta.id));
    const hoje = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    const baixada = await chamar(
      "POST",
      "contas-a-receber",
      [conta.id, "quitar-parcial"],
      { ...b.dadosBaixa, dataBaixa: hoje, parcelaId: p.id, valor: "30.00" },
    );
    expect(baixada.status).toBe(200);
    expect(await baixada.json()).toMatchObject({ parcela: { saldo: "70.00" } });
    expect(
      await (
        await chamar(
          "GET",
          "contas-a-receber",
          [],
          undefined,
          "?q=SERVICO&status=aberta",
        )
      ).json(),
    ).toMatchObject({ total: 1 });
    expect(
      await (
        await chamar(
          "GET",
          "contas-a-receber",
          [],
          undefined,
          "?q=SERVICO&status=quitada",
        )
      ).json(),
    ).toMatchObject({ total: 0 });
  } finally {
    vi.unstubAllEnvs();
  }
});

it("06/RN-FIN-111 13/RN-PERF-007: exporta linhas filtradas em PDF e XLSX em stream", async () => {
  const a = await fixture("fin-api-exportar");
  await registrarMovimentoManual(a.ctx, {
    tipo: "entrada",
    contaCaixaId: a.principal.id,
    valor: "1234.56",
    historico: "Valor filtrado",
  });
  const api = criarApiFinanceiro(async () => a.ctx);
  for (const [formato, cabecalho] of [
    ["pdf", "%PDF"],
    ["xlsx", "PK"],
  ]) {
    const response = await api.GET(
      new Request(
        origem + "/api/financeiro/extrato?porData=lancamento&entrada=1234.56",
      ),
      {
        params: Promise.resolve({
          recurso: "extrato",
          caminho: ["relatorio", formato],
        }),
      },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toContain(
      "." + formato,
    );
    expect(response.headers.get("content-length")).toBeNull();
    const leitor = response.body!.getReader();
    let parte = Buffer.alloc(0);
    while (parte.length < cabecalho.length) {
      const item = await leitor.read();
      expect(item.done).toBe(false);
      parte = Buffer.concat([parte, item.value!]);
    }
    expect(parte.subarray(0, cabecalho.length).toString("ascii")).toBe(
      cabecalho,
    );
    while (!(await leitor.read()).done) {
      /* drena o arquivo sem concatená-lo. */
    }
  }
}, 15_000);

it("06/RN-FIN-111 13/RN-PERF-007: pagina as linhas do relatório mantendo todos os movimentos com a mesma data", async () => {
  const { ctx, escritorioId, principal } = await fixture(
    "fin-api-relatorio-paginado",
  );
  await dbTeste.execute(sql`
    insert into extrato (escritorio_id, conta_caixa_id, tipo_extrato_id, data_lancamento, entrada_valor)
    select ${escritorioId}, ${principal.id}, tipos.id, date '2026-11-20', 0.01
    from tipo_extrato tipos cross join generate_series(1, 501)
    where tipos.escritorio_id = ${escritorioId} and tipos.codigo = 'entrada'
  `);
  await extratoParaRelatorio(
    ctx,
    {
      page: 1,
      pageSize: 10,
      porData: "lancamento",
      caixaId: [principal.id],
    },
    async ({ caixas, movimentos, limitado }) => {
      expect(caixas).toMatchObject([
        { id: String(principal.id), saldoPosterior: "0.00" },
      ]);
      expect(limitado).toBe(false);
      const ids = new Set<string>();
      for await (const m of movimentos(caixas[0].id)) {
        ids.add(m.id);
        expect(m.entrada).toBe("0.01");
      }
      expect(ids.size).toBe(501);
    },
  );
});

it("06/RN-FIN-100: valida e persiste a configuração financeira por escritório", async () => {
  vi.stubEnv("APP_URL", origem);
  try {
    const a = await fixture("fin-config-a");
    const b = await fixture("fin-config-b");
    let sessao = { ...a.ctx, csrfToken: "config-fin" };
    const api = criarApiFinanceiro(async () => sessao);
    const chamada = { params: Promise.resolve({ recurso: "configuracao" }) };
    const url = origem + "/api/financeiro/configuracao";
    const gravar = (pctNfPadrao: string) =>
      api.POST(
        new Request(url, {
          method: "POST",
          headers: {
            origin: origem,
            cookie: "curciol_csrf=config-fin",
            "x-csrf-token": "config-fin",
            "content-type": "application/json",
          },
          body: JSON.stringify({
            pctNfPadrao,
            repasseVencimentoTipo: "DIAS",
            repasseDiasVencimento: 15,
            repasseCategoriaContaId: null,
            repasseTipoDocumentoId: null,
          }),
        }),
        chamada,
      );
    expect(
      await (await api.GET(new Request(url), chamada)).json(),
    ).toMatchObject({ pctNfPadrao: "16.00000000" });
    expect((await gravar("100.01")).status).toBe(400);
    expect(await (await gravar("15.5")).json()).toMatchObject({
      pctNfPadrao: "15.50000000",
      repasseDiasVencimento: 15,
    });
    sessao = { ...b.ctx, csrfToken: "config-fin" };
    expect(
      await (await api.GET(new Request(url), chamada)).json(),
    ).toMatchObject({ pctNfPadrao: "16.00000000" });
  } finally {
    vi.unstubAllEnvs();
  }
});
