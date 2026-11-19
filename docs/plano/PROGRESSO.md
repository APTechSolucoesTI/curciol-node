# Progresso da implementação

| Data | Tarefa | Resumo | Commit |
|---|---|---|---|
| 2026-11-19 | PRE.1 | Node v24.21.0 e pnpm 9.15.9 verificados | Commit inicial (PRE.3) |
| 2026-11-19 | PRE.2 | Docker Engine 29.9.3 e hello-world verificados | Commit inicial (PRE.3) |
| 2026-11-19 | PRE.3 | Repositório local e gitignore preparados | Commit inicial (PRE.3) |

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
