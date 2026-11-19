# Módulo: 13 — Auditoria transversal de segurança, performance e arquitetura

> Fonte: `E:\Projetos\Curciol` (branch main = produção, commit cb1ef83). Toda afirmação cita `arquivo:linha` ou `commit <hash>`.
> Nenhuma senha, token, chave ou dado pessoal real foi copiado. Os arquivos de configuração com segredos (`app/config/escritorio.php`, `communication.php`, `log.php`, `permission.php`, `apchat.php`, `apchat-teste.php`, `apmail.php`, `ambiente.php`) **não foram abertos**. Em `app/config/application.ini` só foram lidas as linhas sem `seed/pass/token/key/secret`.
> Esquema de banco consultado por grep em `E:\Projetos\Curciol Node\docs\banco\curciol-schema.sql`.
> Escopo: este módulo **não** descreve regras de negócio. Ele lista o que o novo sistema (Next.js + Node + PostgreSQL, `docs/Design.txt`) precisa fazer **diferente** para não repetir os problemas. Quando a regra é de outro módulo, cito "ver módulo NN-xxx".

---

## 1. Visão geral

### 1.1 Como o legado protege as coisas hoje (para entender os achados)
- **Roteamento:** toda chamada passa por `engine.php` (AJAX) ou `index.php` (página). O nome da classe vem de `$_REQUEST['class']` e o método de `$_REQUEST['method']`. Qualquer método `public static` da classe pode ser chamado por URL (`engine.php?class=X&method=Y`). Isso é **detalhe do framework Adianti**, mas é a origem da maior parte dos riscos de "ação sem conferência no servidor".
- **Autorização por tela (programa):** `engine.php:47-64` só confere se a classe está em `TSession::getValue('programs')` (programas dos grupos do usuário) **ou** em `AcessoPublicoService::logadoPode()`. **Não existe** conferência por ação (ver/criar/editar/excluir) nem por registro. Quem abre a tela pode chamar qualquer método dela, com qualquer `id`.
- **Telas sem login:** `AcessoPublicoService` (`app/service/AcessoPublicoService.php:13-31`): `TODOS` = `LoginForm`, `PublicView`, `Home`, `AgendamentoView`; `PORTAL` (cliente logado no portal) = `MeusDocumentoList`, `ProcessoViewHeaderList`, `ProcessosFormView`, `ProcessosFormViewInterno`, `ProcessoPublicacoesTimeLine` e os serviços `AdiantiMultiSearchService`, `AdiantiUploaderService`, `AdiantiAutocompleteService`.
- **Equipe logada ganha extra, sem grupo:** `DENTRO_DE_OUTRAS` (`AcessoPublicoService.php:19-20`) = `ProcessoPublicacoesForm`, `PublicacaoAlterEtapaForm`, `AndamentoAlterEtapaForm`, `ContratoDateForm`, `ParceirosHeaderList`, `RequisicaoPagamentoVisualizacaoAba`, `RequisicaoPagamentoRelatorioDinamico`, mais as permissões padrão de `engine.php:87-100` (`TStandardSeek`, `AdiantiMultiSearchService`, `AdiantiUploaderService`, `AdiantiAutocompleteService`, `MessageList`, `NotificationList`, `MailList`, `TopoNotificacoes`, `TopoAbrir`, `SearchBox`, `SearchInputBox`, `BuilderConfigForm`, `EmptyPage`).
- **CSRF:** só a conferência do cabeçalho `Origin` em POST de usuário logado (`engine.php:34-46`, commit `11c129d`). Sem token CSRF; GET muda estado (ex.: `onDelete`, `onConfirmar`).
- **Multi-escritório:** existe `escritorio` ligado a `system_unit` e filtros `escritorio_id IN (SELECT id FROM escritorio WHERE system_unit_id = '{$filterVar}')` nas listas (ex.: `AgendamentoList.php:95`, `ContaReceberList.php:209`). O filtro é **da listagem**; abrir um registro por `id` não confere unidade (ver §10, IDOR). Ver módulo 11-plataforma-acesso-portal.

### 1.2 Atores relevantes para segurança
| Ator | Como entra | Superfície |
|---|---|---|
| Anônimo | sem sessão | `LoginForm`, `Home` (login do portal por CPF/CNPJ), `PublicView`, `AgendamentoView` (links assinados), `apchat-webhook.php`, `download.php` (recusa sem sessão), imagens de `assinaturas/` |
| Cliente do portal | CPF/CNPJ + senha (`TSession portal_cliente_id`) | telas `PORTAL`, `download.php` só de `tmp/`, upload pelo `AdiantiUploaderService` |
| Equipe | login + senha + unidade (`/login-adm`) | todas as telas dos grupos + `DENTRO_DE_OUTRAS` |
| Admin | grupo 1 | `SystemDatabaseExplorer`, `SystemSQLPanel`, `SystemPHPInfoView`, usuários/grupos/programas, tokens das integrações |
| APChat (servidor) | `apchat-webhook.php?chave=` | grava eventos em `apchat_webhook_evento` |
| Cron | `cmd.php` (só CLI, `cmd.php:2-5`) | `ApchatFilaService::processar` (5 min), `ApchatRespostaService::vigiar` (1 min, também envia lembretes), sincronização do APMail |

---

## 2. Entidades e dados (do ponto de vista de segurança/performance)

Fonte: `curciol-schema.sql` (187 tabelas, 43 índices criados à mão, 426 FKs).

### 2.1 Dados pessoais e sensíveis (LGPD)
| Dado | Onde | Observação |
|---|---|---|
| CPF/CNPJ | `pessoa.cpf_cnpj varchar(14)` (schema:271) | também é o **login do portal** (commit `397f436`). É identificador e credencial ao mesmo tempo. |
| Senha do portal | `pessoa.senha varchar(255)` (schema:290) | conferir em 11-plataforma como é gravada (hash ou texto); o novo sistema **deve** usar hash Argon2id/bcrypt. |
| Senha da equipe | `system_users.password text` (schema:1685/3515) | `SystemUsers.php:8335-8343`: aceita **MD5 legado** e migra para `password_hash` no login. Usuários que não entram desde a migração continuam com MD5. |
| Dados de saúde/previdência | processos previdenciários, publicações (texto integral do DJe), atendimentos, formulários (`FormularioService`), documentos gerados (`files/documents/`) | sensíveis no sentido da LGPD art. 5º II (saúde) quando há laudos/CIDs nos textos. Sem classificação nem criptografia em repouso. |
| Telefones/e-mails | `pessoa_contato`, `mensagem.destino`, `apchat_*`, `apmail_*` | conversas de WhatsApp e e-mails do cliente ficam copiadas no banco da Curciol (`apmail_mensagem`, eventos do webhook por 3 dias). |
| Autorização LGPD de contato | coluna por pessoa (default `F`; 130 de 12.063 autorizadas em 06/11 — `docs/revisao-2026-11-06/relatorio-COD.md` §2 item 2) | é regra de negócio (ver módulo 08). |
| Logs | `system_sql_log` (SQL completo com valores), `system_access_log`, `system_change_log` (antes/depois de cada registro), `tmp/php_errors.log` (`init.php:12`) | o log de SQL e o de alterações guardam CPF, valores e textos em claro, sem prazo de retenção. |

### 2.2 Tipos inadequados (corrigir no novo banco)
- **Dinheiro em `double precision`** (45 colunas). Entre elas: `lancamento.valor/saldo/acrescimo/desconto/valor_total`, `conta.total_conta`, `conta_caixa.saldo_inicial/saldo_instantaneo/saldo_nao_compensado`, `extrato.entrada_valor/saida_valor`, `contrato.valor`, `contrato_pagamento_parcela.valor/saldo`, `lancamento_profissional.valor`, `lancamento_profissional_ajuste.valor`, `conta_profissional.valor`, `requisicao_pagamento_cliente.valor`, `requisicao_pagamento_etapa3.valor_bruto_depositado/valor_mle/saldo_bruto`, `procedimento_preco.valor`, `atendimento*.valor*`, `processo.valor_causa`, `fluxo_caixa_*.entrada/saida/saldo`. O código compensa com `round(..., 2)` espalhado (ex.: `ExtratoSelecaoTrait.php:117`). **Novo sistema:** `numeric(14,2)` para valores, `numeric(9,6)` para percentuais (`contrato_pessoa.percentual`, `conta_profissional.percentual`, `contrato_repasse.percentual`, `lancamento_profissional.percentual`, `parceiro.percentual` também estão em `double precision`), e no Node usar `decimal.js`/centavos inteiros — nunca `number` de ponto flutuante para somar dinheiro.
- **Booleanos em `character(1)`/`bpchar`** ('S'/'N', 'T'/'F', 'Y'/'N' — 139 ocorrências de `bpchar/character(1)`). Novo sistema: `boolean NOT NULL DEFAULT false`.
- **Datas:** o banco roda em UTC e o PHP em `America/Sao_Paulo` (handoff 06/11). Há bug real de 3 h (`relatorio-COD.md` B1, `ApchatContatoList.php:271`). Novo sistema: `timestamptz` em todas as colunas de instante, conversão só na borda (UI), `date` puro para vencimentos.
- **IDs de log com `IDPOLICY = 'max'`** (`app/model/log/SystemSqlLog.php:16`) causavam `duplicate key` sob concorrência (corrigido na homologação pelo commit `d8d7fd1`/migração `2026-11-06-log-operacional-sequencias.sql`). Novo sistema: `bigint GENERATED ALWAYS AS IDENTITY` em tudo; nunca `MAX(id)+1`.

