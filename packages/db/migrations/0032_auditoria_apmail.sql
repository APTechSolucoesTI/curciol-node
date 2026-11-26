ALTER TABLE "apmail_conversa_email" ADD COLUMN "criado_em" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "apmail_conversa_email" ADD COLUMN "criado_por" bigint;--> statement-breakpoint
ALTER TABLE "apmail_conversa_email" ADD COLUMN "atualizado_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "apmail_conversa_email" ADD COLUMN "atualizado_por" bigint;--> statement-breakpoint
ALTER TABLE "apmail_mensagem" ADD COLUMN "criado_em" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "apmail_mensagem" ADD COLUMN "criado_por" bigint;--> statement-breakpoint
ALTER TABLE "apmail_mensagem" ADD COLUMN "atualizado_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "apmail_mensagem" ADD COLUMN "atualizado_por" bigint;