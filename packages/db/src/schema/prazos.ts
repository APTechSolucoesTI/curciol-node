import {
  bigint,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  unique,
  varchar,
} from "drizzle-orm/pg-core";
import {
  colunasAuditoria,
  escritorioId,
  exclusaoLogica,
  identidade,
  referenciaLocal,
} from "./_comum.ts";
import { escritorio } from "./plataforma.ts";

const id = (nome: string) => bigint(nome, { mode: "bigint" });
const escritorioLocal = () => escritorioId().references(() => escritorio.id);

export const codigoTipoPrazo = pgEnum("codigo_tipo_prazo", ["UTIL", "CORRIDO"]);

export const tipoPrazo = pgTable(
  "tipo_prazo",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    codigo: codigoTipoPrazo("codigo").notNull(),
    nome: varchar("nome", { length: 255 }).notNull(),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    unique().on(t.escritorioId, t.codigo),
  ],
);

export const configBuscaAPartir = pgTable(
  "config_busca_a_partir",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    nome: varchar("nome", { length: 255 }).notNull(),
    addDias: integer("add_dias").notNull(),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [unique().on(t.escritorioId, t.id)],
);

export const configBuscaPrazo = pgTable(
  "config_busca_prazo",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    titulo: varchar("titulo", { length: 255 }).notNull(),
    prazo: integer("prazo").notNull(),
    tipoPrazoId: id("tipo_prazo_id").notNull(),
    configBuscaAPartirId: id("config_busca_a_partir_id").notNull(),
    pont: integer("pont").notNull().default(0),
    excluidoEm: exclusaoLogica(),
    ...colunasAuditoria(),
  },
  (t) => [
    unique().on(t.escritorioId, t.id),
    referenciaLocal("config_busca_prazo_tipo_fk", t, t.tipoPrazoId, tipoPrazo),
    referenciaLocal(
      "config_busca_prazo_inicio_fk",
      t,
      t.configBuscaAPartirId,
      configBuscaAPartir,
    ),
    index("config_busca_prazo_tipo_idx").on(t.escritorioId, t.tipoPrazoId),
    index("config_busca_prazo_inicio_idx").on(
      t.escritorioId,
      t.configBuscaAPartirId,
    ),
    index("config_busca_prazo_popularidade_idx").on(
      t.escritorioId,
      t.pont.desc(),
      t.id,
    ),
  ],
);

export const configBuscaPrazoTexto = pgTable(
  "config_busca_prazo_texto",
  {
    id: identidade(),
    escritorioId: escritorioLocal(),
    configBuscaPrazoId: id("config_busca_prazo_id").notNull(),
    texto: text("texto").notNull(),
    ...colunasAuditoria(),
  },
  (t) => [
    referenciaLocal(
      "config_busca_prazo_texto_config_fk",
      t,
      t.configBuscaPrazoId,
      configBuscaPrazo,
    ),
    index("config_busca_prazo_texto_config_idx").on(
      t.escritorioId,
      t.configBuscaPrazoId,
    ),
  ],
);