### 2.3 Índices existentes (os 43) e os que faltam
Existentes, resumidos: `agenda_excecao(agenda_id, dt_inicio, dt_final)`, `agendamento_financeiro(agendamento_id)`, `apchat_contato_log(pessoa_id, id DESC)`, `apchat_fila(proxima_tentativa)`, `apchat_webhook_evento(recebido_em)`, `apmail_mensagem(conversa_id, mensagem_em)`, `conta(requisicao_pagamento_id)`, parciais em `conta(agendamento_id)`, `extrato(lote_pagamento_id)`, `levantamento_conta_cliente(*)`, `lote_pagamento*`, parciais em `mensagem(...)`, `mensagem_agendada(agendamento_id)` e parcial `situacao='PENDENTE'`, parciais em `pessoa(idapchat)`, `pessoa_contato(...)` incluindo telefone só dígitos, `processo(numero_cnj_numero)` parcial e `pre_processo`, GIN trigram em `publicacao(titulo)` e `tarefa(titulo)`, `repasse_colaborador(*)`, `template_escritorio*`.

**O PostgreSQL não cria índice para FK.** Há 426 FKs e nenhum índice nas colunas mais filtradas. Faltam, no mínimo (todas usadas em filtros/joins citados neste documento):

| Tabela | Índice sugerido | Usado por |
|---|---|---|
| `agendamento` | `(agenda_id, dt_inicial, dt_final)`; `(cliente_id)`; `(estado_agenda_id)` | calendário, `AgendaConflitoService`, horários disponíveis, portal |
| `agenda_profissional` | `(profissional_id)`, `(agenda_id)` | subconsulta de acesso em todas as listas de agenda (`AgendamentoList.php:156-158`) |
| `bloqueio`, `compromisso` | `(agenda_id, dt_inicio, dt_fim)` | conflito de horário |
| `lancamento` | `(conta_id)`; `(dt_vencimento)`; parcial `(dt_vencimento) WHERE dt_pagamento IS NULL`; `(extrato_id)` | contas a receber/pagar (`ContaReceberList.php:1164-1170`), dashboards |
| `conta` | `(pessoa_id)`, `(tipo_conta_id, escritorio_id)`, `(contrato_id)` | listas financeiras |
| `extrato` | `(conta_caixa_id, data_compensacao)`, `(lancamento_id)` | saldo, extrato, compensação |
| `lancamento_profissional` | `(lancamento_id)`; `lancamento_profissional_ajuste(lancamento_profissional_id)` | repasses, exclusões em cascata (`ContratoFinanceiroService.php:155-157`) |
| `pessoa_grupo` | `(grupo_id, pessoa_id)` único | **todas** as combos de cliente/profissional (`... WHERE grupo_id = '{$filterVar}'`, >60 telas) |
| `pessoa` | `(cpf_cnpj)` único parcial; trigram em `nome` (`unaccent`) | login do portal, buscas por nome com `ilike '%..%'` |
| `contrato_pessoa` | `(cliente_id)`, `(contrato_id)`; `contrato_processo(processo_id)`, `(contrato_id)`; `contrato_repasse(contrato_id)` | portal, filtros de processo/contrato |
| `processo` | `(responsavel_id)`, `(processo_pai_id)` se houver | lista de processos, famílias (`ProcessoFamiliaService`) |
| `publicacao` | `(processo_id)`, `(publicacao_etapa_id) WHERE publicacao_etapa_id IS NULL`, `(data_disponibilizacao)` | `APIPublicacaoController::onVerificaPublicacaoEtapa` (`:559-569`) |
| `andamento` | `(processo_id, data_andamento)` | timeline do portal |
| `atendimento` | `(agendamento_id)`, `(cliente_id)` | `MeusDocumentoList.php:155`, dashboards |
| `tarefa` | `(usuario_destinatario_id, tarefa_status_id)`, `(processo_id)`, `(publicacao_id)`, `(data_entrega)` | `TarefaList`, Kanban |
| `mensagem` | `(agendamento_id)` | histórico do agendamento (`AgendamentoFormView.php:735`) |
| `system_access_log` | `(login, login_time DESC)` | `UsuarioOnlineService.php:16` (`DISTINCT ON (login)`) |
| `system_user_group`, `system_group_program` | `(system_user_id)`, `(system_group_id)` | carga de permissões no login |

Regra para o novo sistema: **toda FK ganha índice**, salvo justificativa escrita; toda coluna usada em `WHERE`/`ORDER BY` de uma lista paginada ganha índice composto que cubra filtro + ordenação.

---

## 3. Telas e funcionalidades

Não aplicável (módulo transversal). As telas citadas estão descritas nos módulos 01 a 11. Aqui só aparecem como local de achado.

---

## 4. Regras (requisitos de segurança e performance que o novo sistema deve cumprir)

Numeração `RN-SEG-xxx` (segurança), `RN-PERF-xxx` (performance), `RN-ARQ-xxx` (arquitetura). São **requisitos testáveis** derivados dos achados.

### Segurança
- **RN-SEG-001 — Autorização no servidor por ação e por registro.** Toda rota de API confere (a) sessão válida, (b) permissão da ação (`recurso:ação`, ex.: `conta:editar`), (c) escopo do registro (escritório/unidade, cliente do portal, agenda do profissional). Teste: usuário sem `financeiro:ler` chamando `GET /api/contas/123` recebe 403; usuário de outro escritório recebe 404. **Fonte do problema:** `engine.php:47-58` só confere a classe.
- **RN-SEG-002 — Nenhuma tela "liberada por estar dentro de outra".** A lista `DENTRO_DE_OUTRAS` (`AcessoPublicoService.php:19-20`) dá a qualquer usuário logado acesso a `RequisicaoPagamentoRelatorioDinamico`, `RequisicaoPagamentoVisualizacaoAba` (financeiro de levantamento), `ContratoDateForm` (altera data de contrato), `PublicacaoAlterEtapaForm`, `AndamentoAlterEtapaForm`. No novo sistema cada endpoint dessas ações exige a permissão do recurso pai.
- **RN-SEG-003 — SQL só parametrizado.** Proibido concatenar valor vindo da requisição em SQL, inclusive nome de coluna e direção de ordenação; colunas e ordenações vêm de uma lista fechada no código (o legado já fez isso em `6d39c6b`/`b08cf9d`). Usar o ORM/query builder com parâmetros (`$1`) ou `sql` tagged template. Teste automatizado: varredura de código (lint) proibindo template string com `${` dentro de `query(`.
- **RN-SEG-004 — Nenhuma desserialização de dado do cliente.** Proibido `unserialize`/`eval`/`Function()`/desserializadores de objetos sobre entrada; estado entre telas vai em JSON validado por Zod. **Fonte:** 45 chamadas `unserialize()` sem `allowed_classes` (ver §10).
- **RN-SEG-005 — Escape de saída por padrão.** React já escapa; proibido `dangerouslySetInnerHTML` exceto via sanitizador (DOMPurify no servidor/cliente) com lista de tags. Variáveis de template de e-mail/WhatsApp (`{$cliente}`, `{$observacao}`) são escapadas para HTML no canal e-mail e enviadas como texto puro no WhatsApp.
- **RN-SEG-006 — CSRF.** Cookies de sessão `HttpOnly; Secure; SameSite=Lax`; toda mutação só por `POST/PUT/PATCH/DELETE` (nunca GET), com conferência de `Origin` **e** token CSRF (double-submit) ou Server Actions do Next (que conferem origem). Links de e-mail que mudam estado (confirmar/cancelar agendamento) abrem uma página de confirmação com botão (POST), não mudam estado no GET.
- **RN-SEG-007 — Senhas.** Hash Argon2id (ou bcrypt cost ≥ 12). Sem MD5: na migração, usuários com hash MD5 são marcados `precisa_redefinir=true` e recebem link de redefinição; não manter verificação MD5. Política mínima: 12 caracteres, checagem contra lista de senhas vazadas (k-anonymity HIBP opcional ou lista local), sem regra de "trocar a cada N dias".
- **RN-SEG-008 — Limite de tentativas** no login da equipe **e** do portal: 10 falhas por identificador em 15 min → espera de 15 min (regra atual do portal, `PortalLoginLimite.php:9-11`), mais limite por IP (ex.: 100/15 min) guardado no PostgreSQL (tabela `login_tentativa`), não em arquivo. Mensagem genérica "Usuário ou senha inválidos". O login da equipe hoje **não tem limite** (só `sleep(2)` em `LoginForm.php:342` e reCAPTCHA opcional).
- **RN-SEG-009 — Sessão.** ID regenerado no login (o legado faz: `LoginForm.php:225`, `27aeafe` no portal), expiração por inatividade (sugestão: 8 h equipe, 30 min portal) e absoluta (12 h), logout invalida no servidor, sessão guardada no PostgreSQL (tabela `sessao`) para permitir "derrubar sessões" do usuário quando a senha/permissão muda. Mudança de permissão vale na hora (hoje só após novo login — handoff 06/11 "Permissão de programa fica na sessão").
- **RN-SEG-010 — Tokens.** Todo token (redefinir senha, link de agendamento, convite) é aleatório de 32 bytes (`crypto.randomBytes`), guardado só como hash SHA-256 no banco, com `finalidade`, `expira_em`, `usado_em` (uso único quando a ação é única). JWT só se for necessário para API externa, com `aud`, `exp` curto e chave própria (não o mesmo segredo de outras coisas). **Fonte:** hoje um único `seed` do `application.ini` assina JWT (`ApplicationAuthenticationService.php:142`), cifra o token dos links de agendamento (`AgendamentoService.php:35`), assina hash do autocompletar (`f07205e`) e das extensões de upload (`AdiantiUploaderService.php:77`). Vazou o seed, cai tudo.
- **RN-SEG-011 — Upload.** Lista fechada de extensões **e** conferência do tipo real (magic bytes, `file-type`), tamanho máximo por arquivo e por envio (hoje e-mail: 10 MB/arquivo, 20 MB/total, `EmailAnexoService.php:12-15`), nome gerado pelo servidor (UUID), armazenamento fora da raiz web (volume Docker ou S3-compatível), download só por rota autenticada que confere o dono, `Content-Disposition: attachment` para tudo que não for PDF/imagem, `X-Content-Type-Options: nosniff`. Antivírus (ClamAV) opcional — só se o escritório exigir.
- **RN-SEG-012 — Download por ID, nunca por caminho.** `GET /api/arquivos/:id` → busca o registro, confere permissão/escopo, faz stream. Nunca receber caminho de arquivo na URL. **Fonte:** `download.php:14-17` recebe caminho relativo.
- **RN-SEG-013 — Webhook.** Assinatura HMAC-SHA256 do corpo com segredo no cabeçalho (se o APChat suportar), ou, se não suportar, segredo em **cabeçalho** (não na query string, que vai para logs de acesso), comparação em tempo constante, lista de IPs, limite por IP (hoje 300/min, `ApchatWebhookService.php:19`), tamanho máximo 1 MB (`:14`), idempotência por id do evento (tabela com `UNIQUE(evento_id)`), rejeitar eventos com timestamp > 5 min (anti-replay) quando o payload trouxer horário.
- **RN-SEG-014 — Segredos fora do código e do repositório.** Variáveis de ambiente injetadas pelo Dokploy; nada de `NEXT_PUBLIC_` com segredo; tokens de integração (APChat/APMail) cifrados no banco (AES-256-GCM com chave de ambiente) e nunca devolvidos ao navegador (o legado já faz o "não devolver": `271fafa`). Rotação documentada.
- **RN-SEG-015 — Nada de ferramentas de administração na aplicação.** Não portar `SystemSQLPanel`, `SystemDatabaseExplorer`, `SystemPHPInfoView`, `db-mad-manager.php`, `install.php`, instaladores, servidor REST do Mad Builder. Administração de banco é feita fora (psql/pgAdmin pela VPN/túnel).
- **RN-SEG-016 — Cabeçalhos de segurança** em todas as respostas (middleware do Next): `Strict-Transport-Security: max-age=31536000; includeSubDomains`, `Content-Security-Policy` com nonce (sem `unsafe-inline` em script), `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` mínima, `frame-ancestors 'none'` (exceto se o APChat precisar embutir). CORS: **nenhum** `Access-Control-Allow-Origin` por padrão (o legado tinha `*` em `MadRestServer.php:9`, hoje desativado).
- **RN-SEG-017 — Portal do cliente isolado.** Toda consulta do portal recebe `cliente_id` **da sessão**, nunca do parâmetro; teste de regressão para cada endpoint do portal com o id de outro cliente → 404. Inclui processos da família (pai/filho, ver módulo 04), documentos, agendamentos, timeline e downloads.
- **RN-SEG-018 — LGPD.** Registro de acesso a dados sensíveis (quem viu o cadastro/processo de quem), retenção definida para logs (sugestão: 12 meses para acesso, 5 anos para alterações financeiras — **confirmar com o negócio**), mascaramento de CPF em listas e logs (`***.456.789-**`), exportação e exclusão/anonimização a pedido do titular, consentimento de contato (já existe, ver módulo 08) com data e origem.
- **RN-SEG-019 — Erros.** Nunca mostrar mensagem de exceção/SQL ao usuário (hoje `new TMessage('error', $e->getMessage())` em centenas de `catch`, ex.: `LoteCompensarForm.php:31`; `relatorio-AGE` mostrou `SQLSTATE[23505]` na tela). Resposta genérica com `requestId`; detalhe só no log.

