import type { SessaoApi } from "@curciol/core/contexto";
import {
  area,
  contratoPessoa,
  contratoProcesso,
  pessoaGrupo,
  pessoaPapelTipo,
  processo,
  processoVinculo,
  publicacao,
  statusRequisicaoPagamento,
  tipoProcesso,
  tiposRequisicaoPagamento,
} from "@curciol/db/schema";
import { and, eq } from "drizzle-orm";
import { expect, it, vi } from "vitest";
import {
  criarCliente,
  criarContratoTeste,
  criarEscritorio,
  criarPessoa,
  garantirUsuarioTeste,
} from "../../../packages/db/test/fixtures";
import { dbTeste } from "../../../packages/db/test/setup";
import { criarApiProcessos } from "../src/lib/api/processos";

const origem = "http://localhost";

async function preparar(codigo: string) {
  const { id: escritorioId } = await criarEscritorio(dbTeste, { codigo });
  const [tipo] = await dbTeste
    .insert(tipoProcesso)
    .values({ escritorioId, codigo: "JUDICIAL", nome: "Judicial" })
    .returning();
  const [registro] = await dbTeste
    .insert(processo)
    .values({
      escritorioId,
      tipoProcessoId: tipo.id,
      numeroCnjNumero: "2026.01",
    })
    .returning();
  const [publicada] = await dbTeste
    .insert(publicacao)
    .values({
      escritorioId,
      processoId: registro.id,
      numeroProcesso: "2026.01",
      titulo: codigo,
      dataDisponibilizacao: "2026-11-20",
    })
    .returning();
  const [catalogo] = await dbTeste
    .insert(area)
    .values({ escritorioId, nome: "Cível" })
    .returning();
  await garantirUsuarioTeste(dbTeste, 49);
  const sessao: SessaoApi = {
    db: dbTeste,
    escritorioId: Number(escritorioId),
    csrfToken: "teste-fase-07",
    permissoes: new Set(),
    usuario: { id: 49, nome: "Analista", isAdmin: false, isSocio: false },
  };
  return { escritorioId, tipo, registro, publicada, catalogo, sessao };
}

function requisitar(
  api: ReturnType<typeof criarApiProcessos>,
  metodo: "GET" | "POST",
  recurso: string,
  caminho: string[],
  corpo?: object,
  query = "",
  csrf = true,
) {
  return api[metodo](
    new Request(
      origem + "/api/processos/" + [recurso, ...caminho].join("/") + query,
      {
        method: metodo,
        headers: {
          "content-type": "application/json",
          origin: origem,
          ...(csrf
            ? {
                cookie: "curciol_csrf=teste-fase-07",
                "x-csrf-token": "teste-fase-07",
              }
            : {}),
        },
        body: corpo ? JSON.stringify(corpo) : undefined,
      },
    ),
    { params: Promise.resolve({ recurso, caminho }) },
  );
}

it("04/RN-PRE-002 04/RN-REQ-002 05/RN-CTR-040: liga a ficha e os candidatos de requisição aos contratos do escritório", async () => {
  const local = await preparar("processos-contratos-local");
  const exterior = await preparar("processos-contratos-externo");
  const cliente = await criarCliente(dbTeste, local.escritorioId, {
    nome: "Cliente local",
  });
  const contrato = await criarContratoTeste(dbTeste, local.escritorioId);
  await dbTeste
    .insert(contratoPessoa)
    .values({
      escritorioId: local.escritorioId,
      contratoId: contrato.id,
      clienteId: cliente.id,
      percentual: "100",
    });
  await dbTeste
    .insert(contratoProcesso)
    .values({
      escritorioId: local.escritorioId,
      contratoId: contrato.id,
      processoId: local.registro.id,
    });
  const api = criarApiProcessos(async () => local.sessao);
  local.sessao.permissoes.add("processos:ver");
  local.sessao.permissoes.add("requisicoes-pagamento:ver");
  const ficha = () =>
    requisitar(api, "GET", "registro", [String(local.registro.id)]);
  expect(await (await ficha()).json()).toMatchObject({
    contratos: [],
    clientes: [{ id: String(cliente.id), nome: cliente.nome }],
  });
  local.sessao.permissoes.add("contratos:ver");
  local.sessao.permissoes.add("contratos:ver-todos");
  expect(await (await ficha()).json()).toMatchObject({
    contratos: [{ id: String(contrato.id), numero: contrato.numero }],
  });
  const candidatos = await requisitar(api, "GET", "requisicoes", [
    String(local.registro.id),
    "candidatos",
  ]);
  expect(await candidatos.json()).toMatchObject([{ id: String(cliente.id) }]);
  expect(
    (
      await requisitar(api, "GET", "requisicoes", [
        String(exterior.registro.id),
        "candidatos",
      ])
    ).status,
  ).toBe(404);
});

