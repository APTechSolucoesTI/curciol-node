# Módulo: 09 — E-mail (envio SMTP, assinatura, anexos, templates de e-mail) e APMail (integração com a plataforma de e-mail da APTech)

> Fonte: `E:\Projetos\Curciol` (branch main = produção, commit cb1ef83). Toda afirmação cita a fonte como `caminho/arquivo.php:linha` ou `commit <hash>`.
> Nunca copie senhas, tokens, chaves ou dados pessoais reais para este documento. Os exemplos abaixo são fictícios.
> Esquema real do banco conferido em `E:\Projetos\Curciol Node\docs\banco\curciol-schema.sql`.

Siglas das regras: **RN-EML** (envio de e-mail, montagem, assinatura, anexos, templates de e-mail) e **RN-APM** (APMail).

---

## 1. Visão geral

### 1.1 Propósito
O módulo tem duas partes independentes:

**A) E-mail que a Curciol envia (SMTP próprio do escritório).**
- O escritório cadastra **um único SMTP** (tabela `email_config`, 1 por escritório). Todos os e-mails saem por ele, nunca por conta do usuário (`app/service/MensagemService.php:535-591`).
- E-mails enviados hoje:
  1. E-mail ao cliente pela tela do agendamento (`EnviarMensagemForm`), na hora ou agendado como lembrete (cron).
  2. E-mail de teste do SMTP (Escritório › E-mail › Testar).
  3. `MensagemService::enviarEmailCredenciais`: **código morto**, nenhum chamador (`app/service/MensagemService.php:5-41`; grep sem resultado).
- O corpo é HTML montado pela Curciol: texto do template com as variáveis trocadas, **botões de confirmar/cancelar** (só no template de confirmação por e-mail), **assinatura hospedada** pela própria Curciol (imagem pública em `assinaturas/`) e **anexos** (arquivos em `files/email/anexos/`).

**B) APMail (plataforma de atendimento de e-mails da APTech, `https://app.apmail.com.br`).** A Curciol só **lê** a API, nunca escreve nem marca nada como lido:
1. **Envelope no topo**: contador de conversas pendentes e lista das caixas do usuário. Atualiza a cada 10 s (`app/control/MailList.class.php`, `app/service/ApmailEnvelopeService.php`).
2. **Histórico do cliente**: as conversas de e-mail do cliente aparecem na aba Atendimentos (lista e linha do tempo) e abrem numa cortina (`ApmailConversaView`). Os dados vêm de uma **sincronização por cron a cada 5 min** (`ApmailSincronizacaoService`).
3. **Links "só pelo app"**: o clique abre `web+apmail://...`, que o sistema operacional entrega ao app (PWA) instalado do APMail. Sem o app, nada abre (`app/lib/util/LinkApp.php`).
4. **Usuários das integrações**: vincula cada usuário da Curciol ao seu e-mail no APMail (`ApchatUsuarioList`, parte APMail).

### 1.2 Atores
- **Usuário da equipe com acesso ao agendamento**: envia e-mail ao cliente.
- **Quem edita templates** (`TemplateEscritorioForm`): configura assunto, texto, botões, assinatura e anexos.
- **Quem edita o escritório** (`EscritorioForm`): SMTP e assinatura padrão. Só o grupo **Admin** (`system_group_id = 1`) muda URL/token do APMail e o usuário de integração (`app/control/configuracoes/EscritorioForm.php:386-440`).
- **Admin**: tela "Usuários das integrações" (`app/database/migrations/2026-11-10-apmail.sql:21-30`).
- **Quem abre o cadastro do cliente**: vê as conversas do APMail, mas só as das caixas a que tem acesso no APMail.
- **Cron/CLI**: sincronização do APMail e envio de lembretes agendados.

### 1.3 Menus e classes
| Funcionalidade | Classe | Onde aparece |
|---|---|---|
| Enviar e-mail do agendamento | `app/control/agendamentos/EnviarMensagemForm.php` (`tipo=EMAIL`) | Botão da tela do agendamento (ver 02-agenda) |
| Template de e-mail | `app/control/configuracoes/TemplateEscritorioForm.php` (compartilhado com o 08) | Configurações › Templates |
| SMTP, assinatura padrão, APMail | `app/control/configuracoes/EscritorioForm.php` | Configurações › Escritórios |
| Usuários das integrações (colunas APMail) | `app/control/configuracoes/ApchatUsuarioList.php` | Administração › Usuários das integrações |
| Envelope do topo | `app/control/MailList.class.php`, carregado por `TopoNotificacoes` | Topo (`#envelope_mail`, `app/templates/theme-builder/layout.html:59`) |
| Clique numa caixa do envelope | `app/control/TopoAbrir.php` (JSON) | Topo |
| Conversa de e-mail | `app/control/pessoas/ApmailConversaView.php` | Cliente › Atendimentos (lista e linha do tempo) |
| Histórico das mensagens enviadas (e-mail) | `Mensagem::get_template_formatado` (`app/model/Mensagem.php:158-168`) | Timeline de mensagens do agendamento |

---

## 2. Entidades e dados

Tipos conferidos no esquema de produção. "PK serial" = `integer` com sequence.

### 2.1 `email_config` (model `EmailConfig`, `app/model/EmailConfig.php`)
Configuração SMTP do escritório. Na prática é 1:1 com o escritório: `EscritorioForm::onSave` grava sempre a mesma linha (`EscritorioForm.php:620-626`). Não há UNIQUE em `escritorio_id`.
| Campo | Tipo | Obrig. | Default | Significado |
|---|---|---|---|---|
| id | integer PK serial | sim | | |
| escritorio_id | integer | sim | | Escritório dono |
| host | text | | | Servidor SMTP |
| port | text | | | Porta. **465 liga SSL implícito** (`app/lib/util/TMail.class.php:164-173`). Outras portas: sem `SMTPSecure` explícito (PHPMailer tenta STARTTLS automaticamente) |
| username / password | text | | | Credencial SMTP. **A senha fica em texto puro** |
| from_email / from_name | text | | | Remetente |
| smtp_auth | char(1) | | `'T::bpchar'` (sic) | 'T' = usa SMTP autenticado. Com qualquer outro valor o PHPMailer **não** liga SMTP e envia pela função `mail()` do PHP (`PHPMailerGatway.php:50-56`). O default do banco é um literal malformado (ver §9) |
| assinatura_id | integer FK → email_assinatura(id) | | null | Assinatura padrão do escritório |

O gateway exige `from_email`, `from_name`, `username`, `password`, `host` e `port` preenchidos. Sem algum deles: exceção "Preencha as configurções de e-mail da clínica" (sic) (`app/service/PHPMailerGatway.php:11-20`).

### 2.2 `email_assinatura` (model `EmailAssinatura`)
Registro **imutável**: nunca é alterado nem apagado. Cada upload cria um registro novo, e quem usa (escritório, template, mensagem, lembrete) aponta para ele (`app/database/migrations/2026-11-09-email-assinatura-anexos.sql:1-15`).
| Campo | Tipo | Obrig. | Default | Significado |
|---|---|---|---|---|
| id | serial PK | | | |
| nome_original | varchar(255) | sim | | Nome do arquivo enviado (cortado em 255) |
| tipo | varchar(10) | sim | CHECK IN ('IMAGEM','HTML') | |
| html | text | sim | | HTML pronto da assinatura, com `src` **relativos** (`assinaturas/<40hex>.png`) |
| criado_em | timestamp | sim | now() | |
| system_user_id | integer | | | Quem subiu |

### 2.3 `email_anexo` (model `EmailAnexo`)
Também é imutável. O arquivo fica em `files/email/anexos/<40 hex>/<nome seguro>` (`app/service/EmailAnexoService.php:5-15`).
| Campo | Tipo | Obrig. | Significado |
|---|---|---|---|
| id | serial PK | | |
| nome_original | varchar(255) | sim | Nome mostrado e usado no anexo do e-mail |
| caminho | varchar(500) | sim | Caminho relativo à raiz do sistema |
| tamanho | integer | sim | Bytes |
| criado_em | timestamp | sim, default now() | |
| system_user_id | integer | | |

### 2.4 Tabelas de ligação (N:N com `email_anexo`)
- `template_escritorio_anexo` (model `TemplateEscritorioAnexo`): `template_escritorio_id` (FK com ON DELETE CASCADE), `email_anexo_id` (FK), `ordem` int default 0. É a lista de anexos do template, em ordem.
- `mensagem_anexo` (model `MensagemAnexo`): `mensagem_id` (FK com CASCADE) e `email_anexo_id`. São os anexos que **saíram** num envio.
- `mensagem_agendada_anexo` (model `MensagemAgendadaAnexo`): `mensagem_agendada_id` (FK com CASCADE) e `email_anexo_id`. São os anexos congelados no lembrete agendado.
- Índices: a migração cria `template_escritorio_anexo_template_idx` e `mensagem_agendada_anexo_lembrete_idx`, mas **eles não aparecem no esquema de produção**. Só existe `mensagem_anexo_mensagem_idx` (ver §11).

### 2.5 Colunas de e-mail em tabelas de outros módulos
- `template_escritorio` (módulo 08; só os campos de e-mail aqui):
  - `assinatura_modo` varchar(10) NOT NULL, default 'PADRAO', CHECK IN ('PADRAO','OUTRA','NENHUMA');
  - `assinatura_id` FK → email_assinatura;
  - `botao_confirmar_texto` varchar(60), default 'Confirmar presença';
  - `botao_confirmar_cor` varchar(7), default '#2e7d32';
  - `botao_cancelar_texto` varchar(60), default 'Cancelar agendamento';
  - `botao_cancelar_cor` varchar(7), default '#c62828';
  - fonte: `2026-11-09-email-assinatura-anexos.sql:52-61`.
- `mensagem` (registro do envio): `tipo_mensagem` = 'EMAIL', `titulo` (assunto já com as variáveis trocadas), `template` (corpo **sem** a assinatura, com variáveis e botões já trocados), `destino` (e-mail em minúsculas), `assinatura_id` FK, `enviado_em`, `system_user_id`.
- `mensagem_agendada` (lembrete, ver módulo 02/08): `assinatura_id` FK, além de `tipo_mensagem`, `destino`, `titulo`, `texto`, `enviar_em`, `situacao`, `tentativas`, `motivo`, `processado_em` e `mensagem_id`.
- `escritorio`:
  - `url_sistema`: base pública das imagens da assinatura e dos links de confirmação;
  - `email`: variável `{{email_escritorio}}`;
  - `url_apmail` text;
  - `token_apmail` text, **em texto puro**;
  - `apmail_email_integracao` varchar(255);
  - `apmail_abrir_app` char(1) NOT NULL default 'N'. O código não lê mais esta coluna; ao salvar grava sempre 'S' (`EscritorioForm.php:428-430`, `LinkApp.php:6`).

### 2.6 `apmail_usuario` (model `ApmailUsuario`)
| Campo | Tipo | Significado |
|---|---|---|
| id | serial PK | |
| system_user_id | integer NOT NULL UNIQUE | Usuário da Curciol |
| email | text | E-mail do usuário no APMail. **Null = usa o e-mail do cadastro** (`system_users.email`). Se for igual ao do cadastro, grava null (`ApmailUsuarioService.php:41-44`) |
| avisos | char(1) NOT NULL default 'S', CHECK S/N | 'N' esconde o envelope do topo |
| situacao | char(1) | Resultado da última conferência: 'S' = reconhecido no APMail, 'N' = não reconhecido, null = não conferido |
| conferido_em | timestamp | |
| caixas | jsonb | Ids (uuid) das caixas que o usuário acessa no APMail. Cache de 60 s |
| caixas_em | timestamp | Quando `caixas` foi atualizado |
| atualizado_em | timestamp NOT NULL default now() | |

### 2.7 Histórico do APMail (`app/database/migrations/2026-11-12-apmail-historico.sql`)
- **`apmail_conversa`**: uma linha por conversa do APMail (`threadId`).

  | Campo | Tipo | Significado |
  |---|---|---|
  | id | serial | |
  | thread_id | uuid NOT NULL UNIQUE | |
  | assunto | text | |
  | caixa_id | uuid | |
  | caixa_nome / caixa_email | text | |
  | inicio_em / fim_em | timestamp | Primeiro e último `messageAt`, convertidos para America/Sao_Paulo |
  | responsavel_nome / responsavel_email | text | `assignedToUser` da última mensagem |
  | situacao | varchar(30) | `status` da última mensagem |
  | qtd_mensagens | int default 0 | |
  | atualizado_em | timestamp | |

