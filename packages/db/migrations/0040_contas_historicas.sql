ALTER TABLE "conta" DROP CONSTRAINT "conta_documento_numero_unique";--> statement-breakpoint
ALTER TABLE "conta" ADD COLUMN "historica" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "conta_documento_numero_unique" ON "conta" USING btree ("escritorio_id","tipo_documento_financeiro_id","numero_documento") WHERE not "conta"."historica";