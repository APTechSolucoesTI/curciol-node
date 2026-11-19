# Módulo: 11 — Plataforma, acesso e portal do cliente

> Fonte: `E:\Projetos\Curciol` (branch main = produção, commit cb1ef83). Toda afirmação cita `caminho/arquivo.php:linha` ou `commit <hash>`.
> Nenhuma senha, token, chave, seed ou dado pessoal real foi copiado. Onde o código tem um segredo embutido, este documento diz **que existe** e onde, nunca o valor.
> Esquema real confirmado em `E:\Projetos\Curciol Node\docs\banco\curciol-schema.sql` e `curciol_log-schema.sql`.

---

## 1. Visão geral

### 1.1 Propósito
Este módulo é a "casca" do sistema:
- **Autenticação da equipe**: login, senha, sessão, unidade (= escritório), personificação, logout.
- **Autorização**: grupos, programas (telas) e permissões por usuário, mais a lista fixa do que abre sem permissão.
- **Portal do cliente**: login pelo CPF/CNPJ e senha aleatória; o cliente vê os próprios processos, publicações e documentos.
- **Acesso público**: login, landing e os links de confirmar/cancelar agendamento (token assinado).
- **Infraestrutura**: front controllers (`index.php`, `engine.php`, `cmd.php`), download de arquivos, `.htaccess`, CLI e cron, ambiente (produção x homologação), logs, armazenamento de arquivos.
- **Convenções de interface** que valem para o sistema todo: cortina lateral, filtros que se acumulam e persistem na sessão, abas, navegação, máscaras.
- **Usuários das integrações**: o vínculo entre o usuário da Curciol e o atendente do APChat ou a caixa do APMail. Ver também os módulos 08 e 09.

### 1.2 Atores e perfis reais do negócio
O sistema tem **dois cadastros de "grupo" diferentes**. Não confunda os dois:

| Conceito | Tabela | Para que serve |
|---|---|---|
| **Grupo de acesso** (equipe) | `system_group` + `system_user_group` | Decide **quais telas** o usuário abre. |
| **Grupo de pessoa** (cadastro) | `pessoa_grupo.grupo_id` | Classifica a pessoa (Profissional=1, Cliente=2, Fornecedor=3, Entidade devedora=5, Parceiro=6). **Não dá acesso a nada.** Ver módulo 01. Fontes: `app/database/migrations/2026-10-20-grupos-profissional-parceiro-fornecedor.sql:1`, `app/database/migrations/2026-10-09-apchat-contatos.sql:66`, `app/control/processos/RequisicaoPagamentos.php:10`. |

**Perfis de acesso que o código e as migrações usam** (grupos de `system_group`, pelo nome):

| Perfil | Como é identificado | O que se sabe | Fonte |
|---|---|---|---|
| **Administrador** | grupo **id 1, nome "Admin"**. É o único id fixo no código. | Só um Admin altera outro Admin (RN-ACE-020). Só o Admin abre logs, o monitor on-line e "Usuários das integrações". Na homologação, o usuário de id 1 é Admin. O grupo inclui a empresa de suporte (APTECH INFO). | `app/service/ContaAdmin.php:9`; `app/database/migrations/2026-11-09-limpeza-madbuilder-permissoes.sql:4`; `app/database/migrations/2026-11-10-apmail.sql:4` |
| **Sócios** | **não é grupo**: são três usuários (ids 3, 4, 5) com permissão direta (`system_user_program`) nos logs e no monitor on-line. | Decisão do usuário em 09/11/2026. | `2026-11-09-limpeza-madbuilder-permissoes.sql:4,48-55` |
| **Financeiro** | grupo de nome "Financeiro". | Telas do financeiro **só por grupo** (regra de 23/10/2026). Gera e desfaz o financeiro do agendamento. Abre "Contatos sem vínculo" do APChat. | `2026-10-29-agendamento-financeiro.sql:39`; `2026-11-06-apchat-sem-vinculo-permissoes.sql:1` |
| **Financeiro do agendamento** | grupo de nome "Financeiro do agendamento". | Tem **uma única tela**: a janela `AgendamentoFinanceiroForm`. Hoje tem uma usuária. Ela recebe as telas do APChat por permissão direta, para o grupo continuar com uma tela só. | `2026-10-30-grupo-financeiro-agendamento.sql:1-25`; `2026-11-06-apchat-sem-vinculo-permissoes.sql:19-25` |
| **Agendamentos** | grupo de nome "Agendamentos". | Junto com o Admin, abre `AgendaExcecaoForm` (homologação). Corresponde à recepção/agenda. | `docs/revisao-2026-11-06/relatorio-COD.md:64` |
| **Configurações** | grupo de nome "Configurações". | Junto com o Admin, recebeu as telas `ApchatContatoList` e `ApchatContatoFormView`. | `2026-10-09-apchat-contatos.sql:80` |
| **Básico** | grupo de nome "Básico". | Tem **0 usuários**. Recebeu telas do APChat. | `docs/revisao-2026-11-06/relatorio-COD.md:87` |
| **Profissional / advogado** | **não há grupo de acesso com esse nome no código.** O profissional é uma `pessoa` (grupo de pessoa 1) ligada a um usuário pela coluna `pessoa.system_users_id`. | Os grupos de acesso dos advogados não aparecem no repositório. Ver dúvida D-01. | `curciol-schema.sql` (pessoa.system_users_id) |
| **Cliente do portal** | `pessoa.usuario` (CPF/CNPJ só com números) + `pessoa.senha`. Não é `system_users`. | Sessão `portal_cliente_id`. | `app/control/Home.php:17-88` |
| **Anônimo** | sem sessão. | Abre só login, landing e os links de confirmar/cancelar agendamento. | `app/service/AcessoPublicoService.php:13` |
| **Parceiro / fornecedor** | só grupos de **pessoa** (6 e 3). **Não têm login.** | Não existe portal de parceiro. | `2026-10-20-grupos-profissional-parceiro-fornecedor.sql` |

### 1.3 Itens de menu do módulo (`menu.xml:424-472`)
- **Administração**: Grupos (`GrupoHeaderList` = grupos de **clientes/pessoas**, do módulo 01), Grupos (`SystemGroupList`), Unidades (`SystemUnitList`), Usuários (`SystemUserList`), Usuários das integrações (`ApchatUsuarioList`).
- **Logs**: Log de acesso (`SystemAccessLogList`), Log de alterações (`SystemChangeLogView`), Usuários on-line (`SystemUserMonitorHeaderList`).
- **Preferências** (`PreferenciaSistemaForm`): zoom e menu fixo, por usuário.
- **Logout** (`LoginForm::onLogout`).
- Menu do portal (`menu-public.xml`): Processos (`ProcessosFormViewInterno`), Meus processos (`ProcessoViewHeaderList`), linha do tempo (`ProcessoPublicacoesTimeLine`), Login. `menu-navbar-dropdown.xml` está vazio.
- Fora do menu: `Configurações › Geral › LogCrontabHeaderList` (log das tarefas agendadas, abre por permissão).

---

## 2. Entidades e dados

O sistema usa **três conexões**:
- `permission`: tabelas `system_*` de acesso.
- `escritorio`: dados do negócio. Em produção, `permission` e `escritorio` ficam no mesmo banco `curciol`; o esquema mostra os dois conjuntos juntos.
- `log`: banco `curciol_log`.

Existe ainda o banco `curciol_communication` (documentos e mensagens do framework, sem uso pelo negócio). Fonte: `docs/seguranca-2026-11-11/PROMPT-ATUALIZACAO-SERVIDOR.md:48-52`.

Os ids das tabelas `system_*` são gerados com IDPOLICY `max` (max(id)+1, sujeito a corrida). As migrações fazem o mesmo `COALESCE(max(id),0)+1`.

### 2.1 `system_users` — usuário da equipe (`app/model/admin/SystemUsers.php:5-35`; schema `curciol-schema.sql:3511`)
| Campo | Tipo | Obrig. | Default | Significado |
|---|---|---|---|---|
| id | integer PK | sim | max+1 | |
| name | text | sim | | Nome exibido |
| login | text | sim | | Login. **Não há índice UNIQUE no banco**; a unicidade só é conferida na tela ao criar (`SystemUserForm.php:222`). |
| password | text | sim | | Hash bcrypt (`password_hash`). Hashes MD5 antigos são aceitos e convertidos no login (RN-ACE-003). |
| email | text | não | | A unicidade só é conferida ao criar (`SystemUserForm.php:227`). |
| frontpage_id | integer → system_program.id (sem FK) | não | | Tela inicial após o login |
| system_unit_id | integer → system_unit.id (sem FK) | não | | **Unidade principal** (escritório padrão da sessão) |
| active | char(1) 'Y'/'N' | não | 'Y' ao criar | 'N' bloqueia o login |
| accepted_term_policy / _at | char(1) / text | não | | Termos de uso. Não usado (`require_terms = 0`). |
| two_factor_enabled / _type / _secret | char(1) 'N' / varchar | não | 'N' | 2FA **removido** (`LoginForm.php:382`). As colunas sobraram. |

O model tem ~8.000 linhas de getters gerados (`getXByCriacaoUsers`) para cada tabela que referencia `system_users` em `criacao_user_id`/`modificacao_user_id`. É detalhe do Mad Builder e **não precisa ser preservado**. Quase todas as tabelas de negócio têm FK `criacao_user_id`/`modificacao_user_id → system_users(id)` (ex.: `curciol-schema.sql:6121`).

### 2.2 `system_group` — grupo de acesso (`SystemGroup.php:5-16`; schema `:3462`)
- `id` integer PK.
- `name` text NOT NULL.
- `uuid` varchar(36) (do framework, sem uso).
- Apagar um grupo apaga os vínculos com programas e usuários (`SystemGroup.php:66-90`).
- Clonar copia os programas (`cloneGroup`).

### 2.3 `system_program` — tela registrada (`SystemProgram.php`; schema `:3480`)
- `id` integer PK.
- `name` text NOT NULL (nome legível).
- `controller` text NOT NULL: **nome da classe da tela**. É a chave da permissão.
- `actions` text: JSON com as ações finas da tela, `[{action:...}]`.
- Telas novas sempre ganham uma linha aqui por migração, senão "ninguém acessa" (`2026-10-13-levantamento-financeiro.sql:190-197`).

### 2.4 Ligações N:N (schema `:3468-3509`, todas só com PK e **sem FK nem UNIQUE**)
- `system_group_program` (system_group_id, system_program_id, `actions` text = JSON com as ações permitidas ao grupo naquela tela).
- `system_user_group` (system_user_id, system_group_id).
- `system_user_program` (system_user_id, system_program_id): **permissão direta** do usuário.
- `system_user_unit` (system_user_id, system_unit_id): unidades que o usuário pode escolher.

