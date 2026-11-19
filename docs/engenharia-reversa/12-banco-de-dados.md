# Módulo 12: Banco de dados

> Fonte de verdade da estrutura: `docs/banco/curciol-schema.sql` (dump só da estrutura da produção: 187 tabelas, 6 views, 426 FKs, 43 índices, nenhuma function ou trigger), `docs/banco/curciol_communication-schema.sql` e `docs/banco/curciol_log-schema.sql`. Para semântica e histórico: `E:\Projetos\Curciol` (main = produção, commit cb1ef83): `app/model/**`, `app/database/migrations/**`, `app/database/apchat/**`, `docs/**/*.sql`, `tests/levantamento/{EsquemaTest,Fixtures}.php`.
> Abreviações: `ts` = timestamp without time zone, `!` = NOT NULL, "aud" = colunas de auditoria `data_criacao, criacao_user_id, data_modificacao, modificacao_user_id` (FK para `system_users` em quase todas as tabelas de cadastro).
> Este documento não traz senhas, tokens nem dados pessoais. Os nomes reais que aparecem nas cargas das migrações foram trocados por descrições.

## 1. Visão geral: bancos e conexões

| Conexão lógica (Adianti) | Banco físico (produção) | O que contém | Fonte |
|---|---|---|---|
| `escritorio` | `curciol` (homologação `curciol_homologacao`) | Todas as tabelas de negócio, as 6 views e também as tabelas de permissão `system_*` | `curciol-schema.sql`; `tests/levantamento/Fixtures.php:237` |
| `permission` | **o mesmo banco físico de `escritorio`** | `system_users`, `system_group`, `system_program`, `system_unit`, `system_user_group`, `system_user_unit`, `system_user_program`, `system_group_program`, `system_preference` | Prova: há FKs de tabelas de negócio para `system_users` (`processo.conversao_user_id`, migração `2026-09-22-pre-processo.sql:58`), e a migração `2026-11-09-limpeza-madbuilder-permissoes.sql:1` diz "banco das permissões (curciol / curciol_homologacao)" |
| `log` | `curciol_log` (separado) | `system_access_log`, `system_access_notification_log`, `system_change_log`, `system_request_log`, `system_sql_log` | `curciol_log-schema.sql`; `2026-11-06-log-operacional-sequencias.sql:1` ("não executar no banco do escritório") |
| `communication` | `curciol_communication` (separado) | `system_document`, `system_document_category`, `system_document_group`, `system_document_user`, `system_message`, `system_notification` | `curciol_communication-schema.sql` |
| APChat (PDO direto, fora do Adianti) | banco PostgreSQL do APChat (externo, outro servidor; um por servidor `api*.apchat.com.br`) | A Curciol só lê e escreve no schema `curciol`: views e funções `f_*` filtradas pelo tenant 21, tabela espelho `curciol.contato`, `curciol.log`, função `curciol.transferir_contato` e triggers em `public."Contacts"` | `app/service/ApchatBancoService.php:1-26`; `app/database/apchat/*.sql`. Ver módulo 08-whatsapp-apchat-templates |

Uso no código: `TTransaction::open('escritorio')` aparece 145 vezes, mais 236 `$database = 'escritorio'` gerados pelo Mad Builder. `permission` aparece 37 vezes (mais 8 `openFake`), `communication` 6 e `log` 5. As credenciais ficam em `app/config/{escritorio,permission,log,communication,apchat}.php`, fora do git (não foram abertos).

Extensões e objetos globais do banco `curciol`:
- `dblink`: legado. A trigger antiga do APChat escrevia direto na Curciol por dblink (`docs/contatos-producao/apchat-trigger-curciol-v2.sql`) e foi removida em `app/database/apchat/2026-11-03-schema-curciol.sql:20`.
- `pg_trgm` e `unaccent`.
- Collation ICU `pt_ci`, que não diferencia maiúsculas nem acentos (`curciol-schema.sql:3`). É usada nos índices GIN trigram `publicacao_titulo_trgm_ci` e `tarefa_titulo_trgm_ci`.

Não há nenhuma function nem trigger no banco da Curciol. Toda regra está no PHP: `onBeforeStore`, `onAfterStore` e os services. As funções `pg_temp.*` das migrações são temporárias.

## 2. Inventário por tabela (banco `curciol`)

Estratégia de id: todas as tabelas de negócio têm `id integer` com `DEFAULT nextval(<tabela>_id_seq)` (173 sequences). **Sem default** (o id é calculado no PHP com `IDPOLICY='max'`, ou seja `max(id)+1`, sujeito a corrida): `procedimento` (model `Procedimento.php` com `IDPOLICY max`), todas as `system_*` de permissão, `apchat_contato_ignorado` (a PK é o id do contato no APChat), `apmail_conversa_email` (não tem PK, só UNIQUE) e as `bkp_*`. `apchat_webhook_evento.id` é `bigint`. `system_preference.id` é `varchar(255)`.

### 01 Pessoas e cadastros
| Tabela (model) | Colunas-chave e significado |
|---|---|
| `pessoa` (Pessoa) | Pessoa física ou jurídica única: cliente, profissional, parceiro, fornecedor, contraparte, representante e entidade devedora (o papel vem de `pessoa_grupo`). Colunas: `tipo_pessoa_id!`, `nome! varchar(255)`, `nome_busca` (maiúsculo e sem acento), `cpf_cnpj varchar(14)` (só dígitos desde `2026-10-23-cpf-cnpj-so-numeros.sql`), `email`, `telefone varchar(20)` (espelho do contato principal), `aceita_receber_mensagen_whatsapp char(1)! 'F'` (T/F), `usuario`/`senha` (login do portal = CPF/CNPJ, `2026-10-17-usuario-igual-cpf.sql`), `system_users_id` (profissional com login), `idapchat` (fora do model de propósito, `2026-10-26-pessoa-idapchat.sql`), `chave_aasp`, documentos (rg_ie, nit, ctps, registro profissional), `dt_nascimento_abertura date`, `dt_falecimento`, `foto`, `assinatura`, aud |
| `pessoa_contato` (PessoaContato) | Telefones e e-mails extras. `principal char(1)! 'N'` (no máximo um por pessoa e telefone principal único: índices parciais), `representante_id` (contato herdado do representante legal, FK com SET NULL), `idapchat` (fora do model), `created_at`, `updated_at` |
| `pessoa_endereco` | Endereços: `cidade_id!`, `cep`, `rua`, `bairro`, `numero`, `principal char(1) 'F'` |
| `pessoa_grupo` (PessoaGrupo) | Papel da pessoa: N:N pessoa x `grupo`, com `cor`. `onAfterStore` aplica a regra "Profissional ⇒ Parceiro ⇒ Fornecedor" |
| `pessoa_representantes_legais` | Pessoa jurídica para representante (`pessoa_juridica_id`, `representante_id`, `principal`, `descricao!`) |
| `pessoa_especialidade`, `especialidade` | Especialidades do profissional (herança do template de clínica, ver §6) |
| `classificacoes`, `classificacoes_cliente` | Etiquetas de cliente (id 1 = Servidor público) |
| Lookups | `grupo` (nome, cor), `tipo_pessoa`, `sexo`, `nacionalidade`, `estado_civil`, `situacao_profissional`, `tipo_profissional`, `estado` (sigla, IBGE), `cidade` (estado_id, IBGE), `cep_cache` (cache do ViaCEP, `cep` UNIQUE) |

