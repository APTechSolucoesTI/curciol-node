# Módulo: 08 — WhatsApp (APChat) e templates de mensagem

> Fonte: `E:\Projetos\Curciol` (branch main = produção, commit cb1ef83). Toda afirmação cita a fonte como `caminho/arquivo.php:linha` ou `commit <hash>`.
> Nenhuma senha, token, IP de servidor ou dado pessoal real foi copiado. Arquivos de configuração (`app/config/apchat.php`, `ambiente.php`) só são citados pelas **chaves** lidas no código.
> Convenção: **[RN]** = regra de negócio a preservar; **[FW]** = detalhe do Adianti (não precisa reproduzir); **[BUG/GAMBI]** = defeito ou gambiarra, com recomendação.

---

## 1. Visão geral

### 1.1 Propósito
O módulo liga a Curciol ao **APChat** (plataforma de atendimento por WhatsApp da APTech, multi-empresa — a Curciol é o *tenant* 21) e cuida das **mensagens de WhatsApp do agendamento** e dos **templates** (WhatsApp; o lado do e-mail está no módulo 09). Frentes:

1. **Envio de WhatsApp** do agendamento pela API externa do APChat (texto livre, template aprovado da Meta, mensagem com botões `/sendButtonWABA`).
2. **Resposta SIM/NÃO** do cliente à confirmação: um cron lê a conversa no banco do APChat e confirma/cancela o agendamento, mandando a resposta automática.
3. **Lembretes agendados** (mensagem_agendada) enviados por cron.
4. **Entrega** (tiques do WhatsApp) e aviso de “não entregue em 24 h”.
5. **Sincronização de contatos** Curciol → APChat (um contato do APChat por número de telefone), com **espelho + triggers de proteção** no banco do APChat, **fila de reenvio**, **troca de número** (transferência de histórico), **conciliação** e tela de **contatos sem vínculo**.
6. **Leitura do APChat** para a Curciol: balão de notificações no topo (tickets abertos/pendentes + chat interno), histórico de atendimentos do WhatsApp no cadastro do cliente, visibilidade de tickets pela mesma regra do APChat, abertura pelo app instalado (`web+apchat://`).
7. **Webhook** do APChat (só “campainha” do balão).
8. **Templates da Meta** (importação pela Graph API, aprovação, envio pelo canal oficial).
9. **Modo homologação** (nada sai, exceto consultas e o número de teste).

### 1.2 Arquitetura (dois bancos + API)
São **dois bancos PostgreSQL distintos** e **uma API HTTP**:

```mermaid
flowchart LR
  subgraph Curciol[Servidor Curciol]
    PHP[PHP / cron cmd.php]
    DBC[(banco curciol\npublic.*)]
  end
  subgraph APChat[Servidor APChat - multi-tenant]
    API[API externa\n/v2/api/external/<uuid-integracao>]
    DBA[(banco do APChat\npublic.Contacts, Tickets, Messages...\nschema curciol: espelho, log, f_*)]
    TRG{{triggers em public.Contacts\nproteger_contato / proteger_exclusao\ncontato_novo / contato_novo_espelho}}
  end
  Meta[Graph API Meta\ngraph.facebook.com]
  PHP -- "POST JSON + Bearer (envio, contatos)" --> API
  PHP -- "PDO direto (usuário 'curciol'):\nSELECT f_*(), INSERT/UPDATE curciol.contato,\ncurciol.transferir_contato()" --> DBA
  API -- "webhook POST ?chave=" --> PHP
  PHP -- "GET message_templates (token do canal lido em f_waba)" --> Meta
  DBA --- TRG
  PHP --- DBC
```

- **API** (escrita de mensagens e contatos): endereço `escritorio.url_apchat` (formato `https://<host>/v2/api/external/<uuid-da-integração>`), token `escritorio.token_apchat` (`app/control/configuracoes/EscritorioForm.php:279`; `app/service/ApchatApiService.php:313-316`).
- **Banco do APChat** (leitura de tickets/mensagens/atendentes e escrita só no schema `curciol`): conexão PDO direta configurada em `app/config/apchat.php` (fora do git). Chaves lidas: formato antigo `host, port, name, user, pass`; formato novo `servidores => [<host da URL da API> => {host, port, name, user, pass}]`; e `historico_somente_numeros` (homologação) (`app/service/ApchatBancoService.php:17-22,93-104,182-188`). O banco é escolhido **pelo host da URL da API do Escritório**: trocou a URL, trocou o banco (`ApchatBancoService.php:83-104`).
- **Não há banco compartilhado nem dblink**: a trigger antiga com dblink para a Curciol foi removida porque travava ~2 min cada edição (`app/database/apchat/2026-11-03-schema-curciol.sql:6-7,19-21`). A comunicação APChat → Curciol é **só pelo webhook**; o resto é a Curciol puxando (polling) do banco do APChat.
- A Curciol só enxerga o próprio tenant: funções `curciol.f_*` `SECURITY DEFINER` filtradas por `curciol.tenant()` (`app/database/apchat/2026-11-13-curciol-funcoes.sql:17-23,43,81-93`).

### 1.3 Atores / perfis
- **Admin**: configura URL/token/URL da tela do APChat (só Admin altera e testa tokens — commit 271fafa; `EscritorioForm.php` `segredosAoSalvar`), tela “Usuários das integrações” (`app/control/configuracoes/ApchatUsuarioList.php:10`).
- **Admin e Financeiro** (+ usuários do grupo “Financeiro do agendamento” por permissão individual): “Contatos sem vínculo”, conversa e vincular (`app/database/migrations/2026-11-06-apchat-sem-vinculo-permissoes.sql`).
- **Quem acessa ClienteForm** ganha `ApchatTicketView` (`2026-11-10-apchat-ticket-permissao.sql`).
- **Usuário comum**: envia WhatsApp pela cortina do agendamento (módulo 02), vê o balão do topo e o histórico do cliente se estiver vinculado a um atendente do APChat.
- **Cliente final**: recebe WhatsApp e responde SIM/NÃO (digitado ou por botão).
- **Sistema/cron**: `ApchatRespostaService::vigiar` (1 min) e `ApchatFilaService::processar` (5 min).

### 1.4 Menus e telas (`menu.xml:216,232-241,445`)
| Menu | Classe | Tipo |
|---|---|---|
| Configurações › Template | `TemplateEscritorioHeaderList` / `TemplateEscritorioForm` | lista + formulário (cortina) |
| Configurações › APChat › Contatos sem vínculo | `ApchatContatoSemVinculoList` → `ApchatContatoConversaView` → `ApchatVincularForm` | lista, cortina, janela |
| Configurações › APChat › Integração contatos | `ApchatContatoList` → `ApchatContatoFormView` | lista + janela |
| Administração › Usuários das integrações | `ApchatUsuarioList` | formulário em grade |
| (topo) balão APChat | `TopoNotificacoes`, `TopoAbrir` | JSON/ícone |
| (cadastro do cliente) histórico WhatsApp | `ApchatTicketView` | cortina |
| (agendamento) Enviar mensagem | `EnviarMensagemForm` (ver módulo 02 para a tela; regras de envio aqui) | cortina |

---

## 2. Entidades e dados

Tipos conferidos em `docs/banco/curciol-schema.sql` (produção).

### 2.1 `mensagem` (model `Mensagem`, `app/model/Mensagem.php`) — histórico de cada envio (WhatsApp e e-mail)
| Campo | Tipo | Obrig. | Default | Significado |
|---|---|---|---|---|
| id | serial | S | | |
| agendamento_id | int FK agendamento (fk_message_1) | S | | |
| template_escritorio_id | int FK template_escritorio (fk_message_2) | N | | template usado; **NULL quando o “Manual” deixou de ser confirmação** (RN-WA-014) ou template excluído |
| system_user_id | int | S | | quem enviou (no lembrete: quem agendou) |
| titulo | text | N | | título (WhatsApp: só histórico) |
| template | text | N | | **texto final enviado** (com variáveis trocadas; com botões termina em `[Sim]  [Não]`) |
| enviado_em | timestamp | N (sem default no banco) | preenchido pelo ORM (`CREATEDAT = 'enviado_em'`, `Mensagem.php:9`) | **[FW]** no novo sistema: `DEFAULT now()` |
| tipo_mensagem | text | | | `WHATSAPP` ou `EMAIL` |
| destino | text | | | número canônico 55+DDD+9+número, ou e-mail |
| retorno | text | | | corpo da resposta da API do APChat |
| resposta | varchar(20) | N | NULL = aguardando | `SIM`, `NAO`, `ATENDENTE`, `SUBSTITUIDA`, `ENCERRADA` (`ApchatRespostaService.php:23-29`) |
| resposta_texto | text | | | texto(s) do cliente (≤2000) |
| respondido_em | timestamp | | | hora da mensagem decisiva do cliente |
| resposta_obs | text | | | explicação legível |
| assinatura_id | int | | | e-mail (módulo 09) |
| entrega | char(1) CHECK A/E/N | N | | A=aguardando, E=entregue (2 tiques), N=não entregue em 24 h |
| entrega_em | timestamp | | | |
| apchat_mensagem_id | text | | | id/messageId (ou wamid) no APChat |
| apchat_ticket_id | bigint | | | ticket devolvido pela API |
Índices: `ix_mensagem_apchat_ticket` (parcial), `ix_mensagem_entrega_aguardando (enviado_em) WHERE entrega='A'`, `mensagem_esperando_resposta_idx (enviado_em) WHERE resposta IS NULL`. Auditoria: `SystemChangeLogTrait` (`Mensagem.php:15`).

### 2.2 `mensagem_agendada` (model `MensagemAgendada`) — lembrete agendado
id serial; agendamento_id int NOT NULL FK **ON DELETE CASCADE**; template_escritorio_id FK **ON DELETE SET NULL**; mensagem_id FK mensagem **ON DELETE SET NULL** (a mensagem gerada); system_user_id; tipo_mensagem varchar(20) NOT NULL; destino varchar(200) NOT NULL; titulo text; texto text NOT NULL (ainda com variáveis); enviar_em timestamp NOT NULL; situacao varchar(20) default `PENDENTE` (`PENDENTE|ENVIADA|CANCELADA|FALHOU`, `MensagemAgendada.php:9-12`); tentativas int default 0; motivo text; processado_em; criado_em default now(); assinatura_id. Índices: `mensagem_agendada_pendente_idx (enviar_em) WHERE situacao='PENDENTE'`, por agendamento.

### 2.3 `mensagem_agendada_anexo`, `mensagem_anexo`, `template_escritorio_anexo`
Ligações N:N com `email_anexo` (só e-mail — módulo 09). `mensagem_anexo.mensagem_id` ON DELETE CASCADE; `template_escritorio_anexo` tem `ordem int default 0`, ON DELETE CASCADE.

### 2.4 `mensagem_acao` / `template_acao` — **legado Z-API (links como botões)**
id, mensagem_id / template_escritorio_id NOT NULL, url, label. Desde commit b9f91cb (03/11/2026) as ações **não vão mais na mensagem** e o campo fica escondido no formulário (`TemplateEscritorioForm.php:291,297-299`), mas o form ainda grava/apaga `template_acao` (`TemplateEscritorioForm.php:418-430`). **Recomendação: não migrar** (apenas importar para histórico, se quiser).

