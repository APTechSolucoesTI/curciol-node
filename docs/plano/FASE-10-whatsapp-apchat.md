# Fase 10 — WhatsApp / APChat, templates e mensagens

> Leia `docs/PROMPT-MESTRE.md`. Branch: `fase-10-apchat`.
> **Fonte principal:** `08-whatsapp-apchat-templates.md`, com os prefixos RN-WA, RN-CT, RN-RS, RN-META, RN-BT, RN-TPL, RN-VI, RN-LB, RN-AMB e RN-US (nos testes, `08/`).
> **Restrição do negócio:** não há acesso ao código do APChat. A integração segue **exatamente o padrão atual**: os mesmos endpoints, o mesmo webhook e a mesma leitura direta do banco do APChat (schema `curciol`). Muda só a segurança do lado do Curciol.
> **Mudanças:** `MUDANCAS` §4/08 (24 h, NÃO com financeiro, fila com 24 tentativas, dois números, lembrete com falha) e §2 (integração por escritório, tokens cifrados).

## Tarefa 10.1 — Schema
**Tabelas:**
- `whatsapp_config`;
- templates: `template_escritorio`, `template_escritorio_anexo`, `template_acao` (as categorias Confirma/Cancela Agendamento, Confirmado e Cancelado, com os mesmos códigos gravados hoje);
- mensagens: `mensagem`, `mensagem_acao`, `mensagem_anexo`, `mensagem_agendada`, `mensagem_agendada_anexo`;
- APChat: `apchat_usuario`, `apchat_contato_log`, `apchat_contato_ignorado`, `apchat_fila` (com `tentativas` e `max_tentativas` = 24), `apchat_webhook_evento` (`unique` no id do evento, para idempotência).

A configuração do APChat por escritório fica em `escritorio_integracao` (`tipo='apchat'`), com o token, a chave do webhook e os IPs cifrados.

- As migrações 0025, 0026 e 0027 criam as 14 tabelas, os índices que cobrem as chaves estrangeiras e a auditoria do webhook. Os testes confirmam as categorias legadas, o escopo dos vínculos, o máximo de 24 tentativas e a unicidade por evento e escritório.
- [x] Commit.

## Tarefa 10.2 — Adaptador APChat
`packages/integrations/apchat/`:
- `ApchatApi`: interface com **todos** os endpoints documentados no relatório (método, caminho, payload, resposta e erros), entre eles `/sendButtonWABA`;
- `ApchatApiHttp`: implementação HTTP com timeout e as retentativas do relatório;
- `ApchatApiFake`;
- `ApchatBanco`: leitura do banco do APChat, com as mesmas consultas do relatório, por uma conexão **somente leitura**. A URL da conexão também fica cifrada em `escritorio_integracao`;
- `ApchatBancoFake`;
- o adaptador de canal do outbox (fase 01.7): `canal='whatsapp'` → `ApchatApi`.

**Testes:** contrato do fake igual ao da interface; cada endpoint monta o payload do relatório.

- Os adaptadores preservam os caminhos, os payloads, os limites de tempo e as retentativas dos contatos. As consultas usam transação somente leitura e conferem a empresa da integração. O worker resolve o APChat pelo escritório da mensagem e reutiliza a chave externa nas tentativas.
- [x] Commit.

## Tarefa 10.3 — Webhook
`apps/web/src/app/api/webhooks/apchat/route.ts`:
- mesmo formato de evento de hoje;
- validação da chave em cabeçalho, se o APChat enviar assim; se não, no mesmo lugar de hoje. Registre o que for adotado em `PENDENCIAS`;
- lista de IPs;
- limite de 300 por minuto por IP;
- corpo de até 1 MB;
- idempotência por id do evento;
- processamento de cada tipo de evento como no relatório.

**Testes:** chave errada → 401; IP fora da lista → 403; o mesmo evento duas vezes → processado uma vez; cada tipo de evento tem o efeito do relatório.

- [x] Commit.

## Tarefa 10.4 — Templates e envio
`template.service.ts` e `mensagem.service.ts`:
- templates da Curciol e da Meta (importação e aprovação);
- criar os templates padrão, categorias e fluxo de confirmação no cadastro do escritório e completar escritórios existentes sem duplicar (relatório 01, RN-PES-090, PEND-013);
- variáveis, com escape: texto puro no WhatsApp;
- botões: no máximo 2 nos templates da Curciol, só na categoria Confirma/Cancela Agendamento, só no canal oficial WABA;
- prévia;
- janela de 24 h: o sistema confere a última mensagem do cliente e, fora da janela, envia texto sem botões (08-12.1);
- todo envio passa pelo outbox.

**Testes:** cada RN-TPL, RN-BT e RN-META; fora da janela de 24 h → texto sem botões; canal não oficial → nada sai com botão.

- [x] Commit.

## Tarefa 10.5 — Confirmações, respostas e lembretes
Substituir o stub `enfileirarConfirmacao` da fase 05. Implementar as respostas sim/não, com a **primeira resposta válida** vencendo, inclusive com dois números (08-12.6), e o efeito no estado do agendamento (relatório 02).

**Mudanças:**
- NÃO com financeiro gerado → notificar a equipe no sino (08-12.2);
- lembrete que falha 5 vezes → notificar quem agendou (08-12.7).

**Jobs:**
- `apchat.vigiar_respostas` a cada 1 min;
- `apchat.fila_contatos` a cada 5 min, com até 24 tentativas e alerta ao Admin depois disso;
- `mensagens.agendadas`, na frequência do relatório;
- o despachante do outbox, a cada 1 min.

**Testes:** cada RN-RS e RN-LB; os casos de `tests/apchat/*` e `tests/agendamentos/*` citados no relatório.

- [x] Commit.

## Tarefa 10.6 — Contatos, vínculos, conciliação e visibilidade
As RN-CT, RN-VI e RN-US:
- contatos sem vínculo;
- vincular contato a pessoa (`idapchat`);
- conciliação;
- visibilidade do chat;
- usuários das integrações;
- abrir pelo app (links).

**Testes:** cada RN.

- [x] Commit.

## Tarefa 10.7 — API e telas
**Telas** (relatório §3.1–3.7):
- templates (lista e formulário, com a prévia em balão);
- Integração de contatos e Contatos sem vínculo;
- Usuários das integrações (só Admin);
- histórico de tickets do cliente;
- o balão do topo, dentro de `/api/topo`;
- no Escritório, o bloco APChat (URL, token, chave do webhook e IPs). Mostra só "configurado" e um "Testar conexão" que não envia nada.

**Testes:** autorização; E2E com o fake "agendar → confirmação enfileirada → resposta SIM pelo webhook → agendamento confirmado".

- [ ] Commit.

## Revisão da fase
- [ ] Tabela das RN do relatório 08 → teste.
- [ ] Merge.