### 02 Agenda e agendamentos
| Tabela | Significado |
|---|---|
| `agenda` | Agenda de um profissional (`escritorio_id!`, `profissional_id!`→pessoa). Guarda horários (`time`), intervalo, `duracao! 30`, `dias! text` (lista de dias), `visualizacao_inicial`, `aceita_agendamento_online`, `publica`, `fl_permite_choque_horario` (T/F) e aud |
| `agenda_profissional` | Outros profissionais que operam a agenda (`fl_manipula_atendimento`) |
| `agenda_excecao` | Período liberado dentro de bloqueio ou intervalo. FK CASCADE, `CHECK dt_final>dt_inicio` (o dump não mostra o CHECK porque o extrator só leu os `ADD CONSTRAINT`: CONFIRMAR NO BANCO), índice `(agenda_id,dt_inicio,dt_final)` |
| `agendamento` | Marcação do cliente: `cliente_id!`, `estado_agenda_id!`, `agenda_id!`, `dt_inicial!`, `dt_final!` (ts), `agendamento_original_id` (remarcação, **sem FK**), `ativo`, `online` (T/F), `parceria_levantamento_id` (repasse) e as colunas derivadas em **texto** `ano_inicial`, `mes_inicial`, `ano_mes_inicial`, `ano_final`... |
| `agendamento_procedimento` | Procedimentos do agendamento (`quantidade`, `valor`, `valor_total` em **float8**) |
| `estado_agenda` | Lookup de estado (`estado_inicial`, `estado_final`, `cor`) |
| `estado_agendamento` | Histórico de estados (`atribuido_em!`, `observacao`, `evento varchar(30)`) |
| `bloqueio`, `compromisso` (+`tipo_compromisso`), `convidado`, `convidado_compromisso` | Bloqueios da agenda, compromissos e agendas convidadas |
| `procedimento` (id por **max**), `procedimento_preco` (por `parceiro`), `parceiro` (+`escritorio_parceiro`) | Catálogo de serviços e preço por parceiro (herança da clínica; `parceiro` **não** é o "Parceiro" do grupo 6) |
| `agendamento_financeiro` | Financeiro gerado pelo agendamento, um por agendamento (UNIQUE). Fica com 06: ver módulo 06 |

### 03 Atendimento e formulários
| Tabela | Significado |
|---|---|
| `atendimento` | Atendimento realizado (`agendamento_id` opcional, `cliente_id!`, `profissional_id!`, `tipo_atendimento_id!`, `dt_inicio`, `dt_final`, `valor_total float8`, colunas ano/mês em texto) |
| `atendimento_contrato`, `atendimento_historico`, `atendimento_procedimento`, `atendimento_material`, `anexo` | Vínculos e detalhes do atendimento |
| `documento` | Documento preenchido no atendimento (`modelo_documento_id`, `filename`, `autenticador`, `dt_validade`, `medico_assistente`: herança da clínica) |
| `formulario`, `questao` (`tipo_campo`, `opcoes`), `resposta_formulario`, `resposta` | Questionários. `resposta` **não tem nenhuma FK** (`resposta_formulario_id`, `questao_id`) |
| `material`, `movimentacao` (`dt_movimentacao` **text**), `unidade_medida` | Estoque (herança da clínica: CONFIRMAR uso) |
| `tipo_atendimento`, `padrao_atendimento_documento`, `padrao_atend_modelo_doc` | Lookups e documentos padrão do atendimento |

### 04 Processos, publicações e prazos (inclui requisições de pagamento, usadas por 07)
| Tabela | Significado |
|---|---|
| `processo` | Processo judicial ou extrajudicial, e também o pré-processo. `numero_cnj_numero text` (nullable, UNIQUE parcial quando não vazio), `numero_outro`, `tipo_processo_id!`, lookups do juízo (tribunal, foro, comarca, vara, órgão), `area_id`, `assunto_id`, `envolvimento_id`, `status_processual_id`, `responsavel_id`→pessoa, `valor_causa float8`, `gratuidade_processual 'F'`, `exibir_cliente` (portal), `pre_processo 'N'`, `descricao_pre_processo`, `data_conversao`, `conversao_user_id` |
| `processo_vinculo` | Principal x incidente (ambas as colunas nullable; sem UNIQUE; já houve autovínculo, limpo em `2026-10-15-processo-autovinculo.sql`) |
| `processo_publicacoes` | Linha do tempo de etapas do processo (`publicacao_etapa_id!`, `publicacao_id` ou `andamento_id` (**sem FK**), `date_log`, `complemento`) |
| `publicacao` | Publicação importada do diário: `numero_unico_processo`, `numero_processo_principal` (texto), `jornal_id`, `data_disponibilizacao date`, `prazo date`, `confirma_prazo`, `termo_ref_data` **text**, `publicacao_etapa_id`, `etapa_verificada`. Índice trigram em `titulo` |
| `publicacao_etapa` | Etapas da timeline (`ordem_prioridade`, `cor`, `judicial`/`extrajudicial` char(1), `padrao_pre_processo`: no máximo um por trilha, índices UNIQUE parciais). **Nenhuma coluna NOT NULL além do id** |
| `etapa_palavras_chaves`, `publicacao_movimentacao`, `publicacao_profissional`, `publicacao_sugestao_prazo`, `config_busca_prazo`(+`_texto`), `config_busca_a_partir`, `tipo_prazo` | Classificação automática de etapa e sugestão de prazo |
| `andamento` (+`tipo_andamento`) | Andamento manual (`data_andamento`, `titulo!`, `publicacao_etapa_id`, `etapa_verificada`) |
| `contraparte`, `classificacoes_contraparte`, `classificacoes_contraparte_dados` | Partes contrárias |
| Lookups | `tipo_processo`, `area`, `assunto` (area_id), `envolvimento` (tipo_processo_id), `status_processual` (tipo_processo_id), `tribunal`, `foro`, `comarca`, `vara`, `orgao`, `jornal` |
| `requisicao_pagamento` | RPV ou precatório de um processo (`tipos_requisicao_pagamento_id!`) |
| `requisicao_pagamento_cliente` | Cliente credor: `pessoa_id`, `entidade_devedora_id`→pessoa, `valor float8`, `data_base`, `data_requerimento ts`, `status_requisicao_pagamento_id!`, `status_antes_quitado_id`; `data_criacao` é **date** (nas demais tabelas é ts) |
| `requisicao_pagamento_etapa2` | Expedição: `processo_filho_id!`, `data_deferimento_expedicao_requisitorio`, `protocolo_depre_entidade_devedora` (**date**, apesar do nome), números |
| `requisicao_pagamento_etapa3` | Depósito: `valor_bruto_depositado`, `valor_mle` e `saldo_bruto` em **float8**, os descontos em numeric(14,2), `numero_ciclo`, `possui_saldo` |
| `tipos_requisicao_pagamento`, `status_requisicao_pagamento` | Lookups (ver §5) |

### 05 Contratos e documentos
| Tabela | Significado |
|---|---|
| `contrato` | `escritorio_id!`, `numero! varchar(30)`, `objeto!`, `valor float8`, `quantidade_parcelas`, tipo_processo, área, assunto, envolvimento, `contrato_status_id` |
| `contrato_pessoa` (cliente + `percentual float8`), `contrato_processo`, `contrato_representante`, `contrato_repasse` (pessoa + `percentual float8`) | Vínculos N:N, todos **sem UNIQUE** |
| `contrato_pagamento_parcela` | Condição de pagamento: `contrato_opcao_pagamento_id!`, `valor`/`saldo` float8, `data_pagamento`, evento, indexador, `unidade_indexador_id`, `complemento_indexador varchar(255)` (**guarda o percentual em texto**), `numero_parcelas`, `status_contrato_pagamento_id` |
| `contrato_pagamento_opcao` (flags `recebe_*`, `descricao1`, `descricaon`), `contrato_pagamento_evento`, `contrato_pagamento_indexador`, `unidade_indexador`, `status_contrato_pagamento`, `contrato_status`, `contrato_config` (`clausula_pagamento int`) | Lookups |
| `contrato_documento` | Documento gerado do contrato (`filename`, `autenticador`, `dt_validade`) |
| `modelo_documento` (+`tipo_modelo_documento`), `modelo_documento_pf`, `_pfrep`, `_pj`, `_misto` (flags char(1) de quais campos preencher), `modelo_doc_aplicacao`, `modelo_doc_tipo_aplicacao`, `documento_base_contrato` | Modelos .docx e suas regras de aplicação |
| `tmp_documento` | Temporário de geração (provavelmente morto) |

