import {
  andamento,
  area,
  assunto,
  auditoria,
  envolvimento,
  processo,
  processoPublicacoes,
  processoVinculo,
  processoVinculoHistorico,
  publicacao,
  publicacaoEtapa,
  publicacaoMovimentacao,
  statusProcessual,
  tipoAndamento,
  tipoProcesso,
  usuario,
} from "@curciol/db/schema";
import { and, eq } from "drizzle-orm";
import { expect, it, vi } from "vitest";
import { criarEscritorio } from "../../db/test/fixtures.ts";
import { dbTeste } from "../../db/test/setup.ts";
import type { Contexto } from "../src/contexto.ts";
import { detalharProcesso } from "../src/processos/leitura.service.ts";
import { contratosParaAtendimento } from "../src/atendimento/contrato.service.ts";
import {
  excluirCadastroProcessual,
  listarAssuntosDaArea,
  listarEnvolvimentosDoTipo,
  listarStatusDoTipo,
} from "../src/processos/cadastros.service.ts";
import {
  ancestraisDoProcesso,
  familiaVisivel,
  vincularProcessos,
  visibilidadeDoProcesso,
} from "../src/processos/familia.service.ts";
import {
  excluirProcesso,
  salvarProcesso,
  type ContratosProcessuais,
} from "../src/processos/processo.service.ts";
import {
  converterPreProcesso,
  criarPreProcesso,
  estadoProcesso,
  identificacaoProcesso,
  listarEtapasDaTrilha,
  listarPreProcessos,
  rotuloNumeroProcesso,
} from "../src/processos/pre-processo.service.ts";
import {
  criarProcessoDaPublicacao,
  principalDistinto,
  vincularPublicacao,
} from "../src/processos/publicacao-vinculo.service.ts";

async function preparar(codigo: string) {
  const { id: escritorioId } = await criarEscritorio(dbTeste, { codigo });
  const [operador] = await dbTeste
    .insert(usuario)
    .values({
      nome: "Operador",
      login: codigo,
      senhaHash: "fixture",
    })
    .returning();
  const [tipo] = await dbTeste
    .insert(tipoProcesso)
    .values({
      escritorioId,
      codigo: "JUDICIAL",
      nome: "Judicial",
    })
    .returning();
  const ctx: Contexto = {
    db: dbTeste,
    escritorioId: Number(escritorioId),
    requestId: codigo,
    agora: new Date("2026-11-21T13:05:00.000Z"),
    permissoes: new Set(),
    usuario: {
      id: Number(operador.id),
      nome: operador.nome,
      isAdmin: true,
      isSocio: false,
    },
  };
  const contratos = {
    buscar: vi.fn<ContratosProcessuais["buscar"]>(
      async (_tx, id, contratoId) =>
        id === escritorioId && contratoId === 20n
          ? {
              id: contratoId,
              numero: "CT-20",
              objeto: "<p>Planejamento <b>jurídico</b></p>",
              tipoProcessoId: tipo.id,
              envolvimentoId: null,
              areaId: null,
              assuntoId: null,
            }
          : null,
    ),
    listarIds: vi.fn<ContratosProcessuais["listarIds"]>(async () => []),
    substituir: vi.fn<ContratosProcessuais["substituir"]>(async () => {}),
    propagar: vi.fn<ContratosProcessuais["propagar"]>(async () => {}),
    processosDoCliente: vi.fn<ContratosProcessuais["processosDoCliente"]>(
      async () => [],
    ),
    processoDoContrato: vi.fn<ContratosProcessuais["processoDoContrato"]>(
      async () => null,
    ),
  } satisfies ContratosProcessuais;
  const criar = (numeroCnjNumero: string, exibirCliente = true) =>
    salvarProcesso(
      ctx,
      { numeroCnjNumero, tipoProcessoId: tipo.id, exibirCliente },
      contratos,
    );
  const publicar = async (
    dados: Partial<typeof publicacao.$inferInsert> = {},
  ) => {
    const [registro] = await dbTeste
      .insert(publicacao)
      .values({
        ...dados,
        escritorioId,
      })
      .returning();
    return registro;
  };
  const etapaInicial = async () => {
    await dbTeste
      .insert(tipoAndamento)
      .values({ escritorioId, nome: "Organização" });
    const [etapa] = await dbTeste
      .insert(publicacaoEtapa)
      .values({
        escritorioId,
        etapaNome: "Organização",
        descricao: "Trabalho iniciado.",
        ordemPrioridade: 1,
        padraoPreProcesso: true,
        judicial: true,
      })
      .returning();
    return etapa;
  };
  return { ctx, escritorioId, tipo, contratos, criar, publicar, etapaInicial };
}