### 2.5 `system_unit` — unidade (`SystemUnit.php:14-40`; schema `:3487`)
- `id`, `name` NOT NULL, `connection_name` (multi-banco, não usado: `multi_database = 0`).
- **Unidade = escritório.** A tabela `escritorio` tem `system_unit_id` (`app/model/Escritorio.php:24`; `Escritorio::findByUnitId`, `Escritorio.php:1174`). Telas e serviços filtram por `TSession::getValue('userunitid')`, com 64 ocorrências. Exemplos: `app/control/financeiro/ContaLoteListTrait.php:81` e `app/control/configuracoes/TemplateEscritorioHeaderList.php:260`.
- `LogCrontab` também guarda `system_unit_id`.

### 2.6 `system_preference` (`SystemPreference.php`; schema `:3475`)
- Chave/valor: `id` varchar(255) PK e `preference` text.
- Chaves usadas:
  - `google_recaptcha_site_key` / `_secret_key` (reCAPTCHA do login, se ligado).
  - `term_policy`.
  - Senha forte (`SystemPreferenceService::isStrongPasswordEnabled`).
  - Manutenção (`verifyMaintenanceEnabled`).
  - **`agendamento_token_legado_ate`**: o maior id de agendamento que ainda aceita token no formato antigo (RN-PUB-006).

### 2.7 `preferencia_sistema` — preferência visual por usuário (schema `:2887`)
- Campos: `id` serial, `system_users_id` NOT NULL, `zoom` int NOT NULL **default 100**, `menu_fixado` int, colunas de auditoria.
- Criada automaticamente no primeiro acesso de cada usuário, com zoom 100 e menu_fixado 0 (`index.php:24-33`).
- Aplica `body{zoom:N%}` e a classe `fixed` no menu (`index.php:39-51`).

### 2.8 Portal do cliente: colunas em `pessoa` (schema `pessoa`: `usuario varchar(255)`, `senha varchar(255)`, `system_users_id integer`)
- `pessoa.usuario` = CPF (11 dígitos) ou CNPJ (14 dígitos), só números. Fica NULL se o documento é vazio, inválido ou não combina com o tipo de pessoa (RN-POR-001).
- `pessoa.senha` = senha do portal **em texto puro** (RN-POR-003, vulnerabilidade V-01).

### 2.9 Vínculos das integrações (schema `:412`, `:567`)
- `apchat_usuario`:
  - Campos: `id` serial, `system_user_id` NOT NULL **UNIQUE**, `apchat_usuario_id` int, `avisos` char(1) 'S'/'N' default 'S', `mostrar_abertos` char(1) default 'N', `atualizado_em` default now(), `apchat_servidor` varchar(255).
  - Índice único `(COALESCE(apchat_servidor,''), apchat_usuario_id) WHERE apchat_usuario_id IS NOT NULL` (`2026-11-16-apchat-usuario-servidor.sql`).
  - O número do atendente só vale no servidor do APChat em que foi ligado.
- `apmail_usuario`:
  - Campos: `id`, `system_user_id` NOT NULL UNIQUE, `email` text, `avisos` 'S'/'N' default 'S', `situacao` char(1), `conferido_em`, `caixas` jsonb, `caixas_em`, `atualizado_em`.
  - Detalhes no módulo 09.

### 2.10 Logs (banco `log`; `curciol_log-schema.sql`)
| Tabela | Campos principais | Uso |
|---|---|---|
| `system_access_log` (`:3`) | sessionid, login, login_time, login_year/month/day, logout_time, impersonated char(1), impersonated_by, access_ip | Um registro por login (`SystemAccessLogService::registerLogin`). O logout preenche `logout_time`. É a base do monitor on-line e da sessão única. |
| `system_change_log` (`:34`) | logdate, login, tablename, primarykey, pkvalue, operation, columnname, oldvalue, newvalue, access_ip, transaction_id, log_trace, session_id, class_name, php_sapi | Auditoria campo a campo. Gravado pelo `SystemChangeLogTrait`, usado por **62 models** (ex.: `Agendamento`, `Agenda`). |
| `system_sql_log` (`:86`) | logdate, login, database_name, sql_command, statement_type… | **Apagado inteiro** a cada sincronização de publicações (`APIPublicacaoController.php:73-77`). |
| `system_request_log` (`:65`) | endpoint, request_uri, método… | Desligado (`application.ini`: `request_log` comentado). |
| `system_access_notification_log` (`:26`) | login, email, ip_address, login_time | Não usado (`notification_login = 0`). |

- Os ids dos logs passaram de `max` para sequências `serial` (`app/database/migrations/2026-11-06-log-operacional-sequencias.sql`).
- **Uma falha ao gravar log nunca derruba a operação de negócio** (`tests/pessoas/LogOperacaoTest.php`: "falha do log nao escapa", "conexao indisponivel: nao escapa"; `app/service/log/SystemLogWriter.php`).

### 2.11 `log_crontab` (banco escritorio; `app/model/LogCrontab.php:3-26`; schema `:2264`)
- Campos: `id` serial, `system_unit_id` NOT NULL, `classe` text NOT NULL, `metodo`, `data_hora` (CREATEDAT), `status` int (**0 = ok, 1 = erro**), `mensagem`, `observacao`.
- `LogCrontab::registrarLog()` grava o registro **e manda um WhatsApp** de aviso (RN-INF-010).

---

## 3. Telas e funcionalidades

### 3.1 `LoginForm` (login da equipe) — `app/control/admin/LoginForm.php`
- **Campos**: `login` (TEntry, placeholder "Usuário", autofocus) e `password` (TPassword).
- Também há os campos ocultos `previous_class`, `previous_method` e `previous_parameters` (serializado), para voltar à tela pedida antes do login (`:42-56`).
- Com `multiunit=1` e `request_unit_after_login=0` (configuração atual), aparece o combo **Unidade** (`unit_id`). Ele é preenchido ao sair do campo login (`onExitUser`) com as unidades do usuário em `system_user_unit` (`:81-92, 140-182`).
- O idioma é fixo (multi_lang 0).
- O reCAPTCHA só aparece se estiver ligado nas preferências (`:106-111`).
- **Botão** "Login" → `onLogin` (`:219-344`). Ordem do processamento:
  1. `TSession::regenerate()` (novo id de sessão).
  2. Login e senha obrigatórios.
  3. reCAPTCHA (se ligado; uma vez validado, fica na sessão).
  4. `ApplicationAuthenticationService::authenticate` → `SystemUsers::validate`: "Usuário não encontrado" (`User not found`) / "Usuário inativo" (`Inactive user`). Depois `SystemUsers::authenticate`: "Usuário ou senha inválidos".
  5. Com multiunit, **Unidade é obrigatória** ("O campo Unidade é obrigatório").
  6. Termos de uso (desligado).
  7. `verifyMaintenanceEnabled($user)`: modo manutenção.
  8. `loadSessionVars`, `setUnit(unit_id)` (recusa unidade fora das do usuário: "Unauthorized access to that unit"), `registerLogin` no log de acesso.
  9. Com `single_user_session=1`, derruba as outras sessões (hoje = 0).
  10. Redireciona para `previous_class` (se houver), senão para a tela inicial do usuário (`frontpage`), senão para `EmptyPage`.
- **Em erro**: `freeSession` (mantém só o reCAPTCHA validado), mensagem de erro e **`sleep(2)`**, que atrasa a força bruta (`:338-343`).
- `onLogout`: registra o logout no log, `freeSession`, vai para `LoginForm` (`:426-431`).
- `reloadPermissions`: recarrega as permissões da sessão sem novo login (`:387-414`).
- Rotas amigáveis: `login-form` e `login-adm` (`.htaccess`).

### 3.2 `SystemUserList` (Administração › Usuários) — `app/control/admin/SystemUserList.php`
- **Filtros** no cabeçalho das colunas: Id (=), Nome, Login e Email (ilike sem acento: `unaccent(...) ilike %valor sem acento%`), Ativo (Sim/Não). A busca dispara ao sair do campo ou com Enter. Os filtros ficam na sessão em `SystemUserList_filter_data` e `_filters` (`:301-363`).
- **Colunas**: Id, Nome, Login, Email, 2FA (Sim/Não), Ativo (etiqueta verde "Sim" / vermelha "Não").
- **Ordem**: id desc por padrão; ordenável por id, nome, login e email. 20 por página.
- **Botões**: Novo (`SystemUserForm::onEdit`), Atualizar, Limpar filtros, Exportar CSV/XLS/PDF.
- **Ações por linha**:
  - Editar.
  - Excluir: pergunta "Deseja realmente excluir?" e depois apaga o usuário e os vínculos de grupo, unidade e programa (`SystemUsers.php:8290`).
  - Clonar: cria a cópia "Nome (clone)" com os mesmos grupos, unidades e programas. **Copia o login igual** (ver §9).
  - Ativar/Desativar: alterna Y/N.
  - **Personificar**: entra como o outro usuário. Regenera a sessão, carrega as variáveis do usuário-alvo e grava no log de acesso `impersonated='Y'` e `impersonated_by = login de quem personificou` (`:543-562`).
- Todas as ações que mudam um usuário passam por `ContaAdmin` (RN-ACE-020).

### 3.3 `SystemUserForm` (cortina lateral, 70% da largura) — `app/control/admin/SystemUserForm.php`
- **Campos**:
  - ID (só leitura).
  - **Nome** (obrigatório).
  - **Login** (obrigatório).
  - Email (validador de e-mail).
  - Unidade principal (combo de `system_unit`).
  - Tela inicial (busca em `system_program`, a partir de 1 caractere).
  - Senha e Confirmação (sem autocomplete; validação de senha forte se a preferência estiver ligada).
  - **Atendente do APChat (mensagens no topo)**: o combo é carregado do banco do APChat; se o APChat estiver indisponível, fica travado.
  - Unidades (checkboxes).
  - Grupos (checkboxes).
  - Programas: checklist com busca por nome e coluna "caminho no menu" montada a partir do `menu.xml`.
- **Salvar** (`:193-304`):
  1. `ContaAdmin::exigirPermissao(id)` e `exigirPermissaoGrupos(groups)`.
  2. Login vazio → "O campo Login é obrigatório".
  3. **Novo**: login repetido → "Um usuário com este login já está cadastrado"; e-mail repetido → "Um usuário com este e-mail já está cadastrado"; senha vazia → "O campo Senha é obrigatório"; `active='Y'`.
  4. Senha informada: precisa ser igual à confirmação ("As senhas não conferem") e é gravada com `password_hash(BCRYPT)`. Senha em branco **mantém a atual**.
  5. Grava, **apaga todos os vínculos** (grupos, unidades, programas) e os recria a partir do formulário.
  6. Se o APChat estava disponível ao abrir a tela, grava o vínculo com o atendente (`ApchatUsuarioService::ligar`).
  7. Mensagem "Registro salvo", fecha a cortina, recarrega a lista.