### 06 Financeiro (núcleo)
| Tabela | Significado |
|---|---|
| `conta` | Título a receber ou a pagar (`tipo_conta_id!` 1, 2 ou 3), `pessoa_id!`, `categoria_conta_id!`, `escritorio_id!`, `tipo_documento_financeiro_id!`, `data_emissao! date`, `total_parcelas! 1`, `quitada 'N'`, `descricao!`, `total_conta! float8`, origem (`atendimento_id`, `contrato_id`, `processo_id`, `agendamento_id`, `requisicao_pagamento_id`), `profissional_id`, `conta_origem_id` (conta mãe do repasse, **sem FK**), `conta_caixa_id` (prevista), `proximo_vencimento_lancamento`, `tipo_lancamento varchar(1)` e `mes`/`ano`/`ano_mes` em texto |
| `lancamento` | Parcela: `conta_id!`, `tipo_pagamento_id!`, `parcela`, `dt_vencimento!`, `dt_pagamento`, `valor!`, `saldo`, `acrescimo`, `desconto` e `valor_total` em **float8**, `extrato_id` (referência circular com extrato), `cancelado 'N'`, `motivo_cancelamento`, `contrato_parcela_id`, cheque, `anterior_publicacao bool! false` e `recebido_sem_repasse numeric` (ambas **fora do model**, gravadas por SQL cru) e 6 colunas ano/mês em texto |
| `lancamento_profissional` (+`_ajuste`), `conta_profissional` (`ordem`) | Divisão de repasse por profissional na parcela e na conta (float8) |
| `extrato` | Movimento de caixa: `conta_caixa_id!`, `tipo_extrato_id!`, `lancamento_id`, `entrada_valor`/`saida_valor` float8, `data_lancamento`, `compensado`, `data_compensacao`, `transferencia_conta_caixa_id`, `extrato_vinculado` (**sem FK**), `lote_pagamento_id`, `historico varchar(3000)`, ano/mês em texto |
| `conta_caixa` (+`tipo_conta_caixa`, `banco`) | Contas bancárias e de caixa, com `saldo_inicial`, `saldo_instantaneo` e `saldo_nao_compensado` em **float8 desnormalizado** |
| `categoria_conta`, `tipo_conta`, `tipo_documento_financeiro` (`codigo varchar(4)`, `gera_codigo`, `padrao_id`), `tipo_doc_financeiro_padrao`, `tipo_extrato`, `tipo_pagamento` | Lookups |
| `lote_pagamento` (`acao` quitar/compensar com CHECK, `desfeito_em`, `tipo_conta_id` **sem FK**) e `lote_pagamento_item` (`lancamento_id`/`extrato_id` **sem FK de propósito**) | Ações em lote com desfazer em até 30 min |
| `financeiro_configuracao` | Linha única (id 1): `pct_nf_padrao` (16), regras de vencimento e categoria/documento do repasse |
| `agendamento_financeiro` | Conta, lançamento, parceria e valor gerados pelo agendamento (`valor numeric(15,2)`) |
| `fluxo_caixa_analitico`, `fluxo_caixa_sintetico` | Tabelas físicas de trabalho de relatório (dia, tipo, entrada, saída, saldo em float8), sem FK. CONFIRMAR se são preenchidas por algum processo |

### 07 Levantamentos, parcerias e repasses
| Tabela | Significado |
|---|---|
| `beneficiario_credito` | Regra do crédito (`regra` CLIENTE_E_HONORARIOS, SOMENTE_HONORARIOS ou SOMENTE_CLIENTE; `nome` UNIQUE) |
| `parceria_levantamento` | Parceria de repasse: `tipo` FIXA ou TEMPORAL, `marco1` e `marco2` (date), `nome` UNIQUE |
| `parceria_levantamento_participante` | `nivel` (FIXO, MARCO1, MARCO2 ou MARCO12), `percentual`, `percentual_antes`, `percentual_entre` e `percentual_depois` em numeric(12,8), `recebe_diferenca` (um por parceria), `ordem`. UNIQUE `(parceria, pessoa)` |
| `levantamento_financeiro` | Ficha de cálculo de um pagamento (UNIQUE `requisicao_pagamento_etapa3_id`): bruto, MLE, descontos, % honorários e NF, frações `a`/`p`/`d`, intermediários `u`, `v`, `w`, `z`, `aa`, `ac`, `ad` (nomes das colunas da planilha), contas geradas e dados da conta do cliente. Os `cliente_*_id` e o `extrato_id` **não têm FK** |
| `levantamento_financeiro_repasse` | Divisão por pessoa (`percentual`, `valor`, `ajuste_centavos`, `ordem`) |
| `levantamento_conta_cliente` | Conta a pagar ao cliente gerada por cada recebimento (CASCADE e SET NULL; UNIQUE `conta_pagar_id`) |
| `repasse_colaborador` | Conta a pagar ao colaborador por recebimento (UNIQUE `conta_pagar_id`; `extrato_recebimento_id` sem FK de propósito; `CHECK valor>0`) |

### 08 WhatsApp, APChat e templates
| Tabela | Significado |
|---|---|
| `mensagem` | Mensagem enviada do agendamento (e-mail ou WhatsApp): `tipo_mensagem text`, `destino`, `retorno`, `resposta` (SIM, NAO, OUTRA, SUBSTITUIDA, ENCERRADA ou ATENDENTE), `entrega` (A, E ou N), `apchat_ticket_id`, `apchat_mensagem_id`, `assinatura_id`. O `CHECK` de `entrega` existe na migração mas não aparece no extrator: CONFIRMAR |
| `mensagem_acao`, `template_acao` | Botões e links (legado Z-API) |
| `mensagem_agendada` | Lembrete agendado (`situacao` PENDENTE, ENVIADA, CANCELADA ou FALHOU; `tentativas`; `enviar_em`) |
| `template_escritorio` | Templates por escritório: `chave`, `categoria`, `tipo_template` (EMAIL ou WHATSAPP), fluxo SIM/NÃO, botões, assinatura, `origem` CURCIOL ou META, `meta_*` (UNIQUE parcial para META), `rodape`, `botoes` |
| `apchat_contato_log` | Log de sincronização por pessoa (índice `(pessoa_id, id DESC)`) |
| `apchat_fila` | Fila de reenvio (UNIQUE `motivo, numero, coalesce(contato_antigo_id,0)`) |
| `apchat_contato_ignorado` | Contatos do APChat marcados como "ignorar" |
| `apchat_usuario` | Usuário da Curciol ligado ao atendente do APChat por servidor |
| `apchat_webhook_evento` | Campainha do webhook (retenção de 3 dias) |
| `whatsapp_config` | Configuração antiga (Z-API). **Sem uso no código** (0 referências fora do model) |

### 09 E-mail e APMail
`email_config` (SMTP por escritório, com `password` em **texto puro** e `escritorio_id` **sem FK**), `email_assinatura`, `email_anexo` (imutáveis), `template_escritorio_anexo`, `mensagem_anexo`, `mensagem_agendada_anexo`, `apmail_usuario` (`system_user_id` UNIQUE e **sem FK**), `apmail_conversa` (`thread_id uuid` UNIQUE), `apmail_mensagem` (`apmail_id uuid` UNIQUE, `para`/`cc` jsonb), `apmail_conversa_email` (sem PK), `apmail_sincronizacao` (cursor por `chave`).