it("04/RN-PRC-001 04/RN-PRC-002 04/RN-PRC-004 04/RN-PRC-008 04/RN-PRC-009 04/RN-PRC-011 04/RN-CAD-001: valida, normaliza e propaga os dados do processo", async () => {
  const { ctx, escritorioId, tipo, contratos, criar } =
    await preparar("proc-cadastro");
  const [areaLocal, outraArea] = await dbTeste
    .insert(area)
    .values([
      { escritorioId, nome: "Cível" },
      { escritorioId, nome: "Trabalhista" },
    ])
    .returning();
  const [tema] = await dbTeste
    .insert(assunto)
    .values({
      escritorioId,
      areaId: areaLocal.id,
      nome: "Responsabilidade",
    })
    .returning();
  await expect(criar(" ")).rejects.toMatchObject({ status: 422 });
  await expect(
    salvarProcesso(
      ctx,
      {
        tipoProcessoId: tipo.id,
        preProcesso: true,
        descricaoPreProcesso: "Pré",
      },
      contratos,
    ),
  ).rejects.toThrow(/Vincule o contrato/);
  const numero = "1000001-01.2020.8.26.0019";
  const novo = await salvarProcesso(
    ctx,
    {
      tipoProcessoId: tipo.id,
      numeroCnjNumero: " " + numero + " ",
      numeroOutro: "  ",
      descricaoPreProcesso: " ",
      areaId: areaLocal.id,
      assuntoId: tema.id,
      valorCausa: "R$ 1.234,56",
      contratosIds: [20n],
    },
    contratos,
  );
  expect(novo.processo).toMatchObject({
    numeroCnjNumero: numero,
    numeroOutro: null,
    descricaoPreProcesso: null,
    criadoPor: BigInt(ctx.usuario.id),
    valorCausa: "1234.56",
  });
  expect(rotuloNumeroProcesso(novo.processo)).toBe(numero);
  expect(identificacaoProcesso(novo.processo)).toContain(numero);
  await expect(criar(numero)).rejects.toMatchObject({ status: 409 });
  await expect(
    salvarProcesso(
      ctx,
      {
        tipoProcessoId: tipo.id,
        numeroCnjNumero: "outro",
        areaId: outraArea.id,
        assuntoId: tema.id,
      },
      contratos,
    ),
  ).rejects.toMatchObject({ status: 422 });
  const editado = await salvarProcesso(
    ctx,
    {
      id: novo.processo.id,
      tipoProcessoId: tipo.id,
      numeroCnjNumero: numero,
      areaId: areaLocal.id,
      assuntoId: tema.id,
      contratosIds: [20n],
    },
    contratos,
  );
  expect(editado.processo.atualizadoPor).toBe(BigInt(ctx.usuario.id));
  expect(contratos.substituir).toHaveBeenCalledWith(
    expect.anything(),
    escritorioId,
    novo.processo.id,
    [20n],
    ctx,
  );
  expect(contratos.propagar).toHaveBeenCalledWith(
    expect.anything(),
    escritorioId,
    novo.processo.id,
    expect.objectContaining({
      tipoProcessoId: tipo.id,
      areaId: areaLocal.id,
      assuntoId: tema.id,
    }),
  );
  const eventos = await dbTeste
    .select()
    .from(auditoria)
    .where(eq(auditoria.escritorioId, escritorioId));
  expect(eventos.filter((e) => e.entidade === "processo")).toHaveLength(2);
});