- **Editar**: `ContaAdmin::exigirPermissao(key)`. A senha nunca vai para a tela.

### 3.4 `SystemGroupList` / `SystemGroupForm` (Administração › Grupos)
- **Lista**: id, nome; filtros; ações editar, excluir, clonar.
- **Formulário** (`SystemGroupForm.php:163-215`): nome; lista de programas com as **ações finas** de cada programa (checkbox por ação, gravadas em `system_group_program.actions` como JSON); lista de usuários do grupo.
- Ao salvar, apaga todos os vínculos de programas e usuários do grupo e os recria.
- **Não tem a trava do ContaAdmin** (vulnerabilidade V-03).

### 3.5 `SystemUnitList` / `SystemUnitForm` (Administração › Unidades)
- Cadastro de `system_unit`: campos `name` e `connection_name`.
- Cada unidade corresponde a um `escritorio` (ver módulo 01 / Escritórios).

### 3.6 `SystemProfileForm` / `SystemProfileView` (perfil do usuário)
- Campos: nome, e-mail, nova senha e confirmação (validação forte se a preferência estiver ligada).
- Salva **sem pedir a senha atual** (`SystemProfileForm.php:104-135`).
- Atualiza `username` e `usermail` na sessão.

### 3.7 `SystemUserMonitorHeaderList` (Logs › Usuários on-line)
- **Colunas**: Id, Nome, Login, Email, Ativo, **Status** (on-line/off-line), **Último acesso**.
- Calculado por `UsuarioOnlineService` (RN-INF-013).
- Acesso: só o grupo Admin e os sócios.

### 3.8 `SystemAccessLogList` (Logs › Acesso)
- Lista `system_access_log`: login, entrada, saída, IP, personificado e por quem.
- Acesso: só Admin e sócios.

### 3.9 `SystemChangeLogView` (Logs › Alterações)
- **Colunas**: PK, Data, Login, Tabela, Coluna, Operação, Valor antigo, Valor novo, Programa, SAPI, IP (`SystemChangeLogView.php:72-82`).
- Pode ser filtrada pela sessão (`session_id like`, `:168`).

### 3.10 `LogCrontabHeaderList` (log das tarefas agendadas)
- **Colunas**: Data e hora, Unidade, Classe, Mensagem, Status.
- **Filtros**: data/hora (texto `DD/MM/YYYY HH24:MI:SS` ilike), unidade, classe, status.
- Exporta CSV, XLS, PDF e XML.
- Botão `onPublicacoes`: dispara a busca de publicações à mão.
- O método `API` tem uma URL de teste da AASP com a **chave embutida** (vulnerabilidade V-05).

### 3.11 `ApchatUsuarioList` (Administração › Usuários das integrações)
- Liga cada usuário da Curciol ao atendente do APChat e ao e-mail do APMail, e tem o botão "Ligar automaticamente".
- Acesso: **só o grupo Admin**, sem permissão direta (`2026-11-10-apmail.sql:4,22-28`).
- Detalhe da tela nos módulos 08 e 09. Aqui vale a regra de acesso RN-INT-001.

### 3.12 Portal e público
| Tela | Tipo | Quem abre | Comportamento |
|---|---|---|---|
| `Home` (`app/control/Home.php`) | landing (HTML `app/resources/home.html`) + login do portal | todos | `onDocumentos`: login do cliente (RN-POR-002) e depois abre `ProcessosFormView`. |
| `PublicView` | entrada pública | todos | Só redireciona para `LoginForm` (`PublicView.php:18`). É a `public_entry` do ini. |
| `ProcessosFormView` | ficha do cliente com processos | cliente do portal / equipe | Sem login da equipe, **ignora `key` e usa `portal_cliente_id`**; sem cliente na sessão → "Permissão negada" (`ProcessosFormView.php:29-36`). |
| `ProcessosFormViewInterno` | detalhe do processo (família de processos vinculados) | cliente do portal / equipe | Com sessão de portal, só abre processo em que o cliente logado está vinculado (`:50-80`). Processo sem cliente → "Este processo ainda não tem cliente vinculado. Vincule o cliente no cadastro do processo para que ele apareça no portal." |
| `ProcessoViewHeaderList` ("Meus processos") | lista | cliente / equipe | O cliente vem de `ProcessoFamiliaService::clienteDaRequisicao` (RN-POR-006). Mostra só os topos de cada família visíveis ao cliente. Visual próprio `curciol-portal.css`. |
| `ProcessoPublicacoesTimeLine` | linha do tempo de publicações | cliente / equipe | Mesmo critério de cliente (`:86-95`). |
| `MeusDocumentoList` | documentos do cliente | cliente / equipe | Filtra os atendimentos de `cliente_id = portal_cliente_id` (`MeusDocumentoList.php:116,154`). Rota `meus-documentos`. |
| `AgendamentoView` | confirmar/cancelar agendamento | todos, com token | Rotas `confirmar-agendamento-{id}-{token}` e `cancelar-agendamento-{id}-{token}` (`.htaccess`). Token em RN-PUB-005. Regras de confirmação no módulo 02. |

Os detalhes de conteúdo das telas de processo ficam no módulo 04. Aqui só as regras de acesso.

---

## 4. Regras de negócio

### 4.1 Autenticação da equipe (RN-ACE)

**RN-ACE-001 — Login válido**
- **Regra:** o login existe em `system_users.login` (comparação exata) **e** `active <> 'N'` **e** a senha confere. Sem login → "Usuário não encontrado". Inativo → "Usuário inativo". Senha errada → "Usuário ou senha inválidos".
- **Fonte:** `app/model/admin/SystemUsers.php:8307-8357`.
- **Novo sistema:** use **uma mensagem genérica** para os três casos (ver V-07).

**RN-ACE-002 — Hash de senha**
- **Regra:** a senha é guardada com bcrypt (`password_hash`). No login, se `password_needs_rehash`, o hash é regravado.
- **Fonte:** `SystemUsers.php:8332-8357`; `SystemUserForm.php:245`.

**RN-ACE-003 — Migração de MD5**
- **Regra:** se o hash gravado é igual a `md5(senha)` (comparação em tempo constante), ele é trocado por bcrypt e o login segue.
- **Fonte:** `SystemUsers.php:8335-8338`.
- **Novo sistema:** na importação, use bcrypt/argon2. Usuários que ainda têm MD5 devem ser forçados a trocar a senha, ou o novo sistema aceita MD5 uma única vez e regrava.

**RN-ACE-004 — Atraso no erro**
- **Regra:** toda falha de login espera 2 s antes de responder.
- **Fonte:** `LoginForm.php:342`.
- **Novo sistema:** troque por limite de tentativas por login e por IP.

**RN-ACE-005 — Sessão nova no login**
- **Regra:** o id de sessão é renovado no login (`LoginForm.php:225`), na personificação (`SystemUserList.php:551`) e no login do portal (`Home.php:70`).

**RN-ACE-006 — Unidade obrigatória**
- **Regra:** com `multiunit=1`, o login exige uma unidade **entre as de `system_user_unit` do usuário**. Fora delas → "Unauthorized access to that unit".
- A sessão guarda `userunitid` e `userunitname`. Sem unidade escolhida, vale a unidade principal (`system_unit_id`).
- `change_unit=0`: **não é possível trocar de unidade sem sair** (a tela `SystemChangeUnitForm` foi removida em `2026-11-09-limpeza-madbuilder-permissoes.sql:14`).
- **Fonte:** `application.ini [general] multiunit=1, change_unit=0, request_unit_after_login=0`; `ApplicationAuthenticationService.php:61-94,129-133`.

**RN-ACE-007 — Variáveis de sessão**
- **Regra:** a sessão guarda: `logged`, `login`, `userid`, `usergroupids`, `userunitids`, `username`, `usermail`, `frontpage`, `programs` (mapa controller → true, união dos programas dos grupos e das permissões diretas, mais `LoginForm`), `programs_actions` (controller → ação → bool).
- As permissões são **carregadas no login**. Mudou permissão, o usuário precisa entrar de novo; as migrações avisam "Quem esta logado precisa entrar de novo".
- **Fonte:** `ApplicationAuthenticationService.php:113-134`; `SystemUsers.php:8426-8444, 8365-8404`; `2026-11-06-apchat-sem-vinculo-permissoes.sql:4`.

**RN-ACE-008 — Tela inicial após o login**
- **Regra:** a ordem é: `previous_class` pedida antes do login → `system_users.frontpage_id` → `EmptyPage`.
- **Fonte:** `LoginForm.php:317-331`.

**RN-ACE-009 — Sessão única**
- **Regra:** existe e está **desligada** (`single_user_session = 0`). Ligada, ela apaga os arquivos das outras sessões abertas do mesmo login e fecha os registros no log de acesso.
- **Fonte:** `ApplicationAuthenticationService.php:184-215`.

**RN-ACE-010 — Sem auto-cadastro, sem "esqueci a senha", sem 2FA**
- **Regra:** `user_register=0` e `reset_password=0`. As telas de cadastro, redefinição de senha e 2FA foram removidas. A senha da equipe só é trocada pelo administrador (`SystemUserForm`) ou pelo próprio usuário no perfil.
- **Fonte:** `application.ini [permission]`; `LoginForm.php:382`; `2026-11-09-limpeza-madbuilder-permissoes.sql`.

**RN-ACE-011 — Personificação**
- **Regra:** quem tem acesso a `SystemUserList` pode entrar como outro usuário, exceto um Admin se ele próprio não for Admin. O log de acesso registra `impersonated='Y'` e `impersonated_by`.
- A personificação **não tem "voltar"**: para voltar, é preciso sair e entrar de novo.
- **Fonte:** `SystemUserList.php:543-562`.

**RN-ACE-012 — Senha nova obrigatória só ao criar**
- **Regra:** ao criar um usuário a senha é obrigatória; ao editar, senha em branco mantém a atual. Senha e confirmação precisam ser iguais.
- **Fonte:** `SystemUserForm.php:232-250`.

**RN-ACE-013 — Unicidade de login e e-mail**
- **Regra:** só é conferida **ao criar**. Ao editar é possível repetir o login ou o e-mail de outro usuário. O banco não tem UNIQUE.
- **Fonte:** `SystemUserForm.php:220-231`; schema.
- **Novo sistema:** UNIQUE(lower(login)) e UNIQUE(lower(email)) quando o e-mail não é nulo.

### 4.2 Autorização (RN-ACE-02x)

