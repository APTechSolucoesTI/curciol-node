# Fase 00 — Fundação

> Leia `docs/PROMPT-MESTRE.md` antes de começar. Branch: `fase-00-fundacao`.

**Objetivo:** ter um monorepo que instala, testa e compila, um PostgreSQL em Docker e o Design System com o AppShell vazio, tudo funcionando em light e dark.

## Tarefa 00.1 — Monorepo e ferramentas

**Arquivos:**
- Criar: `package.json` (raiz, `private: true`, `packageManager: pnpm@9`), `pnpm-workspace.yaml` (`apps/*`, `packages/*`, `tools/*`), `.nvmrc` (`24`), `.gitignore`, `.editorconfig`, `.prettierrc`.
- Criar: `packages/config/{tsconfig.base.json, eslint.config.mjs, tailwind-preset.ts}`.
- Criar: os pacotes vazios `packages/{db,core,integrations,documents,shared,ui}` e `apps/{web,worker}`, cada um com `package.json` (`name: "@curciol/<nome>"`) e `tsconfig.json` herdando o base.
- Criar: `docs/plano/PROGRESSO.md` e `docs/plano/PENDENCIAS.md` (só o cabeçalho).

**Scripts da raiz:** `dev`, `build`, `lint`, `typecheck`, `test`, `e2e`, `db:generate`, `db:migrate`, `db:seed`, cada um chamando `pnpm -r --if-present <script>` ou o pacote correto.

**Regras de lint obrigatórias:**
- `no-restricted-syntax` proibindo `eval` e `new Function`;
- `react/no-danger` como erro;
- uma regra proibindo `sql.raw(` e template string dentro de `db.execute(` sem a tag `sql` (RN-SEG-003).

- [x] Passo 1: criar os arquivos acima.
- [x] Passo 2: `pnpm install && pnpm lint && pnpm typecheck` termina sem erro.
- [x] Passo 3: commit `chore: monorepo base`.

## Tarefa 00.2 — Docker do ambiente de desenvolvimento e de teste

**Arquivos:**
- `docker-compose.yml`: serviço `db` (`postgres:16`, volume `pgdata`, porta 5432, healthcheck `pg_isready`).
- `docker-compose.test.yml`: serviço `db-test` (`postgres:16`, `tmpfs`, porta 5433).
- `.env.example` com todas as variáveis, **sem valores reais**:
  - `DATABASE_URL`, `DATABASE_URL_TEST`;
  - `APP_ENV`, `APP_URL`, `APP_ENCRYPTION_KEY`, `SESSION_SECRET`;
  - `FILES_DIR`, `DESTINOS_TESTE`;
  - `PUBLICACOES_API_URL`, `PUBLICACOES_API_TOKEN`.

- [ ] Passo 1: `docker compose up -d db` e `docker compose -f docker-compose.test.yml up -d` ficam *healthy*.
- [ ] Passo 2: commit `chore: docker de desenvolvimento e teste`.

## Tarefa 00.3 — Next.js e Design System (packages/ui)

**Arquivos:**
- `apps/web` com Next.js 15 App Router, `output: "standalone"`, Tailwind e o preset de `packages/config`.
- `packages/ui/src/styles/tokens.css` com **todos** os tokens do `docs/Design.txt` §4, no light e no dark, exatamente com os valores hexadecimais da tabela. Fontes Inter e JetBrains Mono via `next/font/google`.
- shadcn/ui inicializado no estilo New York, com os componentes em `packages/ui/src/components/ui`: button, input, select, textarea, checkbox, radio-group, switch, dialog, alert-dialog, sheet, popover, dropdown-menu, tooltip, tabs, badge, table, skeleton, sonner, calendar, command, form, label, separator, scroll-area, avatar e breadcrumb.
- Componentes do produto (`Design.txt` §16) em `packages/ui/src/components/`: `AppShell`, `AppSidebar`, `AppHeader`, `PageHeader`, `PageContainer`, `SectionHeader`, `StatCard`, `StatusBadge`, `EmptyState`, `ErrorState`, `LoadingState`, `NoPermissionState`, `ConfirmDialog`, `FormSection`, `DetailPanel`, `SearchInput` (debounce de 400 ms) e `FilterPopover`.
- `ConfigurableTable` (`packages/ui/src/components/data-table/`), feito com TanStack Table. Recebe `listKey`, colunas, dados do servidor (`itens`, `total`, `page`, `pageSize`) e callbacks de página, tamanho e ordenação. Faz mostrar, ocultar e reordenar colunas, "Restaurar padrão", cabeçalho fixo e o padrão visual do `Design.txt` §8. A coluna identificadora nunca pode ser ocultada. A persistência das preferências entra na fase 01 (tarefa 01.6).
- Alternância de tema (claro, escuro e sistema), salva em cookie.

