import {
  classificacoesCliente,
  classificacoesContraparte,
  classificacoesContraparteDados,
  conta,
  contaProfissional,
  contraparte,
  lancamentoProfissional,
  parceiro,
  pessoa,
  pessoaContato,
  pessoaGrupo,
  pessoaPapelTipo,
  pessoaRepresentantesLegais,
  sessao,
  tokenUsoUnico,
  usuario,
} from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, eq, exists, isNull, or } from "drizzle-orm";
import { registrarAuditoria } from "../auditoria.ts";
import type { Contexto } from "../contexto.ts";
import { log } from "../log.ts";
import { atualizarTrocasApchat } from "../mensageria/apchat-contatos.service.ts";
import { bloquearContatosDoEscritorio } from "./contato.service.ts";
import type { PapelPessoa } from "./vinculos.service.ts";

export async function inativarPessoa(
  ctx: Contexto,
  id: bigint,
  papel?: PapelPessoa,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const escopo = and(eq(pessoa.id, id), eq(pessoa.escritorioId, escritorioId));
  let removidos: { anterior: string; idAntigo: bigint | null }[] = [];
  const resultado = await ctx.db.transaction(async (tx) => {
    const [atual] = await tx.select().from(pessoa).where(escopo).for("update");
    if (!atual)
      throw new ErroNegocio(
        "pessoa_nao_encontrada",
        "Pessoa não encontrada.",
        404,
      );
    const [dependencias] = await tx
      .select({
        "representantes legais": exists(
          tx
            .select()
            .from(pessoaRepresentantesLegais)
            .where(
              and(
                eq(pessoaRepresentantesLegais.escritorioId, escritorioId),
                or(
                  eq(pessoaRepresentantesLegais.pessoaJuridicaId, id),
                  eq(pessoaRepresentantesLegais.representanteId, id),
                ),
              ),
            ),
        ),
        processos: exists(
          tx
            .select()
            .from(contraparte)
            .where(
              and(
                eq(contraparte.escritorioId, escritorioId),
                eq(contraparte.pessoaId, id),
              ),
            ),
        ),
        contas: or(
          exists(
            tx
              .select()
              .from(conta)
              .where(
                and(
                  eq(conta.escritorioId, escritorioId),
                  or(eq(conta.pessoaId, id), eq(conta.profissionalId, id)),
                ),
              ),
          ),
          exists(
            tx
              .select()
              .from(contaProfissional)
              .where(
                and(
                  eq(contaProfissional.escritorioId, escritorioId),
                  eq(contaProfissional.pessoaId, id),
                ),
              ),
          ),
          exists(
            tx
              .select()
              .from(lancamentoProfissional)
              .where(
                and(
                  eq(lancamentoProfissional.escritorioId, escritorioId),
                  eq(lancamentoProfissional.pessoaId, id),
                ),
              ),
          ),
        )!,
        parceiros: exists(
          tx
            .select()
            .from(parceiro)
            .where(
              and(
                eq(parceiro.escritorioId, escritorioId),
                eq(parceiro.pessoaId, id),
              ),
            ),
        ),
        classificações: or(
          exists(
            tx
              .select()
              .from(classificacoesCliente)
              .where(
                and(
                  eq(classificacoesCliente.escritorioId, escritorioId),
                  eq(classificacoesCliente.pessoaId, id),
                ),
              ),
          ),
          exists(
            tx
              .select()
              .from(classificacoesContraparte)
              .where(
                and(
                  eq(classificacoesContraparte.escritorioId, escritorioId),
                  eq(classificacoesContraparte.pessoaId, id),
                ),
              ),
          ),
        )!,
        "conta de usuário": exists(
          tx.select().from(usuario).where(eq(usuario.pessoaId, id)),
        ),
      })
      .from(pessoa)
      .where(escopo);
    const usos = Object.entries(dependencias)
      .filter(([, emUso]) => emUso)
      .map(([nome]) => nome);
    if (atual.excluidoEm) return { inativada: true, usos };

    if (papel) {
      const papeis = await tx
        .select({ id: pessoaGrupo.id, codigo: pessoaPapelTipo.codigo })
        .from(pessoaGrupo)
        .innerJoin(
          pessoaPapelTipo,
          and(
            eq(pessoaPapelTipo.id, pessoaGrupo.grupoId),
            eq(pessoaPapelTipo.escritorioId, pessoaGrupo.escritorioId),
          ),
        )
        .where(
          and(
            eq(pessoaGrupo.escritorioId, escritorioId),
            eq(pessoaGrupo.pessoaId, id),
          ),
        );
      const vinculo = papeis.find((p) => p.codigo === papel);
      if (!vinculo) {
        if (papeis.length) return { inativada: false, usos };
        throw new ErroNegocio(
          "papel_nao_encontrado",
          "Papel não encontrado para esta pessoa.",
          404,
        );
      }
      if (papeis.length > 1) {
        await tx
          .delete(pessoaGrupo)
          .where(
            and(
              eq(pessoaGrupo.escritorioId, escritorioId),
              eq(pessoaGrupo.id, vinculo.id),
            ),
          );
        await registrarAuditoria(tx, ctx, {
          entidade: "pessoa_grupo",
          entidadeId: id,
          acao: "excluir",
          antes: { papel },
        });
        return { inativada: false, usos };
      }
    }

    await bloquearContatosDoEscritorio(tx, escritorioId);
    const contatos = await tx.select({ telefone: pessoaContato.telefone, idapchat: pessoaContato.idapchat }).from(pessoaContato)
      .where(and(eq(pessoaContato.escritorioId, escritorioId), eq(pessoaContato.pessoaId, id)));
    removidos = contatos.flatMap(({ telefone, idapchat }) => telefone ? [{ anterior: telefone, idAntigo: idapchat }] : []);
    await tx
      .update(pessoaContato)
      .set({
        principal: false,
        atualizadoEm: ctx.agora,
        atualizadoPor: BigInt(ctx.usuario.id),
      })
      .where(
        and(
          eq(pessoaContato.escritorioId, escritorioId),
          eq(pessoaContato.pessoaId, id),
          eq(pessoaContato.principal, true),
        ),
      );
    await tx
      .update(sessao)
      .set({ revogadaEm: ctx.agora })
      .where(
        and(
          eq(sessao.escritorioId, escritorioId),
          eq(sessao.pessoaId, id),
          isNull(sessao.revogadaEm),
        ),
      );
    await tx
      .update(tokenUsoUnico)
      .set({ usadoEm: ctx.agora })
      .where(
        and(eq(tokenUsoUnico.pessoaId, id), isNull(tokenUsoUnico.usadoEm)),
      );
    const [depois] = await tx
      .update(pessoa)
      .set({
        excluidoEm: ctx.agora,
        atualizadoEm: ctx.agora,
        atualizadoPor: BigInt(ctx.usuario.id),
        telefone: null,
        email: null,
      })
      .where(escopo)
      .returning();
    await registrarAuditoria(tx, ctx, {
      entidade: "pessoa",
      entidadeId: id,
      acao: "excluir",
      antes: atual,
      depois,
    });
    return { inativada: true, usos };
  });
  if (resultado.inativada)
    await atualizarTrocasApchat(ctx.db, escritorioId, id, removidos, ctx.agora).catch(() =>
      log.warn({ escritorioId: String(escritorioId), requestId: ctx.requestId }, "Falha ao desligar contatos inativados no APChat"),
    );
  return resultado;
}