it("04/RN-VIN-010: herda vínculos do processo principal ao criar pela publicação sem revelar contratos ocultos", async () => {
  const { escritorioId, registro, sessao } = await preparar("processos-herdar-contratos");
  const contrato = await criarContratoTeste(dbTeste, escritorioId);
  await dbTeste.insert(contratoProcesso).values({ escritorioId, contratoId: contrato.id, processoId: registro.id });
  const [publicada] = await dbTeste.insert(publicacao).values({
    escritorioId, numeroProcesso: "2026.01/08", numeroProcessoPrincipal: registro.numeroCnjNumero,
    titulo: "Publicação de incidente",
  }).returning();
  const api = criarApiProcessos(async () => ({ ...sessao, permissoes: new Set([
    "publicacoes:editar", "processos:criar", "processos:ver",
  ]) }));
  vi.stubEnv("APP_URL", origem);
  try {
    const criada = await requisitar(api, "POST", "publicacoes", [String(publicada.id), "criar-processo"], {});
    const novo = await criada.json();
    expect(criada.status, JSON.stringify(novo)).toBe(200);
    expect(await dbTeste.select().from(contratoProcesso).where(and(eq(contratoProcesso.escritorioId, escritorioId),
      eq(contratoProcesso.processoId, BigInt(novo.id))))).toMatchObject([{ contratoId: contrato.id }]);
    const ficha = await requisitar(api, "GET", "registro", [novo.id]);
    expect(await ficha.json()).toMatchObject({ contratos: [] });
  } finally {
    vi.unstubAllEnvs();
  }
});

