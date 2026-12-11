import { randomBytes } from "node:crypto";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { basename, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { salvarArquivo } from "@curciol/core/arquivos";
import { listarProcessosPortal } from "@curciol/core/portal";
import * as schema from "@curciol/db/schema";
import {
  agenda,
  agendamento,
  andamento,
  atendimento,
  contratoPessoa,
  contratoProcesso,
  documento,
  estadoAgenda,
  portalAcesso,
  processo,
  processoPublicacoes,
  processoVinculo,
  publicacao,
  publicacaoEtapa,
  sessao,
  tipoAndamento,
  tipoAtendimento,
  tipoProcesso,
} from "@curciol/db/schema";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { expect, it, vi } from "vitest";
import {
  criarCliente,
  criarContratoTeste,
  criarEscritorio,
  criarProfissional,
  garantirUsuarioTeste,
} from "../../../packages/db/test/fixtures";
import { dbTeste } from "../../../packages/db/test/setup";
import { hashToken } from "../../../packages/core/src/acesso/token.service";
import { criarApiPortalConteudo } from "../src/lib/api/portal-conteudo";
import { criarDownloadArquivo } from "../src/lib/api/arquivos";

const agora = new Date("2026-11-28T12:00:00Z");
const pdf = Buffer.from("%PDF-1.7\n");

async function preparar(codigo: string) {
  const { id: escritorioId } = await criarEscritorio(dbTeste, { codigo });
  const cliente = await criarCliente(dbTeste, escritorioId, {
    cpfCnpj: "52998224725",
    nome: "Titular",
  });
  const outro = await criarCliente(dbTeste, escritorioId, {
    nome: "Outro cliente",
  });
  const profissional = await criarProfissional(dbTeste, escritorioId);
  await garantirUsuarioTeste(dbTeste, 1);
  const equipe = {
    db: dbTeste,
    escritorioId: Number(escritorioId),
    permissoes: new Set<string>(),
    usuario: { id: 1, nome: "Equipe", isAdmin: false, isSocio: false },
  };
  await dbTeste.insert(portalAcesso).values({
    escritorioId,
    pessoaId: cliente.id,
    login: cliente.cpfCnpj!,
  });
  const token = randomBytes(32).toString("base64url");
  await dbTeste.insert(sessao).values({
    id: hashToken(token),
    tipo: "portal",
    escritorioId,
    pessoaId: cliente.id,
    criadoEm: agora,
    ultimoUsoEm: agora,
    expiraEm: new Date("2026-11-29T00:00:00Z"),
    ip: "127.0.0.1",
    userAgent: "Teste local",
  });
  const tipos = await dbTeste
    .insert(tipoProcesso)
    .values([
      { escritorioId, codigo: "JUDICIAL", nome: "Judicial" },
      { escritorioId, codigo: "EXTRAJUDICIAL", nome: "Extrajudicial" },
    ])
    .returning();
  const titular = await criarContratoTeste(dbTeste, escritorioId);
  const externo = await criarContratoTeste(dbTeste, escritorioId, {
    numero: "0000002/2026",
  });
  await dbTeste.insert(contratoPessoa).values([
    {
      escritorioId,
      contratoId: titular.id,
      clienteId: cliente.id,
      percentual: "100",
    },
    {
      escritorioId,
      contratoId: externo.id,
      clienteId: outro.id,
      percentual: "100",
    },
  ]);

  async function criarProcesso(
    numero: string,
    contratado = titular,
    judicial = true,
  ) {
    const [registro] = await dbTeste
      .insert(processo)
      .values({
        escritorioId,
        tipoProcessoId: tipos[judicial ? 0 : 1].id,
        numeroCnjNumero: numero,
        exibirCliente: true,
        dataDistribuicaoProtocolo: "2026-11-01",
      })
      .returning();
    await dbTeste.insert(contratoProcesso).values({
      escritorioId,
      contratoId: contratado.id,
      processoId: registro.id,
    });
    return registro.id;
  }

  const topo = await criarProcesso("2026.01");
  const filho = await criarProcesso("2026.02", externo);
  const neto = await criarProcesso("2026.03", titular, false);
  const soOutro = await criarProcesso("2026.04", externo);
  await dbTeste.insert(processoVinculo).values([
    { escritorioId, processoPrincipalId: topo, processoIncidenteId: filho },
    { escritorioId, processoPrincipalId: filho, processoIncidenteId: neto },
  ]);

  const [estado] = await dbTeste
    .insert(estadoAgenda)
    .values({
      escritorioId,
      nome: "Confirmado",
      codigo: "confirmado",
      cor: "verde",
    })
    .returning();
  const [calendario] = await dbTeste
    .insert(agenda)
    .values({
      escritorioId,
      profissionalId: profissional.id,
      nome: "Consulta",
    })
    .returning();
  const compromissos = await dbTeste
    .insert(agendamento)
    .values(
      [cliente, outro].map(({ id }) => ({
        escritorioId,
        clienteId: id,
        agendaId: calendario.id,
        estadoAgendaId: estado.id,
        dtInicial: agora,
        dtFinal: new Date("2026-11-28T12:30:00Z"),
        observacao: "Uso interno",
      })),
    )
    .returning();
  const [tipo] = await dbTeste
    .insert(tipoAtendimento)
    .values({ codigo: "AVULSO", nome: "Avulso" })
    .onConflictDoUpdate({
      target: tipoAtendimento.codigo,
      set: { nome: "Avulso" },
    })
    .returning();
  const fichas = await dbTeste
    .insert(atendimento)
    .values(
      [cliente, outro].map(({ id }) => ({
        escritorioId,
        clienteId: id,
        profissionalId: profissional.id,
        tipoAtendimentoId: tipo.id,
      })),
    )
    .returning();
  const arquivo = await salvarArquivo(
    { ...equipe, agora, requestId: "portal-teste" },
    {
      nome: "Documento.pdf",
      bytes: pdf,
      permitidos: ["pdf"],
      maxBytes: 100,
    },
  );
  const docs = await dbTeste
    .insert(documento)
    .values([
      ...fichas.map(({ id }) => ({
        escritorioId,
        atendimentoId: id,
        arquivoDocxId: arquivo.id,
        arquivoPdfId: arquivo.id,
        observacao: "Anotação privada",
      })),
      {
        escritorioId,
        atendimentoId: fichas[0].id,
        arquivoDocxId: arquivo.id,
        arquivoPdfId: arquivo.id,
        invalidadoEm: agora,
      },
      {
        escritorioId,
        atendimentoId: fichas[0].id,
        arquivoDocxId: arquivo.id,
      },
    ])
    .returning();

  return {
    escritorioId,
    cliente,
    outro,
    equipe,
    token,
    topo,
    filho,
    neto,
    soOutro,
    compromissos,
    docs,
    arquivo,
  };
}

async function inserirLinhaDoTempo(
  dados: Awaited<ReturnType<typeof preparar>>,
) {
  const { escritorioId, topo, neto, filho } = dados;
  const [abertura, recente, avancada, oculta, foraDaTrilha] = await dbTeste
    .insert(publicacaoEtapa)
    .values([
      {
        escritorioId,
        etapaNome: "Organização documental",
        judicial: true,
        aberturaJudicial: true,
        ordemPrioridade: 1,
      },
      {
        escritorioId,
        etapaNome: "Protocolo",
        judicial: true,
        ordemPrioridade: 2,
      },
      {
        escritorioId,
        etapaNome: "Decisão",
        judicial: true,
        ordemPrioridade: 3,
        descricao: "Resumo informado pelo escritório",
      },
      {
        escritorioId,
        etapaNome: "Oculta",
        judicial: true,
        ordemPrioridade: 4,
        ocultaCliente: true,
      },
      {
        escritorioId,
        etapaNome: "Extrajudicial",
        extrajudicial: true,
        ordemPrioridade: 5,
      },
    ])
    .returning();
  const [tipo] = await dbTeste
    .insert(tipoAndamento)
    .values({ escritorioId, nome: "Andamento" })
    .returning();
  const movimentos = [
    {
      processoId: topo,
      etapa: recente,
      detalhe: "Publicação recente",
      data: "2026-11-18",
      pub: true,
      verificada: true,
    },
    {
      processoId: neto,
      etapa: avancada,
      detalhe: "Avanço do neto",
      data: "2026-11-10",
      pub: false,
      verificada: true,
    },
    {
      processoId: filho,
      etapa: avancada,
      detalhe: "Andamento de outro cliente",
      data: "2026-11-20",
      pub: false,
      verificada: true,
    },
    {
      processoId: topo,
      etapa: oculta,
      detalhe: "Etapa oculta",
      data: "2026-11-22",
      pub: true,
      verificada: true,
    },
    {
      processoId: topo,
      etapa: recente,
      detalhe: "Sem verificação",
      data: "2026-11-24",
      pub: true,
      verificada: false,
    },
    {
      processoId: neto,
      etapa: foraDaTrilha,
      detalhe: "Fora da trilha",
      data: "2026-11-25",
      pub: false,
      verificada: true,
    },
  ];
  for (const {
    processoId,
    etapa,
    detalhe,
    data,
    pub,
    verificada,
  } of movimentos) {
    const fonte = pub
      ? {
          publicacaoId: (
            await dbTeste
              .insert(publicacao)
              .values({
                escritorioId,
                processoId,
                publicacaoEtapaId: etapa.id,
                etapaVerificada: verificada,
                dataDisponibilizacao: data,
                titulo: "Título interno",
                texto: "Texto interno",
              })
              .returning()
          )[0].id,
        }
      : {
          andamentoId: (
            await dbTeste
              .insert(andamento)
              .values({
                escritorioId,
                processoId,
                tipoAndamentoId: tipo.id,
                publicacaoEtapaId: etapa.id,
                etapaVerificada: verificada,
                dataAndamento: new Date(data + "T15:00:00Z"),
                titulo: "Título interno",
              })
              .returning()
          )[0].id,
        };
    await dbTeste.insert(processoPublicacoes).values({
      escritorioId,
      processoId,
      publicacaoEtapaId: etapa.id,
      complemento: detalhe,
      ...fonte,
    });
  }
  return { abertura, recente, avancada };
}

it("11/RN-POR-006 11/RN-POR-007 11/RN-POR-008 13/RN-SEG-012 13/RN-SEG-017: valida a sessão e o titular para cada leitura e download do portal", async () => {
  const pasta = await mkdtemp(
    fileURLToPath(
      new URL("../../../.tooling/portal-conteudo-", import.meta.url),
    ),
  );
  vi.stubEnv("FILES_DIR", pasta);
  try {
    const local = await preparar("portal-conteudo");
    const remoto = await preparar("portal-outro-escritorio");
    const { avancada } = await inserirLinhaDoTempo(local);
    const api = criarApiPortalConteudo({
      obterBanco: () => dbTeste,
      resolverEquipe: async (request) =>
        request.headers.get("cookie") === "sid=equipe" ? local.equipe : null,
      agora: () => agora,
    });
    const executar = (
      caminho: string,
      cookie = "portal_sid=" + local.token,
    ) => {
      const url = new URL("http://localhost/api/portal/" + caminho);
      const segmentos = url.pathname.split("/").slice(3);
      return api.GET(new Request(url, { headers: { cookie } }), {
        params: Promise.resolve({ caminho: segmentos }),
      });
    };
    const sucesso = async (caminho: string) => {
      const resposta = await executar(caminho);
      expect(resposta.status, caminho).toBe(200);
      expect(resposta.headers.get("cache-control")).toBe("no-store");
      return resposta.json();
    };

    for (const caminho of [
      "processos",
      "processos/" + local.topo,
      "processos/" + local.topo + "/timeline",
      "agendamentos",
      "agendamentos/" + local.compromissos[0].id,
      "documentos",
      "documentos/" + local.docs[0].id + "/download",
    ]) {
      expect((await executar(caminho, "")).status, caminho).toBe(401);
      expect((await executar(caminho, "sid=equipe")).status, caminho).toBe(403);
    }
    for (const id of [local.neto, local.filho, local.soOutro, remoto.topo]) {
      expect((await executar("processos/" + id)).status).toBe(404);
      expect((await executar("processos/" + id + "/timeline")).status).toBe(
        404,
      );
    }
    for (const id of [local.compromissos[1].id, remoto.compromissos[0].id])
      expect((await executar("agendamentos/" + id)).status).toBe(404);
    for (const id of [
      local.docs[1].id,
      local.docs[2].id,
      local.docs[3].id,
      remoto.docs[0].id,
    ])
      expect((await executar("documentos/" + id + "/download")).status).toBe(
        404,
      );

    const processos = await sucesso("processos?cliente_id=" + local.outro.id);
    expect(processos).toMatchObject({
      total: 1,
      page: 1,
      pageSize: 20,
      itens: [
        { id: String(local.topo), etapaAtual: { id: String(avancada.id) } },
      ],
    });
    const ficha = await sucesso("processos/" + local.topo);
    expect(ficha).toMatchObject({
      id: String(local.topo),
      etapaAtual: { nome: "Decisão" },
    });
    expect(ficha.etapas.map((etapa: { nome: string }) => etapa.nome)).toEqual([
      "Organização documental",
      "Protocolo",
      "Decisão",
    ]);
    const timeline = await sucesso("processos/" + local.topo + "/timeline");
    expect(
      timeline.itens.map(
        (item: { complemento: string | null }) => item.complemento,
      ),
    ).toEqual(["Publicação recente", "Avanço do neto", null]);
    expect(JSON.stringify(timeline)).not.toMatch(
      /2026\.03|processoId|Título interno|Texto interno/,
    );
    expect(
      await sucesso("processos/" + local.topo + "/timeline?page=2"),
    ).toMatchObject({ total: 3, itens: [], page: 2 });
    expect(await sucesso("processos?tipo=EXTRAJUDICIAL")).toMatchObject({
      total: 0,
      itens: [],
    });
    expect((await executar("processos?sort=clienteId")).status).toBe(400);
    expect(await sucesso("processos?f_numero=2026.04")).toMatchObject({ total: 0, itens: [] });
    expect(await sucesso("processos?sort=etapa&f_etapa=decisao")).toMatchObject({ total: 1, itens: [{ id: String(local.topo) }] });
    expect(
      await sucesso("agendamentos?pessoa_id=" + local.outro.id),
    ).toMatchObject({
      total: 1,
      itens: [{ id: String(local.compromissos[0].id) }],
    });
    expect(await sucesso("agendamentos?sort=inicio&f_agenda=" + local.compromissos[0].agendaId))
      .toMatchObject({ total: 1, agendas: [{ id: String(local.compromissos[0].agendaId) }] });
    expect(await sucesso("agendamentos?f_agenda=" + remoto.compromissos[0].agendaId))
      .toMatchObject({ total: 0, itens: [] });
    expect(
      await sucesso("agendamentos/" + local.compromissos[0].id),
    ).not.toHaveProperty("observacao");
    expect(await sucesso("documentos?key=" + local.outro.id)).toMatchObject({
      total: 1,
      itens: [{ id: String(local.docs[0].id) }],
    });
    expect(await sucesso("documentos?sort=emitido&f_nome=sem-registro")).toMatchObject({ total: 0, itens: [] });
    const resposta = await executar(
      "documentos/" + local.docs[0].id + "/download",
    );
    expect(resposta.status).toBe(200);
    expect(resposta.headers.get("content-type")).toBe("application/pdf");
    expect(Buffer.from(await resposta.arrayBuffer())).toEqual(pdf);
    expect(
      (
        await criarDownloadArquivo()(
          new Request("http://localhost/api/arquivos/" + local.arquivo.id, {
            headers: { cookie: "portal_sid=" + local.token },
          }),
          { params: Promise.resolve({ id: local.arquivo.id }) },
        )
      ).status,
    ).toBe(401);

    await dbTeste
      .update(processo)
      .set({ exibirCliente: false })
      .where(eq(processo.id, local.filho));
    expect((await sucesso("processos/" + local.topo)).etapaAtual.nome).toBe(
      "Protocolo",
    );
    await dbTeste
      .update(processo)
      .set({ exibirCliente: false })
      .where(eq(processo.id, local.topo));
    expect((await executar("processos/" + local.topo)).status).toBe(404);
  } finally {
    vi.unstubAllEnvs();
    const criada = await realpath(pasta);
    const raiz = await realpath(
      fileURLToPath(new URL("../../../.tooling/", import.meta.url)),
    );
    if (
      dirname(criada) !== raiz ||
      !basename(criada).startsWith("portal-conteudo-")
    )
      throw new Error("Pasta de teste fora da área isolada");
    await rm(criada, { recursive: true, force: true });
  }
}, 20_000);

it("13/RN-PERF-001 13/RN-PERF-002: carrega 100 processos do portal em 5 consultas de dados", async () => {
  const { id: escritorioId } = await criarEscritorio(dbTeste, {
    codigo: "portal-lote",
  });
  const { id: pessoaId } = await criarCliente(dbTeste, escritorioId);
  const { id: contratoId } = await criarContratoTeste(dbTeste, escritorioId);
  await dbTeste.insert(contratoPessoa).values({
    escritorioId,
    contratoId,
    clienteId: pessoaId,
    percentual: "100",
  });
  const [{ id: tipoProcessoId }] = await dbTeste
    .insert(tipoProcesso)
    .values({
      escritorioId,
      codigo: "JUDICIAL",
      nome: "Judicial",
    })
    .returning();
  const processos = await dbTeste
    .insert(processo)
    .values(
      Array.from({ length: 101 }, (_, posicao) => ({
        escritorioId,
        tipoProcessoId,
        exibirCliente: true,
        numeroCnjNumero: String(posicao + 1).padStart(3, "0"),
      })),
    )
    .returning({ id: processo.id });
  await dbTeste
    .insert(contratoProcesso)
    .values(
      processos.map(({ id }) => ({ escritorioId, processoId: id, contratoId })),
    );
  const consultas: string[] = [];
  const db = drizzle(dbTeste.$client, {
    schema,
    logger: {
      logQuery(consulta) {
        if (/^(?:select|\s*with)\s/i.test(consulta)) consultas.push(consulta);
      },
    },
  });
  const resultado = await listarProcessosPortal(
    { db, escritorioId, pessoaId, representanteId: null, csrfToken: "fixture" },
    { page: 1, pageSize: 100, sort: "numero", dir: "desc" },
  );
  expect(resultado).toMatchObject({ total: 101, page: 1, pageSize: 100 });
  expect(resultado.itens).toHaveLength(100);
  expect(resultado.itens[0].numero).toBe("101");
  expect(resultado.itens.at(-1)?.numero).toBe("002");
  expect(consultas).toHaveLength(5);
}, 20_000);
