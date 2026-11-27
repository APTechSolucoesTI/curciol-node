import type { Banco } from "@curciol/db";
import {
  tarefa,
  tarefaConfiguracao,
  tarefaStatus,
  tarefaUsuarioMaster,
  tarefaVinculo,
} from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { dataISOEmSP, somarDiasEmSP } from "@curciol/shared/datas";
import { and, eq, isNull } from "drizzle-orm";
import type { Contexto } from "../contexto.ts";

export type TxTarefa = Parameters<Parameters<Banco["transaction"]>[0]>[0];
type Consulta = Banco | TxTarefa;
export type Tarefa = typeof tarefa.$inferSelect;

export function limiteDePrazo(hoje: string) {
  return dataISOEmSP(somarDiasEmSP(hoje, 5));
}

export function alertaPrazoTarefa(prazo: string, fim: boolean, hoje: string) {
  if (fim) return null;
  if (prazo < hoje) return "expirado";
  return prazo <= limiteDePrazo(hoje) ? "a_expirar" : null;
}

export const tarefasDoEscritorio = (escritorioId: bigint) =>
  and(eq(tarefa.escritorioId, escritorioId), isNull(tarefa.excluidoEm));

export const filtroTarefa = (escritorioId: bigint, id: bigint) =>
  and(tarefasDoEscritorio(escritorioId), eq(tarefa.id, id));

export const statusDaTarefa = and(
  eq(tarefaStatus.escritorioId, tarefa.escritorioId),
  eq(tarefaStatus.id, tarefa.tarefaStatusId),
);

export async function lerTarefa(
  db: Consulta,
  escritorioId: bigint,
  id: bigint,
  bloquear = false,
) {
  const consulta = db
    .select()
    .from(tarefa)
    .where(filtroTarefa(escritorioId, id));
  const [item] = await (bloquear ? consulta.for("update") : consulta);
  if (!item)
    throw new ErroNegocio(
      "tarefa_nao_encontrada",
      "Tarefa não encontrada.",
      404,
    );
  return item;
}

export async function lerStatusTarefa(
  db: Consulta,
  escritorioId: bigint,
  id: bigint,
) {
  const [item] = await db
    .select()
    .from(tarefaStatus)
    .where(
      and(eq(tarefaStatus.escritorioId, escritorioId), eq(tarefaStatus.id, id)),
    );
  if (!item)
    throw new ErroNegocio("tarefa_status_invalido", "Status inválido.", 404);
  return item;
}

export async function lerConfiguracaoTarefas(
  db: Consulta,
  escritorioId: bigint,
) {
  const [config] = await db
    .select()
    .from(tarefaConfiguracao)
    .where(eq(tarefaConfiguracao.escritorioId, escritorioId));
  return config;
}

export async function podeEditarTarefa(
  ctx: Contexto,
  db: Consulta,
  item: Tarefa,
) {
  const usuarioId = BigInt(ctx.usuario.id);
  if (item.criadoPor === usuarioId || item.usuarioDestinatarioId === usuarioId)
    return true;
  const [master] = await db
    .select({ id: tarefaUsuarioMaster.id })
    .from(tarefaUsuarioMaster)
    .where(
      and(
        eq(tarefaUsuarioMaster.escritorioId, BigInt(ctx.escritorioId)),
        eq(tarefaUsuarioMaster.usuarioMasterId, usuarioId),
      ),
    );
  return Boolean(master);
}

export function consultarSubtarefas(
  db: Consulta,
  escritorioId: bigint,
  pai: bigint,
) {
  return db
    .select({
      id: tarefa.id,
      titulo: tarefa.titulo,
      status: tarefaStatus.nome,
      arquivado: tarefa.arquivado,
      fim: tarefaStatus.fim,
      cancelado: tarefaStatus.cancelado,
    })
    .from(tarefaVinculo)
    .innerJoin(
      tarefa,
      and(
        tarefasDoEscritorio(escritorioId),
        eq(tarefa.id, tarefaVinculo.subtarefaId),
      ),
    )
    .innerJoin(tarefaStatus, statusDaTarefa)
    .where(
      and(
        eq(tarefaVinculo.escritorioId, escritorioId),
        eq(tarefaVinculo.tarefaId, pai),
      ),
    );
}