- **`apmail_mensagem`**: um e-mail da conversa.

  | Campo | Tipo | Significado |
  |---|---|---|
  | id | serial | |
  | apmail_id | uuid NOT NULL UNIQUE | Id do e-mail no APMail |
  | conversa_id | FK com CASCADE | |
  | direcao | 'inbound' ou 'outbound' | |
  | assunto | text | |
  | de_nome / de_email | text | |
  | para / cc | jsonb default '[]' | `[{nome, email}]` |
  | mensagem_em | timestamp | |
  | enviado_por_nome / enviado_por_email | text | `sentByUser` |
  | corpo_html | text | `body.sanitizedHtml` ou, sem ele, `body.html` |
  | corpo_texto | text | `body.text` |
  | qtd_anexos | int | Só arquivos de verdade |
  | qtd_imagens_corpo | int | |
  | tem_convite | bool | |
  | importado_em | timestamp | |

  Índice: (conversa_id, mensagem_em).
- **`apmail_conversa_email`**: participantes da conversa (remetente, Para e Cc de todas as mensagens, em minúsculas), **sem os e-mails das caixas**. Colunas `conversa_id`, `email`, UNIQUE(conversa_id, email) e índice por `email`. É por esta tabela que a conversa se liga ao cliente.
- **`apmail_sincronizacao`**: estado da sincronização.
  - `chave` varchar(64) UNIQUE = sha1(token|email|all), ou sha1(token|email|all|reconciliacao) para a reconciliação;
  - `cursor`, `atualizado_em`, `ultima_rodada_em`;
  - `ultimo_erro` (cortado em 500 caracteres);
  - `concluida_em`.
- Não há soft delete. Nada é apagado: uma conversa que sumiu do APMail continua na Curciol.

### 2.8 Arquivos em disco
| Pasta | Conteúdo | Acesso web |
|---|---|---|
| `assinaturas/` | Imagens das assinaturas, `<40 hex>.(png\|jpg\|gif)`. **Nunca sobrescritas nem apagadas** | **Pública**. O `.htaccess` nega tudo e libera só `^[0-9a-f]{40}\.(png\|jpe?g\|gif)$`, com `nosniff`, sem listagem e sem PHP (`assinaturas/.htaccess`) |
| `files/email/anexos/<40hex>/<nome>` | Anexos | Bloqueada (`files/.htaccess`). Só via `download.php?file=...&basename=...` com sessão logada |
| `tmp/` | Uploads temporários do Adianti (`<uniqid 13 hex>_<nome>`) | |
| `sys_get_temp_dir()/curciol-apmail-*.json` | Cache do envelope e "pausa" da integração | |
| `sys_get_temp_dir()/curciol-apmail-sinc.lock` | Trava da sincronização | |

---

## 3. Telas e funcionalidades

### 3.1 `EnviarMensagemForm` (cortina 75%, `tipo=EMAIL`), parte de e-mail
Fonte: `app/control/agendamentos/EnviarMensagemForm.php`. O fluxo comum com o WhatsApp está no módulo 08; aqui ficam só as diferenças do e-mail.
- **Título**: "Enviar e-mail".
- **Contato** (`contato`, combo com select2): e-mails válidos do cliente, o contato principal primeiro, com o selo "principal" (`MensagemService::contatosParaEnvio`, `MensagemService.php:219-254`).
  - **Fora da produção**: aparece o campo `destino` ("Enviar para (e-mail de teste):", obrigatório) e o aviso "Ambiente de teste: a mensagem vai só para o e-mail digitado. O e-mail do cliente é bloqueado." (`:54-78`).
- **Template**: só os templates de e-mail habilitados, do escritório da unidade logada, da **categoria do estado** do agendamento (Agendado → Confirmação, Confirmado → Lembrete), excluindo a chave `EMAIL_CREDENCIAIS` (`MensagemService.php:88-166`).
- **Manual** (switch):
  - **Desligado**: mostra só a "Mensagem que será enviada:" (prévia pronta, `EnvioEmailService::previa(..., manual=false)`).
  - **Ligado**: aparecem:
    - **Assunto** (`titulo`, obrigatório);
    - **Mensagem** (editor HTML Summernote, `content_email`, altura 220);
    - painel de **variáveis** clicáveis, que inserem no cursor;
    - botões **Visualizar / Atualizar**;
    - **Assinatura**: combo `assinatura_modo` com as opções de `EnvioEmailService::opcoesAssinatura`:
      - `PADRAO` "Padrão do escritório";
      - `TEMPLATE` "Do template: <nome>", só se o template tem assinatura "Outra";
      - `ARQUIVO` "Outro arquivo (só neste envio)";
      - `NENHUMA` "Sem assinatura".
    - **Arquivo da assinatura** (TFile png/jpg/jpeg/gif/html/htm/zip), visível só com `ARQUIVO`;
    - **Anexos do template** (check group, todos marcados; desmarque para tirar) e o hidden `anexos_template_enviado=1`;
    - **Acrescentar anexos** (TMultiFile com as extensões de §4) (`:159-185`, `:207-216`).
- **Agendar envio** e **Enviar em** (dd/mm/aaaa hh:ii): só com o agendamento Confirmado. O valor sugerido é 1 dia antes do agendamento, se ainda estiver no futuro (`:187-203`, `:341-343`).
- **Troca de template** (`onChangeTemplate`): recarrega a prévia, o assunto, o texto, as opções de assinatura (modo inicial do template) e os anexos do template (todos marcados). "Nenhum" limpa e liga Manual (`:356-398`).
- **Visualizar** (`onVisualizar`): `EnvioEmailService::previa(..., manual=true, ...)`. Mostra o assunto e o corpo com as variáveis trocadas, os botões, a assinatura com endereço relativo e os anexos. Anexos novos aparecem tracejados com "(novo)". Uma assinatura de arquivo novo **não** aparece; vem o aviso "A assinatura do arquivo escolhido (X) entra no fim do e-mail ao enviar." (`EnvioEmailService.php:92-140`).
- **Enviar** (`onSend`, `:432-519`), passos:
  1. Valida o estado e o template (`exigirEnvioDoAgendamento`).
  2. Sem Manual: usa o título e o texto do template. Com Manual: usa o título e o texto digitados.
  3. Destino: na produção, o contato escolhido; fora dela, o digitado.
  4. Monta os botões no texto (`comBotoes`) e resolve assinatura e anexos (`EnvioEmailService::escolha`).
  5. Agenda (`MensagemAgendadaService::agendar`) ou envia (`MensagemService::enviarEmail`).
  6. Sucesso: toast "Mensagem enviada para <email>" ou "Lembrete agendado para dd/mm/aaaa hh:mm: <email>". A cortina fecha e a tela do agendamento recarrega.
  7. Erro: `TMessage` com o texto da exceção e rollback.

