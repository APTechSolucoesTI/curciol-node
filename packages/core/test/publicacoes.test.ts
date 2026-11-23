import {
  configBuscaAPartir,
  configBuscaPrazo,
  configBuscaPrazoTexto,
  escritorioIntegracao,
  etapaPalavrasChaves,
  grupo,
  jobExecucao,
  mensagemSaida,
  notificacao,
  pessoa,
  processoVinculo,
  publicacaoSugestaoPrazo,
  tipoPrazo,
  usuarioEscritorio,
  usuarioGrupo,
  processo,
  processoPublicacoes,
  publicacao,
  publicacaoEtapa,
  publicacaoMovimentacao,
  publicacaoProfissional,
  tipoProcesso,
  tipoAndamento,
} from "@curciol/db/schema";
import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  criarEscritorio,
  criarProfissional,
  garantirUsuarioTeste,
} from "../../db/test/fixtures.ts";
import { dbTeste } from "../../db/test/setup.ts";
import { cifrar } from "../src/cripto.ts";
import { salvarAndamento } from "../src/processos/andamento.service.ts";
import { criarClienteAasp } from "@curciol/integrations/publicacoes";
import {
  criarFakePublicacoes,
  intimacaoFicticia,
} from "@curciol/integrations/publicacoes/fake";
import {
  alterarEtapaPublicacao,
  alternarEtapaVerificada,
  confirmarSemPrazo,
  contarPublicacoes,
  estadoSincronizacao,
  excluirClassificacao,
  extrairNumerosPublicacao,
  prepararTarefaDaPublicacao,
  removerPrazo,
  sincronizar,
  sincronizarEscritoriosAgendados,
  statusPublicacao,
} from "../src/processos/publicacao.service.ts";

const cnj = "1000001-01.2020.8.26.0019";
const periodo = { de: "2026-11-21", ate: "2026-11-21" };
beforeEach(() =>
  vi.stubEnv("APP_ENCRYPTION_KEY", randomBytes(32).toString("hex")),
);
afterEach(() => vi.unstubAllEnvs());

async function preparar(codigo: string) {
  const unidade = await criarEscritorio(dbTeste, {
    codigo,
    cronAvisoWhatsapp: "11900000001",
  });
  const profissional = await criarProfissional(dbTeste, unidade.id);
  const [tipo] = await dbTeste
    .insert(tipoProcesso)
    .values({
      escritorioId: unidade.id,
      codigo: "JUDICIAL",
      nome: "Judicial",
    })
    .returning();
  const [registro] = await dbTeste
    .insert(processo)
    .values({
      escritorioId: unidade.id,
      tipoProcessoId: tipo.id,
      numeroCnjNumero: cnj,
    })
    .returning();
  const [padrao, audiencia, sentenca] = await dbTeste
    .insert(publicacaoEtapa)
    .values([
      {
        escritorioId: unidade.id,
        etapaNome: "Sem classificação",
        padrao: true,
      },
      {
        escritorioId: unidade.id,
        etapaNome: "Audiência",
        judicial: true,
        ordemPrioridade: 30,
      },
      {
        escritorioId: unidade.id,
        etapaNome: "Sentença",
        judicial: true,
        ordemPrioridade: 50,
      },
    ])
    .returning();
  await dbTeste.insert(etapaPalavrasChaves).values([
    {
      escritorioId: unidade.id,
      publicacaoEtapaId: audiencia.id,
      palavraChave: "audiência designada",
    },
    {
      escritorioId: unidade.id,
      publicacaoEtapaId: sentenca.id,
      palavraChave: "sentença",
    },
  ]);
  await dbTeste.insert(escritorioIntegracao).values({
    escritorioId: unidade.id,
    tipo: "publicacoes",
    segredoCifrado: cifrar(
      JSON.stringify({
        [String(profissional.id)]: "chave-ficticia",
        "99999": "sem-profissional",
      }),
    ),
  });
  return {
    unidade,
    profissional,
    registro,
    padrao,
    audiencia,
    sentenca,
    ctx: {
      db: dbTeste,
      escritorioId: Number(unidade.id),
      agora: new Date("2026-11-21T13:00:00Z"),
      requestId: codigo,
    },
  };
}

