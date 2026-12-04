import postgres, { type Fragment, type TransactionSql } from "postgres";
import { ErroEtl } from "./erro.ts";
import { registrarQuarentena } from "./quarentena.ts";
import {
  registrarArredondamentos,
  transformarColuna,
} from "./transformacoes-sql.ts";

type Coluna = {
  column_name: string;
  data_type: string;
  udt_name: string;
  udt_schema: string;
  is_nullable: string;
  column_default: string | null;
  is_identity: string;
  is_generated: string;
  numeric_scale: number | null;
};

export type CopiaTabela = {
  origem: string;
  destino?: string;
  idOrigem?: string;
  renomear?: Record<string, string>;
  substituir?: Record<
    string,
    (tx: TransactionSql, escritorio: string | undefined) => Fragment
  >;
  filtrar?: (tx: TransactionSql, escritorio: string | undefined) => Fragment;
  conciliarDuplicadosIdenticos?: true | "sem-auditoria";
};

export async function conciliarDuplicadosIdenticos(
  tx: TransactionSql,
  origem: string,
  destino: string,
  escritorio: string,
  ignorarAuditoria = false,
) {
  const camposIgnorados = [
    "id",
    ...(ignorarAuditoria ? Object.values(nomesAuditoria) : []),
  ];
  const motivo = ignorarAuditoria
    ? "Registro legado com os mesmos dados de outro já representado no destino, exceto auditoria."
    : "Vínculo legado idêntico a outro já representado no destino.";
  await tx`
    update etl.quarentena q set aceita = true, motivo = ${motivo}
    from legacy.${tx(origem)} l
    where q.tabela = ${origem} and q.legacy_id = l.id::text
      and q.motivo = 'Registro duplicado.'
      and exists (
        select 1 from public.${tx(destino)} d
        join legacy.${tx(origem)} original on original.id = d.id
        where d.escritorio_id = ${escritorio}::bigint
          and (to_jsonb(original) - ${tx.array(camposIgnorados)}::text[])
            = (to_jsonb(l) - ${tx.array(camposIgnorados)}::text[])
      )
  `;
}

const nomesAuditoria: Readonly<Record<string, string>> = {
  criado_em: "data_criacao",
  criado_por: "criacao_user_id",
  atualizado_em: "data_modificacao",
  atualizado_por: "modificacao_user_id",
};

async function colunas(tx: TransactionSql, schema: string, tabela: string) {
  const linhas = await tx<Coluna[]>`
    select column_name, data_type, udt_name, udt_schema, is_nullable, column_default,
      is_identity, is_generated, numeric_scale
    from information_schema.columns
    where table_schema = ${schema} and table_name = ${tabela} order by ordinal_position
  `;
  return new Map(linhas.map((coluna) => [coluna.column_name, coluna]));
}

function converter(tx: TransactionSql, fonte: Coluna, alvo: Coluna): Fragment {
  const nome = "l." + fonte.column_name;
  const campo = tx(nome);
  if (alvo.data_type === "boolean" && fonte.data_type === "character") {
    const converted = transformarColuna(tx, nome, "booleano");
    if (alvo.column_default === "true" || alvo.column_default === "false")
      return tx`case when ${campo} is null then ${alvo.column_default === "true"}::boolean else ${converted} end`;
    return converted;
  }
  if (
    alvo.data_type === "timestamp with time zone" &&
    ["date", "timestamp without time zone"].includes(fonte.data_type)
  ) {
    const instante = tx`${campo}::timestamp at time zone 'America/Sao_Paulo'`;
    return alvo.column_name === "criado_em"
      ? tx`coalesce(${instante}, now())`
      : instante;
  }
  if (alvo.data_type === "numeric") {
    return tx`round(${campo}::numeric, ${alvo.numeric_scale ?? 0}::integer)`;
  }
  if (alvo.data_type === "USER-DEFINED" && fonte.data_type !== "USER-DEFINED") {
    return tx`${campo}::text::${tx(alvo.udt_schema)}.${tx(alvo.udt_name)}`;
  }
  if (
    (alvo.data_type === "uuid" || alvo.data_type === "jsonb") &&
    alvo.data_type !== fonte.data_type
  ) {
    return tx`nullif(btrim(${campo}::text), '')::${tx(alvo.data_type)}`;
  }
  if (alvo.column_name === "nome") return transformarColuna(tx, nome, "nfc");
  if (alvo.column_name === "cpf_cnpj")
    return transformarColuna(tx, nome, "digitos");
  return tx`${campo}`;
}

function erroDeLinha(erro: unknown) {
  return erro instanceof postgres.PostgresError && /^(22|23)/.test(erro.code);
}

