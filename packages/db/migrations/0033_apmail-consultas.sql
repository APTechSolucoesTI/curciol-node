CREATE TABLE "apmail_consulta" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"escritorio_id" bigint NOT NULL,
	"usuario_id" bigint NOT NULL,
	"operacao" text NOT NULL,
	"alvo" text DEFAULT '' NOT NULL,
	"resultado" jsonb,
	"concluida_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"criado_por" bigint,
	"atualizado_em" timestamp with time zone,
	"atualizado_por" bigint,
	CONSTRAINT "apmail_consulta_aguardando_uk" UNIQUE("escritorio_id","usuario_id","operacao","alvo")
);
--> statement-breakpoint
ALTER TABLE "apmail_consulta" ADD CONSTRAINT "apmail_consulta_escritorio_id_escritorio_id_fk" FOREIGN KEY ("escritorio_id") REFERENCES "public"."escritorio"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "apmail_consulta" ADD CONSTRAINT "apmail_consulta_usuario_fk" FOREIGN KEY ("usuario_id","escritorio_id") REFERENCES "public"."usuario_escritorio"("usuario_id","escritorio_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "apmail_consulta_pendente_idx" ON "apmail_consulta" USING btree ("criado_em") WHERE "apmail_consulta"."concluida_em" is null;--> statement-breakpoint
CREATE INDEX "apmail_consulta_usuario_idx" ON "apmail_consulta" USING btree ("escritorio_id","usuario_id","operacao","criado_em");