### 2.5 `template_escritorio` (model `TemplateEscritorio`, `app/model/TemplateEscritorio.php`)
| Campo | Tipo | Default | Significado |
|---|---|---|---|
| id | serial | | |
| escritorio_id | int NOT NULL | | multi-escritório |
| chave | text NOT NULL | | código (`TEMPLATE_<uniqid>`, `META_<uniqid>`, ou chaves do sistema como `EMAIL_CREDENCIAIS`, `WHATSAPP_RESPOSTA_SIM/NAO`) |
| descricao | text NOT NULL | | **“Nome”** na tela (maiúsculas forçadas) |
| observacao | text | | “Descrição” livre (18/11) |
| habilitado | char(1) | 'T' | T/F |
| template | text | | corpo |
| titulo | text | | assunto do e-mail / título do WhatsApp (vai em negrito na 1ª linha) |
| tipo_template | text | | `EMAIL` / `WHATSAPP` |
| readonly | char(1) | 'F' | template do sistema: não apaga e não muda de canal |
| categoria | varchar(20) | | `CONFIRMACAO`, `CONFIRMADO`, `CANCELAMENTO`, `LEMBRETE`, `OUTROS`; NULL = template da Meta importado sem botões aguardando o usuário |
| respostas_confirmar / respostas_cancelar | text | | lista, uma por linha |
| ignorar_maiusculas | char(1) | 'T' | ignora maiúsculas **e acentos** |
| template_confirmado_id / template_cancelado_id | int FK self ON DELETE SET NULL | | resposta automática |
| assinatura_modo, assinatura_id, botao_confirmar_*/botao_cancelar_* | | | e-mail (módulo 09) |
| origem | varchar(10) CHECK CURCIOL/META | 'CURCIOL' | |
| meta_nome (512), meta_idioma (20), meta_id (64), meta_waba_id (64), meta_status (30), meta_categoria (30), meta_formato (20: NAMED/POSITIONAL), meta_componentes (text JSON), meta_sincronizado_em | | | dados do template da Meta |
| rodape | varchar(60) | | |
| botoes | text | | um por linha |
| data_criacao/criacao_user_id/data_modificacao/modificacao_user_id | | | auditoria (CREATEDAT/UPDATEDAT) |
Índice único `template_escritorio_meta_unico (escritorio_id, meta_waba_id, meta_nome, meta_idioma) WHERE origem='META'`.

Rótulos das categorias (18/11, commit cb1ef83; códigos gravados iguais) — `TemplateEscritorio.php:30-37`:
`CONFIRMACAO`=“Confirma/Cancela Agendamento”, `CONFIRMADO`=“Confirmado”, `CANCELAMENTO`=“Cancelado”, `LEMBRETE`=“Lembrete”, `OUTROS`=“Outros”.
Constantes: `BOTOES_MAX=2`, `BOTAO_MAX=20` caracteres, `RODAPE_MAX=60` (`TemplateEscritorio.php:43-46`).

### 2.6 `apchat_contato_log` (model `ApchatContatoLog`) — uma linha por tentativa de sincronização
pessoa_id int NOT NULL, origem varchar(30) (`CADASTRO_CLIENTE|SINCRONIZAR_TODOS|FILA|CONTATOS_SEM_VINCULO|CONCILIACAO`), operacao varchar(20) (`CREATE|UPDATE|NENHUMA|TRANSFERENCIA`), situacao varchar(20) (`SUCESSO|PENDENTE|ERRO|IGNORADO`), numero, numero_anterior varchar(20), apchat_contato_id, http_status, mensagem text (≤2000), data_criacao default now(), usuario_id. Índice `(pessoa_id, id DESC)`. Fonte `ApchatContatoLog.php:13-27`, `APChatContactService.php:1560-1575`.

### 2.7 `apchat_contato_view` (view; model `ApchatContatoView`, IDPOLICY max, só leitura)
Uma linha por pessoa: normaliza os telefones de `pessoa_contato` igual a `normalizarTelefone`, resume `numeros`, `com_id`, número principal, idapchat; colunas `nome, tipo_pessoa_id, cpf_cnpj, email, telefone, ultima_sincronizacao, ultima_operacao, situacao (IGNORADO se nenhum número válido; SUCESSO se todos os números têm idapchat; …), mensagem, numero_apchat, apchat_contato_id` (`curciol-schema.sql:326+`; migração `2026-11-03-apchat-contato-view-situacao.sql`).

### 2.8 `apchat_fila` — fila de reenvio
id; motivo varchar(20) (`ENVIO|TRANSFERENCIA`); numero varchar(20) NOT NULL; pessoa_id; contato_antigo_id; numero_antigo; tentativas default 0; proxima_tentativa default now(); ultimo_erro; criado_em; atualizado_em. Único `uk_apchat_fila_pendente (motivo, numero, COALESCE(contato_antigo_id,0))`; índice por proxima_tentativa.

### 2.9 `apchat_contato_ignorado`
contato_id int (PK, id do contato no APChat), numero, nome(255), usuario_id, criado_em. “Ignorar” na tela sem vínculo.

### 2.10 `apchat_usuario` (model `ApchatUsuario`) — usuário Curciol ↔ atendente APChat
system_user_id NOT NULL, apchat_usuario_id, apchat_servidor varchar(255) (host da URL da API; NULL = vínculo antigo, vale para qualquer), avisos char(1) default 'S' CHECK S/N, mostrar_abertos char(1) default 'N', atualizado_em. Único `(COALESCE(apchat_servidor,''), apchat_usuario_id) WHERE apchat_usuario_id IS NOT NULL` → um atendente só pode estar ligado a um usuário por servidor.

### 2.11 `apchat_webhook_evento`
id bigint, recebido_em default now(), ip text, metodo text (o `method` do evento), ticket_id bigint, de_mim boolean. **Nunca guarda texto, contato nem tokens** (commit 313add4). Retenção 3 dias. Índice por recebido_em.

### 2.12 Colunas em outras tabelas (ponto de contato)
- `escritorio`: `token_apchat`, `url_apchat`, `url_tela_apchat` (tela web; padrão `https://app.apchat.com.br`, `ApchatApiService.php:323`), `webhook_apchat_chave`, `webhook_apchat_ips` (ver módulo 11 para o cadastro).
- `pessoa.idapchat`, `pessoa_contato.idapchat` (id do contato no APChat), `pessoa.aceita_receber_mensagen_whatsapp` char(1) default 'F' (**autorização LGPD de WhatsApp e e-mail**). Ver módulo 01.

### 2.13 `whatsapp_config` (model `WhatsappConfig`) — **legado Z-API, morto**
escritorio_id, phone, status, api_token, api_key. Usado só por `WhatsAppClient`/`ZApiGatway`/`WhatsAppInterface`, que **não são chamados por nenhum outro arquivo** (grep). **Não migrar.**

### 2.14 Lado APChat — schema `curciol` no banco do APChat
- `curciol.contato` (**espelho**): contato_id int PK (= `Contacts.id`), nome, numero(30), email, cpf (só dígitos), primeiro_nome, ultimo_nome, razao_social, nascimento (texto aaaa-mm-dd), ligado bool default true (false = ex-contato travado), atualizado_em (`2026-11-03-schema-curciol.sql:56-76`).
- `curciol.log`: id, quando, acao (`EDICAO_BLOQUEADA`, `EXCLUSAO_BLOQUEADA`, `TRANSFERENCIA`, `TRANSFERENCIA_PARCIAL`, `NOVO_LIGADO`, `NOVO_SEM_VINCULO`), contato_id, contato_novo_id, detalhe.
- Funções de leitura (SECURITY DEFINER, tenant fixo): `f_contatos(ids, numeros)`, `f_tickets(ids, contatos, abertos)` (une `Tickets` e `TicketsAntigo`, coluna `arquivado`), `f_mensagens(tickets, contatos, desde, ate)` (une `Messages`/`MessagesAntigo`, coluna `arquivada`), `f_filas`, `f_canais`, `f_atendentes` (id, name, email, inactive, profile, configs, ver_todos), `f_filas_atendentes`, `f_canais_atendentes`, `f_carteiras(contatos)`, `f_configuracoes()` jsonb, `f_chat_nao_lidas(usuarios)`, `f_integracao(uuid)` bool (a integração `ApiConfigs.id` é do tenant e ativa), `f_waba(uuid)` (canal da integração: canal_id, canal, tipo, waba_id, **token da Meta**, versão), `dependencias()`, `conferir()` (`2026-11-13-curciol-funcoes.sql:81-366`).
- Motivo das funções (13/11): visões e triggers com `UPDATE OF col`/`WHEN` prendiam colunas e **quebravam as migrações do APChat**; corpo plpgsql não prende (`2026-11-13-curciol-funcoes.sql:10-15`). Colunas que somem viram NULL (`_defs/_sel`).
- Triggers em `public."Contacts"` (todas engolem erro com WARNING — nunca impedem o APChat de gravar):
  - `trg_curciol_proteger_contato` BEFORE UPDATE: se o contato está no espelho, qualquer mudança em name/number/email/cpf/firstName/lastName/businessName/birthdayDate que **não** seja igual ao espelho (ou se `ligado=false`) é revertida para OLD; cidade/estado/cep sempre revertidos; log `EDICAO_BLOQUEADA` (`2026-11-03-schema-curciol.sql:84-155`).
  - `trg_curciol_proteger_exclusao` BEFORE DELETE: contato no espelho **não é excluído** (RETURN NULL), log `EXCLUSAO_BLOQUEADA` (`:238-262`).
  - `trg_curciol_contato_novo` BEFORE INSERT: se o número (ou variante com/sem 9) é de um contato ligado, o novo já nasce com os dados da Curciol; `trg_curciol_contato_novo_espelho` AFTER INSERT: entra no espelho (log `NOVO_LIGADO`), senão log `NOVO_SEM_VINCULO` (`2026-11-10-curciol-contato-novo-e-visoes.sql:9-13,73-136`).
- `curciol.transferir_contato(antigo, novo)`: trava os dois (FOR UPDATE), move tudo que referencia `Contacts` (FKs lidas do catálogo, deduplica tags e carteiras) e o histórico arquivado, tira o antigo do espelho e só o exclui se nada mais apontar para ele; devolve um resumo texto (`2026-11-03-schema-curciol.sql:158-235`).
- Papel do banco usado pela Curciol (`curciol` na produção): EXECUTE nas funções, SELECT nas visões, CRUD só em `curciol.contato` (`:275-279`; `2026-11-13-curciol-funcoes.sql:593-600`).

---

## 3. Telas e funcionalidades

### 3.1 `TemplateEscritorioHeaderList` (lista)
- Filtro fixo: templates do escritório da unidade logada (`escritorio_id IN (SELECT id FROM escritorio WHERE system_unit_id = userunitid)`) e **sem os da Meta com `meta_status='REMOVIDO'`** (`TemplateEscritorioHeaderList.php:69-72`; `ApchatWabaService.php:348-351`).
- Filtros no cabeçalho (cada um dispara a busca): Categoria, Tipo (EMAIL/WHATSAPP), Origem (Curciol/Meta), Nome (`unaccent ilike`), Habilitar (Sim/Não). Ordem padrão `id desc`, 20 por página.
- Colunas: Categoria (vazia = “Sem categoria” em vermelho), Tipo, Origem (etiqueta “Curciol” ou “Meta” + situação colorida: verde aprovado, amarelo PENDING/IN_APPEAL, vermelho o resto — `:296-308`), Nome, Respostas (`TemplateRespostaService::colunaDaLista`: na confirmação WhatsApp mostra `<resposta> → <template>` ou “sem template”; nos outros, “Resposta ao X de Y”), Habilitar (Sim/Não).
- Ações: Editar; Deletar (oculto se `readonly='T'`). Delete: recusa readonly (“Esse template não pode ser apagado”), recusa outra unidade (“Template de outra unidade”), recusa se for resposta automática de alguma confirmação (`exigirSemUso`), zera `mensagem.template_escritorio_id`, apaga `template_acao`, apaga (`:244-294`).
- Botões: Novo, Atualizar, Limpar filtros, **Importar da Meta** (`onImportarMeta`, `:311-340`): mensagem `Templates da Meta: N novo(s), N atualizado(s)[, N excluído(s) na Meta e retirado(s) da lista].`; com avisos, TMessage warning “Ficaram desabilitados:” + lista.

