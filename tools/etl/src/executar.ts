import type { Sql, TransactionSql } from "postgres";
import { ErroEtl } from "./erro.ts";
import type { Etapa, RegistrarRollback } from "./etapas/tipos.ts";
import { prepararEstrutura } from "./estrutura.ts";

async function importarEtapa(
  tx: TransactionSql,
  etapa: Etapa,
  registrarRollback: RegistrarRollback,
) {
  if (!etapa.importar)
    throw new ErroEtl(
      `Etapa ${etapa.numero} (${etapa.nome}) ainda sem importador.`,
    );
  // As tabelas do domínio são declaradas em código, em public.
  if (etapa.limpar) {
    await etapa.limpar(tx);
  } else {
    for (const tabela of etapa.tabelas ?? []) {
      await tx`truncate table public.${tx(tabela)} restart identity cascade`;
    }
  }
  for (const tabela of new Set([
    ...(etapa.tabelas ?? []),
    ...(etapa.origens ?? []),
  ])) {
    await tx`delete from etl.quarentena where tabela = ${tabela}`;
    await tx`delete from etl.diferencas where tabela = ${tabela}`;
  }
  await etapa.importar(tx, registrarRollback);
  for (const tabela of etapa.tabelas ?? []) {
    const [resultado] = await tx<{ sequencia: string | null }[]>`
      select pg_get_serial_sequence(format('%I.%I', 'public', ${tabela}::text), 'id') as sequencia
      from information_schema.columns
      where table_schema = 'public' and table_name = ${tabela}
        and column_name = 'id' and is_identity = 'YES'
    `;
    if (resultado?.sequencia) {
      await tx`
        select setval(${resultado.sequencia}::regclass,
          greatest(coalesce(max(id), 0) + 1, case when ${Boolean(etapa.limpar)}::boolean
            then coalesce(pg_sequence_last_value(${resultado.sequencia}::regclass) + 1, 1) else 1 end), false)
        from public.${tx(tabela)}
      `;
    }
  }
}

export async function executarEtapas(
  db: Sql,
  etapas: readonly Etapa[],
  informar: (texto: string) => void,
) {
  const indisponiveis = etapas.filter(({ importar }) => !importar);
  if (indisponiveis.length) {
    throw new ErroEtl(
      `Etapas ainda sem importador: ${indisponiveis.map(({ numero }) => numero).join(", ")}.`,
    );
  }
  await db.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(140100001)`;
    const desfazer: Array<() => Promise<void>> = [];
    try {
      await prepararEstrutura(tx);
      for (const etapa of etapas) {
        try {
          await importarEtapa(tx, etapa, (acao) => desfazer.push(acao));
        } catch (erro) {
          if (erro instanceof ErroEtl) throw erro;
          throw new ErroEtl(
            `Falha na etapa ${etapa.numero} (${etapa.nome}). Revise o esquema e os dados da cópia bruta.`,
            { cause: erro },
          );
        }
      }
      if (desfazer.length) await tx`set constraints all immediate`;
    } catch (erro) {
      for (const acao of desfazer.reverse()) {
        await acao().catch(() => undefined);
      }
      throw erro;
    }
  });
  for (const etapa of etapas) {
    informar(`Etapa ${etapa.numero} (${etapa.nome}) concluída.`);
  }
}
