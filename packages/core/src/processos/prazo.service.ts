import {
  configBuscaAPartir,
  configBuscaPrazo,
  publicacao,
  publicacaoSugestaoPrazo,
  tipoPrazo,
} from "@curciol/db/schema";
import {
  adicionarDiasUteis,
  dataISOEmSP,
  formatarBR,
  somarDiasEmSP,
} from "@curciol/shared/datas";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import {
  autorProcessual,
  transacaoProcessual,
  type ContextoRegistroProcessual,
  type TxProcessual,
} from "./dados-processo.ts";
import { recalcularSugestoes } from "./prazo-sugestao.service.ts";
import type { ContextoPublicacoes } from "./publicacao.service.ts";
import { asciiMinusculo } from "./publicacao-texto.ts";
import {
  lerPublicacao,
  registrarMovimentacaoPublicacao,
} from "./publicacao-vinculo.service.ts";

type RegraContagem = {
  tipo: typeof tipoPrazo.$inferSelect.codigo;
  addDias: number;
  prazo: number;
};
type Tarefa = { id: bigint; titulo: string; prazo: string | null };

// PENDENCIA PEND-044: a fase 12 fornece a implementação sobre o cadastro de tarefas.
export type TarefasDaPublicacao = {
  listar(
    tx: TxProcessual,
    escritorioId: bigint,
    publicacaoId: bigint,
  ): Promise<Tarefa[]>;
  atualizarPrazo(
    tx: TxProcessual,
    escritorioId: bigint,
    publicacaoId: bigint,
    ids: bigint[],
    prazo: string,
  ): Promise<void>;
};

export function calcularPrazoSugerido(
  data: string,
  { tipo, addDias, prazo }: RegraContagem,
) {
  const dias = Math.max(1, addDias - 1 + prazo);
  return tipo === "UTIL"
    ? adicionarDiasUteis(data, dias)
    : dataISOEmSP(somarDiasEmSP(data, dias));
}

function trechosDaBusca(texto: string, gatilho: string | null) {
  const trechos: { texto: string; destaque: boolean }[] = [];
  if (!gatilho) return [{ texto, destaque: false }];
  const base = asciiMinusculo(texto);
  const busca = asciiMinusculo(gatilho);
  let cursor = 0;
  for (
    let posicao = base.indexOf(busca);
    posicao >= 0;
    posicao = base.indexOf(busca, cursor)
  ) {
    if (posicao > cursor)
      trechos.push({ texto: texto.slice(cursor, posicao), destaque: false });
    trechos.push({ texto: gatilho, destaque: true });
    cursor = posicao + busca.length;
  }
  if (cursor < texto.length)
    trechos.push({ texto: texto.slice(cursor), destaque: false });
  return trechos;
}

function dadosDaSugestao(
  db: ContextoPublicacoes["db"] | TxProcessual,
  escritorioId: bigint,
  publicacaoId: bigint,
  id?: bigint,
) {
  return db
    .select({
      id: publicacaoSugestaoPrazo.id,
      regraId: configBuscaPrazo.id,
      titulo: configBuscaPrazo.titulo,
      prazo: configBuscaPrazo.prazo,
      addDias: configBuscaAPartir.addDias,
      tipo: tipoPrazo.codigo,
      texto: publicacaoSugestaoPrazo.resultadoBusca,
      gatilho: publicacaoSugestaoPrazo.gatilho,
    })
    .from(publicacaoSugestaoPrazo)
    .innerJoin(
      configBuscaPrazo,
      and(
        eq(configBuscaPrazo.escritorioId, escritorioId),
        eq(configBuscaPrazo.id, publicacaoSugestaoPrazo.configBuscaPrazoId),
        isNull(configBuscaPrazo.excluidoEm),
      ),
    )
    .innerJoin(
      configBuscaAPartir,
      and(
        eq(configBuscaAPartir.escritorioId, escritorioId),
        eq(configBuscaAPartir.id, configBuscaPrazo.configBuscaAPartirId),
        isNull(configBuscaAPartir.excluidoEm),
      ),
    )
    .innerJoin(
      tipoPrazo,
      and(
        eq(tipoPrazo.escritorioId, escritorioId),
        eq(tipoPrazo.id, configBuscaPrazo.tipoPrazoId),
        isNull(tipoPrazo.excluidoEm),
      ),
    )
    .where(
      and(
        eq(publicacaoSugestaoPrazo.escritorioId, escritorioId),
        eq(publicacaoSugestaoPrazo.publicacaoId, publicacaoId),
        id === undefined ? undefined : eq(publicacaoSugestaoPrazo.id, id),
      ),
    )
    .orderBy(asc(publicacaoSugestaoPrazo.id));
}

