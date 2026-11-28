# Fase 13 — Portal do cliente

> Leia `docs/PROMPT-MESTRE.md`. Branch: `fase-13-portal`.
> **Fonte principal:** `11-plataforma-acesso-portal.md` §3.12 e RN-POR, RN-PUB(11) e RN-INT (prefixo `11/`), mais `04-...` (família de processos no portal, `docs/spec-portal-processos-vinculados.md` resumido no relatório 04).
> **Mudanças:**
> - só os **clientes** têm login, e o representante só quando representa um cliente (01-1);
> - o acesso começa por um link para definir a senha, com "esqueci a senha";
> - as senhas atuais migram como hash e continuam valendo (6.4);
> - "Meus atendimentos" **não existe**;
> - login pelo CPF/CNPJ com limite de tentativas (10 por identificador em 15 min, RN-SEG-008).

## Tarefa 13.1 — Schema e acesso
**Tabela `portal_acesso`:** `pessoa_id`, `escritorio_id`, `login` (CPF/CNPJ só com dígitos), `senha_hash`, `senha_algoritmo`, `ativo`, `ultimo_acesso_em`.

`portal.service.ts`:
- `loginPortal`, com sessão do tipo `portal` e 30 min de inatividade;
- `enviarPrimeiroAcesso(pessoaId)`, que gera um token de uso único de 72 h e o envia por WhatsApp ou e-mail pelo outbox, com `{{link_primeiro_acesso}}`;
- redefinição de senha.

**Testes:** apenas cliente; o limite de tentativas; o token de uso único.

- [x] Commit.
- `portal-acesso.test.ts` cobre também a sessão delegada, a recuperação, o hash legado e a revogação das sessões na troca de documento.

## Tarefa 13.2 — Conteúdo do portal
Tudo o que o portal mostra hoje (relatório 11 §3.12): processos do cliente e da família de processos (com a regra conservadora do relatório 04), andamentos e publicações das etapas não ocultas (`publicacao_etapa.oculta_cliente = false`), agendamentos e os documentos permitidos.

**Toda consulta usa o `pessoa_id` da sessão**, nunca de um parâmetro (RN-SEG-017).

**Testes:** para **cada** rota do portal, o id de outro cliente → 404, inclusive downloads e processos da família; a etapa oculta não aparece.

- [x] Commit.
- `portal-conteudo.test.ts` cobre a autorização das sete rotas, as etapas e a timeline da família, o PDF por documento e a página de 100 processos em cinco consultas.

## Tarefa 13.3 — Telas do portal
`apps/web/src/app/portal/**`: login, primeiro acesso, redefinir senha, início, processos, detalhe do processo, agendamentos e documentos. É **mobile-first**, com o Design System. O gradiente institucional só aparece na tela de login (`Design.txt` §3).

No cadastro de cliente (fase 03), o botão "Enviar acesso ao portal" fica visível só para clientes.

**Testes:** E2E "enviar acesso → definir senha → ver os processos da família → não ver o processo de outro cliente".

- [ ] Commit.

## Revisão da fase
- [ ] Tabela RN-POR/PUB(11)/INT → teste.
- [ ] Merge.
