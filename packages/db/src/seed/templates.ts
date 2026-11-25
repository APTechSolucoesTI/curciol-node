import { sql } from "drizzle-orm";
import type { Banco } from "../client.ts";

type Transacao = Parameters<Parameters<Banco["transaction"]>[0]>[0];

export async function semearTemplatesPadrao(
  tx: Transacao,
  escritorioId: bigint,
) {
  await tx.execute(
    sql`select semear_templates_padrao(${escritorioId}::bigint)`,
  );
}