### 3.2 `TemplateEscritorioForm` (cortina 85%)
Campos: Categoria* (combo com opção vazia; padrão CONFIRMACAO), Nome* (`descricao`, maiúsculas), Tipo* (E-mail/WhatsApp; padrão EMAIL), Descrição (`observacao`), aviso “usado em” e bloco Meta, quadro de variáveis, Assunto do e-mail / Título, Habilitar* (Sim/Não, padrão Sim), Template (editor HTML, e-mail) ou Corpo (`template_whatsapp`, texto), Rodapé (máx 60), aviso de botões, Botão 1 (placeholder “Ex.: Sim”) e Botão 2 (“Ex.: Não”) (máx 20 cada), extras do e-mail (módulo 09), **Respostas do cliente**: “Resposta que confirma o agendamento:”* (padrão `Sim`), “Resposta que cancela o agendamento:”* (padrão `Não`), switch “Ignorar maiúsculas, minúsculas e acentos” (padrão ligado), “Template enviado depois de confirmar (categoria Confirmado)”* e “…depois de cancelar (categoria Cancelado)”* (combos filtrados por WhatsApp + categoria + habilitado + escritório do usuário, `TemplateRespostaService::criteriaDoRamo`) cada um com link “Criar novo template”.
- Comportamento dinâmico: respostas, aviso de botões e Botões **só aparecem com Categoria = CONFIRMACAO e Tipo = WHATSAPP** (`TemplateEscritorioForm.php:238-245`); Rodapé só no WhatsApp; Corpo x editor HTML conforme Tipo (`onChangeTipo`, `:284-311`).
- Aviso dos botões (texto exato): “Até 2 botões com até 20 caracteres, cada um uma das respostas que confirmam ou cancelam (abaixo). Com botões, a mensagem só sai pelo canal oficial do WhatsApp (WABA) e só chega a quem escreveu nas últimas 24 horas.” (`:193-194`).
- Prévia (“Mostrar prévia”/“Ocultar prévia”/“Atualizar prévia”; atualiza 800 ms após digitar): WhatsApp → `TemplateWhatsappPreviaService::previa` (balão estilo WhatsApp, hora fixa 12:00, botões com ícone de resposta, variáveis destacadas, *negrito*, _itálico_, ~riscado~, tudo escapado) (`:698-712`; `TemplateWhatsappPreviaService.php`).
- Template da Meta em edição: bloco verde com Nome na Meta, Idioma, Categoria na Meta, Situação (atual), Importado em, Botões Sim/Não e “Não pode ser enviado: <problema>”; Tipo, Título, Rodapé, Botões desabilitados e Corpo readonly (`:715-738`).
- **onSave** (`:313-451`): ver RN-TPL-*. Sucesso: toast “Registro salvo” e volta para a lista.
- **Criar novo template de resposta** (janela 60%): Descrição* (maiúsculas), Mensagem*, variáveis clicáveis; grava WHATSAPP, categoria do ramo, habilitado, título = descrição, e já seleciona no combo; toast “Template criado e escolhido para esta resposta.” Erros: “Informe a descrição.”, “Escreva a mensagem.” (`:751-857`).

### 3.3 `ApchatContatoList` — “Integração Contatos APChat”
- Fonte `apchat_contato_view`. Filtros (cortina e cabeçalho): Nome, Situação no APChat (`NUNCA`=Nunca sincronizado (sem log), `SUCESSO`=Sincronizado, `PENDENTE`=Pendente (telefone alterado), `ERRO`=Erro, `IGNORADO`=Não sincronizado), Documento, E-mail, Telefone, busca global. Colunas: Código, Nome, CPF/CNPJ (máscara), Telefone, Email, Situação (selo colorido), Última sincronização (dd/mm/aaaa hh:mm), Detalhe (70 caracteres + title). Exportação CSV/PDF/XLS (`ApchatContatoList.php:133-212,385-415,696-880`).
- Aviso no topo se houver itens na fila: “Na fila (N): envios ao APChat que falharam e são refeitos sozinhos a cada poucos minutos.” + até 5 itens (`:263-284`).
- **Sincronizar todos** (RN-CT-010): pergunta com o total de pessoas; lotes de **100** pessoas por requisição AJAX encadeada; painel de progresso fixo (Criados, Atualizados, Já iguais, Com erro (na fila), tempo); se interrompido, oferece “Continuar de onde parou” / “Recomeçar do início” (posição guardada em sessão). Fim: TMessage com contagens por `situação|operação` (`:420-625`).
- Ação Visualizar → `ApchatContatoFormView` (janela 80%): dados na Curciol, “Enviado ao APChat” (corpo montado), “No APChat agora” (consulta ao vivo `showcontact`), últimas 10 sincronizações (`ApchatContatoFormView.php`).

### 3.4 `ApchatContatoSemVinculoList` — “Contatos do APChat sem vínculo com a Curciol”
- Lê o banco do APChat (`ApchatBancoService::listar`). Combo Situação: `SEM_VINCULO` (padrão) / `VINCULADOS` (id ou número já na Curciol) / `IGNORADOS`. Filtros somam: nome, número, criado de/até, última mensagem, atendente, fila; busca global (só dígitos → número; senão nome). Colunas: Nome no APChat, Número (formatado), Criado em, Última mensagem (“sem conversa” sem ticket; data + 70 caracteres), Último atendente, Fila; ordenação só pelas colunas permitidas; padrão `createdAt DESC`. Grupos ficam de fora. CSV com proteção contra fórmula (prefixa `'` se começar com `= + - @ TAB CR`) (`ApchatContatoSemVinculoList.php:218-223,330-352`).
- Erro de leitura: “Não foi possível ler o APChat agora. <erro>”.
- Lupa → `ApchatContatoConversaView` (cortina 65%): nome, número, criado em; cadastros da Curciol que já têm o número; ações **Criar novo cadastro** (Cliente, Parte contrária, Fornecedor, Parceiro, Profissional, Representante legal — abre o form com `apchat_numero`/`apchat_nome`), **Vincular a um cadastro existente**, **Trocar o número de um contato**, **Ignorar** (pergunta) / **Voltar para a lista**; botão “Abrir no APChat” do ticket mais recente; conversa só leitura (até 3000 mensagens de todos os tickets, inclusive arquivados). Sem número: aviso “Contato sem número… não dá para vincular”.
- `ApchatVincularForm` (janela 60%): modo **vincular** (Cadastro*, Nome do contato, Descrição, Principal) ou **trocar** (Cadastro*, “Contato que recebe este número”* — contatos com telefone da pessoa); troca exige confirmação `PessoaContatoService::mensagemTrocaDeNumero` (“Confirmar a troca”/“Cancelar”). Resultado em toast (“Número vinculado ao cadastro.”/“Número trocado.” + “APChat: <msg>” em warning se ERRO/PENDENTE).

### 3.5 `ApchatUsuarioList` — “Usuários das integrações” (só Admin)
Uma linha por usuário ativo: atendente do APChat (combo), avisos (notificações), e a parte APMail (módulo 09). Salvar recusa o mesmo atendente para dois usuários (“O mesmo usuário do APChat foi escolhido para mais de um usuário da Curciol.”); “Ligar automaticamente” (RN-US-001). Toast “Usuários das integrações salvos”.

### 3.6 `ApchatTicketView` (histórico do cliente, cortina 70%)
Topo: avatar, nome, `#ticket · número · canal · atribuído`; Abertura, Encerramento, Fila, Profissional (= atribuído + quem escreveu); botão “Abrir no APChat” (bloqueado com motivo se `IntegracaoAcessoService::bloqueioApchat`); conversa só texto. Erros: “Você não tem acesso a este atendimento no APChat.”, “Este atendimento do WhatsApp não é deste cliente.” (`ApchatHistoricoService.php:484-496`).

### 3.7 Balão do topo (`TopoNotificacoes`, `ApchatBalaoService`, `TopoAbrir`)
Navegador pede a cada **5 s** (só com a aba visível; `application.ini general.verify_messages_menu` desligado = sem atualização) (`ApchatBalaoService.php:183-187`). Abas: **Abertos** (status open com o atendente), **Pendentes** (status pending visíveis pela regra do APChat, exceto números aguardando SIM/NÃO), **Chat interno** (não lidas). Máx. 20 itens por aba. Cada item: contato (ou número), canal, fila, atendente, última mensagem (80 caracteres, sem a assinatura `*Nome*:` se nossa; `[arquivo]` sem texto), “aguardando” + nº de mensagens do cliente desde a nossa última. Contador = tickets aguardando + mensagens não lidas do chat.

---

## 4. Regras de negócio

### 4.A Envio de WhatsApp do agendamento (sigla WA)

**RN-WA-001 — Autorização LGPD.** Nenhuma mensagem (WhatsApp ou e-mail, imediata ou agendada, nem resposta automática) sai se `pessoa.aceita_receber_mensagen_whatsapp <> 'T'` do cliente do agendamento. Mensagem: “O cliente não autorizou receber mensagens. Para enviar, clique em Visualizar cliente, ative a autorização e salve.” Fonte `MensagemService.php:58,429-441,448`; commit bc8c03f. A sincronização de contatos **não** olha essa autorização (`APChatContactService.php:6-9`).

**RN-WA-002 — Categoria por estado.** Agendado → só templates `CONFIRMACAO`; Confirmado → só `LEMBRETE`; qualquer outro estado → nada envia (“Só é possível enviar mensagem com o agendamento Agendado ou Confirmado.”). Template padrão pré-selecionado = o primeiro (por id) da categoria. Validado também no servidor (POST montado): template ausente ou de outra categoria → “Escolha um template de <rótulo da categoria>.” Fonte `MensagemService.php:115-185`; commit 933fc25.

**RN-WA-003 — Lista de templates do envio.** Só do canal pedido, do escritório da unidade logada, `habilitado='T'`, exceto `EMAIL_CREDENCIAIS`; rótulo `<Categoria> - <descrição>[ (Meta)]`, ordem id (`MensagemService.php:82-112`).

**RN-WA-004 — Manual.** Com “Manual” o usuário edita o texto (variáveis trocadas no envio). Template da Meta **não aceita Manual** (“Template da Meta não pode ser alterado no envio…”; na tela o switch fica desabilitado). Na confirmação com Manual, o texto **tem de continuar citando uma das respostas válidas** como palavra inteira (sem tags HTML; respeitando ignorar maiúsculas/acentos); senão erro “A mensagem de confirmação precisa continuar pedindo uma das respostas do template.” (`MensagemService.php:131-152,191-212`; `EnviarMensagemForm.php:521-526`).

**RN-WA-005 — Template registrado.** `mensagem.template_escritorio_id` = id do template, exceto confirmação Manual sem nenhuma resposta citada (aí NULL → a mensagem **não entra** no fluxo de resposta). Template de confirmação sem respostas definidas conta como registrado (`MensagemService.php:191-212`).

