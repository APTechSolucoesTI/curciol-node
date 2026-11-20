# Fase 02 — Acesso: login, sessões, usuários, grupos e telas

> Leia `docs/PROMPT-MESTRE.md`. Branch: `fase-02-acesso`.
> Fontes:
> - `11-plataforma-acesso-portal.md` §3.1–3.11, §4 (RN-ACE-*, RN-SES-*, RN-PER-*), §7 e §9;
> - `13-auditoria...` RN-SEG-006 a 010;
> - `MUDANCAS` §2 e §6.4/6.6.

**Objetivo:**
- login da equipe com escolha de escritório;
- sessões no banco;
- 2FA;
- "esqueci a senha";
- usuários, grupos e a tela de permissões "grupo de usuários × conjunto de telas e ações";
- logs de acesso e de alteração e usuários on-line.

## Tarefa 02.1 — Schema de acesso

**Tabelas:**
- `usuario`:
  - `id`, `nome`, `login unique`, `email`, `senha_hash`, `senha_algoritmo` (`argon2id` | `bcrypt_legado` | `md5_legado`), `precisa_redefinir boolean`;
  - `totp_segredo_cifrado`, `totp_ativo`, `ativo`, `pessoa_id null` (o profissional ligado ao usuário, relatório 11), `ultimo_acesso_em`;
  - colunas de auditoria.
- `usuario_escritorio`: `usuario_id`, `escritorio_id`, `padrao boolean`, PK composta.
- `grupo`: `id`, `nome`, `codigo unique null` (`admin`, `socio` e os grupos-semente), `descricao`.
- `programa`: a tela. `codigo unique` (o mesmo do `menu.ts`), `nome`, `modulo`, `acoes text[]` (as ações possíveis daquela tela).
- `grupo_programa`: `grupo_id`, `programa_id`, `acoes text[]` (as ações liberadas).
- `usuario_grupo`: `usuario_id`, `grupo_id`.
- `usuario_programa`: permissão direta, que existe hoje em `system_user_program`. Colunas `usuario_id`, `programa_id`, `acoes text[]`.
- `sessao`: `id` (hash SHA-256 do token), `usuario_id`, `escritorio_id`, `tipo` (`equipe`, `portal`), `criado_em`, `ultimo_uso_em`, `expira_em`, `ip`, `user_agent`, `revogada_em`.
- `login_tentativa`: `identificador`, `ip`, `sucesso`, `criado_em` (RN-SEG-008).
- `token_uso_unico`: `hash`, `finalidade` (`redefinir_senha`, `primeiro_acesso`, `link_agendamento`), `usuario_id null`, `pessoa_id null`, `dados jsonb`, `expira_em`, `usado_em` (RN-SEG-010).
- `log_acesso`: `usuario_id`, `escritorio_id`, `login_em`, `logout_em`, `ip`, `user_agent`.

**Seed (`pnpm db:seed`):**
- grupos com os nomes de hoje (Admin, Agendamentos, Atendimento, Pessoas, Processos, Contratos, Documentos, Financeiro, Financeiro do agendamento, Tarefas, Dashboard, Configurações, Básico) **mais** o grupo **Sócio**;
- um `programa` para cada item do menu (fase 00.4), com as ações padrão `ver`, `criar`, `editar`, `excluir`. As ações especiais (`quitar`, `desquitar`, `compensar`, `descompensar`, `exportar`, `gerar_financeiro`, `desfazer_financeiro`, `alterar_status`, `invalidar`, `reabrir`) entram em cada fase, na tarefa de API do módulo, como uma migração de dados idempotente.

- [x] Teste de esquema → commit `feat(db): schema de acesso`.

## Tarefa 02.2 — Senhas e login da equipe

**Interfaces (packages/core/src/acesso/):**
- `hashSenha(s)` com argon2id.
- `verificarSenha(usuario, s): Promise<{ ok: boolean; rehash?: string }>`:
  - `bcrypt_legado` válido → `ok` + `rehash` em argon2id (MUDANCAS 6.4);
  - `md5_legado` → sempre `ok: false`, com `precisa_redefinir` (RN-SEG-007).
- `login(db, { login, senha, totp?, ip, ua }): Promise<{ sessaoToken, escritorios: {id,nome}[], exige2fa?: true }>`:
  - limite de 10 falhas por login em 15 min e 100 por IP em 15 min, com mensagem genérica;
  - 2FA obrigatório para Admin e Financeiro e opcional para os demais. A configuração inicial de quem ainda não ativou o TOTP entra na 02.3;
  - com **um** escritório, entra direto nele; com mais de um, devolve a lista para escolha.
- `escolherEscritorio(sessao, escritorioId)`: confere `usuario_escritorio`, grava na sessão e regenera o token.
- `trocarEscritorio(ctx, escritorioId)`: mesma checagem, sem novo login.
- No cadastro de escritório, vincular o criador em `usuario_escritorio` na mesma transação. Rejeitar escritório inativo na escolha, troca e resolução de sessão (PEND-012).
- `logout(sessao)`: revoga no servidor.
- Expiração: 8 h de inatividade e 12 h absolutas (RN-SEG-009). O cookie `sid` é `HttpOnly; Secure; SameSite=Lax`.
- Sessões são revogadas quando a senha ou os grupos do usuário mudam.

