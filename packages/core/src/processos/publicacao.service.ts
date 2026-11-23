import type { Banco } from "@curciol/db";
import {
  escritorio,
  escritorioIntegracao,
  jobExecucao,
} from "@curciol/db/schema";
import {
  criarClienteAasp,
  type ClientePublicacoes,
} from "@curciol/integrations/publicacoes";
import { dataISOEmSP, somarDiasEmSP } from "@curciol/shared/datas";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { buscarDestinatariosAdmin } from "../acesso/destinatarios-admin.ts";
import type { Contexto } from "../contexto.ts";
import { enfileirarMensagem } from "../mensageria/outbox.ts";
import { notificar } from "../notificacoes/notificacao.service.ts";
import { transacaoProcessual } from "./dados-processo.ts";
import { recalcularSugestoes } from "./prazo-sugestao.service.ts";
import { classificarEtapas } from "./publicacao-etapa.service.ts";
import {
  buscarChavesAasp,
  importarIntimacao,
} from "./publicacao-importacao.ts";

export { extrairNumerosPublicacao } from "./publicacao-texto.ts";
export {
  alterarEtapaPublicacao,
  classificarEtapas,
  excluirClassificacao,
} from "./publicacao-etapa.service.ts";
export {
  alternarEtapaVerificada,
  confirmarSemPrazo,
  contarPublicacoes,
  prepararTarefaDaPublicacao,
  removerPrazo,
  statusPublicacao,
} from "./publicacao-acoes.service.ts";

export type ContextoPublicacoes = Pick<
  Contexto,
  "db" | "escritorioId" | "agora" | "requestId"
> &
  Partial<Pick<Contexto, "usuario">>;
type Periodo = { de: string; ate: string };
type Adaptadores = {
  cliente?: ClientePublicacoes;
  recalcular?: typeof recalcularSugestoes;
};
type JobCron = "publicacoes.hoje" | "publicacoes.sete_dias";
const chaveTrava = "publicacoes.sincronizar";
const jobs = [chaveTrava, "publicacoes.hoje", "publicacoes.sete_dias"];

async function escritorioAtivo(ctx: ContextoPublicacoes) {
  const [registro] = await ctx.db
    .select({ destino: escritorio.cronAvisoWhatsapp })
    .from(escritorio)
    .where(
      and(
        eq(escritorio.id, BigInt(ctx.escritorioId)),
        isNull(escritorio.excluidoEm),
      ),
    );
  if (!registro)
    throw new ErroNegocio(
      "escritorio_nao_encontrado",
      "Escritório não encontrado.",
      404,
    );
  return registro;
}

function emAberto(escritorioId: bigint) {
  return and(
    eq(jobExecucao.escritorioId, escritorioId),
    inArray(jobExecucao.job, jobs),
    isNull(jobExecucao.fim),
  );
}

export async function estadoSincronizacao(ctx: ContextoPublicacoes) {
  await escritorioAtivo(ctx);
  const [execucao] = await ctx.db
    .select({ id: jobExecucao.id })
    .from(jobExecucao)
    .where(emAberto(BigInt(ctx.escritorioId)))
    .limit(1);
  return { emAndamento: Boolean(execucao) };
}

function validarPeriodo(periodo: Periodo) {
  for (const dia of [periodo.de, periodo.ate]) {
    try {
      if (/^\d{4}-\d{2}-\d{2}$/u.test(dia) && dataISOEmSP(dia) === dia)
        continue;
    } catch {
      // O campo inválido é convertido em erro de negócio abaixo.
    }
    throw new ErroNegocio(
      "periodo_invalido",
      "Informe datas válidas para a sincronização.",
      422,
    );
  }
  if (periodo.ate < periodo.de)
    throw new ErroNegocio(
      "periodo_invalido",
      "A data final deve ser igual ou posterior à inicial.",
      422,
    );
}

async function importarPeriodo(
  ctx: ContextoPublicacoes,
  periodo: Periodo,
  adaptadores: Adaptadores,
) {
  const cliente = adaptadores.cliente ?? criarClienteAasp();
  const recalcular = adaptadores.recalcular ?? recalcularSugestoes;
  const registro = { ...ctx, usuario: ctx.usuario ?? null };
  let novas = 0;
  let existentes = 0;
  for (const { id, chave } of await buscarChavesAasp(ctx)) {
    for (
      let dia: string | undefined = periodo.de;
      dia !== undefined;
      dia = dia === periodo.ate ? undefined : dataISOEmSP(somarDiasEmSP(dia, 1))
    ) {
      for (const fonte of await cliente.buscar(chave, dia)) {
        const nova = await transacaoProcessual(ctx, async (tx) => {
          const item = await importarIntimacao(tx, registro, id, fonte);
          await recalcular(tx, registro, item.item);
          return item.nova;
        });
        if (nova) novas++;
        else existentes++;
      }
    }
  }
  const classificadas = await classificarEtapas(ctx);
  return { novas, existentes, classificadas };
}