### Performance
- **RN-PERF-001 — Paginação, filtro e ordenação no servidor** para toda lista (Design.txt §8), com `LIMIT/OFFSET` até ~10 mil linhas e **keyset** (`WHERE (data, id) < ($1,$2)`) para tabelas grandes (publicação, andamento, extrato, lançamento, mensagens, logs). Total de registros por `count(*)` só quando barato; senão "mais de N".
- **RN-PERF-002 — Sem N+1.** Toda lista carrega relacionamentos com `JOIN` ou `WHERE id = ANY($1)` em lote. Teste: lista de 100 linhas executa ≤ 5 consultas (contar em teste de integração).
- **RN-PERF-003 — Índice para toda FK e todo filtro** (§2.3).
- **RN-PERF-004 — Saldo de conta-caixa** mantido por transação com `SELECT ... FOR UPDATE` na conta-caixa (o legado já faz em `ContaCaixaSaldoService.php:29-33` — **preservar**), e conferência noturna que recalcula a soma e alerta divergência. Fluxo de caixa: consulta agregada por período com índice `(conta_caixa_id, data_compensacao)`; view materializada só se medir > 1 s.
- **RN-PERF-005 — Atualizações do topo (sino, APChat, APMail):** um único endpoint agregado (o legado chegou a isso: `7e0ab6c`, 10 s), com `ETag`/"impressão digital" e resposta `304`, pausado com aba oculta (`document.visibilityState`). Se o volume crescer, trocar por **SSE** (Server-Sent Events) no próprio Node — sem Redis.
- **RN-PERF-006 — Trabalho pesado fora da requisição** usando o que já existe: cron do contêiner (ou `pg_cron`) + tabela-fila no PostgreSQL com `SELECT ... FOR UPDATE SKIP LOCKED`. Não criar Redis/BullMQ/worker separado sem medição que justifique (Design.txt §2 e §14).
- **RN-PERF-007 — Arquivos grandes em stream** (download, exportação CSV/XLSX, PDF), nunca montar tudo em memória.

### Arquitetura
- **RN-ARQ-001 — Regras no serviço de domínio, não na tela.** Cada regra (conflito de horário, quitação, repasse, transições de estado) existe **uma vez** num serviço do backend e é chamada por todas as telas/rotas. Teste: os mesmos casos de teste chamam o serviço diretamente.
- **RN-ARQ-002 — Transação em toda operação financeira** que grava mais de uma linha, com bloqueio de linha (`FOR UPDATE`) do registro "pai" (conta, lote, conta-caixa) para impedir baixa dupla.
- **RN-ARQ-003 — Máquina de estados no servidor** para agendamento, conta, requisição e mensagem: transição inválida = erro 409, independentemente do botão estar visível.

---

## 5. Fluxos de trabalho e máquinas de estado

Não há fluxo próprio. Pontos em que a falta de conferência de estado no servidor já causou ou permite defeito:
- `AgendamentoFormView::onValidarAgendamento` (`relatorio-COD.md` B2) levava Cancelado/Atendido para Agendado por URL montada — corrigido na homologação (`d0a5e04`: "Validar exige Aguardando validação"); confirmar em produção.
- `AgendamentoFormView::onNaoCompareceu` só confere "estado final" (handoff 06/11, item 1).
- `AgendamentoClienteCalendarForm::onUpdateEvent` gravava horário sem `AgendaConflitoService` (B2) — corrigido em `c7b6ea6`/`77cbc10`.
- Quitação: `02ca820` passou a recusar parcela cancelada, desconto acima do valor e baixa simultânea.
Regra geral para o novo sistema: RN-ARQ-003.

---

## 6. Integrações e processos automáticos (riscos)

| Item | Hoje | Risco | Novo sistema |
|---|---|---|---|
| Webhook APChat | `apchat-webhook.php:6-21` → `ApchatWebhookService::receber` (`:29-40`): chave na query `?chave=`, IPs de `escritorio.webhook_apchat_ips`, 300 req/min por IP antes de conferir a chave, corpo ≤ 1 MB, guarda 3 dias, não guarda tokens dos canais (`313ab4`→ commit `313add4`) | chave na URL aparece no log do servidor web e do proxy/Cloudflare; sem assinatura do corpo; sem idempotência; replay possível dentro da janela; se `webhook_apchat_ips` estiver vazio, qualquer IP com a chave entra (`:40`) | RN-SEG-013; lista de IPs obrigatória em produção |
| Banco do APChat | Curciol lê o PostgreSQL do APChat por funções `curciol.f_*` (`7b59708`), via túnel SSH desde 17/11 (`ROTEIRO-PRODUCAO.md:80`) | antes era PostgreSQL aberto à internet sem TLS (`PLANO-SEGURANCA-SERVIDORES.md` §2) | conexão só por túnel/rede privada com `sslmode=verify-full`; usuário só-leitura com acesso apenas às funções (já é assim) |
| API APChat/APMail | token por escritório, só Admin vê/troca (`271fafa`); HTTP só http/https | token em texto no banco | cifrar em repouso (RN-SEG-014) |
| Mad Builder | `application.ini [builder] services_url` usado por `BuilderCNPJService` para consultar CNPJ | dado do cliente (CNPJ) enviado a terceiro; dependência de serviço de outro fornecedor | trocar por consulta direta à BrasilAPI/ReceitaWS com timeout, ou remover |
| Cron | `cmd.php` CLI-only (`:2-5`) chama qualquer `classe::método` | ok (só CLI); trava por arquivo/advisory lock | cron do contêiner chamando script Node com `pg_try_advisory_lock` por job |
| E-mail | PHPMailer 6.9.1 (`composer.lock`) | corpo HTML com variáveis sem escape (§10 XSS-2) | RN-SEG-005 |