it("13/RN-SEG-001 13/RN-SEG-002 13/RN-SEG-003 13/RN-SEG-006: protege os recursos e aplica filtros no escritório ativo", async () => {
  const a = await preparar("processos-api-a");
  const b = await preparar("processos-api-b");
  const sessoes = vi.fn<() => Promise<SessaoApi | null>>(async () => null);
  const api = criarApiProcessos(sessoes);
  const casos = [
    ["GET", "registro", [String(b.registro.id)], undefined],
    ["GET", "registro", [String(b.registro.id), "etapas"], undefined],
    [
      "POST",
      "registro",
      [String(b.registro.id)],
      { tipoProcessoId: String(a.tipo.id), numeroCnjNumero: "2026.02" },
    ],
    ["POST", "registro", [String(b.registro.id), "excluir"], {}],
    [
      "POST",
      "registro",
      [String(b.registro.id), "vincular"],
      { outroId: String(a.registro.id), papel: "incidente" },
    ],
    ["POST", "registro", [String(b.registro.id), "desvincular", "9999"], {}],
    [
      "POST",
      "registro",
      [String(b.registro.id), "andamento"],
      { tipoAndamentoId: "1", titulo: "Andamento", data: "2026-11-25" },
    ],
    ["GET", "publicacoes", [String(b.publicada.id)], undefined],
    ["GET", "publicacoes", [String(b.publicada.id), "sugestoes"], undefined],
    [
      "POST",
      "publicacoes",
      [String(b.publicada.id), "prazo"],
      { tipo: "prazo", data: "2026-11-25" },
    ],
    [
      "POST",
      "publicacoes",
      [String(b.publicada.id), "propagar-prazo"],
      { data: "2026-11-25" },
    ],
    [
      "POST",
      "publicacoes",
      [String(b.publicada.id), "confirmar-sugestao"],
      { id: "1" },
    ],
    ["POST", "publicacoes", [String(b.publicada.id), "sem-prazo"], {}],
    ["POST", "publicacoes", [String(b.publicada.id), "remover-prazo"], {}],
    ["POST", "publicacoes", [String(b.publicada.id), "verificar"], {}],
    ["POST", "publicacoes", [String(b.publicada.id), "etapa"], { id: "1" }],
    [
      "POST",
      "publicacoes",
      [String(b.publicada.id), "complemento"],
      { complemento: "Complemento fictício" },
    ],
    [
      "POST",
      "publicacoes",
      [String(b.publicada.id), "vincular"],
      { processoId: String(a.registro.id), nivel: "PROCESSO" },
    ],
    [
      "POST",
      "publicacoes",
      [String(b.publicada.id), "converter"],
      { processoId: String(b.registro.id), nivel: "PROCESSO" },
    ],
    ["POST", "publicacoes", [String(b.publicada.id), "criar-processo"], {}],
    ["POST", "publicacoes", [String(b.publicada.id), "tarefa"], {}],
    ["GET", "requisicoes", ["9999"], undefined],
    ["GET", "requisicoes", ["9999", "cliente", "8888"], undefined],
    ["GET", "requisicoes", [String(b.registro.id), "candidatos"], undefined],
    ["POST", "requisicoes", ["9999", "cliente", "8888"], {}],
    ["POST", "requisicoes", ["9999", "cliente", "8888", "7777"], {}],
    [
      "GET",
      "catalogos",
      ["areas-de-processo", String(b.catalogo.id)],
      undefined,
    ],
    [
      "POST",
      "catalogos",
      ["areas-de-processo", String(b.catalogo.id)],
      { nome: "Civil" },
    ],
    [
      "POST",
      "catalogos",
      ["areas-de-processo", String(b.catalogo.id), "inativar"],
      {},
    ],
  ] as const;
  const permissoes = new Set([
    "processos:ver",
    "processos:criar",
    "processos:editar",
    "processos:excluir",
    "publicacoes:ver",
    "publicacoes:editar",
    "tarefas:criar",
    "requisicoes-pagamento:ver",
    "requisicoes-pagamento:editar",
    "requisicoes-pagamento:excluir",
    "configuracoes-processos-areas-de-processo:ver",
    "configuracoes-processos-areas-de-processo:editar",
    "configuracoes-processos-areas-de-processo:excluir",
  ]);
  vi.stubEnv("APP_URL", origem);
  try {
    for (const [metodo, recurso, caminho, corpo] of casos) {
      sessoes.mockResolvedValue(null);
      expect(
        (await requisitar(api, metodo, recurso, [...caminho], corpo)).status,
      ).toBe(401);
      sessoes.mockResolvedValue(a.sessao);
      expect(
        (await requisitar(api, metodo, recurso, [...caminho], corpo)).status,
      ).toBe(403);
      sessoes.mockResolvedValue({ ...a.sessao, permissoes });
      expect(
        (await requisitar(api, metodo, recurso, [...caminho], corpo)).status,
        recurso + "/" + caminho.join("/"),
      ).toBe(404);
    }
    const lista = await requisitar(
      api,
      "GET",
      "registro",
      [],
      undefined,
      "?q=2026.01",
    );
    expect(await lista.json()).toMatchObject({
      total: 1,
      itens: [{ id: String(a.registro.id) }],
    });
    expect(
      (
        await requisitar(
          api,
          "GET",
          "registro",
          [],
          undefined,
          "?sort=fora-da-lista",
        )
      ).status,
    ).toBe(400);
    expect(
      (await requisitar(api, "GET", "opcoes", ["publicacao", "clientes"]))
        .status,
    ).toBe(404);
    const opcoes = await requisitar(api, "GET", "opcoes", [
      "publicacao",
      "processos",
    ]);
    expect(await opcoes.json()).toEqual([
      { id: String(a.registro.id), nome: "2026.01", tipoId: String(a.tipo.id) },
    ]);
    expect(
      (
        await requisitar(
          api,
          "POST",
          "publicacoes",
          [String(a.publicada.id), "sem-prazo"],
          {},
          "",
          false,
        )
      ).status,
    ).toBe(403);
  } finally {
    vi.unstubAllEnvs();
  }
});

