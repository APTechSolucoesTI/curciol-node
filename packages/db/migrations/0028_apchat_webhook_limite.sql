CREATE TABLE "limite_apchat_webhook" (
	"chave" varchar(64) PRIMARY KEY NOT NULL,
	"janela" timestamp with time zone NOT NULL,
	"tentativas" integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX "limite_apchat_webhook_janela_idx" ON "limite_apchat_webhook" USING btree ("janela");