it("04/RN-VIN-001 04/RN-VIN-005 04/RN-VIN-006 04/RN-VIN-007 04/RN-VIN-008 04/RN-PRC-003 04/RN-PRC-007: respeita a família e recusa dois principais", async () => {
  const { ctx, escritorioId, tipo, contratos, criar } =
    await preparar("proc-familia");
  const outro = await preparar("proc-familia-outro");
  const [raiz, pai, visivel, outroPai] = await Promise.all([
    criar("001", false),
    criar("002", false),
    criar("003"),
    criar("004"),
  ]);
  await vincularProcessos(ctx, {
    principalId: raiz.processo.id,
    incidenteId: pai.processo.id,
  });
  await vincularProcessos(ctx, {
    principalId: pai.processo.id,
    incidenteId: visivel.processo.id,
  });
  await expect(
    vincularProcessos(ctx, {
      principalId: outroPai.processo.id,
      incidenteId: visivel.processo.id,
    }),
  ).rejects.toMatchObject({ status: 409 });
  await dbTeste.insert(processoVinculoHistorico).values({
    escritorioId,
    processoPrincipalId: outroPai.processo.id,
    processoIncidenteId: visivel.processo.id,
  });
  expect((await detalharProcesso(ctx, visivel.processo.id)).vinculos).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ principalId: pai.processo.id, historico: false }),
      expect.objectContaining({ principalId: outroPai.processo.id, historico: true }),
    ]),
  );
  await expect(
    vincularProcessos(ctx, {
      principalId: visivel.processo.id,
      incidenteId: visivel.processo.id,
    }),
  ).rejects.toMatchObject({ status: 422 });
  const externo = await outro.criar("005");
  await expect(
    vincularProcessos(ctx, {
      principalId: externo.processo.id,
      incidenteId: visivel.processo.id,
    }),
  ).rejects.toMatchObject({ status: 404 });
  expect(
    (await ancestraisDoProcesso(ctx, visivel.processo.id)).map(
      (item) => item.id,
    ),
  ).toEqual([pai.processo.id, raiz.processo.id]);
  expect(await visibilidadeDoProcesso(ctx, visivel.processo.id)).toMatchObject({
    liberada: false,
    primeiroOculto: { id: pai.processo.id },
    reexibir: { id: raiz.processo.id },
  });
  const inserido = await salvarProcesso(
    ctx,
    {
      tipoProcessoId: tipo.id,
      numeroCnjNumero: "006",
      exibirCliente: true,
      principalId: pai.processo.id,
    },
    contratos,
  );
  expect(inserido.processo.exibirCliente).toBe(false);
  expect(inserido.ancestralOculto?.id).toBe(raiz.processo.id);
  await dbTeste
    .update(processo)
    .set({ exibirCliente: true })
    .where(
      and(
        eq(processo.escritorioId, escritorioId),
        eq(processo.id, raiz.processo.id),
      ),
    );
  await dbTeste
    .update(processo)
    .set({ exibirCliente: true })
    .where(
      and(
        eq(processo.escritorioId, escritorioId),
        eq(processo.id, pai.processo.id),
      ),
    );
  contratos.processosDoCliente.mockResolvedValue([
    raiz.processo.id,
    visivel.processo.id,
    externo.processo.id,
  ]);
  expect(await familiaVisivel(ctx, raiz.processo.id, 50n, contratos)).toEqual([
    raiz.processo.id,
    visivel.processo.id,
  ]);
  expect(
    await familiaVisivel(ctx, visivel.processo.id, 50n, contratos),
  ).toEqual([]);
  await expect(
    vincularProcessos(ctx, {
      principalId: visivel.processo.id,
      incidenteId: raiz.processo.id,
    }),
  ).rejects.toMatchObject({ status: 409 });
  await dbTeste.insert(processoVinculo).values({
    escritorioId,
    processoPrincipalId: visivel.processo.id,
    processoIncidenteId: raiz.processo.id,
  });
  expect(
    (await ancestraisDoProcesso(ctx, raiz.processo.id)).map(({ id }) => id),
  ).toEqual([visivel.processo.id, pai.processo.id]);
  await expect(
    excluirProcesso(ctx, pai.processo.id, contratos),
  ).rejects.toMatchObject({ status: 409 });
});