it("13/RN-PERF-001: usa cursor estável em publicações na mesma data e na passagem para datas ausentes", async () => {
  const { escritorioId, publicada, sessao } = await preparar(
    "publicacoes-api-cursor",
  );
  await dbTeste.insert(publicacao).values(
    Array.from({ length: 20 }, (_, indice) => ({
      escritorioId,
      titulo: "Intimação " + indice,
      dataDisponibilizacao: indice < 10 ? "2026-11-20" : null,
    })),
  );
  const api = criarApiProcessos(async () => ({
    ...sessao,
    permissoes: new Set(["publicacoes:ver"]),
  }));
  const ids = new Set<string>();
  let cursor: string | null = null;
  const paginas: number[] = [];
  do {
    const resposta = await requisitar(
      api,
      "GET",
      "publicacoes",
      [],
      undefined,
      "?pageSize=10" + (cursor ? "&cursor=" + encodeURIComponent(cursor) : ""),
    );
    expect(resposta.status).toBe(200);
    const dados = (await resposta.json()) as {
      itens: { id: string }[];
      proximo: string | null;
    };
    for (const linha of dados.itens) ids.add(linha.id);
    paginas.push(dados.itens.length);
    cursor = dados.proximo;
  } while (cursor && paginas.length < 4);
  expect(paginas).toEqual([10, 10, 1]);
  expect(ids.has(String(publicada.id))).toBe(true);
  expect(ids.size).toBe(21);
});

it("exige a permissão de editar processos para mudar a família por uma publicação", async () => {
  const { publicada, escritorioId, tipo, sessao } = await preparar(
    "publicacao-api-familia",
  );
  const [principal] = await dbTeste
    .insert(processo)
    .values({
      escritorioId,
      tipoProcessoId: tipo.id,
      numeroCnjNumero: "2026.02",
    })
    .returning();
  const permissoes = new Set(["publicacoes:ver", "publicacoes:editar"]);
  const api = criarApiProcessos(async () => ({ ...sessao, permissoes }));
  const caminho = [String(publicada.id), "vincular"];
  const dados = { processoId: String(principal.id), nivel: "PRINCIPAL" };
  vi.stubEnv("APP_URL", origem);
  try {
    expect(
      (await requisitar(api, "POST", "publicacoes", caminho, dados)).status,
    ).toBe(403);
    permissoes.add("processos:editar");
    expect(
      (await requisitar(api, "POST", "publicacoes", caminho, dados)).status,
    ).toBe(200);
  } finally {
    vi.unstubAllEnvs();
  }
});

it("exibe publicações na ficha do processo conforme a permissão de leitura de publicações", async () => {
  const { publicada, registro, sessao } = await preparar(
    "processo-api-publicacoes",
  );
  const permissoes = new Set(["processos:ver"]);
  const api = criarApiProcessos(async () => ({ ...sessao, permissoes }));
  const caminho = [String(registro.id)];
  const ficha = await requisitar(api, "GET", "registro", caminho);
  expect(await ficha.json()).toMatchObject({ publicacoes: [] });
  permissoes.add("publicacoes:ver");
  const comPublicacoes = await requisitar(api, "GET", "registro", caminho);
  expect(await comPublicacoes.json()).toMatchObject({
    publicacoes: [{ id: String(publicada.id), titulo: publicada.titulo }],
  });
});

it("completa o cadastro para uma publicação sem processo principal e grava o vínculo", async () => {
  const { escritorioId, sessao, tipo } = await preparar(
    "publicacao-api-cadastro",
  );
  const [orfa] = await dbTeste
    .insert(publicacao)
    .values({
      escritorioId,
      numeroProcesso: " 2026.44 ",
      titulo: "Publicação sem principal",
    })
    .returning();
  const api = criarApiProcessos(async () => ({
    ...sessao,
    permissoes: new Set([
      "publicacoes:editar",
      "publicacoes:ver",
      "processos:criar",
    ]),
  }));
  const acao = [String(orfa.id), "criar-processo"];
  vi.stubEnv("APP_URL", origem);
  try {
    const pedido = await requisitar(api, "POST", "publicacoes", acao, {});
    expect(await pedido.json()).toEqual({
      numeroCnjNumero: "2026.44",
      requerCadastro: true,
    });
    const criado = await requisitar(api, "POST", "publicacoes", acao, {
      tipoProcessoId: String(tipo.id),
    });
    const resultado = await criado.json();
    expect(criado.status, JSON.stringify(resultado)).toBe(200);
    expect(resultado).toMatchObject({ numeroCnjNumero: "2026.44" });
    const ficha = await requisitar(api, "GET", "publicacoes", [
      String(orfa.id),
    ]);
    expect(await ficha.json()).toMatchObject({
      registro: { processoId: resultado.id },
    });
  } finally {
    vi.unstubAllEnvs();
  }
});

