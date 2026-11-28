DROP INDEX "sessao_portal_representante_idx";--> statement-breakpoint
CREATE INDEX "sessao_portal_representante_idx" ON "sessao" USING btree ("escritorio_id","portal_representante_id");