### 10 Tarefas e dashboards
`tarefa` (`tarefa_status_id!`, `usuario_destinatario_id!`→system_users, `prazo_entrega! date`, `prazo_validacao`, `data_entrega ts`, `arquivado`, `prazo_processual`, `processo_id`, `publicacao_id`; índice trigram em `titulo`), `tarefa_cliente`, `tarefa_comentario`, `tarefa_horas_trabalhadas`, `tarefa_movimentacao`, `tarefa_vinculo` (subtarefa), `tarefa_status` (`kanban!`, `inicio`, `fim`), `tarefa_configuracao` (status inicial, final e cancelado), `tarefa_usuario_master`.

### 11 Plataforma, acesso e portal
- `escritorio`: `system_unit_id!`, endereço, `logo_documento`, `url_sistema`, integrações (`token_apchat`, `url_apchat`, `url_tela_apchat`, `webhook_apchat_chave`, `webhook_apchat_ips`, `url_apmail`, `token_apmail`, `apchat_abrir_app`, `apmail_abrir_app`, `apmail_email_integracao`). Os segredos estão em **texto puro**.
- Permissão Adianti: `system_users` (`login`, `password`, `frontpage_id`, `system_unit_id`, `active`, 2FA, aceite de termo com `accepted_term_policy_at` em **text**), `system_group`, `system_program` (`controller`), `system_unit` (`connection_name`), `system_user_group`, `system_user_unit`, `system_user_program`, `system_group_program` (`actions`), `system_preference`. Nenhuma tem UNIQUE: nem `login`, nem os pares N:N.
- `preferencia_sistema` (zoom e menu por usuário), `log_crontab` (execução de cron por unidade), `api_error` (erros de API REST), `video` (tutoriais).
- Banco `log`: `system_access_log`, `system_change_log` (alimentado pelo `SystemChangeLogTrait` de cerca de 60 models), `system_sql_log`, `system_request_log`, `system_access_notification_log`. Ids serial desde `2026-11-06-log-operacional-sequencias.sql`.
- Banco `communication`: documentos, mensagens e notificações internas do Adianti (ids `max`).

### Tabelas mortas, de backup ou de trabalho (não migrar como estão)
| Tabela | Situação | Recomendação |
|---|---|---|
| `bkp_20261015_processo_autovinculo`, `bkp_20261015_publicacao_principal` | Backups da limpeza de autovínculo (`2026-10-15-processo-autovinculo.sql`) | Exportar para arquivo e não migrar |
| `clones` | Contador do Mad Builder (3 referências, todas no gerador) | Descartar |
| `tmp_documento` | Temporário da geração de documento | Descartar |
| `whatsapp_config` | Integração Z-API substituída pelo APChat; 0 usos | Descartar (CONFIRMAR se há linhas com token) |
| `fluxo_caixa_analitico`, `fluxo_caixa_sintetico` | Tabelas físicas de relatório | Recalcular no novo sistema; não migrar |
| `cep_cache` | Cache | Opcional |
| `apchat_webhook_evento`, `apchat_fila` | Transitórias | Migrar só as pendentes, ou zerar |
| `video`, `contrato_config`, `api_error` | Pouco uso | CONFIRMAR |
| `material`, `movimentacao`, `unidade_medida`, `atendimento_material`, `especialidade`, `procedimento*`, `parceiro`, `escritorio_parceiro`, `documento.medico_assistente` | Herança do template de clínica do Mad Builder, mas ainda referenciadas por telas | CONFIRMAR NO BANCO a contagem de linhas antes de decidir |
| `processo_cliente`, `agendamento.link_atendimento_online`, `template_escritorio.template_lembrete_id` | Já removidas pelas migrações (ausentes do dump) | Nada a fazer |

## 3. Views, functions, triggers e sequences

| View (model) | SQL resumido | Finalidade |
|---|---|---|
| `processo_view` (ProcessoView, idp max) | `processo` JOIN `contrato_processo` JOIN `contrato_pessoa` JOIN `pessoa` (cliente) JOIN `tipo_processo`, LEFT JOIN área, assunto e responsável, mais a última etapa por `DISTINCT ON (processo_id)` sobre `processo_publicacoes` (publicação verificada ou andamento verificado, etapas ≠ 1 e 10), ordenando pela data da movimentação desc | Lista de processos do portal do cliente (uma linha por processo x cliente) |
| `view_publicacao` (ViewPublicacao) | `publicacao` LEFT JOIN processo, jornal e os 12 lookups do processo, mais a etapa | Grade e consulta de publicações |
| `view_andamentos` (ViewAndamentos) | `publicacao` (origem 'Publicação') UNION ALL `andamento` (origem 'Andamento'), com joins implícitos (vírgula) em processo, tipo_processo, jornal e tipo_andamento | Timeline unificada do processo |
| `cliente_tarefas` (ClienteTarefas, pk `tarefa_id`) | 3 blocos UNION ALL: tarefa→processo→contrato→cliente ('Processo'), tarefa→publicação→processo→contrato→cliente ('Publicação'), tarefa_cliente ('Cliente') | Tarefas visíveis por cliente |
| `requisicao_pagamento_listagem` (RequisicaoPagamentoListagem, pk `requisicao_pagamento_id`) | `requisicao_pagamento` LEFT JOIN processo, tipo, `requisicao_pagamento_cliente`, pessoa e subconsultas das etapas 2 e 3 (datas), ordenado por `rp.id desc, pe.nome` | Listagem de RPV e precatórios |
| `apchat_contato_view` (ApchatContatoView) | CTE dos telefones válidos de `pessoa_contato` (regra BR de 10 ou 11 dígitos, celular com 9) agrupados por pessoa, mais o último `apchat_contato_log` e a última `apchat_fila`, calculando `situacao` (IGNORADO, SUCESSO, ERRO ou NULL) e `mensagem` | Tela "Integração Contatos APChat". Precisa trazer **todas** as pessoas (validado na migração) |

- **Functions e triggers no banco Curciol:** nenhuma (dump).
- **Sequences:** 173 `<tabela>_id_seq` com OWNED BY. Os ids `max` estão listados em §2.
- **Banco do APChat** (externo, ver módulo 08): `curciol.f_contatos`, `f_tickets`, `f_mensagens`, `f_filas`, `f_canais`, `f_atendentes`, `f_carteiras`, `f_configuracoes`, `f_chat_nao_lidas`, `f_integracao`, `f_waba`, `tenant()`, `conferir()`, `dependencias()`, `variantes_numero()`, `espelho_do_numero()`, `transferir_contato()`. Triggers em `public."Contacts"`: `trg_curciol_proteger_contato` (BEFORE UPDATE, devolve os campos ao valor do espelho), `trg_curciol_proteger_exclusao` (BEFORE DELETE, bloqueia), `trg_curciol_contato_novo` e `_espelho` (INSERT). Tudo em `app/database/apchat/2026-11-13-curciol-funcoes.sql`. O novo sistema precisa manter esse contrato ou reinstalar os objetos.

## 4. Diagramas ER por domínio (só relações)