it("cadastra a requisição por clientes elegíveis e lista cliente, devedor, tipo e status distintos", async () => {
  const { registro, escritorioId, sessao } = await preparar(
    "requisicao-api-fluxo",
  );
  const cliente = await criarCliente(dbTeste, escritorioId, {
    nome: "Cliente e credor",
  });
  const devedor = await criarPessoa(dbTeste, escritorioId, {
    nome: "Entidade devedora fictícia",
  });
  const [papel] = await dbTeste
    .insert(pessoaPapelTipo)
    .values({ escritorioId, codigo: "contraparte", nome: "Parte contrária" })
    .returning();
  await dbTeste
    .insert(pessoaGrupo)
    .values({ escritorioId, pessoaId: devedor.id, grupoId: papel.id });
  const [tipo, rpv] = await dbTeste
    .insert(tiposRequisicaoPagamento)
    .values([
      { escritorioId, codigo: "MLE", nome: "Mandado" },
      { escritorioId, codigo: "RPV", nome: "RPV" },
    ])
    .returning();
  await dbTeste
    .insert(statusRequisicaoPagamento)
    .values({ escritorioId, codigo: "CADASTRADO", nome: "Cadastro inicial" });
  const api = criarApiProcessos(
    async () => ({
      ...sessao,
      permissoes: new Set([
        "requisicoes-pagamento:ver",
        "requisicoes-pagamento:criar",
        "requisicoes-pagamento:editar",
      ]),
    }),
    {
      requisicoes: {
        clientesDoProcesso: async (_tx, esc, processoId) =>
          esc === escritorioId && processoId === registro.id
            ? [cliente.id]
            : [],
        conferirFinanceiro: async () => [],
      },
    },
  );
  vi.stubEnv("APP_URL", origem);
  try {
    const candidatos = await requisitar(api, "GET", "requisicoes", [
      String(registro.id),
      "candidatos",
    ]);
    expect(await candidatos.json()).toEqual([
      { id: String(cliente.id), nome: cliente.nome },
    ]);
    const cadastro = {
      processoId: String(registro.id),
      tipoId: String(tipo.id),
      clientes: [
        {
          pessoaId: String(cliente.id),
          entidadeDevedoraId: String(devedor.id),
          contaIndicadaMle: "Conta fictícia",
          dataBase: "2026-11-20",
          dataRequerimento: "2026-11-23",
          valor: "123.45",
        },
      ],
    };
    const resposta = await requisitar(api, "POST", "requisicoes", [], cadastro);
    const salvo = await resposta.json();
    expect(resposta.status, JSON.stringify(salvo)).toBe(200);
    const lista = await requisitar(
      api,
      "GET",
      "requisicoes",
      [],
      undefined,
      "?q=Entidade+devedora",
    );
    expect(await lista.json()).toMatchObject({
      total: 1,
      itens: [
        {
          id: salvo.clientes[0].id,
          requisicaoId: salvo.requisicao.id,
          numero: registro.numeroCnjNumero,
          cliente: cliente.nome,
          devedor: devedor.nome,
          tipo: "Mandado",
          status: "Cadastro inicial",
          valor: "123.45",
        },
      ],
    });
    const detalhe = await requisitar(api, "GET", "requisicoes", [
      salvo.requisicao.id,
      "cliente",
      salvo.clientes[0].id,
    ]);
    const dadosDetalhe = await detalhe.json();
    expect(dadosDetalhe).toMatchObject({
      pagamentos: [{ numeroCiclo: 1 }],
      motivoQuitacao: "Gere o financeiro de todos os pagamentos.",
    });
    const [filho] = await dbTeste
      .insert(processo)
      .values({
        escritorioId,
        tipoProcessoId: registro.tipoProcessoId,
        numeroCnjNumero: "2026.01/01",
      })
      .returning();
    await dbTeste
      .insert(processoVinculo)
      .values({
        escritorioId,
        processoPrincipalId: registro.id,
        processoIncidenteId: filho.id,
      });
    const respostaRpv = await requisitar(api, "POST", "requisicoes", [], {
      ...cadastro,
      tipoId: String(rpv.id),
    });
    const rpvSalva = await respostaRpv.json();
    expect(respostaRpv.status, JSON.stringify(rpvSalva)).toBe(200);
    const caminho = [
      rpvSalva.requisicao.id,
      "cliente",
      rpvSalva.clientes[0].id,
    ];
    const inicial = await requisitar(api, "POST", "requisicoes", caminho, {
      expedicao: { processoFilhoId: String(filho.id) },
      pagamento: {
        processoFilhoId: String(filho.id),
        dataDeposito: "2026-11-24",
        valorBrutoDepositado: "125.00",
      },
    });
    const resultadoInicial = await inicial.json();
    expect(inicial.status, JSON.stringify(resultadoInicial)).toBe(200);
    const ajuste = await requisitar(api, "POST", "requisicoes", caminho, {
      expedicao: { protocoloDepreNumero: "DEPRE 2026-11-24" },
      pagamento: {
        id: resultadoInicial.pagamentos[0].id,
        contaIndicadaMle: "Conta atualizada",
      },
    });
    expect(ajuste.status).toBe(200);
    const atual = await requisitar(api, "GET", "requisicoes", caminho);
    expect(await atual.json()).toMatchObject({
      expedicao: {
        processoFilhoId: String(filho.id),
        protocoloDepreNumero: "DEPRE 2026-11-24",
      },
      pagamentos: [
        {
          processoFilhoId: String(filho.id),
          contaIndicadaMle: "Conta atualizada",
        },
      ],
    });
  } finally {
    vi.unstubAllEnvs();
  }
});

