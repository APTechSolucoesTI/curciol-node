ALTER TABLE "sessao" ADD COLUMN "log_acesso_id" bigint;--> statement-breakpoint
ALTER TABLE "usuario" ADD COLUMN "totp_ultimo_passo" bigint;--> statement-breakpoint
ALTER TABLE "sessao" ADD CONSTRAINT "sessao_log_acesso_id_log_acesso_id_fk" FOREIGN KEY ("log_acesso_id") REFERENCES "public"."log_acesso"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sessao_log_acesso_idx" ON "sessao" USING btree ("log_acesso_id");