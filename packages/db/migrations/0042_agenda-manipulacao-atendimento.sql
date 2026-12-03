ALTER TABLE "agenda_profissional" ADD COLUMN "manipula_atendimento" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "agenda_profissional" ALTER COLUMN "manipula_atendimento" SET DEFAULT false;
