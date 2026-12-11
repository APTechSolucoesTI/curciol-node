# Inventário comparativo dos bancos Curciol

Backups de 11/12/2026 e esquema versionado do Curciol Node na revisão `3abc185`, migrações `0000`–`0054`. A contagem da origem vem dos blocos COPY de cada arquivo. A existência de um destino indica correspondência de estrutura ou de função. A coluna ETL indica o comportamento identificado no código, sujeito à conferência de uma carga nova. O relatório explica as relações sem FK, as transformações e as prioridades. [Diagnóstico e plano](ANALISE-E-PLANO-MIGRACAO-2026-12-11.md)

## De-para das 198 tabelas de origem

### curciol

| Tabela legada | Linhas | Colunas | Destino no Node | ETL ou tratamento |
|---|---|---|---|---|
| `agenda` | 9 | 20 | `agenda` | 06 |
| `agenda_excecao` | 2 | 9 | `agenda_excecao` | 06 |
| `agenda_profissional` | 73 | 4 | `agenda_profissional` | 06 |
| `agendamento` | 1.751 | 18 | `agendamento`, `agendamento_historico` | 06 com histórico |
| `agendamento_financeiro` | 17 | 10 | `agendamento_financeiro` | 08 |
| `agendamento_procedimento` | 1.751 | 7 | `agendamento_procedimento`, `agendamento_procedimento_historico`, `agendamento_historico` | 06 com histórico, parte em lista JSON histórica |
| `andamento` | 12.398 | 12 | `andamento` | 04 |
| `anexo` | 5 | 8 | `anexo`, `arquivo` | 11, metadados e binários |
| `apchat_contato_ignorado` | 0 | 5 | `apchat_contato_ignorado` | 09 |
| `apchat_contato_log` | 14.326 | 12 | `apchat_contato_log` | 09 |
| `apchat_fila` | 1 | 11 | `apchat_fila` | 09 |
| `apchat_usuario` | 19 | 7 | `apchat_usuario` | 09 |
| `apchat_webhook_evento` | 0 | 6 | `apchat_webhook_evento` | transitória, ausência de mapa com origem vazia |
| `api_error` | 0 | 6 | — | API descontinuada, revisão do descarte explícito |
| `apmail_conversa` | 0 | 13 | `apmail_conversa` | 09 |
| `apmail_conversa_email` | 0 | 2 | `apmail_conversa_email` | 09 |
| `apmail_mensagem` | 0 | 18 | `apmail_mensagem` | 09 |
| `apmail_sincronizacao` | 0 | 7 | `apmail_sincronizacao` | 09 |
| `apmail_usuario` | 19 | 9 | `apmail_usuario` | 09 |
| `area` | 7 | 6 | `area` | 04 |
| `assunto` | 73 | 8 | `assunto` | 04 |
| `atendimento` | 2.854 | 19 | `atendimento`, `atendimento_ficha_historica` | 06 com histórico |
| `atendimento_contrato` | 0 | 3 | `atendimento_contrato` | 06 |
| `atendimento_historico` | 1.797 | 7 | `atendimento_historico`, `atendimento_ficha_historica` | 06 com histórico, parte em lista JSON histórica |
| `atendimento_material` | 0 | 4 | — | exclusão explícita no ETL |
| `atendimento_procedimento` | 1.382 | 7 | `atendimento_procedimento`, `atendimento_procedimento_historico`, `atendimento_ficha_historica` | 06 com histórico, parte em lista JSON histórica |
| `banco` | 4 | 7 | `banco` | 07 |
| `beneficiario_credito` | 4 | 8 | `beneficiario_credito` | 07 |
| `bkp_20261015_processo_autovinculo` | 148 | 3 | — | exclusão explícita no ETL |
| `bkp_20261015_publicacao_principal` | 2.322 | 2 | — | exclusão explícita no ETL |
| `bloqueio` | 164 | 10 | `bloqueio`, `bloqueio_historico` | 06 com histórico |
| `categoria_conta` | 29 | 7 | `categoria_conta` | 07 |
| `cep_cache` | 1.411 | 8 | `cep_cache` | cache reconstruível, fora da carga |
| `cidade` | 5.571 | 8 | `cidade` | 02 |
| `classificacoes` | 4 | 6 | `classificacoes` | 03 |
| `classificacoes_cliente` | 426 | 3 | `classificacoes_cliente` | 03 |
| `classificacoes_contraparte` | 9 | 4 | `classificacoes_contraparte` | 04 |
| `classificacoes_contraparte_dados` | 4 | 6 | `classificacoes_contraparte_dados` | 04 |
| `clones` | 1 | 2 | `clones` | 05 |
| `comarca` | 129 | 6 | `comarca` | 04 |
| `compromisso` | 598 | 10 | `compromisso`, `compromisso_historico` | 06 com histórico |
| `config_busca_a_partir` | 1 | 7 | `config_busca_a_partir` | 04 |
| `config_busca_prazo` | 4 | 10 | `config_busca_prazo` | 04 |
| `config_busca_prazo_texto` | 25 | 3 | `config_busca_prazo_texto` | 04 |
| `conta` | 1.257 | 29 | `conta` | 07, marcador historica |
| `conta_caixa` | 5 | 18 | `conta_caixa` | 07 |
| `conta_profissional` | 1.339 | 6 | `conta_profissional` | 07 |
| `contraparte` | 16.325 | 7 | `contraparte` | 04 |
| `contrato` | 16.504 | 15 | `contrato` | 05 |
| `contrato_config` | 1 | 6 | `contrato_config` | 05 |
| `contrato_documento` | 901 | 11 | `contrato_documento`, `arquivo` | 11, metadados e binários |
| `contrato_pagamento_evento` | 4 | 6 | `contrato_pagamento_evento` | 05 |
| `contrato_pagamento_indexador` | 3 | 6 | `contrato_pagamento_indexador` | 05 |
| `contrato_pagamento_opcao` | 7 | 12 | `contrato_pagamento_opcao` | 05 |
| `contrato_pagamento_parcela` | 2.022 | 17 | `contrato_pagamento_parcela` | 05 |
| `contrato_pessoa` | 16.323 | 4 | `contrato_pessoa` | 05 |
| `contrato_processo` | 19.236 | 7 | `contrato_processo` | 05 |
| `contrato_repasse` | 3.053 | 4 | `contrato_repasse` | 05 |
| `contrato_representante` | 38 | 3 | `contrato_representante` | 05 |
| `contrato_status` | 3 | 3 | `contrato_status` | 05 |
| `convidado` | 26 | 7 | `convidado`, `agendamento_historico` | 06 com histórico, parte em lista JSON histórica |
| `convidado_compromisso` | 2 | 7 | `convidado_compromisso`, `compromisso_historico` | 06 com histórico, parte em lista JSON histórica |
| `documento` | 22 | 14 | `documento`, `arquivo` | 11, metadados e binários |
| `documento_base_contrato` | 4 | 3 | `documento_base_contrato` | 11 |
| `email_anexo` | 0 | 6 | `email_anexo` | 11 |
| `email_assinatura` | 0 | 6 | `email_assinatura`, `email_assinatura_versao` | 11, por remetente |
| `email_config` | 1 | 10 | `escritorio_integracao` | 02, tipo smtp |
| `envolvimento` | 7 | 7 | `envolvimento` | 04 |
| `escritorio` | 1 | 28 | `escritorio`, `escritorio_integracao`, `arquivo` | 02 e 11, configurações e acervo |
| `escritorio_parceiro` | 1 | 3 | `escritorio_parceiro` | 03 |
| `especialidade` | 10 | 6 | `especialidade` | 03 |
| `estado` | 28 | 8 | `estado` | 02 |
| `estado_agenda` | 7 | 7 | `estado_agenda` | 06, ID 7 convertido nas relações de reserva |
| `estado_agendamento` | 5.055 | 7 | `estado_agendamento`, `agendamento_historico` | 06 com histórico, parte em lista JSON histórica |
| `estado_civil` | 5 | 2 | `estado_civil` | 03 |
| `etapa_palavras_chaves` | 14 | 7 | `etapa_palavras_chaves` | 04 |
| `extrato` | 2.784 | 23 | `extrato` | 07 |
| `financeiro_configuracao` | 1 | 8 | `financeiro_configuracao` | 07 |
| `fluxo_caixa_analitico` | 563 | 8 | `conta`, `lancamento`, `extrato` | projeção recalculada, fora da carga |
| `fluxo_caixa_sintetico` | 158 | 8 | `conta`, `lancamento`, `extrato` | projeção recalculada, fora da carga |
| `formulario` | 0 | 8 | — | exclusão explícita no ETL |
| `foro` | 120 | 6 | `foro` | 04 |
| `grupo` | 6 | 7 | `pessoa_papel_tipo` | 03 |
| `jornal` | 27 | 6 | `jornal` | 04 |
| `lancamento` | 2.869 | 25 | `lancamento` | 07 |
| `lancamento_profissional` | 2.469 | 5 | `lancamento_profissional` | 07 |
| `lancamento_profissional_ajuste` | 114 | 5 | `lancamento_profissional_ajuste` | 07 |
| `levantamento_conta_cliente` | 49 | 12 | `levantamento_conta_cliente` | 08 |
| `levantamento_financeiro` | 67 | 40 | `levantamento_financeiro` | 08 |
| `levantamento_financeiro_repasse` | 321 | 7 | `levantamento_financeiro_repasse` | 08 |
| `log_crontab` | 1.327 | 8 | `job_execucao` | 09 |
| `lote_pagamento` | 40 | 15 | `lote_pagamento` | 07 |
| `lote_pagamento_item` | 508 | 5 | `lote_pagamento_item`, `lote_pagamento_item_historico` | 07 com histórico |
| `material` | 0 | 8 | — | exclusão explícita no ETL |
| `mensagem` | 1 | 19 | `mensagem` | 09 |
| `mensagem_acao` | 0 | 4 | `mensagem_acao` | 09 |
| `mensagem_agendada` | 0 | 16 | `mensagem_agendada` | 09 |
| `mensagem_agendada_anexo` | 0 | 3 | `mensagem_agendada_anexo` | 11 |
| `mensagem_anexo` | 0 | 3 | `mensagem_anexo` | 11 |
| `modelo_doc_aplicacao` | 90 | 3 | `modelo_doc_aplicacao` | 11 |
| `modelo_doc_tipo_aplicacao` | 5 | 2 | `modelo_doc_tipo_aplicacao` | 05 |
| `modelo_documento` | 33 | 9 | `modelo_documento` | 11 |
| `modelo_documento_misto` | 9 | 22 | `modelo_documento_misto` | 11 |
| `modelo_documento_pf` | 33 | 12 | `modelo_documento_pf` | 11 |
| `modelo_documento_pfrep` | 3 | 19 | `modelo_documento_pfrep` | 11 |
| `modelo_documento_pj` | 3 | 15 | `modelo_documento_pj` | 11 |
| `movimentacao` | 0 | 5 | — | exclusão explícita no ETL |
| `nacionalidade` | 189 | 2 | `nacionalidade` | 03 |
| `orgao` | 7 | 6 | `orgao` | 04 |
| `padrao_atend_modelo_doc` | 0 | 3 | `padrao_atend_modelo_doc` | 11 |
| `padrao_atendimento_documento` | 0 | 6 | `padrao_atendimento_documento` | 11 |
| `parceiro` | 2 | 8 | `parceiro` | 03, suporte a preço e histórico de procedimento, conforme política de convênio |
| `parceria_levantamento` | 14 | 10 | `parceria_levantamento` | 08 |
| `parceria_levantamento_participante` | 52 | 10 | `parceria_levantamento_participante` | 08 |
| `pessoa` | 12.084 | 37 | `pessoa`, `portal_acesso`, `escritorio_integracao`, `arquivo` | 03 e 11, credenciais, chaves e foto derivadas |
| `pessoa_contato` | 10.783 | 11 | `pessoa_contato` | 03 |
| `pessoa_endereco` | 8.042 | 9 | `pessoa_endereco` | 03 |
| `pessoa_especialidade` | 12 | 3 | `pessoa_especialidade` | 03 |
| `pessoa_grupo` | 12.473 | 4 | `pessoa_grupo` | 03 |
| `pessoa_representantes_legais` | 37 | 6 | `pessoa_representantes_legais` | 03 |
| `preferencia_sistema` | 24 | 8 | `preferencia_sistema` | 10 |
| `procedimento` | 2 | 8 | `procedimento` | 06 |
| `procedimento_preco` | 2 | 4 | `procedimento_preco` | 06 |
| `processo` | 10.876 | 27 | `processo` | 04 |
| `processo_publicacoes` | 140.957 | 7 | `processo_publicacoes`, `processo_publicacoes_historico` | 04 com histórico |
| `processo_vinculo` | 4.178 | 3 | `processo_vinculo`, `processo_vinculo_historico` | 04 com histórico |
| `publicacao` | 137.931 | 23 | `publicacao` | 04 |
| `publicacao_etapa` | 14 | 13 | `publicacao_etapa` | 04 |
| `publicacao_movimentacao` | 282.437 | 7 | `publicacao_movimentacao` | 04 |
| `publicacao_profissional` | 41.028 | 4 | `publicacao_profissional` | 04 |
| `publicacao_sugestao_prazo` | 12.308 | 8 | `publicacao_sugestao_prazo` | 04 |
| `questao` | 0 | 7 | — | exclusão explícita no ETL |
| `repasse_colaborador` | 594 | 14 | `repasse_colaborador` | 08 |
| `requisicao_pagamento` | 409 | 7 | `requisicao_pagamento` | 04, marcador historica |
| `requisicao_pagamento_cliente` | 942 | 15 | `requisicao_pagamento_cliente` | 04 |
| `requisicao_pagamento_etapa2` | 800 | 7 | `requisicao_pagamento_etapa2` | 04 |
| `requisicao_pagamento_etapa3` | 484 | 16 | `requisicao_pagamento_etapa3` | 04 |
| `resposta` | 0 | 4 | — | exclusão explícita no ETL |
| `resposta_formulario` | 0 | 8 | — | exclusão explícita no ETL |
| `sexo` | 3 | 2 | `sexo` | 03 |
| `situacao_profissional` | 2 | 2 | `situacao_profissional` | 03 |
| `status_contrato_pagamento` | 3 | 2 | `status_contrato_pagamento` | 05 |
| `status_processual` | 19 | 7 | `status_processual` | 04 |
| `status_requisicao_pagamento` | 10 | 7 | `status_requisicao_pagamento` | 04 |
| `system_group` | 13 | 3 | `grupo` | 02 |
| `system_group_program` | 618 | 4 | `grupo_programa` | 02 |
| `system_preference` | 16 | 2 | — | preferências do framework, revisar chaves de negócio |
| `system_program` | 313 | 4 | `programa` | catálogo reconstruído com mapa de controllers, etapa 02 |
| `system_unit` | 1 | 3 | `escritorio.system_unit_id`, `usuario_escritorio` | referência, etapa 02 |
| `system_user_group` | 152 | 3 | `usuario_grupo` | 02 |
| `system_user_program` | 2.810 | 3 | `usuario_programa` | 02 |
| `system_user_unit` | 20 | 3 | `usuario_escritorio` | 02 |
| `system_users` | 25 | 13 | `usuario`, `usuario_escritorio` | 02, acesso compatível condicionado à unidade |
| `tarefa` | 9.160 | 17 | `tarefa` | 10 |
| `tarefa_cliente` | 3.529 | 3 | `tarefa_cliente` | 10 |
| `tarefa_comentario` | 12 | 7 | `tarefa_comentario` | 10 |
| `tarefa_configuracao` | 1 | 8 | `tarefa_configuracao` | 10 |
| `tarefa_horas_trabalhadas` | 0 | 7 | `tarefa_horas_trabalhadas` | 10 |
| `tarefa_movimentacao` | 9.486 | 8 | `tarefa_movimentacao` | 10 |
| `tarefa_status` | 6 | 10 | `tarefa_status` | 10 |
| `tarefa_usuario_master` | 10 | 7 | `tarefa_usuario_master` | 10 |
| `tarefa_vinculo` | 78 | 7 | `tarefa_vinculo` | 10 |
| `template_acao` | 4 | 4 | `template_acao` | 09 |
| `template_escritorio` | 9 | 38 | `template_escritorio` | 09 |
| `template_escritorio_anexo` | 0 | 4 | `template_escritorio_anexo` | 11 |
| `tipo_andamento` | 3 | 6 | `tipo_andamento` | 04 |
| `tipo_atendimento` | 2 | 2 | `tipo_atendimento` | 06 |
| `tipo_compromisso` | 4 | 6 | `tipo_compromisso` | 06 |
| `tipo_conta` | 3 | 6 | `tipo_conta` | 07 |
| `tipo_conta_caixa` | 2 | 2 | `tipo_conta_caixa` | 07 |
| `tipo_doc_financeiro_padrao` | 5 | 2 | `tipo_doc_financeiro_padrao` | 07 |
| `tipo_documento_financeiro` | 13 | 10 | `tipo_documento_financeiro` | 07 |
| `tipo_extrato` | 5 | 2 | `tipo_extrato` | 07 |
| `tipo_modelo_documento` | 7 | 6 | `tipo_modelo_documento` | 11 |
| `tipo_pagamento` | 6 | 7 | `tipo_pagamento` | 07 |
| `tipo_pessoa` | 2 | 3 | `tipo_pessoa` | 03 |
| `tipo_prazo` | 2 | 6 | `tipo_prazo` | 04 |
| `tipo_processo` | 2 | 2 | `tipo_processo` | 04 |
| `tipo_profissional` | 4 | 6 | `tipo_profissional` | 03 |
| `tipos_requisicao_pagamento` | 3 | 7 | `tipos_requisicao_pagamento` | 04 |
| `tmp_documento` | 0 | 3 | — | exclusão explícita no ETL |
| `tribunal` | 11 | 6 | `tribunal` | 04 |
| `unidade_indexador` | 2 | 8 | `unidade_indexador` | 05 |
| `unidade_medida` | 0 | 3 | — | exclusão explícita no ETL |
| `vara` | 126 | 6 | `vara` | 04 |
| `video` | 0 | 4 | — | tutoriais descartados em MUDANCAS §3 |
| `whatsapp_config` | 1 | 6 | — | Z-API antiga, fora da carga |

### curciol_communication

| Tabela legada | Linhas | Colunas | Destino no Node | ETL ou tratamento |
|---|---|---|---|---|
| `system_document` | 1 | 8 | — | exclusão explícita no ETL |
| `system_document_category` | 1 | 2 | — | exclusão explícita no ETL |
| `system_document_group` | 1 | 3 | — | exclusão explícita no ETL |
| `system_document_user` | 0 | 3 | — | exclusão explícita no ETL |
| `system_message` | 11 | 7 | — | avaliação de arquivo histórico, fora da carga |
| `system_notification` | 9.408 | 10 | `notificacao` | lacuna, fora da carga |

### curciol_log

| Tabela legada | Linhas | Colunas | Destino no Node | ETL ou tratamento |
|---|---|---|---|---|
| `system_access_log` | 8.199 | 11 | `log_acesso` | 09, retenção e IP mascarado |
| `system_access_notification_log` | 0 | 5 | — | log técnico vazio, formalizar exclusão |
| `system_change_log` | 1.078.709 | 19 | `auditoria` | 09, metadados e retenção |
| `system_request_log` | 0 | 18 | — | exclusão explícita no ETL |
| `system_sql_log` | 0 | 16 | — | exclusão explícita no ETL |

## Colunas legadas sem nome igual no destino principal

O quadro traz as colunas sem homônimo no destino principal das tabelas com de-para. As contagens entre parênteses medem valores presentes na origem e incluem zero quando o campo está vazio. Pertencem aqui campos renomeados, transformados, derivados, arquivados e removidos. A comparação nominal não determina perda de dado. Nos logs, a coluna é inventariada sem contagem de preenchimento.