export async function copiarTabela(
  tx: TransactionSql,
  copia: CopiaTabela,
  escritorio?: string,
) {
  const destino = copia.destino ?? copia.origem;
  const idOrigem = copia.idOrigem ?? "id";
  const identificador = tx("l." + idOrigem);
  const origem = await colunas(tx, "legacy", copia.origem);
  const alvos = await colunas(tx, "public", destino);
  if (!origem.has(idOrigem) || !alvos.has("id")) {
    throw new ErroEtl(
      `Estrutura de identificação ausente na cópia de ${copia.origem} para ${destino}.`,
    );
  }

  const nomes: string[] = [];
  const valores: Fragment[] = [];
  const invalidos: Fragment[] = [];
  for (const [nome, alvo] of alvos) {
    if (alvo.is_generated === "ALWAYS") continue;
    const origemColuna = origem.get(
      nome === "id"
        ? idOrigem
        : (copia.renomear?.[nome] ??
            (origem.has(nome) ? nome : nomesAuditoria[nome])),
    );
    const customizada = copia.substituir?.[nome];
    if (customizada) {
      valores.push(customizada(tx, escritorio));
    } else if (nome === "escritorio_id" && escritorio) {
      valores.push(
        origemColuna
          ? tx`case when l.escritorio_id = ${escritorio}::bigint then l.escritorio_id end`
          : tx`${escritorio}::bigint`,
      );
    } else if (origemColuna) {
      valores.push(converter(tx, origemColuna, alvo));
    } else if (
      alvo.column_default !== null ||
      alvo.is_nullable === "YES" ||
      alvo.is_identity === "YES"
    ) {
      continue;
    } else {
      throw new ErroEtl(
        `Campo obrigatório sem mapeamento em ${destino}.${nome}.`,
      );
    }
    if (
      origemColuna &&
      idOrigem === "id" &&
      alvo.data_type === "numeric" &&
      ["real", "double precision"].includes(origemColuna.data_type) &&
      (alvo.numeric_scale === 2 || alvo.numeric_scale === 8)
    ) {
      await registrarArredondamentos(
        tx,
        copia.origem,
        origemColuna.column_name,
        alvo.numeric_scale,
      );
    }
    if (origemColuna) {
      const original = tx("l." + origemColuna.column_name);
      if (
        alvo.data_type === "boolean" &&
        origemColuna.data_type === "character"
      ) {
        invalidos.push(
          tx`upper(btrim(${original})) not in ('S', 'N', 'T', 'F')`,
        );
      }
      if (
        alvo.data_type === "numeric" &&
        ["real", "double precision", "numeric"].includes(origemColuna.data_type)
      ) {
        invalidos.push(
          tx`${original}::text in ('NaN', 'Infinity', '-Infinity')`,
        );
      }
    }
    nomes.push(nome);
  }
  const selecao = valores.reduce((lista, valor) => tx`${lista}, ${valor}`);
  const selecionado = copia.filtrar?.(tx, escritorio) ?? tx`true`;
  let filtro = selecionado;
  if (invalidos.length) {
    const invalido = invalidos.reduce(
      (lista, atual) => tx`${lista} or ${atual}`,
    );
    await tx`
      insert into etl.quarentena (tabela, legacy_id, motivo)
      select ${copia.origem}, ${identificador}::text, 'Indicador booleano ou número inválido.'
      from legacy.${tx(copia.origem)} l where (${selecionado}) and (${invalido})
      on conflict do nothing
    `;
    filtro = tx`(${selecionado}) and not coalesce((${invalido}), false)`;
  }

  async function gravarLote(ids: string[]) {
    try {
      const registros = await tx.savepoint(
        (local) => local<{ id: string }[]>`
        insert into public.${local(destino)} (${local(nomes)})
        select ${selecao} from legacy.${local(copia.origem)} l
        where ${identificador} = any(${ids}::bigint[]) and ${filtro} order by ${identificador}
        on conflict do nothing returning id::text
      `,
      );
      const inseridos = new Set(registros.map(({ id }) => id));
      for (const id of ids) {
        if (!inseridos.has(id))
          await registrarQuarentena(
            tx,
            copia.origem,
            id,
            "Registro duplicado.",
          );
      }
    } catch (erro) {
      if (!erroDeLinha(erro)) throw erro;
      if (ids.length === 1) {
        await registrarQuarentena(
          tx,
          copia.origem,
          ids[0],
          "Dados inválidos ou referência ausente no destino.",
        );
        return;
      }
      const meio = Math.floor(ids.length / 2);
      await gravarLote(ids.slice(0, meio));
      await gravarLote(ids.slice(meio));
    }
  }
  let ultimoId: string | null = null;
  for (;;) {
    const lote: { id: string }[] = await tx`
      select distinct ${identificador}::text as id, ${identificador} as ordem from legacy.${tx(copia.origem)} l
      where (${ultimoId}::bigint is null or ${identificador} > ${ultimoId}::bigint) and ${filtro}
      order by ordem limit 1000
    `;
    if (!lote.length) break;
    await gravarLote(lote.map(({ id }) => id));
    ultimoId = lote.at(-1)!.id;
  }
  if (copia.conciliarDuplicadosIdenticos && escritorio)
    await conciliarDuplicadosIdenticos(
      tx,
      copia.origem,
      destino,
      escritorio,
      copia.conciliarDuplicadosIdenticos === "sem-auditoria",
    );
}
