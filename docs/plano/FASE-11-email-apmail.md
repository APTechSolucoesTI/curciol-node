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

- [ ] Commit.

## Revisão da fase
- [ ] Tabela RN-EML/APM → teste.
- [ ] Merge.