**RN-WA-006 — Destino (produção).** O contato é escolhido numa lista dos contatos do cliente (`pessoa_contato`, principal primeiro, rótulo `Nome | Telefone | Descrição [principal]`, mais “Dados do cadastro” se o telefone do cadastro não estiver nos contatos). O servidor só aceita chave da lista (“Escolha o contato que vai receber a mensagem.”) e só número do próprio cliente (Dados ou contatos, com/sem 9): senão “Escolha um contato deste cliente para receber a mensagem.” Vazio → telefone do cadastro. Número inválido → “Número de WhatsApp inválido: X. Use DDD + número.” O destino gravado é o **canônico** (com o 9) (`MensagemService.php:219-264,309-355`; commit 8d72c36).

**RN-WA-007 — Destino (homologação).** Ver RN-AMB-*: com número de teste configurado, sempre ele (campo travado); sem, obrigatório digitar (“Ambiente de teste: digite o número que vai receber a mensagem (o do cliente não é permitido).”) e o digitado não pode ser do cliente (“Ambiente de teste: este número é do cliente <nome>. Digite um destino de teste.”) (`MensagemService.php:54-55,309-355`).

**RN-WA-008 — Normalização de telefone.** `normalizarTelefone`: remove não-dígitos e zeros à esquerda; se 12 ou 13 dígitos começando com 55, tira o 55; exige 10 ou 11 dígitos; DDD com dois dígitos 1–9; com 11 dígitos o 3º dígito tem de ser 9; devolve `55`+dígitos; senão `''`. Exemplos: `(19) 99876-5432` → `5519998765432`; `019 3333-4444` → `551933334444`; `(19) 89876-5432` → `''`. Fonte `APChatContactService.php:1005-1032`.

**RN-WA-009 — Variantes do nono dígito.** 13 dígitos com `numero[4]=='9'` → também a forma sem o 9; 12 dígitos com `numero[4]` em 6–9 → também com o 9. Canônico = a forma mais longa. Ex.: `5519998765432` ↔ `551998765432`; `551933334444` (fixo) não tem variante. O APChat trata as duas formas como o mesmo contato (409 ERR_CONTACT_EXISTS) (`APChatContactService.php:409-414,1040-1054`).

**RN-WA-010 — Texto final do WhatsApp da Curciol.** `montarWhatsapp(titulo, corpo, rodape)`: sem corpo → `''` (nada sai); senão partes não vazias separadas por linha em branco: `*<título>*`, `<corpo>`, `_<rodapé>_`. Variáveis trocadas depois (`TemplateEscritorio::replace`); texto vazio após troca → “Escreva a mensagem.” Ex.: título “Confirmação”, corpo “Olá {{cliente}}, confirma {{data_inicial}}? Responda Sim ou Não”, rodapé “Escritório X” → `*Confirmação*\n\nOlá Maria, confirma 20/11/2026 14:00? Responda Sim ou Não\n\n_Escritório X_`. Fonte `MensagemService.php:270-302,459-464`; commit c29e47c.

**RN-WA-011 — Variáveis.** Padrão `{{nome}}`; aceitas e normalizadas as formas `{$nome}`, `{{$nome}}`, `{{ nome }}`, `%7B%24nome%7D`, `%7B%7Bnome%7D%7D` (`TemplateEscritorio.php:63-74`). Variáveis do agendamento: cliente, data_inicial (= data_consulta, `d/m/Y H:i`), profissional, profissional_foto, agenda_nome, estado, id, observacao, escritorio, endereco_escritorio, telefone_escritorio, email_escritorio, link_confirmacao (`<url_sistema>/confirmar-agendamento-<id>-<token>`), link_cancelamento (`…/cancelar-agendamento-<id>-<token>`), botoes (vazio fora do e-mail), link_detalhe e link_atendimento_online (vazios — removidos), usuario, senha (`TemplateEscritorio.php:401-432`). Variável sem valor conhecido fica como está (`strtr`). `<a href="{{link_detalhe}}">…</a>` é removido inteiro (`:439`).

**RN-WA-012 — Escolha do tipo de envio.** Template da Meta → RN-META-007 (rota `/template[Body]`); template da Curciol com botões (`botoesDaMensagem`: só WhatsApp + CONFIRMACAO) → RN-BT-*; senão texto pela rota raiz. Fonte `MensagemService.php:446-483`.

**RN-WA-013 — Registro e retorno.** A linha `mensagem` é gravada **antes** da chamada; chave externa `externalKey = 'curciol-mensagem-<id>'`; depois grava `retorno`, `entrega='A'`, `apchat_mensagem_id` (de `data.id`, `data.messageId`, `messageId` ou `message.id`) e `apchat_ticket_id` (`data.ticketId` ou `ticketId`). Exceção da API desfaz a transação inteira da tela (nada fica registrado) (`MensagemService.php:473-482,593-616`; `MensagemEntregaService.php:21-42`; `EnviarMensagemForm.php:432-519`).

**RN-WA-014 — Lembrete enviado na hora** (categoria LEMBRETE): grava evento `EVENTO_LEMBRETE_ENVIADO` no histórico do agendamento com “WhatsApp para (19) 9…” (`MensagemAgendadaService.php:94-97`; `EnviarMensagemForm.php:496-499`).

### 4.B Botões (sigla BT)

**RN-BT-001 — Onde há botões.** Só template **WhatsApp da categoria CONFIRMACAO**; fora dela os botões da Curciol são descartados ao salvar; template da Meta com botões **não pode** sair de CONFIRMACAO (“Este template da Meta tem botões: só pode ser da categoria Confirma/Cancela Agendamento.”). E-mail: rodapé e botões sempre NULL (`TemplateRespostaService.php:297-317`; commit cb1ef83).

**RN-BT-002 — Limites (Curciol).** Rodapé ≤ 60 (“O rodapé tem até 60 caracteres.”); ≤ 2 botões (“São no máximo 2 botões.”); cada botão ≤ 20 caracteres (“O botão "X" passa de 20 caracteres (limite do WhatsApp).”); sem repetidos comparando sem maiúsculas/acentos/pontuação nas bordas (“O botão "X" está repetido.”). Linhas vazias descartadas; gravados um por linha. Template da Meta: limites não se aplicam (vêm aprovados) (`TemplateRespostaService.php:305-343`; commit 9311924).

**RN-BT-003 — Botão tem de ser resposta.** Na confirmação, cada botão (comparável) precisa estar em `respostas_confirmar` ∪ `respostas_cancelar` (sempre ignorando maiúsculas/acentos): senão “O botão "X" não é uma das respostas que confirmam ou cancelam: inclua o texto dele em uma das respostas do cliente, senão o clique não faz nada.” (`TemplateRespostaService.php:278-290`).

**RN-BT-004 — Canal oficial obrigatório.** Antes de qualquer chamada à API: URL/token configurados; `IntegracaoAcessoService::configuracaoApchat()=='ok'`; `f_waba(<uuid da URL>)` devolve canal com `tipo='waba'` e `canal_id>0`. Falhas: “Template com botões só é enviado pelo canal oficial do WhatsApp (WABA)” + “: <motivo>” / “ e não foi possível conferir o canal da integração agora. Nada foi enviado; tente de novo.” / “ e o canal da integração (<nome>) não é o oficial. Nada foi enviado.” / “ e a integração não tem canal no APChat. Nada foi enviado.” (`ApchatWabaService.php:150-175`).

**RN-BT-005 — Atendimento existente (janela de 24 h).** `/sendButtonWABA` exige `ticketId`: usa o último ticket do número (variantes) **naquele canal**, não arquivado primeiro, `updatedAt DESC` (fechado serve e continua fechado). Sem ticket → “Este cliente ainda não tem conversa no canal oficial: mensagem com botões só é entregue a quem escreveu nas últimas 24 horas. Nada foi enviado.” **Observação:** a Curciol não confere as 24 h; só a existência de ticket (`ApchatBancoService.php:649-658`; `MensagemService.php:490-511`).

**RN-BT-006 — Histórico.** `mensagem.template` = texto + `\n\n` + `[Sim]  [Não]` (dois espaços entre botões). `apchat_mensagem_id` = `data.messages[0].id` (wamid) se vier; `apchat_ticket_id` = da resposta ou o ticket usado (`MensagemService.php:499-508`).

**RN-BT-007 — Título/rodapé no canal com botões:** o APChat não envia título nem rodapé fora do template da Meta: vão dentro do próprio texto (RN-WA-010) (`ApchatApiService.php:426-431`).

### 4.C Resposta SIM/NÃO (sigla RS)

**RN-RS-001 — Quais mensagens esperam resposta.** `mensagem` com `tipo_mensagem='WHATSAPP'`, `resposta IS NULL`, destino não vazio, template de categoria `CONFIRMACAO` com pelo menos uma lista de respostas não vazia (`ApchatRespostaService.php:180-190`).

**RN-RS-002 — Só a última por número.** Ordenadas por `enviado_em DESC, id DESC`; por número canônico vale a mais recente; as anteriores recebem `resposta='SUBSTITUIDA'`, `respondido_em=now()` (`:192-206`).

**RN-RS-003 — Encerramento.** Se o agendamento não existe, não está `AGENDADO` ou `dt_inicial < agora` → `resposta='ENCERRADA'`, obs “Agendamento já não estava Agendado ou a data passou.” / “Agendamento não existe mais.” (`:224-232`).

**RN-RS-004 — Leitura da conversa.** Banco do APChat: mensagens não apagadas dos tickets dos contatos do número (variantes), com `createdAt > enviado_em`, ordem cronológica, **limite 50** (`ApchatBancoService.php:762-775`). Vai pelo contato do ticket (a cópia no canal oficial vem sem contato na mensagem).

**RN-RS-005 — Primeira resposta válida (18/11/2026).** Percorre em ordem: mensagem nossa (`fromMe`) que **é** um envio da Curciol (texto igual a algum `mensagem.template` enviado ao mesmo destino desde `enviado_em`, inclusive sem o sufixo de botões, ou o BODY do template da Meta) → ignora; mensagem nossa que **não** é da Curciol → **atendente** (para); mensagem do cliente → classifica; a **primeira** SIM ou NÃO decide e encerra a leitura; texto inválido (frase, “ok”, saudação, áudio) é ignorado e a Curciol continua esperando; o que vem depois da decisiva não conta. Fonte `ApchatRespostaService.php:237-259,324-383`. Histórico: antes valiam “até 3 mensagens seguidas” (commits f38cd1d, 30ab7f0); a constante `RESPOSTAS_SEGUIDAS=3` ficou **sem uso** (`:28`).

**RN-RS-006 — Classificação.** `respostaComparavel(t)`: remove assinatura inicial `*Nome*:` (1–80 caracteres), remove tudo que não é letra/número **nas bordas** (espaço, pontuação, emoji), e se ignorar → minúsculas sem acentos. Igual (texto inteiro) a algum item da lista de confirmar → SIM; de cancelar → NAO; senão OUTRA. Listas: uma resposta por linha. Ignorar = `ignorar_maiusculas <> 'F'` **ou** a mensagem é botão (`mediaType` `button` ou `interactive` → sempre ignora). Exemplos (listas “Sim”/“Não”, ignorar): `"  SIM!! 👍"`→SIM; `"*Ana*: nao"`→NAO; `"sim, pode ser"`→OUTRA; com ignorar desligado `"sim"`≠`"Sim"`→OUTRA (`ApchatRespostaService.php:40-81`; commit b1c0134).

**RN-RS-007 — Efeito do SIM.** Grava sessão como o usuário que enviou e a unidade do escritório da agenda; `AgendamentoService::respostaDoCliente(agendamento, CONFIRMADO, EVENTO_CONFIRMADO_WHATSAPP, "<telefone formatado> respondeu \"<texto sem assinatura>\"")` (confirma com o atendimento — ver módulo 02); `resposta='SIM'`, `resposta_texto`, `respondido_em = createdAt da mensagem decisiva`, obs “Agendamento confirmado pelo cliente (WhatsApp).”; envia o template `template_confirmado_id` (`:280-297,315`).