**Testes:**
- Login certo e login errado (mensagem genérica).
- Na 11ª falha o login é bloqueado, mesmo com a senha certa.
- Hash bcrypt legado entra e é trocado por argon2id.
- MD5 legado exige redefinição.
- Usuário com 2 escritórios precisa escolher, e escolher um escritório sem vínculo → 403.
- Sessão expirada → 401; após logout → 401; troca de senha derruba as outras sessões.

- [x] Commit `feat(acesso): login, sessões e escolha de escritório`.

## Tarefa 02.3 — 2FA e "esqueci a senha"

**Interfaces:**
- `iniciarTotp(ctx)` devolve o QR em `otpauth://`; `confirmarTotp(ctx, codigo)`.
- Para Admin e Financeiro sem TOTP, permitir o primeiro cadastro com autorização temporária restrita ao fluxo de configuração (PEND-015).
- `solicitarRedefinicao(login | email)`:
  - responde sempre igual, sem revelar se o usuário existe;
  - enfileira um e-mail (outbox) com um link de uso único válido por 1 h.
- `redefinirSenha(token, novaSenha)`: mínimo de 12 caracteres (RN-SEG-007).

**Testes:**
- Token usado duas vezes → 410.
- Token expirado → 410.
- TOTP errado → 401.

- [x] Commit `feat(acesso): 2fa e redefinição de senha`.

## Tarefa 02.4 — Permissões

**Interfaces:**
- `carregarPermissoes(db, usuarioId, escritorioId): Set<string>`: união de `grupo_programa` e `usuario_programa`, no formato `programa:acao`.
- Revogar sessões na mesma transação que alterar grupos de um usuário, reaproveitando `revogarSessoesUsuario` da 02.2.
- Regras fixas:
  - Admin pode tudo;
  - Sócio pode tudo, exceto `admin:*` (usuários Admin, segurança e integrações);
  - só Admin altera conta de Admin (RN `ContaAdmin`, relatório 11).

**Testes:**
- Usuário em dois grupos recebe a união das permissões.
- Permissão direta soma às dos grupos.
- Sócio recebe 403 em `admin:usuarios:editar` para um usuário Admin.
- A mudança de grupo vale na próxima requisição.

- [x] Commit `feat(acesso): permissões`.

## Tarefa 02.5 — Telas de acesso

**Telas:** siga `11-plataforma-acesso-portal.md` §3 e o Design System.
- `/login`: usuário e senha, depois 2FA e por fim a escolha de escritório; link "Esqueci a senha".
- `/redefinir-senha/[token]`.
- Troca de escritório no `AppHeader`, visível só para quem tem mais de um.
- **Administração › Usuários:** lista e formulário com dados, escritórios, grupos e permissões diretas; ações ativar/inativar, redefinir senha (envia link) e desativar 2FA (só Admin).
- **Administração › Grupos:** lista e formulário. O formulário tem uma grade **telas × ações** com checkboxes agrupados por módulo, "marcar todas do módulo" e uma busca. É a tela "grupo de usuários × conjunto de telas" pedida (`MUDANCAS` 6.6).
- **Administração › Usuários on-line:** sessões ativas, com o botão "Derrubar sessão".
- **Logs › Acesso** (`log_acesso`) e **Logs › Alterações** (`auditoria`, filtrável por entidade, usuário e período).
- **Log de tarefas agendadas:** a tabela `job_execucao`.
- **Perfil do usuário:** dados, troca de senha e ativação do 2FA.

**Testes:**
- E2E: login → escolher escritório → menu mostra só os módulos permitidos.
- O Admin cria um grupo com "Contas a receber: ver" e o usuário desse grupo vê só essa tela.

- [x] Commit `feat(web): telas de acesso e administração`.

**Fim da fase:** suíte verde, `PROGRESSO.md` atualizado e merge.

**Regras verificadas na fase**

- Relatório 11. RN-ACE-001, RN-ACE-002, RN-ACE-003, RN-ACE-004, RN-ACE-005, RN-ACE-006, RN-ACE-007, RN-ACE-008, RN-ACE-009, RN-ACE-010, RN-ACE-012, RN-ACE-013, RN-ACE-020, RN-ACE-021, RN-ACE-023, RN-ACE-024, RN-ACE-025, RN-ACE-026 e RN-INF-013.
- Relatório 13. RN-SEG-001, RN-SEG-006, RN-SEG-007, RN-SEG-008 e RN-SEG-009 e RN-SEG-010.
- A cobertura usa as regras aplicáveis à fase. Portal, permissões de integração e importação de vínculos pertencem às fases de seus módulos. As decisões sobre ações legadas, cadastro TOTP e retenção estão em PEND-018 a PEND-020.