---

## 7. Permissões, visibilidade e multi-escritório

- Permissão = "abrir a classe". Não há permissão de ação. Ver RN-SEG-001.
- Programas ficam na sessão até novo login (handoff 06/11). RN-SEG-009.
- `admin` está em todos os grupos (`relatorio-FIN`, seção 4), por isso os testes manuais nunca provaram restrição.
- Filtro de escritório/unidade aplicado nas listas por subconsulta com `system_unit_id` da sessão; não aplicado ao abrir/editar/excluir por id.
- Agenda: o critério de "agendas do profissional" (`AgendamentoList.php:156-158`, `CompromissoForm.php:45-47`) só limita a combo; `AgendaSelecaoMultipla::marcadas` (`:41`) aceita agenda fora do critério por POST montado (`relatorio-COD.md` S5) — **aberto**.
- Contatos sem vínculo/conversas/CSV liberados para quase todos os grupos pela migração `2026-11-03-apchat-fila-sem-vinculo.sql` (`relatorio-COD.md` §2 item 5; handoff item 9: restringir a quem tem Financeiro) — **aberto** até a migração nova.
- Detalhes do portal: ver módulo 11.

---

## 8. Relatórios, exportações e documentos gerados (riscos)

- PDFs gerados por dompdf (`dompdf/dompdf v3.1.6`) com recursos remotos desligados (`936a91d`). Manter `isRemoteEnabled=false` em qualquer gerador de PDF novo (Puppeteer/Playwright: bloquear requisições externas).
- DOCX: dados escapados no XML (`936a91d`). Novo sistema: usar biblioteca que escape (docxtemplater) e nunca montar XML por concatenação.
- CSV: fórmula neutralizada (`271fafa`, "CSV sem formula"). Manter: prefixar `'` em células que começam com `= + - @ \t \r`.
- Arquivos temporários de relatório ficam em `tmp/` com nome previsível (ex.: `repasses_colaboradores_*.pdf`, `relatorio-FIN` §4) e **não são apagados**. Novo sistema: gerar em stream ou guardar com UUID e TTL (job de limpeza diário).

---

## 9. Casos de borda e comportamentos não óbvios

- `public.php:5` calcula `$public` e **não usa**; mas `AdiantiCoreApplication::loadPage` (`lib/adianti/core/AdiantiCoreApplication.php:332-337`) só emite JS que chama `engine.php`, que confere permissão. Não é bypass — é código morto.
- `.htaccess` da raiz bloqueia `.git`, `tests`, `docs`, `vendor`, `*.md|sql|log` **só na raiz** (`.htaccess:6`, o padrão `[^/]*` não casa subpastas). `tmp/`, `files/`, `app/config`, `app/control` etc. têm `.htaccess` próprio com `AuthType Basic` + `AuthUserFile /dev/null` ou `/root/.htpasswd` (efeito: negar). **Tudo isso só vale se o servidor for Apache.** O servidor usa aaPanel com `php-fpm-83` (`PROMPT-ATUALIZACAO-SERVIDOR.md`); se o vhost for nginx, os `.htaccess` são ignorados e a proteção depende do vhost (o plano de 11/11 cita "negar /.git no vhost como já é na Curciol"). **A confirmar no servidor.** Lição para o novo sistema: só o diretório `public/` do Next é servido; nada de arquivos sensíveis dentro dele.
- O `application.ini` de produção é diferente do repositório (seed próprio) e o `git pull` falha quando o commit mexe nele (`relatorio-COD.md` A1). Um `reset --hard` troca o seed e invalida todos os links já enviados. Novo sistema: configuração 100% por variáveis de ambiente; segredos nunca versionados.
- O MD5 legado é aceito no login (`SystemUsers.php:8335`), então um dump antigo do banco com hashes MD5 equivale a senhas quase em claro.
- Incidente de 06/11: um teste instalou o falso errado e criou contato real no APChat (`correcao-execucao.md` "Incidente"). Novo sistema: clientes HTTP das integrações injetados por dependência, com o falso como padrão em `NODE_ENV=test` e bloqueio de rede externa nos testes.
- A senha do banco de log apareceu na saída de uma ferramenta durante a revisão (`relatorio-MSG`, linha 421 do consolidado) e "nenhuma rotação de senha foi feita" (handoff 06/11) — **aberto** (rotacionar).

---

## 10. Vulnerabilidades e riscos de segurança

Legenda de estado: **ABERTO** (presente no main cb1ef83), **CORRIGIDO** (commit citado), **PARCIAL**, **INFRA** (fora do código).

### 10.1 Achados no código

