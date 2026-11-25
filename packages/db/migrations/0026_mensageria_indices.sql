CREATE INDEX "apchat_contato_ignorado_usuario_idx" ON "apchat_contato_ignorado" USING btree ("usuario_id");--> statement-breakpoint
CREATE INDEX "apchat_contato_log_usuario_idx" ON "apchat_contato_log" USING btree ("usuario_id");--> statement-breakpoint
CREATE INDEX "apchat_fila_pessoa_local_idx" ON "apchat_fila" USING btree ("escritorio_id","pessoa_id");--> statement-breakpoint
CREATE INDEX "apchat_usuario_usuario_idx" ON "apchat_usuario" USING btree ("usuario_id");--> statement-breakpoint
CREATE INDEX "mensagem_usuario_idx" ON "mensagem" USING btree ("usuario_id");--> statement-breakpoint
CREATE INDEX "mensagem_template_local_idx" ON "mensagem" USING btree ("escritorio_id","template_escritorio_id");--> statement-breakpoint
CREATE INDEX "mensagem_agendada_usuario_idx" ON "mensagem_agendada" USING btree ("usuario_id");--> statement-breakpoint
CREATE INDEX "mensagem_agendada_template_local_idx" ON "mensagem_agendada" USING btree ("escritorio_id","template_escritorio_id");--> statement-breakpoint
CREATE INDEX "mensagem_agendada_envio_local_idx" ON "mensagem_agendada" USING btree ("escritorio_id","mensagem_id");--> statement-breakpoint
CREATE INDEX "mensagem_agendada_anexo_arquivo_local_idx" ON "mensagem_agendada_anexo" USING btree ("escritorio_id","arquivo_id");--> statement-breakpoint
CREATE INDEX "mensagem_anexo_arquivo_local_idx" ON "mensagem_anexo" USING btree ("escritorio_id","arquivo_id");--> statement-breakpoint
CREATE INDEX "template_confirmado_local_idx" ON "template_escritorio" USING btree ("escritorio_id","template_confirmado_id");--> statement-breakpoint
CREATE INDEX "template_cancelado_local_idx" ON "template_escritorio" USING btree ("escritorio_id","template_cancelado_id");--> statement-breakpoint
CREATE INDEX "template_anexo_arquivo_local_idx" ON "template_escritorio_anexo" USING btree ("escritorio_id","arquivo_id");