import { copiarTabela, type CopiaTabela } from "../copiar-tabela.ts";
import { identificarEscritorioLegado } from "../escritorio-legado.ts";
import { codigoLegado } from "../mapas/sql.ts";
import type { Etapa } from "./tipos.ts";

const copias: readonly CopiaTabela[] = [
  {
    origem: "contrato_status",
    substituir: {
      codigo: (tx) => tx`case
      when ${codigoLegado(tx, "contrato_status")} = 'aberto' then 'gerado'
      when lower(btrim(l.nome)) = 'assinado' then 'assinado'
      when lower(btrim(l.nome)) = 'cancelado' then 'cancelado' end`,
    },
  },
  ...[
    "contrato",
    "contrato_config",
    "clones",
    "contrato_pessoa",
    "contrato_representante",
    "contrato_repasse",
    "contrato_pagamento_opcao",
    "contrato_pagamento_evento",
    "contrato_pagamento_indexador",
    "unidade_indexador",
  ].map((origem) => ({ origem })),
  { origem: "contrato_processo", conciliarDuplicadosIdenticos: "sem-auditoria" },
  {
    origem: "status_contrato_pagamento",
    substituir: {
      codigo: (tx) => codigoLegado(tx, "status_contrato_pagamento"),
    },
  },
  {
    origem: "contrato_pagamento_parcela",
    // PENDENCIA PEND-095: o cadastro atual recebe decimal em texto e aceita sufixos de unidade.
    substituir: {
      complemento_indexador: (tx) => tx`nullif(
      replace(regexp_replace(btrim(l.complemento_indexador), '[[:space:]]*[%xX]$', ''), ',', '.'), ''
    )::numeric::text`,
    },
  },
  {
    origem: "modelo_doc_tipo_aplicacao",
    substituir: {
      codigo: (tx) => codigoLegado(tx, "modelo_doc_tipo_aplicacao"),
    },
  },
];

export const contratos: Etapa = {
  numero: "05",
  nome: "contratos",
  tabelas: copias.map(({ origem }) => origem),
  async importar(tx) {
    const escritorio = await identificarEscritorioLegado(tx);
    for (const copia of copias) await copiarTabela(tx, copia, escritorio);
  },
};