**RN-RS-008 — Efeito do NÃO.** Se o agendamento **tem financeiro gerado** (`AgendamentoFinanceiroService::ficha`) → **não cancela**, `resposta='NAO'`, obs “Cliente respondeu que cancela, mas o agendamento tem financeiro gerado: não foi cancelado.”, **sem** resposta automática. Senão cancela (`EVENTO_CANCELADO_WHATSAPP`), obs “Agendamento cancelado pelo cliente (WhatsApp).” e envia `template_cancelado_id` (`:298-310`). Ver módulo 06/02.

**RN-RS-009 — Atendente antes.** `resposta='ATENDENTE'`, `resposta_texto` = respostas do cliente lidas (` / `), obs “Um atendente escreveu na conversa antes da resposta: nada automático, agendamento em aberto.” (`:269-278`).

**RN-RS-010 — Resposta automática.** Depois de gravar a decisão (transação separada): só se ainda autorizado (RN-WA-001); template precisa existir, `habilitado='T'`, WhatsApp, categoria CONFIRMADO (SIM) ou CANCELAMENTO (NÃO) e do mesmo escritório da agenda; senão erro “Template de resposta indisponível.” Texto via `textoDoTemplate` (com botões, se houver) para **o mesmo destino da confirmação**. Falha → acrescenta “Não foi possível enviar a resposta automática do WhatsApp.” em `resposta_obs`; **a decisão continua gravada** (commit 2a8cfb7) (`:392-433`).

**RN-RS-011 — Erro.** Exceção em `processarUma` → rollback, tenta de novo na próxima rodada (5 s) (`:317-321`).

**RN-RS-012 — Números aguardando.** Os números (com variantes) com confirmação aguardando resposta **não aparecem nos Pendentes do balão** nem abrem por TopoAbrir (a Curciol cuida da resposta) (`:159-178`; `ApchatBalaoService.php:107`; `TopoAbrir.php:87-89`).

### 4.D Templates e respostas (sigla TPL)

**RN-TPL-001 — Confirmação WhatsApp exige:** corpo não vazio (“Escreva a mensagem do template de WhatsApp.”); as duas respostas com ≥1 letra/número após limpeza (“Defina as duas respostas do cliente, com pelo menos uma letra ou número.”); a 1ª linha comparável… na prática compara a lista inteira comparável de confirmar vs cancelar (“As duas respostas são iguais[ quando maiúsculas, minúsculas e acentos são ignorados]. Defina respostas diferentes.”); os dois templates de resposta escolhidos (“Escolha o template enviado depois da resposta "X".”), do mesmo escritório, WhatsApp, habilitados, categoria certa (“…tem de ser de WhatsApp, habilitado e da categoria Confirmado|Cancelado.”) e com mensagem (“…precisa ter uma mensagem.”) (`TemplateRespostaService.php:217-276`). **[BUG]** `respostaComparavel` é aplicada ao campo inteiro (com quebras de linha), então “iguais” compara as listas como um texto só; para o novo sistema, comparar a interseção das listas.

**RN-TPL-002 — Qualquer outro template:** respostas, ignorar (='T') e os dois templates de resposta são zerados (`:226-234`).

**RN-TPL-003 — Template em uso como resposta automática** não pode mudar categoria, tipo nem ser desabilitado, nem ser excluído: “Este template é a resposta automática da confirmação "X". Troque lá antes de <ação>.” (`:347-367`).

**RN-TPL-004 — Salvar.** escritorio_id = da unidade logada; readonly mantém o tipo; chave nova `TEMPLATE_<UNIQID>`; variáveis normalizadas no texto e título (Curciol); template da Meta: texto/título/rodapé/botões/tipo vêm do gravado; habilitar exige `meta_status='APPROVED'` (“Este template ainda não está aprovado na Meta (<situação>): só dá para habilitar depois da aprovação. Use Importar da Meta para atualizar a situação.”) e sem problema (“Este template da Meta não pode ser habilitado: <problema>”); e-mail exige assunto (“O assunto do e-mail é obrigatório.”) (`TemplateEscritorioForm.php:313-399`).

### 4.E Templates da Meta (sigla META)

**RN-META-001 — Canal.** `idDaIntegracao` = último segmento da URL se for UUID (36, hex e hífen). `canal()` exige URL+token, configuração ok, `f_waba` com canal, `tipo='waba'`, `waba_id` e `token` preenchidos. Mensagens: “O banco do APChat ainda não tem a leitura dos templates (curciol.f_waba). Atualize as funções da Curciol no APChat.”, “A integração configurada no Escritório não tem canal no APChat.”, “O canal da integração do Escritório (X) não é o oficial da Meta (WABA): templates da Meta só existem no canal oficial.”, “O canal oficial X não tem a conta da Meta (WABA) ligada no APChat.” (`ApchatWabaService.php:54-143`).

**RN-META-002 — Listagem na Meta.** `GET https://graph.facebook.com/v<versão>/<waba_id>/message_templates?fields=id,name,status,language,category,parameter_format,components&limit=100`, `Authorization: Bearer <token do canal>`, só HTTPS, timeouts 5/20 s, até **20 páginas** seguindo `paging.next` só se começar com o domínio da Graph. Versão = `wabaVersion` do canal se `^\d+(\.\d+)?$`, senão `21.0`. Erro: “A Meta não listou os templates: HTTP N[ - <error.message>].” / “sem resposta (…)”. **Token nunca é gravado** (`:178-220`).

**RN-META-003 — Importar.** Por template (chave escritório+waba+nome+idioma): novo → origem META, chave `META_<UNIQID>`, WHATSAPP, ignorar='T', **descrição** = cabeçalho sem variáveis em maiúsculas (ou nome com `_`→espaço) + ` (<idioma>)` se ≠ pt_BR, **categoria** = CONFIRMACAO se tem botões, senão NULL; sempre atualiza meta_*, título=cabeçalho, template=corpo, rodapé (≤60), botões; `habilitado='F'` se não aprovado ou com problema; `='T'` se novo ou acabou de virar aprovado (senão mantém a escolha do usuário); confirmação nova: respostas = botão 1 (ou “Sim”) e botão 2 (ou “Não”). Sumidos da Meta (mesma conta): se usados em mensagem/mensagem agendada → `meta_status='REMOVIDO'`, desabilitado (some da lista); senão apaga ações e o template. Resumo `{novos, atualizados, removidos, avisos}` (`:232-338`; commit e12cf94). `categoriaPeloNome` existe mas **não é usada** na importação atual (`:354-362`).

**RN-META-004 — Partes.** HEADER (só formato TEXT), BODY, FOOTER, BUTTONS (textos não vazios); variáveis normalizadas; `texto = corpo + "\n\n" + rodapé` (`:379-395`).

**RN-META-005 — Problemas que impedem envio:** formato POSITIONAL com `{{1}}` (“variáveis por posição ({{1}}, {{2}}...). Recrie o template na Meta com variáveis por nome, como {{cliente}}.”); marcações inválidas para a Meta (nome fora de `^[a-z][a-z0-9_]*$` ou dígitos, ex. `{{$cliente}}` → aprovada como texto fixo; commit 0e67e7e); variáveis desconhecidas (fora de RN-WA-011) (“variáveis que a Curciol não conhece: {{x}}.”) (`:406-460`).

**RN-META-006 — Situação mostrada.** Se a conta atual da integração (`contaAtual`: '' sem integração/outra empresa/canal não oficial; null se não deu para conferir) ≠ `meta_waba_id` → “Excluído da Meta” (REMOVIDO); senão `meta_status` gravado. Rótulos: APPROVED Aprovado, PENDING Em análise, REJECTED Reprovado, PAUSED Pausado, DISABLED Desativado, IN_APPEAL Em recurso, PENDING_DELETION Sendo excluído, DELETED Excluído, LIMIT_EXCEEDED Limite excedido (`:23-34,72-99`).

**RN-META-007 — Envio.** `exigirEnvio`: aprovado (“O template "X" ainda não está aprovado na Meta (<situação>). Use Importar da Meta…”), sem problema, waba do canal atual = do template (“…é de outra conta da Meta… Importe os templates do canal atual.”). `montar`: `{name, language:{code: meta_idioma||'pt_BR'}, components:[{type:'header'|'body', parameters:[{type:'text', parameter_name:<nome como está na Meta>, text:<valor ou "-">}]}]}` (cada variável uma vez; valor vazio vira `-` porque a Meta recusa vazio). Histórico = `*cabeçalho*`, corpo, rodapé, `[b1]  [b2]` com valores trocados (`:467-534`).

### 4.F Lembretes agendados (sigla LB)

**RN-LB-001 — Agendar** (só agendamento CONFIRMADO: “Só é possível agendar o lembrete de um agendamento confirmado.”): data `dd/mm/aaaa hh:mm` válida (“Informe a data e a hora do envio.”), autorização, futuro (“A data do envio tem que ser no futuro.”), antes do início (“A data do envio tem que ser antes do horário do agendamento (dd/mm/aaaa hh:mm).”), destino pelas mesmas travas do envio na hora, texto (“Escreva a mensagem.”), e-mail com título. Segundos zerados. Grava PENDENTE e histórico `EVENTO_LEMBRETE_AGENDADO` “Envio em dd/mm/aaaa hh:mm - WhatsApp para (..)”. Sugestão na tela: 1 dia antes do agendamento, se ainda for futuro (`MensagemAgendadaService.php:15-91`; `EnviarMensagemForm.php:341-343`).

**RN-LB-002 — Envio pelo cron** (dentro de `vigiar`, 1×/min, trava própria): até **50** vencidos (`enviar_em <= agora`, ordem enviar_em,id). Cancela (CANCELADA + motivo) se agendamento sumiu, não está mais CONFIRMADO, horário já passou ou cliente tirou autorização. Usuário do lembrete precisa existir (senão falha). Envia via `MensagemService` como o usuário que agendou (texto com variáveis trocadas na hora do envio); ENVIADA + `mensagem_id`. Falha → rollback, `tentativas+1`, `motivo=erro`; com **5** tentativas → FALHOU. Cada encerramento grava evento no histórico (ENVIADO/FALHOU/CANCELADO) (`:212-360`).

**RN-LB-003 — Cancelamentos.** Usuário cancela só PENDENTE do próprio agendamento (“Este lembrete não está mais aguardando o envio.”); agendamento deixa de estar confirmado → todos pendentes cancelados e **não voltam** se reconfirmar; cliente tira autorização → pendentes de todos os agendamentos dele cancelados (pergunta antes, com as datas); fora do cadastro do cliente não dá para tirar a autorização com lembrete pendente (“Este cliente tem lembrete agendado. Para tirar a autorização, use o cadastro do cliente.”) (`:141-203`). Chamadas desses gatilhos: módulos 01/02.

### 4.G Entrega (sigla EN)

**RN-EN-001.** Todo WhatsApp enviado começa com `entrega='A'`. Cron (5 min) pega até **300** `A` mais antigos. Banco do APChat fora → nada muda. Casamento com mensagens nossas (`fromMe`, não apagadas) para o número (variantes) entre `enviado_em − 2 min` e `+30 min` (até 200): por `apchat_mensagem_id` (id ou messageId); senão por `apchat_ticket_id` (primeira nossa do ticket); senão por texto igual (minúsculas, espaços colapsados). `ack >= 2` → `E` + entrega_em; senão, se `enviado_em < agora − 24 h` → `N` + aviso no sino; senão continua `A`. Atualiza `apchat_mensagem_id` se descobriu outro (`MensagemEntregaService.php:44-146`).