```mermaid
erDiagram
  pessoa ||--o{ pessoa_contato : tem
  pessoa ||--o{ pessoa_endereco : tem
  pessoa ||--o{ pessoa_grupo : papel
  grupo ||--o{ pessoa_grupo : ""
  pessoa ||--o{ pessoa_representantes_legais : "PJ/representante"
  pessoa ||--o{ classificacoes_cliente : ""
  classificacoes ||--o{ classificacoes_cliente : ""
  pessoa }o--|| tipo_pessoa : ""
  pessoa }o--o| system_users : login
  pessoa_endereco }o--|| cidade : ""
  cidade }o--|| estado : ""
```
```mermaid
erDiagram
  escritorio ||--o{ agenda : ""
  pessoa ||--o{ agenda : profissional
  agenda ||--o{ agendamento : ""
  agenda ||--o{ agenda_excecao : ""
  agenda ||--o{ bloqueio : ""
  agenda ||--o{ compromisso : ""
  agenda ||--o{ agenda_profissional : ""
  agendamento }o--|| estado_agenda : atual
  agendamento ||--o{ estado_agendamento : historico
  agendamento ||--o{ agendamento_procedimento : ""
  agendamento ||--o{ convidado : ""
  compromisso ||--o{ convidado_compromisso : ""
  agendamento }o--o| parceria_levantamento : repasse
  agendamento ||--o| agendamento_financeiro : ""
  pessoa ||--o{ agendamento : cliente
```
```mermaid
erDiagram
  agendamento ||--o{ atendimento : ""
  atendimento ||--o{ atendimento_historico : ""
  atendimento ||--o{ atendimento_procedimento : ""
  atendimento ||--o{ anexo : ""
  atendimento ||--o{ documento : ""
  atendimento ||--o{ atendimento_contrato : ""
  atendimento ||--o{ resposta_formulario : ""
  formulario ||--o{ questao : ""
  resposta_formulario ||--o{ resposta : "sem FK"
  documento }o--o| modelo_documento : ""
```
```mermaid
erDiagram
  processo ||--o{ processo_vinculo : "principal/incidente"
  processo ||--o{ publicacao : ""
  processo ||--o{ andamento : ""
  processo ||--o{ processo_publicacoes : timeline
  publicacao_etapa ||--o{ processo_publicacoes : ""
  publicacao ||--o{ publicacao_sugestao_prazo : ""
  publicacao ||--o{ publicacao_profissional : ""
  processo ||--o{ contraparte : ""
  processo ||--o{ requisicao_pagamento : ""
  requisicao_pagamento ||--o{ requisicao_pagamento_cliente : ""
  requisicao_pagamento_cliente ||--o{ requisicao_pagamento_etapa2 : ""
  requisicao_pagamento_cliente ||--o{ requisicao_pagamento_etapa3 : deposito
  processo }o--|| tipo_processo : ""
  processo }o--o| pessoa : responsavel
```
```mermaid
erDiagram
  contrato ||--o{ contrato_pessoa : clientes
  contrato ||--o{ contrato_processo : ""
  processo ||--o{ contrato_processo : ""
  contrato ||--o{ contrato_repasse : ""
  contrato ||--o{ contrato_representante : ""
  contrato ||--o{ contrato_pagamento_parcela : condicoes
  contrato ||--o{ contrato_documento : ""
  modelo_documento ||--o{ contrato_documento : ""
  modelo_documento ||--o{ modelo_doc_aplicacao : ""
```
```mermaid
erDiagram
  conta ||--o{ lancamento : parcelas
  conta ||--o{ conta_profissional : ""
  lancamento ||--o{ lancamento_profissional : ""
  lancamento }o--o| extrato : "circular"
  extrato }o--|| conta_caixa : ""
  extrato }o--o| lote_pagamento : ""
  lote_pagamento ||--o{ lote_pagamento_item : ""
  conta }o--o| contrato : origem
  conta }o--o| atendimento : origem
  conta }o--o| agendamento : origem
  conta }o--o| requisicao_pagamento : origem
  lancamento }o--o| contrato_pagamento_parcela : ""
  conta }o--|| categoria_conta : ""
  conta }o--|| tipo_documento_financeiro : ""
```
```mermaid
erDiagram
  requisicao_pagamento_etapa3 ||--o| levantamento_financeiro : ""
  levantamento_financeiro }o--|| beneficiario_credito : ""
  levantamento_financeiro }o--o| parceria_levantamento : ""
  parceria_levantamento ||--o{ parceria_levantamento_participante : ""
  levantamento_financeiro ||--o{ levantamento_financeiro_repasse : ""
  levantamento_financeiro ||--o{ levantamento_conta_cliente : ""
  levantamento_financeiro ||--o{ repasse_colaborador : ""
  repasse_colaborador }o--|| conta : "pagar/receber"
```
```mermaid
erDiagram
  agendamento ||--o{ mensagem : ""
  agendamento ||--o{ mensagem_agendada : ""
  template_escritorio ||--o{ mensagem : ""
  template_escritorio ||--o{ template_acao : ""
  template_escritorio ||--o{ template_escritorio_anexo : ""
  email_anexo ||--o{ mensagem_anexo : ""
  mensagem ||--o{ mensagem_anexo : ""
  email_assinatura ||--o{ template_escritorio : ""
  pessoa ||--o{ apchat_contato_log : ""
  apmail_conversa ||--o{ apmail_mensagem : ""
  apmail_conversa ||--o{ apmail_conversa_email : ""
```
```mermaid
erDiagram
  tarefa }o--|| tarefa_status : ""
  tarefa }o--|| system_users : destinatario
  tarefa }o--o| processo : ""
  tarefa }o--o| publicacao : ""
  tarefa ||--o{ tarefa_cliente : ""
  tarefa ||--o{ tarefa_comentario : ""
  tarefa ||--o{ tarefa_movimentacao : ""
  tarefa ||--o{ tarefa_horas_trabalhadas : ""
  tarefa ||--o{ tarefa_vinculo : subtarefa
```
```mermaid
erDiagram
  system_users ||--o{ system_user_group : ""
  system_group ||--o{ system_user_group : ""
  system_group ||--o{ system_group_program : ""
  system_program ||--o{ system_group_program : ""
  system_users ||--o{ system_user_program : ""
  system_users ||--o{ system_user_unit : ""
  system_unit ||--o{ system_user_unit : ""
  system_unit ||--o{ escritorio : ""
```

## 5. Ids mágicos e lookups com valores fixos (crítico para a migração)

No novo banco, todo id abaixo deve virar um `code` estável (enum ou coluna `codigo` UNIQUE), com uma tabela de-para no ETL. Nunca dependa do id numérico. **CONFIRMAR NO BANCO** que cada id existe com o nome esperado (`SELECT id, nome FROM <lookup>`).

