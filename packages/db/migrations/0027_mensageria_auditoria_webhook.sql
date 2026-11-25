ALTER TABLE "apchat_webhook_evento" ADD COLUMN "criado_em" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "apchat_webhook_evento" ADD COLUMN "criado_por" bigint;--> statement-breakpoint
ALTER TABLE "apchat_webhook_evento" ADD COLUMN "atualizado_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "apchat_webhook_evento" ADD COLUMN "atualizado_por" bigint;