**RN-EN-002 — Aviso “WhatsApp não entregue”.** Para remetente, usuário do profissional da agenda e quem criou o agendamento (primeiro `estado_agendamento`), sem repetir: “A mensagem de WhatsApp para <cliente> (agendamento #N) não foi entregue em 24 horas: "<120 caracteres>"”, ação “Ver agendamento” (`:107-163`). O agendamento não muda de estado.

### 4.H Contatos Curciol → APChat (sigla CT)

**RN-CT-001 — Quem sincroniza.** Toda pessoa (cliente, colaborador, parte contrária…) com algum `pessoa_contato.telefone` válido; **um contato do APChat por número** (o mesmo número em várias pessoas = um contato). Disparo após o commit do salvar da pessoa (nunca lança exceção, nunca impede o salvar) (`APChatContactService.php:3-46,99-198`). Ver módulo 01 para os gatilhos.

**RN-CT-002 — Corpo enviado por número** (`montarContatoDoNumero`): referência = contato principal com aquele número (de qualquer pessoa), senão o mais antigo; nome = nome do contato, senão descrição, senão o telefone formatado; se a referência é principal, junta os dados da pessoa: física → `cpf` formatado `000.000.000-00` (só com 11 dígitos), `firstName` (1ª palavra), `lastName` (resto), `birthdayDate` `aaaa-mm-dd` (data válida e não futura — em dd/mm o APChat inverte dia/mês; commit f7505e3); jurídica → `businessName`=nome; `email` válido do contato em minúsculas. Campos vazios **não** são enviados (o update preserva o que já existe) (`:942-999,1056-1072,1153-1183`).

**RN-CT-003 — Decisão com o banco do APChat configurado.** Lê `f_contatos(NULL, variantes)`: banco fora → ERRO (vai para a fila). Existe (alguma variante) → **grava o espelho antes** (a proteção só aceita o espelho); se todos os campos enviados já são iguais (e-mail sem maiúsculas, data comparada aaaa-mm-dd) → SUCESSO/NENHUMA (sem chamada); senão `updateContact` com o número que está no APChat. Não existe → `createContact` e depois espelho (falhou o espelho → `refazer` na fila) (`:478-519,1236-1254`).

**RN-CT-004 — Decisão só pela API.** Número com idapchat → `updateContact` direto (não encontrado → segue); `showcontact` em cada variante (só 404 ERR_CONTACT_NOT_FOUND em **todas** libera o create; outro erro encerra sem criar); achou → update (mensagem avisa se no APChat está sem o 9: “a API não permite trocar o número”); não achou → create. Create com 409 ERR_CONTACT_EXISTS → busca e atualiza (`:521-599,620-649`).

**RN-CT-005 — Repetições.** 429/502/503/504 repetem; sem resposta (status 0) repetem **exceto createContact** (evita duplicar); até 2 tentativas; pausa 1,5 s × tentativa (`:762-778`).

**RN-CT-006 — Concorrência.** `pg_advisory_xact_lock(hashtext('apchat:<numero>'))` em todos os números da pessoa/lote em ordem alfabética (`:144-153,257-260,1554-1558`).

**RN-CT-007 — idapchat.** Sucesso/pendente com id → grava em todos os `pessoa_contato` com aquele número e em `pessoa.idapchat` de quem o tem como principal (`:1512-1525`).

**RN-CT-008 — Resumo da pessoa.** Pior situação (ERRO > PENDENTE) entre os números; operação do principal; com >1 número acrescenta “(N contatos com telefone enviados[, N com problema])” (`:1533-1552`). Aviso da tela (sem detalhes técnicos) `avisoDaTela` (`:1260-1288`): “<Registro salvo>, mas o contato ainda não foi atualizado no APChat: <motivo>. A atualização ficou na fila e será feita sozinha.”

**RN-CT-009 — Troca de número e exclusão** (só com banco do APChat): número antigo ainda usado por outro cadastro → nada; senão `curciol.transferir_contato(idAntigo, idNovo)` (mesmo id = só o 9 → nada); falta id novo/banco → fila TRANSFERENCIA. Número removido de todos os cadastros → `curciol.contato.ligado=false` (ex-contato travado). Exclusão da pessoa idem (`:1310-1444`).

**RN-CT-010 — Sincronizar todos.** Ids com telefone válido; lote de 100; uma leitura do banco por lote; até **5 chamadas simultâneas** (curl_multi; medido ~7 chamadas/s); números que são variante de outro do lote vão depois, um a um, relendo o banco (`:209-337`; `ApchatContatoList.php:32`).

**RN-CT-011 — Fila** (`ApchatFilaService`): enfileirar = upsert por (motivo, número, contato antigo), primeira tentativa em +5 min; cron pega até 200 vencidos; reprocessa lendo os dados **atuais**; sucesso (e sem `refazer`) remove; senão `tentativas+1` e próxima em `min(60, 5·2^min(4,tentativas))` min → 10, 20, 40, 60, 60… (comentário diz 5,10,20,40,60; o primeiro reagendamento real é 10 min). Número que saiu da Curciol ou integração desligada = sucesso (sai da fila) (`ApchatFilaService.php:231-297`; `APChatContactService.php:1450-1500`).

**RN-CT-012 — Conciliação** (cron 5 min): até 200 contatos do tenant com número fora do espelho (mais novos): mesmo número de um contato da Curciol → `sincronizarPessoa` (liga e tranca); variante → `ligarVariante` (update com dados da Curciol + espelho com o próprio número, sem trocar idapchat); senão “sem vínculo”. Fora da produção só conta (`pendentes`) (`ApchatConciliacaoService.php`).

**RN-CT-013 — Vincular (sem vínculo).** Número válido (`PessoaContatoService::telefoneValido`); principal: o telefone não pode ser principal de outra pessoa (mensagem de PessoaContatoService) e desmarca os outros principais; nome = digitado (maiúsculas) ou, se principal, nome da pessoa, ou nome conhecido do telefone; se a pessoa já tem o número só completa; aplica regras de principal; sincroniza (`ApchatVinculoService.php:175-224`). Trocar número: grava telefone novo, zera idapchat, registra a troca e sincroniza (`:232-268`).

### 4.I Usuários e visibilidade (sigla US/VI)

**RN-US-001 — Ligação automática** (cron 5 min e botão): para cada atendente ativo não ocupado: 1) e-mail igual (sem maiúsculas); 2) nome completo igual (maiúsculas, sem acento, espaços colapsados); 3) se o nome do atendente é uma palavra só, primeiro nome; liga **só se exatamente um** usuário ativo livre casar. Quem já tem registro neste servidor (ligado ou desligado à mão) não é mexido. Ligar a mão recusa atendente já ligado a outro (“Este atendente do APChat já está ligado a <nome>.”). Vínculo de outro servidor é lido como sem atendente (`ApchatUsuarioService.php:18-135`).

**RN-VI-001 — Quem vê qual ticket** = regra do APChat (ZPRO 4.0.6.7, decisão do usuário), na ordem (`ApchatVisibilidadeService.php:377-436`):
1. `NotViewTicketsChatBot` ligado e ticket sem atendente, sem fila e com `chatFlowId` → ninguém vê.
2. Perfil `admin`/`superadmin`, `super` com `supervisorAdmin`, ou `ver_todos` → vê tudo; exceções do `super`: `supervisorChannelScoped` com canais e canal fora → não; `configs.supervisorViewDept` → só fila dele, dele, convite (shared + userIdArray) ou grupo delegado.
3. Canal: se o atendente tem canais e a empresa não usa `inboundByQueueOnly`, o canal do ticket precisa estar na lista.
4. Grupo: com delegados → só delegados; `NotViewAssignedTickets` esconde grupo de outro; sem `showGroupsForAll` → só fila dele ou dele.
5. Fila: com filas, ticket fora delas só se dele, convite, carteira (dono do `ContactWallets`) ou sem atendente com `nullTickets`.
6. `NotViewAssignedTickets` → só sem atendente, dele, convite, ou fechado com `showClosedForAll`.
7. Senão vê.
Opção “ligada” = `enabled|true|t|1|yes|sim|on`. Lista vazia de canais/filas = sem restrição. Usuário sem atendente ligado (ou atendente inexistente) não vê nada (`ApchatAcessoService.php:52-65`).

**RN-VI-002 — Histórico do cliente.** Números = principal + auxiliares que não são principal de **outro** cliente (decidido na hora), com variantes; só tickets **fechados**, até 500, do encerramento mais recente (`closedAt` ou, se vazio, `updatedAt` — envio da API com `isClosed` não preenche closedAt); remove ticket aberto só por envio da Curciol sem mensagem do cliente (`mensagem.apchat_ticket_id`); filtra pela visibilidade; conversa só texto (sem mídias, arquivos, apagadas). Homologação: só números de `historico_somente_numeros` (`ApchatHistoricoService.php`).

### 4.J Ambiente / homologação (sigla AMB)

**RN-AMB-001.** Produção só se `app/config/ambiente.php` devolve `['ambiente' => 'producao']`; sem arquivo = teste (lado seguro) (`AmbienteService.php:37-52`).

**RN-AMB-002 — Fora da produção nada sai**: chamadas à API só para rotas de consulta (`showcontact`) e, para envio de mensagem (texto, template, botões), **só para o número de teste**; criar/alterar contato, espelho, desligar espelho e transferência são bloqueados (“Ambiente de homologação: a Curciol não envia WhatsApp nem e-mails do sistema e não sincroniza contatos com o APChat. Só a produção envia.” / “Ambiente de homologação: o WhatsApp só sai para o número de teste (19) …”) (`ApchatApiService.php:184-198,529-542`; `ApchatBancoService.php:300,326,334`; `APChatContactService.php:1086-1089`).

**RN-AMB-003 — Número de teste** (chave `whatsapp_teste` do `ambiente.php`, só fora da produção; commit 3728b1c): todo WhatsApp do agendamento vai **só** para ele (mesmo que seja de um cliente); a resposta automática vai ao mesmo destino; na produção a chave é ignorada (`AmbienteService.php:93-122`; `MensagemService.php:313-318`).

---

## 5. Fluxos e máquinas de estado

### 5.1 `mensagem.resposta` (confirmação WhatsApp)
```mermaid
stateDiagram-v2
  [*] --> Aguardando: envio de template CONFIRMACAO (resposta NULL)
  Aguardando --> SUBSTITUIDA: outra confirmação mais nova p/ o mesmo número
  Aguardando --> ENCERRADA: agendamento não Agendado / data passou / sumiu
  Aguardando --> ATENDENTE: mensagem nossa que não é envio da Curciol antes da resposta válida
  Aguardando --> SIM: 1ª resposta válida de confirmar → agendamento Confirmado + template Confirmado
  Aguardando --> NAO: 1ª resposta válida de cancelar → Cancelado (se sem financeiro) + template Cancelado
```
### 5.2 `mensagem.entrega`: A → E (ack≥2) | A → N (24 h sem ack≥2, avisa sino). Sem retorno.
### 5.3 `mensagem_agendada.situacao`: PENDENTE → ENVIADA | CANCELADA (usuário, estado, horário, autorização) | FALHOU (5 falhas). Cada transição grava evento no histórico do agendamento.
### 5.4 `apchat_fila`: inserido → (sucesso) apagado | (falha) reagendado com backoff; sem limite de tentativas.
### 5.5 Contato no espelho: fora (livre) → ligado (tranca edição/exclusão no APChat) → ligado=false (ex-contato, travado) ; transferência remove o antigo.

---

## 6. Integrações e processos automáticos