it("04/RN-PUB-001 04/RN-PUB-002 04/RN-PUB-003 04/RN-PUB-004 04/RN-PUB-005 04/RN-PUB-006 04/RN-PUB-007 04/RN-PUB-008 04/RN-PUB-009 04/RN-PUB-010 04/RN-ETP-001 04/RN-ETP-002: importa, vincula, classifica e reprocessa sem duplicar", async () => {
  const { ctx, unidade, registro, audiencia, profissional } =
    await preparar("pub-importa");
  const recalcular = vi.fn(async () => {});
  const noticia = intimacaoFicticia({
    numeroUnicoProcesso: cnj,
    textoPublicacao:
      '<p>Fica designada audiência... Audiência designada para 10/12. Proferida sentença.</p>"https://anexo.invalid',
  });
  const buscar = vi.fn(criarFakePublicacoes([noticia]).buscar);
  await expect(
    sincronizar(ctx, periodo, { cliente: { buscar }, recalcular }),
  ).resolves.toMatchObject({ novas: 1, existentes: 0 });
  expect(buscar).toHaveBeenCalledExactlyOnceWith("chave-ficticia", periodo.de);
  await expect(
    sincronizar(ctx, periodo, {
      cliente: criarFakePublicacoes([
        { ...noticia, textoPublicacao: "outra versão" },
      ]),
      recalcular,
    }),
  ).resolves.toMatchObject({ novas: 0, existentes: 1 });
  const itens = await dbTeste
    .select()
    .from(publicacao)
    .where(eq(publicacao.escritorioId, unidade.id));
  expect(itens).toHaveLength(1);
  expect(itens[0]).toMatchObject({
    processoId: registro.id,
    publicacaoEtapaId: audiencia.id,
    etapaVerificada: false,
    texto:
      "Fica designada audiência... Audiência designada para 10/12. Proferida sentença.",
    dataDisponibilizacao: "2026-11-21",
    numeroArquivo: noticia.numeroArquivo,
  });
  expect(recalcular).toHaveBeenCalledTimes(2);
  expect(
    await dbTeste
      .select()
      .from(processoPublicacoes)
      .where(eq(processoPublicacoes.escritorioId, unidade.id)),
  ).toHaveLength(1);
  expect(
    await dbTeste
      .select()
      .from(publicacaoMovimentacao)
      .where(
        and(
          eq(publicacaoMovimentacao.escritorioId, unidade.id),
          eq(publicacaoMovimentacao.descricao, "Publicação sincronizada."),
        ),
      ),
  ).toHaveLength(1);
  expect(
    await dbTeste
      .select()
      .from(publicacaoProfissional)
      .where(eq(publicacaoProfissional.escritorioId, unidade.id)),
  ).toMatchObject([
    {
      profissionalId: profissional.id,
      codigoRelacionamento: noticia.codigoRelacionamento,
    },
  ]);
  expect(
    await dbTeste
      .select()
      .from(jobExecucao)
      .where(eq(jobExecucao.escritorioId, unidade.id)),
  ).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        status: "ok",
        mensagem: "Publicações sincronizadas. 1 novas e 0 existentes.",
      }),
    ]),
  );
  expect(
    await dbTeste
      .select()
      .from(mensagemSaida)
      .where(eq(mensagemSaida.escritorioId, unidade.id)),
  ).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        destino: "11900000001",
        payload: { texto: "Curciol: Crontab concluído" },
      }),
    ]),
  );
  await dbTeste
    .update(pessoa)
    .set({ excluidoEm: ctx.agora })
    .where(
      and(eq(pessoa.escritorioId, unidade.id), eq(pessoa.id, profissional.id)),
    );
  await sincronizar(ctx, periodo, { cliente: { buscar } });
  expect(buscar).toHaveBeenCalledTimes(1);
});