**RN-ACE-020 — Conta de administrador protegida**
- **Regra:** quem **não** está no grupo 1 (Admin) não pode editar, excluir, ativar/desativar, clonar nem personificar um usuário que está no grupo 1, nem colocar alguém no grupo 1. A mensagem é "Somente um administrador pode alterar uma conta de administrador".
- Um não Admin continua gerenciando os usuários comuns e pode criar usuários sem o grupo Admin.
- **Fonte:** `app/service/ContaAdmin.php:7-54`; usado em `SystemUserForm.php:205-206,318` e `SystemUserList.php:380,498,525,548`; teste `tests/seguranca/ContaAdminTest.php`; commit `ab7b8ca`.

**RN-ACE-021 — Regra de acesso a uma tela (equipe logada)**
- **Regra:** a classe pedida abre se **qualquer** uma destas condições valer:
  - (a) está em `programs` da sessão;
  - (b) está na lista padrão de todo logado: `TStandardSeek`, `LoginForm`, `AdiantiMultiSearchService`, `AdiantiUploaderService`, `AdiantiAutocompleteService`, `EmptyPage`, `MessageList`, `NotificationList`, `MailList`, `TopoNotificacoes`, `TopoAbrir`, `SearchBox`, `SearchInputBox`, `BuilderConfigForm`;
  - (c) `AcessoPublicoService::logadoPode`: está em TODOS, PORTAL ou DENTRO_DE_OUTRAS.
- Caso contrário: HTTP **401** e "Permissão negada".
- **Fonte:** `engine.php:30-63,74-92`; `app/service/AcessoPublicoService.php:22-26`; `app/model/admin/SystemPermission.php:14-23`.

**RN-ACE-022 — Telas sem permissão própria**
- **Regra:** as telas abaixo abrem dentro de outras e valem para **qualquer usuário logado**: `ProcessoPublicacoesForm`, `PublicacaoAlterEtapaForm`, `AndamentoAlterEtapaForm`, `ContratoDateForm`, `ParceirosHeaderList`, `RequisicaoPagamentoVisualizacaoAba`, `RequisicaoPagamentoRelatorioDinamico`.
- As telas do portal (`ProcessosFormView` etc.) também abrem para qualquer usuário logado.
- **Fonte:** `AcessoPublicoService.php:15-20`.
- **Novo sistema:** dê permissão explícita a essas telas, ligada à permissão da tela "mãe".

**RN-ACE-023 — Origem do POST (anti-CSRF)**
- **Regra:** POST de um usuário logado com o cabeçalho `Origin` presente e host ≠ `Host`/`X-Forwarded-Host` é recusado com **403** e "Permissão negada", e o caso vai para o error_log. Sem cabeçalho Origin, passa.
- **Fonte:** `engine.php:32-46`; commit `11c129d`.
- **Novo sistema:** token CSRF ou cookies SameSite=Lax/Strict, mais conferência da origem.

**RN-ACE-024 — Instalador bloqueado**
- **Regra:** `DatabaseInstall`, `ExtensionsInstall`, `PathInstall` e `SummaryDatabaseInstall` sempre respondem 404.
- **Fonte:** `engine.php:20-25`; commit `87ddc98`.

**RN-ACE-025 — Ações finas por tela**
- **Regra:** `system_program.actions` lista as ações possíveis e `system_group_program.actions` as permitidas ao grupo. A sessão guarda `programs_actions[controller][acao] = true/false`. Uma ação é permitida se **algum** grupo do usuário a permite (OR entre grupos).
- **Fonte:** `SystemUsers.php:8365-8404`; `SystemGroupForm.php:186`.
- Hoje quase nenhuma tela consulta isso. Ver dúvida D-02.

**RN-ACE-026 — Permissão por grupo ou direta**
- **Regra:** a permissão efetiva é a **união** dos programas de todos os grupos do usuário com os programas diretos (`system_user_program`). Não existe negação.
- **Fonte:** `SystemUsers.php:8426-8444`.

**RN-ACE-027 — Política de permissões que as migrações seguem**
- **Regra:** cada tela nova herda os grupos de uma tela "irmã" já existente:
  - telas de levantamento: grupos de `RequisicaoPagamentoListagemHeaderList` ∪ `ContaFormView`;
  - cadastros de parceria: grupos de `ParceirosHeaderList`;
  - repasse a colaborador: grupos de Contas a pagar;
  - `ApchatTicketView` e `ApmailConversaView`: grupos **e usuários** de `ClienteForm`;
  - `ApchatUsuarioList`: grupos de `ApchatContatoSemVinculoList` e, desde 11/11, só o Admin.
- Telas do financeiro só por grupo (23/10/2026).
- **Fontes:** `2026-10-13-levantamento-financeiro.sql:146-163`; `2026-10-15-repasse-colaborador.sql:60-72`; `2026-11-10-apchat-ticket-permissao.sql`; `2026-11-12-apmail-historico.sql:78-87`; `2026-10-30-grupo-financeiro-agendamento.sql:2`.

### 4.3 Matriz de acesso conhecida (grupo × tela)

O repositório **não tem** a lista completa de `system_group_program` da produção: ela fica só no banco. Abaixo está o que as migrações fixam. "Herda X" quer dizer os mesmos grupos que têm X.

| Tela (controller) | Admin | Sócios (3,4,5, direto) | Financeiro | Fin. do agendamento | Agendamentos | Configurações | Demais | Fonte |
|---|---|---|---|---|---|---|---|---|
| SystemAccessLogList, SystemChangeLogView, SystemUserMonitorHeaderList | sim | sim | não | não | não | não | **não** (removidos) | `2026-11-09-limpeza-madbuilder-permissoes.sql:39-56` |
| ApchatUsuarioList (Usuários das integrações) | sim | não | não | não | não | não | não | `2026-11-10-apmail.sql:22-28` |
| ApchatContatoSemVinculoList, ApchatContatoConversaView, ApchatVincularForm | sim | — | sim | sim (direto, por usuário) | não | não | **não** | `2026-11-06-apchat-sem-vinculo-permissoes.sql` |
| AgendamentoFinanceiroForm | ? | — | sim | **sim (única tela do grupo)** | — | — | — | `2026-10-29-agendamento-financeiro.sql:39`, `2026-10-30-...sql` |
| ApchatContatoList, ApchatContatoFormView | sim | — | — | — | — | sim | — | `2026-10-09-apchat-contatos.sql:76-81` |
| ApchatTicketView, ApmailConversaView | herda ClienteForm (grupos e usuários diretos) |||||||  `2026-11-10-apchat-ticket-permissao.sql`; `2026-11-12-apmail-historico.sql:78` |
| Levantamento* (Form, View) | herda RequisicaoPagamentoListagemHeaderList ∪ ContaFormView |||||||  `2026-10-13-levantamento-financeiro.sql:146` |
| BeneficiarioCredito*, ParceriaLevantamento* | herda ParceirosHeaderList ||||||| idem |
| RepasseColaboradorList / PagarForm | herda Contas a pagar ||||||| `2026-10-15-repasse-colaborador.sql:60` |
| AgendaExcecaoForm (`AgendamentoExcecao`) | sim | — | — | — | sim | — | — | `docs/revisao-2026-11-06/relatorio-COD.md:64` |
| Telas DENTRO_DE_OUTRAS e telas do portal | todo logado ||||||| `AcessoPublicoService.php:15-20` |

**Para o novo sistema**: importar `system_group`, `system_program`, `system_group_program`, `system_user_group` e `system_user_program` do banco, e conferir a matriz real com o negócio (dúvida D-01).

### 4.4 Portal do cliente (RN-POR)

**RN-POR-001 — Login do portal = CPF/CNPJ**
- **Regra:** `pessoa.usuario` é calculado no cadastro e **não se edita à mão**:
  - o documento só com números, se o CPF (11 dígitos) ou o CNPJ (14 dígitos) tem dígitos verificadores corretos **e** combina com o tipo de pessoa (física = CPF, jurídica = CNPJ; sem tipo, vale qualquer um);
  - senão, NULL: a pessoa fica sem login no portal.
- **Fonte:** `app/service/PessoaLoginService.php:28-50`; migração `2026-10-17-usuario-igual-cpf.sql` (mesma regra em SQL).

**RN-POR-002 — Validação de CPF/CNPJ**
- **Regra:** só dígitos. Sequência repetida (ex.: 111.111.111-11) é inválida.
- **CPF**: para t = 9 e t = 10: s = Σ d[i]·(t+1−i), i de 0 a t−1; dv = ((10·s) mod 11) mod 10; precisa dar d[t].
  - Exemplo: 529.982.247-25 → primeiro dv = 2, segundo dv = 5 → válido.
- **CNPJ**: pesos [5,4,3,2,9,8,7,6,5,4,3,2] para o dígito 13 e [6,5,4,3,2,9,8,7,6,5,4,3,2] para o 14; r = s mod 11; dv = r < 2 ? 0 : 11 − r.
- No cadastro: documento preenchido com tamanho ≠ 11/14 → "CPF/CNPJ inválido: informe 11 dígitos (CPF) ou 14 dígitos (CNPJ)."; dígito errado → "CPF inválido: confira os números digitados." (ou "CNPJ inválido: …"). Documento vazio é aceito.
- **Fonte:** `PessoaLoginService.php:16-22,63-73,104-127`.

**RN-POR-003 — Senha aleatória do portal**
- **Regra:** 12 caracteres, com **pelo menos** uma minúscula, uma maiúscula, um dígito e um especial.
  - Alfabetos: minúsculas `abcdefghijkmnpqrstuvwxyz` (sem l e o); maiúsculas `ABCDEFGHJKLMNPQRSTUVWXYZ` (sem I e O); dígitos `23456789` (sem 0 e 1); especiais `!@#%+=?-`.
  - Ficam de fora os caracteres confundíveis, os que o WhatsApp usa como formatação (`* _ ~` e crase) e os que atrapalham em HTML (`< > &` e aspas).
  - Um caractere obrigatório de cada grupo, o resto sorteado no conjunto todo com `random_int`, depois embaralhamento Fisher-Yates.
- A senha é gerada **só quando há login e a pessoa ainda não tem senha**. Uma senha existente nunca muda, mesmo se o login sumir. O valor que vem do formulário é ignorado: vale o do banco.
- A senha é gravada **em texto puro** em `pessoa.senha`, porque precisa ser enviada ao cliente por WhatsApp ou e-mail (módulos 01 e 08).
- **Fonte:** `PessoaLoginService.php:43-60,75-102`; teste `tests/seguranca/SenhaAleatoriaTest.php`.