export async function inativarClassificacaoContraparte(
  ctx: Contexto,
  id: bigint,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const tabela = classificacoesContraparteDados;
  const escopo = and(eq(tabela.escritorioId, escritorioId), eq(tabela.id, id));
  await ctx.db.transaction(async (tx) => {
    const [registro] = await tx
      .select()
      .from(tabela)
      .where(escopo)
      .for("update");
    if (!registro)
      throw new ErroNegocio(
        "classificacao_nao_encontrada",
        "Classificação não encontrada.",
        404,
      );
    if (registro.excluidoEm) return;
    const [vinculo] = await tx
      .select({ id: classificacoesContraparte.id })
      .from(classificacoesContraparte)
      .where(
        and(
          eq(classificacoesContraparte.escritorioId, escritorioId),
          eq(classificacoesContraparte.classificacoesContraparteDadosId, id),
        ),
      )
      .limit(1);
    if (vinculo)
      throw new ErroNegocio(
        "classificacao_em_uso",
        "A classificação está em uso em cadastros de parte contrária ou processos.",
        409,
      );
    const [depois] = await tx
      .update(tabela)
      .set({
        excluidoEm: ctx.agora,
        atualizadoEm: ctx.agora,
        atualizadoPor: BigInt(ctx.usuario.id),
      })
      .where(escopo)
      .returning();
    await registrarAuditoria(tx, ctx, {
      entidade: "classificacoes_contraparte_dados",
      entidadeId: id,
      acao: "excluir",
      antes: registro,
      depois,
    });
  });
}