it("04/RN-PUB-005 04/RN-PUB-006 04/RN-PUB-007 04/RN-PUB-009: une incidente ao principal e recria sugestões por gatilho", async () => {
  const { ctx, unidade, registro, padrao } = await preparar("pub-incidente");
  const escritorioId = unidade.id;
  const numero = cnj + "/01";
  const [incidente] = await dbTeste
    .insert(processo)
    .values({
      escritorioId,
      tipoProcessoId: registro.tipoProcessoId,
      numeroCnjNumero: numero,
    })
    .returning();
  const [tipo] = await dbTeste
    .insert(tipoPrazo)
    .values({ escritorioId, codigo: "UTIL", nome: "Útil" })
    .returning();
  const [inicio] = await dbTeste
    .insert(configBuscaAPartir)
    .values({ escritorioId, nome: "A contar de", addDias: 1 })
    .returning();
  const [regra] = await dbTeste
    .insert(configBuscaPrazo)
    .values({
      escritorioId,
      titulo: "Contestação",
      prazo: 15,
      tipoPrazoId: tipo.id,
      configBuscaAPartirId: inicio.id,
    })
    .returning();
  await dbTeste.insert(configBuscaPrazoTexto).values({
    escritorioId,
    configBuscaPrazoId: regra.id,
    texto: "apresentar defesa",
  });
  const texto = numero + " APRESENTAR defesa";
  const fonte = intimacaoFicticia({
    numeroUnicoProcesso: cnj,
    textoPublicacao: texto,
  });
  const [preservada] = await dbTeste
    .insert(publicacao)
    .values({
      escritorioId,
      numeroProcesso: numero,
      processoId: registro.id,
    })
    .returning();
  for (let i = 0; i < 2; i++) {
    await sincronizar(ctx, periodo, { cliente: criarFakePublicacoes([fonte]) });
    expect(
      await dbTeste
        .select()
        .from(publicacaoSugestaoPrazo)
        .where(eq(publicacaoSugestaoPrazo.escritorioId, escritorioId)),
    ).toMatchObject([{ configBuscaPrazoId: regra.id, resultadoBusca: texto }]);
  }
  expect(
    await dbTeste
      .select()
      .from(processoVinculo)
      .where(eq(processoVinculo.escritorioId, escritorioId)),
  ).toMatchObject([
    { processoPrincipalId: registro.id, processoIncidenteId: incidente.id },
  ]);
  const itens = await dbTeste
    .select()
    .from(publicacao)
    .where(eq(publicacao.escritorioId, escritorioId));
  expect(itens.find((item) => item.id === preservada.id)?.processoId).toBe(
    registro.id,
  );
  expect(
    itens.find((item) => item.numeroArquivo === fonte.numeroArquivo),
  ).toMatchObject({ processoId: incidente.id, publicacaoEtapaId: padrao.id });
});

it.each([
  [cnj, cnj + "/01 texto", cnj + "/01", cnj],
  [cnj, cnj + "/50000 texto", cnj, null],
  [cnj, cnj + "/SP texto", cnj, null],
  [cnj, "(processo principal 12345)", cnj, "12345"],
  [cnj, "Nº origem: 12345; um texto", cnj, "12345"],
  [
    "0000001-01.2020.8.26.0500",
    "Processo de origem: 12345/1",
    "0000001-01.2020.8.26.0500",
    "12345/01",
  ],
  ["", "recurso (2019/0123456-7)", "2019", null],
  ["10000010120208260019", "", cnj, null],
])(
  "04/RN-PUB-004: número %s com texto %s",
  (numero, texto, unico, principal) => {
    expect(extrairNumerosPublicacao(numero, texto)).toEqual({
      unico,
      principal,
    });
  },
);

