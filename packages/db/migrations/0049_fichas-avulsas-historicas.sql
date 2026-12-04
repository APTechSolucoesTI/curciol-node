ALTER TABLE "atendimento_ficha_historica" ALTER COLUMN "agendamento_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "atendimento_ficha_historica" ALTER COLUMN "atendimento_ativo_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "atendimento_ficha_historica" ADD COLUMN "cliente_id" bigint;--> statement-breakpoint
UPDATE "atendimento_ficha_historica" SET "cliente_id" = ("original"->>'cliente_id')::bigint;--> statement-breakpoint
ALTER TABLE "atendimento_ficha_historica" ALTER COLUMN "cliente_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "atendimento_ficha_historica" ADD CONSTRAINT "ficha_hist_cliente_fk" FOREIGN KEY ("escritorio_id","cliente_id") REFERENCES "public"."pessoa"("escritorio_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ficha_hist_cliente_idx" ON "atendimento_ficha_historica" USING btree ("escritorio_id","cliente_id");--> statement-breakpoint
ALTER TABLE "atendimento_ficha_historica" ADD CONSTRAINT "ficha_hist_origem_ck" CHECK (("atendimento_ficha_historica"."agendamento_id" is null) = ("atendimento_ficha_historica"."atendimento_ativo_id" is null));
