import { randomUUID } from "node:crypto";
import { open, rename, unlink } from "node:fs/promises";
import { join } from "node:path";
import { hojeSP } from "@curciol/shared/datas";
import type { Sql, TransactionSql } from "postgres";
import { conferirContagens } from "./conferencia-contagens.ts";
import {
  conferirContas,
  conferirLevantamentos,
  conferirSaldos,
} from "./conferencia-financeiro.ts";
import { conferirParcerias, conferirPortal } from "./conferencia-regras.ts";
import { renderizarRelatorio, resultadoDaConferencia } from "./conferencia.ts";
import { identificarEscritorioLegado } from "./escritorio-legado.ts";

export async function coletarConferencia(tx: TransactionSql) {
  const escritorio = await identificarEscritorioLegado(tx);
  const linhas = [
    ...(await conferirContagens(tx, escritorio)),
    ...(await conferirContas(tx, escritorio)),
    ...(await conferirSaldos(tx, escritorio)),
    ...(await conferirLevantamentos(tx, escritorio)),
    ...(await conferirParcerias(tx, escritorio)),
    ...(await conferirPortal(tx, escritorio)),
  ];
  const [quarentena] = await tx<{ pendentes: string; aceitas: string }[]>`
    select count(*) filter (where aceita)::text as aceitas,
      count(*) filter (where not aceita)::text as pendentes from etl.quarentena
  `;
  return { linhas, ...quarentena };
}

export async function gerarRelatorioDaMigracao(db: Sql, pasta: string) {
  const dados = await db.begin("read only", async (tx) => {
    await tx`select pg_advisory_xact_lock_shared(140100001)`;
    return coletarConferencia(tx);
  });
  const quando = hojeSP();
  const caminho = join(pasta, `etl-relatorio-${quando}.md`);
  const temporario = caminho + "." + randomUUID() + ".tmp";
  const arquivo = await open(temporario, "wx", 0o600);
  try {
    try {
      await arquivo.writeFile(
        renderizarRelatorio({ quando, ...dados }),
        "utf8",
      );
    } finally {
      await arquivo.close();
    }
    await rename(temporario, caminho);
  } catch (erro) {
    await unlink(temporario).catch(() => undefined);
    throw erro;
  }
  return {
    caminho,
    aprovado: resultadoDaConferencia(dados.linhas, dados.pendentes),
  };
}