it("04/RN-PRE-001 04/RN-PRE-002 04/RN-PRE-003 04/RN-PRE-004 04/RN-PRE-005 04/RN-PRE-006 04/RN-PRE-007 04/RN-PRE-008 04/RN-PRC-005: cria e converte a mesma ficha de pré-processo", async () => {
  const { ctx, escritorioId, contratos, publicar, etapaInicial, tipo } =
    await preparar("proc-conversao");
  const etapa = await etapaInicial();
  const manual = await salvarProcesso(
    ctx,
    {
      preProcesso: true,
      tipoProcessoId: tipo.id,
      descricaoPreProcesso: " Outro ",
      contratosIds: [20n],
    },
    contratos,
  );
  expect(manual.aviso).toBeNull();
  const pre = await criarPreProcesso(ctx, 20n, contratos);
  contratos.processoDoContrato.mockResolvedValueOnce(pre.id);
  const portaAtendimento = contratosParaAtendimento(
    async () => true,
    contratos,
  );
  expect(
    (
      await dbTeste.transaction((tx) =>
        portaAtendimento.criarPreProcesso(tx, ctx, 20n),
      )
    ).id,
  ).toBe(pre.id);
  expect(pre).toMatchObject({
    numeroCnjNumero: null,
    descricaoPreProcesso: "Planejamento jurídico",
    exibirCliente: true,
  });
  expect(estadoProcesso(pre)).toBe("Aguardando distribuição");
  expect(rotuloNumeroProcesso(pre)).toBe("Aguardando distribuição");
  expect((await listarEtapasDaTrilha(ctx, tipo.id)).map((r) => r.id)).toEqual([
    etapa.id,
  ]);
  expect((await listarPreProcessos(ctx, "juridico")).map((r) => r.id)).toEqual([
    pre.id,
  ]);
  const [inicial] = await dbTeste
    .select()
    .from(andamento)
    .where(
      and(
        eq(andamento.escritorioId, escritorioId),
        eq(andamento.processoId, pre.id),
      ),
    );
  expect(inicial).toMatchObject({
    titulo: "Organização",
    etapaVerificada: true,
    publicacaoEtapaId: etapa.id,
  });
  const [ponte] = await dbTeste
    .select()
    .from(processoPublicacoes)
    .where(eq(processoPublicacoes.escritorioId, escritorioId))
    .then((r) => r.filter((item) => item.processoId === pre.id));
  expect(ponte?.andamentoId).toBe(inicial.id);
  const fonte = await publicar({ numeroProcesso: "001" });
  const orfa = await publicar({ numeroProcesso: "001" });
  const convertido = await converterPreProcesso(ctx, {
    id: pre.id,
    publicacaoId: fonte.id,
    nivel: "PROCESSO",
  });
  expect(convertido).toMatchObject({
    id: pre.id,
    preProcesso: false,
    numeroCnjNumero: "001",
    dataConversao: ctx.agora,
    descricaoPreProcesso: pre.descricaoPreProcesso,
    conversaoUserId: BigInt(ctx.usuario.id),
  });
  expect(estadoProcesso(convertido)).toBe("Convertido em processo");
  expect(
    (
      await dbTeste
        .select()
        .from(publicacao)
        .where(
          and(
            eq(publicacao.escritorioId, escritorioId),
            eq(publicacao.id, orfa.id),
          ),
        )
    )[0].processoId,
  ).toBe(pre.id);
  await expect(
    converterPreProcesso(ctx, {
      id: pre.id,
      publicacaoId: fonte.id,
      nivel: "PROCESSO",
    }),
  ).rejects.toMatchObject({ status: 409 });
});

it("04/RN-CAD-001 04/RN-CAD-002 04/RN-CAD-003: filtra cadastros dependentes e impede excluir cadastros em uso", async () => {
  const { ctx, escritorioId, tipo, contratos } =
    await preparar("proc-catalogos");
  const outro = await preparar("proc-catalogos-outro");
  const [extrajudicial] = await dbTeste
    .insert(tipoProcesso)
    .values({
      escritorioId,
      codigo: "EXTRAJUDICIAL",
      nome: "Extrajudicial",
    })
    .returning();
  const [polo] = await dbTeste
    .insert(envolvimento)
    .values({
      escritorioId,
      tipoProcessoId: tipo.id,
      nome: "Autor",
    })
    .returning();
  const [status] = await dbTeste
    .insert(statusProcessual)
    .values({
      escritorioId,
      tipoProcessoId: tipo.id,
      nome: "Em análise",
    })
    .returning();
  const [areaLocal] = await dbTeste
    .insert(area)
    .values({ escritorioId, nome: "Cível" })
    .returning();
  const [tema] = await dbTeste
    .insert(assunto)
    .values({
      escritorioId,
      areaId: areaLocal.id,
      nome: "Consumo",
    })
    .returning();
  expect(
    (await listarAssuntosDaArea(ctx, areaLocal.id)).map(({ id }) => id),
  ).toEqual([tema.id]);
  expect(
    (await listarEnvolvimentosDoTipo(ctx, tipo.id)).map(({ id }) => id),
  ).toEqual([polo.id]);
  expect((await listarStatusDoTipo(ctx, tipo.id)).map(({ id }) => id)).toEqual([
    status.id,
  ]);
  expect(await listarEnvolvimentosDoTipo(ctx, extrajudicial.id)).toEqual([]);
  expect(await listarStatusDoTipo(outro.ctx, tipo.id)).toEqual([]);
  await expect(
    salvarProcesso(
      ctx,
      {
        tipoProcessoId: extrajudicial.id,
        envolvimentoId: polo.id,
        numeroCnjNumero: "EX-1",
      },
      contratos,
    ),
  ).rejects.toMatchObject({ status: 422 });
  await expect(
    excluirCadastroProcessual(ctx, "area", areaLocal.id),
  ).rejects.toMatchObject({ status: 409 });
  await expect(
    excluirCadastroProcessual(outro.ctx, "assunto", tema.id),
  ).rejects.toMatchObject({ status: 404 });
  await excluirCadastroProcessual(ctx, "status_processual", status.id);
  expect(await listarStatusDoTipo(ctx, tipo.id)).toEqual([]);
});