**RN-POR-004 — Login do portal**
- **Regra:**
  1. O campo usuário é reduzido a dígitos; a senha passa por `trim`. Algum dos dois vazio → "Informe seu CPF e senha para acessar seus processos."
  2. Limite de tentativas (RN-POR-005).
  3. Procura `pessoa` com `usuario = documento AND senha = senha`, ordenado por id; vale o primeiro.
  4. Não achou:
     - registra a falha;
     - se existe pessoa com esse usuário mas **nenhuma** tem senha → "Você ainda não é um cliente registrado. Verifique os dados informados!";
     - nos outros casos → "CPF ou senha incorretos."
  5. Achou: limpa as falhas, renova a sessão, grava `portal_cliente_id = pessoa.id` e abre `ProcessosFormView`.
- **Fonte:** `app/control/Home.php:17-88`.

**RN-POR-005 — Limite de senhas erradas no portal**
- **Regra:** o limite é **por CPF/CNPJ**, não por IP: todos do escritório saem pelo mesmo IP.
  - Com **10** falhas nos últimos **900 s** (15 min), novas tentativas recebem "Muitas tentativas de acesso com senha incorreta. Aguarde 15 minutos e tente novamente." **antes** de conferir a senha.
  - A janela é deslizante: cada falha vale por 15 min.
  - Login certo zera as falhas. Usuário vazio nunca bloqueia nem registra.
  - As falhas ficam em `tmp/portal_login/sha1('portal'+usuario).json`.
- Casos do teste: 9 falhas ainda liberam; 10 bloqueiam; outro CPF não é afetado; limpar libera.
- **Fonte:** `app/service/PortalLoginLimite.php`; `tests/seguranca/PortalLoginLimiteTest.php`; commit `27aeafe`.
- **Novo sistema:** guarde as falhas em tabela ou Redis, não em arquivo.

**RN-POR-006 — O cliente só vê o que é dele**
- **Regra:** com `portal_cliente_id` na sessão, o cliente de **toda** tela do portal é o da sessão; o parâmetro da URL (`key`, `cliente_id`, `pessoa_id`) é ignorado.
  - Sem sessão de portal, o parâmetro vale só para a equipe logada. Para mais ninguém: cliente 0, nada aparece.
  - `ProcessosFormViewInterno` recusa processo em que o cliente logado não está vinculado.
  - Exibir um processo ao cliente depende de `exibir_cliente` do processo e dos ancestrais (módulo 04).
- **Fonte:** `app/service/ProcessoFamiliaService.php:215-237`; `ProcessosFormView.php:29-36`; `ProcessosFormViewInterno.php:50-80`; commit `c3e9231`.

**RN-POR-007 — Telas abertas ao cliente do portal**
- **Regra:** só `MeusDocumentoList`, `ProcessoViewHeaderList`, `ProcessosFormView`, `ProcessosFormViewInterno`, `ProcessoPublicacoesTimeLine` e os serviços de busca, autocompletar e upload. Qualquer outra → 401 "Permissão negada" com botão para o logout.
- **Fonte:** `AcessoPublicoService.php:15-16,28-31`; `engine.php:65-77`; teste `tests/seguranca/LimpezaMadBuilderTest.php` ("cliente do portal nao abre tela da equipe").

**RN-POR-008 — Download pelo cliente**
- **Regra:** o cliente do portal (sem login da equipe) só baixa arquivos que estão **dentro de `tmp/`**, onde são gerados os "Meus documentos".
- **Fonte:** `download.php:65-67`.

### 4.5 Acesso público e tokens (RN-PUB)

**RN-PUB-001 — Classes que todo mundo abre**
- **Regra:** `LoginForm`, `PublicView`, `Home` e `AgendamentoView`.
- **Fonte:** `AcessoPublicoService.php:13`.

**RN-PUB-002 — O que o anônimo vê ao entrar**
- **Regra:** `index.php` sem sessão: com `public_view=1`, carrega `public_entry` = `PublicView`, que redireciona para `LoginForm`.
- **Fonte:** `index.php:16-71`; `application.ini`.

**RN-PUB-003 — `public_classes` do ini não vale mais**
- **Regra:** a lista do ini é ignorada; o que abre sem login fica no código.
- **Fonte:** `application.ini` (comentário); `AcessoPublicoService.php:3-5`; commit `02f9aac`.

**RN-PUB-004 — Sem API REST**
- **Regra:** `MadRestServer.php` responde sempre 404.
- A classe `restservice` (`app/service/restservice.php`: CRUD de `Andamento`) e `SystemUserRestService`/`SystemUserGroupRestService` existem, mas **não há ponto de entrada** que as exponha. Nenhum acesso em produção desde dez/2025.
- `ApplicationAuthenticationRestService::getToken` gera um JWT HS256 com `{user, userid, username, usermail, purpose:'rest', expires: +3h}`, assinado com APPLICATION_NAME + seed. `fromToken` aceita só `purpose='rest'`, usuário ativo e login igual ao do token.
- **Fonte:** `MadRestServer.php:1-5`; `app/service/auth/ApplicationAuthenticationRestService.php`; `ApplicationAuthenticationService.php:139-182`; `tests/seguranca/TokenTest.php`.
- **Novo sistema:** **não** reimplementar a API REST, salvo pedido do negócio (dúvida D-03).

**RN-PUB-005 — Token do link de agendamento (formato v2)**
- **Regra:** `token = "v2-" + id + "-" + primeiros 32 hex de HMAC-SHA256("agendamento:" + id, chave)`, onde chave = APPLICATION_NAME + seed + "agendamento". A validação compara em tempo constante e devolve `agendamento_id`.
- O token **não expira**. A validade depende do estado e da data do agendamento (módulo 02).
- Exemplo: `getToken(123)` → `v2-123-<32 hex>`.
- **Fonte:** `app/service/AgendamentoService.php:12-53`; `tests/seguranca/TokenAgendamentoTest.php`.

**RN-PUB-006 — Token antigo (legado)**
- **Regra:** o token antigo era AES-128-CBC com chave fixa no código e passava por `unserialize`. Ele só é aceito se:
  - o id ≤ `system_preference.agendamento_token_legado_ate` (gravado na primeira validação como o maior id de agendamento existente naquele momento), **e**
  - `dt_inicial` do agendamento ≥ agora − 1 dia.
- **Fonte:** `AgendamentoService.php:27-36,337-361`.
- **Novo sistema:** aceite só o formato v2. Os links antigos já venceram, porque têm agendamento no passado. Confirmar na dúvida D-04.

### 4.6 Integrações por usuário (RN-INT)

**RN-INT-001 — APChat e APMail por usuário, com bloqueio explicado**
- **Regra:** os ícones do topo (balão do APChat, envelope do APMail) e os botões "Abrir no APChat/APMail" **só funcionam** se a integração está configurada, no ar, o token é aceito **e** o usuário está vinculado. Senão o ícone fica limpo (sem contador, lista nem link) e mostra o motivo.
- Rótulo do ícone bloqueado: "Fora de serviço" quando tudo está configurado mas não houve comunicação (situação `erro` ou `indisponivel`); "Indisponível" nos demais casos.
- Desligar os avisos só esconde o ícone; os botões do histórico continuam valendo.
- **Fonte:** `app/service/IntegracaoAcessoService.php:1-57,123-143`; teste `tests/apchat/IntegracaoAcessoTest.php`.

**RN-INT-002 — Motivos do APChat (texto exato)**
- `sem_integracao`: "A integração com o APChat não está configurada (Escritório › Configurações › APChat). Notificações e acessos bloqueados."
- `erro`: "O APChat não está respondendo. Notificações e acessos ficam bloqueados até a conexão voltar."
- `sem_ligacao`: "Seu usuário não está vinculado a um usuário do APChat (Administração › Usuários das integrações)."
- `sem_atendente`: "O usuário do APChat vinculado a você não existe mais no APChat (Administração › Usuários das integrações)."
- `sem_servidor`: o servidor da URL não tem banco cadastrado.
- `outra_empresa`: a URL ou o token do escritório são de outra empresa que não a do banco do APChat.
- `sem_conferencia`: as funções da Curciol no APChat precisam ser atualizadas.
- **APMail**: `sem_integracao`, `indisponivel`, `sem_email`, `nao_liberado`.
- **Fonte:** `IntegracaoAcessoService.php:13-28`.

**RN-INT-003 — Conferência de que a integração é da mesma empresa**
- **Regra:** o id da integração é o último segmento da URL e precisa ser um UUID (36 caracteres hex/hífen); senão, `outra_empresa`.
- O resultado da conferência fica em cache por **60 s**, por URL e banco, em arquivo no diretório temporário.
- **Fonte:** `IntegracaoAcessoService.php:59-110`.

**RN-INT-004 — Acessos do atendente (cache)**
- **Regra:** canais, filas, perfil e configurações do APChat ficam em cache por **300 s**.
- Com o APChat fora, vale o último valor conhecido; se nunca houve leitura, dá erro e nada é mostrado.
- Usuário sem atendente ligado, ou com atendente que não existe mais, **não vê nenhum ticket**.
- **Fonte:** `app/service/ApchatAcessoService.php:12-108`. A regra de visibilidade em si está no módulo 08.

### 4.7 Infraestrutura (RN-INF)

**RN-INF-001 — Produção ou homologação**
- **Regra:** só é produção quando o arquivo `app/config/ambiente.php` (um por servidor, fora do git) diz `'producao'`. Sem o arquivo, ou com outro valor, é teste.
- Em teste:
  - **nenhum WhatsApp**, nenhum e-mail do sistema e nenhuma sincronização de contatos com o APChat. Mensagem: "Ambiente de homologação: a Curciol não envia WhatsApp nem e-mails do sistema e não sincroniza contatos com o APChat. Só a produção envia.";
  - consultas que não alteram nada (rotas de consulta) continuam liberadas;
  - WhatsApp só para o número de teste ("Ambiente de homologação: o WhatsApp só sai para o número de teste %s.");
  - e-mail sai, mas nunca para um e-mail cadastrado na Curciol ("Ambiente de homologação: %s está cadastrado na Curciol e não recebe e-mail daqui. Use um e-mail de teste.").
- **Fonte:** `app/service/AmbienteService.php:1-133`; `tests/seguranca/HomologacaoSemSaidaTest.php`.

**RN-INF-002 — Valores digitados que entram em SQL montado à mão**
- `SqlSeguro::id`: valor não numérico vira 0; de array, vale o primeiro.
- `ids`: lista de inteiros "1,2,3"; vazia vira "0".
- `texto` e `data`: escape e validação.
- **Fonte:** `app/service/SqlSeguro.php`; teste `tests/seguranca/FiltrosSegurosTest.php` (ordem, coluna e operador fora da lista são recusados).
- **Novo sistema:** sempre consulta parametrizada; ordenação só por lista de colunas permitidas.