### 6.1 Endpoints do APChat chamados pela Curciol
Todos `POST`, JSON (`JSON_UNESCAPED_UNICODE`), headers `Content-Type: application/json`, `Accept: application/json`, `Authorization: Bearer <token_apchat>`; só http/https; base = `url_apchat` sem barra final. Timeouts: mensagens 5 s conexão / 20 s total; contatos 5/15 s; teste de saúde 8 s (`ApchatApiService.php:178-179,241,529-571`; `APChatContactService.php:50-51,718-744`).

| Rota | Payload | Sucesso | Erros e tratamento | Fonte |
|---|---|---|---|---|
| `<base>` (raiz) — texto livre | `{number, body, externalKey:"curciol-mensagem-<id>", isClosed:true}` | 2xx; corpo guardado em `mensagem.retorno` (`data.id`/`data.ticketId` usados) | não-2xx → “O APChat não enviou a mensagem: <motivo>”; motivo: 0 “o APChat não respondeu (…)”, 401/403 “token recusado (confira o token em Configurações do escritório).”, 404 sem JSON “endereço da API não encontrado…”, outro “HTTP N - <error|message>.” | `ApchatApiService.php:366-384,503-523` |
| `<base>/templateBody` (com componentes) ou `<base>/template` (sem) | `{number, isClosed:true, externalKey, templateData:{messaging_product:"whatsapp", to:number, type:"template", template:{name, language:{code}, components?}}}` | 2xx | “O APChat não enviou o template: a Meta recusou (código <metaCode>: <message>).” quando vier `metaCode` (ERR_WABA_SEND_FAILED), senão motivo padrão | `:393-423,466-475` |
| `<base>/sendButtonWABA` | `{number, message, ticketId, externalKey, isClosed:true, button1, button2[, button3]}` (Curciol corta em 2) | 2xx; `data.messages[0].id` = wamid | sem botões/ticket → “Mensagem com botões sem botões ou sem atendimento.”; erro → “O APChat não enviou a mensagem com botões: …” | `:433-463` |
| `<base>/showcontact` | `{number}` | 200 `{success:true, data:{id, number, name, email, cpf, firstName, lastName, businessName, birthdayDate…}}` | 404 `{success:false,error:"ERR_CONTACT_NOT_FOUND"}` = não existe; 403 `{error:"Token was not provided."|"Invalid token."}`; 500 corpo incompleto; 404 HTML = rota errada | `APChatContactService.php:17-43,620-649` |
| `<base>/createContact` | `{name, number, email?, cpf?, firstName?, lastName?, businessName?, birthdayDate?}` | 201 `{success:true,data:{id}}` | 409 `ERR_CONTACT_EXISTS` (com/sem 9) → busca e atualiza | `:675-694,909-912` |
| `<base>/updateContact` | idem, localiza pelo `number`; não troca número (id/contactId/newNumber ignorados) | 200 | 404 ERR_CONTACT_NOT_FOUND (nunca vira create aqui) | `:651-673` |
| Teste de conexão / saúde | `showcontact {number:"5500000000000"}` | 200 ou 404 ERR_CONTACT_NOT_FOUND = ok | outro → “Sem conexão com o APChat: <motivo>” | `ApchatApiService.php:480-500` |

Classificação de respostas dos contatos: OK (200/201 + `success:true`), NAO_ENCONTRADO, JA_EXISTE, AUTENTICACAO (401/403), VALIDACAO (400/422), INDISPONIVEL (≥500), CONEXAO (0), INESPERADO (`APChatContactService.php:883-932`).

**Saúde da API (`noAr`)**: 1 conferência por minuto para todos (arquivo de cache por URL+token, trava não bloqueante; outro processo conferindo usa a última resposta ou assume no ar). API fora/recusada bloqueia balão, cliques e botões “Abrir no APChat” (`ApchatApiService.php:240-310`; `IntegracaoAcessoService.php`).

**Escolha do escritório**: o da unidade logada; sem token nele, o **primeiro escritório com token** (`ApchatApiService.php:216-231`) — ver dúvida 12.3.

**Canal da integração (regra 8 de `docs/apchat-2026-11-03/REGRAS-PRODUCAO-APCHAT.md`)**: texto livre deve sair por integração ligada ao canal de **coexistência** (não oficial; a Meta recusa texto livre fora das 24 h — erro 131047); `isClosed:true` evita atendimento aberto à toa; a resposta do cliente cai no atendimento do oficial. Botões e templates da Meta exigem que o canal **da integração** seja o oficial (WABA). **Uma única integração** (URL+token) é usada para tudo (regra 9).

### 6.2 Webhook recebido — `apchat-webhook.php?chave=<escritorio.webhook_apchat_chave>`
Fluxo (`ApchatWebhookService::receber`, `:50-97`), resposta sempre JSON `{"ok": true|false}`:
1. Método ≠ POST → **405**.
2. Limite **300 pedidos/minuto por IP** (arquivo com trava, antes de conferir a chave) → **429**.
3. Chave com < 32 caracteres ou que não bate (`hash_equals`) com nenhum escritório → **403**; se `webhook_apchat_ips` (separado por espaço, vírgula ou ponto-e-vírgula) estiver preenchido e o IP não estiver na lista → **403**.
4. Corpo > 1 MiB → **413**; JSON inválido → **400**; exceção → **500** (rollback).
5. Grava `apchat_webhook_evento(ip, metodo = dados.method (≤60), ticket_id = dados.ticket.id se numérico, de_mim)`: `method == "message"` → `de_mim = !empty(msg.fromMe)`; `method` começando com `message_send` (resposta do atendente pela tela, ex. `message_send_uazapi`) → `de_mim = true`; outros → NULL. **200**.
- **Efeito**: só “campainha”: o balão relê o APChat quando `max(id)` dos eventos com ticket aumentou (`ultimoEvento`). Pegar/transferir/encerrar não geram evento; a situação dos tickets vem sempre do banco. `ativo()` (evento nas últimas 24 h) existe para reduzir releituras sem webhook. Retenção 3 dias (limpo no cron de 5 min).
- **Idempotência**: nenhuma (cada POST é uma linha) — inofensivo porque só o máximo do id importa.
- Chave gerada na migração com `md5(random()…)||md5(random()…)` (64 hex) (`2026-11-10-apchat-webhook.sql:10-11`).

### 6.3 Leitura no banco do APChat (PDO, `connect_timeout=5`, `SET TIME ZONE 'America/Sao_Paulo'`)
Toda conexão (exceto testes) confere antes `IntegracaoAcessoService::configuracaoApchat()` = `curciol.f_integracao(<uuid da URL>)` (cache 1 min): integração de **outra empresa** → nada lê/grava (`ApchatBancoService.php:218-239`). Falha de conexão é lembrada por 60 s (não tenta de novo a cada salvar) (`:107-139`). Consultas: ver `ApchatBancoService.php` (contatosPorNumeros, contato, listar, conversa (3000), impressaoTickets (md5 dos abertos/pendentes), ticketsAbertosComUltima (500), mensagensEnviadasPara, ticketsFechadosDosNumeros, mensagensDoTicket, acessos, conferirTicket, chatNaoLidas, atendentes, contatosForaDoEspelho, conversaDepois, ultimoTicket, wabaDaIntegracao, configuracoes, carteiras).

### 6.4 Cron (servidor, usuário www) — `REGRAS-PRODUCAO-APCHAT.md:93-95`
| Frequência | Comando | O que faz |
|---|---|---|
| `* * * * *` | `php cmd.php "class=ApchatRespostaService&method=vigiar"` | 1) `MensagemAgendadaService::processar` (lembretes, sem depender do APChat); 2) se o banco do APChat está disponível, trava própria e repete `rodada()` a cada **5 s** por até **55 s** (resposta lida em ≤5 s) (`ApchatRespostaService.php:90-137`) |
| `*/5 * * * *` | `php cmd.php "class=ApchatFilaService&method=processar"` | fila de contatos (200), `ligarAutomatico`, limpeza do webhook (3 dias), entrega (300), conciliação (200) (`ApchatFilaService.php:217-331`) |

### 6.5 Abertura pelo app (`LinkApp`, `TopoAbrir`)
Regra de 17/11 (commit 884eb64): links do APChat abrem **só no app instalado** via protocolo `web+apchat://` (nunca aba): `web+apchat://ticket/<id>`, `web+apchat://chat/usuario/<id>`, `web+apchat://chat/equipe/<id>`, `web+apchat://inicio`. O item do balão não carrega o link: o clique chama `engine.php?class=TopoAbrir&method=onAbrir&static=1&tipo=ticket|chat|caixa&id=…`, que confere **na hora** (configuração, vínculo, avisos ligados, API no ar, ticket existe e ainda é aberto com ele ou pendente visível e não aguardando SIM/NÃO; chat com não lidas) e devolve `{ok:true, app:true, link, nome}` ou `{ok:false, mensagem, desatualizado}` (invalida o cache do balão e esquece acessos) (`app/lib/util/LinkApp.php`; `app/control/TopoAbrir.php`). Lado APChat: snippet nginx `curciol-apchat.conf` (docs/apchat-2026-11-13/servidor). URLs web antigas (`urlTicket` `/atendimento?ticketId=`, `urlChat` `/chat-privado?contactId=|groupId=`) ainda existem mas o botão não as usa.

### 6.6 Balão — cache e carga (`ApchatBalaoService.php:11-16,192-258`)
Estado único para todos (arquivo por assinatura do banco): até 5 s nada vai ao APChat; depois **um** processo (trava) confere a impressão digital (md5) + campainha; relê a lista só se mudou ou a cada 60 s; APChat fora → vazio por 60 s. Acessos/config do atendente: cache 5 min (`ApchatAcessoService`). Chat interno: uma leitura para todos os atendentes com avisos; falha → “chat interno indisponível” sem derrubar tickets.

### 6.7 Legado Z-API (não usar)
`ZApiGatway` (`https://api.z-api.io/instances/<key>/token/<token>/send-button-actions` etc.) e `WhatsAppClient` não são chamados (substituídos em commit 8414544).

---

## 7. Permissões, visibilidade e multi-escritório
- Templates: filtrados pelo escritório da **unidade logada**; delete confere a unidade; **edição não confere** (ver §10).
- Integração APChat: **uma por instalação na prática** (o primeiro escritório com token é usado por todos sem token próprio) e o banco é escolhido pelo host da URL. Tenant fixo no banco do APChat.
- Telas APChat: ver §1.3. Balão/histórico: só com vínculo `apchat_usuario` e pela regra RN-VI-001. Avisos (`avisos='N'`) só escondem o balão, não bloqueiam os botões do histórico.
- Homologação: §4.J.

## 8. Relatórios e exportações
- `ApchatContatoList`: CSV/PDF/XLS das colunas visíveis (situação por extenso, data dd/mm/aaaa hh:mm).
- `ApchatContatoSemVinculoList`: CSV (Nome no APChat; Número; Criado em; Última mensagem; Data da última mensagem; Último atendente; Fila) com neutralização de fórmulas, em `app/output/<uniqid>.csv`.

---