**Interfaces:**
- Produz: `@curciol/ui` com os componentes acima.
- `ConfigurableTable<T>` com as props `{ listKey: string; columns: ColunaDef<T>[]; data: { itens: T[]; total: number; page: number; pageSize: number }; onChange(q: { page, pageSize, sort?, dir? }): void; loading?: boolean; error?: unknown }`.

**Testes:**
- `packages/ui/test/configurable-table.test.tsx`: oculta uma coluna e mantém a identificadora; ordenar chama `onChange` com `sort` e `dir`; trocar o tamanho para 50 chama `onChange({page:1,pageSize:50})`.
- Teste de contraste dos tokens: os pares texto/fundo de `Design.txt` §4.3 e §4.4 dão contraste ≥ 4.5 nos dois temas.

- [ ] Passo 1: escrever os testes e ver falhar.
- [ ] Passo 2: implementar.
- [ ] Passo 3: `pnpm test && pnpm build`.
- [ ] Passo 4: página `/_design` (só em desenvolvimento) mostrando todos os componentes nos dois temas.
- [ ] Passo 5: commit `feat(ui): design system APTech`.

## Tarefa 00.4 — AppShell com o menu do Curciol

**Arquivos:** `apps/web/src/components/layout/menu.ts` e `apps/web/src/app/(app)/layout.tsx`.

Menu, na ordem do sistema atual (`menu.xml`). Cada item tem `{ rotulo, href, icone lucide, programa }`, e o `programa` é a chave de permissão usada na fase 02:
- Agendamentos (Agenda, Listagem)
- Atendimento
- Pessoas (Clientes, Parceiros, Representantes Legais, Parte Contrária, Profissionais, Fornecedores)
- Documentos (Gerar)
- Processos (Processos, Publicações, Requisição de Pagamento)
- Tarefas (Lista, Kanban, Gantt)
- Contratos (Gerar Contrato, Contratos)
- Financeiro (Fluxo de caixa, Extrato, Contas a receber, Contas a pagar, Repasses a colaboradores)
- Dashboard (Agendamento, Atendimento, Contas Caixa, Contas a receber, Contas a pagar, Contas recebidas, Contas pagas)
- Configurações, com os grupos Geral, APChat, Atendimento, Documentos, Processos, Tarefas, Contratos e Financeiro. Os itens são os do `menu.xml`, **sem** Formulários, Materiais e Tutoriais.
- Administração (Grupos, Usuários, Escritórios, Usuários das integrações, Logs de acesso, Logs de alteração, Usuários on-line, Log de tarefas agendadas)

Cada item aponta para uma página placeholder com `PageHeader` e `EmptyState` ("Em construção"), que as fases seguintes substituem.

- [ ] Passo 1: teste E2E `e2e/shell.spec.ts`: abre `/`, o menu tem os grupos acima e o tema alterna.
- [ ] Passo 2: implementar.
- [ ] Passo 3: commit `feat(web): app shell e menu`.

## Tarefa 00.5 — Imagens Docker

**Arquivos:**
- `docker/Dockerfile.web`: multi-stage, `pnpm deploy`, Next standalone, usuário não-root, `HEALTHCHECK` em `/api/health`.
- `docker/Dockerfile.worker`: multi-stage, inclui `libreoffice-writer-nogui` e as fontes `fonts-crosextra-carlito` e `fonts-dejavu` (a conversão de DOCX para PDF da fase 08 usa isso).
- `apps/web/src/app/api/health/route.ts`, que responde `{ ok: true, db: boolean }`.

- [ ] Passo 1: `docker build -f docker/Dockerfile.web .` e `docker build -f docker/Dockerfile.worker .` terminam sem erro.
- [ ] Passo 2: commit `chore: imagens docker`.

**Fim da fase:** `pnpm lint && pnpm typecheck && pnpm test && pnpm build` sem erro, `PROGRESSO.md` atualizado e merge para `main`.