**RN-INF-003 — Busca textual padrão**
- **Regra:** os filtros de texto usam `unaccent(CAST(col AS TEXT)) ILIKE '%' || valor_sem_acento || '%'`.
- Ex.: buscar "joao" encontra "João".
- **Fonte:** `SystemUserList.php:323-338`; `TratamentosService::removerAcentos`.
- `FiltroTratamentoService::adicionarPorcentagemEntreLetras("abc")` → "a%b%c" (busca "espalhada"), usado em alguns filtros.

**RN-INF-004 a 007** estão em §5.2 (convenções de interface).

**RN-INF-008 — Download de arquivos (`download.php`)**
- **Regra:** é preciso estar logado como equipe **ou** como cliente do portal; senão, "Sessão expirada ou acesso não permitido.".
- O caminho do parâmetro `file` é relativo à raiz do sistema, normalizado NFC/NFD e passado por `realpath`. Ele precisa ficar dentro da raiz ("Acesso não permitido.").
- Nunca serve `.git`, `.claude`, `app/config`, `app/database`, `app/control`, `app/model`, `app/service`, `lib`, `vendor`, `tests` ou `docs`.
- O cliente do portal só baixa de `tmp/`.
- Extensões permitidas: txt, html, csv, pdf, rtf, doc(x), xls(x), ppt(x), odt, ods, jpeg, jpg, png, gif, svg, xml, zip, rar, bz, bz2, tar, mp4. Outras → "Tipo de arquivo não permitido.".
- html, svg e xml saem como **anexo**, com `Content-Security-Policy: sandbox`; o resto sai inline. Sempre `X-Content-Type-Options: nosniff`.
- O nome do arquivo baixado pode vir de `basename`.
- **Fonte:** `download.php:1-126`; commit `3811d42`.

**RN-INF-009 — Pastas públicas e protegidas**
- `.htaccess` da raiz: 404 para `.git`, `.github`, `.claude`, `.superpowers`, `tests`, `docs`, `vendor`, `composer.*`, `log_whatsapp.txt`, `*.md`, `*.sql` e `*.log`.
- `tmp/`, `files/`, `app/config`, `app/model`, `app/control` etc. ficam atrás de Basic Auth, o que na prática bloqueia o acesso direto.
- `assinaturas/` é pública **só** para arquivos `^[0-9a-f]{40}\.(png|jpe?g|gif)$`, sem listagem e sem PHP. Os e-mails apontam para essas imagens; elas nunca são sobrescritas nem apagadas.
- **Fonte:** `.htaccess:1-7`; `tmp/.htaccess`; `files/.htaccess`; `assinaturas/.htaccess`.

**RN-INF-010 — Aviso de tarefa agendada**
- **Regra:** `LogCrontab::registrarLog(classe, metodo, status, mensagem, obs, unit=1)` grava em `log_crontab` e **sempre** manda um WhatsApp para um número fixo de monitoramento: "Curciol: Verificar execução de crontab." se status = 1, "Curciol: Crontab concluído" se status = 0.
- O envio usa `APIPublicacaoController::enviarAppChat`, com URL, token e número **fixos no código**.
- **Fonte:** `app/model/LogCrontab.php:56-72`; `app/control/processos/APIPublicacaoController.php:7-35`.
- **Novo sistema:** configuração por ambiente e respeito a RN-INF-001. Hoje esse aviso **não passa** pelo AmbienteService.

**RN-INF-011 — CLI (`cmd.php`)**
- **Regra:** só roda em `PHP_SAPI = cli` (senão "Access denied"). O primeiro argumento é uma query string (`class=X&method=Y`), que executa `X::Y($_REQUEST)`.
- **Fonte:** `cmd.php`.

**RN-INF-012 — Formato da sessão**
- Nome da sessão: `PHPSESSID_<application>`; fuso `America/Sao_Paulo`; locale pt-BR.
- Os erros do PHP vão para `tmp/php_errors.log`.
- **Fonte:** `init.php:12,25,42`.

**RN-INF-013 — Usuário on-line**
- **Regra:** está on-line quem tem o **último** login, nos últimos 30 dias, com `logout_time` vazio **e** `login_time ≥ agora − 12 h`.
- "Último acesso" = `login_time` do último login.
- **Fonte:** `app/service/UsuarioOnlineService.php:8-47`.

---

## 5. Fluxos de trabalho e máquinas de estado

### 5.1 Requisição (`engine.php`)
```mermaid
flowchart TD
  R[Requisição class/method] --> I{Instalador?}
  I -- sim --> 404
  I -- não --> L{Sessão logged?}
  L -- sim --> O{POST com Origin de outro host?}
  O -- sim --> 403
  O -- não --> P{class em programs ∪ padrão ∪ logadoPode?}
  P -- sim --> F{curciol_limpar_filtros e não é reload de aba?} --> X[Executa]
  P -- não --> 401a[401 Permissão negada]
  L -- não --> A{anonimoPode class, portalLogado}
  A -- sim --> X
  A -- não --> 401b[401 + logout]
```
`index.php` monta o layout e chama `loadPage`. A execução real passa por `engine.php`, com as mesmas regras (`index.php:16-55`).

### 5.2 Convenções de interface (preservar no sistema todo)

**RN-INF-004 — Filtros que se somam e persistem**
- As listas têm até 3 fontes de filtro: o formulário da cortina (botão Filtros), o cabeçalho das colunas e os botões rápidos (ex.: Vencidas, A vencer).
- Uma busca parte dos filtros já aplicados, guardados na sessão em `<Classe>_filter_data`, e troca só os campos do formulário que a disparou. Campo esvaziado deixa de filtrar.
- Botões rápidos alternam: um de cada vez (`FiltroLista::alternar`).
- "Limpar filtros" limpa tudo, inclusive o cabeçalho.
- Os filtros **continuam valendo** ao voltar para a lista.
- Uma aba aberta de novo pelo menu começa **sem filtros** (`curciol_limpar_filtros`). Restaurar as abas guardadas mantém os filtros.
- **Fonte:** `app/service/FiltroLista.php:1-90`; `engine.php:56-60`; commit `1cb09b3`.

**RN-INF-005 — Enter aplica o filtro**
- No popover da coluna, Enter = Aplicar; no formulário da cortina, Enter = Buscar; na linha de cabeçalho, Enter dispara a busca.
- Escolher uma sugestão no autocomplete já aplica o filtro.
- **Fonte:** `app/lib/include/curciol-filtros.js:1-10`.

**RN-INF-006 — Cortina lateral**
- Formulários e detalhes abrem numa cortina à direita (`adianti_right_panel`), sem trocar a tela de baixo.
- Ao abrir a cortina, as janelas modais saem de cena e voltam quando a última cortina fecha.
- Depois de uma ação na cortina, ela reabre no registro afetado. A lista de baixo fica marcada como desatualizada e se atualiza, **mantendo os filtros**, quando a última cortina fecha.
- Helpers: `abrirConta`, `voltarParaLista`, `continuarNoRegistro`, `voltarParaAgendamento`, `fecharCortinaEAtualizar`.
- **Fonte:** `app/service/Navegacao.php:1-110`; `app/lib/include/curciol-cortina.js`.

**RN-INF-007 — Breadcrumb navegável**
- Item com o mesmo nome de um item do menu leva a ele.
- O item da própria página, quando ela é uma lista, recarrega a lista mantendo os filtros.
- Nome de módulo sem tela própria vira texto simples.
- **Fonte:** `app/lib/include/curciol-navegacao.js:1-7`.

**Abas**
- `use_tabs=1` (cada tela abre numa aba) e `store_tabs=0` (as abas não são guardadas entre logins).
- O login limpa as abas (`__adianti_clear_tabs()`, `LoginForm.php:269`).
- Fonte: `application.ini`.

**Preferências visuais**: zoom (%) e menu fixado, por usuário (§2.7).

**Topo**
- Balão do APChat, envelope do APMail e sino de notificações vêm num pedido único a cada 10 s, só com a aba visível. Ao voltar para a aba, atualizam na hora.
- Fonte: commit `7e0ab6c`. Detalhe nos módulos 08 e 09.

**Mensagens**
- Sucesso: diálogo info "Registro salvo".
- Exclusão: pergunta "Deseja realmente excluir?" e depois "Registro excluído".
- Erro: diálogo de erro com o texto da exceção.
- Padrão Adianti (`TMessage`, `TQuestion`). Preservar o comportamento: confirmar antes de excluir.

**Máscaras padrão**

| Dado | Exibição / entrada | Banco | Fonte |
|---|---|---|---|
| Data | `dd/mm/yyyy` (162 campos) | `yyyy-mm-dd` | `grep setMask app/control` |
| Data e hora | `dd/mm/yyyy hh:ii` (147) | `yyyy-mm-dd hh:ii` | idem |
| Hora | `99:99` | | |
| CEP | `99999-999` | só números (desde `2026-10-23-cpf-cnpj-so-numeros.sql`) | |
| CPF | `999.999.999-99` | só números | |
| CNPJ | `##.###.###/####-##` | só números | |
| RG | `##.###.###-A` | | |
| Moeda / decimal | TNumeric 2 casas, decimal `,`, milhar `.` (ex.: 1.234,56) | numeric | `new TNumeric(…,'2', ',', '.')` |
| Telefone | normalizado para dígitos com DDI (módulo 01 / 08: `APChatContactService::normalizarTelefone`) | | |

---

## 6. Integrações e processos automáticos

### 6.1 Inventário de tarefas agendadas (cron do usuário `www` no servidor; **o crontab não está no repositório**)

| # | Comando `cmd.php` | Frequência | Função | Fonte |
|---|---|---|---|---|
| 1 | `class=ApchatFilaService&method=processar` | `*/5 * * * *` (produção e homologação) | Reenvia ao APChat os contatos que falharam (fila `apchat_fila`). Até 200 por rodada. Novas tentativas em 5, 10, 20, 40 min e depois de hora em hora. Os dados são lidos na hora. | `app/service/ApchatFilaService.php:1-16`; `docs/producao-2026-11-06/PROMPT-publicacao-producao.md:54` |
| 2 | `class=ApchatRespostaService&method=vigiar` | `* * * * *` (cada execução fica 55 s olhando a cada 5 s) | Lê as respostas do cliente à confirmação do agendamento por WhatsApp (confirma ou cancela) **e** envia os lembretes agendados que venceram (`MensagemAgendadaService`, até 5 tentativas, 1 por minuto). | `ApchatRespostaService.php:1-32`; `MensagemAgendadaService.php:1-12` |
| 3 | `class=ApmailSincronizacaoService&method=processar` | `*/5 * * * *` (homologação instalada; produção no roteiro) | Importa as conversas do APMail para o histórico do cliente. Até 20 páginas por rodada, trava de arquivo, reconciliação diária. | `ApmailSincronizacaoService.php:1-21`; `docs/producao-proxima/ROTEIRO-PRODUCAO.md:198` |
| 4 | `APIPublicacaoController::sincronizarHoje` e `::sincronizarSeteDias` | **não documentada** (dúvida D-05) | Busca as publicações (intimações da AASP) do dia ou dos últimos 7 dias. **Antes, apaga toda a `system_sql_log`.** Grava `log_crontab` e manda o WhatsApp de aviso. | `app/control/processos/APIPublicacaoController.php:37-77,314-318` |

