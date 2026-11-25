import {
  beneficiarioCredito,
  levantamentoFinanceiro,
  levantamentoFinanceiroRepasse,
  processo,
  requisicaoPagamento,
  requisicaoPagamentoCliente,
  requisicaoPagamentoEtapa3,
  statusRequisicaoPagamento,
  tipoProcesso,
  tiposRequisicaoPagamento,
} from "@curciol/db/schema";
import { Money } from "@curciol/shared/money";
import { and, eq } from "drizzle-orm";
import { expect, it } from "vitest";
import {
  criarEscritorio,
  criarPessoa,
  garantirUsuarioTeste,
} from "../../db/test/fixtures.ts";
import { dbTeste as db } from "../../db/test/setup.ts";
import type { Contexto } from "../src/contexto.ts";
import { dividirHonorariosLevantamento } from "../src/levantamentos/calculo.ts";
import {
  calcularPercentuaisParceriaGravada,
  excluirParceria,
  lerParceria,
  salvarParceria,
} from "../src/levantamentos/parceria.service.ts";

async function preparar(codigo: string) {
  const { id: escritorioId } = await criarEscritorio(db, { codigo });
  await garantirUsuarioTeste(db, 914);
  const ctx: Contexto = {
    db,
    escritorioId: Number(escritorioId),
    usuario: { id: 914, nome: "Operador", isAdmin: true, isSocio: false },
    permissoes: new Set(),
    agora: new Date("2026-11-24T13:00:00.000Z"),
    requestId: codigo,
  };
  const socio = await criarPessoa(db, escritorioId, {
    nome: "Sociedade Exemplo",
  });
  const colaborador = await criarPessoa(db, escritorioId, {
    nome: "Colaborador Exemplo",
  });
  return { ctx, escritorioId, socio, colaborador };
}

async function criarFicha(
  escritorioId: bigint,
  pessoaId: bigint,
  parceriaLevantamentoId: bigint,
) {
  const [tipo] = await db
    .insert(tipoProcesso)
    .values({ escritorioId, codigo: "JUDICIAL", nome: "Judicial" })
    .returning();
  const [acao] = await db
    .insert(processo)
    .values({ escritorioId, tipoProcessoId: tipo.id })
    .returning();
  const [requisicaoTipo] = await db
    .insert(tiposRequisicaoPagamento)
    .values({ escritorioId, codigo: "RPV", nome: "RPV" })
    .returning();
  const [status] = await db
    .insert(statusRequisicaoPagamento)
    .values({ escritorioId, codigo: "CADASTRADO", nome: "Cadastrado" })
    .returning();
  const [requisicao] = await db
    .insert(requisicaoPagamento)
    .values({
      escritorioId,
      processoId: acao.id,
      tiposRequisicaoPagamentoId: requisicaoTipo.id,
    })
    .returning();
  const [cliente] = await db
    .insert(requisicaoPagamentoCliente)
    .values({
      escritorioId,
      requisicaoPagamentoId: requisicao.id,
      statusRequisicaoPagamentoId: status.id,
      pessoaId,
      entidadeDevedoraId: pessoaId,
    })
    .returning();
  const [pagamento] = await db
    .insert(requisicaoPagamentoEtapa3)
    .values({
      escritorioId,
      requisicaoPagamentoClienteId: cliente.id,
      processoFilhoId: acao.id,
    })
    .returning();
  const [beneficiario] = await db
    .insert(beneficiarioCredito)
    .values({
      escritorioId,
      nome: "Cliente e honorários",
      regra: "CLIENTE_E_HONORARIOS",
    })
    .returning();
  const [ficha] = await db
    .insert(levantamentoFinanceiro)
    .values({
      escritorioId,
      beneficiarioCreditoId: beneficiario.id,
      requisicaoPagamentoEtapa3Id: pagamento.id,
      requisicaoPagamentoId: requisicao.id,
      requisicaoPagamentoClienteId: cliente.id,
      parceriaLevantamentoId,
      regra: "CLIENTE_E_HONORARIOS",
      brutoDepositado: "13195.26",
      valorMle: "11479.87",
      descontos: "1715.39",
      pctNf: "16",
      dataLevantamento: "2026-02-10",
      valorLevantado: "12019.57",
      z: "9256.45",
      aa: "2763.12",
      ac: "442.10",
      ad: "2321.02",
    })
    .returning();
  return ficha;
}