| # | Sev. | Estado | Descrição e cenário de exploração (entrada → efeito) | Arquivo:linha | Correção no novo sistema |
|---|---|---|---|---|---|
| SQLI-1 | **Alta** | ABERTO | `ProcessoSeekWindow::onSearch` concatena `$data->cliente_id` (valor do POST) em dois `TFilter` de subconsulta: `... WHERE password != '{$data->cliente_id}'` e `... WHERE cliente_id = $data->cliente_id))`. A rodada de 22/10 (`1a62ee7`) passou `SqlSeguro::id` nas telas irmãs (`ProcessoList.php:937`, `ProcessoListDesenvolvimento.php:757`) mas esqueceu esta. Usuário logado com acesso à tela (aberta por `PublicacaoFormView.php:743`) envia `cliente_id=0 OR (SELECT substr(password,1,1) FROM system_users WHERE id=1)='$'` → injeção booleana/cega: lê hashes de senha, CPFs, tokens das integrações. | `app/control/processos/ProcessoSeekWindow.php:168` e `:173` | RN-SEG-003; e remover o filtro sem sentido sobre `system_users.password` (resto do Mad Builder) |
| SQLI-2 | **Alta** | ABERTO | Nome de coluna vindo da requisição: `new TFilter($param['_seek_filter_column'], '=', $param['key'])`. O `TFilter` do Adianti monta `"{$variable} {$operator} ?"` sem validar (`lib/adianti/database/TFilter.php:308-323`). `engine.php?class=TarefaProcessoSeekWindow&method=onSelect&key=1&_seek_filter_column=1=1 AND (SELECT ...)=1 OR id` → injeção na cláusula WHERE. | `app/control/tarefas/TarefaProcessoSeekWindow.php:130-132`; `app/control/tarefas/PublicacaoSeekWindow.php:170-172`; `app/control/processos/AndamentoSeekWindow.php:136-138` | RN-SEG-003 (coluna de lista fechada) |
| SQLI-3 | Baixa | OK (seguro) | Demais SQL cru com variáveis usam `(int)`, `array_map('intval')`, `SqlSeguro::id/ids/data/texto` ou listas fechadas (ex.: `LoteCompensarForm.php:27` com `LoteQuitarForm::tipo` `:130-133`; `ExtratoSelecaoTrait.php:113-125`; `LoteExtratoView.php:98-109`; `ExtratoParametrosService.php:33` com `$col/$tabela` internos). `SqlSeguro::texto` (`SqlSeguro.php:34-37`) só dobra aspas: correto com `standard_conforming_strings=on`, mas frágil. `$filterVar` das >100 subconsultas vem de constante/sessão. | vários | não portar o padrão; tudo parametrizado |
| DESER-1 | **Crítica** (potencial RCE) | ABERTO | `AdiantiUploaderService` faz `unserialize(base64_decode($param['extensions']))` **antes** de conferir o hash HMAC das extensões (linha 76 antes da 77). O serviço é acessível ao **cliente do portal** (`AcessoPublicoService::PORTAL`) e a toda a equipe (`engine.php:90`). Entrada: `extensions=<objeto PHP serializado>` → instanciação de objeto arbitrário; com cadeia de gadgets das bibliotecas do `vendor` (Guzzle, dompdf, PhpWord, Monolog se houver) pode virar escrita de arquivo/execução. | `lib/adianti/service/AdiantiUploaderService.php:73-77` | RN-SEG-004 |
| DESER-2 | Alta | ABERTO | `LoginForm::onLogin` → `unserialize($param['previous_parameters'])` com valor do POST, logo após autenticar. Qualquer pessoa com uma credencial válida (inclusive vazada) injeta objeto. | `app/control/admin/LoginForm.php:320` | RN-SEG-004 |
| DESER-3 | Alta | ABERTO | ~40 `unserialize(base64_decode($param['__row__data']))` e `_builder_field_options` em formulários mestre-detalhe gerados pelo Mad Builder (usuário logado com acesso à tela). Ex.: `AgendaForm.php:361,395`, `ContratoForm.php:1122,1163`, `ClienteForm.php:816,855,890,925`, `GerarContratoForm.php:493,534,720`, `FormularioHeaderList.php:456`. Total no app: 45 chamadas sem `allowed_classes` (a única segura é `AgendamentoService.php:35`). | listados | RN-SEG-004 (estado do detalhe em JSON no cliente, validado por Zod no servidor) |
| XSS-1 | Média | ABERTO | Variáveis de template de agendamento sem escape: `observacao` (campo livre do **portal**, `AgendamentoClienteCalendarForm.php:45`) e nome do cliente entram no HTML do e-mail e no preview aplicado com `.html()` (`EnviarMensagemForm.php:293,327`). Cliente digita `<img src=x onerror=...>` na observação → script roda no navegador do atendente que abre o preview (sessão da equipe). Mesmo tipo em `AgendamentoFormView.php:80` (`TTextDisplay`). | `app/model/TemplateEscritorio.php:410-415`; `relatorio-COD.md` S4 | RN-SEG-005 |
| XSS-2 | Baixa | CORRIGIDO | Chat/mensagens internas escapadas (`6ad7539`), motivo do cancelamento como texto (`ab7b8ca`), conversa do APMail com CSS limpo e quadro sem permissão de abrir janelas (`7d85ec2`), documento HTML compartilhado em iframe `sandbox` (`c95f0fb`), download de html/svg/xml como anexo com `CSP: sandbox` (`download.php:116-121`). | — | manter: e-mail recebido renderizado em iframe `sandbox` + DOMPurify |
| CSRF-1 | Média | PARCIAL | Proteção só por `Origin` em POST (`engine.php:34-46`); se o navegador não manda `Origin` a requisição passa; GET altera estado em vários pontos (`onDelete`, `onConfirmar/onCancelar` de `AgendamentoView` pelo link, rotas `xhr-*-delete` do `.htaccess:15-95`). Cenário: página maliciosa com `<img src="https://curciol.../engine.php?class=XList&method=onDelete&key=10&...">` aberta por atendente logado (depende de a tela confirmar em dois passos). | `engine.php:34`; `.htaccess` | RN-SEG-006 |
| IDOR-1 | Alta | ABERTO (estrutural) | Abrir/editar/excluir por `key`/`id` sem conferir escritório/unidade nem dono. Ex.: usuário da unidade A chama `engine.php?class=ContaForm&method=onEdit&key=<id de conta da unidade B>`. Só existe filtro de unidade nas **listas**. Exceções corrigidas: Extrato aplica as condições de Editar/Excluir no servidor (`d682d3b`), parcelas só abertas da conta (`02ca820`). | padrão `onEdit($param['key'])` em `app/control/**` | RN-SEG-001 |
| IDOR-2 | Alta | PARCIAL | `DENTRO_DE_OUTRAS` libera telas financeiras de levantamento e alteração de etapa/data de contrato a **qualquer** logado, sem grupo. | `AcessoPublicoService.php:19-25` | RN-SEG-002 |
| IDOR-3 | Média | ABERTO | Agenda fora do acesso do usuário aceita por POST em exceção/bloqueio/compromisso. | `app/service/AgendaSelecaoMultipla.php:41` (`relatorio-COD.md` S5) | escopo de agenda no serviço |
| PORTAL-1 | Alta | CORRIGIDO | Telas públicas da equipe exigiam só ser listadas no ini; agora equipe precisa de login e portal precisa de cliente logado; `ProcessosFormView` só mostra o próprio cliente (`c3e9231`); agendamento do portal só do próprio cliente (`77cbc10`); "Meus documentos" confere o cliente e validar documento só abre PDF da sessão (`88da564`); cadastro público sempre cria pessoa nova (`f38b557`). | — | RN-SEG-017 (testes de regressão por endpoint) |
| PORTAL-2 | Média | ABERTO | O cliente do portal baixa **qualquer** arquivo de `tmp/` com extensão permitida (`download.php:66`). `tmp/` guarda relatórios de outros clientes/colaboradores com nome previsível (`repasses_colaboradores_*.pdf`, `relatorio-FIN` §4) e arquivos de controle. Cliente logado tenta `download.php?file=tmp/<nome>` → baixa documento de terceiro. | `download.php:60-68` | RN-SEG-012 |
| PORTAL-3 | Média | ABERTO | Portal grava agendamento sem conferir horário de atendimento/compromisso/convidada (`relatorio-COD.md` A3) — corrigido para exceção/conflitos em `c7b6ea6` na homologação; conferir se chegou ao main. | `AgendamentoClienteCalendarForm.php:123` | conflito no serviço único (ver módulo 02) |
| DL-1 | Média | PARCIAL | `download.php`: caminho vem da URL; `realpath` + prefixo da base impede sair da pasta (`:26-31`) e pastas do sistema são negadas (`:63`, commit `3811d42`). Mas a equipe logada baixa qualquer arquivo de extensão permitida em `files/`, `tmp/`, `app/output`, `app/documents`, `assinaturas/` etc., sem conferir dono do documento. O teste `strpos($fullPath, $basePath) !== 0` aceita pasta irmã com o mesmo prefixo (ex.: `/www/wwwroot/curciol.sislawyer.com.br-backup/`) — baixo risco, só se existir. `basename` da URL vai para o cabeçalho sem escapar aspas (`:105-122`). | `download.php:14-125` | RN-SEG-012 |
| UP-1 | Média | PARCIAL | `AdiantiUploaderService` bloqueia extensões perigosas por `strpos(".php")` no nome (`:42-67`) e confere lista assinada; não confere tipo real nem tamanho além do `upload_max_filesize`; destino `tmp/` (negado pela web só via `.htaccess`). Anexos do e-mail têm lista e limites próprios (`EmailAnexoService.php:10-15`, pasta `files/email/anexos` fora do git). Foto do perfil validada (`ab7b8ca`). Assinaturas: só `[0-9a-f]{40}.(png|jpe?g|gif)`, sem PHP (`assinaturas/.htaccess`). | citados | RN-SEG-011 |
| AUTH-1 | Alta | ABERTO | Login da equipe sem limite de tentativas nem bloqueio; reCAPTCHA só se ligado nas preferências (`LoginForm.php:106,361-377`); `sleep(2)` por falha prende um worker PHP-FPM (vira DoS fácil). | `LoginForm.php:219-343` | RN-SEG-008 |
| AUTH-2 | Média | ABERTO | Hash MD5 aceito e migrado só no login. | `app/model/admin/SystemUsers.php:8332-8361` | RN-SEG-007 |
| AUTH-3 | Média | PARCIAL | Portal: 10 falhas/15 min por CPF em arquivo JSON em `tmp/portal_login` (`PortalLoginLimite.php:9-49`) — sem limite por IP (permite tentar 1 senha comum em milhares de CPFs), estado em disco local (não escala para 2 réplicas). Senha automática de 12 caracteres (`a56b6fe`); senha não editável e gerada só com login (`397f436`). Login = CPF/CNPJ (fácil de descobrir). | `PortalLoginLimite.php` | RN-SEG-008 + limite por IP no banco |
| TOK-1 | Média | PARCIAL | JWT com finalidade (`rest` × redefinir senha) e usuário ativo conferido (`990a1dd`, `ApplicationAuthenticationService.php:139-170`), mas: mesma chave (`APPLICATION_NAME . seed`) para tudo; o token de redefinir senha não é de uso único (é JWT com `expires`, sem registro de uso); link do agendamento assinado pelo seed (`b4709f8`), links antigos aceitos para agendamentos ainda não passados. | citados | RN-SEG-010 |
| SESS-1 | Média | ABERTO | Sessões PHP em arquivo; `single_user_session = 0` (`application.ini:55`); nome `PHPSESSID_curciol_producao` (`init.php:42`); flags `Secure/HttpOnly/SameSite` dependem do `php.ini` (não definidas no código); permissões só recarregam no próximo login. | `init.php:42`; handoff 06/11 | RN-SEG-009 |
| SEC-1 | Média | ABERTO | Segredo `seed` dentro do `application.ini` versionado (valor de produção diferente do repositório — o do repositório está no histórico git e não deve ser reaproveitado). Arquivos de credenciais (`app/config/escritorio.php`, `communication.php`, `log.php`, `permission.php`, `apchat.php`, `apchat-teste.php`, `apmail.php`) fora do git por `.gitignore` — **existência registrada, conteúdo não aberto**. Conferir no histórico git se algum já foi commitado antes do `.gitignore` (`git log --all -- app/config/escritorio.php`): se sim, as credenciais estão no histórico e precisam ser trocadas. Tokens do APChat/APMail guardados em `escritorio` em texto. | `.gitignore:10-17`; `app/config/application.ini` | RN-SEG-014 |
| ADM-1 | Alta | CORRIGIDO | `install.php` desativado com 404 (`install.php:2-5`, `87ddc98`), classes do instalador bloqueadas no `engine.php:23-27`; `MadRestServer.php` 404 (`:2-5`, `631e8bd`), que tinha `Access-Control-Allow-Origin: *`; telas de sincronização/diff do Mad Builder fora (`a7b70dc`); `db-mad-manager.php` só conversa com o iframe do gerenciador (`5336aa4`); nome de conexão validado no `TConnection`; navegador de dados só tabelas do banco configurado (`ab7b8ca`). | — | RN-SEG-015 (não portar) |
| ADM-2 | Média | ABERTO | Continuam no sistema, para Admin: `SystemSQLPanel` (SQL livre), `SystemDatabaseExplorer`, `SystemPHPInfoView`, `SystemPHPErrorLogView`, `SystemModulesCheckView` (rotas em `.htaccess:56-111`). Uma sessão de admin roubada (XSS-1) = SQL livre na produção. `db-mad-manager.php` (14 KB) ainda existe na raiz. | `.htaccess:56-111`; `db-mad-manager.php` | RN-SEG-015 |
| HDR-1 | Média | ABERTO | Nenhum cabeçalho de segurança (HSTS, CSP, X-Frame-Options/frame-ancestors, Referrer-Policy) definido no código nem no `.htaccess`; só `nosniff` no `download.php:118` e em `assinaturas/`. Clickjacking das telas da equipe é possível. | `.htaccess` | RN-SEG-016 |
| ERR-1 | Baixa | ABERTO | Mensagens de exceção/SQL mostradas ao usuário (`catch → TMessage($e->getMessage())` generalizado; `SQLSTATE` visto na tela em `relatorio-AGE`). `debug = 0` no ini (`application.ini:20`). | geral | RN-SEG-019 |
| LGPD-1 | Média | ABERTO | `system_sql_log` grava SQL com valores (CPF, textos de atendimento), `system_change_log` grava antes/depois de cada registro, sem prazo de retenção nem mascaramento; webhook guarda eventos 3 dias (ok); CNPJ enviado ao serviço do Mad Builder (`application.ini:2-3`); cópia integral de e-mails/WhatsApp no banco. | `app/service/log/SystemSqlLogService.class.php:60`; `ApchatWebhookService.php:15` | RN-SEG-018 |
| DEP-1 | Média | A VERIFICAR | `composer.lock` (de 02/10/2026): `dompdf v3.1.6`, `phpmailer v6.9.1`, `firebase/php-jwt v6.10.0`, `phpoffice/phpword 1.4.0`, `linfo v4.0.8`, `guzzlehttp/guzzle 8.2.0`; vários pacotes `dev-master` sem versão fixa (`adianti/plugins`, `adianti/pdfdesigner`, `pablodalloglio/*`, `madbuild3r/pquery`, `gears/pdf: "*"`) e uma cópia de PhpSpreadsheet embutida em `app/lib/phpspreadsheet/vendor`. Não consultei bases de CVE (proibido acesso externo): rodar `composer audit` e conferir no GitHub Advisory antes de decidir; `dev-master` é por si só um risco de cadeia de suprimentos. `linfo` expõe informação do servidor (usado em `SystemInformationView`). | `composer.json`, `composer.lock` | no Node: versões fixadas, `npm audit`/Dependabot no CI, sem dependência `latest`/branch |
| CORS-1 | Baixa | CORRIGIDO | Único `Access-Control-Allow-Origin: *` estava no servidor REST desativado. | `MadRestServer.php:9` | RN-SEG-016 |
| WH-1 | Média | PARCIAL | Webhook: ver §6. Corrigido: IPs + limite (`271fafa`, `8f11427`), sem guardar tokens dos canais (`313add4`). Aberto: chave na query, sem HMAC, sem idempotência/anti-replay, lista de IPs opcional. | `apchat-webhook.php:2,10`; `ApchatWebhookService.php:29-40` | RN-SEG-013 |
| MASS-1 | Média | ABERTO (estrutural) | Formulários Adianti gravam `$object->fromArray((array) $data)` com todos os campos do POST: um campo a mais no POST (ex.: `escritorio_id`, `system_unit_id`, `quitada`) é gravado se existir na tabela. Exemplos corrigidos pontualmente: conta Admin só alterada por Admin (`ab7b8ca`). | padrão `onSave` | DTO por endpoint com Zod `.strict()`; campos de escopo vêm da sessão |
| RACE-1 | Média | PARCIAL | Concorrência: quitação simultânea recusada (`02ca820`), lote trava lançamentos/extratos `FOR UPDATE` (`LoteFinanceiroService.php:96,203`), saldo trava conta-caixa (`ContaCaixaSaldoService.php:32`), número de contrato com `LOCK TABLE contrato IN SHARE ROW EXCLUSIVE MODE` (`ContratoForm.php:1662`), auditoria do agendamento com lock da linha (`fc3a0a1`). Logs com `MAX(id)+1` (corrigido `d8d7fd1`). | citados | RN-ARQ-002; numeração por `SEQUENCE` em vez de `LOCK TABLE` |
| CODE-1 | Baixa | ABERTO | Tela de teste em produção: `app/control/processos/Teste471.php` (consulta direta a `publicacao`). Qualquer resto `Teste*`/`*Desenvolvimento` (ex.: `ProcessoListDesenvolvimento.php`) é superfície extra se tiver programa cadastrado. | `Teste471.php:40` | não portar |