### 3.2 `TemplateEscritorioForm`, extras de e-mail (`montarExtrasDoEmail`, `:552-674`)
- O rótulo do título vira "Assunto do e-mail:". O assunto é **obrigatório** para e-mail: "O assunto do e-mail é obrigatório." (`:394-397`).
- **Botões do cliente**: os campos aparecem só se tipo=EMAIL, categoria=CONFIRMACAO **e** o texto tiver `{{botoes}}`, `{{link_confirmacao}}` ou `{{link_cancelamento}}`. O JS usa a regex `(?:\{\{\s*\$?|\{\$)(?:botoes|link_confirmacao|link_cancelamento)(?:\s*\}\}|\})`. Campos:
  - "Texto do botão que confirma:" (TEntry, max 60, default "Confirmar presença") e cor (TColor, default #2e7d32);
  - "Texto do botão que cancela:" (default "Cancelar agendamento") e cor (default #c62828).
- **Assinatura**: TRadioGroup "Padrão do escritório" / "Outra" / "Sem assinatura", default PADRAO. Com "Outra" aparece o arquivo (TFile png/jpg/jpeg/gif/html/htm/zip) e o texto "Atual: <b>nome</b>. Escolha outro arquivo só se quiser trocar." (`:676-695`).
- **Anexos**: "Anexos do template (desmarque para tirar)" (check group, hidden `anexos_manter_enviado=1`) e "Acrescentar anexos (PDF, Word, Excel, imagem, TXT ou ZIP; até 10 MB cada, 20 MB no total)" (TMultiFile).
- **Prévia** "Prévia do e-mail (como o cliente vê)": começa fechada. Botões "Mostrar prévia/Ocultar prévia" e "Atualizar prévia". Com a prévia aberta, ela é refeita 800 ms depois de qualquer digitação (POST `onPrevia`, que chama `TemplateEmailService::previa`).
  - As variáveis aparecem destacadas em amarelo (`#fff3cd`), sem valor.
  - Os botões aparecem com `href="#"`.
  - Avisos possíveis:
    - Confirmação sem botões: "Este template de confirmação não tem os botões: o cliente não consegue confirmar nem cancelar pelo e-mail. Escreva {{botoes}} onde os dois devem aparecer, ou {{link_confirmacao}} e {{link_cancelamento}} um por um."
    - "A assinatura nova aparece na prévia depois de salvar o template."
    - 'Escolha o arquivo da assinatura (opção "Outra").'
    - "O escritório ainda não tem assinatura: o e-mail sai sem. Configure em Escritório › Configurações › E-mail." (`TemplateEmailService.php:113-191`).
- Ao salvar, `TemplateEmailService::salvarExtras` (RN-EML-020..023). Detalhe do Adianti: um TCheckGroup todo desmarcado não posta nada; por isso o hidden `anexos_manter_enviado` faz `anexos_manter = []` (`:401-407`).

### 3.3 `EscritorioForm`, bloco "E-mail" (vermelho #F44336) e bloco "APMail"
- **E-mail**: Host, Autenticar SMTP (Sim=T / Não=N), Usuário, Senha (TPassword), E-mail origem, Nome origem, Porta, botão **Testar** (`:236-268`).
  - **Assinatura padrão dos e-mails**: TFile, com o texto "Imagem (PNG, JPG, GIF), HTML ou o ZIP da assinatura do Outlook. A Curciol hospeda as imagens.". Também tem o switch **Remover assinatura** e a prévia "Assinatura atual" (ou "O escritório ainda está sem assinatura: os e-mails saem sem.") (`:248-265`, `:696-703`).
- **Testar SMTP** (`onTestarEnvioEmail`, `:542-587`):
  - Sem `email_config_id`: "Salve as configurações de e-mail antes".
  - Abre o diálogo "Enviar teste" com o e-mail destino (pré-preenchido com `from_email`). Envia assunto "Teste", corpo "Teste" e toast "E-mail de teste enviado".
  - **Não exige Admin.**
- **Salvar** (`onSave`, `:589-671`): grava o escritório, depois `email_config` (mesma transação) e `salvarAssinatura`:
  - "Remover" → `assinatura_id = null`;
  - arquivo novo → nova `EmailAssinatura`;
  - nada → mantém.
  - Um erro na assinatura **desfaz o cadastro inteiro**.
- **APMail** (só aparece para o grupo Admin; `:296-323`):
  - "Endereço do APMail (vazio = https://app.apmail.com.br)";
  - "Token da API (Painel Administrativo › Integrações › Tokens de API)", TPassword. O token salvo **nunca** vai para a tela; o placeholder mostra só "Token salvo (termina em XXXX). Deixe em branco para manter." (`:743-749`);
  - botão **Testar** (`onTestarApmail`): consulta as notificações do e-mail APMail do usuário logado. Resposta: "APMail funcionando para <email>: N conversa(s) pendente(s), M e-mail(s) não lido(s) em K caixa(s)." (`:461-477`);
  - "E-mail do usuário de integração (histórico dos clientes)", com a ajuda: o usuário do APMail que enxerga todas as caixas; vazio = o do primeiro Admin ligado; o token precisa da permissão `messages:read`.
  - Ao salvar (`segredosAoSalvar`, `:413-440`):
    - quem não é Admin não altera esses campos, mesmo que os envie;
    - token vazio mantém o salvo;
    - e-mail de integração inválido gera "E-mail do usuário de integração do APMail inválido.";
    - URLs são gravadas sem a `/` final.

### 3.4 `ApchatUsuarioList`, colunas APMail (só o grupo Admin)
Fonte: `app/control/configuracoes/ApchatUsuarioList.php`.
- **Colunas**: "E-mail de usuário do APMail" (placeholder "e-mail de usuário do APMail"), "Notificações APMail" (switch azul, ligado se `avisos <> 'N'`) e "Verificação APMail". A verificação mostra a situação gravada: ícone verde "Reconhecido no APMail em dd/mm…" ou vermelho "Não reconhecido…" (`:98-110`, `:160-168`).
- **Conferir no APMail**: recarrega a tela consultando as notificações de cada usuário ativo, uma chamada por usuário. Sem token: "—". Com erro: ícone vermelho com a mensagem no `title` (`:135-172`).
- **Salvar** (`onSalvar`): para cada usuário, `ApmailUsuarioService::salvar` (RN-APM-020). Depois limpa o cache do envelope. Toast "Usuários das integrações salvos".
- **Ligar automaticamente**: APChat e APMail são independentes. Na parte APMail, `ApmailUsuarioService::ligarAutomatico` (RN-APM-021). Mensagem "<b>APMail:</b> N reconhecido(s), M não reconhecido(s)" ou "não ligado - <motivo>" (`:233-287`).

### 3.5 Envelope do topo (`MailList`)
Fonte: `app/control/MailList.class.php`.
- Com `situacao = 'desligado'` não mostra nada.
- Com outra situação diferente de 'ok': ícone "bloqueado", limpo, sem contador, sem lista e sem link, com o motivo de `IntegracaoAcessoService::APMAIL`. O rótulo é "Fora de serviço" quando a situação é `indisponivel` e "Indisponível" nas demais (`IntegracaoAcessoService.php:23-57`).
- Com 'ok':
  - Botão com o logo e a bola `pendentes`. O clique abre `web+apmail://abrir?caminho=%2F`.
  - Painel com o cabeçalho "APMail N pendentes" e a legenda "Pendentes = conversas de e-mail em A Responder + Em Atendimento. Não lidos = e-mails não lidos (cada e-mail conta: uma conversa com 3 e-mails não lidos conta 3)."
  - Uma linha por caixa: nome, e-mail, chip "N pendente(s)" (destacado se > 0) e "M e-mail(s) não lido(s)". Sem caixas: "Nenhuma caixa de e-mail liberada para você." O clique na linha chama `CurciolAbrirNotificacao('caixa', id)`.
  - Vocabulário: no APMail sempre se diz "e-mail", nunca "mensagem" (`:8`).
- Atualização (`BuilderTemplate.js`):
  - a cada 10 s por `TopoNotificacoes`, só com a aba visível;
  - ao voltar para a aba: na hora, com `fresco=1`;
  - não redesenha com o mouse em cima (`:229-343`, `:529-532`);
  - `TopoNotificacoes` devolve `{mail: {html, assinatura: md5}}` e o navegador só redesenha o que mudou.

### 3.6 Aba Atendimentos do cliente e `ApmailConversaView`
- **Lista** (`HistoricosAtendimentoCliente`) e **linha do tempo** (`AtendimentoTimeLine`): cada conversa vira um item com:
  - `tipo='APMail'`, `id_texto` = id da Curciol;
  - Início/Fim = primeiro e último e-mail;
  - Profissional = responsável atual; Especialidade vazia; Fila = nome da caixa;
  - título = assunto ou "(sem assunto)";
  - detalhes: "Caixa:", "Responsável:", "N e-mail(s)", "Início: · Fim:".
  - Entra misturado com atendimentos e tickets, ordenado por `dt_inicio` decrescente.
  - Ação "Ver conversa" (ícone envelope-open-text #13799C) ou lupa: `ApmailConversaView::onShow(key=conversa_id, pessoa_id)`.
  - Se der erro ao ler as conversas: a lista fica sem elas, sem mensagem (`AtendimentoTimeLine.php:164-205`, `HistoricosAtendimentoCliente.php:85-150`).
- **ApmailConversaView** (cortina 70%, título "Conversa de e-mail"), fonte `app/control/pessoas/ApmailConversaView.php`:
  - **Cabeçalho**: assunto, "caixa · N e-mail(s)", campos Início, Fim, Fila e Profissional (responsável mais quem enviou, sem repetir).
  - **Botão "Abrir no APMail"** (`web+apmail://mensagem/<uuid do último e-mail>`). Fica **desabilitado com o motivo** se a integração estiver sem token, fora do ar ou o usuário sem vínculo. As notificações desligadas **não** bloqueiam este botão (`:51-69`).
  - **Cada e-mail**, do mais recente para o mais antigo (`ORDER BY mensagem_em DESC, id DESC`, `ApmailHistoricoService.php:110`). O docblock da tela diz o contrário ("do mais antigo para o mais recente"); vale o código, e é preciso confirmar com o negócio (§12). Cada e-mail mostra:
    - avatar, nome `<email>` do remetente, Para, Cc;
    - Assunto, só se diferente do assunto da conversa;
    - "Enviado por X", se outbound;
    - data;
    - corpo;
    - avisos: "N anexo(s): abra no APMail para ver.", "Convite de agenda: abra no APMail para ver." e "Imagem(ns) da assinatura ou do corpo do e-mail (não exibida(s))." (`:93-140`).
  - **Corpo**: o HTML é limpo por `EmailHtmlLimpo::limpar` (RN-APM-040) e posto num `iframe srcdoc` com `sandbox="allow-same-origin"` (sem scripts), `referrerpolicy=no-referrer`, CSP `default-src 'none'; img-src data:; style-src 'unsafe-inline'` e links sem clique (`pointer-events:none`). A altura se ajusta no `onload`. Sem HTML útil: mostra o `corpo_texto` escapado com `nl2br` (`:112-127`).
  - **Erros**: alerta vermelho com "Você não tem acesso, no APMail, à caixa desta conversa de e-mail." ou "Esta conversa de e-mail não é deste cliente." (`ApmailHistoricoService.php:97-107`).

---

## 4. Regras de negócio

### 4.1 Envio de e-mail (registro, destino, conta)

**RN-EML-001: Conta de envio.**
- **Regra:** o e-mail sai pelo `email_config` do escritório da **agenda** do agendamento (`agendamento->agenda->escritorio_id`). Se não houver, usa o **primeiro `email_config` com host não nulo** (ordem por id). Sem nenhum, ou com host vazio, falha com "E-mail não configurado! Veja Configurações do escritório.". Não existe conta por usuário.
- **Fonte:** `app/service/MensagemService.php:579-591`.
- **Nota:** usar o SMTP de outro escritório vaza a identidade de um escritório para outro. Recomendação: no novo sistema, exigir o SMTP do próprio escritório (ver §12).

**RN-EML-002: Autorização LGPD.**
- **Regra:** sem `cliente.aceita_receber_mensagen_whatsapp = 'T'` nenhum e-mail sai: "O cliente não autorizou receber mensagens. Para enviar, clique em Visualizar cliente, ative a autorização e salve.". O mesmo flag vale para WhatsApp **e** e-mail.
- **Fonte:** `MensagemService.php:429-441`, `:541`.

**RN-EML-003: Destino em produção.**
- **Regra:**
  - destino digitado/escolhido vazio → usa `cliente.email`;
  - preenchido → precisa ser um dos e-mails do cliente (`pessoa.email` ∪ `pessoa_contato.email`, em minúsculas), senão "Escolha um contato deste cliente para receber a mensagem.";
  - no fim, `FILTER_VALIDATE_EMAIL`, senão "E-mail inválido: <x>." (ou "(vazio)").
- **Fonte:** `MensagemService.php:361-392`, `:412-426`.

**RN-EML-004: Destino fora da produção (homologação).**
- **Regra:** o destino é **obrigatório** ("Ambiente de teste: digite o e-mail que vai receber a mensagem (o do cliente não é permitido).") e não pode ser e-mail do cliente ("Ambiente de teste: este e-mail é do cliente <nome>. Digite um destino de teste."). Além disso, `EmailClient::send` e `PHPMailerGatway::send` chamam `AmbienteService::exigirEmailsDeTeste`, que recusa **qualquer** destinatário cadastrado em `pessoa` ou `pessoa_contato`: "Ambiente de homologação: %s está cadastrado na Curciol e não recebe e-mail daqui. Use um e-mail de teste.". A trava vale também com o transporte falso dos testes. Produção = `app/config/ambiente.php` com `['ambiente' => 'producao']`; sem o arquivo, **não** é produção.
- **Fonte:** `MensagemService.php:367-376`; `app/service/AmbienteService.php:37-85`; `app/service/EmailClient.php:26-27`; `PHPMailerGatway.php:25-26`.

**RN-EML-005: Validações do conteúdo.**
- **Regra:**
  - assunto, depois de trocar as variáveis e de `trim`, vazio → "Título é obrigatório para envio de e-mail.";
  - texto sem conteúdo visível (`trim(strip_tags)` vazio) → "Escreva a mensagem.";
  - com assinatura escolhida e `escritorio.url_sistema` vazio → "Informe a URL do sistema no cadastro do escritório (Configurações) para enviar a assinatura.".
- **Fonte:** `MensagemService.php:544-568`.

**RN-EML-006: Ordem do envio e registro.**
- **Regra**, na mesma transação:
  1. `validarTotal(anexos)`;
  2. `paraEnvio(anexos)` (o arquivo precisa existir no disco, senão "O anexo X não está mais no servidor.");
  3. **grava `mensagem`** e as linhas de `mensagem_anexo`;
  4. **envia pelo SMTP**.

  Se o SMTP lançar exceção, a tela faz rollback e **não fica registro** da tentativa. Não existe status de envio do e-mail: o registro existe só quando o envio deu certo (sem coluna de status; `entrega` é só do WhatsApp). O registro guarda o corpo **sem** a assinatura, mais `assinatura_id`. O histórico remonta a assinatura na hora de mostrar.
- **Fonte:** `MensagemService.php:570-577`, `:593-616`; `EnviarMensagemForm.php:514-518`; `Mensagem.php:158-168`.

**RN-EML-007: Corpo HTML e anexos no SMTP.**
- **Regra:** o corpo é enviado como HTML (`MsgHTML`, que gera o texto alternativo automaticamente), com charset utf-8. Cada anexo vai como `[caminho absoluto, nome_original]`. Os destinatários são separados por `;` ou `,` (um `To` por endereço). Um endereço no formato "Nome <email>" é decomposto em nome e e-mail.
- **Fonte:** `PHPMailerGatway.php:23-76`; `TMail.class.php:100-119`, `:194-205`.

**RN-EML-008: Retentativa.**
- **Regra:** o envio na hora **não** tem retentativa; o erro aparece para o usuário. O lembrete agendado (cron `MensagemAgendadaService::processar`, chamado por `ApchatRespostaService::vigiar` a cada minuto):
  - tenta até **5 vezes**, uma por minuto (`tentativas` +1 a cada falha, com o erro em `motivo`);
  - na 5ª falha → situação FALHOU e histórico "lembrete falhou";
  - antes de enviar, cancela o lembrete se o agendamento não está mais Confirmado, se o horário já passou ou se a autorização foi retirada;
  - processa no máximo 50 por rodada;
  - tem trava `flock`.

  A assinatura e os anexos escolhidos ao agendar são congelados (`mensagem_agendada.assinatura_id`, `mensagem_agendada_anexo`) e usados no envio, mesmo que o escritório ou o template mudem depois. O envio usa o usuário que agendou como `TSession userid`.
- **Fonte:** `app/service/MensagemAgendadaService.php:11-12`, `:70-85`, `:212-345`. Detalhes de lembrete: ver módulos 02/08.

**RN-EML-009: Teste de SMTP.**
- **Regra:** envia assunto "Teste" e corpo "Teste" para o e-mail digitado (pré-preenchido com `from_email`), usando o `email_config` salvo. Antes exige o id salvo: "Salve as configurações de e-mail antes".
- **Fonte:** `EscritorioForm.php:542-587`; `PHPMailerGatway.php:78-81`.

**RN-EML-010: Validação da configuração SMTP.**
- **Regra:** os 6 campos (from_email, from_name, username, password, host, port) são obrigatórios para instanciar o gateway. `smtp_auth='T'` liga SMTP autenticado. Porta 465 → SSL. A verificação do certificado TLS está **desligada** (`verify_peer=false`, `allow_self_signed=true`).
- **Fonte:** `PHPMailerGatway.php:11-20`, `:50-56`; `TMail.class.php:25-31`.

### 4.2 Montagem do HTML (botões, assinatura, prévia)

**RN-EML-011: Variáveis dos templates de e-mail do agendamento.**
- **Regra:** formato `{{nome}}`, o padrão da Meta desde 17/11/2026. Formas antigas convertidas antes da troca: `{$nome}`, `{{$nome}}`, `{{ nome }}`, `%7B%24nome%7D` e `%7B%7Bnome%7D%7D` (link codificado pelo editor). Variável sem valor fica como está. Valores:

  | Variável | Valor |
  |---|---|
  | `{{cliente}}` | Nome do cliente |
  | `{{data_inicial}}`, `{{data_consulta}}` | Data do agendamento, `d/m/Y H:i` |
  | `{{profissional}}` | Nome do profissional |
  | `{{profissional_foto}}` | Foto do profissional |
  | `{{agenda_nome}}` | Nome da agenda |
  | `{{estado}}` | Nome do estado |
  | `{{id}}` | Id do agendamento |
  | `{{observacao}}` | Observação |
  | `{{escritorio}}`, `{{endereco_escritorio}}`, `{{telefone_escritorio}}`, `{{email_escritorio}}` | Dados do escritório |
  | `{{usuario}}`, `{{senha}}` | Dados do cliente |
  | `{{link_confirmacao}}` | `{url_sistema}/confirmar-agendamento-{id}-{token}` |
  | `{{link_cancelamento}}` | `{url_sistema}/cancelar-agendamento-{id}-{token}` |
  | `{{botoes}}`, `{{link_atendimento_online}}`, `{{link_detalhe}}` | Sempre `''` |

  Um `<a href="{{link_detalhe}}">…</a>` some inteiro. A lista clicável mostrada ao usuário é `MensagemService::variaveis()`: cliente, data_inicial, profissional, agenda_nome, estado, id, observacao, escritorio, endereco_escritorio, telefone_escritorio, email_escritorio, link_confirmacao, link_cancelamento e botoes. **Os valores são inseridos sem escape HTML** (ver §10).
- **Fonte:** `app/model/TemplateEscritorio.php:59-81`, `:372-442`; `MensagemService.php:61-79`. Token: `AgendamentoService::getToken` (ver módulo 02).

**RN-EML-012: Botões só no template de e-mail da categoria CONFIRMACAO** (rótulo "Confirma/Cancela Agendamento").
- **Regra:** `comBotoes(texto, template)`:
  - Se o template **não** é EMAIL+CONFIRMACAO: só remove `{{botoes}}`. `{{link_confirmacao}}` e `{{link_cancelamento}}` continuam sendo trocados pelo endereço cru.
  - Se é EMAIL+CONFIRMACAO, nesta ordem:
    1. normaliza as variáveis;
    2. `<a ... href="{{link_confirmacao|link_cancelamento}}">qualquer</a>` vira só a variável;
    3. um parágrafo `<p>` que contém **só** variáveis de botão (mais espaços, `&nbsp;` e `<br>`) é trocado inteiro por **uma** tabela com os botões na ordem do texto;
    4. no restante do texto, fora de tags, cada variável vira a sua própria tabela.

    `{{botoes}}` = confirmar e depois cancelar. **Nada entra sozinho**: sem nenhuma das 3 variáveis, o e-mail sai sem botões. As tabelas ficam guardadas por marcadores `\x01n\x01` até o fim, para seus `href` não serem trocados de novo. O destino do botão continua a variável, trocada depois por `replace`.
- **Fonte:** `app/service/EmailMontagemService.php:53-91`; commit `85aa92c`; testes `tests/email/MontagemEmailTest.php`.
- **Exemplo:** `<p>Olá {{cliente}}</p><p>{{botoes}}</p>` → `<p>Olá Fulano</p>` seguido de uma tabela com [Confirmar presença][Cancelar agendamento], com os links preenchidos.
- **Nota:** o desenho original dizia que os botões "entram sozinhos" (`docs/superpowers/specs/2026-11-09-assinatura-anexos-email-design.md` §5.5). A 2ª rodada mudou isso; vale o código.

**RN-EML-013: HTML do botão ("à prova de Outlook").**
- **Regra:** `<table role="presentation" border=0 cellpadding=0 cellspacing=0 style="margin:16px 0;border-collapse:separate;"><tr>` com as células separadas por `<td style="width:12px;font-size:0;line-height:0;">&nbsp;</td>`. Cada botão:
  - `<td align=center valign=middle bgcolor=COR style="border-radius:6px;background-color:COR;mso-padding-alt:12px 24px;">`
  - dentro, `<a href=LINK target=_blank style="display:inline-block;padding:12px 24px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:18px;font-weight:bold;color:LETRA;text-decoration:none;border-radius:6px;"><span style="color:LETRA;text-decoration:none;">TEXTO</span></a>`.
- **Texto:** `trim`; vazio → padrão; cortado em 60 caracteres; escapado com `htmlspecialchars`.
- **Cor:** precisa casar com `^#[0-9a-fA-F]{6}$` (gravada em minúsculas), senão volta para a padrão (#2e7d32 confirmar, #c62828 cancelar).
- **Cor da letra (YIQ):** `(R*299 + G*587 + B*114)/1000 >= 128` → `#000000`; senão `#ffffff`.
- **Exemplo:** #2e7d32 → (46·299 + 125·587 + 50·114)/1000 = 92,9 → letra branca. #ffeb3b → 222,4 → letra preta.
- **Fonte:** `EmailMontagemService.php:134-183`.

**RN-EML-014: Corpo final.**
- **Regra:** `corpo(texto, assinatura, base)`. Sem assinatura: só o texto. Com assinatura: `texto + '<br><div class="curciol-assinatura" style="margin-top:8px;">' + html_da_assinatura + '</div>'`.
  - No **envio**, `base = escritorio.url_sistema` (sem `/` final) e todo `src="assinaturas/..."` vira `src="{base}/assinaturas/..."`.
  - Na **prévia e no histórico**, `base = ''` (caminho relativo).
- **Fonte:** `EmailMontagemService.php:93-99`; `EmailAssinaturaService.php:74-91`; `MensagemService.php:563`, `:574`.

**RN-EML-015: Prévia "como o cliente vê".**
- **Regra:** `<div class="curciol-email-previa">` com "Assunto: X" escapado, `<hr>`, o corpo e a lista de anexos. Cada anexo: clipe, nome e "(tamanho)". No histórico, cada anexo é um link para `download.php`. É usada em quatro lugares: prévia do template, prévia/Visualizar do envio e histórico da mensagem.
- **Fonte:** `EmailMontagemService.php:101-110`; `EmailAnexoService.php:96-120`.

### 4.3 Assinatura

**RN-EML-016: Formatos e limites.**
- **Regra:**
  - PNG/JPG/JPEG/GIF: até **2 MB** ("A assinatura passa de 2 MB."), tipo IMAGEM;
  - HTML/HTM: até 2 MB, tipo HTML;
  - ZIP: até **5 MB** ("O ZIP da assinatura passa de 5 MB."), tipo HTML;
  - outros: "Formato não aceito para a assinatura: use PNG, JPG, GIF, HTML ou o ZIP da assinatura do Outlook.";
  - arquivo inexistente: "Arquivo da assinatura não encontrado. Envie de novo.".

  O formato é decidido pela **extensão do nome original**. Para imagens, o tipo real é conferido com `getimagesize` e precisa ser PNG, JPEG ou GIF: 'O arquivo "X" não é uma imagem PNG, JPG ou GIF válida.'.
- **Fonte:** `app/service/EmailAssinaturaService.php:16-72`, `:128-156`.

**RN-EML-017: Hospedagem das imagens.**
- **Regra:** a imagem é copiada para `assinaturas/<bin2hex(random_bytes(20))>.<png|jpg|gif>` (40 hex; a extensão vem do tipo real). Repete enquanto o nome existir, aplica `chmod 0664` e **nunca sobrescreve nem apaga**. Uma assinatura de imagem gera `<img src="assinaturas/H.ext" width=W height=H alt="Assinatura" style="display:block;border:0;max-width:100%;height:auto;">`. Erros: "Não foi possível criar a pasta das assinaturas." / "Não foi possível guardar a imagem da assinatura.".
- **Fonte:** `EmailAssinaturaService.php:128-163`; commit `7ac8f2d`.

**RN-EML-018: Limpeza do HTML da assinatura.** Passos, na ordem:
1. Se não for UTF-8 válido, converte de Windows-1252 (padrão do Outlook) e remove `<meta charset>`.
2. Pega os `<style>` do cabeçalho mais o conteúdo do `<body>` (sem html, head e body).
3. Carrega no DOM com `LIBXML_NONET`.
4. Remove **comentários** (o VML condicional do Outlook some; o `<img>` de reserva fica).
5. Remove, com o conteúdo, os elementos `script, iframe, frame, frameset, object, embed, applet, form, input, button, textarea, select, link, meta, base, title, noscript`.
6. Remove todo atributo que começa com `on`, todo atributo cujo valor (sem espaços, em minúsculas) começa com `javascript:` ou `vbscript:`, e todo `*href` que começa com `data:`.
7. Trata as imagens:
   - `data:image/(png|jpe?g|gif);base64,…` → decodifica e hospeda;
   - `http(s)://` → mantém;
   - caminho relativo → procura no ZIP (só dentro da pasta extraída);
   - não achou → acumula na lista de faltantes. Se houver faltantes: "A assinatura em HTML aponta para imagens que não vieram junto: a, b. Envie o ZIP com o arquivo HTML e a pasta das imagens (no Outlook, a pasta Assinaturas) ou a assinatura como imagem."
8. Serializa os filhos da raiz e aplica `trim`.

**Observação:** `<style>`, `<a href="https://...">` e `<svg>` não são removidos (ver §10).
- **Fonte:** `EmailAssinaturaService.php:165-266`; commit `8f6525d`.

**RN-EML-019: ZIP do Outlook.**
- **Regra:**
  - Extrai para uma pasta temporária aleatória (0700).
  - Ignora entradas vazias, pastas, nomes que começam com `/`, que têm `:` ou um segmento `..`, e as de `__MACOSX/`.
  - O **primeiro** `.htm`/`.html` encontrado é a assinatura. Sem HTML: "O ZIP da assinatura não tem um arquivo HTML.". ZIP que não abre: "Não foi possível abrir o ZIP da assinatura.".
  - As imagens relativas são resolvidas a partir da pasta do HTML (decodifica `%xx`, tira `?` e `#`, troca `\` por `/`). O resultado só vale se ficar dentro da pasta extraída.
  - A pasta temporária é apagada em PHP, porque `exec` é bloqueado no servidor.
  - Não há limite de número de entradas nem de tamanho descompactado (ver §10).
- **Fonte:** `EmailAssinaturaService.php:268-338`.

**RN-EML-020: Qual assinatura vale (resolução).**
- **Regra:** `resolver(modo, doTemplate, doEscritorio)`: NENHUMA → null; OUTRA → a do template (ou null); PADRAO → a do escritório **no momento do envio** (ou null). Sem Manual vale o modo do template (template sem modo = PADRAO). Escritório sem assinatura → sai sem, sem erro.
- **Fonte:** `EmailAssinaturaService.php:93-114`; `EnvioEmailService.php:147-156`.

**RN-EML-021: Assinatura no Manual (só neste envio).**
- **Regra:**
  - Modo inicial do combo: NENHUMA se o template é "Sem assinatura"; TEMPLATE se o template tem "Outra" com registro existente; senão PADRAO.
  - Escolhas: PADRAO → do escritório. TEMPLATE → do template; se a opção não existe para esse template, cai na do escritório (proteção contra POST montado). NENHUMA → null. ARQUIVO → exige o arquivo ('Escolha o arquivo da assinatura (opção "Outro arquivo").') e cria uma nova `EmailAssinatura` no envio.
  - O template **não muda**.
- **Fonte:** `EnvioEmailService.php:33-46`, `:63-89`, `:158-173`.

**RN-EML-022: Assinatura do template ao salvar.**
- **Regra:**
  - Template de WhatsApp: zera modo (PADRAO), assinatura e botões e **apaga** os anexos do template.
  - E-mail: modo inválido → PADRAO.
  - OUTRA: se o objeto do formulário não trouxe `assinatura_id`, mantém o gravado. Arquivo novo → nova assinatura. Sem arquivo e sem assinatura gravada → 'Escolha o arquivo da assinatura (opção "Outra").'.
  - Outros modos → `assinatura_id = null`.
- **Fonte:** `TemplateEmailService.php:14-55`.

**RN-EML-023: Assinatura padrão do escritório.**
- **Regra:** "Remover assinatura" ligado → `assinatura_id = null`. Arquivo novo → nova assinatura (a antiga continua existindo para os e-mails já enviados). Nada → mantém.
- **Fonte:** `EscritorioForm.php:673-693`.

### 4.4 Anexos

**RN-EML-024: Tipos e limites.**
- **Regra:**
  - Extensões aceitas (pelo nome, sem conferir o conteúdo): `pdf, doc, docx, xls, xlsx, jpg, jpeg, png, gif, txt, zip`. Outra: "Formato de anexo não aceito (X): use PDF, Word, Excel, imagem (JPG, PNG, GIF), TXT ou ZIP.".
  - Cada arquivo até **10 MB** (10·1024·1024 bytes): "O anexo X passa de 10 MB.".
  - Soma de um e-mail até **20 MB**: "Os anexos passam de 20 MB no total. Tire algum anexo.". O total é conferido no template, no envio e no agendamento.
  - Arquivo inexistente: "Arquivo do anexo não encontrado. Envie de novo.". Falha ao copiar: "Não foi possível guardar o anexo.".
- **Fonte:** `EmailAnexoService.php:10-77`; `MensagemAgendadaService.php:71-75`.

**RN-EML-025: Nome seguro e armazenamento.**
- **Regra:** `basename` (com `\` convertido em `/`). Caracteres fora de `[\p{L}\p{N}._ -]` viram `_`. Pontos repetidos viram um só. Tira espaços e pontos das pontas. Mantém os **últimos 120 caracteres**. Vazio → "anexo". O arquivo fica em `files/email/anexos/<40hex>/<nome>`, com a pasta 0775. `nome_original` guarda o nome original (até 255).
- **Fonte:** `EmailAnexoService.php:43-62`, `:150-158`.

**RN-EML-026: Anexos do template ao salvar.**
- **Regra:** mantém os atuais que estão marcados em `anexos_manter` (nunca um id de fora do template). Sem o campo, mantém todos. Acrescenta os novos. Valida o total. **Apaga e recria** as ligações com `ordem` 0..n.
- **Fonte:** `TemplateEmailService.php:66-95`.

**RN-EML-027: Anexos no envio.**
- **Regra:** sem Manual, saem **todos** os anexos do template. Com Manual, saem só os marcados que pertencem ao template, mais os novos (que viram `EmailAnexo` no envio). Se o formulário não postou nem `anexos_template` nem `anexos_template_enviado`, saem todos os do template. Ids repetidos são removidos.
- **Fonte:** `EnvioEmailService.php:77-88`, `:176-189`; `MensagemService.php:560`.

**RN-EML-028: Uploads aceitos.**
- **Regra:** o valor postado pelo campo de upload (nome em `tmp/` ou JSON `{fileName, delFile}`) só vale se o `realpath` estiver **dentro de `tmp/`** e for um arquivo; senão "Arquivo enviado inválido. Envie de novo.". JSON com `delFile` ou sem `fileName` é ignorado. O nome original é o nome sem o prefixo `^[0-9a-f]{13}_`.
- **Fonte:** `app/service/EmailUploadCampo.php:16-53`.

**RN-EML-029: Tamanho legível.**
- **Regra:** ≥ 1 MB → `number_format(b/1048576, 1, ',', '.') + ' MB'` (ex.: 1572864 → "1,5 MB"). Abaixo disso → `max(1, round(b/1024)) + ' KB'` (ex.: 300 → "1 KB").
- **Fonte:** `EmailAnexoService.php:122-130`.

**RN-EML-030: Download do anexo no histórico.**
- **Regra:** `download.php?file=<caminho>&basename=<nome>`. Exige sessão logada (ou cliente do portal, que só baixa de `tmp/`). Bloqueia as pastas do sistema e só serve extensões da lista (html, svg e xml baixam como anexo com CSP sandbox).
- **Fonte:** `EmailAnexoService.php:114-120`; `download.php:9-125`.

### 4.5 APMail

**RN-APM-001: Escritório da integração.**
- **Regra:** usa o escritório da unidade logada (`system_unit_id = userunitid`). Se ele não tiver `token_apmail`, usa o **primeiro escritório (por id) com token**. URL = `url_apmail` sem a `/` final ou, vazia, `https://app.apmail.com.br`.
- **Fonte:** `app/service/ApmailApiService.php:31-47`.

**RN-APM-002: E-mail do usuário no APMail.**
- **Regra:** `apmail_usuario.email` (em minúsculas); se estiver vazio, `system_users.email` (em minúsculas). Avisos ligados, a menos que `avisos = 'N'` (sem registro = ligados).
- **Fonte:** `app/service/ApmailUsuarioService.php:20-32`.

**RN-APM-003: Situação do envelope.** `ApmailEnvelopeService::caixas(userId, fresco, semCache, ignorarAvisos)` devolve `situacao` ∈ {ok, sem_integracao, desligado, sem_email, nao_liberado, indisponivel}, testando nesta ordem:
1. sem token → `sem_integracao`;
2. avisos desligados (a menos que `ignorarAvisos`) → `desligado`;
3. sem e-mail → `sem_email`;
4. **cache por e-mail**: arquivo `email-sha256(url\ntoken\nemail)`, válido por **10 s**. Com `fresco` (voltou para a aba), só usa o cache se ele tiver menos de **3 s**. Com `semCache`, ignora o cache e o mínimo;
5. **pausa global** ativa (arquivo `pausa`) → devolve o cache, se `usar_cache` e não for `semCache`; senão a situação da pausa;
6. chama a API:
   - **sucesso** → grava o cache por 10 s;
   - **404** → `nao_liberado`, guardado por **300 s**;
   - **429** → pausa por `Retry-After` (mínimo 1 s; sem o cabeçalho, 60 s) com `usar_cache=true`, e devolve o cache antigo, se houver;
   - **401/403/5xx/outros** → pausa de **60 s** com `indisponivel` e sem cache. A falha **nunca** mostra contagem velha;
   - **sem resposta ou exceção** → pausa de 60 s, `indisponivel`.

   A gravação é atômica (escreve num arquivo temporário e renomeia). Salvar ou ligar usuários das integrações limpa todo o cache.
- **Fonte:** `app/service/ApmailEnvelopeService.php:16-131`; commit da regra "fora do ar nunca mostra contagem velha" de 16/11 (docblock `:13-14`).

**RN-APM-004: Contadores.**
- **Regra:** pendentes = `data.totals.pending` (ou `data.pending`) = conversas em "A Responder" mais "Em Atendimento". Não lidos = `data.totals.unread` (ou `data.unread`) = e-mails não lidos (cada e-mail conta). Os dois contadores são **independentes** e não devem ser somados. Caixas ordenadas por pendentes desc, depois não lidos desc, depois nome asc.
- **Fonte:** `ApmailApiService.php:69-98`; `MailList.class.php:3-9`.

**RN-APM-005: Caminho da caixa (anti open-redirect).**
- **Regra:** o `mailboxes[].url` da API só é aceito se começar com **uma** `/`, não começar com `//` e não tiver espaço nem `\`. Caso contrário, vira `/`. O link é `web+apmail://abrir?caminho=` + `rawurlencode(caminho)`.
- **Fonte:** `ApmailApiService.php:49-61`; `LinkApp.php:44-56`.

**RN-APM-006: Clique numa caixa do envelope (conferência na hora).**
- **Regra:** o HTML do envelope **não** contém o endereço da caixa. O clique faz `GET engine.php?class=TopoAbrir&method=onAbrir&static=1&tipo=caixa&id=<id>`, e o servidor:
  1. valida o id (`^[0-9a-z-]{1,64}$`);
  2. consulta o APMail **sem cache**;
  3. se a situação não for ok → `{ok:false, mensagem, desatualizado:true}`. Desligado: "As notificações do APMail estão desligadas para você.";
  4. procura a caixa: achou com caminho diferente de `/` → `{ok:true, app:true, link:'web+apmail://abrir?caminho=…', nome:'APMail'}`. Caminho `/` → "O APMail não informou o endereço desta caixa.". Não achou → "Você não tem mais acesso a esta caixa no APMail." com desatualizado.

  O navegador remove a linha desatualizada e atualiza o topo. Se a ativação do usuário expirou (`navigator.userActivation.isActive === false`), mostra o botão "Tentar abrir no APMail". Timeout do AJAX: 12 s. HTTP 401 → "Sessão encerrada. Entre de novo na Curciol.". A sessão é liberada (`session_write_close`) no começo do pedido.
- **Fonte:** `app/control/TopoAbrir.php:1-154`; `BuilderTemplate.js:713-780`.

**RN-APM-007: Abertura "só pelo app".**
- **Regra:** desde 17/11/2026 todos os links para o APMail são `web+apmail://...` e são abertos por `CurciolAbrirApp`, que só aceita `^web\+(apchat|apmail)://` e clica num `<a>` escondido. **Nunca** abre aba ou janela do navegador. Sem o app instalado (PWA com `protocol_handlers`), nada acontece. A coluna `apmail_abrir_app` não é mais lida. Formatos:
  - `web+apmail://abrir?caminho=<url relativa>` (caixa; o início é `caminho=%2F`);
  - `web+apmail://mensagem/<uuid minúsculo>` (um e-mail, validado como UUID).

  O onclick é montado com `json_encode` (com `JSON_HEX_*`) e depois `htmlspecialchars`.
- **Fonte:** `app/lib/util/LinkApp.php:1-82`; `BuilderTemplate.js:713-721`; `EscritorioForm.php:288-291`, `:314`. O contrato do lado do APMail (manifesto, rota `/abrir-externo`, validação) está em `docs/apmail-app-links/TAREFA-APMAIL-APP-E-LINKS-CURCIOL.md` §3-5.

**RN-APM-008: Bloqueio de acesso por integração.**
- **Regra:** o botão "Abrir no APMail" da conversa consulta `caixas(..., ignorarAvisos=true)`. Qualquer situação diferente de ok desabilita o botão e mostra o motivo:
  - `sem_integracao`: "A integração com o APMail não está configurada (Escritório › Configurações › APMail). Notificações e acessos bloqueados."
  - `indisponivel`: "O APMail não está respondendo. Notificações e acessos ficam bloqueados até a conexão voltar."
  - `sem_email`: "Seu usuário não está vinculado a um usuário do APMail (Administração › Usuários das integrações)."
  - `nao_liberado`: "Seu e-mail de usuário do APMail não está liberado no APMail para esta integração."

  Notificações desligadas **não** bloqueiam este botão.
- **Fonte:** `app/service/IntegracaoAcessoService.php:23-57`, `:139-143`; `ApmailConversaView.php:51-69`.

**RN-APM-010: Sincronização (cron).**
- **Regra:** `php cmd.php "class=ApmailSincronizacaoService&method=processar"` a cada **5 min**. A linha do cron da homologação está no spec (`*/5 * * * *`); na produção ela entra pelo roteiro de publicação.
  1. Trava `flock` não bloqueante em `sys_get_temp_dir()/curciol-apmail-sinc.lock`. Se já estiver ocupada → devolve `erro='ocupado'` e termina.
  2. Credenciais: URL e token pela RN-APM-001; e-mail = **usuário de integração** (RN-APM-011). Sem token ou e-mail → erro "APMail sem token ou sem usuário de integração no escritório." (sem gravar nada).
  3. **Incremental**: chave `sha1(token|email|all)`. Percorre `GET /messages` a partir do cursor salvo, até **20 páginas** de 100 por rodada. Em cada página:
     - agrupa os ids por `threadId`;
     - pula a conversa já vista nesta rodada;
     - pula a conversa cujos ids da página **já estão todos** em `apmail_mensagem`;
     - para as demais, lê a conversa inteira (`/threads/:id`) e grava (RN-APM-012);
     - **depois** da página, salva o cursor (`nextCursor`, se veio) e limpa `ultimo_erro`;
     - para quando `hasMore = false`.
  4. **Reconciliação diária**: chave `sha1(token|email|all|reconciliacao)`, listagem refeita do zero. Motivo: uma caixa liberada depois no token não aparece no cursor (regra do APMail).
     - Sem registro → cria um e começa do zero.
     - Concluída há menos de 1 dia → pula.
     - Concluída há mais de 1 dia → zera o cursor e `concluida_em` e recomeça.
     - Em andamento → continua do cursor.
     - Também com até 20 páginas por rodada. Ao chegar ao fim → `concluida_em = now()` e cursor null.
  5. **Erro** (qualquer `Throwable`, inclusive `ApmailErro` 429/401/5xx): grava `ultimo_erro` (até 500 caracteres) na chave em curso, mantém o cursor e **para a rodada**. Nada é apagado. A próxima rodada (5 min) tenta de novo. O `Retry-After` **não** é respeitado explicitamente; a próxima rodada vem 5 min depois de qualquer jeito.
  6. Retorno: `{conversas, mensagens, ignoradas, erro}`.
- **Fonte:** `app/service/ApmailSincronizacaoService.php:1-151`, `:166-243`; commits `766a371`, `ed7c626`; `docs/superpowers/specs/2026-11-12-apmail-historico-design.md` §1, §7.

**RN-APM-011: Usuário de integração.**
- **Regra:** `escritorio.apmail_email_integracao` (em minúsculas). Se estiver vazio, o e-mail APMail (RN-APM-002) do **primeiro usuário ativo do grupo 1 (Admin)**, por id, que tenha e-mail. Ele precisa enxergar todas as caixas no APMail, e o token precisa de `messages:read`; senão o histórico fica incompleto, sem aviso.
- **Fonte:** `ApmailSincronizacaoService.php:55-68`; `EscritorioForm.php:316-318`.

**RN-APM-012: Gravação de uma conversa** (tudo numa transação; um erro faz rollback e propaga).
1. Ordena as mensagens por `messageAt` e depois por `id`.
2. Calcula os participantes: e-mails válidos (em minúsculas) de `from`, `to` e `cc` de todas as mensagens, **menos** os `mailbox.email` das caixas.
3. Na homologação, com `historico_somente_emails` em `app/config/apmail.php`: se nenhum participante estiver na lista → ignora a conversa (contada em `ignoradas`). Sem a chave (produção) → grava todas.
4. Upsert de `apmail_conversa` por `thread_id`:
   - assunto = da **primeira** mensagem (ou da última);
   - caixa, responsável (`assignedToUser`) e situação (`status`) = da **última**;
   - `inicio_em` / `fim_em` = primeira / última, convertidas de ISO 8601 UTC para America/Sao_Paulo (`Y-m-d H:i:s`);
   - `qtd_mensagens` = quantidade.
5. Upsert de cada `apmail_mensagem` por `apmail_id` (só ids UUID válidos):
   - `direcao` = 'outbound' se `direction = 'outbound'`, senão 'inbound';
   - `corpo_html` = `body.sanitizedHtml` (ou `body.html`); `corpo_texto` = `body.text`. Um corpo novo nulo **não apaga** o que já estava gravado (COALESCE);
   - textos cortados em 1000 caracteres.
6. Apaga e recria `apmail_conversa_email` com os participantes.
- **Fonte:** `ApmailSincronizacaoService.php:245-404`.

**RN-APM-013: Contagem de arquivos.**
- **Regra:** com a lista `attachments`, para cada item:
  - `image/*` com `inline` ou `contentId` → imagem do corpo;
  - `text/calendar`, `application/ics` ou nome `.ics` → `tem_convite = true` (conta uma vez);
  - `message/disposition-notification` ou `message/delivery-status` → ignora;
  - resto → anexo.

  Sem a lista (corpo grande demais no APMail) → `qtd_anexos = attachmentCount`.
- **Fonte:** `ApmailSincronizacaoService.php:307-343`; commit `726d667`.

**RN-APM-030: Ligação conversa ↔ cliente.**
- **Regra:** decidida **na hora de mostrar**:
  - e-mails do cliente = `pessoa.email` ∪ `pessoa_contato.email`, em minúsculas, `trim`, só os válidos e sem repetir. Na homologação, só os que estão em `historico_somente_emails`;
  - conversas = as que têm algum desses e-mails em `apmail_conversa_email`;
  - ordem: `inicio_em DESC NULLS LAST, id DESC`;
  - **LIMIT 500**.

  Cadastrar um e-mail novo no cliente traz as conversas antigas dele, sem reimportar. Os e-mails das caixas nunca ligam conversa a cliente.
- **Fonte:** `app/service/ApmailHistoricoService.php:28-43`, `:128-149`.

**RN-APM-031: Acesso às conversas (mesma regra do APMail).**
- **Regra:** cada usuário só vê as conversas das **caixas que ele acessa no APMail**. Essas caixas são os `mailboxes[].id` (UUID) das notificações do e-mail dele, guardados em `apmail_usuario.caixas` por **60 s**.
  - 400/404 da API → nenhuma caixa (grava `[]`);
  - outros erros, ou APMail fora do ar → último conhecido (nunca conhecido = nenhuma);
  - sem token ou sem e-mail → último conhecido ou nenhuma.

  O upsert cria `apmail_usuario` com `avisos='S'` se não existir. Ao abrir uma conversa: ela não pertence a nenhuma caixa permitida mas é do cliente → "Você não tem acesso, no APMail, à caixa desta conversa de e-mail."; não é do cliente → "Esta conversa de e-mail não é deste cliente.". Regras por conversa dentro da caixa (ex.: "só quem atende vê") **não** são reproduzidas (ver §12).
- **Fonte:** `ApmailHistoricoService.php:45-126`; `docs/apmail-app-links/TAREFA-APMAIL-APP-E-LINKS-CURCIOL.md` R18.

**RN-APM-032: Profissionais da conversa.**
- **Regra:** o responsável atual (`responsavel_nome`) mais todos os `enviado_por_nome`, sem repetir e sem vazios, separados por ", ". Na lista só aparece o responsável atual.
- **Fonte:** `ApmailHistoricoService.php:113-119`.

**RN-APM-040: Limpeza do corpo HTML do e-mail recebido** (`app/lib/util/EmailHtmlLimpo.php`; testes `tests/apmail/EmailHtmlLimpoTest.php`). É uma lista de permitidos aplicada sobre o DOM:
- **Tags permitidas**: p, br, div, span, b, strong, i, em, u, s, strike, small, sub, sup, blockquote, pre, code, ul, ol, li, dl, dt, dd, table, thead, tbody, tfoot, tr, td, th, caption, col, colgroup, hr, h1-h6, a, img, font, center, button. `button` vira `span`.
- **Tags removidas com o conteúdo**: script, style (o conteúdo vira CSS limpo, veja abaixo), iframe, object, embed, form, input, select, option, textarea, link, meta, base, svg, math, title, noscript, template, frame, frameset, applet, audio, video, canvas, head, source, track.
- **Outras tags**: saem, mas o texto delas fica.
- **Atributos permitidos**: style, align, valign, width, height, colspan, rowspan, border, cellpadding, cellspacing, color, face, size, dir, bgcolor, title, alt, class.
  - `style` é descartado se contiver `url(`, expression, @import, behavior, javascript:, -moz-binding ou `\`;
  - `class` só se casar com `^[A-Za-z0-9_\- ]{1,200}$`.
- **`<a>`**: nunca leva `href` (o link aparece, mas não leva a lugar nenhum).
- **`<img>`**: só `data:image/(png|jpe?g|gif|webp);base64` fica. `http(s)` vira "[imagem externa]"; outros (ex.: `cid:`) viram "[imagem do e-mail]".
- **CSS dos `<style>`**: sem comentários e sem @import; `url()` vira `none`; caem as declarações com expression, behavior, -moz-binding e javascript:; os caracteres `<` e `\` são removidos.
- **Texto**: escapado.

**RN-APM-020: Salvar o vínculo do usuário.**
- **Regra:** o e-mail é gravado em minúsculas. Se for inválido → 'O e-mail do APMail "X" não é um e-mail válido.'. Se for igual ao do cadastro → grava null. Se o e-mail mudou → zera `situacao` e `conferido_em`. `avisos` = S/N.
- **Fonte:** `ApmailUsuarioService.php:34-57`.

**RN-APM-021: Ligar automaticamente.**
- **Regra:** para cada usuário ativo, por id, testa `GET /notifications` com os candidatos, nesta ordem: e-mail já escolhido, e-mail do cadastro, login (se for um e-mail válido). Só os distintos e válidos. O primeiro aceito vence:
  - `email` = ele, ou null se for igual ao do cadastro;
  - `situacao = 'S'`.

  Sem nenhum aceito → `situacao = 'N'` (o e-mail é mantido). Grava `conferido_em`. 400/404 passam para o próximo candidato. **Qualquer outro erro (429, 401, 403, fora do ar) interrompe tudo e propaga**, sem gravar errado. Sem token → "Configure o token do APMail em Escritório antes de ligar os usuários.".
- **Fonte:** `ApmailUsuarioService.php:59-118`.

---

## 5. Fluxos de trabalho e máquinas de estado

### 5.1 Envio de e-mail do agendamento
```mermaid
flowchart TD
A[Enviar no EnviarMensagemForm] --> B{estado: Agendado->Confirmação / Confirmado->Lembrete}
B -- outro --> X1[erro: Só é possível enviar... Agendado ou Confirmado]
B --> C{template da categoria e permitido?}
C -- não --> X2[Escolha um template de <categoria>]
C --> D[título/texto: template ou Manual]
D --> E[comBotoes + escolha assinatura/anexos<br/>cria EmailAssinatura/EmailAnexo novos]
E --> F{Agendar?}
F -- sim --> G[MensagemAgendada PENDENTE + anexos congelados<br/>histórico 'lembrete agendado']
F -- não --> H[autorização, destino, replace, validações]
H --> I[grava mensagem + mensagem_anexo]
I --> J[SMTP send]
J -- exceção --> R[rollback: nada registrado<br/>arquivos copiados ficam órfãos]
J -- ok --> K[commit; toast; se Lembrete: histórico 'lembrete enviado']
```

### 5.2 Lembrete agendado (`mensagem_agendada.situacao`), parte de e-mail
PENDENTE → ENVIADA (envio ok, `mensagem_id` preenchido) | CANCELADA (usuário cancelou, estado mudou, horário passou, autorização retirada) | FALHOU (5ª falha). Cada transição grava um evento em `estado_agendamento`. Ver módulos 02/08.

### 5.3 Situação do envelope APMail
É um valor calculado (não persistido): `sem_integracao` → `desligado` → `sem_email` → (API) `ok` | `nao_liberado` (5 min) | `indisponivel` (pausa de 60 s ou Retry-After). Ver RN-APM-003.

### 5.4 Sincronização
```mermaid
sequenceDiagram
participant Cron
participant Sinc as ApmailSincronizacaoService
participant API as APMail
participant DB
Cron->>Sinc: processar (a cada 5 min)
Sinc->>Sinc: flock (ocupado? sai)
Sinc->>DB: cursor(chave incremental)
loop até 20 páginas
  Sinc->>API: GET /messages?email&direction=all&limit=100&cursor
  Sinc->>DB: ids já conhecidos?
  loop conversas com id novo
    Sinc->>API: GET /threads/:id?email&limit=50&cursor (até 40 páginas)
    Sinc->>DB: upsert conversa, mensagens, participantes (transação)
  end
  Sinc->>DB: salva cursor (só depois da página)
end
Sinc->>DB: reconciliação (1x/dia, do zero, até 20 páginas por rodada)
```

---

## 6. Integrações e processos automáticos

### 6.1 SMTP (PHPMailer via `TMail`)
- **Entrada**: `EmailClient::send($tos, $subject, $body, $bodytype='html', $attachs=[])`.
- **Saída**: `PHPMailerGatway` → `TMail` → PHPMailer(exceptions=true), CharSet utf-8, sem verificação de certificado.
- **Testes**: `EmailClient::usarTransporte(callable)` troca o SMTP por um falso (`EmailClient.php:7-17`). O novo sistema deve ter uma injeção equivalente.
- **Erros**: as exceções do PHPMailer sobem até a tela como `TMessage`. Não há log nem fila.

### 6.2 API do APMail
Todas as rotas usam `GET`, com os cabeçalhos `Accept: application/json` e `Authorization: Bearer <token_apmail>`. Só HTTP/HTTPS (`CURLOPT_PROTOCOLS`), timeout de conexão 5 s, timeout total 8 s. O cabeçalho `Retry-After` é lido. Sem resposta → status 0 (`ApmailApiService.php:178-205`). A resposta de sucesso é `{"success": true, "data": {...}}`; qualquer outro formato ou status diferente de 200 → `ApmailErro(mensagem, status, retryAfter)`.

| # | Rota | Query | Uso | Resposta (campos usados) |
|---|---|---|---|---|
| 1 | `/api/integrations/notifications` | `email=<e-mail do usuário>` | Envelope, acesso às caixas, Testar, Conferir, Ligar automaticamente | `data.totals.pending` ou `data.pending`; `data.totals.unread` ou `data.unread`; `data.mailboxes[]: {id (uuid), name, email, pending, unread, url (caminho relativo)}`. Inclui caixas zeradas |
| 2 | `/api/integrations/messages` | `email=<integração>&direction=all&limit=1..100(100)&cursor=<opcional>` | Sincronização (sem corpo) | `data.items[]: {id, threadId, ...}`, `data.nextCursor`, `data.hasMore` |
| 3 | `/api/integrations/threads/<threadId minúsculo>` | `email=<integração>&limit=50&cursor=<opcional>` | Conversa inteira com corpo; até 40 páginas | `data.items[]: {id, threadId, direction ('inbound'/'outbound'), subject, from{name,email}, to[], cc[], messageAt (ISO 8601), mailbox{id,name,email}, status, assignedToUser{name,email}\|null, sentByUser{name,email}\|null, attachmentCount, attachments[]{contentType, filename, inline, contentId}, body{sanitizedHtml, html, text}}`. O `threadId` é validado como UUID antes da chamada ("Conversa do APMail inválida.", 400) |

Mensagens de erro por status (`ApmailApiService.php:163-176`):
| Status | Mensagem |
|---|---|
| 0 | "O APMail não respondeu (<erro do curl>)." |
| 400 | "O APMail recusou o e-mail informado (formato inválido)." |
| 401 | "Token do APMail ausente, inválido, expirado ou revogado." |
| 403 | "A rota não está autorizada para este token no APMail (permissão notifications:read \| messages:read)." |
| 404 | "O e-mail não está liberado para esta integração no APMail." |
| 429 | "Limite de consultas do APMail atingido; tente de novo em instantes." |
| outro | "Falha no APMail (HTTP N)[: error.message]." |

- **Permissões do token**: `notifications:read` e `messages:read`. `attachments:download` não é necessária.
- **Limite**: o código cita 1.200 consultas/min por token (`ApmailApiService.php:7`); o spec cita 300/min (`docs/superpowers/specs/2026-11-12-apmail-historico-design.md`). Ver §12.
- **Testes**: `ApmailApiService::usarTransporte(callable(url, token) → {status, corpo, erro, retry_after})`.
- **Rotas propostas ao APMail e ainda não usadas**: `GET /api/integrations/users`, ETag/304 nas notificações, `thread-updates`, `GET /api/integrations/token`, `POST /threads/visible`, webhook `email.sent` (TAREFA R12-R18). **Não existe webhook recebido** (falta HTTPS público na 443).

### 6.3 Processos automáticos
| Processo | Frequência | Comando | O que faz |
|---|---|---|---|
| Sincronização APMail | 5 min (cron) | `php cmd.php "class=ApmailSincronizacaoService&method=processar"` | RN-APM-010 |
| Lembretes (inclui e-mail) | 1 min (via `ApchatRespostaService::vigiar`) | ver módulo 08 | RN-EML-008 |
| Envelope do topo | 10 s por aba visível (navegador) | `engine.php?class=TopoNotificacoes&method=onCarregar&static=1[&fresco=1]` | RN-APM-003 |
| Acesso às caixas no histórico | sob demanda, cache 60 s | | RN-APM-031 |

### 6.4 Arquivos gerados
Imagens de assinatura em `assinaturas/` (públicas, permanentes), anexos em `files/email/anexos/` (permanentes) e caches JSON no diretório temporário do sistema. Não há rotina de limpeza.

---

## 7. Permissões, visibilidade e multi-escritório
- **SMTP**: um por escritório. O fallback para o SMTP de outro escritório é RN-EML-001.
- **Templates oferecidos no envio**: os do escritório da **unidade logada** (`MensagemService.php:90`). O SMTP é o do escritório da **agenda**. Os dois podem divergir (ver §12).
- **Integrações APMail** (URL, token, usuário de integração, Testar): só o grupo Admin. Para outros grupos o bloco nem aparece, e o salvamento ignora os campos (`EscritorioForm.php:296-323`, `:413-420`).
- **Usuários das integrações**: só o grupo Admin, sem permissão direta (`2026-11-10-apmail.sql:21-30`).
- **ApmailConversaView**: programa com os mesmos grupos e usuários do `ClienteForm` (`2026-11-12-apmail-historico.sql:78-93`). Além disso, o usuário só vê as conversas das caixas que acessa no APMail (RN-APM-031).
- **APMail multi-escritório**: há **um** token e **um** cursor efetivos. As tabelas `apmail_*` não têm `escritorio_id`. O escritório usado é o da unidade logada ou, sem token nele, o primeiro com token. Na sincronização (CLI, sem sessão) é sempre o **primeiro escritório com token**.
- **Público**: as imagens de `assinaturas/` (nomes de 40 hex) e as páginas `confirmar-agendamento-*` / `cancelar-agendamento-*` (módulo 02).
- **Teste de SMTP**: qualquer usuário com acesso ao `EscritorioForm` (sem exigir Admin).

---

## 8. Relatórios, exportações e documentos gerados
- Não há relatórios nem exportações.
- O único "documento" é o e-mail HTML e a sua prévia (RN-EML-015).
- No histórico de mensagens do agendamento, o e-mail enviado aparece como prévia, com os anexos como links de download.

---

## 9. Casos de borda e comportamentos não óbvios
1. **O envio falhou, mas os arquivos ficaram**: o novo `EmailAnexo`/`EmailAssinatura` criado no Manual é copiado para o disco antes do SMTP. O rollback apaga o registro, mas os arquivos continuam em `files/email/anexos/` e `assinaturas/` (órfãos).
2. **E-mail enviado, mas sem registro**: se o SMTP aceitou e o commit falhou depois (ou, no lembrete, `$mensagem->store()` ou `encerrar` falharam), a transação volta. O lembrete é **reenviado** no minuto seguinte, o que pode duplicar o e-mail (`MensagemAgendadaService.php:278-297`).
3. **Assinatura em "Padrão do escritório"** usa a assinatura do escritório no momento do envio. Mesmo assim o histórico não muda, porque `mensagem.assinatura_id` guarda a que saiu.
4. **Template antigo com `<a href="{$link_confirmacao}">Texto</a>`**: a migração `2026-11-09-link-detalhe-e-botoes.sql` passou o texto e a cor do link para os botões e deixou só a variável. `{$link_detalhe}` foi removido dos templates e das ações (`template_acao`).
5. **Variável fora da confirmação**: em Lembrete, `{{link_confirmacao}}` sai como URL crua; `{{botoes}}` some (teste "categoria Lembrete nao tem botoes").
6. **Prévia × envio da assinatura**: a prévia usa `src` relativo, o envio usa `url_sistema`. Com `url_sistema` errado (ex.: o da produção copiado para a homologação) as imagens quebram só no e-mail (spec 09/11 §6.9).
7. **Assinatura de arquivo novo** não aparece na prévia do template nem na do Manual; só aparece depois de salvar ou enviar.
8. **TCheckGroup todo desmarcado não posta nada**: os hiddens `anexos_manter_enviado` e `anexos_template_enviado` existem para distinguir "tirei todos" de "campo ausente".
9. **ZIP do Outlook**: usa o **primeiro** HTML na ordem do ZIP. Se o ZIP tiver vários `.htm`, pode pegar o errado.
10. **HTML Windows-1252** é convertido automaticamente. O VML do Outlook (dentro de comentários condicionais) some.
11. **Envelope**: "não lidos" conta e-mails, não conversas. Ele pode passar o "não lidos" da tela do APMail (conferido: 20 conversas, 23 e-mails) (`MailList.class.php:6-7`).
12. **APMail fora do ar**: o envelope fica bloqueado e limpo, sem contagem velha. Só o 429 mostra a contagem guardada.
13. **Sincronização × responsável**: o cursor traz só mensagens **novas**. Mudança de responsável ou de status sem e-mail novo não atualiza a Curciol (TAREFA R14). A reconciliação diária também não relê conversas cujos ids já são todos conhecidos.
14. **Conversa removida no APMail** continua na Curciol para sempre.
15. **`emailsDoCliente` do histórico** usa `filter_var`; a do envio (`MensagemService::emailsDoCliente`) não valida o formato. São regras ligeiramente diferentes.
16. **Ordem dos e-mails na conversa**: o código mostra do mais recente para o mais antigo. O docblock da tela e o commit `726d667` dizem "mais antigo em cima". Isso é uma divergência a confirmar.
17. **Default de `smtp_auth`** no banco de produção: `DEFAULT 'T::bpchar'::bpchar` (literal malformado). Em `char(1)` é provável que um INSERT sem o campo **falhe** por excesso de tamanho. Hoje o formulário sempre envia o campo. No novo sistema, usar default `'T'` ou um boolean.
18. **Mensagem de erro do gateway** fala "da clínica" (herança do Mad Builder). Trocar por "do escritório".
19. **`enviarEmailCredenciais`** é código morto e, além disso, passa `escritorio->id` onde `getTemplate` espera `unitId` (`MensagemService.php:9`, `TemplateEscritorio.php:345-350`). Recomendação: não migrar.
20. **Botão de teste de SMTP** com `email_config_id` inexistente: `EmailConfig::find` devolve null e `new EmailClient(null)` dá erro fatal de tipo.
21. **Testes da casa** (`tests/email/*`, `tests/apmail/*`) que devem virar testes no novo sistema:
    - ordem dos botões (confirmar antes de cancelar);
    - parágrafo só com `{{botoes}}` sem `<p>` em volta da tabela;
    - `href` da variável vira botão;
    - texto do botão escapado;
    - cor inválida volta ao padrão;
    - letra preta/branca;
    - pasta `assinaturas/` com `.htaccess`;
    - unicidade dos índices do APMail;
    - envelope a cada 10 s com pausa quando a aba está escondida;
    - limpeza de `<script>`, `onerror`, `javascript:`, imagem externa, `cid:`, `style` com `url(` e `form`.

---

## 10. Vulnerabilidades e riscos de segurança

| Severidade | Descrição | Arquivo:linha | Recomendação para o novo sistema |
|---|---|---|---|
| Alta | **HTML injection / XSS armazenado via variáveis**: `TemplateEscritorio::trocar` insere nome do cliente, observação, nome do profissional etc. **sem escape** no corpo HTML. O e-mail vai ao cliente com o HTML injetado, e o histórico (`Mensagem::get_template_formatado`) mostra esse HTML sem sanitizar dentro da Curciol (XSS para quem abre o histórico). A prévia do template também ecoa o HTML do editor sem limpar | `app/model/TemplateEscritorio.php:373-382`; `app/model/Mensagem.php:161-167`; `TemplateEmailService.php:138-190` | Escapar os valores das variáveis quando o destino é HTML. Sanitizar o HTML do template (lista de permitidos) ao salvar e ao exibir |
| Alta | **Variável `{{senha}}`** (`$cliente->senha`) disponível nos templates: pode mandar a senha do portal por e-mail e grava no histórico. Indica que a senha é guardada de forma recuperável | `TemplateEscritorio.php:393`, `:430` | Remover a variável. Usar link de definição de senha com token de uso único (ver módulo 11) |
| Alta | **Verificação TLS desligada** no SMTP (`verify_peer=false`, `allow_self_signed=true`): permite MITM com captura da senha SMTP e dos e-mails | `app/lib/util/TMail.class.php:25-31` | Verificar o certificado. Permitir exceção só por configuração explícita |
| Alta | **Segredos em texto puro**: `email_config.password` e `escritorio.token_apmail` | `EmailConfig.php`; `2026-11-10-apmail.sql:7-8` | Criptografar em repouso (KMS ou chave da aplicação). Nunca devolver à UI |
| Média | **Senha SMTP enviada ao navegador**: `onEdit` faz `array_merge` do `email_config` e preenche o `TPassword` com o valor salvo (diferente dos tokens, que são ocultados) | `EscritorioForm.php:728-742` | Tratar a senha como os tokens: campo vazio e "deixe em branco para manter" |
| Média | **Teste de SMTP sem exigir Admin**, e a ação do diálogo é montada com o `$param` inteiro do formulário (que pode incluir senha e tokens digitados), serializado na URL da ação | `EscritorioForm.php:542-576` | Exigir permissão. Passar só o id |
| Média | **Fallback de SMTP para outro escritório** (primeiro configurado) | `MensagemService.php:580-583` | Falhar quando o escritório não tem SMTP |
| Média | **Assinatura HTML mantém `<style>`, `<a href="https://...">`, `<svg>` e atributos `style`**. Não é XSS no cliente de e-mail, mas a prévia renderiza o HTML **dentro da Curciol** sem iframe: CSS global pode alterar a página ("UI redress") e um SVG pode trazer vetores | `EmailAssinaturaService.php:24-25`, `:189-208`; `EscritorioForm.php:696-703` | Usar uma lista de permitidos (como `EmailHtmlLimpo`) e renderizar a prévia num iframe sandbox |
| Média | **ZIP sem limite de descompressão** (zip bomb) nem de número de entradas: `getFromIndex` grava tudo no disco temporário | `EmailAssinaturaService.php:283-301` | Limitar entradas, tamanho total descompactado e taxa de compressão |
| Média | **Anexo validado só pela extensão** (não pelo conteúdo/MIME). ZIP é aceito. Os anexos ficam fora da web, mas `download.php` serve `inline` para qualquer usuário logado (sem conferir escritório nem dono) | `EmailAnexoService.php:29-35`; `download.php:9-125` | Conferir o MIME real. Servir por id com checagem de permissão. Usar `attachment` |
| Média | **Pasta pública `assinaturas/` depende do `.htaccess` (Apache)**. Em nginx, ou se o `.htaccess` for ignorado, a pasta fica listável/executável | `assinaturas/.htaccess` | Servir as imagens por rota própria (ou storage de objetos) com regex de nome e `Content-Type` fixo |
| Média | **Ataque por armazenamento**: imagens e anexos nunca são apagados, cada upload cria arquivo novo e não há cota | `EmailAssinaturaService.php:6-8`; `EmailAnexoService.php:5-6` | Cota por escritório. Deduplicar por hash. Limpar órfãos (registros sem referência) |
| Baixa | **IDOR leve na prévia do template**: `TemplateEmailService::previa` busca `TemplateEscritorio::find($param['id'])` sem conferir o escritório (expõe nome da assinatura e anexos de outro escritório) | `TemplateEmailService.php:120`, `:146`, `:166` | Filtrar por escritório |
| Baixa | **Histórico APMail sem filtro por escritório**: as tabelas `apmail_*` não têm `escritorio_id`. Em instalação com vários escritórios, a conversa aparece em qualquer cliente que tenha o e-mail | `ApmailHistoricoService.php:128-149` | Incluir `escritorio_id` (ou tenant) nas tabelas do APMail |
| Baixa | **SQL montado por concatenação**: `'... WHERE id = ' . (int)` (seguro pelo cast) e `IN (implode(intval))` | `ApmailHistoricoService.php:108`; `ApmailUsuarioService.php:77` | Usar sempre parâmetros |
| Info (ok) | Defesa em camadas no corpo dos e-mails recebidos: limpeza por lista de permitidos, iframe sandbox sem scripts e CSP `default-src 'none'`. Imagens externas bloqueadas (sem pixel de rastreio). Links sem `href` | `EmailHtmlLimpo.php`; `ApmailConversaView.php:112-123` | Preservar |
| Info (ok) | Token APMail nunca vai ao navegador. Links `web+apmail` validados. Caminho de caixa anti open-redirect. `TopoAbrir` confere na hora | `EscritorioForm.php:743-749`; `LinkApp.php`; `TopoAbrir.php` | Preservar |

---

## 11. Performance e melhorias sugeridas
- **N+1 no envio e nos templates**:
  - `templatesDoAgendamento` faz `TemplateEscritorio::find` por template (`MensagemService.php:160-163`);
  - `templatePadrao` faz outro `find` por id;
  - `anexosDoTemplate` (EnvioEmailService/TemplateEscritorioForm) faz `EmailAnexo::find` por anexo.

  Carregar em lote.
- **Índices ausentes em produção**: `template_escritorio_anexo(template_escritorio_id)` e `mensagem_agendada_anexo(mensagem_agendada_id)` estão na migração, mas não no esquema de produção. A consulta por participantes depende de `ix_apmail_conversa_email_email` (existe). A subconsulta `ultima_mensagem_apmail_id` por conversa usa `ix_apmail_mensagem_conversa` (ok).
- **Envelope**: 1 requisição a cada 10 s por aba e por usuário, cada uma podendo chamar o APMail (cache de 10 s em arquivo temporário, por servidor). Melhorias:
  - ETag/304 (proposta R13);
  - cache compartilhado (Redis) no lugar de arquivos em `/tmp`;
  - push (SSE/WebSocket).
- **"Conferir no APMail" e "Ligar automaticamente"**: uma chamada HTTP por usuário, em sequência, dentro do request (timeout de 8 s cada). Trocar por `GET /api/integrations/users` (R12) ou rodar em job assíncrono.
- **Histórico**:
  - `conversa()` chama `conversas()` (até 500 linhas) só para validar uma conversa e, se não achar, faz outra consulta sem filtro. Trocar por uma consulta direta com EXISTS;
  - `caixasDoUsuario` pode chamar o APMail ao abrir o cadastro do cliente (latência de até 8 s se o APMail estiver lento). O spec dizia que a tela do cliente "nunca chama o APMail"; isso vale para os e-mails, não para o acesso.
- **Sincronização**:
  - um processo PHP por rodada, com `TTransaction::open/close` por consulta;
  - até 20 páginas × (1 + N conversas × até 40 páginas) chamadas;
  - não respeita o `Retry-After` de forma explícita.

  Para o novo sistema: job com backoff, métricas e alerta de `ultimo_erro` (hoje ninguém vê o erro; não há tela).
- **Centralizar**: a validação de texto e cor do botão está duplicada (`EmailMontagemService::texto/cor` e closures em `TemplateEmailService.php:58-59`). O HTML dos chips "(novo)" está duplicado (`EnvioEmailService.php:115-131`, `TemplateEmailService.php:167-182`). Há duas funções `emailsDoCliente` com regras diferentes.
- **UX**:
  - mostrar ao Admin o status da sincronização (`ultima_rodada_em`, `ultimo_erro`) e o alerta "caixas que o usuário de integração vê, mas o token não lê" (R17);
  - mostrar a assinatura nova na prévia antes de salvar;
  - registrar a **falha** de envio (hoje some com o rollback).
- **Fila de envio**: o SMTP síncrono dentro da transação segura o request e a conexão do banco. No novo sistema, usar fila (outbox) com status (PENDENTE/ENVIADO/FALHOU), retentativa com backoff e idempotência, para não duplicar.

---

## 12. Dúvidas abertas para o negócio

1. **SMTP de outro escritório como fallback.**
   - Contexto: escritório sem `email_config`.
   - Hoje: envia pelo primeiro SMTP configurado, de outro escritório (`MensagemService.php:580-583`).
   - Opções: (a) manter; (b) bloquear com erro; (c) ter um SMTP "da plataforma".
   - Muda: a validação do envio e se existe configuração global.

2. **Escritório dos templates × escritório do SMTP.**
   - Contexto: os templates oferecidos são os do escritório da **unidade logada**; o SMTP, a assinatura padrão e `url_sistema` são do escritório da **agenda**.
   - Opções: (a) tudo pelo escritório da agenda; (b) tudo pela unidade logada.
   - Muda: as consultas de templates e a regra multi-escritório.

3. **Ordem dos e-mails na conversa do APMail.**
   - Hoje: o código mostra do mais recente para o mais antigo; a documentação da tela e o commit `726d667` dizem "mais antigo em cima".
   - Opções: (a) cronológica (mais antigo em cima); (b) mais recente em cima.
   - Muda: o ORDER BY e a rolagem inicial.

4. **Limite real de consultas do APMail por token** (1.200/min no código, 300/min no spec).
   - Muda: a frequência do envelope, o cache e o paralelismo da sincronização.

5. **APMail com vários escritórios.**
   - Hoje: há um token efetivo e as tabelas não têm `escritorio_id`.
   - Pergunta: cada escritório terá seu próprio tenant e token no APMail?
   - Muda: o modelo de dados (`escritorio_id` nas tabelas `apmail_*`), o cursor por escritório e o filtro do histórico.

6. **Visibilidade por conversa** (regras do APMail como "só quem atende vê").
   - Hoje: a Curciol filtra só por caixa.
   - Opções: (a) aceitar; (b) esperar o endpoint `threads/visible` (R18).
   - Muda: a consulta do histórico e as chamadas à API.

7. **Registro de falhas de envio de e-mail.**
   - Hoje: o envio que falha na hora não deixa rastro, e o lembrete guarda só o `motivo`.
   - Pergunta: o negócio quer histórico das tentativas que falharam e um status por e-mail (enviado, falhou, rejeitado)?
   - Muda: a tabela de status e a fila.

8. **Variáveis `{{usuario}}` e `{{senha}}` nos templates.**
   - Pergunta: algum template em uso hoje manda credenciais por e-mail?
   - Muda: se é preciso um substituto (link de primeiro acesso) antes de remover as variáveis.

9. **Remover de verdade o envio sem SMTP autenticado (`smtp_auth = 'N'` → `mail()` do PHP)?**
   - Algum escritório usa?
   - Muda: se o novo sistema precisa suportar envio sem autenticação.

10. **Retenção de anexos e assinaturas** (hoje são eternos).
    - Pergunta: existe prazo de retenção (LGPD) ou cota?
    - Muda: a rotina de limpeza e o histórico (anexos de mensagens antigas deixariam de abrir).

---

## 13. Inventário de arquivos analisados
- **Services**: `app/service/EmailClient.php`, `EmailInterface.php`, `PHPMailerGatway.php`, `EnvioEmailService.php`, `EmailMontagemService.php`, `EmailAnexoService.php`, `EmailAssinaturaService.php`, `EmailUploadCampo.php`, `TemplateEmailService.php`, `ApmailApiService.php`, `ApmailEnvelopeService.php`, `ApmailErro.php`, `ApmailHistoricoService.php`, `ApmailSincronizacaoService.php`, `ApmailUsuarioService.php`, `IntegracaoAcessoService.php`, `MensagemService.php` (partes de e-mail), `MensagemAgendadaService.php`, `AmbienteService.php` (trechos).
- **Models**: `app/model/EmailAnexo.php`, `EmailAssinatura.php`, `EmailConfig.php`, `ApmailUsuario.php`, `TemplateEscritorioAnexo.php`, `TemplateEscritorio.php` (trechos de e-mail e variáveis), `Mensagem.php` (`get_template_formatado`).
- **Lib**: `app/lib/util/EmailHtmlLimpo.php`, `LinkApp.php`, `TMail.class.php`; `app/lib/include/builder/theme-builder/BuilderTemplate.js` (envelope, `CurciolAbrirApp`, `CurciolAbrirNotificacao`).
- **Controls**: `app/control/agendamentos/EnviarMensagemForm.php`, `configuracoes/TemplateEscritorioForm.php` (extras de e-mail), `configuracoes/EscritorioForm.php`, `configuracoes/ApchatUsuarioList.php` (APMail), `MailList.class.php`, `TopoAbrir.php`, `TopoNotificacoes.class.php` (cabeçalho), `pessoas/ApmailConversaView.php`, `pessoas/HistoricosAtendimentoCliente.php`, `atendimento/AtendimentoTimeLine.php`.
- **Raiz e pastas**: `download.php`, `engine.php` (permissões padrão), `assinaturas/.htaccess`, `files/.htaccess`.
- **Migrações**: `app/database/migrations/2026-11-09-email-assinatura-anexos.sql`, `2026-11-09-link-detalhe-e-botoes.sql`, `2026-11-10-apmail.sql`, `2026-11-12-abrir-pelo-app.sql`, `2026-11-12-apmail-historico.sql`. Esquema conferido em `E:\Projetos\Curciol Node\docs\banco\curciol-schema.sql` (grep).
- **Docs**: `docs/superpowers/specs/2026-11-09-assinatura-anexos-email-design.md`, `docs/superpowers/specs/2026-11-12-apmail-historico-design.md`, `docs/apmail-app-links/TAREFA-APMAIL-APP-E-LINKS-CURCIOL.md`. Os planos correspondentes foram só listados.
- **Testes** (nomes e asserções por grep): `tests/email/*` (AnexoService, AssinaturaService, EnviarEmailForm, EnvioEmail, EscritorioAssinatura, EstruturaEmail, MontagemEmail, TelasEmail, TemplateEmailForm) e `tests/apmail/*` (ApmailConversaTela, ApmailHistoricoEsquema, ApmailHistorico, ApmailMensagensApi, ApmailSincronizacao, Apmail, ApmailUsuarioLigar, EmailHtmlLimpo).
- **Git**: `git log` dos services principais (commits `7ac8f2d`, `cd71906`, `8f6525d`, `85aa92c`, `766a371`, `726d667`, `ed7c626`, `e3c93a1`).
- **Não abertos**, por regra: `app/config/apmail.php`, `ambiente.php` e os demais arquivos de configuração com segredos. Só foram citadas as chaves lidas no código: `historico_somente_emails` e `ambiente`.
