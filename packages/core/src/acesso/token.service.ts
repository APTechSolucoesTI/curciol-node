import { createHash, randomBytes } from "node:crypto";
import type { Banco } from "@curciol/db";
import { tokenUsoUnico } from "@curciol/db/schema";
import { and, eq, gt, inArray, isNull } from "drizzle-orm";

export type TransacaoAcesso = Parameters<
  Parameters<Banco["transaction"]>[0]
>[0];
type Finalidade = "redefinir_senha" | "configurar_totp";

export const gerarToken = () => randomBytes(32).toString("base64url");
export const tokenValido = (token: string) => /^[A-Za-z0-9_-]{43}$/.test(token);
export const hashToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");

export async function emitirToken(
  tx: TransacaoAcesso,
  usuarioId: bigint,
  finalidade: Finalidade,
  expiraEm: Date,
) {
  const token = gerarToken();
  await tx
    .insert(tokenUsoUnico)
    .values({ hash: hashToken(token), usuarioId, finalidade, expiraEm });
  return token;
}

function emAberto(token: string, finalidade: Finalidade, agora: Date) {
  return and(
    eq(tokenUsoUnico.hash, hashToken(token)),
    eq(tokenUsoUnico.finalidade, finalidade),
    gt(tokenUsoUnico.expiraEm, agora),
    isNull(tokenUsoUnico.usadoEm),
  );
}

export async function usuarioDoToken(
  db: Banco | TransacaoAcesso,
  token: string,
  finalidade: Finalidade,
  agora: Date,
) {
  if (!tokenValido(token)) return null;
  const [registro] = await db
    .select({ id: tokenUsoUnico.usuarioId })
    .from(tokenUsoUnico)
    .where(emAberto(token, finalidade, agora));
  return registro?.id ?? null;
}

export async function consumirToken(
  tx: TransacaoAcesso,
  usuarioId: bigint,
  token: string,
  finalidade: Finalidade,
  agora: Date,
) {
  const [consumido] = await tx
    .update(tokenUsoUnico)
    .set({ usadoEm: agora })
    .where(
      and(
        emAberto(token, finalidade, agora),
        eq(tokenUsoUnico.usuarioId, usuarioId),
      ),
    )
    .returning({ hash: tokenUsoUnico.hash });
  return Boolean(consumido);
}

export async function revogarTokens(
  tx: TransacaoAcesso,
  usuarioId: bigint,
  agora: Date,
  finalidades: Finalidade[] = ["redefinir_senha", "configurar_totp"],
) {
  await tx
    .update(tokenUsoUnico)
    .set({ usadoEm: agora })
    .where(
      and(
        eq(tokenUsoUnico.usuarioId, usuarioId),
        inArray(tokenUsoUnico.finalidade, finalidades),
        isNull(tokenUsoUnico.usadoEm),
      ),
    );
}