- Logs no servidor: `/tmp/apchat-fila-producao.log`, `/tmp/apchat-resposta-producao.log`, `/tmp/apmail-sinc-*.log` (`docs/seguranca-2026-11-11/PROMPT-ATUALIZACAO-SERVIDOR.md:72`).
- `LogCrontab` só é gravado pela busca de publicações; as tarefas 1 a 3 não gravam lá.
- Os detalhes das tarefas 1 a 4 ficam nos módulos 08, 09, 02 e 04.

### 6.2 Armazenamento de arquivos
| Pasta | Conteúdo | Acesso web |
|---|---|---|
| `files/documents/` | documentos do framework e anexos | bloqueado (Basic Auth); só via `download.php` |
| `tmp/` | PDFs e documentos gerados (inclusive os "Meus documentos" do portal), `tmp/portal_login/*.json` (RN-POR-005), `php_errors.log` | bloqueado; download só de `tmp/` para o portal |
| `app/output/` | saídas de relatório | via `download.php` (equipe) |
| `assinaturas/` | imagens das assinaturas de e-mail (`sha1.png/jpg/gif`) | **pública** por nome (RN-INF-009) |
| diretório temporário do SO | caches do APChat (`curciol-apchat-acesso-*`, `curciol-apchat-empresa-*`) | — |

### 6.3 Autenticações externas existentes no código
- **LDAP** (`LdapAuthenticationService`): só seria usado com `[permission] auth_service`, que **não está configurado**. Não reimplementar.
- **reCAPTCHA**: desligado por preferência.
- **Firebase** (monitor on-line do Mad Builder): nunca configurado; trocado pelo log de acesso.
- `[builder] services_url`: só a consulta de CNPJ (`BuilderCNPJService`) ainda usa o servidor do Mad Builder.

---

## 7. Permissões, visibilidade e multi-escritório
- **Equipe**: grupos e permissões diretas (§4.2, §4.3). A proteção do Admin é a RN-ACE-020.
- **Multi-escritório**: unidade = escritório. O usuário escolhe a unidade no login entre as suas (`system_user_unit`) e não troca sem sair. Os dados do negócio filtram por `escritorio.system_unit_id = userunitid` (agenda, templates, financeiro, dashboards). Ver módulos 02, 06 e 10. Hoje a produção parece ter uma unidade só: `default_units = 1`, `registrarLog(..., $unit = 1)`. Ver dúvida D-06.
- **Portal**: cliente = `pessoa` logada pelo CPF/CNPJ; vê só os processos e documentos dele (RN-POR-006 a 008).
- **Público**: login, landing e links do agendamento com token (RN-PUB).
- **Integrações**: o APChat e o APMail visíveis dependem do vínculo do usuário (RN-INT).
- **Segredos do escritório** (token do APChat/APMail): só o Admin vê os campos. O token salvo nunca vai para o navegador; aparece só a dica com o final (`app/control/configuracoes/EscritorioForm.php:297-388,606`; `tests/seguranca/IntegracoesSegurancaTest.php`).

---

## 8. Relatórios, exportações e documentos gerados
- `SystemUserList`: exporta CSV, XLS e PDF com as colunas da lista (`AdiantiStandardListExportTrait`).
- `LogCrontabHeaderList`: exporta CSV, XLS, PDF e XML.
- Logs de acesso e de alterações: listagens na tela.
- Os documentos do portal (Meus documentos) são gerados pelo módulo 05 e servidos por `download.php`.

---

## 9. Casos de borda e comportamentos não óbvios
1. **Permissão só muda no próximo login**: as permissões ficam na sessão (RN-ACE-007). O novo sistema deve reler a cada requisição, ou invalidar as sessões quando a permissão mudar.
2. **Clonar usuário duplica o login** (`SystemUsers::cloneUser`, `:8510-8540`): a cópia fica com o mesmo login e o mesmo hash de senha; `newFromLogin` usa `first()`. O novo sistema deve exigir um login novo ao clonar.
3. **Editar usuário apaga e recria todos os vínculos**: se a lista de programas não for enviada, as permissões diretas se perdem (`SystemUserForm.php:253-277`).
4. O vínculo com o APChat só é gravado se o APChat estava no ar ao **abrir** a tela (`apchat_disponivel`). Com o APChat fora, o vínculo atual é preservado.
5. **Portal: mais de uma pessoa com o mesmo CPF** (cadastro duplicado): o login usa a primeira por id **com aquela senha**. "Não é cliente registrado" só aparece quando nenhuma das duplicadas tem senha (`Home.php:48-66`).
6. Antes de 22/10/2026, erro de digitação no portal dizia "não é cliente registrado"; hoje só quando de fato não há senha (`Home.php:42-47`).
7. **O portal não tem logout próprio**: a sessão do cliente dura o mesmo que a sessão PHP. Uma sessão de equipe com `portal_cliente_id` também presente fica presa ao cliente do portal (`ProcessoFamiliaService::clienteDaRequisicao` dá prioridade ao portal).
8. Um usuário da equipe logado abre as telas do portal e as DENTRO_DE_OUTRAS **sem permissão de grupo** (RN-ACE-022).
9. **O login exige unidade**: usuário sem nenhuma `system_user_unit` não consegue entrar ("O campo Unidade é obrigatório").
10. A sincronização de publicações **apaga o log SQL inteiro** a cada execução (`APIPublicacaoController.php:73-77`).
11. O WhatsApp do `registrarLog` sai **inclusive na homologação** (não passa pelo AmbienteService), para um número fixo.
12. Telas removidas na limpeza do Mad Builder (09/11/2026): 58 controllers saíram de `system_program`, e uma tela inicial que apontava para elas ficou vazia (`2026-11-09-limpeza-madbuilder-permissoes.sql:12-28`). Entre elas: cadastro de programas, painel SQL, navegador de banco, phpinfo, documentos e mensagens internas, 2FA, auto-cadastro e redefinição de senha. Na homologação, os programas passaram de 340 para 310.
13. O link de agendamento v2 não expira por tempo (RN-PUB-005).
14. `public.php` (página pública antiga) ainda existe. Ele lê `$ini['permission']['public_classes']`, que não está mais no ini, e chama `loadPage($class)` sem conferir. A execução real vai para `engine.php`, que confere. Morto, mas exposto (V-09).

---

## 10. Vulnerabilidades e riscos de segurança

| Sev. | Descrição | Arquivo:linha | Recomendação |
|---|---|---|---|
| **Crítica** | **V-01** Senha do portal em **texto puro** (`pessoa.senha`), comparada direto no SQL. Um vazamento do banco ou do Metabase expõe as senhas de todos os clientes. | `Home.php:34-37`; `PessoaLoginService.php:43-50` | Hash (argon2/bcrypt). Enviar ao cliente um **link de primeiro acesso ou de redefinição** com token de uso único, em vez da senha. Ver D-07. |
| **Crítica** | **V-02** Segredos no código e no repositório: `seed` do `application.ini` (assina o JWT e o token do agendamento), chave AES fixa do token legado, token e URL do APChat com número fixo, chave da API AASP. | `app/config/application.ini [general] seed`; `AgendamentoService.php:4`; `APIPublicacaoController.php:9-27`; `LogCrontabHeaderList.php:524` | Variáveis de ambiente / gerenciador de segredos. **Trocar todos** (seed, token do APChat, chave AASP) na migração. |
| **Alta** | **V-03** `SystemGroupForm` não tem a trava do Admin: quem abre a tela de grupos pode se pôr no grupo Admin pela lista de usuários, ou dar a si mesmo qualquer tela. `SystemUserForm` deixa um não Admin dar a si mesmo **permissões diretas** de qualquer programa (inclusive `SystemGroupForm`). | `SystemGroupForm.php:163-200`; `SystemUserForm.php:271-277` | Só o Admin gerencia grupos e permissões. Um usuário não edita as próprias permissões. Auditar as mudanças de permissão. |
| **Alta** | **V-04** Login sem limite de tentativas (só `sleep(2)`), sem 2FA e sem CAPTCHA (desligado). | `LoginForm.php:336-343` | Limite por login e IP, bloqueio progressivo, 2FA opcional para Admin. |
| **Alta** | **V-05** `LogCrontabHeaderList::API` faz um GET para a AASP com a chave na URL e imprime a resposta para quem tem a tela. | `LogCrontabHeaderList.php:520-541` | Remover. |
| Média | **V-06** O cliente do portal baixa **qualquer arquivo de `tmp/`** se souber o nome (documentos de outro cliente, `tmp/portal_login/*.json`). A equipe baixa qualquer arquivo de `files/` e `app/output`. | `download.php:65-67` | Download por id de documento com dono conferido (cliente/atendimento) e URL assinada de vida curta. |
| Média | **V-07** O login da equipe revela se o usuário existe ou está inativo ("Usuário não encontrado" ≠ "Usuário ou senha inválidos"). O portal revela que o CPF existe ("ainda não é um cliente registrado"). | `SystemUsers.php:8307-8323`; `Home.php:61-64` | Mensagem genérica. |
| Média | **V-08** Proteção CSRF só pelo cabeçalho Origin (sem Origin passa); GET também altera estado. | `engine.php:32-46` | Token CSRF + SameSite + mudanças só por POST. |
| Média | **V-09** `public.php` sem uso e `restservice`/`SystemUser*RestService` (CRUD genérico) no código; se uma rota REST for religada, expõe os usuários. | `public.php`; `app/service/restservice.php`; `app/service/rest/*` | Não migrar. |
| Média | **V-10** Login e e-mail sem UNIQUE no banco; clonar duplica o login; a edição não confere duplicidade. | schema `system_users`; `SystemUsers.php:8510` | UNIQUE + validação. |
| Média | **V-11** O perfil troca a senha sem pedir a atual; não há política mínima de senha (a senha forte depende de preferência). | `SystemProfileForm.php:104-135` | Exigir a senha atual e uma política mínima. |
| Baixa | **V-12** Tabelas de vínculo sem FK nem UNIQUE (`system_user_group` etc.); ids por max+1 sujeitos a corrida. | schema `:3468-3509` | FK, UNIQUE composto, identity. |
| Baixa | **V-13** O token v2 do agendamento não expira e usa só 128 bits do HMAC. | `AgendamentoService.php:43-53` | Expiração ligada à data do agendamento; uso único quando fizer sentido. |
| Baixa | **V-14** Personificação sem "voltar" e sem aviso visual na tela de que a sessão está personificada. | `SystemUserList.php:543` | Banner de personificação + botão de encerrar, com log. |
| Info | Infraestrutura (11/11/2026): Metabase aberto à internet, PostgreSQL sem SSL na rede, aaPanel sem 2FA, banco do APChat oficial acessado sem criptografia. | `docs/seguranca-2026-11-11/PLANO-SEGURANCA-SERVIDORES.md` | No novo sistema: banco só em rede privada, TLS nas conexões, segredos fora do disco do app. |

