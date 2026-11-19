# Progresso da implementação

| Data | Tarefa | Resumo | Commit |
|---|---|---|---|
| 2026-11-19 | PRE.1 | Node v24.21.0 e pnpm 9.15.9 verificados | `2fec5a3` |
| 2026-11-19 | PRE.2 | Docker Engine 29.9.3 e hello-world verificados | `2fec5a3` |
| 2026-11-19 | PRE.3 | Repositório local e gitignore preparados | `2fec5a3` |
| 2026-11-19 | PRE.4 | Conferência final do ambiente | chore(ambiente): concluir preparação do Windows |
| 2026-11-19 | 00.1 | Monorepo pnpm e lint de SQL, código dinâmico e HTML | chore: monorepo base |
| 2026-11-19 | 00.2 | PostgreSQL 16 local e de testes com healthchecks ativos | chore: docker de desenvolvimento e teste |
| 2026-11-19 | 00.3 | Next.js 15 standalone, Design System, temas e tabela configurável | feat(ui): design system APTech |
| 2026-11-19 | 00.4 | Menu do Curciol, páginas provisórias e E2E de navegação e tema | feat(web): app shell e menu |
| 2026-11-19 | 00.5 | Imagens web e worker, healthcheck autenticado no PostgreSQL local e LibreOffice | chore: imagens docker |

## Autorrevisão PRE.1

- Regras RN e exemplos numéricos: a tarefa prepara ferramentas e não cita regras ou exemplos.
- Autorizações: nenhuma rota criada.
- Escopo por escritório: nenhuma consulta criada.
- Dinheiro, SQL, HTML e segredos: nenhum código de aplicação alterado.
- Mudanças de sistema: a tarefa não altera módulos.
- Telas e Design.txt: nenhuma tela criada.
- Alterações revisadas: checkboxes de ambiente e registro de progresso, antes da inicialização do git.
- Verificação: o pnpm disponível inicialmente era 11.25.0. Após a preparação pelo Corepack, o pnpm retornou 9.15.9. O manifesto e os scripts de lint, typecheck, test e build serão criados na fase 00.

No Windows, o cache do Corepack e os shims do pnpm foram instalados dentro de `.tooling` para respeitar o limite do workspace. Antes de usar o pnpm, execute na raiz em cada nova sessão do PowerShell:

```powershell
$env:COREPACK_HOME = Join-Path (Get-Location) '.tooling/corepack'
$env:PATH = "$(Join-Path (Get-Location) '.tooling/bin');$env:PATH"
pnpm --version
```

## Autorrevisão PRE.2

- Regras RN e exemplos numéricos: a verificação do Docker não cita regras nem exemplos.
- Autorizações e escopo por escritório: nenhuma rota ou consulta criada.
- Dinheiro, SQL, HTML e segredos: nenhum código de aplicação alterado.
- Mudanças de sistema e Design.txt: nenhum módulo ou tela alterado.
- Alterações revisadas: checkboxes da fase, registro de progresso e resolução do bloqueio.
- Verificação: a CLI e o servidor responderam em `docker version`; `docker run --rm hello-world` terminou com código 0.

## Resumo da fase PRE

| Comando | Saída |
|---|---|
| `node --version` | `v24.21.0` |
| `pnpm --version` | `9.15.9` |
| `docker version --format '{{.Server.Version}}'` | `29.9.3` |
| `git log --oneline -1` | `2fec5a3 docs: plano de implementacao do Curciol Node` |

O contêiner `hello-world` executou com sucesso. A PRE não tem relatório de módulo nem regras RN a cobrir. Os scripts da suíte passam a existir na fase 00. A PRE foi executada diretamente na main porque cria o repositório. Nenhum bloqueio aberto. A identidade git ficou local, conforme PEND-001.