function sinal() {
  let emitir!: () => void;
  const promessa = new Promise<void>((resolver) => {
    emitir = resolver;
  });
  return { emitir, promessa };
}

it("04/RN-PUB-010 13/RN-PERF-006: cron, clique manual e novas tentativas compartilham uma trava", async () => {
  const { ctx, unidade } = await preparar("pub-trava");
  const outra = await preparar("pub-trava-outra");
  await garantirUsuarioTeste(dbTeste, 3);
  const [admin] = await dbTeste
    .insert(grupo)
    .values({ codigo: "admin", nome: "Admin" })
    .returning();
  await dbTeste
    .insert(usuarioEscritorio)
    .values({ escritorioId: unidade.id, usuarioId: 3n });
  await dbTeste
    .insert(usuarioGrupo)
    .values({ grupoId: admin.id, usuarioId: 3n });
  const iniciou = sinal();
  const fim = sinal();
  const emCurso = sincronizar(
    ctx,
    periodo,
    {
      cliente: {
        async buscar() {
          iniciou.emitir();
          await fim.promessa;
          throw new Error("chave-ficticia");
        },
      },
    },
    "publicacoes.hoje",
  );
  const erro = expect(emCurso).rejects.toMatchObject({
    codigo: "sincronizacao_falhou",
  });
  await iniciou.promessa;
  try {
    expect(await estadoSincronizacao(ctx)).toEqual({ emAndamento: true });
    expect(await estadoSincronizacao(outra.ctx)).toEqual({
      emAndamento: false,
    });
    for (const nome of [undefined, "publicacoes.sete_dias"] as const) {
      await expect(
        sincronizar(ctx, periodo, { cliente: criarFakePublicacoes([]) }, nome),
      ).rejects.toMatchObject({
        codigo: "sincronizacao_em_andamento",
        status: 409,
      });
    }
    expect(
      await sincronizarEscritoriosAgendados(ctx, "publicacoes.sete_dias", {
        cliente: criarFakePublicacoes([]),
      }),
    ).toEqual({ concluidas: 0, falhas: 0, ocupadas: 2 });
  } finally {
    fim.emitir();
    await erro;
  }
  expect(await estadoSincronizacao(ctx)).toEqual({ emAndamento: false });
  await expect(
    sincronizar(ctx, periodo, { cliente: criarFakePublicacoes([]) }),
  ).resolves.toMatchObject({ novas: 0 });
  expect(
    await dbTeste
      .select()
      .from(jobExecucao)
      .where(eq(jobExecucao.escritorioId, unidade.id)),
  ).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        status: "erro",
        mensagem: "Falha ao sincronizar publicações.",
      }),
    ]),
  );
  expect(
    await dbTeste
      .select()
      .from(notificacao)
      .where(eq(notificacao.escritorioId, unidade.id)),
  ).toMatchObject([
    { usuarioId: 3n, titulo: "Falha na sincronização de publicações" },
  ]);
  expect(
    await dbTeste
      .select()
      .from(notificacao)
      .where(eq(notificacao.escritorioId, outra.unidade.id)),
  ).toHaveLength(0);
  const clicou = sinal();
  const concluiu = sinal();
  const manual = sincronizar(ctx, periodo, {
    cliente: {
      async buscar() {
        clicou.emitir();
        await concluiu.promessa;
        return [];
      },
    },
  });
  await clicou.promessa;
  try {
    await expect(
      sincronizar(ctx, periodo, { cliente: criarFakePublicacoes([]) }),
    ).rejects.toMatchObject({
      status: 409,
      codigo: "sincronizacao_em_andamento",
    });
  } finally {
    concluiu.emitir();
    await manual;
  }
});