it("07/RN-LEV-012 07/RN-LEV-015: salva os períodos efetivos e respeita o destinatário marcado", async () => {
  const { ctx, socio, colaborador } = await preparar("parc-periodos");
  const parceria = await salvarParceria(ctx, {
    nome: "  Previdência ",
    tipo: "TEMPORAL",
    marco1: "2016-11-01",
    marco2: "2018-06-01",
    participantes: [
      {
        pessoaId: socio.id,
        nivel: "MARCO1",
        percentualAntes: "50",
        percentualDepois: "25",
      },
      {
        pessoaId: colaborador.id,
        nivel: "MARCO1",
        percentualAntes: "50",
        percentualDepois: "75",
        recebeResiduo: true,
      },
    ],
  });
  expect(parceria.nome).toBe("PREVIDÊNCIA");
  expect((await lerParceria(ctx, parceria.id)).participantes).toMatchObject([
    {
      pessoaId: socio.id,
      ordem: 1,
      percentualAntes: "0.50000000",
      percentualEntre: "0.25000000",
      percentualDepois: "0.25000000",
      recebeResiduo: false,
    },
    {
      pessoaId: colaborador.id,
      ordem: 2,
      percentualAntes: "0.50000000",
      percentualEntre: "0.75000000",
      percentualDepois: "0.75000000",
      recebeResiduo: true,
    },
  ]);
  const entrada = {
    id: parceria.id,
    tipo: "FIXA" as const,
    nome: "previdencia",
    participantes: [
      { pessoaId: socio.id, percentual: "99.99", recebeResiduo: true },
    ],
  };
  await expect(salvarParceria(ctx, entrada)).rejects.toMatchObject({
    status: 422,
  });
  const outro = await preparar("parc-outro");
  await expect(lerParceria(outro.ctx, parceria.id)).rejects.toMatchObject({
    status: 404,
  });
  await expect(
    salvarParceria(ctx, {
      ...entrada,
      id: undefined,
      participantes: [
        { pessoaId: outro.socio.id, percentual: "100", recebeResiduo: true },
      ],
    }),
  ).rejects.toMatchObject({ status: 422 });
  await expect(
    salvarParceria(ctx, {
      ...entrada,
      id: undefined,
      participantes: [
        { pessoaId: socio.id, percentual: "100", recebeResiduo: true },
      ],
    }),
  ).rejects.toMatchObject({
    status: 422,
    message: expect.stringMatching(/já existe/iu),
  });
});

it("07/RN-LEV-016 07/RN-LEV-017: uma alteração mantém a ficha e os centavos já gravados", async () => {
  const { ctx, escritorioId, socio, colaborador } =
    await preparar("parc-historico");
  const entrada = {
    nome: "Parceria de exemplo",
    tipo: "FIXA" as const,
    participantes: [
      { pessoaId: colaborador.id, percentual: "50" },
      { pessoaId: socio.id, percentual: "50", recebeResiduo: true },
    ],
  };
  const parceria = await salvarParceria(ctx, entrada);
  const ad = Money.of("2321.02");
  const anteriores = dividirHonorariosLevantamento(
    ad,
    calcularPercentuaisParceriaGravada(parceria).participantes,
  );
  const ficha = await criarFicha(escritorioId, socio.id, parceria.id);
  await db.insert(levantamentoFinanceiroRepasse).values(
    anteriores.map((repasse, i) => ({
      ...repasse,
      escritorioId,
      levantamentoFinanceiroId: ficha.id,
      ordem: i + 1,
    })),
  );
  const alteracao = {
    ...entrada,
    id: parceria.id,
    participantes: [
      { pessoaId: socio.id, percentual: "70", recebeResiduo: true },
      { pessoaId: colaborador.id, percentual: "30" },
    ],
  };
  await salvarParceria(ctx, alteracao);
  const parceriaAtual = await lerParceria(ctx, parceria.id);
  expect(
    parceriaAtual.participantes.map((linha) => [linha.pessoaId, linha.ordem]),
  ).toEqual([
    [socio.id, 1],
    [colaborador.id, 2],
  ]);
  expect(
    dividirHonorariosLevantamento(
      ad,
      calcularPercentuaisParceriaGravada(parceriaAtual).participantes,
    ).map(({ pessoaId, valor }) => [pessoaId, valor]),
  ).toEqual([
    [socio.id, "1624.71"],
    [colaborador.id, "696.31"],
  ]);
  const t = levantamentoFinanceiroRepasse;
  const historico = await db
    .select()
    .from(t)
    .where(
      and(
        eq(t.escritorioId, escritorioId),
        eq(t.levantamentoFinanceiroId, ficha.id),
      ),
    )
    .orderBy(t.ordem);
  expect(
    historico.map(({ pessoaId, percentual, valor, ordem }) => [
      pessoaId,
      percentual,
      valor,
      ordem,
    ]),
  ).toEqual([
    [colaborador.id, "50.00000000", "1160.51", 1],
    [socio.id, "50.00000000", "1160.51", 2],
  ]);
  await expect(excluirParceria(ctx, parceria.id)).rejects.toMatchObject({
    status: 409,
  });
});
