# Fase PRE — Preparação do ambiente (Windows)

> Primeira fase: roda antes da 00. Branch: nenhuma, porque o repositório ainda não existe; você cria a `main` aqui.
> Máquina: Windows 11, PowerShell. Use os comandos abaixo no PowerShell. Para os comandos de instalação, use `winget` (já vem com o Windows).

## Tarefa PRE.1 — Node.js e pnpm
- [x] Rode `node --version`. Se der erro ou a versão for menor que 22, instale com `winget install --id OpenJS.NodeJS.LTS -e --accept-source-agreements --accept-package-agreements`. Depois disso, um terminal novo é necessário: registre `BLOQUEIO: reabrir o Codex depois de instalar o Node`, crie `.codex-parar` e pare.
- [x] Instale o pnpm pelo corepack: `corepack enable` e depois `corepack prepare pnpm@9 --activate`. Se o corepack falhar por permissão, use `npm install -g pnpm@9`.
- [x] Confira: `pnpm --version` começa com `9.`.

## Tarefa PRE.2 — Docker
- [x] Rode `docker version`. Se responder **Client** e **Server**, está pronto: pule para o último item.
- [x] Se o comando `docker` não existir, instale com `winget install --id Docker.DockerDesktop -e --accept-source-agreements --accept-package-agreements`.
- [x] O Docker Desktop precisa de WSL2, de permissão de administrador, de reiniciar o computador e de aceitar os termos no primeiro uso. **Você não consegue concluir isso sozinho.** Depois de rodar o `winget`, ou se ele pedir elevação, registre em `docs/plano/PENDENCIAS.md`:

  `BLOQUEIO PRE.2 | Instalar/abrir o Docker Desktop | Passos para o humano: 1) se pedir, rodar "wsl --install" como administrador e reiniciar; 2) abrir o Docker Desktop, aceitar os termos e esperar "Engine running"; 3) em Settings › General, marcar "Start Docker Desktop when you sign in"; 4) apagar o arquivo .codex-parar e mandar o Codex continuar.`

  Crie `.codex-parar` com esse texto e pare.
- [x] Se o `docker` existe, mas o Server não responde, o Docker Desktop está fechado. Tente abrir com `Start-Process "$Env:ProgramFiles\Docker\Docker\Docker Desktop.exe"` e espere até 2 min, testando `docker version` a cada 10 s. Se não subir, aplique o mesmo bloqueio acima.
- [x] Confira: `docker run --rm hello-world` termina sem erro.

## Tarefa PRE.3 — Git e repositório
- [x] `git --version` (já está instalado).
- [x] Se `git config user.name` estiver vazio, configure **só neste repositório** com `git config user.name "Curciol Dev"` e `git config user.email "dev@curciol.local"` e registre em `PENDENCIAS.md` que o humano pode trocar depois.
- [x] Se a pasta ainda não for um repositório: `git init -b main`.
- [x] Crie o `.gitignore` com, no mínimo: `node_modules/`, `.next/`, `dist/`, `coverage/`, `logs/`, `.env`, `.env.*` (mas não `!.env.example`), `.codex-parar`, `.codex-aguardando-revisao`, `*.log`, `data/`, `files/`, `playwright-report/` e `test-results/`.
- [x] Commit inicial com os documentos que já existem: `git add . && git commit -m "docs: plano de implementacao do Curciol Node"`.

## Tarefa PRE.4 — Conferência final
- [ ] Rode e registre a saída em `docs/plano/PROGRESSO.md`: `node --version`, `pnpm --version`, `docker version --format '{{.Server.Version}}'` e `git log --oneline -1`.
- [ ] Siga direto para a fase 00.
