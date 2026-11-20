ALTER TABLE "token_uso_unico" DROP CONSTRAINT "token_uso_unico_finalidade_ck";--> statement-breakpoint
ALTER TABLE "extrato" ADD COLUMN "data_baixa" date;--> statement-breakpoint
ALTER TABLE "extrato" ADD COLUMN "desconto_baixa" numeric(14, 2) DEFAULT '0.00' NOT NULL;--> statement-breakpoint
UPDATE "extrato" AS movimento
SET "data_baixa" = CASE
  WHEN parcela."extrato_id" = movimento."id"
  THEN coalesce(parcela."dt_pagamento", movimento."data_compensacao", movimento."data_lancamento")
  ELSE coalesce(movimento."data_compensacao", movimento."data_lancamento")
END,
"desconto_baixa" = CASE
  WHEN parcela."extrato_id" = movimento."id" THEN coalesce(parcela."desconto", 0)
  ELSE 0
END
FROM "lancamento" AS parcela
WHERE parcela."escritorio_id" = movimento."escritorio_id"
  AND parcela."id" = movimento."lancamento_id";
--> statement-breakpoint
ALTER TABLE "lancamento_profissional_ajuste" ADD COLUMN "extrato_id" bigint;--> statement-breakpoint
ALTER TABLE "lancamento_profissional_ajuste" ADD COLUMN "estornado_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "lancamento_profissional_ajuste" ADD CONSTRAINT "lanc_prof_ajuste_extrato_fk" FOREIGN KEY ("escritorio_id","extrato_id") REFERENCES "public"."extrato"("escritorio_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lanc_prof_ajuste_extrato_idx" ON "lancamento_profissional_ajuste" USING btree ("escritorio_id","extrato_id");--> statement-breakpoint
ALTER TABLE "token_uso_unico" ADD CONSTRAINT "token_uso_unico_finalidade_ck" CHECK ("token_uso_unico"."finalidade" in ('redefinir_senha', 'primeiro_acesso', 'link_agendamento', 'configurar_totp', 'confirmar_ajuste_financeiro'));
