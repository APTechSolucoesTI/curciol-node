ALTER TABLE "preferencia_sistema" ALTER COLUMN "menu_fixado" SET DEFAULT false;--> statement-breakpoint
ALTER TABLE "preferencia_sistema" ALTER COLUMN "menu_fixado" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "tarefa" ALTER COLUMN "prazo_entrega" SET NOT NULL;