it("04/RN-PUB-020 04/RN-PUB-021 04/RN-PUB-022 04/RN-PUB-023 04/RN-PUB-024 04/RN-PUB-025 04/RN-ETP-003 04/RN-ETP-004 04/RN-ETP-010: trata a fila e mantém a ponte coerente", async () => {
  const { ctx, unidade, registro, sentenca, audiencia } =
    await preparar("pub-acoes");
  const [item] = await dbTeste
    .insert(publicacao)
    .values({
      escritorioId: unidade.id,
      numeroProcesso: cnj,
      processoId: registro.id,
      publicacaoEtapaId: audiencia.id,
      prazo: "2026-11-26",
    })
    .returning();
  await dbTeste
    .insert(publicacao)
    .values({ escritorioId: unidade.id, dataEntrega: "2026-11-21" });
  expect(statusPublicacao(item, periodo.de, 0)).toEqual({
    status: "Adicionar tarefa",
    alerta: "Prazo a expirar",
  });
  expect(prepararTarefaDaPublicacao(item)).toEqual({
    publicacaoId: item.id,
    titulo: cnj,
    prazo: "2026-11-26",
  });
  await expect(removerPrazo(ctx, item.id, 1)).rejects.toMatchObject({
    status: 409,
  });
  await removerPrazo(ctx, item.id, 0);
  expect(await contarPublicacoes(ctx)).toMatchObject({ naoTratado: 1 });
  await confirmarSemPrazo(ctx, item.id);
  expect(await contarPublicacoes(ctx)).toMatchObject({ naoTratado: 0 });
  expect(await alternarEtapaVerificada(ctx, item.id)).toMatchObject({
    etapaVerificada: true,
  });
  await alterarEtapaPublicacao(ctx, item.id, sentenca.id);
  expect(
    await dbTeste
      .select()
      .from(processoPublicacoes)
      .where(eq(processoPublicacoes.escritorioId, unidade.id)),
  ).toMatchObject([{ publicacaoEtapaId: sentenca.id }]);
  await expect(
    dbTeste.insert(publicacaoEtapa).values({
      escritorioId: unidade.id,
      etapaNome: "Repetida",
      ordemPrioridade: 50,
    }),
  ).rejects.toMatchObject({ cause: { code: "23505" } });
  await garantirUsuarioTeste(dbTeste, 3);
  const [tipo] = await dbTeste
    .insert(tipoAndamento)
    .values({
      escritorioId: unidade.id,
      nome: "Despacho",
    })
    .returning();
  const manual = await salvarAndamento(
    {
      ...ctx,
      usuario: { id: 3, nome: "Operadora", isAdmin: true, isSocio: false },
      permissoes: new Set(),
    },
    {
      processoId: registro.id,
      tipoAndamentoId: tipo.id,
      titulo: "Despacho registrado",
      dataAndamento: ctx.agora,
      publicacaoEtapaId: sentenca.id,
      etapaVerificada: true,
      texto: null,
    },
  );
  expect(await excluirClassificacao(ctx)).toBe(1);
  expect(
    await dbTeste
      .select()
      .from(processoPublicacoes)
      .where(eq(processoPublicacoes.escritorioId, unidade.id)),
  ).toMatchObject([
    {
      andamentoId: manual.id,
      publicacaoId: null,
      publicacaoEtapaId: sentenca.id,
    },
  ]);
});

it("04/RN-PUB-004: cliente HTTP usa autenticação e datas do contrato com transporte injetado", async () => {
  const transporte = vi.fn<typeof fetch>(async () =>
    Response.json({ intimacoes: [intimacaoFicticia()] }),
  );
  expect(
    await criarClienteAasp(transporte).buscar("chave fictícia", periodo.de),
  ).toHaveLength(1);
  const url = new URL(String(transporte.mock.calls[0][0]));
  expect(url.pathname).toBe("/api/Associado/intimacao/json");
  expect(url.searchParams.get("chave")).toBe("chave fictícia");
  expect(url.searchParams.get("data")).toBe("21/11/2026");
});