### 10.2 Infraestrutura (relatório `docs/seguranca-2026-11-11/PLANO-SEGURANCA-SERVIDORES.md`)

| Item | Situação em 11/11 | Hoje (pelo que os docs registram) |
|---|---|---|
| APChat app1: SSH root+senha sob ataque, sem fail2ban; Redis/Portainer abertos | **CORRIGIDO**: fail2ban, bloqueio na `DOCKER-USER`, 2FA etapa A; senha root trocada | **ABERTO**: tirar `nullok` do PAM (etapa B), SSH só com chave, TLS 1.0/1.1 no nginx, `.env` 664, DNS da Contabo quebrando atualizações |
| APChat oficial: PostgreSQL 5432 aberto à internet, `ssl=off` | **CORRIGIDO**: 5432 só do IP do escritório; desde 17/11 Curciol usa túnel SSH (`ROTEIRO-PRODUCAO.md:80`) | **ABERTO**: 2FA etapa B, senha root, TLS/cabeçalhos do nginx, `.env` 600, limpar frontend legado/pasta de recuperação, disco 78% |
| Curciol 192.168.3.200: Metabase 3001 aberto à internet; PostgreSQL 0.0.0.0:5432 sem SSL; aaPanel sem 2FA; 61 atualizações + reinício; FTP; `/.git` do CRM | sem execução registrada | **ABERTO** (prompt de atualização preparado, `PROMPT-ATUALIZACAO-SERVIDOR.md`, não executado); apagar `/tmp/curciol-dev` com cópias de configuração |
| 192.168.3.106: firewall desligado, 2 Redis sem senha, Dokploy/Swarm/Supabase em 0.0.0.0 | sem execução registrada | **ABERTO**. **Importante para o novo sistema:** o Dokploy que vai hospedar a reescrita está nesse servidor; corrigir antes de publicar |
| Senhas compartilhadas em conversa (root, `postgres`, `aptech`, `administrador`, token APMail) e senha do banco de log exposta em 06/11 | lista de troca | **ABERTO** exceto root do app1 |

### 10.3 Revisão de 06/11 (`docs/revisao-2026-11-06/**`) — situação

| Item | Estado |
|---|---|
| A1 `git pull` recusado por `application.ini` | operacional; resolvido no roteiro (preservar o ini) — novo sistema elimina (env vars) |
| A2 ordem das migrações / `agenda_excecao` | resolvido no roteiro |
| A3 portal sem `AgendaConflitoService` | CORRIGIDO em homologação `c7b6ea6` |
| M1 agendamento sem `system_change_log` | CORRIGIDO `169d534`, `fc3a0a1` |
| M2 calendário × `exigirLivre` | CORRIGIDO `d0a5e04` |
| B1 hora da fila 3 h adiantada | ABERTO (não citado como corrigido) |
| B2 `onValidarAgendamento`/`onUpdateEvent` por URL | CORRIGIDO `d0a5e04`/`c7b6ea6` |
| S2 `TypeError` no lembrete para `vigiar` | ABERTO (não reproduzido) |
| S3 link de agendamento excluído → 500 | CORRIGIDO `d0a5e04` ("Links de registros excluídos mostram aviso") |
| S4 XSS no preview/e-mail | **ABERTO** (XSS-1) |
| S5 agenda fora do acesso por POST | **ABERTO** (IDOR-3) |
| Log SQL `IDPOLICY max` (`relatorio-AGE`) | CORRIGIDO `d8d7fd1` + migração (aplicar na conexão `log` de produção) |
| Permissões dos contatos sem vínculo | **ABERTO** (handoff item 9) |
| "Não compareceu" só em Confirmado, no servidor | **ABERTO** (handoff item 1, regra decidida, não implementada) |
| Senha do banco de log exposta em ferramenta | **ABERTO** (rotacionar) |

---

## 11. Performance e melhorias sugeridas

### 11.1 Pontos encontrados