export async function listarSugestoesPrazo(
  ctx: ContextoPublicacoes,
  id: bigint,
) {
  return ctx.db.transaction(
    async (tx) => {
      const escritorioId = BigInt(ctx.escritorioId);
      const [item] = await tx
        .select({ data: publicacao.dataDisponibilizacao })
        .from(publicacao)
        .where(
          and(eq(publicacao.escritorioId, escritorioId), eq(publicacao.id, id)),
        );
      if (!item)
        throw new ErroNegocio(
          "publicacao_nao_encontrada",
          "Publicação não encontrada.",
          404,
        );
      const sugestoes = await dadosDaSugestao(tx, escritorioId, id);
      const itens = sugestoes.map(({ texto, gatilho, ...regra }) => ({
        ...regra,
        data:
          item.data === null ? null : calcularPrazoSugerido(item.data, regra),
        trechos: trechosDaBusca(texto, gatilho),
      }));
      return {
        itens,
        mensagem: itens.length
          ? null
          : "Não há prazos sugeridos nessa publicação.",
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export function recalcularSugestoesDaPublicacao(
  ctx: ContextoPublicacoes,
  id: bigint,
) {
  return transacaoProcessual(ctx, async (tx, escritorioId) => {
    const item = await lerPublicacao(tx, escritorioId, id);
    await recalcularSugestoes(
      tx,
      { ...ctx, usuario: ctx.usuario ?? null },
      item,
    );
  });
}

async function gravarData(
  tx: TxProcessual,
  ctx: ContextoRegistroProcessual,
  item: typeof publicacao.$inferSelect,
  tipo: "prazo" | "entrega",
  data: string,
) {
  const campos = tipo === "prazo" ? { prazo: data } : { dataEntrega: data };
  const [atualizado] = await tx
    .update(publicacao)
    .set({
      ...campos,
      atualizadoEm: ctx.agora,
      atualizadoPor: autorProcessual(ctx),
    })
    .where(
      and(
        eq(publicacao.escritorioId, BigInt(ctx.escritorioId)),
        eq(publicacao.id, item.id),
      ),
    )
    .returning();
  await registrarMovimentacaoPublicacao(
    tx,
    ctx,
    item.id,
    item.processoId,
    tipo === "prazo" ? "Prazo adicionado." : "Data de entrega adicionada.",
  );
  return atualizado;
}

export function confirmarPrazoSugerido(
  ctx: ContextoPublicacoes,
  id: bigint,
  sugestaoId: bigint,
) {
  return transacaoProcessual(ctx, async (tx, escritorioId) => {
    const item = await lerPublicacao(tx, escritorioId, id);
    const [sugestao] = await dadosDaSugestao(tx, escritorioId, id, sugestaoId);
    if (!sugestao)
      throw new ErroNegocio(
        "sugestao_nao_encontrada",
        "Sugestão de prazo não encontrada.",
        404,
      );
    if (!item.dataDisponibilizacao)
      throw new ErroNegocio(
        "publicacao_sem_data",
        "A publicação precisa ter uma data de disponibilização.",
        422,
      );
    const data = calcularPrazoSugerido(item.dataDisponibilizacao, sugestao);
    const registro = { ...ctx, usuario: ctx.usuario ?? null };
    await tx
      .update(configBuscaPrazo)
      .set({
        pont: sql`${configBuscaPrazo.pont} + 1`,
        atualizadoEm: ctx.agora,
        atualizadoPor: autorProcessual(registro),
      })
      .where(
        and(
          eq(configBuscaPrazo.escritorioId, escritorioId),
          eq(configBuscaPrazo.id, sugestao.regraId),
        ),
      );
    return gravarData(tx, registro, item, "prazo", data);
  });
}

function validarData(tipo: "prazo" | "entrega", data: string) {
  if (!data)
    throw new ErroNegocio(
      "data_obrigatoria",
      tipo === "prazo"
        ? "O campo Prazo é obrigatório."
        : "O campo Data de entrega é obrigatório.",
      422,
    );
  try {
    if (/^\d{4}-\d{2}-\d{2}$/u.test(data) && dataISOEmSP(data) === data) return;
  } catch {
    // Datas fora do calendário são tratadas como entrada inválida.
  }
  throw new ErroNegocio("data_invalida", "Informe uma data válida.", 422);
}

function conferirPrazosDasTarefas(tarefas: Tarefa[], prazo: string) {
  const posteriores = tarefas.filter(
    (tarefa) => tarefa.prazo && tarefa.prazo > prazo,
  );
  if (!posteriores.length) return;
  const detalhes = posteriores
    .map(({ id, titulo, prazo }) => `#${id} ${titulo} (${formatarBR(prazo!)})`)
    .join(", ");
  throw new ErroNegocio(
    "tarefas_com_prazo_superior",
    `Existem tarefas com o prazo superior ao informado. Altere-as e tente novamente. ${detalhes}`,
    409,
  );
}

export function salvarPrazoManual(
  ctx: ContextoPublicacoes,
  entrada: { id: bigint; tipo: "prazo" | "entrega"; data: string },
  tarefasDaPublicacao: TarefasDaPublicacao,
) {
  return transacaoProcessual(ctx, async (tx, escritorioId) => {
    const item = await lerPublicacao(tx, escritorioId, entrada.id, true);
    validarData(entrada.tipo, entrada.data);
    const tarefas =
      entrada.tipo === "prazo"
        ? await tarefasDaPublicacao.listar(tx, escritorioId, item.id)
        : [];
    conferirPrazosDasTarefas(tarefas, entrada.data);
    const atualizado = await gravarData(
      tx,
      { ...ctx, usuario: ctx.usuario ?? null },
      item,
      entrada.tipo,
      entrada.data,
    );
    return { publicacao: atualizado, tarefas };
  });
}

export function propagarPrazoParaTarefas(
  ctx: ContextoPublicacoes,
  id: bigint,
  prazo: string,
  tarefasDaPublicacao: TarefasDaPublicacao,
) {
  return transacaoProcessual(ctx, async (tx, escritorioId) => {
    const item = await lerPublicacao(tx, escritorioId, id, true);
    validarData("prazo", prazo);
    if (item.prazo !== prazo)
      throw new ErroNegocio(
        "prazo_alterado",
        "O prazo da publicação mudou. Confira a data antes de atualizar as tarefas.",
        409,
      );
    const tarefas = await tarefasDaPublicacao.listar(tx, escritorioId, id);
    conferirPrazosDasTarefas(tarefas, prazo);
    if (tarefas.length)
      await tarefasDaPublicacao.atualizarPrazo(
        tx,
        escritorioId,
        id,
        tarefas.map((tarefa) => tarefa.id),
        prazo,
      );
    return { atualizadas: tarefas.length };
  });
}