| Origem | Destino principal | Colunas sem homônimo e preenchimento |
|---|---|---|
| `agenda` | `agenda` | `visualizacao_inicial` (9), `publica` (9), `fl_permite_choque_horario` (9), `data_criacao` (9), `criacao_user_id` (9), `data_modificacao` (9), `modificacao_user_id` (9) |
| `agenda_excecao` | `agenda_excecao` | `data_criacao` (2), `criacao_user_id` (2), `data_modificacao` (0), `modificacao_user_id` (0) |
| `agenda_profissional` | `agenda_profissional` | `fl_manipula_atendimento` (73) |
| `agendamento` | `agendamento` | `ativo` (1.751), `ano_inicial` (1.751), `mes_inicial` (1.751), `ano_mes_inicial` (1.751), `ano_final` (1.751), `mes_final` (1.751), `ano_mes_final` (1.751) |
| `agendamento_financeiro` | `agendamento_financeiro` | `data_criacao` (17), `criacao_user_id` (17) |
| `andamento` | `andamento` | `data_criacao` (12.212), `criacao_user_id` (12.211), `data_modificacao` (487), `modificacao_user_id` (487) |
| `anexo` | `anexo` | `arquivo` (5), `data_criacao` (5), `criacao_user_id` (5), `data_modificacao` (5), `modificacao_user_id` (0) |
| `apchat_contato_log` | `apchat_contato_log` | `data_criacao` (14.326) |
| `apchat_usuario` | `apchat_usuario` | `system_user_id` (19) |
| `apmail_sincronizacao` | `apmail_sincronizacao` | `id` (0) |
| `apmail_usuario` | `apmail_usuario` | `system_user_id` (19) |
| `area` | `area` | `data_criacao` (0), `criacao_user_id` (0), `data_modificacao` (0), `modificacao_user_id` (0) |
| `assunto` | `assunto` | `data_criacao` (18), `criacao_user_id` (18), `data_modificacao` (33), `modificacao_user_id` (33) |
| `atendimento` | `atendimento` | `ano_inicial` (1.194), `mes_inicial` (1.194), `ano_mes_inicial` (1.194), `mes_final` (1.047), `ano_final` (1.047), `ano_mes_final` (1.047), `data_criacao` (1.655), `criacao_user_id` (1.655), `data_modificacao` (1.622), `modificacao_user_id` (1.620) |
| `atendimento_historico` | `atendimento_historico` | `data_criacao` (951), `criacao_user_id` (951), `data_modificacao` (129), `modificacao_user_id` (129) |
| `atendimento_procedimento` | `atendimento_procedimento` | `parceiro_id` (1.382) |
| `banco` | `banco` | `data_criacao` (4), `criacao_user_id` (4), `data_modificacao` (3), `modificacao_user_id` (3) |
| `beneficiario_credito` | `beneficiario_credito` | `data_criacao` (4), `criacao_user_id` (0), `data_modificacao` (0), `modificacao_user_id` (0) |
| `bloqueio` | `bloqueio` | `horario_bloqueio_original` (0), `data_criacao` (164), `criacao_user_id` (164), `data_modificacao` (30), `modificacao_user_id` (30) |
| `categoria_conta` | `categoria_conta` | `data_criacao` (14), `criacao_user_id` (13), `data_modificacao` (11), `modificacao_user_id` (11) |
| `cidade` | `cidade` | `data_criacao` (0), `criacao_user_id` (0), `data_modificacao` (0), `modificacao_user_id` (0) |
| `classificacoes` | `classificacoes` | `data_criacao` (3), `criacao_user_id` (3), `data_modificacao` (1), `modificacao_user_id` (1) |
| `classificacoes_contraparte_dados` | `classificacoes_contraparte_dados` | `data_criacao` (4), `criacao_user_id` (4), `data_modificacao` (4), `modificacao_user_id` (4) |
| `comarca` | `comarca` | `data_criacao` (18), `criacao_user_id` (18), `data_modificacao` (1), `modificacao_user_id` (1) |
| `compromisso` | `compromisso` | `data_criacao` (598), `criacao_user_id` (598), `data_modificacao` (112), `modificacao_user_id` (112) |
| `config_busca_a_partir` | `config_busca_a_partir` | `data_criacao` (1), `criacao_user_id` (1), `data_modificacao` (0), `modificacao_user_id` (0) |
| `config_busca_prazo` | `config_busca_prazo` | `data_criacao` (4), `criacao_user_id` (4), `data_modificacao` (4), `modificacao_user_id` (4) |
| `conta` | `conta` | `mes` (1.257), `ano` (1.257), `ano_mes` (1.257), `data_criacao` (1.257), `criacao_user_id` (1.142), `data_modificacao` (1.100), `modificacao_user_id` (192) |
| `conta_caixa` | `conta_caixa` | `saldo_instantaneo` (5), `data_criacao` (5), `criacao_user_id` (5), `data_modificacao` (5), `modificacao_user_id` (5) |
| `contraparte` | `contraparte` | `data_criacao` (8.203), `criacao_user_id` (8.204), `data_modificacao` (4.137), `modificacao_user_id` (4.137) |
| `contrato` | `contrato` | `data_criacao` (16.504), `criacao_user_id` (16.470), `data_modificacao` (1.867), `modificacao_user_id` (1.905), `valor` (0), `quantidade_parcelas` (125) |
| `contrato_config` | `contrato_config` | `data_criacao` (1), `criacao_user_id` (1), `data_modificacao` (0), `modificacao_user_id` (0) |
| `contrato_documento` | `contrato_documento` | `data_criacao` (901), `criacao_user_id` (29), `data_modificacao` (0), `modificacao_user_id` (0), `filename` (900) |
| `contrato_pagamento_evento` | `contrato_pagamento_evento` | `data_criacao` (4), `criacao_user_id` (4), `data_modificacao` (2), `modificacao_user_id` (2) |
| `contrato_pagamento_indexador` | `contrato_pagamento_indexador` | `data_criacao` (3), `criacao_user_id` (3), `data_modificacao` (2), `modificacao_user_id` (2) |
| `contrato_pagamento_opcao` | `contrato_pagamento_opcao` | `data_criacao` (2), `criacao_user_id` (2), `data_modificacao` (7), `modificacao_user_id` (7) |
| `contrato_pagamento_parcela` | `contrato_pagamento_parcela` | `data_criacao` (2.022), `criacao_user_id` (2.022), `data_modificacao` (1.279), `modificacao_user_id` (1.279) |
| `contrato_processo` | `contrato_processo` | `data_criacao` (7.386), `criacao_user_id` (7.386), `data_modificacao` (4.652), `modificacao_user_id` (4.652) |
| `convidado` | `convidado` | `data_criacao` (26), `criacao_user_id` (0), `data_modificacao` (0), `modificacao_user_id` (0) |
| `convidado_compromisso` | `convidado_compromisso` | `data_criacao` (2), `criacao_user_id` (0), `data_modificacao` (0), `modificacao_user_id` (0) |
| `documento` | `documento` | `data_criacao` (22), `criacao_user_id` (22), `data_modificacao` (22), `modificacao_user_id` (1), `filename` (22) |
| `email_anexo` | `email_anexo` | `nome_original` (0), `caminho` (0), `tamanho` (0), `system_user_id` (0) |
| `email_assinatura` | `email_assinatura_versao` | `system_user_id` (0) |
| `email_config` | `escritorio_integracao` | `port` (1), `username` (1), `password` (1), `host` (1), `from_email` (1), `from_name` (1), `smtp_auth` (1), `assinatura_id` (0) |
| `envolvimento` | `envolvimento` | `data_criacao` (7), `criacao_user_id` (7), `data_modificacao` (1), `modificacao_user_id` (1) |
| `escritorio` | `escritorio` | `data_criacao` (0), `criacao_user_id` (0), `data_modificacao` (1), `modificacao_user_id` (1), `token_apchat` (1), `webhook_apchat_chave` (1), `token_apmail` (0) |
| `especialidade` | `especialidade` | `data_criacao` (0), `criacao_user_id` (0), `data_modificacao` (10), `modificacao_user_id` (10) |
| `estado` | `estado` | `data_criacao` (0), `criacao_user_id` (0), `data_modificacao` (0), `modificacao_user_id` (0) |
| `estado_agenda` | `estado_agenda` | `estado_inicial` (7), `estado_final` (7), `data_modificacao` (4), `modificacao_user_id` (4) |
| `estado_agendamento` | `estado_agendamento` | `system_users_id` (5.055) |
| `etapa_palavras_chaves` | `etapa_palavras_chaves` | `data_criacao` (14), `criacao_user_id` (14), `data_modificacao` (12), `modificacao_user_id` (12) |
| `extrato` | `extrato` | `data_criacao` (2.784), `criacao_user_id` (2.784), `data_modificacao` (300), `modificacao_user_id` (273), `mes` (1.860), `ano` (1.860), `ano_mes` (1.860) |
| `financeiro_configuracao` | `financeiro_configuracao` | `data_modificacao` (0), `modificacao_user_id` (0) |
| `foro` | `foro` | `data_criacao` (24), `criacao_user_id` (24), `data_modificacao` (0), `modificacao_user_id` (0) |
| `grupo` | `pessoa_papel_tipo` | `data_criacao` (1), `criacao_user_id` (1), `data_modificacao` (1), `modificacao_user_id` (1) |
| `jornal` | `jornal` | `data_criacao` (26), `criacao_user_id` (24), `data_modificacao` (0), `modificacao_user_id` (0) |
| `lancamento` | `lancamento` | `ano_pagamento` (1.827), `mes_pagamento` (1.827), `ano_mes_pagamento` (1.827), `ano_vencimento` (2.869), `mes_vencimento` (2.869), `ano_mes_vencimento` (2.869), `cancelado` (2.869) |
| `levantamento_conta_cliente` | `levantamento_conta_cliente` | `data_criacao` (49), `criacao_user_id` (49) |
| `levantamento_financeiro` | `levantamento_financeiro` | `data_criacao` (67), `criacao_user_id` (67) |
| `log_crontab` | `job_execucao` | `system_unit_id` (1.327), `classe` (1.327), `metodo` (1.327), `data_hora` (1.327), `observacao` (1.327) |
| `lote_pagamento` | `lote_pagamento` | `data_criacao` (40), `criacao_user_id` (40), `desfeito_user_id` (0) |
| `mensagem` | `mensagem` | `system_user_id` (1) |
| `mensagem_agendada` | `mensagem_agendada` | `system_user_id` (0) |
| `mensagem_agendada_anexo` | `mensagem_agendada_anexo` | `email_anexo_id` (0) |
| `mensagem_anexo` | `mensagem_anexo` | `email_anexo_id` (0) |
| `modelo_documento` | `modelo_documento` | `data_criacao` (33), `criacao_user_id` (33), `data_modificacao` (33), `modificacao_user_id` (24) |
| `modelo_documento_misto` | `modelo_documento_misto` | `filename` (3) |
| `modelo_documento_pf` | `modelo_documento_pf` | `filename` (33) |
| `modelo_documento_pfrep` | `modelo_documento_pfrep` | `filename` (3) |
| `modelo_documento_pj` | `modelo_documento_pj` | `filename` (3) |
| `orgao` | `orgao` | `data_criacao` (7), `criacao_user_id` (7), `data_modificacao` (0), `modificacao_user_id` (0) |
| `padrao_atendimento_documento` | `padrao_atendimento_documento` | `data_criacao` (0), `criacao_user_id` (0), `data_modificacao` (0), `modificacao_user_id` (0) |
| `parceiro` | `parceiro` | `data_criacao` (1), `criacao_user_id` (1), `data_modificacao` (0), `modificacao_user_id` (0) |
| `parceria_levantamento` | `parceria_levantamento` | `data_criacao` (14), `criacao_user_id` (6), `data_modificacao` (5), `modificacao_user_id` (5) |
| `parceria_levantamento_participante` | `parceria_levantamento_participante` | `recebe_diferenca` (52) |
| `pessoa` | `pessoa` | `aceita_receber_mensagen_whatsapp` (12.084), `system_users_id` (23), `assinatura` (0), `usuario` (9.332), `senha` (3.713), `foto` (7), `data_criacao` (12.084), `criacao_user_id` (12.071), `data_modificacao` (3.177), `modificacao_user_id` (3.182), `chave_aasp` (10) |
| `pessoa_contato` | `pessoa_contato` | `created_at` (1.437), `updated_at` (6.899) |
| `pessoa_representantes_legais` | `pessoa_representantes_legais` | `created_at` (37) |
| `preferencia_sistema` | `preferencia_sistema` | `system_users_id` (24), `data_criacao` (10), `criacao_user_id` (10), `data_modificacao` (2), `modificacao_user_id` (2) |
| `procedimento` | `procedimento` | `data_criacao` (1), `criacao_user_id` (1), `data_modificacao` (1), `modificacao_user_id` (1) |
| `processo` | `processo` | `data_criacao` (10.362), `criacao_user_id` (10.360), `data_modificacao` (6.626), `modificacao_user_id` (6.626) |
| `publicacao` | `publicacao` | `numero_unico_processo` (137.859), `data_criacao` (137.931), `criacao_user_id` (134.767), `data_modificacao` (86.497), `modificacao_user_id` (84.685) |
| `publicacao_etapa` | `publicacao_etapa` | `data_criacao` (14), `criacao_user_id` (14), `data_modificacao` (13), `modificacao_user_id` (13) |
| `publicacao_movimentacao` | `publicacao_movimentacao` | `data_criacao` (282.437), `criacao_user_id` (279.273) |
| `publicacao_sugestao_prazo` | `publicacao_sugestao_prazo` | `data_criacao` (12.308), `criacao_user_id` (10.999), `data_modificacao` (0), `modificacao_user_id` (0) |
| `repasse_colaborador` | `repasse_colaborador` | `data_criacao` (594), `criacao_user_id` (594) |
| `requisicao_pagamento` | `requisicao_pagamento` | `data_criacao` (409), `criacao_user_id` (409), `data_modificacao` (2), `modificacao_user_id` (2) |
| `requisicao_pagamento_cliente` | `requisicao_pagamento_cliente` | `data_criacao` (942), `criacao_user_id` (942), `data_modificacao` (901), `modificacao_user_id` (901) |
| `requisicao_pagamento_etapa2` | `requisicao_pagamento_etapa2` | `protocolo_depre_entidade_devedora` (20), `numero_depre_entidade_devedora` (393) |
| `status_processual` | `status_processual` | `data_criacao` (6), `criacao_user_id` (6), `data_modificacao` (5), `modificacao_user_id` (5) |
| `status_requisicao_pagamento` | `status_requisicao_pagamento` | `data_criacao` (10), `criacao_user_id` (10), `data_modificacao` (6), `modificacao_user_id` (6) |
| `system_access_log` | `log_acesso` | `sessionid`, `login`, `login_time`, `login_year`, `login_month`, `login_day`, `logout_time`, `impersonated`, `access_ip`, `impersonated_by` |
| `system_change_log` | `auditoria` | `logdate`, `login`, `tablename`, `primarykey`, `pkvalue`, `operation`, `columnname`, `oldvalue`, `newvalue`, `access_ip`, `transaction_id`, `log_trace`, `session_id`, `class_name`, `php_sapi`, `log_year`, `log_month`, `log_day` |
| `system_group` | `grupo` | `name` (13), `uuid` (11) |
| `system_group_program` | `grupo_programa` | `id` (618), `system_group_id` (618), `system_program_id` (618), `actions` (13) |
| `system_program` | `programa` | `name` (313), `controller` (313), `actions` (0) |
| `system_unit` | `escritorio` | `name` (1), `connection_name` (1) |
| `system_user_group` | `usuario_grupo` | `id` (152), `system_user_id` (152), `system_group_id` (152) |
| `system_user_program` | `usuario_programa` | `id` (2.810), `system_user_id` (2.810), `system_program_id` (2.810) |
| `system_user_unit` | `usuario_escritorio` | `id` (20), `system_user_id` (20), `system_unit_id` (20) |
| `system_users` | `usuario` | `name` (25), `password` (25), `frontpage_id` (1), `system_unit_id` (21), `active` (25), `accepted_term_policy` (3), `accepted_term_policy_at` (0), `two_factor_enabled` (25), `two_factor_type` (0), `two_factor_secret` (0) |
| `tarefa` | `tarefa` | `data_criacao` (9.160), `criacao_user_id` (9.160), `data_modificacao` (8.943), `modificacao_user_id` (8.943) |
| `tarefa_comentario` | `tarefa_comentario` | `data_criacao` (12), `criacao_user_id` (12), `data_modificacao` (0), `modificacao_user_id` (0) |
| `tarefa_configuracao` | `tarefa_configuracao` | `status_inicial_id` (1), `status_final_id` (1), `data_modificacao` (1), `modificacao_user_id` (1), `status_cancelado_id` (1) |
| `tarefa_horas_trabalhadas` | `tarefa_horas_trabalhadas` | `data_criacao` (0), `criacao_user_id` (0) |
| `tarefa_movimentacao` | `tarefa_movimentacao` | `data_criacao` (9.486), `criacao_user_id` (9.486), `data_modificacao` (0), `modificacao_user_id` (0) |
| `tarefa_status` | `tarefa_status` | `data_criacao` (0), `criacao_user_id` (0), `data_modificacao` (4), `modificacao_user_id` (4), `inicio` (3) |
| `tarefa_usuario_master` | `tarefa_usuario_master` | `data_criacao` (10), `criacao_user_id` (10), `data_modificacao` (10), `modificacao_user_id` (10) |
| `tarefa_vinculo` | `tarefa_vinculo` | `data_criacao` (78), `criacao_user_id` (78), `data_modificacao` (0), `modificacao_user_id` (0) |
| `template_escritorio` | `template_escritorio` | `data_criacao` (4), `criacao_user_id` (0), `data_modificacao` (3), `modificacao_user_id` (0) |
| `template_escritorio_anexo` | `template_escritorio_anexo` | `email_anexo_id` (0) |
| `tipo_andamento` | `tipo_andamento` | `data_criacao` (3), `criacao_user_id` (3), `data_modificacao` (0), `modificacao_user_id` (0) |
| `tipo_compromisso` | `tipo_compromisso` | `data_criacao` (0), `criacao_user_id` (0), `data_modificacao` (0), `modificacao_user_id` (0) |
| `tipo_conta` | `tipo_conta` | `data_criacao` (0), `criacao_user_id` (0), `data_modificacao` (0), `modificacao_user_id` (0) |
| `tipo_documento_financeiro` | `tipo_documento_financeiro` | `data_criacao` (7), `criacao_user_id` (6), `data_modificacao` (0), `modificacao_user_id` (0) |
| `tipo_modelo_documento` | `tipo_modelo_documento` | `data_criacao` (7), `criacao_user_id` (7), `data_modificacao` (2), `modificacao_user_id` (2) |
| `tipo_pagamento` | `tipo_pagamento` | `data_criacao` (1), `criacao_user_id` (1), `data_modificacao` (5), `modificacao_user_id` (5) |
| `tipo_prazo` | `tipo_prazo` | `data_criacao` (0), `criacao_user_id` (0), `data_modificacao` (0), `modificacao_user_id` (0) |
| `tipo_profissional` | `tipo_profissional` | `data_criacao` (2), `criacao_user_id` (0), `data_modificacao` (2), `modificacao_user_id` (0) |
| `tipos_requisicao_pagamento` | `tipos_requisicao_pagamento` | `data_criacao` (3), `criacao_user_id` (0), `data_modificacao` (0), `modificacao_user_id` (0) |
| `tribunal` | `tribunal` | `data_criacao` (6), `criacao_user_id` (6), `data_modificacao` (3), `modificacao_user_id` (3) |
| `unidade_indexador` | `unidade_indexador` | `criacao_user_id` (0), `data_criacao` (0), `data_modificacao` (0), `modificacao_user_id` (0) |
| `vara` | `vara` | `data_criacao` (40), `criacao_user_id` (40), `data_modificacao` (0), `modificacao_user_id` (0) |

## Tabelas do Curciol Node

Todas as 195 tabelas presentes no snapshot Drizzle. A coluna de escritório indica presença física de `escritorio_id`. Tabelas de identidade, catálogo, preferências ou associação podem usar outro identificador de escopo. O total de índices exclui os implícitos de PK e UNIQUE.