| # | Onde | Problema e impacto | Solução no novo sistema |
|---|---|---|---|
| P1 | Polling do topo | `verify_messages_menu = 15000` e `verify_notifications_menu = 15000` (`application.ini:24-25`) + `BuilderTemplate.updateTopo` a cada 10 s (`app/lib/include/builder/theme-builder/BuilderTemplate.js:532`); antes do `7e0ab6c` eram 3 pedidos separados (balão APChat a cada 5 s, envelope APMail 10 s, sino 15 s). Com 20 usuários e 3 abas cada: ~6–12 req/s só de polling, cada um abrindo sessão PHP e transação. Já mitigado: um pedido só a cada 10 s, sessão liberada no começo, pausa com aba oculta, cache de 60 s/5 min das regras do APChat (`bfa968a`, `427f102`, `bda267c`). | RN-PERF-005: endpoint único com `ETag` (304 sem corpo), pausa em aba oculta, `BroadcastChannel` para uma aba só consultar e repassar às outras; SSE se precisar de tempo real. |
| P2 | APChat ao vivo | Conferência de API a cada 1 min com timeout de 8 s (`cd77666`, `822b062`) e `showcontact` levando ~3 s; o webhook vira "campainha" (`86ea132`). | manter o desenho "campainha": webhook grava evento → front consulta o banco local; chamadas externas só em job com timeout e circuit breaker simples (contador de falhas no banco). |
| P3 | Listas Adianti (`TRecord` com `get_*` preguiçoso) | Datagrids chamam `$object->cliente->nome`, `->agenda->escritorio` por linha: cada acesso é um `find` (N+1). Ex.: `TemplateEscritorio.php:404-415` (`$agendamento->agenda->escritorio`, `$agendamento->cliente->nome`) por mensagem. Corrigido pontualmente: procedimentos do calendário em uma consulta com `string_agg` (`AgendamentoCalendarFormView.php:442`), etapa das famílias em lote (`1af5510`), portal de processos vinculados (`7e37a3c`). `SystemUsers.php` tem 8.300+ linhas de getters gerados. | RN-PERF-002: consultas com JOIN/`ANY($1)`; nada de lazy-loading implícito (no Prisma/Drizzle usar `include/with` explícito). |
| P4 | Combos de pessoa | >60 telas montam `TDBCombo/TDBUniqueSearch` com `id IN (SELECT pessoa_id FROM pessoa_grupo WHERE grupo_id = X)` (§10 SQLI-3); `TDBCombo` carrega **todas** as pessoas do grupo na abertura da tela (12 mil pessoas). | combobox com busca remota (debounce 300–500 ms, `LIMIT 20`), índice `pessoa_grupo(grupo_id, pessoa_id)` + trigram em `pessoa.nome`. |
| P5 | Busca com `ilike '%x%'` + `unaccent` | `unaccent(CAST(... AS TEXT)) ilike '%...%'` (ex.: `ProcessoSeekWindow.php:162`, `TarefaList.php:813`), `nome like '%..%'` em subconsulta (`ContratoList.php:747`): varredura completa. Só `publicacao.titulo` e `tarefa.titulo` têm GIN trigram (com collation `pt_ci`). | extensões `pg_trgm` + `unaccent` com função `immutable_unaccent()` e índice GIN em `pessoa.nome`, `processo.numero_cnj_numero`, `publicacao.texto` (ou `tsvector` para texto integral de publicação). |
| P6 | Paginação | Listas usam `TPageNavigation` com `LIMIT/OFFSET` + `count(*)` — ok para tamanhos atuais; seleção "todas as páginas" guarda **todos os ids** na sessão (`LoteCompensarForm.php:19-20`, `ExtratoSelecaoTrait.php:90-106`). | seleção como "filtro + exceções" (o legado já guarda `todas/marcadas/desmarcadas`); ação em lote no servidor reaplica o filtro; keyset para publicação/extrato/mensagens. |
| P7 | Tabelas inteiras | `ContaCaixaSaldoService.php:54` lista todas as contas-caixa e soma cada uma (`somar` por conta = N consultas); `ApchatVinculoService.php:135-142` e `APChatContactService.php:425,446`, `ApchatConciliacaoService.php:85` carregam **todos** os telefones de `pessoa_contato` em memória a cada rodada; `ApchatUsuarioService.php:61` todos os usuários. | uma consulta agregada `GROUP BY conta_caixa_id`; conciliação por `JOIN` no banco (telefone normalizado indexado, já existe índice só-dígitos) em lotes. |
| P8 | Saldo e fluxo de caixa | saldo guardado (`conta_caixa.saldo_instantaneo/saldo_nao_compensado`) e recalculado sob `FOR UPDATE` (bom); tabelas `fluxo_caixa_analitico/sintetico` com `double precision`. | manter saldo denormalizado + job noturno de conferência; fluxo de caixa por consulta indexada; view materializada `REFRESH ... CONCURRENTLY` só se a consulta passar de 1 s medido. |
| P9 | Horários disponíveis | `ModalBuscarHorariosDisponiveis`/`AgendaHorarioDisponivelService` percorre 30 dias × agendas × slots, consultando conflitos por slot (9 laços no serviço) — custo cresce com convidadas. | uma consulta por agenda do intervalo inteiro (agendamentos+bloqueios+compromissos+exceções), cálculo em memória, índice `(agenda_id, dt_inicial, dt_final)`; opcional: `tstzrange` + índice GiST e `EXCLUDE` para impedir sobreposição no banco (exceto agendas com "permite choque"). |
| P10 | Publicações | `APIPublicacaoController::onVerificaPublicacaoEtapa` (`:490-575`) lê todas as palavras-chave e **todas** as publicações sem etapa e aplica regex em PHP, atualizando uma a uma. | job em lotes de 500 com `FOR UPDATE SKIP LOCKED`, índice parcial `WHERE publicacao_etapa_id IS NULL`; regex compilada uma vez. |
| P11 | Cron | `ApchatRespostaService::vigiar` a cada 1 min (lê respostas + envia lembretes), `ApchatFilaService::processar` a cada 5 min (`POR_RODADA`), `MensagemEntregaService` (`:49`), sincronização APMail com reconciliação diária refazendo a listagem do zero (`ed7c626`). Trava por arquivo/advisory lock (`APChatContactService.php:1557`). | jobs Node agendados pelo cron do contêiner, cada um com `pg_try_advisory_lock`, limite por rodada, tempo máximo, registro em tabela `job_execucao` (início, fim, itens, erro) para observabilidade. |
| P12 | Arquivos em memória | `readfile` no `download.php:125` (ok, stream); exportações/relatórios montados inteiros (PhpSpreadsheet, dompdf); `set_time_limit(300)` na sincronização de contatos (`ApchatContatoList.php:558`) dentro da requisição web. | RN-PERF-007; sincronização em massa vira job com progresso consultável. |
| P13 | Log de SQL | cada comando gravado em `system_sql_log` (outro banco, conexão própria desde `d8d7fd1`) — dobra o número de escritas. | não logar SQL; log estruturado da aplicação (pino) com amostragem; auditoria de negócio só nas tabelas que importam. |
| P14 | `index.php:24-35` | a cada carga de página abre transação e lê/cria `PreferenciaSistema` do usuário. | preferências no token de sessão/cache do servidor por usuário. |

### 11.2 Qualidade e arquitetura

- **Regras duplicadas entre telas:** conflito de horário existia em `Agendamento::validate()` e em `AgendaConflitoService` com resultados diferentes (`relatorio-COD.md` M2); três listas de contas (`ContaReceberList`, `ContaPagarList`, `ExtratoList`) repetem os mesmos filtros e ações; `ProcessoList`/`ProcessoListDesenvolvimento`/`ProcessoSeekWindow` repetem filtros (e um ficou sem correção — SQLI-1); formulários de pessoa (`ClienteForm`, `FornecedorForm`, `ContraparteForm`, `ParceiroForm` em duas pastas com o mesmo nome — handoff item 4) repetem contatos/endereços. → RN-ARQ-001.
- **Regra de negócio em controller:** exclusões em cascata financeiras dentro de `RequisicaoPagamentos.php:1180-1210` (descobre tabelas por `information_schema` e apaga em todas que tenham a coluna — perigoso: qualquer tabela nova com `requisicao_pagamento_cliente_id` passa a ser apagada), `LevantamentoFinanceiroForm`, `ContratoForm` (`LOCK TABLE`), `AgendamentoFormView` (histórico e estado). → mover para serviços de domínio; FKs com `ON DELETE` explícito em vez de descoberta dinâmica.
- **Exclusão financeira por SQL cru em cascata** sem soft delete: `AgendamentoFinanceiroService.php:372-377`, `ContratoFinanceiroService.php:155-157`, `LevantamentoFinanceiroService.php:617-627`, `LoteFinanceiroService.php:326`. Correto estar em transação, mas não deixa rastro. → soft delete/estorno com lançamento inverso para dinheiro já movimentado; auditoria obrigatória.
- **Código morto do Mad Builder:** `MadRestServer.php`, `install.php`/`install.html`, `db-mad-manager.php`, `public.php` (variável `$public` sem uso), `soap.php.dist`, `app/service/builder/**`, `app/lib/include/builder/monaco/**`, `restservice.php` (serviço REST genérico de `Andamento`), middlewares `BasicAuthMiddleware`/`BearerAuthMiddleware`/`BuilderAdminAuth`, filtros "`password != ...`" gerados (`ProcessoList.php:937`), `Teste471.php`, `system_program` 85 (`AtendimentoOnlineView`) e links nos temas de login (`relatorio-COD.md` B3). Plano de limpeza: `docs/superpowers/plans/2026-11-09-limpeza-madbuilder.md`. → não portar nada disso.
- **Transações:** o padrão `TTransaction::open/close` com `catch → rollback` está presente nas operações financeiras revisadas; riscos residuais: `exit` dentro de transação (verificado ok em `relatorio-COD.md` §3), logs dentro da transação do usuário (corrigido `d8d7fd1`), envio de WhatsApp/e-mail dentro da transação (a decisão do cliente é gravada antes do envio — `2a8cfb7`). Regra: chamada externa **nunca** dentro de transação aberta; usar "outbox" (tabela `mensagem_saida` gravada na transação, enviada pelo job).
- **Condições de corrida conhecidas e já tratadas:** baixa simultânea, lote, saldo, número do contrato, auditoria do agendamento, ids de log. **A tratar no novo sistema:** duas respostas SIM/NÃO do cliente em rodadas diferentes (handoff item 10), dois lembretes para o mesmo agendamento, dupla submissão de formulário (Design.txt §9.1: botão com loading + chave de idempotência no servidor).

---

## 12. Dúvidas abertas para o negócio

