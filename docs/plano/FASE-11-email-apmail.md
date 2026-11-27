# Fase 11 — E-mail (SMTP) e APMail

> Leia `docs/PROMPT-MESTRE.md`. Branch: `fase-11-email`.
> **Fonte principal:** `09-email-apmail.md` (RN-EML e RN-APM; prefixo `09/`).
> **Mudanças:** `MUDANCAS` §4/09 e §6.8:
> - SMTP por escritório; um escritório sem SMTP é bloqueado com erro claro;
> - templates, SMTP e assinatura vêm do escritório da agenda ou do registro;
> - **uma assinatura por endereço de envio**, que representa o escritório;
> - status por e-mail, com histórico de tentativas;
> - sem envio sem autenticação;
> - APMail com **300 consultas/min por token**, visibilidade por caixa e ordem cronológica;
> - `{{usuario}}`/`{{senha}}` → `{{link_primeiro_acesso}}`;
> - anexos guardados para sempre, com limite de tamanho.

## Tarefa 11.1 — Schema
**Tabelas:**
- e-mail: `email_config` (vira a configuração em `escritorio_integracao`, `tipo='smtp'`, com a senha cifrada), `email_assinatura` (`unique (escritorio_id, email_remetente)`), `email_anexo`;
- envio: `email_envio`, com `status` (`enviado`, `falhou` ou `rejeitado`), as tentativas e o erro, ligada ao `mensagem_saida`;
- APMail: `apmail_usuario`, `apmail_conversa`, `apmail_conversa_email`, `apmail_mensagem`, `apmail_sincronizacao`, todas com `escritorio_id`.

- As migrações 0031 e 0032 criam as tabelas, registram as versões das assinaturas e preservam os templates existentes com o modo padrão. O histórico de tentativas fica vinculado à saída e ao destinatário, com chaves do mesmo escritório.
- O APMail tem chaves por escritório e índices para consulta por caixa, participantes e ordem cronológica. As credenciais SMTP ficam em `escritorio_integracao`. O serviço de envio e os adaptadores começam nas próximas tarefas.

- [x] Commit.

## Tarefa 11.2 — Envio SMTP
- `packages/integrations/smtp/` (nodemailer + fake).
- `email.service.ts`:
  - montagem do HTML sanitizado com isomorphic-dompurify, com a assinatura do endereço de envio e as imagens;
  - anexos de até 10 MB por arquivo e 20 MB por envio;
  - variáveis escapadas para HTML;
  - envio pelo outbox;
  - status e tentativas registrados.

**Testes:** as RN-EML; escritório sem SMTP → 422 "Configure o e-mail do escritório"; HTML com `<script>` sai limpo.

- O envio usa a configuração do escritório com SMTP autenticado e TLS, prepara HTML sanitizado, inclui imagens das assinaturas e preserva os anexos do envio. O worker registra tentativas por destinatário e processa os lembretes de e-mail pela fila.
- Os testes de prévia, configuração dos extras do template e download do histórico ficam na 11.4, que entrega essas rotas e telas.

- [x] Commit.

## Tarefa 11.3 — APMail
- `packages/integrations/apmail/` (HTTP + fake), com os endpoints do relatório e um limitador de 300 req/min por token, implementado com um balde de tokens em memória por processo, porque só o worker chama o APMail.
- `apmail.service.ts`: histórico por pessoa e sincronização. O job `apmail.sincronizar` roda a cada 5 min e faz uma reconciliação diária, como hoje. Visibilidade por caixa; ordem cronológica.

**Testes:** as RN-APM; o limitador não ultrapassa 300 por minuto (teste com relógio falso).

- O adaptador do worker cobre os três endpoints, com limite por token em janela móvel de 60 s e pausa por `Retry-After`. A sincronização grava o cursor após cada página concluída e refaz a leitura diariamente.
- O serviço de histórico associa as conversas aos e-mails atuais da pessoa e limita a leitura às caixas do usuário no mesmo escritório. As rotas, a atualização das caixas a partir das telas, o envelope e a exibição sanitizada do corpo ficam na 11.4.

- [x] Commit.

## Tarefa 11.4 — API e telas
**Telas** (relatório §3.1–3.6):
- Enviar e-mail (`Sheet`, com template, anexos e assinatura);
- os extras de e-mail no formulário de template;
- no Escritório, os blocos E-mail (SMTP) e APMail;
- as colunas APMail em Usuários das integrações;
- o envelope do topo (em `/api/topo`);
- a aba Atendimentos do cliente e a conversa do APMail (o e-mail recebido é mostrado num `iframe sandbox`).

**Testes:** autorização; E2E com o fake "enviar e-mail com anexo → status enviado".

- A API usa os vínculos da agenda e do cliente para autorizar prévia, envio, histórico e download. A tela mostra o status do outbox e as tentativas do SMTP.
- O envelope e as ações do APMail passam pelo worker. A aba Atendimentos reúne conversas e atendimentos por data, com acesso às conversas limitado às caixas autorizadas.
- As migrações 0033 e 0034 acrescentam a fila de consultas e permitem vincular versões avulsas às assinaturas dos templates.

