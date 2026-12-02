ALTER TABLE "requisicao_pagamento" DROP CONSTRAINT "requisicao_processo_tipo_unique";--> statement-breakpoint
ALTER TABLE "requisicao_pagamento" ADD COLUMN "historica" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "requisicao_processo_tipo_unique" ON "requisicao_pagamento" USING btree ("escritorio_id","processo_id","tipos_requisicao_pagamento_id") WHERE not "requisicao_pagamento"."historica";--> statement-breakpoint
CREATE INDEX "requisicao_processo_idx" ON "requisicao_pagamento" USING btree ("escritorio_id","processo_id");