| Lookup | Valores assumidos | Onde é usado |
|---|---|---|
| `estado_agenda` | 1 Agendado, 2 Cancelado, 3 Não compareceu, 4 Atendido, 5 Em atendimento, 6 Confirmado, 7 Aguardando validação do escritório | `app/model/EstadoAgenda.php:11-17`; literal `estado_agenda_id = 1` em `app/service/FakeDataService.php:149` |
| `grupo` (papel da pessoa) | 1 Profissional, 2 Cliente, 3 Fornecedor, 4 Representante legal, 5 Contraparte (também "entidade devedora"), 6 Parceiro | `app/model/Grupo.php:12-17`; `app/control/processos/RequisicaoPagamentos.php:10` (`GRUPO_ENTIDADE_DEVEDORA = 5`); migrações com `grupo_id = 6` e `= 2` (`2026-10-13-levantamento-financeiro.sql:90`, `2026-10-20-grupos-...sql:53-60`) |
| `tipo_pessoa` | 1 Física, 2 Jurídica | `TipoPessoa.php:9-10`; `2026-10-17-usuario-igual-cpf.sql:37` |
| `sexo` | 1 Não informado, 2 Masculino, 3 Feminino | `Sexo.php:9-11` |
| `tipo_processo` | 1 Judicial, 2 Extrajudicial | `TipoProcesso.php:9-10`; comparações `tipo_processo_id === 1` e `=== 2` (9 ocorrências em controls) |
| `tipo_profissional` | 1 Advogado | `TipoProfissional.php:12`; `tipo_profissional_id == 1` em controls |
| `publicacao_etapa` | 1 e 10 ficam ocultas na timeline e na última etapa; 8, 2, 15 e 16 são "etapas de abertura"; 3 = `TESTE` | `app/service/ProcessoFamiliaService.php:60,66`; `app/control/basico/ProcessosFormViewInterno.php:161,301,678`; `app/control/processos/ProcessoPublicacoesTimeLine.php:125,140`; view `processo_view` (`ARRAY[1,10]`); `PublicacaoEtapa.php:15` |
| `tipo_atendimento` | 1 Agendado, 2 Avulso | `TipoAtendimento.php:9-10` |
| `tipo_compromisso` | 1 Reunião, 2 Perícia, 3 Audiência, 4 Outros | `TipoCompromisso.php:12-15` |
| `tipo_conta` | 1 Receber, 2 Pagar, 3 Ambos | `TipoConta.php:12-14`; `tipo_conta_id IN (1,3)` (`2026-10-23-parcelas-anteriores-sem-repasse.sql:15`); `= 1` e `= 2` em controls e migrações |
| `tipo_conta_caixa` | 1 Banco, 2 Dinheiro | `TipoContaCaixa.php:9-10`; Fixtures |
| `tipo_extrato` | 1 Receber, 2 Pagar, 3 Transferência, 4 Entrada, 5 Saída | `TipoExtrato.php:9-13` |
| `tipo_pagamento` | 1 PIX, 2 Boleto, 3 Dinheiro, 4 Crédito, 5 Débito, 6 Cheque, 7 Transferência | `TipoPagamento.php:12-18` |
| `tipo_documento_financeiro` | 1 Atendimento, 2 Contrato, 3 Nota, 4 Manual, 5 Recibo, 6 Processo, 7 Custas, 8 Repasse. O "Repasse Colaborador" foi criado **por nome** (id variável) | `TipoDocumentoFinanceiro.php:12-19`; `2026-10-15-repasse-colaborador.sql:49`; buscas por nome ('Contrato', 'Atendimento') em migrações |
| `tipo_doc_financeiro_padrao` | 1 Nenhum, 2 Manual, 3 Atendimento, 4 Contrato, 5 Processo | `TipoDocFinanceiroPadrao.php:9-13` |
| `categoria_conta` | 1 Receita de serviços; "Recebimentos de agendamentos" e "Despesas com pessoal - advogados associados" localizadas **por nome** | `CategoriaConta.php:12`; `2026-10-29-agendamento-financeiro.sql:35`; `2026-10-15-repasse-colaborador.sql:54` |
| `classificacoes` | 1 Servidor público | `Classificacoes.php:12` |
| `modelo_doc_tipo_aplicacao` | 1 Financeiro, 2 Atendimento, 3 Contrato, 4 Processo, 5 Gerar | `ModeloDocTipoAplicacao.php:9-13` |
| `tipo_prazo` | 1 Útil, 2 Corrido | `TipoPrazo.php:15-16` |
| `contrato_pagamento_opcao` | 3 = percentual (condição "%" usada no levantamento) | `app/service/LevantamentoContextoService.php:12`; Fixtures `:90` |
| `unidade_indexador` | 1 = %, 2 = x (multiplicador) | `tests/levantamento/Fixtures.php:11` |
| `status_contrato_pagamento` | 2 e 3 gravados ao gerar o financeiro do contrato. O significado só vem pelo nome: CONFIRMAR NO BANCO | `app/control/contratos/ModalContratoGerarFinanceiro.php:611,614` |
| `contrato_status` | 1 = Aberto | `app/service/ContratoFinanceiroService.php:14`; `app/control/contratos/GerarContratoForm.php:677` |
| `tipos_requisicao_pagamento` | 2 = RPV, 3 = Precatório (CASE nos relatórios) | `app/control/processos/RequisicaoPagamentoListagemHeaderList.php:567`; `RequisicaoPagamentoRelatorioDinamico.php:539-838`; Fixtures `:66` |
| `status_requisicao_pagamento` | 5 = Depositado (Fixtures); "Quitado" localizado **por nome** (`UPPER(TRIM(nome)) IN ('QUITADO','QUITADA')`) | `tests/levantamento/Fixtures.php:66`; `app/service/RequisicaoQuitacaoService.php:18` |
| `financeiro_configuracao` | linha id 1 única | `FinanceiroConfiguracao.php:12` |
| `escritorio` | `escritorio_id = 1` fixo ao gerar contrato | `GerarContratoForm.php:676`; `FakeDataService.php:151` |
| `pessoa` | **id 1882** = a sociedade de advogados do escritório, recebe o repasse fixo do contrato | `app/control/contratos/GerarContratoForm.php:696` |
| `lancamento`/`conta` | `RELIGAR = [1144 => 1233, 1148 => 1682]`: ids de produção fixos num script de correção | `app/service/RepasseParcelasAnterioresService.php:16` |
| `system_group` | 1 = Admin (`ContaAdmin::GRUPO_ADMIN`, 15 usos); outros grupos por **nome**: 'Admin', 'Financeiro', 'Configurações', 'Financeiro do agendamento' | `app/service/ContaAdmin.php:9`; migrações `2026-10-09`, `2026-10-29`, `2026-10-30`, `2026-11-06` |
| `system_users` | 1 = admin do framework (`userid == 1`); 3, 4 e 5 = sócios com acesso direto aos logs; 23 = usuária do financeiro do agendamento | `app/control/configuracoes/LogCrontabHeaderList.php:97`; `2026-11-09-limpeza-madbuilder-permissoes.sql:47-51`; `2026-10-30-grupo-financeiro-agendamento.sql:20`; `2026-11-06-repasse-parcelas-anteriores.php:9` |
| `system_program` | id 197 = ProcessoSeekWindow (citado); demais por `controller` | `2026-09-22-pre-processo.sql:233` |
| APChat | tenant 21 = Curciol (1 no app1 de homologação) | `app/database/apchat/*.sql`; `pessoa.idapchat` |
| Domínios em texto (CHECK ou constante) | `beneficiario_credito.regra`, `parceria_levantamento.tipo`, `participante.nivel`, `lote_pagamento.acao`, `mensagem.resposta`/`entrega`, `mensagem_agendada.situacao`, `template_escritorio.categoria`/`origem`/`assinatura_modo`/`tipo_template`, `estado_agendamento.evento`, `apchat_contato_log.origem`/`operacao`/`situacao`, `apchat_fila.motivo`, `financeiro_configuracao.repasse_vencimento_tipo`, `email_assinatura.tipo` | Constantes nos models de §2 (por exemplo `EstadoAgendamento.php:8-17`, `TemplateEscritorio.php:16-46`, `ApchatContatoLog.php:13-27`) |

## 6. Inconsistências e problemas do esquema

**Dinheiro em ponto flutuante (`float8`).** Isso afeta todo o núcleo financeiro: `conta.total_conta`; `lancamento.valor`, `saldo`, `acrescimo`, `desconto` e `valor_total`; `extrato.entrada_valor` e `saida_valor`; os saldos de `conta_caixa`; `contrato.valor`; `contrato_pagamento_parcela.valor` e `saldo`; `conta_profissional`, `lancamento_profissional` e `_ajuste`; `procedimento_preco.valor`; os valores de `atendimento`, `*_procedimento`, `processo.valor_causa`, `requisicao_pagamento_cliente.valor` e `requisicao_pagamento_etapa3` (bruto, MLE e saldo). Percentuais em float8 também em `contrato_pessoa`, `contrato_repasse` e `parceiro`. As tabelas novas (levantamento, repasse, lote) já usam `numeric(14,2)` e `numeric(12,8)`, então **o mesmo valor convive em dois tipos** (por exemplo, etapa3 em float e levantamento em numeric). `agendamento_financeiro.valor` é `numeric(15,2)`, diferente do 14,2 das demais. Percentual guardado em texto: `contrato_pagamento_parcela.complemento_indexador varchar`.

