import { portalAcesso, tokenUsoUnico } from "@curciol/db/schema";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { TransacaoAcesso } from "../acesso/token.service.ts";
import type { Contexto } from "../contexto.ts";
import { filtroAcessoPortal } from "./portal-dados.ts";
import { revogarSessoesPortal } from "./portal-sessao.ts";

type Escopo = { escritorioId: bigint; pessoaId: bigint };

export const tokensDoCliente = ({ escritorioId, pessoaId }: Escopo) =>
  and(
    eq(tokenUsoUnico.pessoaId, pessoaId),
    isNull(tokenUsoUnico.usuarioId),
    sql`${tokenUsoUnico.dados}->>'escritorioId' = ${String(escritorioId)}`,
    isNull(tokenUsoUnico.usadoEm),
  );

export async function revogarCredenciaisTemporariasPortal(
  tx: TransacaoAcesso,
  escopo: Escopo,
  agora: Date,
) {
  await tx
    .update(tokenUsoUnico)
    .set({ usadoEm: agora })
    .where(
      and(
        tokensDoCliente(escopo),
        inArray(tokenUsoUnico.finalidade, [
          "primeiro_acesso",
          "redefinir_senha_portal",
          "representar_cliente_portal",
        ]),
      ),
    );
  await revogarSessoesPortal(tx, escopo.escritorioId, escopo.pessoaId, agora);
}

export async function sincronizarDocumentoPortal(
  tx: TransacaoAcesso,
  ctx: Contexto,
  pessoaId: bigint,
  documento: string | null,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const [conta] = await tx
    .update(portalAcesso)
    .set({
      login: documento ?? undefined,
      atualizadoEm: ctx.agora,
      atualizadoPor: BigInt(ctx.usuario.id),
    })
    .where(filtroAcessoPortal(escritorioId, pessoaId))
    .returning({ id: portalAcesso.id });
  if (conta)
    await revogarCredenciaisTemporariasPortal(
      tx,
      { escritorioId, pessoaId },
      ctx.agora,
    );
}
