import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  pgTable,
  unique,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";
import {
  colunasAuditoria,
  escritorioId,
  exclusaoLogica,
  identidade,
  percentual,
  referenciaLocal,
} from "./_comum.ts";
import { pessoa } from "./pessoas.ts";
import { escritorio } from "./plataforma.ts";

const id = (nome: string) => bigint(nome, { mode: "bigint" });
const escritorioLocal = () => escritorioId().references(() => escritorio.id);

export const parceriaLevantamento = pgTable(
  "parceria_levantamento",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    nome: varchar("nome", { length: 120 }).notNull(),
    tipo: varchar("tipo", { length: 10, enum: ["FIXA", "TEMPORAL"] })
      .notNull()
      .default("FIXA"),
    marco1: date("marco1"),
    marco2: date("marco2"),
    ativo: boolean("ativo").default(true).notNull(),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    index("parceria_levantamento_lista_idx").on(
      t.escritorioId,
      t.tipo,
      t.ativo,
    ),
    check(
      "parceria_levantamento_tipo_ck",
      sql`${t.tipo} in ('FIXA', 'TEMPORAL')`,
    ),
    check("parceria_levantamento_marcos_ck", sql`${t.marco1} <= ${t.marco2}`),
  ],
);

export const parceriaLevantamentoParticipante = pgTable(
  "parceria_levantamento_participante",
  {
    id: identidade(),
    escritorioId: escritorioId(),
    parceriaLevantamentoId: id("parceria_levantamento_id").notNull(),
    pessoaId: id("pessoa_id").notNull(),
    nivel: varchar("nivel", {
      length: 10,
      enum: ["FIXO", "MARCO1", "MARCO2", "MARCO12"],
    })
      .notNull()
      .default("FIXO"),
    percentual: percentual("percentual"),
    percentualAntes: percentual("percentual_antes"),
    percentualEntre: percentual("percentual_entre"),
    percentualDepois: percentual("percentual_depois"),
    recebeResiduo: boolean("recebe_residuo").default(false).notNull(),
    ordem: integer("ordem").default(0).notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    foreignKey({
      name: "parceria_participante_escritorio_fk",
      columns: [t.escritorioId],
      foreignColumns: [escritorio.id],
    }),
    referenciaLocal(
      "parceria_participante_parceria_fk",
      t,
      t.parceriaLevantamentoId,
      parceriaLevantamento,
    ).onDelete("cascade"),
    referenciaLocal("parceria_participante_pessoa_fk", t, t.pessoaId, pessoa),
    unique("parceria_participante_pessoa_uq").on(
      t.escritorioId,
      t.parceriaLevantamentoId,
      t.pessoaId,
    ),
    uniqueIndex("parceria_participante_residuo_uq")
      .on(t.escritorioId, t.parceriaLevantamentoId)
      .where(sql`${t.recebeResiduo}`),
    index("parceria_participante_pessoa_idx").on(t.escritorioId, t.pessoaId),
    index("parceria_participante_ordem_idx").on(
      t.escritorioId,
      t.parceriaLevantamentoId,
      t.ordem,
      t.id,
    ),
    check(
      "parceria_participante_nivel_ck",
      sql`${t.nivel} in ('FIXO', 'MARCO1', 'MARCO2', 'MARCO12')`,
    ),
    check(
      "parceria_participante_pct_ck",
      sql`${t.percentual} between 0 and 1
    and ${t.percentualAntes} between 0 and 1 and ${t.percentualEntre} between 0 and 1
    and ${t.percentualDepois} between 0 and 1`,
    ),
  ],
);