async function finalizar(
  ctx: ContextoPublicacoes,
  execucaoId: bigint,
  destino: string | null,
  status: "ok" | "erro",
  mensagem: string,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const admins =
    status === "erro"
      ? (await buscarDestinatariosAdmin(ctx.db, escritorioId))[0]
      : undefined;
  await ctx.db.transaction(async (tx) => {
    await tx
      .update(jobExecucao)
      .set({ fim: new Date(), status, mensagem })
      .where(
        and(
          eq(jobExecucao.escritorioId, escritorioId),
          eq(jobExecucao.id, execucaoId),
        ),
      );
    if (destino)
      await enfileirarMensagem(tx, {
        escritorioId: ctx.escritorioId,
        destino,
        canal: "whatsapp",
        payload: {
          texto:
            status === "ok"
              ? "Curciol: Crontab concluído"
              : "Curciol: Verificar execução de crontab",
        },
        origem: { tipo: "job_execucao", id: execucaoId },
      });
    if (admins?.usuarioIds.length)
      await notificar(tx, {
        ...admins,
        titulo: "Falha na sincronização de publicações",
        mensagem,
        link: "/processos/publicacoes",
      });
  });
}

async function comTrava<T>(db: Banco, executar: () => Promise<T>) {
  const conexao = await db.$client.reserve();
  let obtido = false;
  try {
    const [trava] = await conexao<
      { obtido: boolean }[]
    >`select pg_try_advisory_lock(hashtextextended(${chaveTrava}, 0)) as obtido`;
    obtido = trava.obtido;
    if (!obtido)
      throw new ErroNegocio(
        "sincronizacao_em_andamento",
        "Sincronização em andamento, aguarde",
        409,
      );

    return await executar();
  } finally {
    try {
      if (obtido)
        await conexao`select pg_advisory_unlock(hashtextextended(${chaveTrava}, 0))`;
    } finally {
      conexao.release();
    }
  }
}

async function executarEscritorio(
  ctx: ContextoPublicacoes,
  periodo: Periodo,
  adaptadores: Adaptadores,
  nome: JobCron | typeof chaveTrava,
) {
  const { destino } = await escritorioAtivo(ctx);
  const escritorioId = BigInt(ctx.escritorioId);
  const execucaoId = await ctx.db.transaction(async (tx) => {
    await tx
      .update(jobExecucao)
      .set({
        fim: new Date(),
        status: "erro",
        mensagem: "Execução anterior interrompida.",
      })
      .where(emAberto(escritorioId));
    const [execucao] = await tx
      .insert(jobExecucao)
      .values({ escritorioId, job: nome, inicio: ctx.agora })
      .returning({ id: jobExecucao.id });
    return execucao.id;
  });
  const mensagemFalha = "Falha ao sincronizar publicações.";
  try {
    const resultado = await importarPeriodo(ctx, periodo, adaptadores);
    await finalizar(
      ctx,
      execucaoId,
      destino,
      "ok",
      `Publicações sincronizadas. ${resultado.novas} novas e ${resultado.existentes} existentes.`,
    );
    return resultado;
  } catch {
    try {
      await finalizar(ctx, execucaoId, destino, "erro", mensagemFalha);
    } catch {
      await ctx.db
        .update(jobExecucao)
        .set({ fim: new Date(), status: "erro", mensagem: mensagemFalha })
        .where(
          and(
            eq(jobExecucao.escritorioId, escritorioId),
            eq(jobExecucao.id, execucaoId),
          ),
        );
    }
    throw new ErroNegocio("sincronizacao_falhou", mensagemFalha, 502);
  }
}

export async function sincronizar(
  ctx: ContextoPublicacoes,
  periodo: Periodo,
  adaptadores: Adaptadores = {},
  nome: JobCron | typeof chaveTrava = chaveTrava,
) {
  validarPeriodo(periodo);
  await escritorioAtivo(ctx);
  return comTrava(ctx.db, () =>
    executarEscritorio(ctx, periodo, adaptadores, nome),
  );
}

export async function sincronizarEscritoriosAgendados(
  ctx: { db: Banco; agora: Date; requestId: string },
  nome: JobCron,
  adaptadores: Adaptadores = {},
) {
  const hoje = dataISOEmSP(ctx.agora);
  const de =
    nome === "publicacoes.hoje" ? hoje : dataISOEmSP(somarDiasEmSP(hoje, -7));
  const unidades = await ctx.db
    .select({ id: escritorio.id })
    .from(escritorio)
    .innerJoin(
      escritorioIntegracao,
      and(
        eq(escritorioIntegracao.escritorioId, escritorio.id),
        eq(escritorioIntegracao.tipo, "publicacoes"),
      ),
    )
    .where(isNull(escritorio.excluidoEm))
    .orderBy(escritorio.id);
  const resumo = { concluidas: 0, falhas: 0, ocupadas: 0 };
  if (!unidades.length) return resumo;
  try {
    await comTrava(ctx.db, async () => {
      for (const { id } of unidades) {
        try {
          await executarEscritorio(
            { ...ctx, escritorioId: Number(id) },
            { de, ate: hoje },
            adaptadores,
            nome,
          );
          resumo.concluidas++;
        } catch {
          resumo.falhas++;
        }
      }
    });
  } catch (erro) {
    if (
      !(erro instanceof ErroNegocio) ||
      erro.codigo !== "sincronizacao_em_andamento"
    )
      throw erro;
    resumo.ocupadas = unidades.length;
  }
  return resumo;
}
