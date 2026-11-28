import { loginTentativa } from "@curciol/db/schema";
import { and, eq, gt, sql } from "drizzle-orm";
import type { TransacaoAcesso } from "./token.service.ts";

export async function limiteAtingido(
  tx: TransacaoAcesso,
  identificador: string,
  ip: string,
  agora: Date,
) {
  // A mesma ordem de travas serializa tentativas da equipe e do portal.
  await tx.execute(
    sql`select pg_advisory_xact_lock(40201, hashtext(host(${ip}::inet)))`,
  );
  await tx.execute(
    sql`select pg_advisory_xact_lock(40202, hashtext(${identificador}))`,
  );
  const recentes = and(
    eq(loginTentativa.sucesso, false),
    gt(loginTentativa.criadoEm, new Date(agora.getTime() - 15 * 60_000)),
  );
  const [falhasLogin] = await tx
    .select({ total: sql<number>`count(*)`.mapWith(Number) })
    .from(loginTentativa)
    .where(and(recentes, eq(loginTentativa.identificador, identificador)));
  if (falhasLogin.total >= 10) return true;
  const [falhasIp] = await tx
    .select({ total: sql<number>`count(*)`.mapWith(Number) })
    .from(loginTentativa)
    .where(and(recentes, eq(loginTentativa.ip, ip)));
  return falhasIp.total >= 100;
}