- [x] Commit.

## Revisão da fase
- [ ] Tabela RN-EML/APM → teste.
- [ ] Merge.

| Regra | Teste |
|---|---|
| RN-APM-001 | [apmail.test.ts](../../packages/core/test/apmail.test.ts) |
| RN-APM-002 | [apmail.test.ts](../../packages/core/test/apmail.test.ts) |
| RN-APM-003 | [email.test.ts](../../apps/web/test/email.test.ts) |
| RN-APM-004 | [email.test.ts](../../apps/web/test/email.test.ts) |
| RN-APM-005 | [email.test.ts](../../apps/web/test/email.test.ts) |
| RN-APM-006 | [email.test.ts](../../apps/web/test/email.test.ts) |
| RN-APM-007 | [email.test.ts](../../apps/web/test/email.test.ts) |
| RN-APM-008 | [email.test.ts](../../apps/web/test/email.test.ts) |
| RN-APM-010 | [agendador.test.ts](../../apps/worker/test/agendador.test.ts), [apmail.test.ts](../../packages/core/test/apmail.test.ts) |
| RN-APM-011 | [apmail.test.ts](../../packages/core/test/apmail.test.ts) |
| RN-APM-012 | [apmail.test.ts](../../packages/core/test/apmail.test.ts) |
| RN-APM-013 | [apmail.test.ts](../../packages/core/test/apmail.test.ts) |
| RN-APM-020 | [email.test.ts](../../apps/web/test/email.test.ts) |
| RN-APM-021 | [email.test.ts](../../apps/web/test/email.test.ts) |
| RN-APM-030 | [email.test.ts](../../apps/web/test/email.test.ts), [apmail.test.ts](../../packages/core/test/apmail.test.ts) |
| RN-APM-031 | [email.test.ts](../../apps/web/test/email.test.ts), [apmail.test.ts](../../packages/core/test/apmail.test.ts) |
| RN-APM-032 | [apmail.test.ts](../../packages/core/test/apmail.test.ts) |
| RN-APM-040 | [email.test.ts](../../apps/web/test/email.test.ts) |
| RN-EML-001 | [email.test.ts](../../packages/core/test/email.test.ts) |
| RN-EML-002 | [email.test.ts](../../packages/core/test/email.test.ts) |
| RN-EML-003 | [email.test.ts](../../packages/core/test/email.test.ts) |
| RN-EML-004 | [outbox.test.ts](../../packages/core/test/outbox.test.ts), [email.test.ts](../../packages/core/test/email.test.ts) |
| RN-EML-005 | [email.test.ts](../../packages/core/test/email.test.ts) |
| RN-EML-006 | [email.test.ts](../../packages/core/test/email.test.ts) |
| RN-EML-007 | [email.test.ts](../../packages/core/test/email.test.ts) |
| RN-EML-008 | [email.test.ts](../../packages/core/test/email.test.ts) |
| RN-EML-009 | [email.test.ts](../../packages/core/test/email.test.ts) |
| RN-EML-010 | [email.test.ts](../../packages/core/test/email.test.ts) |
| RN-EML-011 | [email.test.ts](../../packages/core/test/email.test.ts) |
| RN-EML-012 | [email.test.ts](../../packages/core/test/email.test.ts) |
| RN-EML-013 | [email.test.ts](../../packages/core/test/email.test.ts) |
| RN-EML-014 | [email.test.ts](../../packages/core/test/email.test.ts) |
| RN-EML-015 | [email.test.ts](../../apps/web/test/email.test.ts), [email.spec.ts](../../e2e/email.spec.ts) |
| RN-EML-016 | [email.test.ts](../../packages/core/test/email.test.ts) |
| RN-EML-017 | [email.test.ts](../../packages/core/test/email.test.ts) |
| RN-EML-018 | [email.test.ts](../../packages/core/test/email.test.ts) |
| RN-EML-019 | [email.test.ts](../../packages/core/test/email.test.ts) |
| RN-EML-020 | [email.test.ts](../../packages/core/test/email.test.ts) |
| RN-EML-021 | [email.test.ts](../../packages/core/test/email.test.ts) |
| RN-EML-022 | [email.test.ts](../../apps/web/test/email.test.ts) |
| RN-EML-023 | [email.test.ts](../../packages/core/test/email.test.ts) |
| RN-EML-024 | [email.test.ts](../../packages/core/test/email.test.ts) |
| RN-EML-025 | [email.test.ts](../../packages/core/test/email.test.ts) |
| RN-EML-026 | [email.test.ts](../../apps/web/test/email.test.ts) |
| RN-EML-027 | [email.spec.ts](../../e2e/email.spec.ts), [email.test.ts](../../packages/core/test/email.test.ts) |
| RN-EML-028 | [email.test.ts](../../packages/core/test/email.test.ts) |
| RN-EML-029 | [email.test.ts](../../apps/web/test/email.test.ts) |
| RN-EML-030 | [email.spec.ts](../../e2e/email.spec.ts) |