it("substitui padrões, preserva as palavras da etapa e impede duplicação de prioridade", async () => {
  const { sessao } = await preparar("etapas-api");
  const programa = "configuracoes-processos-etapas-de-andamentos";
  const api = criarApiProcessos(async () => ({
    ...sessao,
    permissoes: new Set([programa + ":ver", programa + ":criar"]),
  }));
  const etapa = {
    nome: "Recebida",
    descricao: "Recebida pelo escritório",
    ordemPrioridade: 10,
    cor: "#123456",
    judicial: true,
    extrajudicial: false,
    ocultaCliente: false,
    aberturaJudicial: false,
    aberturaExtrajudicial: false,
    padrao: true,
    padraoPreProcesso: false,
    palavras: ["intimação", "recebida"],
  };
  vi.stubEnv("APP_URL", origem);
  try {
    const caminho = ["etapas-de-andamentos"];
    const primeira = await requisitar(api, "POST", "catalogos", caminho, etapa);
    const corpo = await primeira.json();
    expect(primeira.status, JSON.stringify(corpo)).toBe(200);
    const duplicada = await requisitar(api, "POST", "catalogos", caminho, {
      ...etapa,
      nome: "Duplicada",
      cor: "#456789",
    });
    expect(duplicada.status).toBe(409);
    const segunda = await requisitar(api, "POST", "catalogos", caminho, {
      ...etapa,
      nome: "Distribuída",
      ordemPrioridade: 20,
      cor: "#456789",
    });
    expect(await segunda.json()).toMatchObject({
      padroesSubstituidos: ["Recebida"],
    });
    const primeiraAtual = await requisitar(api, "GET", "catalogos", [
      ...caminho,
      corpo.id,
    ]);
    expect(await primeiraAtual.json()).toMatchObject({
      nome: "Recebida",
      padrao: false,
      palavras: ["intimação", "recebida"],
    });
  } finally {
    vi.unstubAllEnvs();
  }
});
