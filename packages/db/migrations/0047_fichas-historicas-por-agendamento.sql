ALTER TABLE "atendimento_ficha_historica" DROP CONSTRAINT "ficha_hist_atendimento_fk";
--> statement-breakpoint
DROP INDEX "ficha_hist_atendimento_idx";--> statement-breakpoint
ALTER TABLE "atendimento_ficha_historica" ADD COLUMN "agendamento_id" bigint NOT NULL;--> statement-breakpoint
ALTER TABLE "atendimento_ficha_historica" ADD CONSTRAINT "ficha_hist_agendamento_fk" FOREIGN KEY ("escritorio_id","agendamento_id") REFERENCES "public"."agendamento"("escritorio_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ficha_hist_agendamento_idx" ON "atendimento_ficha_historica" USING btree ("escritorio_id","agendamento_id");