## 9. Casos de borda e comportamentos não óbvios
1. Assinatura `*Nome*:` no começo de mensagens (cliente que responde por sistema de atendimento, e o próprio APChat nas nossas) é ignorada na classificação e na prévia do balão (commit 3445b6c).
2. O APChat grava template da Meta com `mediaType="templates"` e componentes JSON com variáveis em branco; a Curciol compara pelo BODY sem variáveis (`TEMPLATE:<texto>`) para não confundir com atendente (commit 03c5faa). Mensagem com botões é gravada como `mediaType="button"` com body `Body: <texto>, Btn1: Sim, Btn2: Não` (`ApchatRespostaService.php:351-365`). **[GAMBI]** comparação por texto; no novo sistema usar `externalKey`/messageId.
3. O clique em botão chega como mensagem do cliente `mediaType` `button` (template) ou `interactive` com o texto do botão no body.
4. Ticket aberto pelo envio da API com `isClosed` não tem `closedAt` → encerramento = `updatedAt`.
5. NÃO com financeiro gerado não cancela e não responde.
6. Resposta automática e lembrete gravam a mensagem no nome de quem enviou/agendou (troca a sessão no cron).
7. Template da Meta importado sem botões fica **sem categoria** e portanto fora de todos os envios até o usuário escolher.
8. Contato com mesmo número em várias pessoas: um só contato no APChat; dados vêm do principal.
9. O webhook não serve para identificar respostas SIM/NÃO; essas são lidas do banco a cada 5 s.
10. `numerosAguardando` e `pendentes` normalizam destino com `strlen<=11 → '55'+`.
11. Primeiro reagendamento da fila é 10 min (não 5) — ver RN-CT-011.
12. Banco do APChat de teste e produção podem ter tenants diferentes (`-v tenant=`; app1 = 1) (`2026-11-13-curciol-funcoes.sql:4-8`).
13. Datas de nascimento antigas foram gravadas invertidas no APChat (864 em 04/11); o “Sincronizar todos” corrige porque compara com a Curciol.

---

## 10. Vulnerabilidades e riscos

| Sev. | Descrição | Arquivo:linha | Recomendação |
|---|---|---|---|
| Alta | O usuário de banco da Curciol lê, via `curciol.f_waba`, o **token da Meta (bmToken/tokenAPI) do canal** do APChat em texto puro; qualquer falha na Curciol expõe o acesso à conta WhatsApp Business. | `2026-11-13-curciol-funcoes.sql:345-357`; `ApchatWabaService.php:178-188` | Pedir ao APChat um endpoint de listagem de templates; ou proxy no APChat; nunca trafegar token da Meta para a aplicação. |
| Alta | Acesso direto por PDO ao banco de produção multi-empresa do APChat (funções SECURITY DEFINER + escrita em `curciol.contato` e `transferir_contato` que move/exclui dados). Erro de tenant ou SQL afeta o APChat. | `ApchatBancoService.php:241-253`; `2026-11-03-schema-curciol.sql:158-235` | Preferir API; se mantiver, usuário com privilégio mínimo, `statement_timeout`, conexão TLS, auditoria. |
| Média | Webhook: chave no **query string** (vai para logs de proxy/servidor); gerada com `md5(random())` (não criptográfico); lista de IPs opcional (vazia = qualquer IP); rate-limit por arquivo em `/tmp`. | `apchat-webhook.php:2`; `2026-11-10-apchat-webhook.sql:10`; `ApchatWebhookService.php:60-64,136-154` | Header de assinatura HMAC, segredo de `crypto.randomBytes(32)`, allowlist obrigatória, rate-limit em Redis/proxy. |
| Média | `TemplateEscritorioForm::onSave/onEdit` carregam o template por id **sem conferir o escritório** (IDOR entre escritórios: lê e sobrescreve template de outro escritório, que passa a ser do escritório do usuário). | `TemplateEscritorioForm.php:327-330,462` | Filtrar sempre por `escritorio_id` do usuário. |
| Média | Variável `{{senha}}` (senha do cliente/portal) disponível em templates de agendamento → senha em claro em WhatsApp/histórico `mensagem.template`. | `TemplateEscritorio.php:392-393,430` | Remover; credenciais do portal só por link de redefinição (módulo 11). |
| Média | Cron de lembrete: se a API envia e depois o `store` local falha, o rollback faz a mensagem ser **reenviada** na próxima rodada (até 5×). O mesmo vale no envio imediato (registro desfeito, mensagem já saiu). | `MensagemAgendadaService.php:247-302`; `MensagemService.php:473-482` | Outbox: gravar antes em transação própria com status, enviar com `externalKey` idempotente, atualizar depois. |
| Baixa | `ApchatContatoFormView`/`ConversaView` usam `TTextDisplay` com nome vindo do cadastro/APChat (escape inconsistente). | `ApchatContatoFormView.php:49-58` | Escapar tudo na camada de view (React faz por padrão). |
| Baixa | `ApchatRespostaService::pendentes` monta `UPDATE … IN (<ids>)` por concatenação (ids inteiros do próprio banco; risco baixo). | `ApchatRespostaService.php:201-204` | Parâmetros. |
| Baixa | Escolha “primeiro escritório com token” faz unidades sem integração usarem a de outro escritório. | `ApchatApiService.php:216-231` | Integração explícita por escritório. |
| Info | Token do APChat não vai ao navegador e só Admin altera (commit 271fafa) — preservar. | `EscritorioForm.php` | Manter. |

## 11. Performance e melhorias
- `ApchatVinculoService::contextoCurciol()` carrega **todos** os telefones e ids a cada página da lista sem vínculo e manda arrays enormes para `ANY(?)` no banco do APChat → criar no novo sistema uma tabela de números normalizados (coluna gerada + índice) e paginar com join.
- `numerosAguardando()` roda a cada conferência do balão e a cada clique; `pendentes()` varre todas as confirmações sem resposta a cada 5 s — índice existe só por `enviado_em`; filtrar também por categoria via join; usar a fila de “aguardando” em tabela própria.
- `TemplateRespostaService::colunaDaLista` faz N+1 (confirmações + `find` por linha).
- Normalização de telefone duplicada em PHP, na view SQL e em funções do APChat → centralizar (uma função TS + coluna normalizada).
- Caches em arquivos de `/tmp` (saúde, balão, acessos, empresa, falha do banco, rate-limit) → Redis.
- Polling 5 s por aba + cron que dorme 55 s → fila/worker (BullMQ) e SSE/WebSocket para o balão; webhook pode disparar a leitura de respostas imediatamente.
- Comparação de “é envio da Curciol” por texto → usar `externalKey`/messageId gravados.
- Código morto a remover: Z-API (`ZApiGatway`, `WhatsAppClient`, `WhatsAppInterface`, `WhatsappConfig`), `MensagemAcao`/`TemplateAcao`, `categoriaPeloNome`, `RESPOSTAS_SEGUIDAS`, `urlTicket/urlChat` web.

---

## 12. Dúvidas abertas para o negócio

12.1 **Janela de 24 h dos botões.** Contexto: mensagem com botões só é aceita pela Meta dentro da janela de 24 h. Hoje: a Curciol só confere se existe algum ticket do número no canal oficial (mesmo antigo) e deixa a Meta/APChat recusar. Opções: (a) manter; (b) conferir a data da última mensagem do cliente < 24 h e, fora dela, cair para texto sem botões; (c) fora da janela usar template da Meta aprovado. Muda: lógica de fallback e mensagens ao usuário.

12.2 **Resposta NÃO com financeiro gerado.** Hoje não cancela, não avisa o cliente nem a equipe (só `resposta_obs`). Opções: notificar a equipe no sino; mandar uma mensagem específica ao cliente; cancelar mesmo assim estornando. Muda: novo aviso/template e integração com o financeiro (módulo 06).

12.3 **Integração por escritório.** Hoje um escritório sem token usa a integração do primeiro escritório com token, e só há um banco/tenant por servidor do APChat. O novo sistema terá vários escritórios com integrações diferentes? Opções: uma integração global; uma por escritório (URL, token, tenant, banco). Muda o modelo de dados e todo o roteamento de envio/leitura.

12.4 **Acesso direto ao banco do APChat.** O APChat aceitaria expor por API (tickets, mensagens, ack, atendentes, templates) em vez de PDO no schema `curciol`? Muda a arquitetura inteira de leitura (e resolve o risco do token da Meta).

12.5 **Limite de tentativas da fila de contatos.** Hoje reprocessa para sempre (a cada 60 min). Deve haver limite e alerta ao Admin? Muda a tabela de fila e notificações.

12.6 **Mais de uma confirmação pendente para números diferentes do mesmo agendamento** (cliente com dois contatos): hoje cada número é independente e a primeira resposta válida de qualquer um decide. É o desejado? Muda a chave do “aguardando” (por agendamento vs. por número).

12.7 **Lembrete que falha 5 vezes** fica FALHOU apenas com evento no histórico. Deve avisar no sino quem agendou? Muda notificações.

---

## 13. Inventário de arquivos analisados
- Entrada: `apchat-webhook.php`.
- Services: `APChatContactService`, `ApchatAcessoService`, `ApchatApiService`, `ApchatBalaoService`, `ApchatBancoService`, `ApchatConciliacaoService`, `ApchatFilaService`, `ApchatHistoricoService`, `ApchatRespostaService`, `ApchatUsuarioService`, `ApchatVinculoService`, `ApchatVisibilidadeService`, `ApchatWabaService`, `ApchatWebhookService`, `MensagemService`, `MensagemAgendadaService`, `MensagemEntregaService`, `TemplateRespostaService`, `TemplateWhatsappPreviaService`, `WhatsAppClient`, `WhatsAppInterface`, `ZApiGatway`; contato: `AmbienteService`, `IntegracaoAcessoService` (parte APChat).
- Controls: `configuracoes/ApchatContatoConversaView`, `ApchatContatoFormView`, `ApchatContatoList`, `ApchatContatoSemVinculoList`, `ApchatUsuarioList` (parcial), `ApchatVincularForm`, `TemplateEscritorioForm`, `TemplateEscritorioHeaderList`; contato: `pessoas/ApchatTicketView`, `TopoAbrir`, `agendamentos/EnviarMensagemForm` (onSend), `configuracoes/EscritorioForm` (campos APChat).
- Lib: `app/lib/util/LinkApp.php`.
- Models: `ApchatContatoLog`, `ApchatContatoView`, `ApchatUsuario`, `Mensagem`, `MensagemAcao`, `MensagemAgendada`, `MensagemAgendadaAnexo`, `MensagemAnexo`, `TemplateAcao`, `TemplateEscritorio`, `TemplateEscritorioAnexo`, `WhatsappConfig`.
- SQL APChat: `app/database/apchat/2026-11-03-schema-curciol.sql`, `2026-11-10-curciol-contato-novo-e-visoes.sql`, `2026-11-13-curciol-funcoes.sql` (cabeçalho, f_integracao, f_waba, triggers, grants).
- Migrações: `2026-11-06-apchat-sem-vinculo-permissoes.sql`, `2026-11-10-apchat-ticket-permissao.sql`, `2026-11-10-apchat-webhook.sql` (as demais conferidas pelo esquema de produção).
- Esquema: `docs/banco/curciol-schema.sql` (tabelas, view, índices, FKs do módulo).
- Docs: `docs/apchat-2026-11-03/REGRAS-PRODUCAO-APCHAT.md`; listados os demais de `docs/apchat-*`, `docs/apchat-app-links`, `docs/continuar-2026-11-10`, `docs/superpowers/{specs,plans}` de apchat e templates-whatsapp-botoes.
- Git: histórico dos services de mensagem/resposta/Meta/webhook/entrega (commits citados).
- Menu: `menu.xml`.
- Não lidos em detalhe (por economia, pedido do coordenador): testes `tests/apchat/**`, `tests/agendamentos/*`, `tests/portal/apchat-falso-servidor.php`, `TopoNotificacoes`, `ApchatConversaHtml`, `WhatsappTexto`, docs de visibilidade/servidor (regras já extraídas do código), `estrutura-teste.sql`, `leitura-homologacao.sql`, `curciol-emergencia-atualizacao.sql`, `docs/contatos-producao/apchat-trigger-curciol-v2.sql`.
