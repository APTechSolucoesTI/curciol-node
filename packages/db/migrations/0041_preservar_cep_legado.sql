ALTER TABLE "pessoa_endereco" DROP CONSTRAINT "pessoa_endereco_cep_ck";--> statement-breakpoint
ALTER TABLE "pessoa_endereco" ALTER COLUMN "cep" SET DATA TYPE varchar(10);