---

## 11. Performance e melhorias sugeridas
- **`getPrograms` / `getProgramsActions`**: N+1 (para cada grupo, carrega cada `SystemProgram` por id, `SystemGroup.php:39-62`). Feito só no login, mas a troca no novo sistema é uma query com JOIN.
- **`getInGroups`** carrega todos os usuários e confere grupo a grupo (`SystemUsers.php:8487-8505`). Use JOIN.
- Os caches do APChat e o limite do portal ficam em **arquivos** no diretório temporário. Em vários servidores ou contêineres, use Redis ou tabela.
- A permissão é por nome de classe PHP. No novo sistema, use **códigos de permissão estáveis** (ex.: `financeiro.contas.ver`) e um mapa "controller antigo → permissão nova" para importar `system_group_program`.
- Centralizar a regra "logado pode": hoje está em `engine.php`, `index.php`, `SystemPermission` e `AcessoPublicoService`.
- Apagar `system_sql_log` na sincronização é um paliativo para o crescimento do log. Use retenção por data.
- Modelo `SystemUsers` com 8.000 linhas geradas: não reproduzir.
- UX: escolha da unidade só quando o usuário tem mais de uma; botão "trocar unidade"; aviso de personificação.

---

## 12. Dúvidas abertas para o negócio

**D-01 — Matriz real de grupos e telas.**
- Contexto: o repositório só fixa Admin (id 1), Financeiro, Financeiro do agendamento, Agendamentos, Configurações e Básico. Os grupos e as permissões dos advogados/profissionais e da recepção estão só no banco.
- Hoje: a permissão é a união de grupos e permissões diretas.
- Opções: (a) importar a matriz do banco como está; (b) redesenhar os perfis (Administrador, Sócio, Advogado, Financeiro, Recepção/Agenda, Configurações).
- Muda: o seed de permissões e as telas de cada perfil.

**D-02 — Ações finas por tela.**
- Contexto: existe permissão por ação dentro da tela (`system_group_program.actions`), mas quase não é usada.
- Opções: (a) só ver/abrir a tela; (b) ver, criar, editar e excluir por tela.
- Muda: o modelo de permissão e os botões escondidos.

**D-03 — API REST / app móvel.**
- Contexto: a API está desativada desde 22/10/2026 e sem uso desde dez/2025.
- Pergunta: algum sistema externo (Metabase, CRM, integradores) precisa de API na Curciol nova?
- Muda: se é preciso autenticação por token e endpoints.

**D-04 — Links antigos de agendamento.**
- Contexto: o formato legado ainda é aceito para agendamentos até um id e com data ≥ ontem.
- Pergunta: pode ser descartado na migração? Os agendamentos futuros já usam v2?
- Muda: se é preciso implementar a decodificação AES legada.

**D-05 — Frequência e horário da busca de publicações.**
- Contexto: `sincronizarHoje` e `sincronizarSeteDias` são chamadas por cron, mas o crontab não está no repositório.
- Pergunta: quais horários? Os 7 dias rodam quando (diário de madrugada?)? O aviso por WhatsApp a cada execução deve continuar, e para quem?
- Muda: o agendador do novo sistema e o destino dos alertas.

**D-06 — Mais de um escritório (unidade).**
- Contexto: `multiunit=1` e o login exige unidade, mas tudo indica uma unidade só.
- Opções: (a) multi-escritório real, com dados isolados por escritório; (b) um escritório só, sem escolha de unidade.
- Muda: a coluna `escritorio_id` em todas as consultas, a tela de login e a troca de unidade.

**D-07 — Senha do portal enviada ao cliente.**
- Contexto: hoje a senha é gerada, guardada em texto puro e enviada por WhatsApp ou e-mail (o escritório precisa poder reenviá-la).
- Opções: (a) hash + link de definição/redefinição de senha; (b) manter a senha recuperável (cifrada, não em texto puro); (c) login por código enviado no WhatsApp.
- Muda: o cadastro de pessoa, os templates de mensagem e a tela de login do portal.

**D-08 — "Esqueci a senha" e auto-cadastro.**
- Contexto: hoje estão desligados para a equipe e para o portal.
- Pergunta: o novo sistema deve oferecer recuperação de senha (equipe e/ou portal)?
- Muda: fluxos de e-mail/WhatsApp e tokens de redefinição.

**D-09 — Sócios fora do grupo Admin.**
- Contexto: os sócios recebem só logs e monitor por permissão direta.
- Pergunta: eles devem ser um perfil "Sócio" formal (com quais telas além dos logs)? Podem alterar contas de Admin?
- Muda: a regra ContaAdmin e o seed de perfis.

---

## 13. Inventário de arquivos analisados
- **Raiz**: `index.php`, `engine.php`, `init.php`, `cmd.php`, `download.php`, `public.php`, `MadRestServer.php`, `.htaccess`, `menu.xml`, `menu-public.xml`, `menu-navbar-dropdown.xml`, `tmp/.htaccess`, `files/.htaccess`, `files/documents/.htaccess`, `assinaturas/.htaccess`, `app/config/application.ini` (sem copiar valores sensíveis).
- **Controls**: `app/control/admin/LoginForm.php`, `SystemUserForm.php`, `SystemUserList.php`, `SystemGroupForm.php` (onSave), `SystemProfileForm.php`, `SystemUserMonitorHeaderList.php` (colunas), `app/control/log/SystemChangeLogView.php`, `SystemAccessLogList.php` (colunas), `app/control/public/PublicView.php`, `app/control/Home.php`, `app/control/basico/ProcessosFormView.php`, `ProcessosFormViewInterno.php`, `ProcessoViewHeaderList.php`, `app/control/pessoas/MeusDocumentoList.php`, `app/control/processos/ProcessoPublicacoesTimeLine.php`, `app/control/configuracoes/LogCrontabHeaderList.php`, `app/control/processos/APIPublicacaoController.php` (trechos de cron e aviso).
- **Models**: `app/model/admin/*` (SystemUsers, SystemGroup, SystemGroupProgram, SystemPermission, SystemPreference, SystemProgram, SystemUnit, SystemUserGroup…), `app/model/LogCrontab.php`, `app/model/Escritorio.php` (campos, findByUnitId).
- **Services**: `app/service/auth/*`, `app/service/rest/*`, `app/service/restservice.php`, `AcessoPublicoService`, `PessoaLoginService`, `PortalLoginLimite`, `ContaAdmin`, `IntegracaoAcessoService`, `ApchatAcessoService`, `AmbienteService`, `Navegacao`, `UsuarioOnlineService`, `SqlSeguro`, `FiltroTratamentoService`, `FiltroLista`, `ContaListaColunas` (cabeçalho), `ProcessoFamiliaService::clienteDaRequisicao`, `AgendamentoService` (token), cabeçalhos de `ApchatFilaService`, `ApchatRespostaService`, `ApmailSincronizacaoService`, `MensagemAgendadaService`.
- **JS**: `app/lib/include/curciol-navegacao.js`, `curciol-filtros.js`, `curciol-cortina.js` (cabeçalhos).
- **Migrações**: `2026-10-17-usuario-igual-cpf.sql`, `2026-10-20-grupos-profissional-parceiro-fornecedor.sql`, `2026-10-30-grupo-financeiro-agendamento.sql`, `2026-11-06-apchat-sem-vinculo-permissoes.sql`, `2026-11-06-log-operacional-sequencias.sql`, `2026-11-09-limpeza-madbuilder-permissoes.sql`, `2026-11-10-apchat-ticket-permissao.sql`, `2026-11-10-apchat-usuario.sql`, `2026-11-16-apchat-usuario-servidor.sql`, trechos de `2026-10-09-apchat-contatos.sql`, `2026-10-13-levantamento-financeiro.sql`, `2026-10-15-repasse-colaborador.sql`, `2026-10-29-agendamento-financeiro.sql`, `2026-11-03-apchat-fila-sem-vinculo.sql`, `2026-11-10-apmail.sql`, `2026-11-12-apmail-historico.sql`.
- **Esquema**: `docs/banco/curciol-schema.sql` (system_*, preferencia_sistema, log_crontab, apchat_usuario, apmail_usuario, pessoa.usuario/senha), `docs/banco/curciol_log-schema.sql`.
- **Docs**: `docs/seguranca-2026-11-11/PLANO-SEGURANCA-SERVIDORES.md`, `PROMPT-ATUALIZACAO-SERVIDOR.md`, `docs/revisao-2026-11-06/relatorio-COD.md` (trechos), `docs/producao-proxima/ROTEIRO-PRODUCAO.md` (trechos), `docs/producao-2026-11-06/PROMPT-publicacao-producao.md` (cron), `docs/continuar-2026-11-10/RELATORIO-CONTINUIDADE.md` (trechos).
- **Testes** (nomes dos casos): `tests/seguranca/TokenTest.php`, `TokenAgendamentoTest.php`, `ContaAdminTest.php`, `PortalLoginLimiteTest.php`, `SenhaAleatoriaTest.php`, `LimpezaMadBuilderTest.php`, `IntegracoesSegurancaTest.php`, `HomologacaoSemSaidaTest.php`, `FiltrosSegurosTest.php`, `tests/pessoas/LogOperacaoTest.php`, `tests/apchat/IntegracaoAcessoTest.php`.
- **Git**: `git log` de `AcessoPublicoService.php`, `ContaAdmin.php`, `PortalLoginLimite.php`, `engine.php`, `download.php` (commits `02f9aac`, `11c129d`, `c3e9231`, `27aeafe`, `87ddc98`, `3811d42`, `ab7b8ca`, `1cb09b3`, `7e0ab6c`).
- **Não lidos por completo** (por economia): `docs/superpowers/plans/2026-11-09-limpeza-madbuilder.md` e `2026-11-06-correcao-pre-producao.md`, `SystemUnitList/Form`, `SystemGroupList`, `PortalAndamentoApchatTest.php`, `AgendamentoListasFiltrosTest.php`. As regras deles foram cobertas pelas migrações, pelos commits e pelos testes citados.