| Tabela | Escritório | Colunas | FKs | Índices explícitos |
|---|---|---|---|---|
| `agenda` | `escritorio_id` | 19 | 3 | 2 |
| `agenda_excecao` | `escritorio_id` | 11 | 2 | 1 |
| `agenda_profissional` | `escritorio_id` | 5 | 3 | 1 |
| `agendamento` | `escritorio_id` | 18 | 7 | 6 |
| `agendamento_financeiro` | `escritorio_id` | 14 | 6 | 6 |
| `agendamento_historico` | `escritorio_id` | 15 | 4 | 3 |
| `agendamento_procedimento` | `escritorio_id` | 12 | 4 | 3 |
| `agendamento_procedimento_historico` | `escritorio_id` | 9 | 3 | 2 |
| `andamento` | `escritorio_id` | 13 | 4 | 3 |
| `anexo` | `escritorio_id` | 9 | 3 | 2 |
| `apchat_contato_ignorado` | `escritorio_id` | 10 | 2 | 1 |
| `apchat_contato_log` | `escritorio_id` | 16 | 3 | 2 |
| `apchat_fila` | `escritorio_id` | 16 | 2 | 3 |
| `apchat_usuario` | `escritorio_id` | 11 | 2 | 2 |
| `apchat_webhook_evento` | `escritorio_id` | 12 | 1 | 2 |
| `apmail_consulta` | `escritorio_id` | 11 | 2 | 2 |
| `apmail_conversa` | `escritorio_id` | 17 | 1 | 1 |
| `apmail_conversa_email` | `escritorio_id` | 7 | 2 | 1 |
| `apmail_mensagem` | `escritorio_id` | 23 | 2 | 1 |
| `apmail_sincronizacao` | `escritorio_id` | 10 | 1 | 0 |
| `apmail_usuario` | `escritorio_id` | 13 | 2 | 0 |
| `area` | `escritorio_id` | 8 | 1 | 0 |
| `arquivo` | `escritorio_id` | 11 | 1 | 1 |
| `assunto` | `escritorio_id` | 10 | 2 | 1 |
| `atendimento` | `escritorio_id` | 17 | 6 | 6 |
| `atendimento_contrato` | `escritorio_id` | 8 | 3 | 1 |
| `atendimento_ficha_historica` | `escritorio_id` | 13 | 4 | 3 |
| `atendimento_historico` | `escritorio_id` | 9 | 2 | 1 |
| `atendimento_procedimento` | `escritorio_id` | 11 | 3 | 2 |
| `atendimento_procedimento_historico` | `escritorio_id` | 9 | 3 | 2 |
| `auditoria` | `escritorio_id` | 10 | 2 | 4 |
| `banco` | — | 8 | 0 | 0 |
| `beneficiario_credito` | `escritorio_id` | 10 | 1 | 0 |
| `bloqueio` | `escritorio_id` | 11 | 2 | 1 |
| `bloqueio_historico` | `escritorio_id` | 10 | 2 | 1 |
| `categoria_conta` | `escritorio_id` | 10 | 2 | 2 |
| `cep_cache` | — | 8 | 1 | 1 |
| `cidade` | — | 9 | 1 | 1 |
| `classificacoes` | `escritorio_id` | 9 | 1 | 0 |
| `classificacoes_cliente` | `escritorio_id` | 4 | 3 | 1 |
| `classificacoes_contraparte` | `escritorio_id` | 5 | 4 | 2 |
| `classificacoes_contraparte_dados` | `escritorio_id` | 8 | 1 | 0 |
| `clones` | `escritorio_id` | 7 | 1 | 0 |
| `comarca` | — | 7 | 0 | 0 |
| `compromisso` | `escritorio_id` | 12 | 3 | 2 |
| `compromisso_historico` | `escritorio_id` | 12 | 3 | 2 |
| `config_busca_a_partir` | `escritorio_id` | 9 | 1 | 0 |
| `config_busca_prazo` | `escritorio_id` | 12 | 3 | 3 |
| `config_busca_prazo_texto` | `escritorio_id` | 8 | 2 | 1 |
| `conta` | `escritorio_id` | 31 | 13 | 13 |
| `conta_caixa` | `escritorio_id` | 20 | 3 | 3 |
| `conta_profissional` | `escritorio_id` | 11 | 3 | 2 |
| `contraparte` | `escritorio_id` | 8 | 3 | 1 |
| `contrato` | `escritorio_id` | 13 | 6 | 6 |
| `contrato_config` | `escritorio_id` | 8 | 2 | 1 |
| `contrato_documento` | `escritorio_id` | 15 | 5 | 4 |
| `contrato_pagamento_evento` | `escritorio_id` | 8 | 1 | 1 |
| `contrato_pagamento_indexador` | `escritorio_id` | 8 | 1 | 1 |
| `contrato_pagamento_opcao` | `escritorio_id` | 14 | 1 | 1 |
| `contrato_pagamento_parcela` | `escritorio_id` | 19 | 7 | 6 |
| `contrato_pessoa` | `escritorio_id` | 9 | 3 | 2 |
| `contrato_processo` | `escritorio_id` | 8 | 3 | 1 |
| `contrato_repasse` | `escritorio_id` | 9 | 3 | 1 |
| `contrato_representante` | `escritorio_id` | 8 | 3 | 1 |
| `contrato_status` | `escritorio_id` | 10 | 1 | 1 |
| `conversao_documento` | `escritorio_id` | 10 | 2 | 3 |
| `convidado` | `escritorio_id` | 4 | 3 | 1 |
| `convidado_compromisso` | `escritorio_id` | 4 | 3 | 1 |
| `documento` | `escritorio_id` | 18 | 6 | 6 |
| `documento_base_contrato` | `escritorio_id` | 8 | 3 | 1 |
| `email_anexo` | `escritorio_id` | 7 | 2 | 0 |
| `email_assinatura` | `escritorio_id` | 8 | 1 | 0 |
| `email_assinatura_versao` | `escritorio_id` | 12 | 3 | 2 |
| `email_envio` | `escritorio_id` | 11 | 2 | 0 |
| `envolvimento` | `escritorio_id` | 9 | 2 | 1 |
| `escritorio` | — | 28 | 1 | 3 |
| `escritorio_integracao` | `escritorio_id` | 9 | 1 | 0 |
| `escritorio_parceiro` | `escritorio_id` | 3 | 2 | 0 |
| `especialidade` | `escritorio_id` | 8 | 1 | 0 |
| `estado` | — | 10 | 0 | 1 |
| `estado_agenda` | `escritorio_id` | 12 | 1 | 0 |
| `estado_agendamento` | `escritorio_id` | 8 | 4 | 3 |
| `estado_civil` | — | 2 | 0 | 0 |
| `etapa_palavras_chaves` | `escritorio_id` | 8 | 2 | 1 |
| `extrato` | `escritorio_id` | 26 | 9 | 12 |
| `financeiro_configuracao` | `escritorio_id` | 11 | 3 | 2 |
| `foro` | — | 7 | 0 | 0 |
| `grupo` | — | 4 | 0 | 0 |
| `grupo_programa` | — | 3 | 2 | 1 |
| `job_execucao` | `escritorio_id` | 7 | 1 | 2 |
| `jornal` | `escritorio_id` | 8 | 1 | 1 |
| `lancamento` | `escritorio_id` | 25 | 6 | 6 |
| `lancamento_profissional` | `escritorio_id` | 10 | 3 | 2 |
| `lancamento_profissional_ajuste` | `escritorio_id` | 12 | 3 | 2 |
| `levantamento_conta_cliente` | `escritorio_id` | 15 | 6 | 5 |
| `levantamento_financeiro` | `escritorio_id` | 43 | 14 | 12 |
| `levantamento_financeiro_repasse` | `escritorio_id` | 12 | 3 | 2 |
| `limite_apchat_webhook` | — | 3 | 0 | 1 |
| `limite_link_agendamento` | — | 3 | 0 | 1 |
| `log_acesso` | `escritorio_id` | 7 | 2 | 2 |
| `login_tentativa` | — | 5 | 0 | 2 |
| `lote_pagamento` | `escritorio_id` | 21 | 5 | 5 |
| `lote_pagamento_item` | `escritorio_id` | 10 | 4 | 2 |
| `lote_pagamento_item_historico` | `escritorio_id` | 10 | 2 | 1 |
| `mensagem` | `escritorio_id` | 24 | 5 | 7 |
| `mensagem_acao` | `escritorio_id` | 9 | 2 | 1 |
| `mensagem_agendada` | `escritorio_id` | 20 | 6 | 6 |
| `mensagem_agendada_anexo` | `escritorio_id` | 8 | 3 | 1 |
| `mensagem_anexo` | `escritorio_id` | 8 | 3 | 1 |
| `mensagem_saida` | `escritorio_id` | 17 | 1 | 2 |
| `modelo_doc_aplicacao` | `escritorio_id` | 8 | 3 | 1 |
| `modelo_doc_tipo_aplicacao` | `escritorio_id` | 8 | 1 | 0 |
| `modelo_documento` | `escritorio_id` | 11 | 2 | 2 |
| `modelo_documento_misto` | `escritorio_id` | 27 | 3 | 1 |
| `modelo_documento_pf` | `escritorio_id` | 17 | 3 | 1 |
| `modelo_documento_pfrep` | `escritorio_id` | 24 | 3 | 1 |
| `modelo_documento_pj` | `escritorio_id` | 20 | 3 | 1 |
| `nacionalidade` | — | 2 | 0 | 0 |
| `notificacao` | `escritorio_id` | 12 | 2 | 2 |
| `orgao` | — | 7 | 0 | 0 |
| `padrao_atend_modelo_doc` | `escritorio_id` | 8 | 3 | 1 |
| `padrao_atendimento_documento` | `escritorio_id` | 8 | 1 | 1 |
| `parceiro` | `escritorio_id` | 10 | 2 | 1 |
| `parceria_levantamento` | `escritorio_id` | 12 | 1 | 1 |
| `parceria_levantamento_participante` | `escritorio_id` | 15 | 3 | 3 |
| `pessoa` | `escritorio_id` | 35 | 9 | 13 |
| `pessoa_contato` | `escritorio_id` | 14 | 3 | 5 |
| `pessoa_endereco` | `escritorio_id` | 14 | 3 | 2 |
| `pessoa_especialidade` | `escritorio_id` | 4 | 3 | 1 |
| `pessoa_grupo` | `escritorio_id` | 5 | 3 | 1 |
| `pessoa_papel_tipo` | `escritorio_id` | 9 | 1 | 0 |
| `pessoa_representantes_legais` | `escritorio_id` | 10 | 3 | 1 |
| `portal_acesso` | `escritorio_id` | 12 | 2 | 1 |
| `preferencia_lista` | — | 3 | 1 | 0 |
| `preferencia_sistema` | `escritorio_id` | 9 | 2 | 0 |
| `procedimento` | `escritorio_id` | 11 | 1 | 0 |
| `procedimento_preco` | `escritorio_id` | 9 | 3 | 2 |
| `processo` | `escritorio_id` | 28 | 13 | 14 |
| `processo_publicacoes` | `escritorio_id` | 12 | 5 | 2 |
| `processo_publicacoes_historico` | `escritorio_id` | 12 | 5 | 4 |
| `processo_vinculo` | `escritorio_id` | 8 | 3 | 1 |
| `processo_vinculo_historico` | `escritorio_id` | 8 | 3 | 2 |
| `programa` | — | 5 | 0 | 0 |
| `publicacao` | `escritorio_id` | 24 | 4 | 7 |
| `publicacao_etapa` | `escritorio_id` | 19 | 1 | 5 |
| `publicacao_movimentacao` | `escritorio_id` | 10 | 3 | 3 |
| `publicacao_profissional` | `escritorio_id` | 9 | 3 | 1 |
| `publicacao_sugestao_prazo` | `escritorio_id` | 10 | 3 | 2 |
| `repasse_colaborador` | `escritorio_id` | 17 | 7 | 6 |
| `requisicao_pagamento` | `escritorio_id` | 9 | 3 | 3 |
| `requisicao_pagamento_cliente` | `escritorio_id` | 16 | 6 | 4 |
| `requisicao_pagamento_etapa2` | `escritorio_id` | 12 | 3 | 1 |
| `requisicao_pagamento_etapa3` | `escritorio_id` | 21 | 3 | 1 |
| `sessao` | `escritorio_id` | 13 | 5 | 5 |
| `sexo` | — | 2 | 0 | 0 |
| `situacao_profissional` | `escritorio_id` | 3 | 1 | 0 |
| `status_contrato_pagamento` | `escritorio_id` | 9 | 1 | 0 |
| `status_processual` | `escritorio_id` | 9 | 2 | 1 |
| `status_requisicao_pagamento` | `escritorio_id` | 10 | 1 | 0 |
| `tarefa` | `escritorio_id` | 20 | 6 | 8 |
| `tarefa_cliente` | `escritorio_id` | 8 | 3 | 1 |
| `tarefa_comentario` | `escritorio_id` | 8 | 2 | 1 |
| `tarefa_configuracao` | `escritorio_id` | 8 | 1 | 0 |
| `tarefa_horas_trabalhadas` | `escritorio_id` | 10 | 2 | 1 |
| `tarefa_movimentacao` | `escritorio_id` | 9 | 2 | 1 |
| `tarefa_status` | `escritorio_id` | 12 | 1 | 3 |
| `tarefa_usuario_master` | `escritorio_id` | 8 | 3 | 1 |
| `tarefa_vinculo` | `escritorio_id` | 8 | 3 | 1 |
| `template_acao` | `escritorio_id` | 9 | 2 | 1 |
| `template_escritorio` | `escritorio_id` | 40 | 5 | 6 |
| `template_escritorio_anexo` | `escritorio_id` | 9 | 3 | 1 |
| `tipo_andamento` | `escritorio_id` | 8 | 1 | 0 |
| `tipo_atendimento` | — | 3 | 0 | 0 |
| `tipo_compromisso` | `escritorio_id` | 8 | 1 | 0 |
| `tipo_conta` | `escritorio_id` | 9 | 1 | 0 |
| `tipo_conta_caixa` | `escritorio_id` | 9 | 1 | 0 |
| `tipo_doc_financeiro_padrao` | `escritorio_id` | 9 | 1 | 0 |
| `tipo_documento_financeiro` | `escritorio_id` | 13 | 3 | 2 |
| `tipo_extrato` | `escritorio_id` | 9 | 1 | 0 |
| `tipo_modelo_documento` | `escritorio_id` | 8 | 1 | 1 |
| `tipo_pagamento` | `escritorio_id` | 10 | 1 | 0 |
| `tipo_pessoa` | `escritorio_id` | 4 | 1 | 0 |
| `tipo_prazo` | `escritorio_id` | 9 | 1 | 0 |
| `tipo_processo` | `escritorio_id` | 9 | 1 | 0 |
| `tipo_profissional` | `escritorio_id` | 9 | 1 | 0 |
| `tipos_requisicao_pagamento` | `escritorio_id` | 10 | 1 | 0 |
| `token_uso_unico` | — | 7 | 2 | 2 |
| `tribunal` | — | 7 | 0 | 0 |
| `unidade_indexador` | `escritorio_id` | 10 | 1 | 1 |
| `usuario` | — | 17 | 1 | 3 |
| `usuario_escritorio` | `escritorio_id` | 3 | 2 | 2 |
| `usuario_grupo` | — | 2 | 2 | 1 |
| `usuario_programa` | — | 3 | 2 | 1 |
| `vara` | — | 7 | 0 | 0 |
| `whatsapp_config` | `escritorio_id` | 8 | 1 | 0 |

## Chaves estrangeiras declaradas no legado

Os valores presentes foram confrontados com as chaves referenciadas dentro de cada backup. Não apareceram órfãos nas 429 relações declaradas. Vínculos lógicos entre bancos e colunas sem FK, como os itens de lote, exigem conferência própria.

### curciol