**Datas e derivados em texto.** Há colunas `ano`, `mes` e `ano_mes` em **text** calculadas no PHP (agendamento, atendimento, conta, extrato e 6 em lancamento), redundantes e sujeitas a divergir da data real. Outros casos: `movimentacao.dt_movimentacao text`, `system_users.accepted_term_policy_at text`, `publicacao.termo_ref_data text`, `requisicao_pagamento_cliente.data_criacao` como **date** (nas demais é ts), `requisicao_pagamento_etapa2.protocolo_depre_entidade_devedora` como **date** apesar do nome sugerir número de protocolo. Nenhum timestamp tem fuso (`without time zone`), e a hora é assumida em America/Sao_Paulo (`2026-11-12-apmail-historico.sql:21`).

**Booleanos inconsistentes.** São `char(1)` com duas convenções: 'S'/'N' (ativo, quitada, cancelado, pre_processo, principal) e 'T'/'F' (aceita_receber_mensagen_whatsapp, online, publica, habilitado, readonly). Os novos usam `boolean` (`anterior_publicacao`, `tem_convite`, `de_mim`). Há comparações com `UPPER(TRIM(...))`, o que indica dado sujo (`publicacao_etapa.judicial`).

**FKs faltando** (coluna que é FK lógica, mas sem constraint):
- `conta.conta_origem_id` e `extrato.extrato_vinculado` (autorreferências).
- `agendamento.agendamento_original_id`.
- `processo_publicacoes.andamento_id`.
- `resposta.resposta_formulario_id` e `resposta.questao_id`.
- `levantamento_financeiro.extrato_id` e `cliente_categoria_conta_id`, `cliente_tipo_documento_id`, `cliente_tipo_pagamento_id`.
- `lote_pagamento.tipo_conta_id`, `criacao_user_id` e `desfeito_user_id`.
- `lote_pagamento_item.lancamento_id` e `extrato_id`, `repasse_colaborador.extrato_recebimento_id` e `levantamento_conta_cliente.extrato_recebimento_id` (sem FK de propósito, porque o "desfazer" apaga o extrato).
- `email_config.escritorio_id`, `whatsapp_config.escritorio_id`.
- `apchat_usuario.system_user_id`, `apmail_usuario.system_user_id`, `mensagem_agendada.system_user_id`, `apchat_contato_log.usuario_id`, `email_anexo` e `email_assinatura.system_user_id`.
- `cep_cache.cidade_id`.
- As colunas de auditoria de `publicacao_etapa`, `parceria_*`, `beneficiario_credito`, `levantamento_*`, `etapa_palavras_chaves`, `agenda_excecao`, `requisicao_pagamento*`, `tipos_requisicao_pagamento`, `status_requisicao_pagamento`, `unidade_indexador` e `contrato_config`.
- Cruzamento de bancos: as tabelas dos bancos `log` e `communication` guardam `login` e `system_user_id` sem FK possível.

**FKs duplicadas** (mesma constraint duas vezes): `assunto.area_id`, `processo.area_id`, `contrato_documento.modelo_documento_id`, `documento.modelo_documento_id`, `documento_base_contrato.modelo_documento_id`, `modelo_doc_aplicacao.modelo_documento_id`, `padrao_atend_modelo_doc.modelo_documento_id`.

**Índices faltando.** O banco inteiro tem 43 índices; o Postgres não indexa FKs sozinho. Sem índice em colunas filtradas ou unidas com frequência:
- `lancamento(conta_id)`, `(dt_vencimento)`, `(dt_pagamento)`, `(extrato_id)`.
- `conta(pessoa_id, tipo_conta_id, quitada)`, `(contrato_id)`, `(conta_origem_id)`.
- `extrato(conta_caixa_id, data_lancamento)`, `(lancamento_id)`.
- `agendamento(agenda_id, dt_inicial)`, `(cliente_id)`.
- `estado_agendamento(agendamento_id)`, `mensagem(agendamento_id)`.
- `publicacao(processo_id)`, `(data_disponibilizacao)`, `(numero_unico_processo)`.
- `processo_publicacoes(processo_id)`, `andamento(processo_id)`.
- `contrato_processo(processo_id)`, `(contrato_id)`, `contrato_pessoa(cliente_id)`.
- `pessoa_grupo(pessoa_id, grupo_id)`, `pessoa(cpf_cnpj)`, `pessoa(nome_busca)`, `pessoa(usuario)`, `pessoa_contato(pessoa_id)`.
- `tarefa(usuario_destinatario_id, tarefa_status_id)`.
- `requisicao_pagamento_cliente(requisicao_pagamento_id)`, `requisicao_pagamento_etapa3(requisicao_pagamento_cliente_id)`.
- `lancamento_profissional(lancamento_id)`, `conta_profissional(conta_id)`.
- `system_user_group(system_user_id)`, `system_group_program(system_group_id)`.

**Unicidades faltando** (regras que só o PHP garante):
- `system_users.login`.
- `pessoa.usuario` (login do portal) e `pessoa.cpf_cnpj`.
- Os pares N:N: `pessoa_grupo`, `contrato_pessoa`, `contrato_processo`, `system_user_group`, `system_group_program`, `system_user_program`, `atendimento_contrato`, `processo_vinculo`.
- `template_escritorio (escritorio_id, chave)`.
- `estado_agenda.nome`.

**Outros problemas:**
- Colunas fora do model, gravadas por SQL cru: `pessoa.idapchat`, `pessoa_contato.idapchat`, `lancamento.anterior_publicacao`, `lancamento.recebido_sem_repasse` (e `escritorio.webhook_apchat_*`).
- Ids `max+1` (procedimento e system_*) sujeitos a corrida; as migrações os inserem com `MAX(id)+ROW_NUMBER()`.
- Nomes de pessoa gravados em NFD e NFC misturados: as migrações e a Fixtures comparam com `normalize(nome, NFC)` (`2026-10-13-levantamento-financeiro.sql:139`).
- Segredos em texto puro: `email_config.password`, `escritorio.token_apchat`, `token_apmail`, `webhook_apchat_chave` e `whatsapp_config.api_token` (ver módulo 13).
- `pessoa.senha` do portal. O formato do hash (CONFIRMAR NO BANCO) define se dá para migrar ou se é preciso forçar a troca de senha.
- `system_preference.id varchar`.
- `apmail_conversa_email` sem PK.
- Regras de negócio que dependem do **nome** do cadastro (categoria, tipo de documento, status "Quitado", grupos): renomear na tela quebra a regra.

## 7. Estratégia de migração (decisão do usuário: big-bang, banco novo redesenhado, ETL repetível)

Desenho recomendado do ETL:
1. **Fontes somente leitura.** Restaurar o dump de produção (os 3 bancos) numa instância de staging. O ETL lê dela, nunca da produção. Os bancos `curciol_log` e `curciol_communication` entram como arquivos ou tabelas de histórico, e não no domínio novo.
2. **Arquitetura em 3 camadas no Postgres de destino:**
   - `legacy` (cópia bruta via `postgres_fdw` ou `pg_restore` das tabelas usadas).
   - `etl` (tabelas de de-para e quarentena).
   - `public` (o esquema novo).
   Cada passo é um script SQL ou TypeScript idempotente: `TRUNCATE ... RESTART IDENTITY CASCADE` no destino e depois `INSERT ... SELECT`. Dá para rodar N vezes. A ordem segue a topologia das FKs (lookups → pessoas → processos e contratos → agenda e atendimento → financeiro → levantamentos → comunicação → tarefas).
