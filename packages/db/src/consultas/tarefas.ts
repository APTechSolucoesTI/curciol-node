import { and, eq, exists, isNull, sql, type SQLWrapper } from "drizzle-orm";
import type { Banco } from "../client.ts";
import { contratoPessoa, contratoProcesso, publicacao, tarefa, tarefaCliente } from "../schema/index.ts";

export function consultarTarefasCliente(db: Banco, escritorioId: bigint, pessoaId: bigint) {
  const escopo = and(eq(tarefa.escritorioId, escritorioId), isNull(tarefa.excluidoEm));
  const campos = {
    pessoaId: sql<bigint>`${pessoaId}::bigint`.mapWith(tarefa.id).as("pessoa_id"),
    tarefaId: tarefa.id,
    tarefaStatusId: tarefa.tarefaStatusId,
    usuarioDestinatarioId: tarefa.usuarioDestinatarioId,
    titulo: tarefa.titulo,
    prazoEntrega: tarefa.prazoEntrega,
    dataEntrega: tarefa.dataEntrega,
  };
  function clienteDoProcesso(processoId: SQLWrapper) {
    return exists(db.select({ id: contratoPessoa.id }).from(contratoPessoa)
      .innerJoin(contratoProcesso, and(
        eq(contratoProcesso.escritorioId, escritorioId),
        eq(contratoProcesso.contratoId, contratoPessoa.contratoId),
      ))
      .where(and(
        eq(contratoPessoa.escritorioId, escritorioId),
        eq(contratoPessoa.clienteId, pessoaId),
        eq(contratoProcesso.processoId, processoId),
      )));
  }
  const direta = db.select({
    ...campos,
    origem: sql<string>`'Cliente'::text`.as("origem"),
    complementoId: sql<bigint | null>`null::bigint`
      .mapWith((valor: string) => BigInt(valor) as bigint | null)
      .as("complemento_id"),
  }).from(tarefa).where(and(escopo, exists(db.select({ id: tarefaCliente.id })
    .from(tarefaCliente).where(and(
      eq(tarefaCliente.escritorioId, escritorioId),
      eq(tarefaCliente.tarefaId, tarefa.id),
      eq(tarefaCliente.clienteId, pessoaId),
    )))));
  const porProcesso = db.select({
    ...campos, origem: sql<string>`'Processo'::text`.as("origem"), complementoId: tarefa.processoId,
  }).from(tarefa).where(and(escopo, clienteDoProcesso(tarefa.processoId)));
  const porPublicacao = db.select({
    ...campos, origem: sql<string>`'Publicação'::text`.as("origem"), complementoId: tarefa.publicacaoId,
  }).from(tarefa).innerJoin(publicacao, and(
    eq(publicacao.escritorioId, escritorioId), eq(publicacao.id, tarefa.publicacaoId),
  )).where(and(escopo, clienteDoProcesso(publicacao.processoId)));
  return direta.unionAll(porProcesso).unionAll(porPublicacao);
}
