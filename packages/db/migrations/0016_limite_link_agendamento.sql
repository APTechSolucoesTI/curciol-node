CREATE TABLE "limite_link_agendamento" (
	"chave" varchar(64) PRIMARY KEY NOT NULL,
	"janela" timestamp with time zone NOT NULL,
	"tentativas" integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX "limite_link_agendamento_janela_idx" ON "limite_link_agendamento" USING btree ("janela");