3. **Ids.** Preservar o id legado como PK sempre que a tabela continuar 1:1 (simplifica conferência, links e logs). Depois da carga, `setval` em cada sequence/identity para `max(id)+1`. Onde a tabela for remodelada, guardar `legacy_id` com índice UNIQUE.
4. **De-para de lookups e ids mágicos (§5).** Tabela `etl.map_<lookup>(legacy_id, legacy_nome, novo_codigo)`, mantida à mão e versionada. O ETL **falha** se algum id legado não tiver mapeamento. Os domínios em texto viram enums do Postgres ou CHECKs.
5. **Transformações padronizadas:**
   - `float8` → `numeric(14,2)` com `round(x::numeric, 2)`, registrando em `etl.diferencas` toda linha em que `abs(x - round(x,2)) > 0.000001`.
   - Percentuais → `numeric(12,8)`; `complemento_indexador` → numeric.
   - `char(1)` S/N/T/F → `boolean`, com tabela de valores aceitos e quarentena para o resto.
   - Colunas `ano`/`mes`/`ano_mes` em texto: descartar (viram colunas geradas ou índices de expressão).
   - Timestamps → `timestamptz`, interpretados como America/Sao_Paulo.
   - Nomes normalizados para NFC; CPF/CNPJ só com dígitos; telefones em E.164 (55 + DDD).
   - Colunas fora do model (`idapchat`, `anterior_publicacao`, `recebido_sem_repasse`) migradas explicitamente.
6. **Integridade.** Criar no destino todas as FKs e UNIQUEs que faltam (§6). Linha órfã ou duplicada vai para `etl.quarentena(tabela, legacy_id, motivo)` e não aborta a carga. O relatório de quarentena precisa estar vazio, ou aceito pelo negócio, antes do corte.
7. **Validação automática a cada rodada:**
   - Contagem por tabela (legado x novo, menos o que foi descartado ou quarentenado).
   - Somas de controle: `sum(total_conta)` por tipo de conta, `sum(valor)` de lançamentos abertos e quitados, saldo por conta-caixa recalculado a partir do extrato e comparado com `saldo_instantaneo`, total do levantamento (`z`, `aa`, `ac`, `ad`) e soma de repasses por ficha.
   - Parcerias: 100% por período, como em `tests/levantamento/EsquemaTest.php`.
   - Amostras de telas: o portal (`processo_view`) devolve os mesmos processos por cliente.
8. **Permissões.** Não migrar `system_program` e `system_group_program` (são telas do Adianti). Migrar usuários, grupos e vínculos, e mapear grupos para os papéis novos numa matriz aprovada pelo negócio. As senhas dependem do formato do hash (CONFIRMAR).
9. **Arquivos.** Os caminhos em `documento.filename`, `contrato_documento.filename`, `anexo.arquivo`, `email_anexo.caminho`, `pessoa.foto` e `escritorio.logo_documento` apontam para o disco do PHP (`files/`, `assinaturas/`). O ETL precisa copiar os arquivos e reescrever os caminhos, conferindo existência e hash.
10. **APChat.** O banco externo continua o mesmo. O novo sistema reinstala ou reaproveita o schema `curciol` (§3) e preserva `pessoa.idapchat` e `pessoa_contato.idapchat`.
11. **Corte.** Ensaios completos em staging, cronometrados. Na janela: congelar o PHP (só leitura), dump final, ETL, validação, virada de DNS. O rollback é reabrir o PHP, que nunca é alterado.

Prós: esquema limpo (numeric, boolean, FKs, índices), ids preservados, rodadas repetíveis com conferência objetiva. Contras: janela de indisponibilidade, esforço de mapear lookups e quarentena, e risco de diferença de centavos float→numeric (mitigado pelo relatório de diferenças). Sem dupla escrita.

## 8. CONFIRMAR NO BANCO (pedir ao usuário)
1. `SELECT id, nome FROM` cada lookup de §5, principalmente `status_contrato_pagamento`, `status_requisicao_pagamento`, `tipos_requisicao_pagamento`, `publicacao_etapa` (ids 1, 2, 3, 8, 10, 15, 16), `contrato_pagamento_opcao`, `unidade_indexador`, `estado_agenda`, `grupo`, `tipo_documento_financeiro`, `categoria_conta`.
2. Que `pessoa.id = 1882` é a sociedade do escritório e que os ids 1144, 1148, 1233 e 1682 de `RepasseParcelasAnterioresService` ainda são relevantes.
3. As CHECK constraints reais (o extrator deste documento só leu `ADD CONSTRAINT ... CHECK`; as CHECKs criadas inline nas migrações, como `agenda_excecao`, `mensagem.entrega`, `apchat_usuario`, `beneficiario_credito.regra` e `parceria_levantamento.tipo`, precisam ser conferidas no dump).
4. A contagem de linhas de cada tabela, para decidir o que é morto (§2, tabelas mortas e herança da clínica).
5. O formato do hash de `system_users.password` e de `pessoa.senha`.
6. Valores distintos de cada coluna char(1) (S/N/T/F e lixo) e de `tipo_lancamento`.
7. Duplicidades que os novos UNIQUEs barrariam: `system_users.login`, `pessoa.cpf_cnpj`, `pessoa.usuario`, pares N:N, `template_escritorio(escritorio_id,chave)`.
8. Órfãos das FKs faltando (§6).
9. Linhas em `float8` com mais de 2 casas.
10. Quantos escritórios existem (o código assume `escritorio_id = 1`).
11. Se as tabelas `fluxo_caixa_*` são preenchidas por alguma rotina.
12. Pessoas com nome em NFD.

## 9. Dúvidas abertas para o negócio
1. **Multi-escritório.** O código fixa `escritorio_id = 1` e a sociedade 1882. O novo sistema deve ser monoescritório (simplifica) ou manter `escritorio_id` em tudo?
2. **Histórico de log** (`curciol_log`, `system_change_log`). Migrar para a auditoria nova, arquivar em arquivo ou descartar? Muda o volume do ETL e a auditoria disponível.
3. **Herança da clínica** (material, procedimento, especialidade, formulário, médico assistente). Continua em uso? Se não, sai do domínio novo.
4. **Senhas do portal e dos usuários.** Se o hash não for compatível, todos redefinem a senha no primeiro acesso?
5. **Diferenças de centavos** float→numeric. Qual tolerância é aceitável e quem aprova o relatório?

## 10. Inventário de arquivos analisados
`docs/banco/curciol-schema.sql`, `curciol_communication-schema.sql`, `curciol_log-schema.sql`; `app/model/**` (197 models, inclusive `admin/`, `communication/`, `log/`); as 67 migrações de `app/database/migrations/`; `app/database/apchat/*.sql`; `docs/apchat-2026-11-03/*.sql`, `docs/contatos-producao/apchat-trigger-curciol-v2.sql`, `docs/apchat-2026-11-13/servidor/ensaio-atualizacao.sql`, `docs/auditoria-financeiro-levantamentos.sql`; `tests/levantamento/EsquemaTest.php`, `tests/levantamento/Fixtures.php`; `app/service/ApchatBancoService.php`, `AmbienteService.php`, `ProcessoFamiliaService.php`, `RepasseParcelasAnterioresService.php`, `ContaAdmin.php`, `ContratoFinanceiroService.php`, `LevantamentoContextoService.php`, `RequisicaoQuitacaoService.php`; controls citados em §5.
