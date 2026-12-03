ALTER TABLE "estado" DROP CONSTRAINT "estado_sigla_unique";--> statement-breakpoint
ALTER TABLE "cidade" ALTER COLUMN "codigo_ibge" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "estado" ADD COLUMN "exterior" boolean DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE "estado" SET "exterior" = true, "codigo_ibge" = NULL WHERE btrim("codigo_ibge") = '0';--> statement-breakpoint
UPDATE "cidade" SET "codigo_ibge" = NULL WHERE btrim("codigo_ibge") = '0';--> statement-breakpoint
CREATE UNIQUE INDEX "estado_sigla_brasil_unique" ON "estado" USING btree ("sigla") WHERE not "estado"."exterior";