it("04/RN-PRC-006 04/RN-PRC-010 04/RN-VIN-002 04/RN-VIN-003 04/RN-VIN-004 04/RN-VIN-009 04/RN-VIN-010: adota apenas órfãs e vincula publicações por ids explícitos", async () => {
  const { ctx, escritorioId, contratos, criar, publicar, etapaInicial } =
    await preparar("proc-publicacao");
  const numero = "1000001-01.2020.8.26.0019";
  const [antigo, outro] = await Promise.all([criar("antigo"), criar("outro")]);
  const etapa = await etapaInicial();
  const orfa = await publicar({
    numeroProcesso: numero,
    texto: "Conteúdo da publicação fictícia",
    publicacaoEtapaId: etapa.id,
    dataDisponibilizacao: "2026-11-20",
  });
  const marcada = await publicar({
    numeroProcesso: numero,
    processoId: antigo.processo.id,
  });
  await publicar({
    numeroProcesso: "outro",
    numeroProcessoPrincipal: numero,
    processoId: outro.processo.id,
  });
  const principal = await criar(numero);
  const linhas = await dbTeste
    .select()
    .from(publicacao)
    .where(eq(publicacao.escritorioId, escritorioId));
  expect(linhas.find((r) => r.id === orfa.id)).toMatchObject({
    processoId: principal.processo.id,
    texto: orfa.texto,
    dataDisponibilizacao: orfa.dataDisponibilizacao,
  });
  const [evento] = await dbTeste
    .select()
    .from(processoPublicacoes)
    .where(
      and(
        eq(processoPublicacoes.escritorioId, escritorioId),
        eq(processoPublicacoes.publicacaoId, orfa.id),
      ),
    );
  expect(evento).toMatchObject({
    processoId: principal.processo.id,
    publicacaoEtapaId: etapa.id,
    dateLog: new Date("2026-11-20T03:00:00.000Z"),
  });
  expect(linhas.find((r) => r.id === marcada.id)?.processoId).toBe(
    antigo.processo.id,
  );
  const [vinculo] = await dbTeste
    .select()
    .from(processoVinculo)
    .where(eq(processoVinculo.escritorioId, escritorioId));
  expect(vinculo).toMatchObject({
    processoPrincipalId: principal.processo.id,
    processoIncidenteId: outro.processo.id,
  });
  expect(principalDistinto(numero + "/01", numero)).toBe(numero + "/01");
  for (const igual of [numero, " " + numero, "", null])
    expect(principalDistinto(igual, numero)).toBeNull();
  const nova = await publicar({
    numeroProcesso: numero + "/01",
    numeroProcessoPrincipal: numero,
  });
  const incidente = await criarProcessoDaPublicacao(ctx, nova.id, contratos);
  expect(incidente).toMatchObject({ numeroCnjNumero: numero + "/01" });
  await expect(
    vincularPublicacao(ctx, {
      publicacaoId: nova.id,
      processoId: antigo.processo.id,
      nivel: "PRINCIPAL",
    }),
  ).rejects.toMatchObject({ status: 409 });
  await expect(
    excluirProcesso(ctx, principal.processo.id, contratos),
  ).rejects.toMatchObject({ status: 409 });
  expect(
    await dbTeste
      .select()
      .from(publicacaoMovimentacao)
      .where(eq(publicacaoMovimentacao.escritorioId, escritorioId)),
  ).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        publicacaoId: orfa.id,
        processoId: principal.processo.id,
      }),
    ]),
  );
});
