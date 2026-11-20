DROP INDEX "usuario_pessoa_idx";--> statement-breakpoint
CREATE UNIQUE INDEX "usuario_pessoa_uidx" ON "usuario" USING btree ("pessoa_id");