| Origem e colunas | Destino e colunas | Nome | Opções no dump |
|---|---|---|---|
| `agenda_excecao(agenda_id)` | `agenda(id)` | `agenda_excecao_agenda_id_fkey` | ON DELETE CASCADE |
| `agenda_profissional(profissional_id)` | `pessoa(id)` | `fk_agenda_profissional_1` | — |
| `agenda_profissional(agenda_id)` | `agenda(id)` | `fk_agenda_profissional_2` | — |
| `agenda(escritorio_id)` | `escritorio(id)` | `fk_agenda_1` | — |
| `agenda(profissional_id)` | `pessoa(id)` | `fk_agenda_2` | — |
| `agenda(procedimento_id)` | `procedimento(id)` | `fk_agenda_3` | — |
| `agenda(criacao_user_id)` | `system_users(id)` | `fk_agenda_4` | — |
| `agenda(modificacao_user_id)` | `system_users(id)` | `fk_agenda_5` | — |
| `agendamento_financeiro(agendamento_id)` | `agendamento(id)` | `agendamento_financeiro_agendamento_id_fkey` | — |
| `agendamento_financeiro(conta_caixa_id)` | `conta_caixa(id)` | `agendamento_financeiro_conta_caixa_id_fkey` | — |
| `agendamento_financeiro(conta_receber_id)` | `conta(id)` | `agendamento_financeiro_conta_receber_id_fkey` | — |
| `agendamento_financeiro(lancamento_id)` | `lancamento(id)` | `agendamento_financeiro_lancamento_id_fkey` | — |
| `agendamento_financeiro(parceria_levantamento_id)` | `parceria_levantamento(id)` | `agendamento_financeiro_parceria_levantamento_id_fkey` | — |
| `agendamento_procedimento(agendamento_id)` | `agendamento(id)` | `fk_agendamento_procedimento_1` | — |
| `agendamento_procedimento(procedimento_id)` | `procedimento(id)` | `fk_agendamento_procedimento_2` | — |
| `agendamento_procedimento(parceiro_id)` | `parceiro(id)` | `fk_agendamento_procedimento_3` | — |
| `agendamento(cliente_id)` | `pessoa(id)` | `fk_agendamento_1` | — |
| `agendamento(estado_agenda_id)` | `estado_agenda(id)` | `fk_agendamento_2` | — |
| `agendamento(agenda_id)` | `agenda(id)` | `fk_agendamento_3` | — |
| `agendamento(especialidade_id)` | `especialidade(id)` | `fk_agendamento_4` | — |
| `agendamento(parceria_levantamento_id)` | `parceria_levantamento(id)` | `fk_agendamento_parceria` | — |
| `andamento(criacao_user_id)` | `system_users(id)` | `fk_andamento_1_2` | — |
| `andamento(modificacao_user_id)` | `system_users(id)` | `fk_andamento_2_3` | — |
| `andamento(processo_id)` | `processo(id)` | `fk_andamento_3_4` | — |
| `andamento(tipo_andamento_id)` | `tipo_andamento(id)` | `fk_andamento_4_1` | — |
| `andamento(publicacao_etapa_id)` | `publicacao_etapa(id)` | `fk_andamento_5_1` | — |
| `anexo(atendimento_id)` | `atendimento(id)` | `fk_anexo_1` | — |
| `anexo(criacao_user_id)` | `system_users(id)` | `fk_anexo_2` | — |
| `anexo(modificacao_user_id)` | `system_users(id)` | `fk_anexo_3` | — |
| `apchat_contato_log(pessoa_id)` | `pessoa(id)` | `apchat_contato_log_pessoa_id_fkey` | ON DELETE CASCADE |
| `apchat_fila(pessoa_id)` | `pessoa(id)` | `apchat_fila_pessoa_id_fkey` | ON DELETE SET NULL |
| `apmail_conversa_email(conversa_id)` | `apmail_conversa(id)` | `apmail_conversa_email_conversa_id_fkey` | ON DELETE CASCADE |
| `apmail_mensagem(conversa_id)` | `apmail_conversa(id)` | `apmail_mensagem_conversa_id_fkey` | ON DELETE CASCADE |
| `area(criacao_user_id)` | `system_users(id)` | `fk_tipo_contrato_1_53814656486e5de481_1` | — |
| `area(modificacao_user_id)` | `system_users(id)` | `fk_tipo_contrato_2_53814656486e5de481_2` | — |
| `assunto(area_id)` | `area(id)` | `assunto_area_processo_id_fkey` | — |
| `assunto(area_id)` | `area(id)` | `fk_assunto_processo_1_1` | — |
| `assunto(criacao_user_id)` | `system_users(id)` | `fk_assunto_processo_2_2` | — |
| `atendimento_contrato(atendimento_id)` | `atendimento(id)` | `fk_atendimento_contrato_1` | — |
| `atendimento_contrato(contrato_id)` | `contrato(id)` | `fk_atendimento_contrato_2` | — |
| `atendimento_historico(atendimento_id)` | `atendimento(id)` | `fk_atendimento_historico_1` | — |
| `atendimento_historico(criacao_user_id)` | `system_users(id)` | `fk_atendimento_historico_2_1` | — |
| `atendimento_historico(modificacao_user_id)` | `system_users(id)` | `fk_atendimento_historico_3_1` | — |
| `atendimento_material(material_id)` | `material(id)` | `fk_atendimento_material_1` | — |
| `atendimento_material(atendimento_id)` | `atendimento(id)` | `fk_atendimento_material_2` | — |
| `atendimento_procedimento(atendimento_id)` | `atendimento(id)` | `fk_atendimento_procedimento_1` | — |
| `atendimento_procedimento(procedimento_id)` | `procedimento(id)` | `fk_atendimento_procedimento_2` | — |
| `atendimento_procedimento(parceiro_id)` | `parceiro(id)` | `fk_atendimento_procedimento_3` | — |
| `atendimento(agendamento_id)` | `agendamento(id)` | `fk_atendimento_1` | — |
| `atendimento(cliente_id)` | `pessoa(id)` | `fk_atendimento_2` | — |
| `atendimento(profissional_id)` | `pessoa(id)` | `fk_atendimento_3` | — |
| `atendimento(criacao_user_id)` | `system_users(id)` | `fk_atendimento_4` | — |
| `atendimento(modificacao_user_id)` | `system_users(id)` | `fk_atendimento_5` | — |
| `atendimento(tipo_atendimento_id)` | `tipo_atendimento(id)` | `fk_atendimento_7` | — |
| `banco(criacao_user_id)` | `system_users(id)` | `fk_banco_1_1` | — |
| `banco(modificacao_user_id)` | `system_users(id)` | `fk_banco_2_2` | — |
| `bloqueio(agenda_id)` | `agenda(id)` | `fk_bloqueio_1` | — |
| `bloqueio(criacao_user_id)` | `system_users(id)` | `fk_bloqueio_2` | — |
| `bloqueio(modificacao_user_id)` | `system_users(id)` | `fk_bloqueio_3` | — |
| `categoria_conta(tipo_conta_id)` | `tipo_conta(id)` | `fk_categoria_conta_1` | — |
| `categoria_conta(criacao_user_id)` | `system_users(id)` | `fk_categoria_conta_2` | — |
| `categoria_conta(modificacao_user_id)` | `system_users(id)` | `fk_categoria_conta_3` | — |
| `cidade(estado_id)` | `estado(id)` | `fk_cidade_1` | — |
| `cidade(criacao_user_id)` | `system_users(id)` | `fk_cidade_2` | — |
| `cidade(modificacao_user_id)` | `system_users(id)` | `fk_cidade_3` | — |
| `classificacoes_cliente(pessoa_id)` | `pessoa(id)` | `fk_classificacoes_cliente_1` | — |
| `classificacoes_cliente(classificacoes_id)` | `classificacoes(id)` | `fk_classificacoes_cliente_2` | — |
| `classificacoes_contraparte_dados(criacao_user_id)` | `system_users(id)` | `fk_classificacoes_contraparte_dados_criacao_user_id` | — |
| `classificacoes_contraparte_dados(modificacao_user_id)` | `system_users(id)` | `fk_classificacoes_contraparte_dados_modificacao_user_id` | — |
| `classificacoes_contraparte(contraparte_id)` | `contraparte(id)` | `fk_classificacoes_contraparte_1_1` | — |
| `classificacoes_contraparte(pessoa_id)` | `pessoa(id)` | `fk_classificacoes_contraparte_3_2` | — |
| `classificacoes_contraparte(classificacoes_contraparte_dados_id)` | `classificacoes_contraparte_dados(id)` | `fk_classificacoes_contraparte_3_3` | — |
| `classificacoes(criacao_user_id)` | `system_users(id)` | `fk_classificacoes_1` | — |
| `classificacoes(modificacao_user_id)` | `system_users(id)` | `fk_classificacoes_3` | — |
| `comarca(criacao_user_id)` | `system_users(id)` | `fk_comarca_1_1` | — |
| `comarca(modificacao_user_id)` | `system_users(id)` | `fk_comarca_2_2` | — |
| `compromisso(agenda_id)` | `agenda(id)` | `fk_bloqueio_1_b64b15067e0267` | — |
| `compromisso(criacao_user_id)` | `system_users(id)` | `fk_bloqueio_2_b64b15067e0267` | — |
| `compromisso(modificacao_user_id)` | `system_users(id)` | `fk_bloqueio_3_b64b15067e0267` | — |
| `compromisso(tipo_compromisso_id)` | `tipo_compromisso(id)` | `fk_compromisso_4` | — |
| `config_busca_a_partir(criacao_user_id)` | `system_users(id)` | `fk_config_busca_a_partir_1_1` | — |
| `config_busca_a_partir(modificacao_user_id)` | `system_users(id)` | `fk_config_busca_a_partir_2_2` | — |
| `config_busca_prazo_texto(config_busca_prazo_id)` | `config_busca_prazo(id)` | `fk_config_busca_prazo_texto_1_1` | — |
| `config_busca_prazo(config_busca_a_partir_id)` | `config_busca_a_partir(id)` | `fk_config_busca_prazo_4_4` | — |
| `config_busca_prazo(criacao_user_id)` | `system_users(id)` | `fk_config_ia_busca_prazo_1_1` | — |
| `config_busca_prazo(modificacao_user_id)` | `system_users(id)` | `fk_config_ia_busca_prazo_2_2` | — |
| `config_busca_prazo(tipo_prazo_id)` | `tipo_prazo(id)` | `fk_config_ia_busca_prazo_3_3` | — |
| `conta_caixa(criacao_user_id)` | `system_users(id)` | `fk_conta_caixa_1_1` | — |
| `conta_caixa(modificacao_user_id)` | `system_users(id)` | `fk_conta_caixa_2_2` | — |
| `conta_caixa(tipo_conta_caixa_id)` | `tipo_conta_caixa(id)` | `fk_conta_caixa_3_3` | — |
| `conta_caixa(banco_id)` | `banco(id)` | `fk_conta_caixa_4_4` | — |
| `conta_profissional(conta_id)` | `conta(id)` | `fk_conta_profissional_1_1` | — |
| `conta_profissional(pessoa_id)` | `pessoa(id)` | `fk_conta_profissional_2_2` | — |
| `conta(conta_caixa_id)` | `conta_caixa(id)` | `conta_conta_caixa_id_fkey` | — |
| `conta(requisicao_pagamento_id)` | `requisicao_pagamento(id)` | `conta_requisicao_pagamento_id_fkey` | — |
| `conta(categoria_conta_id)` | `categoria_conta(id)` | `fk_conta_1` | — |
| `conta(contrato_id)` | `contrato(id)` | `fk_conta_10` | — |
| `conta(processo_id)` | `processo(id)` | `fk_conta_11_1` | — |
| `conta(tipo_conta_id)` | `tipo_conta(id)` | `fk_conta_2` | — |
| `conta(pessoa_id)` | `pessoa(id)` | `fk_conta_3` | — |
| `conta(atendimento_id)` | `atendimento(id)` | `fk_conta_4` | — |
| `conta(escritorio_id)` | `escritorio(id)` | `fk_conta_5` | — |
| `conta(criacao_user_id)` | `system_users(id)` | `fk_conta_6` | — |
| `conta(modificacao_user_id)` | `system_users(id)` | `fk_conta_7` | — |
| `conta(profissional_id)` | `pessoa(id)` | `fk_conta_8` | — |
| `conta(tipo_documento_financeiro_id)` | `tipo_documento_financeiro(id)` | `fk_conta_9` | — |
| `conta(agendamento_id)` | `agendamento(id)` | `fk_conta_agendamento` | — |
| `contraparte(criacao_user_id)` | `system_users(id)` | `fk_contraparte_1_1` | — |
| `contraparte(modificacao_user_id)` | `system_users(id)` | `fk_contraparte_2_2` | — |
| `contraparte(processo_id)` | `processo(id)` | `fk_contraparte_3_3` | — |
| `contraparte(pessoa_id)` | `pessoa(id)` | `fk_contraparte_4_4` | — |
| `contrato_documento(modelo_documento_id)` | `modelo_documento(id)` | `contrato_documento_tipo_documento_id_fkey` | — |
| `contrato_documento(criacao_user_id)` | `system_users(id)` | `fk_contrato_documento_3` | — |
| `contrato_documento(modificacao_user_id)` | `system_users(id)` | `fk_contrato_documento_4` | — |
| `contrato_documento(modelo_documento_id)` | `modelo_documento(id)` | `fk_documento_1_b64b15067e5d03` | — |
| `contrato_documento(contrato_id)` | `contrato(id)` | `fk_documento_clone_5381464de33238bbe6_4` | — |
| `contrato_pagamento_evento(criacao_user_id)` | `system_users(id)` | `fk_contrato_evento_1_1` | — |
| `contrato_pagamento_evento(modificacao_user_id)` | `system_users(id)` | `fk_contrato_evento_2_2` | — |
| `contrato_pagamento_indexador(criacao_user_id)` | `system_users(id)` | `fk_contrato_indexador_1_1` | — |
| `contrato_pagamento_indexador(modificacao_user_id)` | `system_users(id)` | `fk_contrato_indexador_2_2` | — |
| `contrato_pagamento_opcao(criacao_user_id)` | `system_users(id)` | `fk_contrato_opcao_pagamento_1_1` | — |
| `contrato_pagamento_opcao(modificacao_user_id)` | `system_users(id)` | `fk_contrato_opcao_pagamento_2_2` | — |
| `contrato_pagamento_parcela(criacao_user_id)` | `system_users(id)` | `fk_contrato_pagamento_parcela_2_1` | — |
| `contrato_pagamento_parcela(modificacao_user_id)` | `system_users(id)` | `fk_contrato_pagamento_parcela_3_2` | — |
| `contrato_pagamento_parcela(contrato_opcao_pagamento_id)` | `contrato_pagamento_opcao(id)` | `fk_contrato_pagamento_parcela_4_3` | — |
| `contrato_pagamento_parcela(contrato_evento_id)` | `contrato_pagamento_evento(id)` | `fk_contrato_pagamento_parcela_5_4` | — |
| `contrato_pagamento_parcela(contrato_indexador_id)` | `contrato_pagamento_indexador(id)` | `fk_contrato_pagamento_parcela_6_5` | — |
| `contrato_pagamento_parcela(contrato_id)` | `contrato(id)` | `fk_contrato_pagamento_parcela_6_6` | — |
| `contrato_pagamento_parcela(unidade_indexador_id)` | `unidade_indexador(id)` | `fk_contrato_pagamento_parcela_7_1` | — |
| `contrato_pagamento_parcela(status_contrato_pagamento_id)` | `status_contrato_pagamento(id)` | `fk_contrato_pagamento_parcela_8_1` | — |
| `contrato_pessoa(cliente_id)` | `pessoa(id)` | `fk_contrato_pessoa_1` | — |
| `contrato_pessoa(contrato_id)` | `contrato(id)` | `fk_contrato_pessoa_2` | — |
| `contrato_processo(contrato_id)` | `contrato(id)` | `fk_contrato_processo_1_1` | — |
| `contrato_processo(processo_id)` | `processo(id)` | `fk_contrato_processo_2_2` | — |
| `contrato_processo(criacao_user_id)` | `system_users(id)` | `fk_contrato_processo_3_3` | — |
| `contrato_processo(modificacao_user_id)` | `system_users(id)` | `fk_contrato_processo_4_4` | — |
| `contrato_repasse(pessoa_id)` | `pessoa(id)` | `fk_contrato_profissional_1_1` | — |
| `contrato_repasse(contrato_id)` | `contrato(id)` | `fk_contrato_profissional_2_2` | — |
| `contrato_representante(representante_id)` | `pessoa(id)` | `fk_contrato_pessoa_1_5381464db893f6598a_2` | — |
| `contrato_representante(contrato_id)` | `contrato(id)` | `fk_contrato_pessoa_2_5381464db893f6598a_1` | — |
| `contrato(escritorio_id)` | `escritorio(id)` | `fk_contrato_3` | — |
| `contrato(area_id)` | `area(id)` | `fk_contrato_5_1` | — |
| `contrato(tipo_processo_id)` | `tipo_processo(id)` | `fk_contrato_7_1` | — |
| `contrato(contrato_status_id)` | `contrato_status(id)` | `fk_contrato_8_1` | — |
| `contrato(assunto_id)` | `assunto(id)` | `fk_contrato_assunto_id` | — |
| `contrato(envolvimento_id)` | `envolvimento(id)` | `fk_contrato_envolvimento_id` | — |
| `contrato(criacao_user_id)` | `system_users(id)` | `fk_contratos_1` | — |
| `contrato(modificacao_user_id)` | `system_users(id)` | `fk_contratos_2` | — |
| `convidado_compromisso(agenda_id)` | `agenda(id)` | `fk_convidado_1_5381464d4faed0967d_1` | — |
| `convidado_compromisso(criacao_user_id)` | `system_users(id)` | `fk_convidado_3_5381464d4faed0967d_2` | — |
| `convidado_compromisso(modificacao_user_id)` | `system_users(id)` | `fk_convidado_4_5381464d4faed0967d_3` | — |
| `convidado_compromisso(compromisso_id)` | `compromisso(id)` | `fk_convidado_compromisso_4_4` | — |
| `convidado(agenda_id)` | `agenda(id)` | `fk_convidado_1` | — |
| `convidado(agendamento_id)` | `agendamento(id)` | `fk_convidado_2` | — |
| `convidado(criacao_user_id)` | `system_users(id)` | `fk_convidado_3` | — |
| `convidado(modificacao_user_id)` | `system_users(id)` | `fk_convidado_4` | — |
| `documento_base_contrato(modelo_documento_id)` | `modelo_documento(id)` | `documento_base_contrato_tipo_documento_id_fkey` | — |
| `documento_base_contrato(area_id)` | `area(id)` | `fk_documento_base_contrato_2_1` | — |
| `documento_base_contrato(modelo_documento_id)` | `modelo_documento(id)` | `fk_documento_base_contrato_2_2` | — |
| `documento(modelo_documento_id)` | `modelo_documento(id)` | `documento_tipo_documento_id_fkey` | — |
| `documento(modelo_documento_id)` | `modelo_documento(id)` | `fk_documento_1` | — |
| `documento(atendimento_id)` | `atendimento(id)` | `fk_documento_2` | — |
| `documento(procedimento_id)` | `procedimento(id)` | `fk_documento_3` | — |
| `documento(criacao_user_id)` | `system_users(id)` | `fk_documento_4` | — |
| `documento(modificacao_user_id)` | `system_users(id)` | `fk_documento_5` | — |
| `email_config(assinatura_id)` | `email_assinatura(id)` | `email_config_assinatura_id_fkey` | — |
| `envolvimento(criacao_user_id)` | `system_users(id)` | `fk_envolvimento_1_1` | — |
| `envolvimento(modificacao_user_id)` | `system_users(id)` | `fk_envolvimento_2_2` | — |
| `envolvimento(tipo_processo_id)` | `tipo_processo(id)` | `fk_envolvimento_3_3` | — |
| `escritorio_parceiro(parceiro_id)` | `parceiro(id)` | `fk_clinica_convenio_1` | — |
| `escritorio_parceiro(escritorio_id)` | `escritorio(id)` | `fk_clinica_convenio_2` | — |
| `escritorio(system_unit_id)` | `system_unit(id)` | `fk_clinica_1` | — |
| `escritorio(cidade_id)` | `cidade(id)` | `fk_clinica_2` | — |
| `escritorio(criacao_user_id)` | `system_users(id)` | `fk_escritorio_5` | — |
| `escritorio(modificacao_user_id)` | `system_users(id)` | `fk_escritorio_6` | — |
| `especialidade(criacao_user_id)` | `system_users(id)` | `fk_especialidade_1` | — |
| `especialidade(modificacao_user_id)` | `system_users(id)` | `fk_especialidade_2` | — |
| `estado_agenda(modificacao_user_id)` | `system_users(id)` | `fk_estado_agenda_1` | — |
| `estado_agendamento(agendamento_id)` | `agendamento(id)` | `fk_estado_agendamento_1` | — |
| `estado_agendamento(estado_agenda_id)` | `estado_agenda(id)` | `fk_estado_agendamento_2` | — |
| `estado_agendamento(system_users_id)` | `system_users(id)` | `fk_estado_agendamento_3` | — |
| `estado(criacao_user_id)` | `system_users(id)` | `fk_estado_1` | — |
| `estado(modificacao_user_id)` | `system_users(id)` | `fk_estado_2` | — |
| `etapa_palavras_chaves(publicacao_etapa_id)` | `publicacao_etapa(id)` | `fk_etapa_palavras_chaves_1_1` | — |
| `extrato(lote_pagamento_id)` | `lote_pagamento(id)` | `extrato_lote_pagamento_id_fkey` | — |
| `extrato(conta_caixa_id)` | `conta_caixa(id)` | `fk_extrato_1_1` | — |
| `extrato(escritorio_id)` | `escritorio(id)` | `fk_extrato_2_2` | — |
| `extrato(lancamento_id)` | `lancamento(id)` | `fk_extrato_3_3` | — |
| `extrato(categoria_conta_id)` | `categoria_conta(id)` | `fk_extrato_4_4` | — |
| `extrato(tipo_extrato_id)` | `tipo_extrato(id)` | `fk_extrato_5_5` | — |
| `extrato(transferencia_conta_caixa_id)` | `conta_caixa(id)` | `fk_extrato_6_6` | — |
| `extrato(criacao_user_id)` | `system_users(id)` | `fk_extrato_7_7` | — |
| `extrato(modificacao_user_id)` | `system_users(id)` | `fk_extrato_8_8` | — |
| `financeiro_configuracao(repasse_categoria_conta_id)` | `categoria_conta(id)` | `financeiro_configuracao_repasse_categoria_conta_id_fkey` | — |
| `financeiro_configuracao(repasse_tipo_documento_id)` | `tipo_documento_financeiro(id)` | `financeiro_configuracao_repasse_tipo_documento_id_fkey` | — |
| `formulario(criacao_user_id)` | `system_users(id)` | `fk_formulario_1` | — |
| `formulario(modificacao_user_id)` | `system_users(id)` | `fk_formulario_2` | — |
| `foro(criacao_user_id)` | `system_users(id)` | `fk_foro_1_1` | — |
| `foro(modificacao_user_id)` | `system_users(id)` | `fk_foro_2_2` | — |
| `grupo(criacao_user_id)` | `system_users(id)` | `fk_grupo_1` | — |
| `grupo(modificacao_user_id)` | `system_users(id)` | `fk_grupo_2` | — |
| `jornal(criacao_user_id)` | `system_users(id)` | `fk_jornal_1_1` | — |
| `jornal(modificacao_user_id)` | `system_users(id)` | `fk_jornal_2_2` | — |
| `lancamento_profissional_ajuste(lancamento_profissional_id)` | `lancamento_profissional(id)` | `fk_lancamento_profissional_ajuste_1_1` | — |
| `lancamento_profissional(lancamento_id)` | `lancamento(id)` | `fk_lancamento_profissional_1_1` | — |
| `lancamento_profissional(pessoa_id)` | `pessoa(id)` | `fk_lancamento_profissional_2_2` | — |
| `lancamento(conta_id)` | `conta(id)` | `fk_lancamento_1` | — |
| `lancamento(tipo_pagamento_id)` | `tipo_pagamento(id)` | `fk_lancamento_2` | — |
| `lancamento(cheque_banco_id)` | `banco(id)` | `fk_lancamento_3_1` | — |
| `lancamento(extrato_id)` | `extrato(id)` | `fk_lancamento_4_1` | — |
| `lancamento(contrato_parcela_id)` | `contrato_pagamento_parcela(id)` | `fk_lancamento_5_1` | — |
| `levantamento_conta_cliente(conta_pagar_id)` | `conta(id)` | `levantamento_conta_cliente_conta_pagar_id_fkey` | ON DELETE CASCADE |
| `levantamento_conta_cliente(conta_receber_id)` | `conta(id)` | `levantamento_conta_cliente_conta_receber_id_fkey` | ON DELETE CASCADE |
| `levantamento_conta_cliente(lancamento_pagar_id)` | `lancamento(id)` | `levantamento_conta_cliente_lancamento_pagar_id_fkey` | ON DELETE SET NULL |
| `levantamento_conta_cliente(lancamento_receber_id)` | `lancamento(id)` | `levantamento_conta_cliente_lancamento_receber_id_fkey` | ON DELETE SET NULL |
| `levantamento_conta_cliente(levantamento_financeiro_id)` | `levantamento_financeiro(id)` | `levantamento_conta_cliente_levantamento_financeiro_id_fkey` | ON DELETE CASCADE |
| `levantamento_financeiro_repasse(levantamento_financeiro_id)` | `levantamento_financeiro(id)` | `levantamento_financeiro_repasse_levantamento_financeiro_id_fkey` | ON DELETE CASCADE |
| `levantamento_financeiro_repasse(pessoa_id)` | `pessoa(id)` | `levantamento_financeiro_repasse_pessoa_id_fkey` | — |
| `levantamento_financeiro(beneficiario_credito_id)` | `beneficiario_credito(id)` | `levantamento_financeiro_beneficiario_credito_id_fkey` | — |
| `levantamento_financeiro(conta_caixa_id)` | `conta_caixa(id)` | `levantamento_financeiro_conta_caixa_id_fkey` | — |
| `levantamento_financeiro(conta_pagar_id)` | `conta(id)` | `levantamento_financeiro_conta_pagar_id_fkey` | — |
| `levantamento_financeiro(conta_receber_id)` | `conta(id)` | `levantamento_financeiro_conta_receber_id_fkey` | — |
| `levantamento_financeiro(contrato_id)` | `contrato(id)` | `levantamento_financeiro_contrato_id_fkey` | — |
| `levantamento_financeiro(parceria_levantamento_id)` | `parceria_levantamento(id)` | `levantamento_financeiro_parceria_levantamento_id_fkey` | — |
| `levantamento_financeiro(processo_id)` | `processo(id)` | `levantamento_financeiro_processo_id_fkey` | — |
| `levantamento_financeiro(requisicao_pagamento_cliente_id)` | `requisicao_pagamento_cliente(id)` | `levantamento_financeiro_requisicao_pagamento_cliente_id_fkey` | — |
| `levantamento_financeiro(requisicao_pagamento_etapa3_id)` | `requisicao_pagamento_etapa3(id)` | `levantamento_financeiro_requisicao_pagamento_etapa3_id_fkey` | — |
| `levantamento_financeiro(requisicao_pagamento_id)` | `requisicao_pagamento(id)` | `levantamento_financeiro_requisicao_pagamento_id_fkey` | — |
| `log_crontab(system_unit_id)` | `system_unit(id)` | `fk_log_crontab_1_1` | — |
| `lote_pagamento_item(lote_pagamento_id)` | `lote_pagamento(id)` | `lote_pagamento_item_lote_pagamento_id_fkey` | ON DELETE CASCADE |
| `lote_pagamento(conta_caixa_id)` | `conta_caixa(id)` | `lote_pagamento_conta_caixa_id_fkey` | — |
| `lote_pagamento(pessoa_id)` | `pessoa(id)` | `lote_pagamento_pessoa_id_fkey` | — |
| `lote_pagamento(tipo_pagamento_id)` | `tipo_pagamento(id)` | `lote_pagamento_tipo_pagamento_id_fkey` | — |
| `material(unidade_medida_id)` | `unidade_medida(id)` | `fk_material_1` | — |
| `mensagem_acao(mensagem_id)` | `mensagem(id)` | `fk_mensagem_acao_1` | — |
| `mensagem_agendada_anexo(email_anexo_id)` | `email_anexo(id)` | `mensagem_agendada_anexo_email_anexo_id_fkey` | — |
| `mensagem_agendada_anexo(mensagem_agendada_id)` | `mensagem_agendada(id)` | `mensagem_agendada_anexo_mensagem_agendada_id_fkey` | ON DELETE CASCADE |
| `mensagem_agendada(agendamento_id)` | `agendamento(id)` | `mensagem_agendada_agendamento_id_fkey` | ON DELETE CASCADE |
| `mensagem_agendada(assinatura_id)` | `email_assinatura(id)` | `mensagem_agendada_assinatura_id_fkey` | — |
| `mensagem_agendada(mensagem_id)` | `mensagem(id)` | `mensagem_agendada_mensagem_id_fkey` | ON DELETE SET NULL |
| `mensagem_agendada(template_escritorio_id)` | `template_escritorio(id)` | `mensagem_agendada_template_escritorio_id_fkey` | ON DELETE SET NULL |
| `mensagem_anexo(email_anexo_id)` | `email_anexo(id)` | `mensagem_anexo_email_anexo_id_fkey` | — |
| `mensagem_anexo(mensagem_id)` | `mensagem(id)` | `mensagem_anexo_mensagem_id_fkey` | ON DELETE CASCADE |
| `mensagem(agendamento_id)` | `agendamento(id)` | `fk_message_1` | — |
| `mensagem(template_escritorio_id)` | `template_escritorio(id)` | `fk_message_2` | — |
| `mensagem(system_user_id)` | `system_users(id)` | `fk_message_3` | — |
| `mensagem(assinatura_id)` | `email_assinatura(id)` | `mensagem_assinatura_id_fkey` | — |
| `modelo_doc_aplicacao(modelo_documento_id)` | `modelo_documento(id)` | `fk_tipo_doc_aplicacao_1_1` | — |
| `modelo_doc_aplicacao(tipo_aplicacao_id)` | `modelo_doc_tipo_aplicacao(id)` | `modelo_doc_aplicacao_tipo_aplicacao_id_fkey` | — |
| `modelo_doc_aplicacao(modelo_documento_id)` | `modelo_documento(id)` | `modelo_doc_aplicacao_tipo_documento_id_fkey` | — |
| `modelo_documento_misto(modelo_documento_id)` | `modelo_documento(id)` | `fk_modelo_documento_misto_1_1` | — |
| `modelo_documento_pf(modelo_documento_id)` | `modelo_documento(id)` | `fk_modelo_documento_pf_1_1` | — |
| `modelo_documento_pfrep(modelo_documento_id)` | `modelo_documento(id)` | `fk_modelo_documento_pfrep_1_1` | — |
| `modelo_documento_pj(modelo_documento_id)` | `modelo_documento(id)` | `fk_modelo_documento_pj_1_1` | — |
| `modelo_documento(tipo_modelo_documento_id)` | `tipo_modelo_documento(id)` | `fk_modelo_documento_3_1` | — |
| `modelo_documento(criacao_user_id)` | `system_users(id)` | `fk_tipo_documento_1` | — |
| `modelo_documento(modificacao_user_id)` | `system_users(id)` | `fk_tipo_documento_2` | — |
| `movimentacao(material_id)` | `material(id)` | `fk_movimentacao_1` | — |
| `movimentacao(system_user_id)` | `system_users(id)` | `fk_movimentacao_2` | — |
| `orgao(criacao_user_id)` | `system_users(id)` | `fk_foro_1_5381465b926567fd57_5381465ba3bcbf2346_1` | — |
| `orgao(modificacao_user_id)` | `system_users(id)` | `fk_foro_2_5381465b926567fd57_5381465ba3bcbf2346_2` | — |
| `padrao_atend_modelo_doc(tipo_padrao_doc_atendimento_id)` | `padrao_atendimento_documento(id)` | `fk_new_table_95_1_1` | — |
| `padrao_atend_modelo_doc(modelo_documento_id)` | `modelo_documento(id)` | `fk_new_table_95_2_2` | — |
| `padrao_atend_modelo_doc(modelo_documento_id)` | `modelo_documento(id)` | `padrao_atend_modelo_doc_tipo_documento_id_fkey` | — |
| `padrao_atendimento_documento(criacao_user_id)` | `system_users(id)` | `fk_padrao_atendimento_documento_1_1` | — |
| `padrao_atendimento_documento(modificacao_user_id)` | `system_users(id)` | `fk_padrao_atendimento_documento_2_2` | — |
| `parceiro(criacao_user_id)` | `system_users(id)` | `fk_paceiro_1` | — |
| `parceiro(modificacao_user_id)` | `system_users(id)` | `fk_paceiro_2` | — |
| `parceiro(pessoa_id)` | `pessoa(id)` | `fk_parceiro_3_1` | — |
| `parceria_levantamento_participante(parceria_levantamento_id)` | `parceria_levantamento(id)` | `parceria_levantamento_participant_parceria_levantamento_id_fkey` | ON DELETE CASCADE |
| `parceria_levantamento_participante(pessoa_id)` | `pessoa(id)` | `parceria_levantamento_participante_pessoa_id_fkey` | — |
| `pessoa_contato(pessoa_id)` | `pessoa(id)` | `fk_pessoa_contato_1` | — |
| `pessoa_contato(representante_id)` | `pessoa(id)` | `fk_pessoa_contato_representante` | ON DELETE SET NULL |
| `pessoa_endereco(pessoa_id)` | `pessoa(id)` | `fk_pessoa_endereco_1` | — |
| `pessoa_endereco(cidade_id)` | `cidade(id)` | `fk_pessoa_endereco_2` | — |
| `pessoa_especialidade(pessoa_id)` | `pessoa(id)` | `fk_pessoa_especialidade_1` | — |
| `pessoa_especialidade(especialidade_id)` | `especialidade(id)` | `fk_pessoa_especialidade_2` | — |
| `pessoa_grupo(pessoa_id)` | `pessoa(id)` | `fk_pessoa_grupo_1` | — |
| `pessoa_grupo(grupo_id)` | `grupo(id)` | `fk_pessoa_grupo_2` | — |
| `pessoa_representantes_legais(pessoa_juridica_id)` | `pessoa(id)` | `fk_pessoa_representantes_legais_1` | — |
| `pessoa_representantes_legais(representante_id)` | `pessoa(id)` | `fk_pessoa_representantes_legais_2` | — |
| `pessoa(system_users_id)` | `system_users(id)` | `fk_pessoa_1` | — |
| `pessoa(tipo_pessoa_id)` | `tipo_pessoa(id)` | `fk_pessoa_2` | — |
| `pessoa(criacao_user_id)` | `system_users(id)` | `fk_pessoa_3` | — |
| `pessoa(modificacao_user_id)` | `system_users(id)` | `fk_pessoa_4` | — |
| `pessoa(sexo_id)` | `sexo(id)` | `fk_pessoa_5` | — |
| `pessoa(nacionalidade_id)` | `nacionalidade(id)` | `fk_pessoa_6` | — |
| `pessoa(estado_civil_id)` | `estado_civil(id)` | `fk_pessoa_7` | — |
| `pessoa(situacao_profissional_id)` | `situacao_profissional(id)` | `fk_pessoa_8` | — |
| `pessoa(tipo_profissional_id)` | `tipo_profissional(id)` | `fk_pessoa_9` | — |
| `preferencia_sistema(system_users_id)` | `system_users(id)` | `fk_preferencia_sistema_1_1` | — |
| `procedimento_preco(procedimento_id)` | `procedimento(id)` | `fk_procedimento_preco_1` | — |
| `procedimento_preco(parceiro_id)` | `parceiro(id)` | `fk_procedimento_preco_2` | — |
| `procedimento(criacao_user_id)` | `system_users(id)` | `fk_procedimento_1` | — |
| `procedimento(modificacao_user_id)` | `system_users(id)` | `fk_procedimento_2` | — |
| `processo_publicacoes(processo_id)` | `processo(id)` | `fk_processo_publicacoes_1_1` | — |
| `processo_publicacoes(publicacao_id)` | `publicacao(id)` | `fk_processo_publicacoes_2_2` | — |
| `processo_publicacoes(publicacao_etapa_id)` | `publicacao_etapa(id)` | `fk_processo_publicacoes_3_1` | — |
| `processo_vinculo(processo_principal_id)` | `processo(id)` | `fk_processo_vinculo_1_1` | — |
| `processo_vinculo(processo_incidente_id)` | `processo(id)` | `fk_processo_vinculo_2_1` | — |
| `processo(status_processual_id)` | `status_processual(id)` | `fk_processo_10_1` | — |
| `processo(vara_id)` | `vara(id)` | `fk_processo_11_1` | — |
| `processo(orgao_id)` | `orgao(id)` | `fk_processo_12_1` | — |
| `processo(envolvimento_id)` | `envolvimento(id)` | `fk_processo_13_1` | — |
| `processo(criacao_user_id)` | `system_users(id)` | `fk_processo_2_2` | — |
| `processo(modificacao_user_id)` | `system_users(id)` | `fk_processo_3_3` | — |
| `processo(tipo_processo_id)` | `tipo_processo(id)` | `fk_processo_4_1` | — |
| `processo(tribunal_id)` | `tribunal(id)` | `fk_processo_5_1` | — |
| `processo(foro_id)` | `foro(id)` | `fk_processo_6_1` | — |
| `processo(area_id)` | `area(id)` | `fk_processo_8_1` | — |
| `processo(responsavel_id)` | `pessoa(id)` | `fk_processo_9_1` | — |
| `processo(comarca_id)` | `comarca(id)` | `fk_processo_comarca_id` | — |
| `processo(conversao_user_id)` | `system_users(id)` | `fk_processo_conversao_user_id` | — |
| `processo(area_id)` | `area(id)` | `processo_area_processo_id_fkey` | — |
| `processo(assunto_id)` | `assunto(id)` | `processo_assunto_processo_id_fkey` | — |
| `publicacao_movimentacao(publicacao_id)` | `publicacao(id)` | `fk_publicacao_movimentacao_1_1` | — |
| `publicacao_movimentacao(processo_id)` | `processo(id)` | `fk_publicacao_movimentacao_2_2` | — |
| `publicacao_movimentacao(tarefa_id)` | `tarefa(id)` | `fk_publicacao_movimentacao_3_3` | — |
| `publicacao_movimentacao(criacao_user_id)` | `system_users(id)` | `fk_publicacao_movimentacao_4_4` | — |
| `publicacao_profissional(publicacao_id)` | `publicacao(id)` | `fk_publicacao_profissional_1_1` | — |
| `publicacao_profissional(profissional_id)` | `pessoa(id)` | `fk_publicacao_profissional_2_2` | — |
| `publicacao_sugestao_prazo(publicacao_id)` | `publicacao(id)` | `fk_publicacao_sugestao_prazo_1_1` | — |
| `publicacao_sugestao_prazo(config_busca_prazo_id)` | `config_busca_prazo(id)` | `fk_publicacao_sugestao_prazo_2_2` | — |
| `publicacao_sugestao_prazo(criacao_user_id)` | `system_users(id)` | `fk_publicacao_sugestao_prazo_3_3` | — |
| `publicacao_sugestao_prazo(modificacao_user_id)` | `system_users(id)` | `fk_publicacao_sugestao_prazo_4_4` | — |
| `publicacao(jornal_id)` | `jornal(id)` | `fk_andamento_4_4` | — |
| `publicacao(criacao_user_id)` | `system_users(id)` | `fk_andamentos_1_2` | — |
| `publicacao(modificacao_user_id)` | `system_users(id)` | `fk_andamentos_2_3` | — |
| `publicacao(publicacao_etapa_id)` | `publicacao_etapa(id)` | `fk_publicacao_5_1` | — |
| `publicacao(processo_id)` | `processo(id)` | `publicacao_processo_id_fkey` | — |
| `questao(formulario_id)` | `formulario(id)` | `fk_questao_1` | — |
| `repasse_colaborador(conta_pagar_id)` | `conta(id)` | `repasse_colaborador_conta_pagar_id_fkey` | — |
| `repasse_colaborador(conta_receber_id)` | `conta(id)` | `repasse_colaborador_conta_receber_id_fkey` | — |
| `repasse_colaborador(lancamento_pagar_id)` | `lancamento(id)` | `repasse_colaborador_lancamento_pagar_id_fkey` | — |
| `repasse_colaborador(lancamento_receber_id)` | `lancamento(id)` | `repasse_colaborador_lancamento_receber_id_fkey` | — |
| `repasse_colaborador(levantamento_financeiro_id)` | `levantamento_financeiro(id)` | `repasse_colaborador_levantamento_financeiro_id_fkey` | — |
| `repasse_colaborador(pessoa_id)` | `pessoa(id)` | `repasse_colaborador_pessoa_id_fkey` | — |
| `requisicao_pagamento_cliente(pessoa_id)` | `pessoa(id)` | `fk_requisicao_pagamento_cliente_1_1` | — |
| `requisicao_pagamento_cliente(entidade_devedora_id)` | `pessoa(id)` | `fk_requisicao_pagamento_cliente_2_2` | — |
| `requisicao_pagamento_cliente(requisicao_pagamento_id)` | `requisicao_pagamento(id)` | `fk_requisicao_pagamento_cliente_3_3` | — |
| `requisicao_pagamento_cliente(status_requisicao_pagamento_id)` | `status_requisicao_pagamento(id)` | `fk_requisicao_pagamento_cliente_4_1` | — |
| `requisicao_pagamento_cliente(status_antes_quitado_id)` | `status_requisicao_pagamento(id)` | `requisicao_pagamento_cliente_status_antes_quitado_id_fkey` | — |
| `requisicao_pagamento_etapa2(processo_filho_id)` | `processo(id)` | `fk_requisicao_pagamento_etapa2_1_1` | — |
| `requisicao_pagamento_etapa2(requisicao_pagamento_cliente_id)` | `requisicao_pagamento_cliente(id)` | `fk_requisicao_pagamento_etapa2_2_2` | — |
| `requisicao_pagamento_etapa3(requisicao_pagamento_cliente_id)` | `requisicao_pagamento_cliente(id)` | `fk_requisicao_pagamento_etapa3_1_1` | — |
| `requisicao_pagamento_etapa3(processo_filho_id)` | `processo(id)` | `fk_requisicao_pagamento_etapa3_2_2` | — |
| `requisicao_pagamento(processo_id)` | `processo(id)` | `fk_requisicao_pagamento_1_1` | — |
| `requisicao_pagamento(tipos_requisicao_pagamento_id)` | `tipos_requisicao_pagamento(id)` | `fk_requisicao_pagamento_2_2` | — |
| `resposta_formulario(formulario_id)` | `formulario(id)` | `fk_resposta_formulario_1` | — |
| `resposta_formulario(atendimento_id)` | `atendimento(id)` | `fk_resposta_formulario_2` | — |
| `resposta_formulario(criacao_user_id)` | `system_users(id)` | `fk_resposta_formulario_3` | — |
| `resposta_formulario(modificacao_user_id)` | `system_users(id)` | `fk_resposta_formulario_4` | — |
| `status_processual(tipo_processo_id)` | `tipo_processo(id)` | `fk_status_processual_3_3` | — |
| `status_processual(criacao_user_id)` | `system_users(id)` | `fk_tribunal_1_5381465b926127fd4c_1` | — |
| `status_processual(modificacao_user_id)` | `system_users(id)` | `fk_tribunal_2_5381465b926127fd4c_2` | — |
| `system_group_program(system_program_id)` | `system_program(id)` | `fk_system_group_program_1` | — |
| `system_group_program(system_group_id)` | `system_group(id)` | `fk_system_group_program_2` | — |
| `system_user_group(system_group_id)` | `system_group(id)` | `fk_system_user_group_1` | — |
| `system_user_group(system_user_id)` | `system_users(id)` | `fk_system_user_group_2` | — |
| `system_user_program(system_program_id)` | `system_program(id)` | `fk_system_user_program_1` | — |
| `system_user_program(system_user_id)` | `system_users(id)` | `fk_system_user_program_2` | — |
| `system_user_unit(system_user_id)` | `system_users(id)` | `fk_system_user_unit_1` | — |
| `system_user_unit(system_unit_id)` | `system_unit(id)` | `fk_system_user_unit_2` | — |
| `system_users(system_unit_id)` | `system_unit(id)` | `fk_system_user_1` | — |
| `system_users(frontpage_id)` | `system_program(id)` | `fk_system_user_2` | — |
| `tarefa_cliente(tarefa_id)` | `tarefa(id)` | `fk_tarefa_cliente_1_1` | — |
| `tarefa_cliente(cliente_id)` | `pessoa(id)` | `fk_tarefa_cliente_2_2` | — |
| `tarefa_comentario(tarefa_id)` | `tarefa(id)` | `fk_tarefa_comentario_1_1` | — |
| `tarefa_comentario(criacao_user_id)` | `system_users(id)` | `fk_tarefa_comentario_2_2` | — |
| `tarefa_comentario(modificacao_user_id)` | `system_users(id)` | `fk_tarefa_comentario_3_3` | — |
| `tarefa_configuracao(modificacao_user_id)` | `system_users(id)` | `fk_tarefa_configuracao_1_1` | — |
| `tarefa_configuracao(status_inicial_id)` | `tarefa_status(id)` | `fk_tarefa_configuracao_2_2` | — |
| `tarefa_configuracao(status_final_id)` | `tarefa_status(id)` | `fk_tarefa_configuracao_3_3` | — |
| `tarefa_configuracao(status_cancelado_id)` | `tarefa_status(id)` | `fk_tarefa_configuracao_4_1` | — |
| `tarefa_horas_trabalhadas(tarefa_id)` | `tarefa(id)` | `fk_tarefa_horas_trabalhadas_1_1` | — |
| `tarefa_horas_trabalhadas(criacao_user_id)` | `system_users(id)` | `fk_tarefa_horas_trabalhadas_2_2` | — |
| `tarefa_movimentacao(criacao_user_id)` | `system_users(id)` | `fk_tarefa_movimentacao_1_1` | — |
| `tarefa_movimentacao(modificacao_user_id)` | `system_users(id)` | `fk_tarefa_movimentacao_2_2` | — |
| `tarefa_movimentacao(tarefa_id)` | `tarefa(id)` | `fk_tarefa_movimentacao_3_3` | — |
| `tarefa_status(criacao_user_id)` | `system_users(id)` | `fk_status_tarefa_1_1` | — |
| `tarefa_status(modificacao_user_id)` | `system_users(id)` | `fk_status_tarefa_2_2` | — |
| `tarefa_usuario_master(usuario_master_id)` | `system_users(id)` | `fk_tarefa_usuario_master_1_1` | — |
| `tarefa_usuario_master(tarefa_configuracao_id)` | `tarefa_configuracao(id)` | `fk_tarefa_usuario_master_2_2` | — |
| `tarefa_vinculo(tarefa_id)` | `tarefa(id)` | `fk_subtarefa_3_1` | — |
| `tarefa_vinculo(criacao_user_id)` | `system_users(id)` | `fk_subtarefa_3_3` | — |
| `tarefa_vinculo(subtarefa_id)` | `tarefa(id)` | `fk_subtarefa_4_2` | — |
| `tarefa_vinculo(modificacao_user_id)` | `system_users(id)` | `fk_subtarefa_5_4` | — |
| `tarefa(publicacao_id)` | `publicacao(id)` | `fk_tarefa_2_1` | — |
| `tarefa(criacao_user_id)` | `system_users(id)` | `fk_tarefa_2_2` | — |
| `tarefa(usuario_destinatario_id)` | `system_users(id)` | `fk_tarefa_3_1` | — |
| `tarefa(modificacao_user_id)` | `system_users(id)` | `fk_tarefa_3_3` | — |
| `tarefa(tarefa_status_id)` | `tarefa_status(id)` | `fk_tarefa_4_1` | — |
| `tarefa(processo_id)` | `processo(id)` | `fk_tarefa_6_1` | — |
| `template_acao(template_escritorio_id)` | `template_escritorio(id)` | `fk_template_acao_1` | — |
| `template_escritorio_anexo(email_anexo_id)` | `email_anexo(id)` | `template_escritorio_anexo_email_anexo_id_fkey` | — |
| `template_escritorio_anexo(template_escritorio_id)` | `template_escritorio(id)` | `template_escritorio_anexo_template_escritorio_id_fkey` | ON DELETE CASCADE |
| `template_escritorio(escritorio_id)` | `escritorio(id)` | `fk_template_clinica_1` | — |
| `template_escritorio(criacao_user_id)` | `system_users(id)` | `fk_template_escritorio_2` | — |
| `template_escritorio(modificacao_user_id)` | `system_users(id)` | `fk_template_escritorio_3` | — |
| `template_escritorio(assinatura_id)` | `email_assinatura(id)` | `template_escritorio_assinatura_id_fkey` | — |
| `template_escritorio(template_cancelado_id)` | `template_escritorio(id)` | `template_escritorio_template_cancelado_id_fkey` | ON DELETE SET NULL |
| `template_escritorio(template_confirmado_id)` | `template_escritorio(id)` | `template_escritorio_template_confirmado_id_fkey` | ON DELETE SET NULL |
| `tipo_andamento(criacao_user_id)` | `system_users(id)` | `fk_tipo_andamento_1_1` | — |
| `tipo_andamento(modificacao_user_id)` | `system_users(id)` | `fk_tipo_andamento_2_2` | — |
| `tipo_compromisso(criacao_user_id)` | `system_users(id)` | `fk_tipo_conta_1_b64b150680ba5d` | — |
| `tipo_compromisso(modificacao_user_id)` | `system_users(id)` | `fk_tipo_conta_2_b64b150680ba5d` | — |
| `tipo_conta(criacao_user_id)` | `system_users(id)` | `fk_tipo_conta_1` | — |
| `tipo_conta(modificacao_user_id)` | `system_users(id)` | `fk_tipo_conta_2` | — |
| `tipo_documento_financeiro(criacao_user_id)` | `system_users(id)` | `fk_conta_tipo_documento_1` | — |
| `tipo_documento_financeiro(modificacao_user_id)` | `system_users(id)` | `fk_conta_tipo_documento_2` | — |
| `tipo_documento_financeiro(tipo_conta_id)` | `tipo_conta(id)` | `fk_tipo_documento_financeiro_3` | — |
| `tipo_documento_financeiro(padrao_id)` | `tipo_doc_financeiro_padrao(id)` | `fk_tipo_documento_financeiro_4_1` | — |
| `tipo_modelo_documento(criacao_user_id)` | `system_users(id)` | `fk_tipo_modelo_documento_1_1` | — |
| `tipo_modelo_documento(modificacao_user_id)` | `system_users(id)` | `fk_tipo_modelo_documento_2_2` | — |
| `tipo_pagamento(criacao_user_id)` | `system_users(id)` | `fk_tipo_pagamento_1` | — |
| `tipo_pagamento(modificacao_user_id)` | `system_users(id)` | `fk_tipo_pagamento_2` | — |
| `tipo_prazo(criacao_user_id)` | `system_users(id)` | `fk_tipo_prazo_1_1` | — |
| `tipo_prazo(modificacao_user_id)` | `system_users(id)` | `fk_tipo_prazo_2_2` | — |
| `tipo_profissional(criacao_user_id)` | `system_users(id)` | `fk_tipo_profissional_1` | — |
| `tipo_profissional(modificacao_user_id)` | `system_users(id)` | `fk_tipo_profissional_2` | — |
| `tribunal(criacao_user_id)` | `system_users(id)` | `fk_tribunal_1_1` | — |
| `tribunal(modificacao_user_id)` | `system_users(id)` | `fk_tribunal_2_2` | — |
| `unidade_indexador(criacao_user_id)` | `system_users(id)` | `fk_unidade_indexador_1_1` | — |
| `unidade_indexador(modificacao_user_id)` | `system_users(id)` | `fk_unidade_indexador_2_2` | — |
| `vara(criacao_user_id)` | `system_users(id)` | `fk_foro_1_5381465b926567fd57_1` | — |
| `vara(modificacao_user_id)` | `system_users(id)` | `fk_foro_2_5381465b926567fd57_2` | — |

