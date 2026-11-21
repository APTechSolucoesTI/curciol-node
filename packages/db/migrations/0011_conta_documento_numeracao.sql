ALTER TABLE "conta" ADD COLUMN "data_baixa_origem" date;--> statement-breakpoint
ALTER TABLE "tipo_documento_financeiro" ADD COLUMN "ultimo_numero" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE "tipo_documento_financeiro" AS documento
SET "ultimo_numero" = numeros.ultimo
FROM (
  SELECT "escritorio_id", "tipo_documento_financeiro_id",
    max(CASE WHEN "numero_documento" ~ '^[0-9]{1,18}$' THEN "numero_documento"::bigint END) AS ultimo
  FROM "conta"
  GROUP BY "escritorio_id", "tipo_documento_financeiro_id"
) AS numeros
WHERE documento."escritorio_id" = numeros."escritorio_id"
  AND documento."id" = numeros."tipo_documento_financeiro_id"
  AND numeros.ultimo IS NOT NULL;
--> statement-breakpoint
ALTER TABLE "conta" ADD CONSTRAINT "conta_documento_numero_unique" UNIQUE("escritorio_id","tipo_documento_financeiro_id","numero_documento");
