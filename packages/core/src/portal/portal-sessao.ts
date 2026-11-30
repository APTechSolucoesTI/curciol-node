import type { Banco } from "@curciol/db";
import { escritorio, pessoa, portalAcesso, sessao } from "@curciol/db/schema";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { csrfDaSessao } from "../acesso/sessao.service.ts";
import {
  gerarToken,
  hashToken,
  tokenValido,
  type TransacaoAcesso,
} from "../acesso/token.service.ts";
import {
  clienteAtivo,
  filtroAcessoPortal,
  ipPortal,
  lerRepresentantePortal,
  type OrigemPortal,
} from "./portal-dados.ts";

type TitularPortal = {
  escritorioId: bigint;
  pessoaId: bigint;
  representanteId?: bigint;
};

export async function criarSessaoPortal(
  tx: TransacaoAcesso,
  origem: OrigemPortal,
  titular: TitularPortal,
  agora: Date,
) {
  const { escritorioId, pessoaId, representanteId } = titular;
  const token = gerarToken();
  await tx.insert(sessao).values({
    id: hashToken(token),
    tipo: "portal",
    escritorioId,
    pessoaId,
    portalRepresentanteId: representanteId,
    ip: ipPortal(origem.ip),
    userAgent: origem.ua.slice(0, 512),
    criadoEm: agora,
    ultimoUsoEm: agora,
    expiraEm: new Date(agora.getTime() + 12 * 3_600_000),
  });
  return {
    token,
    escritorioId,
    pessoaId,
    representanteId: representanteId ?? null,
  };
}

export type SessaoPortal = {
  db: Banco;
  escritorioId: bigint;
  pessoaId: bigint;
  representanteId: bigint | null;
  csrfToken: string;
};

export async function resolverSessaoPortal(
  db: Banco,
  token: string,
  agora = new Date(),
): Promise<SessaoPortal | null> {
  if (!tokenValido(token)) return null;
  const chave = hashToken(token);
  return db.transaction(async (tx) => {
    const [atual] = await tx
      .select({
        escritorioId: sessao.escritorioId,
        pessoaId: sessao.pessoaId,
        representanteId: sessao.portalRepresentanteId,
      })
      .from(sessao)
      .innerJoin(
        escritorio,
        and(
          eq(escritorio.id, sessao.escritorioId),
          isNull(escritorio.excluidoEm),
        ),
      )
      .innerJoin(
        portalAcesso,
        and(
          eq(portalAcesso.escritorioId, escritorio.id),
          eq(portalAcesso.pessoaId, sessao.pessoaId),
          eq(portalAcesso.ativo, true),
        ),
      )
      .where(
        and(
          eq(sessao.id, chave),
          eq(sessao.tipo, "portal"),
          isNull(sessao.revogadaEm),
          gt(sessao.expiraEm, agora),
          gt(sessao.ultimoUsoEm, new Date(agora.getTime() - 30 * 60_000)),
        ),
      )
      .for("update", { of: sessao });
    if (atual?.escritorioId == null || atual.pessoaId == null) return null;
    const { escritorioId, pessoaId, representanteId } = atual;
    const [cliente] = await tx
      .select({ id: pessoa.id })
      .from(pessoa)
      .innerJoin(
        portalAcesso,
        and(
          filtroAcessoPortal(escritorioId, pessoaId),
          eq(portalAcesso.login, pessoa.cpfCnpj),
        ),
      )
      .where(and(clienteAtivo(tx, escritorioId), eq(pessoa.id, pessoaId)));
    if (
      !cliente ||
      (representanteId !== null &&
        !(await lerRepresentantePortal(
          tx,
          escritorioId,
          pessoaId,
          representanteId,
        )))
    )
      return null;
    await tx
      .update(sessao)
      .set({
        ultimoUsoEm: sql`greatest(${sessao.ultimoUsoEm}, ${agora.toISOString()}::timestamptz)`,
      })
      .where(
        and(
          eq(sessao.id, chave),
          eq(sessao.escritorioId, escritorioId),
          eq(sessao.tipo, "portal"),
        ),
      );
    return {
      db,
      escritorioId,
      pessoaId,
      representanteId,
      csrfToken: csrfDaSessao(token),
    };
  });
}

export async function logoutPortal(
  db: Banco,
  token: string,
  agora = new Date(),
) {
  if (!tokenValido(token)) return;
  await db
    .update(sessao)
    .set({ revogadaEm: agora })
    .where(
      and(
        eq(sessao.tipo, "portal"),
        eq(sessao.id, hashToken(token)),
        isNull(sessao.revogadaEm),
      ),
    );
}

export async function revogarSessoesPortal(
  tx: TransacaoAcesso,
  escritorioId: bigint,
  pessoaId: bigint,
  agora: Date,
) {
  await tx
    .update(sessao)
    .set({ revogadaEm: agora })
    .where(
      and(
        eq(sessao.tipo, "portal"),
        eq(sessao.escritorioId, escritorioId),
        eq(sessao.pessoaId, pessoaId),
        isNull(sessao.revogadaEm),
      ),
    );
}