### curciol_communication

| Origem e colunas | Destino e colunas | Nome | Opções no dump |
|---|---|---|---|
| `system_document_group(document_id)` | `system_document(id)` | `system_document_group_document_id_fkey` | — |
| `system_document_user(document_id)` | `system_document(id)` | `system_document_user_document_id_fkey` | — |
| `system_document(category_id)` | `system_document_category(id)` | `system_document_category_id_fkey` | — |

### curciol_log

Sem FKs declaradas. Os logs de acesso e alteração são associados por login ao usuário e por regras da etapa 09 ao escritório.

## Chaves estrangeiras declaradas no Curciol Node

As 497 relações abaixo vêm do snapshot da migração 0054. As compostas com `escritorio_id` impedem que a relação aponte para dados de outro escritório. Restrições discriminadas, relações polimórficas e referências dentro de JSON são tratadas pelos services e pelo ETL conforme o domínio.

| Origem e colunas | Destino e colunas | Nome | Ao excluir |
|---|---|---|---|
| `agenda(escritorio_id)` | `escritorio(id)` | `agenda_escritorio_id_escritorio_id_fk` | no action |
| `agenda(escritorio_id, procedimento_id)` | `procedimento(escritorio_id, id)` | `agenda_procedimento_fk` | no action |
| `agenda(escritorio_id, profissional_id)` | `pessoa(escritorio_id, id)` | `agenda_profissional_fk` | no action |
| `agenda_excecao(escritorio_id, agenda_id)` | `agenda(escritorio_id, id)` | `agenda_excecao_agenda_fk` | cascade |
| `agenda_excecao(escritorio_id)` | `escritorio(id)` | `agenda_excecao_escritorio_id_escritorio_id_fk` | no action |
| `agenda_profissional(escritorio_id)` | `escritorio(id)` | `agenda_profissional_escritorio_id_escritorio_id_fk` | no action |
| `agenda_profissional(escritorio_id, agenda_id)` | `agenda(escritorio_id, id)` | `agenda_relacionada_agenda_fk` | no action |
| `agenda_profissional(escritorio_id, profissional_id)` | `pessoa(escritorio_id, id)` | `agenda_relacionada_profissional_fk` | no action |
| `agendamento(escritorio_id, agenda_id)` | `agenda(escritorio_id, id)` | `agendamento_agenda_fk` | no action |
| `agendamento(escritorio_id, cliente_id)` | `pessoa(escritorio_id, id)` | `agendamento_cliente_fk` | no action |
| `agendamento(escritorio_id)` | `escritorio(id)` | `agendamento_escritorio_id_escritorio_id_fk` | no action |
| `agendamento(escritorio_id, especialidade_id)` | `especialidade(escritorio_id, id)` | `agendamento_especialidade_fk` | no action |
| `agendamento(escritorio_id, estado_agenda_id)` | `estado_agenda(escritorio_id, id)` | `agendamento_estado_fk` | no action |
| `agendamento(escritorio_id, agendamento_original_id)` | `agendamento(escritorio_id, id)` | `agendamento_original_fk` | no action |
| `agendamento(escritorio_id, parceria_levantamento_id)` | `parceria_levantamento(escritorio_id, id)` | `agendamento_parceria_fk` | no action |
| `agendamento_financeiro(escritorio_id, conta_caixa_id)` | `conta_caixa(escritorio_id, id)` | `agendamento_financeiro_caixa_fk` | no action |
| `agendamento_financeiro(escritorio_id, conta_receber_id)` | `conta(escritorio_id, id)` | `agendamento_financeiro_conta_fk` | no action |
| `agendamento_financeiro(escritorio_id)` | `escritorio(id)` | `agendamento_financeiro_escritorio_id_escritorio_id_fk` | no action |
| `agendamento_financeiro(escritorio_id, lancamento_id)` | `lancamento(escritorio_id, id)` | `agendamento_financeiro_lancamento_fk` | no action |
| `agendamento_financeiro(escritorio_id, parceria_levantamento_id)` | `parceria_levantamento(escritorio_id, id)` | `agendamento_financeiro_parceria_fk` | no action |
| `agendamento_financeiro(escritorio_id, agendamento_id)` | `agendamento(escritorio_id, id)` | `agendamento_financeiro_registro_fk` | no action |
| `agendamento_historico(escritorio_id, agenda_id)` | `agenda(escritorio_id, id)` | `agendamento_hist_agenda_fk` | no action |
| `agendamento_historico(escritorio_id, cliente_id)` | `pessoa(escritorio_id, id)` | `agendamento_hist_cliente_fk` | no action |
| `agendamento_historico(escritorio_id, estado_agenda_id)` | `estado_agenda(escritorio_id, id)` | `agendamento_hist_estado_fk` | no action |
| `agendamento_historico(escritorio_id)` | `escritorio(id)` | `agendamento_historico_escritorio_id_escritorio_id_fk` | no action |
| `agendamento_procedimento(escritorio_id, procedimento_id)` | `procedimento(escritorio_id, id)` | `agendamento_procedimento_catalogo_fk` | no action |
| `agendamento_procedimento(escritorio_id)` | `escritorio(id)` | `agendamento_procedimento_escritorio_id_escritorio_id_fk` | no action |
| `agendamento_procedimento(escritorio_id, parceiro_id)` | `parceiro(escritorio_id, id)` | `agendamento_procedimento_parceiro_fk` | no action |
| `agendamento_procedimento(escritorio_id, agendamento_id)` | `agendamento(escritorio_id, id)` | `agendamento_procedimento_registro_fk` | no action |
| `agendamento_procedimento_historico(escritorio_id, procedimento_id)` | `procedimento(escritorio_id, id)` | `agendamento_proc_hist_catalogo_fk` | no action |
| `agendamento_procedimento_historico(escritorio_id, agendamento_id)` | `agendamento(escritorio_id, id)` | `agendamento_proc_hist_reserva_fk` | no action |
| `agendamento_procedimento_historico(escritorio_id)` | `escritorio(id)` | `agendamento_procedimento_historico_escritorio_id_escritorio_id_fk` | no action |
| `andamento(escritorio_id)` | `escritorio(id)` | `andamento_escritorio_id_escritorio_id_fk` | no action |
| `andamento(escritorio_id, publicacao_etapa_id)` | `publicacao_etapa(escritorio_id, id)` | `andamento_etapa_fk` | no action |
| `andamento(escritorio_id, processo_id)` | `processo(escritorio_id, id)` | `andamento_processo_fk` | no action |
| `andamento(escritorio_id, tipo_andamento_id)` | `tipo_andamento(escritorio_id, id)` | `andamento_tipo_fk` | no action |
| `anexo(escritorio_id, arquivo_id)` | `arquivo(escritorio_id, id)` | `anexo_arquivo_fk` | no action |
| `anexo(escritorio_id, atendimento_id)` | `atendimento(escritorio_id, id)` | `anexo_atendimento_fk` | no action |
| `anexo(escritorio_id)` | `escritorio(id)` | `anexo_escritorio_id_escritorio_id_fk` | no action |
| `apchat_contato_ignorado(escritorio_id)` | `escritorio(id)` | `apchat_contato_ignorado_escritorio_id_escritorio_id_fk` | no action |
| `apchat_contato_ignorado(usuario_id)` | `usuario(id)` | `apchat_contato_ignorado_usuario_id_usuario_id_fk` | no action |
| `apchat_contato_log(escritorio_id)` | `escritorio(id)` | `apchat_contato_log_escritorio_id_escritorio_id_fk` | no action |
| `apchat_contato_log(escritorio_id, pessoa_id)` | `pessoa(escritorio_id, id)` | `apchat_contato_log_pessoa_local_fk` | no action |
| `apchat_contato_log(usuario_id)` | `usuario(id)` | `apchat_contato_log_usuario_id_usuario_id_fk` | no action |
| `apchat_fila(escritorio_id)` | `escritorio(id)` | `apchat_fila_escritorio_id_escritorio_id_fk` | no action |
| `apchat_fila(escritorio_id, pessoa_id)` | `pessoa(escritorio_id, id)` | `apchat_fila_pessoa_local_fk` | no action |
| `apchat_usuario(escritorio_id)` | `escritorio(id)` | `apchat_usuario_escritorio_id_escritorio_id_fk` | no action |
| `apchat_usuario(usuario_id)` | `usuario(id)` | `apchat_usuario_usuario_id_usuario_id_fk` | no action |
| `apchat_webhook_evento(escritorio_id)` | `escritorio(id)` | `apchat_webhook_evento_escritorio_id_escritorio_id_fk` | no action |
| `apmail_consulta(escritorio_id)` | `escritorio(id)` | `apmail_consulta_escritorio_id_escritorio_id_fk` | no action |
| `apmail_consulta(usuario_id, escritorio_id)` | `usuario_escritorio(usuario_id, escritorio_id)` | `apmail_consulta_usuario_fk` | cascade |
| `apmail_conversa(escritorio_id)` | `escritorio(id)` | `apmail_conversa_escritorio_id_escritorio_id_fk` | no action |
| `apmail_conversa_email(escritorio_id, conversa_id)` | `apmail_conversa(escritorio_id, id)` | `apmail_conversa_email_conversa_fk` | cascade |
| `apmail_conversa_email(escritorio_id)` | `escritorio(id)` | `apmail_conversa_email_escritorio_id_escritorio_id_fk` | no action |
| `apmail_mensagem(escritorio_id, conversa_id)` | `apmail_conversa(escritorio_id, id)` | `apmail_mensagem_conversa_fk` | cascade |
| `apmail_mensagem(escritorio_id)` | `escritorio(id)` | `apmail_mensagem_escritorio_id_escritorio_id_fk` | no action |
| `apmail_sincronizacao(escritorio_id)` | `escritorio(id)` | `apmail_sincronizacao_escritorio_id_escritorio_id_fk` | no action |
| `apmail_usuario(escritorio_id)` | `escritorio(id)` | `apmail_usuario_escritorio_id_escritorio_id_fk` | no action |
| `apmail_usuario(usuario_id, escritorio_id)` | `usuario_escritorio(usuario_id, escritorio_id)` | `apmail_usuario_vinculo_fk` | cascade |
| `area(escritorio_id)` | `escritorio(id)` | `area_escritorio_id_escritorio_id_fk` | no action |
| `arquivo(escritorio_id)` | `escritorio(id)` | `arquivo_escritorio_id_escritorio_id_fk` | no action |
| `assunto(escritorio_id, area_id)` | `area(escritorio_id, id)` | `assunto_area_fk` | no action |
| `assunto(escritorio_id)` | `escritorio(id)` | `assunto_escritorio_id_escritorio_id_fk` | no action |
| `atendimento(escritorio_id, agendamento_id)` | `agendamento(escritorio_id, id)` | `atendimento_agendamento_fk` | no action |
| `atendimento(escritorio_id, cliente_id)` | `pessoa(escritorio_id, id)` | `atendimento_cliente_fk` | no action |
| `atendimento(escritorio_id)` | `escritorio(id)` | `atendimento_escritorio_id_escritorio_id_fk` | no action |
| `atendimento(finalizado_por)` | `usuario(id)` | `atendimento_finalizado_por_usuario_id_fk` | no action |
| `atendimento(escritorio_id, profissional_id)` | `pessoa(escritorio_id, id)` | `atendimento_profissional_fk` | no action |
| `atendimento(tipo_atendimento_id)` | `tipo_atendimento(id)` | `atendimento_tipo_atendimento_id_tipo_atendimento_id_fk` | no action |
| `atendimento_contrato(escritorio_id, atendimento_id)` | `atendimento(escritorio_id, id)` | `atendimento_contrato_atendimento_fk` | no action |
| `atendimento_contrato(escritorio_id, contrato_id)` | `contrato(escritorio_id, id)` | `atendimento_contrato_contrato_fk` | no action |
| `atendimento_contrato(escritorio_id)` | `escritorio(id)` | `atendimento_contrato_escritorio_id_escritorio_id_fk` | no action |
| `atendimento_ficha_historica(escritorio_id)` | `escritorio(id)` | `atendimento_ficha_historica_escritorio_id_escritorio_id_fk` | no action |
| `atendimento_ficha_historica(escritorio_id, agendamento_id)` | `agendamento(escritorio_id, id)` | `ficha_hist_agendamento_fk` | no action |
| `atendimento_ficha_historica(escritorio_id, cliente_id)` | `pessoa(escritorio_id, id)` | `ficha_hist_cliente_fk` | no action |
| `atendimento_ficha_historica(escritorio_id, agendamento_historico_id)` | `agendamento_historico(escritorio_id, id)` | `ficha_hist_reserva_fk` | no action |
| `atendimento_historico(escritorio_id, atendimento_id)` | `atendimento(escritorio_id, id)` | `atendimento_historico_atendimento_fk` | no action |
| `atendimento_historico(escritorio_id)` | `escritorio(id)` | `atendimento_historico_escritorio_id_escritorio_id_fk` | no action |
| `atendimento_procedimento(escritorio_id, atendimento_id)` | `atendimento(escritorio_id, id)` | `atendimento_procedimento_atendimento_fk` | no action |
| `atendimento_procedimento(escritorio_id)` | `escritorio(id)` | `atendimento_procedimento_escritorio_id_escritorio_id_fk` | no action |
| `atendimento_procedimento(escritorio_id, procedimento_id)` | `procedimento(escritorio_id, id)` | `atendimento_procedimento_procedimento_fk` | no action |
| `atendimento_procedimento_historico(escritorio_id, procedimento_id)` | `procedimento(escritorio_id, id)` | `atd_proc_hist_catalogo_fk` | no action |
| `atendimento_procedimento_historico(escritorio_id)` | `escritorio(id)` | `atd_proc_hist_escritorio_fk` | no action |
| `atendimento_procedimento_historico(escritorio_id, atendimento_id)` | `atendimento(escritorio_id, id)` | `atd_proc_hist_ficha_fk` | no action |
| `auditoria(escritorio_id)` | `escritorio(id)` | `auditoria_escritorio_id_escritorio_id_fk` | no action |
| `auditoria(usuario_id)` | `usuario(id)` | `auditoria_usuario_id_usuario_id_fk` | no action |
| `beneficiario_credito(escritorio_id)` | `escritorio(id)` | `beneficiario_credito_escritorio_id_escritorio_id_fk` | no action |
| `bloqueio(escritorio_id, agenda_id)` | `agenda(escritorio_id, id)` | `bloqueio_agenda_fk` | no action |
| `bloqueio(escritorio_id)` | `escritorio(id)` | `bloqueio_escritorio_id_escritorio_id_fk` | no action |
| `bloqueio_historico(escritorio_id, agenda_id)` | `agenda(escritorio_id, id)` | `bloqueio_hist_agenda_fk` | no action |
| `bloqueio_historico(escritorio_id)` | `escritorio(id)` | `bloqueio_historico_escritorio_id_escritorio_id_fk` | no action |
| `categoria_conta(escritorio_id)` | `escritorio(id)` | `categoria_conta_escritorio_id_escritorio_id_fk` | no action |
| `categoria_conta(escritorio_id, tipo_conta_id)` | `tipo_conta(escritorio_id, id)` | `categoria_conta_tipo_fk` | no action |
| `cep_cache(cidade_id)` | `cidade(id)` | `cep_cache_cidade_id_cidade_id_fk` | no action |
| `cidade(estado_id)` | `estado(id)` | `cidade_estado_id_estado_id_fk` | no action |
| `classificacoes(escritorio_id)` | `escritorio(id)` | `classificacoes_escritorio_id_escritorio_id_fk` | no action |
| `classificacoes_cliente(escritorio_id)` | `escritorio(id)` | `classificacoes_cliente_escritorio_id_escritorio_id_fk` | no action |
| `classificacoes_cliente(escritorio_id, pessoa_id)` | `pessoa(escritorio_id, id)` | `classificacoes_cliente_pessoa_fk` | no action |
| `classificacoes_cliente(escritorio_id, classificacoes_id)` | `classificacoes(escritorio_id, id)` | `classificacoes_cliente_tipo_fk` | no action |
| `classificacoes_contraparte(escritorio_id, classificacoes_contraparte_dados_id)` | `classificacoes_contraparte_dados(escritorio_id, id)` | `classificacoes_contraparte_classificacao_fk` | no action |
| `classificacoes_contraparte(escritorio_id)` | `escritorio(id)` | `classificacoes_contraparte_escritorio_id_escritorio_id_fk` | no action |
| `classificacoes_contraparte(escritorio_id, pessoa_id)` | `pessoa(escritorio_id, id)` | `classificacoes_contraparte_pessoa_fk` | no action |
| `classificacoes_contraparte(escritorio_id, contraparte_id)` | `contraparte(escritorio_id, id)` | `classificacoes_contraparte_vinculo_fk` | no action |
| `classificacoes_contraparte_dados(escritorio_id)` | `escritorio(id)` | `classificacoes_contraparte_dados_escritorio_id_escritorio_id_fk` | no action |
| `clones(escritorio_id)` | `escritorio(id)` | `clones_escritorio_id_escritorio_id_fk` | no action |
| `compromisso(escritorio_id, agenda_id)` | `agenda(escritorio_id, id)` | `compromisso_agenda_fk` | no action |
| `compromisso(escritorio_id)` | `escritorio(id)` | `compromisso_escritorio_id_escritorio_id_fk` | no action |
| `compromisso(escritorio_id, tipo_compromisso_id)` | `tipo_compromisso(escritorio_id, id)` | `compromisso_tipo_fk` | no action |
| `compromisso_historico(escritorio_id, agenda_id)` | `agenda(escritorio_id, id)` | `compromisso_hist_agenda_fk` | no action |
| `compromisso_historico(escritorio_id, tipo_compromisso_id)` | `tipo_compromisso(escritorio_id, id)` | `compromisso_hist_tipo_fk` | no action |
| `compromisso_historico(escritorio_id)` | `escritorio(id)` | `compromisso_historico_escritorio_id_escritorio_id_fk` | no action |
| `config_busca_a_partir(escritorio_id)` | `escritorio(id)` | `config_busca_a_partir_escritorio_id_escritorio_id_fk` | no action |
| `config_busca_prazo(escritorio_id)` | `escritorio(id)` | `config_busca_prazo_escritorio_id_escritorio_id_fk` | no action |
| `config_busca_prazo(escritorio_id, config_busca_a_partir_id)` | `config_busca_a_partir(escritorio_id, id)` | `config_busca_prazo_inicio_fk` | no action |
| `config_busca_prazo(escritorio_id, tipo_prazo_id)` | `tipo_prazo(escritorio_id, id)` | `config_busca_prazo_tipo_fk` | no action |
| `config_busca_prazo_texto(escritorio_id, config_busca_prazo_id)` | `config_busca_prazo(escritorio_id, id)` | `config_busca_prazo_texto_config_fk` | no action |
| `config_busca_prazo_texto(escritorio_id)` | `escritorio(id)` | `config_busca_prazo_texto_escritorio_id_escritorio_id_fk` | no action |
| `conta(escritorio_id, agendamento_id)` | `agendamento(escritorio_id, id)` | `conta_agendamento_fk` | no action |
| `conta(escritorio_id, atendimento_id)` | `atendimento(escritorio_id, id)` | `conta_atendimento_fk` | no action |
| `conta(escritorio_id, conta_caixa_id)` | `conta_caixa(escritorio_id, id)` | `conta_caixa_prevista_fk` | no action |
| `conta(escritorio_id, categoria_conta_id)` | `categoria_conta(escritorio_id, id)` | `conta_categoria_fk` | no action |
| `conta(escritorio_id, contrato_id)` | `contrato(escritorio_id, id)` | `conta_contrato_fk` | no action |
| `conta(escritorio_id, tipo_documento_financeiro_id)` | `tipo_documento_financeiro(escritorio_id, id)` | `conta_documento_fk` | no action |
| `conta(escritorio_id)` | `escritorio(id)` | `conta_escritorio_id_escritorio_id_fk` | no action |
| `conta(escritorio_id, conta_origem_id)` | `conta(escritorio_id, id)` | `conta_origem_fk` | no action |
| `conta(escritorio_id, pessoa_id)` | `pessoa(escritorio_id, id)` | `conta_pessoa_fk` | no action |
| `conta(escritorio_id, processo_id)` | `processo(escritorio_id, id)` | `conta_processo_fk` | no action |
| `conta(escritorio_id, profissional_id)` | `pessoa(escritorio_id, id)` | `conta_profissional_fk` | no action |
| `conta(escritorio_id, requisicao_pagamento_id)` | `requisicao_pagamento(escritorio_id, id)` | `conta_requisicao_fk` | no action |
| `conta(escritorio_id, tipo_conta_id)` | `tipo_conta(escritorio_id, id)` | `conta_tipo_fk` | no action |
| `conta_caixa(banco_id)` | `banco(id)` | `conta_caixa_banco_id_banco_id_fk` | no action |
| `conta_caixa(escritorio_id)` | `escritorio(id)` | `conta_caixa_escritorio_id_escritorio_id_fk` | no action |
| `conta_caixa(escritorio_id, tipo_conta_caixa_id)` | `tipo_conta_caixa(escritorio_id, id)` | `conta_caixa_tipo_fk` | no action |
| `conta_profissional(escritorio_id, conta_id)` | `conta(escritorio_id, id)` | `conta_profissional_conta_fk` | no action |
| `conta_profissional(escritorio_id)` | `escritorio(id)` | `conta_profissional_escritorio_id_escritorio_id_fk` | no action |
| `conta_profissional(escritorio_id, pessoa_id)` | `pessoa(escritorio_id, id)` | `conta_profissional_pessoa_fk` | no action |
| `contraparte(escritorio_id)` | `escritorio(id)` | `contraparte_escritorio_id_escritorio_id_fk` | no action |
| `contraparte(escritorio_id, pessoa_id)` | `pessoa(escritorio_id, id)` | `contraparte_pessoa_fk` | no action |
| `contraparte(escritorio_id, processo_id)` | `processo(escritorio_id, id)` | `contraparte_processo_fk` | no action |
| `contrato(escritorio_id, area_id)` | `area(escritorio_id, id)` | `contrato_area_fk` | no action |
| `contrato(escritorio_id, assunto_id)` | `assunto(escritorio_id, id)` | `contrato_assunto_fk` | no action |
| `contrato(escritorio_id, envolvimento_id)` | `envolvimento(escritorio_id, id)` | `contrato_envolvimento_fk` | no action |
| `contrato(escritorio_id)` | `escritorio(id)` | `contrato_escritorio_id_escritorio_id_fk` | no action |
| `contrato(escritorio_id, contrato_status_id)` | `contrato_status(escritorio_id, id)` | `contrato_status_fk` | no action |
| `contrato(escritorio_id, tipo_processo_id)` | `tipo_processo(escritorio_id, id)` | `contrato_tipo_processo_fk` | no action |
| `contrato_config(escritorio_id)` | `escritorio(id)` | `contrato_config_escritorio_id_escritorio_id_fk` | no action |
| `contrato_config(escritorio_id, pessoa_escritorio_id)` | `pessoa(escritorio_id, id)` | `contrato_config_pessoa_fk` | no action |
| `contrato_documento(escritorio_id, contrato_id)` | `contrato(escritorio_id, id)` | `contrato_documento_contrato_fk` | no action |
| `contrato_documento(escritorio_id, arquivo_docx_id)` | `arquivo(escritorio_id, id)` | `contrato_documento_docx_fk` | no action |
| `contrato_documento(escritorio_id)` | `escritorio(id)` | `contrato_documento_escritorio_id_escritorio_id_fk` | no action |
| `contrato_documento(escritorio_id, modelo_documento_id)` | `modelo_documento(escritorio_id, id)` | `contrato_documento_modelo_fk` | no action |
| `contrato_documento(escritorio_id, arquivo_pdf_id)` | `arquivo(escritorio_id, id)` | `contrato_documento_pdf_fk` | no action |
| `contrato_pagamento_evento(escritorio_id)` | `escritorio(id)` | `contrato_pagamento_evento_escritorio_id_escritorio_id_fk` | no action |
| `contrato_pagamento_indexador(escritorio_id)` | `escritorio(id)` | `contrato_pagamento_indexador_escritorio_id_escritorio_id_fk` | no action |
| `contrato_pagamento_opcao(escritorio_id)` | `escritorio(id)` | `contrato_pagamento_opcao_escritorio_id_escritorio_id_fk` | no action |
| `contrato_pagamento_parcela(escritorio_id, contrato_id)` | `contrato(escritorio_id, id)` | `contrato_pagamento_parcela_contrato_fk` | no action |
| `contrato_pagamento_parcela(escritorio_id)` | `escritorio(id)` | `contrato_pagamento_parcela_escritorio_id_escritorio_id_fk` | no action |
| `contrato_pagamento_parcela(escritorio_id, contrato_evento_id)` | `contrato_pagamento_evento(escritorio_id, id)` | `contrato_pagamento_parcela_evento_fk` | no action |
| `contrato_pagamento_parcela(escritorio_id, contrato_indexador_id)` | `contrato_pagamento_indexador(escritorio_id, id)` | `contrato_pagamento_parcela_indexador_fk` | no action |
| `contrato_pagamento_parcela(escritorio_id, contrato_opcao_pagamento_id)` | `contrato_pagamento_opcao(escritorio_id, id)` | `contrato_pagamento_parcela_opcao_fk` | no action |
| `contrato_pagamento_parcela(escritorio_id, status_contrato_pagamento_id)` | `status_contrato_pagamento(escritorio_id, id)` | `contrato_pagamento_parcela_status_fk` | no action |
| `contrato_pagamento_parcela(escritorio_id, unidade_indexador_id)` | `unidade_indexador(escritorio_id, id)` | `contrato_pagamento_parcela_unidade_fk` | no action |
| `contrato_pessoa(escritorio_id, cliente_id)` | `pessoa(escritorio_id, id)` | `contrato_pessoa_cliente_fk` | no action |
| `contrato_pessoa(escritorio_id, contrato_id)` | `contrato(escritorio_id, id)` | `contrato_pessoa_contrato_fk` | no action |
| `contrato_pessoa(escritorio_id)` | `escritorio(id)` | `contrato_pessoa_escritorio_id_escritorio_id_fk` | no action |
| `contrato_processo(escritorio_id, contrato_id)` | `contrato(escritorio_id, id)` | `contrato_processo_contrato_fk` | no action |
| `contrato_processo(escritorio_id)` | `escritorio(id)` | `contrato_processo_escritorio_id_escritorio_id_fk` | no action |
| `contrato_processo(escritorio_id, processo_id)` | `processo(escritorio_id, id)` | `contrato_processo_processo_fk` | no action |
| `contrato_repasse(escritorio_id, contrato_id)` | `contrato(escritorio_id, id)` | `contrato_repasse_contrato_fk` | no action |
| `contrato_repasse(escritorio_id)` | `escritorio(id)` | `contrato_repasse_escritorio_id_escritorio_id_fk` | no action |
| `contrato_repasse(escritorio_id, pessoa_id)` | `pessoa(escritorio_id, id)` | `contrato_repasse_pessoa_fk` | no action |
| `contrato_representante(escritorio_id, contrato_id)` | `contrato(escritorio_id, id)` | `contrato_representante_contrato_fk` | no action |
| `contrato_representante(escritorio_id)` | `escritorio(id)` | `contrato_representante_escritorio_id_escritorio_id_fk` | no action |
| `contrato_representante(escritorio_id, representante_id)` | `pessoa(escritorio_id, id)` | `contrato_representante_pessoa_fk` | no action |
| `contrato_status(escritorio_id)` | `escritorio(id)` | `contrato_status_escritorio_id_escritorio_id_fk` | no action |
| `conversao_documento(escritorio_id)` | `escritorio(id)` | `conversao_documento_escritorio_id_escritorio_id_fk` | no action |
| `conversao_documento(solicitante_id)` | `usuario(id)` | `conversao_documento_solicitante_id_usuario_id_fk` | no action |
| `convidado(escritorio_id, agenda_id)` | `agenda(escritorio_id, id)` | `convidado_agenda_fk` | no action |
| `convidado(escritorio_id, agendamento_id)` | `agendamento(escritorio_id, id)` | `convidado_agendamento_fk` | no action |
| `convidado(escritorio_id)` | `escritorio(id)` | `convidado_escritorio_id_escritorio_id_fk` | no action |
| `convidado_compromisso(escritorio_id, agenda_id)` | `agenda(escritorio_id, id)` | `convidado_compromisso_agenda_fk` | no action |
| `convidado_compromisso(escritorio_id)` | `escritorio(id)` | `convidado_compromisso_escritorio_id_escritorio_id_fk` | no action |
| `convidado_compromisso(escritorio_id, compromisso_id)` | `compromisso(escritorio_id, id)` | `convidado_compromisso_registro_fk` | no action |
| `documento(escritorio_id, atendimento_id)` | `atendimento(escritorio_id, id)` | `documento_atendimento_fk` | no action |
| `documento(escritorio_id, arquivo_docx_id)` | `arquivo(escritorio_id, id)` | `documento_docx_fk` | no action |
| `documento(escritorio_id)` | `escritorio(id)` | `documento_escritorio_id_escritorio_id_fk` | no action |
| `documento(escritorio_id, modelo_documento_id)` | `modelo_documento(escritorio_id, id)` | `documento_modelo_fk` | no action |
| `documento(escritorio_id, arquivo_pdf_id)` | `arquivo(escritorio_id, id)` | `documento_pdf_fk` | no action |
| `documento(escritorio_id, procedimento_id)` | `procedimento(escritorio_id, id)` | `documento_procedimento_fk` | no action |
| `documento_base_contrato(escritorio_id, area_id)` | `area(escritorio_id, id)` | `documento_base_contrato_area_fk` | no action |
| `documento_base_contrato(escritorio_id)` | `escritorio(id)` | `documento_base_contrato_escritorio_id_escritorio_id_fk` | no action |
| `documento_base_contrato(escritorio_id, modelo_documento_id)` | `modelo_documento(escritorio_id, id)` | `documento_base_contrato_modelo_fk` | no action |
| `email_anexo(escritorio_id, arquivo_id)` | `arquivo(escritorio_id, id)` | `email_anexo_arquivo_fk` | no action |
| `email_anexo(escritorio_id)` | `escritorio(id)` | `email_anexo_escritorio_id_escritorio_id_fk` | no action |
| `email_assinatura(escritorio_id)` | `escritorio(id)` | `email_assinatura_escritorio_id_escritorio_id_fk` | no action |
| `email_assinatura_versao(escritorio_id, arquivo_id)` | `arquivo(escritorio_id, id)` | `email_assinatura_versao_arquivo_fk` | no action |
| `email_assinatura_versao(escritorio_id, assinatura_id)` | `email_assinatura(escritorio_id, id)` | `email_assinatura_versao_assinatura_fk` | no action |
| `email_assinatura_versao(escritorio_id)` | `escritorio(id)` | `email_assinatura_versao_escritorio_id_escritorio_id_fk` | no action |
| `email_envio(escritorio_id)` | `escritorio(id)` | `email_envio_escritorio_id_escritorio_id_fk` | no action |
| `email_envio(escritorio_id, mensagem_saida_id)` | `mensagem_saida(escritorio_id, id)` | `email_envio_saida_fk` | no action |
| `envolvimento(escritorio_id)` | `escritorio(id)` | `envolvimento_escritorio_id_escritorio_id_fk` | no action |
| `envolvimento(escritorio_id, tipo_processo_id)` | `tipo_processo(escritorio_id, id)` | `envolvimento_tipo_processo_fk` | no action |
| `escritorio(cidade_id)` | `cidade(id)` | `escritorio_cidade_id_cidade_id_fk` | no action |
| `escritorio_integracao(escritorio_id)` | `escritorio(id)` | `escritorio_integracao_escritorio_id_escritorio_id_fk` | no action |
| `escritorio_parceiro(escritorio_id)` | `escritorio(id)` | `escritorio_parceiro_escritorio_id_escritorio_id_fk` | no action |
| `escritorio_parceiro(escritorio_id, parceiro_id)` | `parceiro(escritorio_id, id)` | `escritorio_parceiro_parceiro_fk` | no action |
| `especialidade(escritorio_id)` | `escritorio(id)` | `especialidade_escritorio_id_escritorio_id_fk` | no action |
| `estado_agenda(escritorio_id)` | `escritorio(id)` | `estado_agenda_escritorio_id_escritorio_id_fk` | no action |
| `estado_agendamento(escritorio_id)` | `escritorio(id)` | `estado_agendamento_escritorio_id_escritorio_id_fk` | no action |
| `estado_agendamento(escritorio_id, estado_agenda_id)` | `estado_agenda(escritorio_id, id)` | `estado_agendamento_estado_fk` | no action |
| `estado_agendamento(escritorio_id, agendamento_id)` | `agendamento(escritorio_id, id)` | `estado_agendamento_registro_fk` | no action |
| `estado_agendamento(usuario_id)` | `usuario(id)` | `estado_agendamento_usuario_id_usuario_id_fk` | no action |
| `etapa_palavras_chaves(escritorio_id)` | `escritorio(id)` | `etapa_palavras_chaves_escritorio_id_escritorio_id_fk` | no action |
| `etapa_palavras_chaves(escritorio_id, publicacao_etapa_id)` | `publicacao_etapa(escritorio_id, id)` | `palavra_chave_etapa_fk` | no action |
| `extrato(escritorio_id, conta_caixa_id)` | `conta_caixa(escritorio_id, id)` | `extrato_caixa_fk` | no action |
| `extrato(escritorio_id, categoria_conta_id)` | `categoria_conta(escritorio_id, id)` | `extrato_categoria_fk` | no action |
| `extrato(escritorio_id)` | `escritorio(id)` | `extrato_escritorio_id_escritorio_id_fk` | no action |
| `extrato(escritorio_id, estorno_de_id)` | `extrato(escritorio_id, id)` | `extrato_estorno_fk` | no action |
| `extrato(escritorio_id, lancamento_id)` | `lancamento(escritorio_id, id)` | `extrato_lancamento_fk` | no action |
| `extrato(escritorio_id, lote_pagamento_id)` | `lote_pagamento(escritorio_id, id)` | `extrato_lote_fk` | no action |
| `extrato(escritorio_id, tipo_extrato_id)` | `tipo_extrato(escritorio_id, id)` | `extrato_tipo_fk` | no action |
| `extrato(escritorio_id, transferencia_conta_caixa_id)` | `conta_caixa(escritorio_id, id)` | `extrato_transferencia_caixa_fk` | no action |
| `extrato(escritorio_id, extrato_vinculado)` | `extrato(escritorio_id, id)` | `extrato_vinculado_fk` | no action |
| `financeiro_configuracao(escritorio_id, repasse_categoria_conta_id)` | `categoria_conta(escritorio_id, id)` | `financeiro_config_categoria_fk` | no action |
| `financeiro_configuracao(escritorio_id, repasse_tipo_documento_id)` | `tipo_documento_financeiro(escritorio_id, id)` | `financeiro_config_doc_fk` | no action |
| `financeiro_configuracao(escritorio_id)` | `escritorio(id)` | `financeiro_configuracao_escritorio_id_escritorio_id_fk` | no action |
| `grupo_programa(grupo_id)` | `grupo(id)` | `grupo_programa_grupo_id_grupo_id_fk` | no action |
| `grupo_programa(programa_id)` | `programa(id)` | `grupo_programa_programa_id_programa_id_fk` | no action |
| `job_execucao(escritorio_id)` | `escritorio(id)` | `job_execucao_escritorio_id_escritorio_id_fk` | no action |
| `jornal(escritorio_id)` | `escritorio(id)` | `jornal_escritorio_id_escritorio_id_fk` | no action |
| `lancamento(cheque_banco_id)` | `banco(id)` | `lancamento_cheque_banco_id_banco_id_fk` | no action |
| `lancamento(escritorio_id, conta_id)` | `conta(escritorio_id, id)` | `lancamento_conta_fk` | no action |
| `lancamento(escritorio_id, contrato_parcela_id)` | `contrato_pagamento_parcela(escritorio_id, id)` | `lancamento_contrato_parcela_fk` | no action |
| `lancamento(escritorio_id)` | `escritorio(id)` | `lancamento_escritorio_id_escritorio_id_fk` | no action |
| `lancamento(escritorio_id, extrato_id)` | `extrato(escritorio_id, id)` | `lancamento_extrato_fk` | no action |
| `lancamento(escritorio_id, tipo_pagamento_id)` | `tipo_pagamento(escritorio_id, id)` | `lancamento_tipo_pagamento_fk` | no action |
| `lancamento_profissional(escritorio_id, lancamento_id)` | `lancamento(escritorio_id, id)` | `lanc_prof_lancamento_fk` | no action |
| `lancamento_profissional(escritorio_id, pessoa_id)` | `pessoa(escritorio_id, id)` | `lanc_prof_pessoa_fk` | no action |
| `lancamento_profissional(escritorio_id)` | `escritorio(id)` | `lancamento_profissional_escritorio_id_escritorio_id_fk` | no action |
| `lancamento_profissional_ajuste(escritorio_id, extrato_id)` | `extrato(escritorio_id, id)` | `lanc_prof_ajuste_extrato_fk` | no action |
| `lancamento_profissional_ajuste(escritorio_id, lancamento_profissional_id)` | `lancamento_profissional(escritorio_id, id)` | `lanc_prof_ajuste_profissional_fk` | no action |
| `lancamento_profissional_ajuste(escritorio_id)` | `escritorio(id)` | `lancamento_profissional_ajuste_escritorio_id_escritorio_id_fk` | no action |
| `levantamento_conta_cliente(escritorio_id)` | `escritorio(id)` | `levantamento_conta_cliente_escritorio_id_escritorio_id_fk` | no action |
| `levantamento_conta_cliente(escritorio_id, levantamento_financeiro_id)` | `levantamento_financeiro(escritorio_id, id)` | `levantamento_conta_cliente_ficha_fk` | cascade |
| `levantamento_conta_cliente(escritorio_id, conta_pagar_id)` | `conta(escritorio_id, id)` | `levantamento_conta_cliente_pagar_fk` | cascade |
| `levantamento_conta_cliente(escritorio_id, lancamento_pagar_id)` | `lancamento(escritorio_id, id)` | `levantamento_conta_cliente_parcela_pagar_fk` | set null |
| `levantamento_conta_cliente(escritorio_id, lancamento_receber_id)` | `lancamento(escritorio_id, id)` | `levantamento_conta_cliente_parcela_receber_fk` | no action |
| `levantamento_conta_cliente(escritorio_id, conta_receber_id)` | `conta(escritorio_id, id)` | `levantamento_conta_cliente_receber_fk` | cascade |
| `levantamento_financeiro(escritorio_id, beneficiario_credito_id)` | `beneficiario_credito(escritorio_id, id)` | `levantamento_beneficiario_fk` | no action |
| `levantamento_financeiro(escritorio_id, conta_caixa_id)` | `conta_caixa(escritorio_id, id)` | `levantamento_caixa_fk` | no action |
| `levantamento_financeiro(escritorio_id, cliente_categoria_conta_id)` | `categoria_conta(escritorio_id, id)` | `levantamento_cliente_categoria_fk` | no action |
| `levantamento_financeiro(escritorio_id, cliente_tipo_documento_id)` | `tipo_documento_financeiro(escritorio_id, id)` | `levantamento_cliente_documento_fk` | no action |
| `levantamento_financeiro(escritorio_id, requisicao_pagamento_cliente_id)` | `requisicao_pagamento_cliente(escritorio_id, id)` | `levantamento_cliente_fk` | no action |
| `levantamento_financeiro(escritorio_id, cliente_tipo_pagamento_id)` | `tipo_pagamento(escritorio_id, id)` | `levantamento_cliente_tipo_pagamento_fk` | no action |
| `levantamento_financeiro(escritorio_id, contrato_id)` | `contrato(escritorio_id, id)` | `levantamento_contrato_fk` | no action |
| `levantamento_financeiro(escritorio_id)` | `escritorio(id)` | `levantamento_financeiro_escritorio_id_escritorio_id_fk` | no action |
| `levantamento_financeiro(escritorio_id, requisicao_pagamento_etapa3_id)` | `requisicao_pagamento_etapa3(escritorio_id, id)` | `levantamento_pagamento_fk` | no action |
| `levantamento_financeiro(escritorio_id, conta_pagar_id)` | `conta(escritorio_id, id)` | `levantamento_pagar_fk` | no action |
| `levantamento_financeiro(escritorio_id, parceria_levantamento_id)` | `parceria_levantamento(escritorio_id, id)` | `levantamento_parceria_fk` | no action |
| `levantamento_financeiro(escritorio_id, processo_id)` | `processo(escritorio_id, id)` | `levantamento_processo_fk` | no action |
| `levantamento_financeiro(escritorio_id, conta_receber_id)` | `conta(escritorio_id, id)` | `levantamento_receber_fk` | no action |
| `levantamento_financeiro(escritorio_id, requisicao_pagamento_id)` | `requisicao_pagamento(escritorio_id, id)` | `levantamento_requisicao_fk` | no action |
| `levantamento_financeiro_repasse(escritorio_id)` | `escritorio(id)` | `levantamento_financeiro_repasse_escritorio_id_escritorio_id_fk` | no action |
| `levantamento_financeiro_repasse(escritorio_id, levantamento_financeiro_id)` | `levantamento_financeiro(escritorio_id, id)` | `levantamento_repasse_ficha_fk` | cascade |
| `levantamento_financeiro_repasse(escritorio_id, pessoa_id)` | `pessoa(escritorio_id, id)` | `levantamento_repasse_pessoa_fk` | no action |
| `log_acesso(escritorio_id)` | `escritorio(id)` | `log_acesso_escritorio_id_escritorio_id_fk` | no action |
| `log_acesso(usuario_id)` | `usuario(id)` | `log_acesso_usuario_id_usuario_id_fk` | no action |
| `lote_pagamento(escritorio_id, conta_caixa_id)` | `conta_caixa(escritorio_id, id)` | `lote_pagamento_caixa_fk` | no action |
| `lote_pagamento(escritorio_id)` | `escritorio(id)` | `lote_pagamento_escritorio_id_escritorio_id_fk` | no action |
| `lote_pagamento(escritorio_id, pessoa_id)` | `pessoa(escritorio_id, id)` | `lote_pagamento_pessoa_fk` | no action |
| `lote_pagamento(escritorio_id, tipo_conta_id)` | `tipo_conta(escritorio_id, id)` | `lote_pagamento_tipo_conta_fk` | no action |
| `lote_pagamento(escritorio_id, tipo_pagamento_id)` | `tipo_pagamento(escritorio_id, id)` | `lote_pagamento_tipo_pgto_fk` | no action |
| `lote_pagamento_item(escritorio_id)` | `escritorio(id)` | `lote_pagamento_item_escritorio_id_escritorio_id_fk` | no action |
| `lote_pagamento_item(escritorio_id, extrato_id)` | `extrato(escritorio_id, id)` | `lote_pgto_item_extrato_fk` | no action |
| `lote_pagamento_item(escritorio_id, lancamento_id)` | `lancamento(escritorio_id, id)` | `lote_pgto_item_lancamento_fk` | no action |
| `lote_pagamento_item(escritorio_id, lote_pagamento_id)` | `lote_pagamento(escritorio_id, id)` | `lote_pgto_item_lote_fk` | no action |
| `lote_pagamento_item_historico(escritorio_id, lote_pagamento_id)` | `lote_pagamento(escritorio_id, id)` | `lote_item_hist_lote_fk` | no action |
| `lote_pagamento_item_historico(escritorio_id)` | `escritorio(id)` | `lote_pagamento_item_historico_escritorio_id_escritorio_id_fk` | no action |
| `mensagem(escritorio_id, agendamento_id)` | `agendamento(escritorio_id, id)` | `mensagem_agendamento_local_fk` | no action |
| `mensagem(escritorio_id, assinatura_id)` | `email_assinatura_versao(escritorio_id, id)` | `mensagem_assinatura_local_fk` | no action |
| `mensagem(escritorio_id)` | `escritorio(id)` | `mensagem_escritorio_id_escritorio_id_fk` | no action |
| `mensagem(escritorio_id, template_escritorio_id)` | `template_escritorio(escritorio_id, id)` | `mensagem_template_local_fk` | no action |
| `mensagem(usuario_id)` | `usuario(id)` | `mensagem_usuario_id_usuario_id_fk` | no action |
| `mensagem_acao(escritorio_id, mensagem_id)` | `mensagem(escritorio_id, id)` | `mensagem_acao_envio_local_fk` | cascade |
| `mensagem_acao(escritorio_id)` | `escritorio(id)` | `mensagem_acao_escritorio_id_escritorio_id_fk` | no action |
| `mensagem_agendada(escritorio_id, agendamento_id)` | `agendamento(escritorio_id, id)` | `mensagem_agendada_agenda_local_fk` | cascade |
| `mensagem_agendada(escritorio_id, assinatura_id)` | `email_assinatura_versao(escritorio_id, id)` | `mensagem_agendada_assinatura_local_fk` | no action |
| `mensagem_agendada(escritorio_id, mensagem_id)` | `mensagem(escritorio_id, id)` | `mensagem_agendada_envio_local_fk` | no action |
| `mensagem_agendada(escritorio_id)` | `escritorio(id)` | `mensagem_agendada_escritorio_id_escritorio_id_fk` | no action |
| `mensagem_agendada(escritorio_id, template_escritorio_id)` | `template_escritorio(escritorio_id, id)` | `mensagem_agendada_template_local_fk` | no action |
| `mensagem_agendada(usuario_id)` | `usuario(id)` | `mensagem_agendada_usuario_id_usuario_id_fk` | no action |
| `mensagem_agendada_anexo(escritorio_id, arquivo_id)` | `arquivo(escritorio_id, id)` | `mensagem_agendada_anexo_arquivo_local_fk` | no action |
| `mensagem_agendada_anexo(escritorio_id)` | `escritorio(id)` | `mensagem_agendada_anexo_escritorio_id_escritorio_id_fk` | no action |
| `mensagem_agendada_anexo(escritorio_id, mensagem_agendada_id)` | `mensagem_agendada(escritorio_id, id)` | `mensagem_agendada_anexo_msg_local_fk` | cascade |
| `mensagem_anexo(escritorio_id, arquivo_id)` | `arquivo(escritorio_id, id)` | `mensagem_anexo_arquivo_local_fk` | no action |
| `mensagem_anexo(escritorio_id, mensagem_id)` | `mensagem(escritorio_id, id)` | `mensagem_anexo_envio_local_fk` | cascade |
| `mensagem_anexo(escritorio_id)` | `escritorio(id)` | `mensagem_anexo_escritorio_id_escritorio_id_fk` | no action |
| `mensagem_saida(escritorio_id)` | `escritorio(id)` | `mensagem_saida_escritorio_id_escritorio_id_fk` | no action |
| `modelo_doc_aplicacao(escritorio_id)` | `escritorio(id)` | `modelo_doc_aplicacao_escritorio_id_escritorio_id_fk` | no action |
| `modelo_doc_aplicacao(escritorio_id, modelo_documento_id)` | `modelo_documento(escritorio_id, id)` | `modelo_doc_aplicacao_modelo_fk` | no action |
| `modelo_doc_aplicacao(escritorio_id, tipo_aplicacao_id)` | `modelo_doc_tipo_aplicacao(escritorio_id, id)` | `modelo_doc_aplicacao_tipo_fk` | no action |
| `modelo_doc_tipo_aplicacao(escritorio_id)` | `escritorio(id)` | `modelo_doc_tipo_aplicacao_escritorio_id_escritorio_id_fk` | no action |
| `modelo_documento(escritorio_id)` | `escritorio(id)` | `modelo_documento_escritorio_id_escritorio_id_fk` | no action |
| `modelo_documento(escritorio_id, tipo_modelo_documento_id)` | `tipo_modelo_documento(escritorio_id, id)` | `modelo_documento_tipo_fk` | no action |
| `modelo_documento_misto(escritorio_id, arquivo_docx_id)` | `arquivo(escritorio_id, id)` | `modelo_documento_misto_arquivo_fk` | no action |
| `modelo_documento_misto(escritorio_id)` | `escritorio(id)` | `modelo_documento_misto_escritorio_id_escritorio_id_fk` | no action |
| `modelo_documento_misto(escritorio_id, modelo_documento_id)` | `modelo_documento(escritorio_id, id)` | `modelo_documento_misto_modelo_fk` | no action |
| `modelo_documento_pf(escritorio_id, arquivo_docx_id)` | `arquivo(escritorio_id, id)` | `modelo_documento_pf_arquivo_fk` | no action |
| `modelo_documento_pf(escritorio_id)` | `escritorio(id)` | `modelo_documento_pf_escritorio_id_escritorio_id_fk` | no action |
| `modelo_documento_pf(escritorio_id, modelo_documento_id)` | `modelo_documento(escritorio_id, id)` | `modelo_documento_pf_modelo_fk` | no action |
| `modelo_documento_pfrep(escritorio_id, arquivo_docx_id)` | `arquivo(escritorio_id, id)` | `modelo_documento_pfrep_arquivo_fk` | no action |
| `modelo_documento_pfrep(escritorio_id)` | `escritorio(id)` | `modelo_documento_pfrep_escritorio_id_escritorio_id_fk` | no action |
| `modelo_documento_pfrep(escritorio_id, modelo_documento_id)` | `modelo_documento(escritorio_id, id)` | `modelo_documento_pfrep_modelo_fk` | no action |
| `modelo_documento_pj(escritorio_id, arquivo_docx_id)` | `arquivo(escritorio_id, id)` | `modelo_documento_pj_arquivo_fk` | no action |
| `modelo_documento_pj(escritorio_id)` | `escritorio(id)` | `modelo_documento_pj_escritorio_id_escritorio_id_fk` | no action |
| `modelo_documento_pj(escritorio_id, modelo_documento_id)` | `modelo_documento(escritorio_id, id)` | `modelo_documento_pj_modelo_fk` | no action |
| `notificacao(escritorio_id)` | `escritorio(id)` | `notificacao_escritorio_id_escritorio_id_fk` | no action |
| `notificacao(usuario_id)` | `usuario(id)` | `notificacao_usuario_id_usuario_id_fk` | no action |
| `padrao_atend_modelo_doc(escritorio_id)` | `escritorio(id)` | `padrao_atend_modelo_doc_escritorio_id_escritorio_id_fk` | no action |
| `padrao_atend_modelo_doc(escritorio_id, modelo_documento_id)` | `modelo_documento(escritorio_id, id)` | `padrao_atend_modelo_doc_modelo_fk` | no action |
| `padrao_atend_modelo_doc(escritorio_id, tipo_padrao_doc_atendimento_id)` | `padrao_atendimento_documento(escritorio_id, id)` | `padrao_atend_modelo_doc_padrao_fk` | no action |
| `padrao_atendimento_documento(escritorio_id)` | `escritorio(id)` | `padrao_atendimento_documento_escritorio_id_escritorio_id_fk` | no action |
| `parceiro(escritorio_id)` | `escritorio(id)` | `parceiro_escritorio_id_escritorio_id_fk` | no action |
| `parceiro(escritorio_id, pessoa_id)` | `pessoa(escritorio_id, id)` | `parceiro_pessoa_fk` | no action |
| `parceria_levantamento(escritorio_id)` | `escritorio(id)` | `parceria_levantamento_escritorio_id_escritorio_id_fk` | no action |
| `parceria_levantamento_participante(escritorio_id)` | `escritorio(id)` | `parceria_participante_escritorio_fk` | no action |
| `parceria_levantamento_participante(escritorio_id, parceria_levantamento_id)` | `parceria_levantamento(escritorio_id, id)` | `parceria_participante_parceria_fk` | cascade |
| `parceria_levantamento_participante(escritorio_id, pessoa_id)` | `pessoa(escritorio_id, id)` | `parceria_participante_pessoa_fk` | no action |
| `pessoa(escritorio_id, assinatura_arquivo_id)` | `arquivo(escritorio_id, id)` | `pessoa_assinatura_arquivo_fk` | no action |
| `pessoa(escritorio_id)` | `escritorio(id)` | `pessoa_escritorio_id_escritorio_id_fk` | no action |
| `pessoa(estado_civil_id)` | `estado_civil(id)` | `pessoa_estado_civil_id_estado_civil_id_fk` | no action |
| `pessoa(escritorio_id, foto_arquivo_id)` | `arquivo(escritorio_id, id)` | `pessoa_foto_arquivo_fk` | no action |
| `pessoa(nacionalidade_id)` | `nacionalidade(id)` | `pessoa_nacionalidade_id_nacionalidade_id_fk` | no action |
| `pessoa(sexo_id)` | `sexo(id)` | `pessoa_sexo_id_sexo_id_fk` | no action |
| `pessoa(escritorio_id, situacao_profissional_id)` | `situacao_profissional(escritorio_id, id)` | `pessoa_situacao_profissional_fk` | no action |
| `pessoa(escritorio_id, tipo_pessoa_id)` | `tipo_pessoa(escritorio_id, id)` | `pessoa_tipo_fk` | no action |
| `pessoa(escritorio_id, tipo_profissional_id)` | `tipo_profissional(escritorio_id, id)` | `pessoa_tipo_profissional_fk` | no action |
| `pessoa_contato(escritorio_id)` | `escritorio(id)` | `pessoa_contato_escritorio_id_escritorio_id_fk` | no action |
| `pessoa_contato(escritorio_id, pessoa_id)` | `pessoa(escritorio_id, id)` | `pessoa_contato_pessoa_fk` | no action |
| `pessoa_contato(escritorio_id, representante_id)` | `pessoa(escritorio_id, id)` | `pessoa_contato_representante_fk` | no action |
| `pessoa_endereco(cidade_id)` | `cidade(id)` | `pessoa_endereco_cidade_id_cidade_id_fk` | no action |
| `pessoa_endereco(escritorio_id)` | `escritorio(id)` | `pessoa_endereco_escritorio_id_escritorio_id_fk` | no action |
| `pessoa_endereco(escritorio_id, pessoa_id)` | `pessoa(escritorio_id, id)` | `pessoa_endereco_pessoa_fk` | no action |
| `pessoa_especialidade(escritorio_id)` | `escritorio(id)` | `pessoa_especialidade_escritorio_id_escritorio_id_fk` | no action |
| `pessoa_especialidade(escritorio_id, pessoa_id)` | `pessoa(escritorio_id, id)` | `pessoa_especialidade_pessoa_fk` | no action |
| `pessoa_especialidade(escritorio_id, especialidade_id)` | `especialidade(escritorio_id, id)` | `pessoa_especialidade_tipo_fk` | no action |
| `pessoa_grupo(escritorio_id)` | `escritorio(id)` | `pessoa_grupo_escritorio_id_escritorio_id_fk` | no action |
| `pessoa_grupo(escritorio_id, grupo_id)` | `pessoa_papel_tipo(escritorio_id, id)` | `pessoa_grupo_papel_fk` | no action |
| `pessoa_grupo(escritorio_id, pessoa_id)` | `pessoa(escritorio_id, id)` | `pessoa_grupo_pessoa_fk` | no action |
| `pessoa_papel_tipo(escritorio_id)` | `escritorio(id)` | `pessoa_papel_tipo_escritorio_id_escritorio_id_fk` | no action |
| `pessoa_representantes_legais(escritorio_id, pessoa_juridica_id)` | `pessoa(escritorio_id, id)` | `pessoa_representante_representado_fk` | no action |
| `pessoa_representantes_legais(escritorio_id, representante_id)` | `pessoa(escritorio_id, id)` | `pessoa_representante_representante_fk` | no action |
| `pessoa_representantes_legais(escritorio_id)` | `escritorio(id)` | `pessoa_representantes_legais_escritorio_id_escritorio_id_fk` | no action |
| `portal_acesso(escritorio_id)` | `escritorio(id)` | `portal_acesso_escritorio_id_escritorio_id_fk` | no action |
| `portal_acesso(escritorio_id, pessoa_id)` | `pessoa(escritorio_id, id)` | `portal_acesso_pessoa_fk` | no action |
| `preferencia_lista(usuario_id)` | `usuario(id)` | `preferencia_lista_usuario_id_usuario_id_fk` | no action |
| `preferencia_sistema(escritorio_id)` | `escritorio(id)` | `preferencia_sistema_escritorio_id_escritorio_id_fk` | no action |
| `preferencia_sistema(usuario_id, escritorio_id)` | `usuario_escritorio(usuario_id, escritorio_id)` | `preferencia_sistema_usuario_fk` | cascade |
| `procedimento(escritorio_id)` | `escritorio(id)` | `procedimento_escritorio_id_escritorio_id_fk` | no action |
| `procedimento_preco(escritorio_id)` | `escritorio(id)` | `procedimento_preco_escritorio_id_escritorio_id_fk` | no action |
| `procedimento_preco(escritorio_id, parceiro_id)` | `parceiro(escritorio_id, id)` | `procedimento_preco_parceiro_fk` | no action |
| `procedimento_preco(escritorio_id, procedimento_id)` | `procedimento(escritorio_id, id)` | `procedimento_preco_procedimento_fk` | no action |
| `processo(escritorio_id, area_id)` | `area(escritorio_id, id)` | `processo_area_fk` | no action |
| `processo(escritorio_id, assunto_id)` | `assunto(escritorio_id, id)` | `processo_assunto_fk` | no action |
| `processo(comarca_id)` | `comarca(id)` | `processo_comarca_id_comarca_id_fk` | no action |
| `processo(conversao_user_id)` | `usuario(id)` | `processo_conversao_user_id_usuario_id_fk` | no action |
| `processo(escritorio_id, envolvimento_id)` | `envolvimento(escritorio_id, id)` | `processo_envolvimento_fk` | no action |
| `processo(escritorio_id)` | `escritorio(id)` | `processo_escritorio_id_escritorio_id_fk` | no action |
| `processo(foro_id)` | `foro(id)` | `processo_foro_id_foro_id_fk` | no action |
| `processo(orgao_id)` | `orgao(id)` | `processo_orgao_id_orgao_id_fk` | no action |
| `processo(escritorio_id, responsavel_id)` | `pessoa(escritorio_id, id)` | `processo_responsavel_fk` | no action |
| `processo(escritorio_id, status_processual_id)` | `status_processual(escritorio_id, id)` | `processo_status_fk` | no action |
| `processo(escritorio_id, tipo_processo_id)` | `tipo_processo(escritorio_id, id)` | `processo_tipo_fk` | no action |
| `processo(tribunal_id)` | `tribunal(id)` | `processo_tribunal_id_tribunal_id_fk` | no action |
| `processo(vara_id)` | `vara(id)` | `processo_vara_id_vara_id_fk` | no action |
| `processo_publicacoes(escritorio_id, andamento_id)` | `andamento(escritorio_id, id)` | `processo_publicacoes_andamento_fk` | no action |
| `processo_publicacoes(escritorio_id)` | `escritorio(id)` | `processo_publicacoes_escritorio_id_escritorio_id_fk` | no action |
| `processo_publicacoes(escritorio_id, publicacao_etapa_id)` | `publicacao_etapa(escritorio_id, id)` | `processo_publicacoes_etapa_fk` | no action |
| `processo_publicacoes(escritorio_id, processo_id)` | `processo(escritorio_id, id)` | `processo_publicacoes_processo_fk` | no action |
| `processo_publicacoes(escritorio_id, publicacao_id)` | `publicacao(escritorio_id, id)` | `processo_publicacoes_publicacao_fk` | no action |
| `processo_publicacoes_historico(escritorio_id, andamento_id)` | `andamento(escritorio_id, id)` | `proc_pub_hist_andamento_fk` | no action |
| `processo_publicacoes_historico(escritorio_id, publicacao_etapa_id)` | `publicacao_etapa(escritorio_id, id)` | `proc_pub_hist_etapa_fk` | no action |
| `processo_publicacoes_historico(escritorio_id, processo_id)` | `processo(escritorio_id, id)` | `proc_pub_hist_processo_fk` | no action |
| `processo_publicacoes_historico(escritorio_id, publicacao_id)` | `publicacao(escritorio_id, id)` | `proc_pub_hist_publicacao_fk` | no action |
| `processo_publicacoes_historico(escritorio_id)` | `escritorio(id)` | `processo_publicacoes_historico_escritorio_id_escritorio_id_fk` | no action |
| `processo_vinculo(escritorio_id)` | `escritorio(id)` | `processo_vinculo_escritorio_id_escritorio_id_fk` | no action |
| `processo_vinculo(escritorio_id, processo_incidente_id)` | `processo(escritorio_id, id)` | `vinculo_incidente_fk` | no action |
| `processo_vinculo(escritorio_id, processo_principal_id)` | `processo(escritorio_id, id)` | `vinculo_principal_fk` | no action |
| `processo_vinculo_historico(escritorio_id)` | `escritorio(id)` | `processo_vinculo_historico_escritorio_id_escritorio_id_fk` | no action |
| `processo_vinculo_historico(escritorio_id, processo_incidente_id)` | `processo(escritorio_id, id)` | `vinculo_historico_incidente_fk` | no action |
| `processo_vinculo_historico(escritorio_id, processo_principal_id)` | `processo(escritorio_id, id)` | `vinculo_historico_principal_fk` | no action |
| `publicacao(escritorio_id)` | `escritorio(id)` | `publicacao_escritorio_id_escritorio_id_fk` | no action |
| `publicacao(escritorio_id, publicacao_etapa_id)` | `publicacao_etapa(escritorio_id, id)` | `publicacao_etapa_fk` | no action |
| `publicacao(escritorio_id, jornal_id)` | `jornal(escritorio_id, id)` | `publicacao_jornal_fk` | no action |
| `publicacao(escritorio_id, processo_id)` | `processo(escritorio_id, id)` | `publicacao_processo_fk` | no action |
| `publicacao_etapa(escritorio_id)` | `escritorio(id)` | `publicacao_etapa_escritorio_id_escritorio_id_fk` | no action |
| `publicacao_movimentacao(escritorio_id)` | `escritorio(id)` | `publicacao_movimentacao_escritorio_id_escritorio_id_fk` | no action |
| `publicacao_movimentacao(escritorio_id, processo_id)` | `processo(escritorio_id, id)` | `publicacao_movimentacao_processo_fk` | no action |
| `publicacao_movimentacao(escritorio_id, publicacao_id)` | `publicacao(escritorio_id, id)` | `publicacao_movimentacao_publicacao_fk` | no action |
| `publicacao_profissional(escritorio_id)` | `escritorio(id)` | `publicacao_profissional_escritorio_id_escritorio_id_fk` | no action |
| `publicacao_profissional(escritorio_id, profissional_id)` | `pessoa(escritorio_id, id)` | `publicacao_profissional_profissional_fk` | no action |
| `publicacao_profissional(escritorio_id, publicacao_id)` | `publicacao(escritorio_id, id)` | `publicacao_profissional_publicacao_fk` | no action |
| `publicacao_sugestao_prazo(escritorio_id, config_busca_prazo_id)` | `config_busca_prazo(escritorio_id, id)` | `publicacao_sugestao_config_fk` | no action |
| `publicacao_sugestao_prazo(escritorio_id)` | `escritorio(id)` | `publicacao_sugestao_prazo_escritorio_id_escritorio_id_fk` | no action |
| `publicacao_sugestao_prazo(escritorio_id, publicacao_id)` | `publicacao(escritorio_id, id)` | `publicacao_sugestao_publicacao_fk` | no action |
| `repasse_colaborador(escritorio_id)` | `escritorio(id)` | `repasse_colaborador_escritorio_id_escritorio_id_fk` | no action |
| `repasse_colaborador(escritorio_id, levantamento_financeiro_id)` | `levantamento_financeiro(escritorio_id, id)` | `repasse_colaborador_ficha_fk` | no action |
| `repasse_colaborador(escritorio_id, conta_pagar_id)` | `conta(escritorio_id, id)` | `repasse_colaborador_pagar_fk` | no action |
| `repasse_colaborador(escritorio_id, lancamento_pagar_id)` | `lancamento(escritorio_id, id)` | `repasse_colaborador_parcela_pagar_fk` | no action |
| `repasse_colaborador(escritorio_id, lancamento_receber_id)` | `lancamento(escritorio_id, id)` | `repasse_colaborador_parcela_receber_fk` | no action |
| `repasse_colaborador(escritorio_id, pessoa_id)` | `pessoa(escritorio_id, id)` | `repasse_colaborador_pessoa_fk` | no action |
| `repasse_colaborador(escritorio_id, conta_receber_id)` | `conta(escritorio_id, id)` | `repasse_colaborador_receber_fk` | no action |
| `requisicao_pagamento(escritorio_id)` | `escritorio(id)` | `requisicao_pagamento_escritorio_id_escritorio_id_fk` | no action |
| `requisicao_pagamento(escritorio_id, processo_id)` | `processo(escritorio_id, id)` | `requisicao_processo_fk` | no action |
| `requisicao_pagamento(escritorio_id, tipos_requisicao_pagamento_id)` | `tipos_requisicao_pagamento(escritorio_id, id)` | `requisicao_tipo_fk` | no action |
| `requisicao_pagamento_cliente(escritorio_id, entidade_devedora_id)` | `pessoa(escritorio_id, id)` | `requisicao_cliente_devedora_fk` | no action |
| `requisicao_pagamento_cliente(escritorio_id, pessoa_id)` | `pessoa(escritorio_id, id)` | `requisicao_cliente_pessoa_fk` | no action |
| `requisicao_pagamento_cliente(escritorio_id, requisicao_pagamento_id)` | `requisicao_pagamento(escritorio_id, id)` | `requisicao_cliente_requisicao_fk` | no action |
| `requisicao_pagamento_cliente(escritorio_id, status_antes_quitado_id)` | `status_requisicao_pagamento(escritorio_id, id)` | `requisicao_cliente_status_anterior_fk` | no action |
| `requisicao_pagamento_cliente(escritorio_id, status_requisicao_pagamento_id)` | `status_requisicao_pagamento(escritorio_id, id)` | `requisicao_cliente_status_fk` | no action |
| `requisicao_pagamento_cliente(escritorio_id)` | `escritorio(id)` | `requisicao_pagamento_cliente_escritorio_id_escritorio_id_fk` | no action |
| `requisicao_pagamento_etapa2(escritorio_id, requisicao_pagamento_cliente_id)` | `requisicao_pagamento_cliente(escritorio_id, id)` | `requisicao_etapa2_cliente_fk` | no action |
| `requisicao_pagamento_etapa2(escritorio_id, processo_filho_id)` | `processo(escritorio_id, id)` | `requisicao_etapa2_processo_fk` | no action |
| `requisicao_pagamento_etapa2(escritorio_id)` | `escritorio(id)` | `requisicao_pagamento_etapa2_escritorio_id_escritorio_id_fk` | no action |
| `requisicao_pagamento_etapa3(escritorio_id, requisicao_pagamento_cliente_id)` | `requisicao_pagamento_cliente(escritorio_id, id)` | `requisicao_etapa3_cliente_fk` | no action |
| `requisicao_pagamento_etapa3(escritorio_id, processo_filho_id)` | `processo(escritorio_id, id)` | `requisicao_etapa3_processo_fk` | no action |
| `requisicao_pagamento_etapa3(escritorio_id)` | `escritorio(id)` | `requisicao_pagamento_etapa3_escritorio_id_escritorio_id_fk` | no action |
| `sessao(escritorio_id)` | `escritorio(id)` | `sessao_escritorio_id_escritorio_id_fk` | no action |
| `sessao(log_acesso_id)` | `log_acesso(id)` | `sessao_log_acesso_id_log_acesso_id_fk` | no action |
| `sessao(escritorio_id, pessoa_id)` | `pessoa(escritorio_id, id)` | `sessao_pessoa_escritorio_fk` | no action |
| `sessao(escritorio_id, portal_representante_id)` | `pessoa(escritorio_id, id)` | `sessao_portal_representante_fk` | no action |
| `sessao(usuario_id)` | `usuario(id)` | `sessao_usuario_id_usuario_id_fk` | no action |
| `situacao_profissional(escritorio_id)` | `escritorio(id)` | `situacao_profissional_escritorio_id_escritorio_id_fk` | no action |
| `status_contrato_pagamento(escritorio_id)` | `escritorio(id)` | `status_contrato_pagamento_escritorio_id_escritorio_id_fk` | no action |
| `status_processual(escritorio_id)` | `escritorio(id)` | `status_processual_escritorio_id_escritorio_id_fk` | no action |
| `status_processual(escritorio_id, tipo_processo_id)` | `tipo_processo(escritorio_id, id)` | `status_processual_tipo_processo_fk` | no action |
| `status_requisicao_pagamento(escritorio_id)` | `escritorio(id)` | `status_requisicao_pagamento_escritorio_id_escritorio_id_fk` | no action |
| `tarefa(escritorio_id, andamento_id)` | `andamento(escritorio_id, id)` | `tarefa_andamento_fk` | no action |
| `tarefa(usuario_destinatario_id, escritorio_id)` | `usuario_escritorio(usuario_id, escritorio_id)` | `tarefa_destinatario_fk` | no action |
| `tarefa(escritorio_id)` | `escritorio(id)` | `tarefa_escritorio_id_escritorio_id_fk` | no action |
| `tarefa(escritorio_id, processo_id)` | `processo(escritorio_id, id)` | `tarefa_processo_fk` | no action |
| `tarefa(escritorio_id, publicacao_id)` | `publicacao(escritorio_id, id)` | `tarefa_publicacao_fk` | no action |
| `tarefa(escritorio_id, tarefa_status_id)` | `tarefa_status(escritorio_id, id)` | `tarefa_status_fk` | no action |
| `tarefa_cliente(escritorio_id)` | `escritorio(id)` | `tarefa_cliente_escritorio_id_escritorio_id_fk` | no action |
| `tarefa_cliente(escritorio_id, cliente_id)` | `pessoa(escritorio_id, id)` | `tarefa_cliente_pessoa_fk` | no action |
| `tarefa_cliente(escritorio_id, tarefa_id)` | `tarefa(escritorio_id, id)` | `tarefa_cliente_tarefa_fk` | cascade |
| `tarefa_comentario(escritorio_id)` | `escritorio(id)` | `tarefa_comentario_escritorio_id_escritorio_id_fk` | no action |
| `tarefa_comentario(escritorio_id, tarefa_id)` | `tarefa(escritorio_id, id)` | `tarefa_comentario_tarefa_fk` | cascade |
| `tarefa_configuracao(escritorio_id)` | `escritorio(id)` | `tarefa_configuracao_escritorio_id_escritorio_id_fk` | no action |
| `tarefa_horas_trabalhadas(escritorio_id, tarefa_id)` | `tarefa(escritorio_id, id)` | `tarefa_horas_tarefa_fk` | cascade |
| `tarefa_horas_trabalhadas(escritorio_id)` | `escritorio(id)` | `tarefa_horas_trabalhadas_escritorio_id_escritorio_id_fk` | no action |
| `tarefa_movimentacao(escritorio_id)` | `escritorio(id)` | `tarefa_movimentacao_escritorio_id_escritorio_id_fk` | no action |
| `tarefa_movimentacao(escritorio_id, tarefa_id)` | `tarefa(escritorio_id, id)` | `tarefa_movimentacao_tarefa_fk` | cascade |
| `tarefa_status(escritorio_id)` | `escritorio(id)` | `tarefa_status_escritorio_id_escritorio_id_fk` | no action |
| `tarefa_usuario_master(escritorio_id, tarefa_configuracao_id)` | `tarefa_configuracao(escritorio_id, id)` | `tarefa_master_configuracao_fk` | no action |
| `tarefa_usuario_master(usuario_master_id, escritorio_id)` | `usuario_escritorio(usuario_id, escritorio_id)` | `tarefa_master_usuario_fk` | cascade |
| `tarefa_usuario_master(escritorio_id)` | `escritorio(id)` | `tarefa_usuario_master_escritorio_id_escritorio_id_fk` | no action |
| `tarefa_vinculo(escritorio_id)` | `escritorio(id)` | `tarefa_vinculo_escritorio_id_escritorio_id_fk` | no action |
| `tarefa_vinculo(escritorio_id, tarefa_id)` | `tarefa(escritorio_id, id)` | `tarefa_vinculo_pai_fk` | cascade |
| `tarefa_vinculo(escritorio_id, subtarefa_id)` | `tarefa(escritorio_id, id)` | `tarefa_vinculo_subtarefa_fk` | cascade |
| `template_acao(escritorio_id)` | `escritorio(id)` | `template_acao_escritorio_id_escritorio_id_fk` | no action |
| `template_acao(escritorio_id, template_escritorio_id)` | `template_escritorio(escritorio_id, id)` | `template_acao_template_local_fk` | cascade |
| `template_escritorio(escritorio_id, assinatura_id)` | `email_assinatura(escritorio_id, id)` | `template_assinatura_local_fk` | no action |
| `template_escritorio(escritorio_id, assinatura_versao_id)` | `email_assinatura_versao(escritorio_id, id)` | `template_assinatura_versao_fk` | no action |
| `template_escritorio(escritorio_id, template_cancelado_id)` | `template_escritorio(escritorio_id, id)` | `template_cancelado_local_fk` | no action |
| `template_escritorio(escritorio_id, template_confirmado_id)` | `template_escritorio(escritorio_id, id)` | `template_confirmado_local_fk` | no action |
| `template_escritorio(escritorio_id)` | `escritorio(id)` | `template_escritorio_escritorio_id_escritorio_id_fk` | no action |
| `template_escritorio_anexo(escritorio_id, arquivo_id)` | `arquivo(escritorio_id, id)` | `template_anexo_arquivo_local_fk` | no action |
| `template_escritorio_anexo(escritorio_id, template_escritorio_id)` | `template_escritorio(escritorio_id, id)` | `template_anexo_template_local_fk` | cascade |
| `template_escritorio_anexo(escritorio_id)` | `escritorio(id)` | `template_escritorio_anexo_escritorio_id_escritorio_id_fk` | no action |
| `tipo_andamento(escritorio_id)` | `escritorio(id)` | `tipo_andamento_escritorio_id_escritorio_id_fk` | no action |
| `tipo_compromisso(escritorio_id)` | `escritorio(id)` | `tipo_compromisso_escritorio_id_escritorio_id_fk` | no action |
| `tipo_conta(escritorio_id)` | `escritorio(id)` | `tipo_conta_escritorio_id_escritorio_id_fk` | no action |
| `tipo_conta_caixa(escritorio_id)` | `escritorio(id)` | `tipo_conta_caixa_escritorio_id_escritorio_id_fk` | no action |
| `tipo_doc_financeiro_padrao(escritorio_id)` | `escritorio(id)` | `tipo_doc_financeiro_padrao_escritorio_id_escritorio_id_fk` | no action |
| `tipo_documento_financeiro(escritorio_id, padrao_id)` | `tipo_doc_financeiro_padrao(escritorio_id, id)` | `tipo_documento_fin_padrao_fk` | no action |
| `tipo_documento_financeiro(escritorio_id, tipo_conta_id)` | `tipo_conta(escritorio_id, id)` | `tipo_documento_fin_tipo_conta_fk` | no action |
| `tipo_documento_financeiro(escritorio_id)` | `escritorio(id)` | `tipo_documento_financeiro_escritorio_id_escritorio_id_fk` | no action |
| `tipo_extrato(escritorio_id)` | `escritorio(id)` | `tipo_extrato_escritorio_id_escritorio_id_fk` | no action |
| `tipo_modelo_documento(escritorio_id)` | `escritorio(id)` | `tipo_modelo_documento_escritorio_id_escritorio_id_fk` | no action |
| `tipo_pagamento(escritorio_id)` | `escritorio(id)` | `tipo_pagamento_escritorio_id_escritorio_id_fk` | no action |
| `tipo_pessoa(escritorio_id)` | `escritorio(id)` | `tipo_pessoa_escritorio_id_escritorio_id_fk` | no action |
| `tipo_prazo(escritorio_id)` | `escritorio(id)` | `tipo_prazo_escritorio_id_escritorio_id_fk` | no action |
| `tipo_processo(escritorio_id)` | `escritorio(id)` | `tipo_processo_escritorio_id_escritorio_id_fk` | no action |
| `tipo_profissional(escritorio_id)` | `escritorio(id)` | `tipo_profissional_escritorio_id_escritorio_id_fk` | no action |
| `tipos_requisicao_pagamento(escritorio_id)` | `escritorio(id)` | `tipos_requisicao_pagamento_escritorio_id_escritorio_id_fk` | no action |
| `token_uso_unico(pessoa_id)` | `pessoa(id)` | `token_uso_unico_pessoa_id_pessoa_id_fk` | no action |
| `token_uso_unico(usuario_id)` | `usuario(id)` | `token_uso_unico_usuario_id_usuario_id_fk` | no action |
| `unidade_indexador(escritorio_id)` | `escritorio(id)` | `unidade_indexador_escritorio_id_escritorio_id_fk` | no action |
| `usuario(pessoa_id)` | `pessoa(id)` | `usuario_pessoa_id_pessoa_id_fk` | no action |
| `usuario_escritorio(escritorio_id)` | `escritorio(id)` | `usuario_escritorio_escritorio_id_escritorio_id_fk` | no action |
| `usuario_escritorio(usuario_id)` | `usuario(id)` | `usuario_escritorio_usuario_id_usuario_id_fk` | no action |
| `usuario_grupo(grupo_id)` | `grupo(id)` | `usuario_grupo_grupo_id_grupo_id_fk` | no action |
| `usuario_grupo(usuario_id)` | `usuario(id)` | `usuario_grupo_usuario_id_usuario_id_fk` | no action |
| `usuario_programa(programa_id)` | `programa(id)` | `usuario_programa_programa_id_programa_id_fk` | no action |
| `usuario_programa(usuario_id)` | `usuario(id)` | `usuario_programa_usuario_id_usuario_id_fk` | no action |
| `whatsapp_config(escritorio_id)` | `escritorio(id)` | `whatsapp_config_escritorio_id_escritorio_id_fk` | no action |