1. **Retenção de logs e auditoria (LGPD).** Hoje `system_sql_log`, `system_access_log` e `system_change_log` crescem sem limite e guardam dados pessoais em claro. Opções: (a) 12 meses para acesso e 5 anos para alterações financeiras; (b) guardar tudo; (c) outro prazo definido pelo jurídico. Muda o desenho das tabelas de auditoria, o job de expurgo e o mascaramento.
2. **Isolamento entre escritórios/unidades.** O código filtra listas por `system_unit_id`, mas não impede abrir registro de outra unidade pelo id. Um usuário de uma unidade **pode** ver/editar clientes, contas e agendas de outra? Se não, o novo sistema implementa escopo por unidade em todas as consultas (e RLS no PostgreSQL); se sim, o escopo fica só por permissão de grupo.
3. **Política de senha e 2FA da equipe.** Hoje não há limite de tentativas nem 2FA. Quer 2FA (TOTP) obrigatório para Admin e Financeiro? Para todos? Muda o fluxo de login e o cadastro de usuários.
4. **Login do portal pelo CPF/CNPJ.** O identificador é público por natureza. Aceitar o risco com limite de tentativas, ou trocar para e-mail/código por WhatsApp (link mágico)? Muda o fluxo do portal (ver módulo 11).
5. **Consulta de CNPJ pelo serviço do Mad Builder.** Pode continuar enviando CNPJ a esse terceiro ou trocar por uma API pública (BrasilAPI) ou remover? Muda a integração.
6. **Ferramentas de Admin (SQL livre, explorador de banco, phpinfo).** Alguém usa no dia a dia? Se ninguém, não serão portadas (recomendado); se sim, quais consultas, para virar relatórios fixos.
7. **Exclusão de dados financeiros.** Hoje excluir agendamento/contrato/levantamento apaga contas e lançamentos fisicamente. O novo sistema deve permitir exclusão física (só sem movimento) ou sempre estorno/cancelamento com histórico? Muda modelo de dados e telas do financeiro (ver módulos 06/07).
8. **Backup e recuperação.** Qual o RPO/RTO aceitável (quanto dado pode se perder e em quanto tempo o sistema volta)? Hoje o único procedimento documentado é `pg_dump` antes de atualizar (`PROMPT-ATUALIZACAO-SERVIDOR.md`). Muda: frequência do backup, WAL/PITR, cópia fora do servidor.

---

## 13. Requisitos não funcionais obrigatórios para o novo sistema (priorizados)

### P0 — bloqueiam a publicação
1. **Autorização no servidor por ação e por registro** (RN-SEG-001/002/017), com testes automatizados de "outro cliente/outra unidade/sem permissão" para **cada** rota.
2. **SQL 100% parametrizado**, colunas/ordenação de lista fechada; lint que proíbe interpolação em SQL (RN-SEG-003).
3. **Zero desserialização de entrada**; toda entrada validada por Zod `.strict()` (RN-SEG-004, MASS-1).
4. **Senhas Argon2id/bcrypt**, MD5 legado forçando redefinição; limite de tentativas por usuário e por IP na equipe e no portal (RN-SEG-007/008).
5. **Sessão segura** (cookie `HttpOnly; Secure; SameSite=Lax`, regeneração, expiração, revogação no servidor) e **CSRF** (sem GET que muda estado) (RN-SEG-006/009).
6. **Segredos só em variáveis de ambiente/cofre**, tokens de integração cifrados no banco, nada em `NEXT_PUBLIC_`, nada no git; rotacionar todos os segredos citados em §10.2 antes da virada (RN-SEG-014).
7. **Arquivos fora da web, download por id com conferência de dono, upload com tipo real e tamanho** (RN-SEG-011/012).
8. **Webhook com segredo em cabeçalho/HMAC, IPs obrigatórios, idempotência e anti-replay** (RN-SEG-013).
9. **Servidor do Dokploy (192.168.3.106) com firewall, Redis com senha e painéis atrás de acesso restrito** antes de hospedar a reescrita; PostgreSQL só na rede Docker, com TLS se sair do host.
10. **Dinheiro em `numeric`**, cálculos com decimal; transações com `FOR UPDATE` em toda operação financeira (§2.2, RN-ARQ-002).

### P1 — necessários na primeira versão
11. **Cabeçalhos de segurança e CSP com nonce; sem CORS aberto** (RN-SEG-016).
12. **Escape/sanitização de toda saída HTML**, inclusive e-mails e previews; e-mail recebido em iframe `sandbox` (RN-SEG-005).
13. **Índice em toda FK e em todo filtro de lista**; paginação/ordenação/busca no servidor; keyset nas tabelas grandes; ≤ 5 consultas por lista (RN-PERF-001/002/003).
14. **Polling único com ETag e pausa em aba oculta** (ou SSE), sem Redis (RN-PERF-005).
15. **Jobs no cron do contêiner com advisory lock e tabela de execução**; fila em PostgreSQL (`SKIP LOCKED`) e padrão outbox para WhatsApp/e-mail (RN-PERF-006, §11.2).
16. **Erros sem detalhe técnico ao usuário**, com `requestId` (RN-SEG-019).
17. **Máquinas de estado no servidor** (agendamento, conta, requisição, mensagem) (RN-ARQ-003).

### P2 — observabilidade, backup e LGPD (podem entrar logo após, mas planejados desde o início)
18. **Observabilidade:** log estruturado JSON (pino) com `requestId`, usuário e rota, **sem** CPF/senha/token (redação automática de campos); métricas básicas (tempo de resposta p95 por rota, erros 5xx, duração dos jobs, tamanho da fila); healthcheck `/api/health` (app + banco) usado pelo Dokploy; alerta (e-mail/WhatsApp interno) quando job falha 3 vezes ou fila passa de N itens; `pg_stat_statements` ligado para achar consultas lentas.
19. **Auditoria de negócio** (quem alterou o quê, antes/depois) só nas entidades relevantes (pessoa, agendamento, conta, lançamento, contrato, permissões), com ids por sequência, gravada na mesma transação, com retenção definida (dúvida 1).
20. **Backup:** `pg_dump` diário compactado + WAL contínuo (PITR) ou backup do volume com snapshot; cópia **fora** do servidor (outro host/objeto S3) e cifrada; retenção 7 diários/4 semanais/12 mensais (ajustar com dúvida 8); **teste de restauração mensal** registrado; backup também da pasta de arquivos (documentos, anexos, assinaturas).
21. **LGPD:** inventário de dados pessoais por tabela; mascaramento de CPF em listas e logs; registro de acesso a cadastro/processo de cliente; exportação e anonimização a pedido do titular; consentimento de contato com data/origem (ver módulo 08); prazo de guarda das conversas copiadas do APChat/APMail; contrato/termo com operadores (APChat, APMail, provedor de CNPJ).
22. **Dependências:** versões fixadas (lockfile), `npm audit` e Dependabot/Renovate no CI, nenhuma dependência de branch (`dev-master`) ou `*`.
23. **Ambientes:** variável explícita `APP_ENV` (produção/homologação), com trava de destino de mensagens fora da produção (regra atual do `AmbienteService`, ver módulo 08) e clientes HTTP falsos por padrão nos testes.

---

## 14. Inventário de arquivos analisados

- Raiz: `apchat-webhook.php`, `download.php`, `cmd.php`, `engine.php`, `MadRestServer.php`, `public.php`, `install.php`, `index.php`, `init.php`, `.htaccess`, `.gitignore`, `composer.json`, `composer.lock` (versões), `app/config/application.ini` (só linhas sem segredo). `db-mad-manager.php` e `restservice.php` (cabeçalho) citados pelo histórico (`5336aa4`, `631e8bd`).
- `.htaccess` de `app/config`, `tmp`, `files`, `files/documents`, `assinaturas`, `app/documents`, `app/control`.
- Services: `SqlSeguro.php`, `AcessoPublicoService.php`, `PortalLoginLimite.php`, `ApchatWebhookService.php` (cabeçalho e conferência), `ContaCaixaSaldoService.php`, `EmailAnexoService.php` (constantes), `auth/ApplicationAuthenticationService.php`; grep em todos de `app/service` por `query/exec`.
- Controls: `admin/LoginForm.php`, `processos/ProcessoSeekWindow.php`, `tarefas/TarefaProcessoSeekWindow.php`, `tarefas/PublicacaoSeekWindow.php`, `processos/AndamentoSeekWindow.php`, `financeiro/LoteCompensarForm.php`, `financeiro/LoteQuitarForm.php`, `financeiro/ExtratoSelecaoTrait.php`, `financeiro/LoteExtratoView.php`, `financeiro/ModalCompensarExtrato.php`, `processos/RequisicaoPagamentos.php` (1180-1235), `processos/APIPublicacaoController.php` (480-575); grep em `app/control/**` por `TFilter` com subconsulta, `unserialize`, `query/exec`.
- Models: `admin/SystemUsers.php` (autenticação), `TemplateEscritorio.php` (variáveis), `log/SystemSqlLog.php` (citado pelos relatórios).
- Framework: `lib/adianti/core/AdiantiCoreApplication.php` (`loadPage`), `lib/adianti/database/TFilter.php`, `lib/adianti/service/AdiantiUploaderService.php`, `app/lib/include/builder/theme-builder/BuilderTemplate.js`.
- Banco: `E:\Projetos\Curciol Node\docs\banco\curciol-schema.sql` (grep de índices, tipos, FKs).
- Docs: `docs/seguranca-2026-11-11/PLANO-SEGURANCA-SERVIDORES.md`, `PROMPT-ATUALIZACAO-SERVIDOR.md`; `docs/revisao-2026-11-06/HANDOFF-claude-2026-11-06.md`, `correcao-execucao.md`, `relatorio-COD.md`, `relatorio-AGE.md`, `relatorio-CAD.md`, `relatorio-FIN.md`, `relatorio-MSG.md`, `ensaio-saida.txt` (grep); `docs/producao-proxima/ROTEIRO-PRODUCAO.md` (grep).
- Git: `git log` filtrado por `SEC:`/`PERF:` (27 commits de segurança de 22/10 e 11/11, 6 de performance).
