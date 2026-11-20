# Fase 01 — Plataforma base

> Leia `docs/PROMPT-MESTRE.md`. Branch: `fase-01-plataforma-base`.
> Fontes:
> - `11-plataforma-acesso-portal.md` §2, §6, §9 (infraestrutura, jobs, logs, arquivos);
> - `13-auditoria-seguranca-performance.md` §4 e §13;
> - `12-banco-de-dados.md` §1, §2 (bloco 11) e §5;
> - `MUDANCAS` §2, §3 e §4/11.

**Objetivo:** a base de que todos os módulos dependem: o banco, o escritório, o `Contexto`, os erros, dinheiro e datas, a rota padrão, a auditoria, os arquivos, as notificações, os jobs e a saída de mensagens.

## Tarefa 01.1 — packages/shared: Money, datas, erros

**Arquivos:**
- `packages/shared/src/money.ts`
- `packages/shared/src/datas.ts`
- `packages/shared/src/erros.ts`
- Testes em `packages/shared/test/*.test.ts`

**Interfaces (produz):**
- `class Money`, imutável, sobre decimal.js com `ROUND_HALF_UP`:
  - `Money.of(v: string | number)`; `plus`, `minus`, `times(fator: string | number)`, `div(n)` (todas arredondam para 2 casas **só** no `round()` explícito);
  - `round(): Money`;
  - `ratear(partes: (string | number)[], residuoPara: 'primeira' | 'ultima' | number): Money[]`, que divide pelos pesos e manda o resíduo de centavos para o índice indicado;
  - `dividirEmParcelas(n: number, residuoPara: 'ultima' | 'primeira'): Money[]`;
  - `toString(): string` (sempre com 2 casas), `toFormatoBR(): string` (`R$ 1.234,56`), comparações.
- `datas.ts`:
  - `TZ = 'America/Sao_Paulo'`;
  - `hojeSP(): string` (formato `YYYY-MM-DD`);
  - `adicionarMeses(dataISO, n)`, que cai no último dia do mês quando o dia não existe (MUDANCAS 05: 31/01 + 1 → 28/02 ou 29/02);
  - `diasUteisEntre` e `adicionarDiasUteis(dataISO, n)`, que pulam **só sábado e domingo** (MUDANCAS 04: prazos iguais aos de hoje);
  - `formatarBR(data)`, `inicioDoDiaSP` e `fimDoDiaSP`, que devolvem um `Date` UTC.
- `erros.ts`: `class ErroNegocio extends Error { codigo: string; status: 400 | 401 | 403 | 404 | 409 | 422 }`.

**Testes (com estes valores):**
- `Money.of('100.00').dividirEmParcelas(3,'ultima')` → `['33.33','33.33','33.34']`.
- `Money.of('0.125').round()` → `'0.13'`; `Money.of('-0.125').round()` → `'-0.13'`.
- `ratear(['1','1','1'], 'ultima')` de `'10.00'` → `['3.33','3.33','3.34']`; a soma é sempre igual ao total. Teste de propriedade com 200 totais aleatórios entre 0,01 e 1.000.000,00 e de 1 a 12 partes.
- `adicionarMeses('2026-01-31',1)` → `'2026-02-28'`; `adicionarMeses('2028-01-31',1)` → `'2028-02-29'`; `adicionarMeses('2026-01-31',2)` → `'2026-03-31'`.
- `adicionarDiasUteis('2026-11-20',1)` (sexta) → `'2026-11-23'`.
- `hojeSP()` com o relógio em `2026-11-20T02:30:00Z` → `'2026-11-19'`.

- [x] Teste → falha → implementação → passa → commit `feat(shared): money, datas e erros`.

## Tarefa 01.2 — packages/db: cliente, convenções e tabelas da plataforma

**Arquivos:**
- `packages/db/src/client.ts`: `criarDb(url)` com postgres.js e drizzle.
- `packages/db/src/schema/_comum.ts`: helpers `colunasAuditoria()`, `escritorioId()`, `exclusaoLogica()`, `dinheiro(nome)` = `numeric(14,2)`, `percentual(nome)` = `numeric(12,8)`.
- `packages/db/src/schema/plataforma.ts` e `drizzle.config.ts`.
- `packages/db/test/fixtures.ts` e `packages/db/test/setup.ts` (migra o `curciol_test` e limpa com `TRUNCATE ... CASCADE` entre testes).

**Tabelas desta tarefa:**
- `escritorio`, com as colunas de `curciol-schema.sql`, exceto os tokens, que ficam cifrados em `escritorio_integracao`. Acrescente:
  - `cron_aviso_whatsapp text` (padrão `'5519988790174'`, MUDANCAS §4/11);
  - `codigo text unique`.
- `escritorio_integracao`:
  - colunas `id`, `escritorio_id`, `tipo` (CHECK `apchat`, `apmail`, `smtp`), `config jsonb` (dados não secretos), `segredo_cifrado bytea`, `atualizado_em`;
  - `unique (escritorio_id, tipo)`.
- `auditoria`: `id`, `escritorio_id`, `entidade`, `entidade_id`, `acao` (`criar`, `alterar`, `excluir`, `estornar`, `acao_especial`), `antes jsonb`, `depois jsonb`, `usuario_id`, `request_id`, `criado_em`. Índices em `(entidade, entidade_id)` e em `criado_em`.
- `arquivo`: `id uuid`, `escritorio_id`, `nome_original`, `mime`, `tamanho`, `sha256`, `caminho` (relativo a `FILES_DIR`), `criado_por`, `criado_em`.
- `notificacao` (o sino): `id`, `escritorio_id`, `usuario_id`, `titulo`, `mensagem`, `icone`, `link`, `lida_em`, `criado_em`. Origem: `system_notification` do relatório 10, §3.13 e RN-NOT-*.
- `job_execucao`: `id`, `job`, `inicio`, `fim`, `status` (`ok`, `erro`), `mensagem`, `escritorio_id null`. Substitui o `log_crontab`.
- `mensagem_saida` (outbox):
  - `id`, `escritorio_id`, `canal` (`whatsapp`, `email`), `destino`, `payload jsonb`;
  - `status` (`pendente`, `enviando`, `enviado`, `falhou`, `bloqueado_ambiente`), `tentativas`, `proxima_tentativa_em`, `erro`;
  - `origem_tipo`, `origem_id`, `criado_em`, `enviado_em`.
- `preferencia_lista`: `usuario_id`, `list_key`, `config jsonb`, PK `(usuario_id, list_key)`.

**Testes:**
- `esquema.test.ts`: a migração aplica do zero.
- Toda FK tem índice: uma consulta em `pg_constraint` e `pg_index` não devolve nenhuma FK sem índice. Este teste fica valendo para **todas as fases**.
- Nenhuma coluna `double precision` em tabela nova.

- [x] Teste → falha → implementação → passa → commit `feat(db): base e tabelas de plataforma`.

## Tarefa 01.3 — Contexto, rota padrão e erros na API

**Arquivos:**
- `packages/core/src/contexto.ts`
- `packages/core/src/autorizacao.ts`
- `apps/web/src/lib/api/rota.ts`
- `apps/web/src/lib/api/respostas.ts`
- `apps/web/src/middleware.ts` (cabeçalhos de segurança RN-SEG-016, CSP com nonce)

**Interfaces (produz):**
- `type Contexto = { db: Db; usuario: { id: number; nome: string; isAdmin: boolean; isSocio: boolean }; escritorioId: number; permissoes: Set<string>; agora: Date; requestId: string }`.
- `exigir(ctx, permissao: string): void`. Lança 403. Admin passa sempre. Sócio passa em tudo, exceto `admin:*`.
- `rota({ permissao?: string | null, entrada?: ZodSchema, publica?: boolean }, handler: (ctx, entrada) => Promise<unknown>)`, que devolve um Route Handler. A ordem é fixa:
  1. resolve a sessão (fase 02; até lá, um `resolverSessao` injetável que os testes simulam);
  2. 401 se não houver sessão;
  3. `exigir`;
  4. `entrada.strict().parse` (400 com erros por campo);
  5. handler;
  6. `ErroNegocio` → `{ erro: { codigo, mensagem } }` com o status;
  7. qualquer outro erro → 500 `{ erro: { codigo: 'interno', mensagem: 'Erro inesperado', requestId } }` e log pino.
- Helper de lista: `paginacao(schemaFiltros, colunasOrdenaveis: readonly string[])`, que gera o Zod de `page`, `pageSize` (10, 20, 30, 50 ou 100), `sort` (enum das colunas), `dir` e `q`.

**Testes:**
- Rota sem sessão → 401; sem permissão → 403; `ErroNegocio(…,409)` → 409 com o corpo padrão.
- Exceção genérica → 500 sem a mensagem original no corpo.
- `sort=nome;drop` → 400.
- Os cabeçalhos HSTS, `nosniff` e CSP estão presentes.

- [x] Teste → falha → implementação → passa → commit `feat(core): contexto, autorização e rota padrão`.

## Tarefa 01.4 — Auditoria, criptografia e logs

**Arquivos:**
- `packages/core/src/auditoria.ts`: `registrarAuditoria(tx, ctx, { entidade, entidadeId, acao, antes?, depois? })`, gravado na mesma transação.
- `packages/core/src/cripto.ts`: `cifrar(texto): Buffer` e `decifrar(buf): string` com AES-256-GCM e `APP_ENCRYPTION_KEY`.
- `packages/core/src/log.ts`: pino com `redact` para `senha`, `password`, `token`, `cpf`, `cnpj`, `authorization` e `*.segredo*`.

**Testes:**
- Cifrar e decifrar dá o texto original; um buffer adulterado lança erro.
- Uma auditoria feita dentro de uma transação que dá rollback não fica gravada.
- Um log com `{cpf:'12345678900'}` sai com `[Redacted]`.

- [x] Commit `feat(core): auditoria, cripto e log`.

## Tarefa 01.5 — Arquivos (upload e download seguros)

**Arquivos:**
- `packages/core/src/arquivos/arquivo.service.ts`
- `apps/web/src/app/api/arquivos/route.ts` (POST)
- `apps/web/src/app/api/arquivos/[id]/route.ts` (GET)

**Interfaces:**
- `salvarArquivo(ctx, { nome, bytes: Uint8Array, permitidos: readonly string[], maxBytes: number }): Promise<{ id: string }>`:
  - confere o tipo real com file-type e recusa se não estiver em `permitidos`;
  - grava em `FILES_DIR/<escritorio>/<aaaa>/<mm>/<uuid>`.
- `abrirArquivo(ctx, id, autorizar: (arquivo) => Promise<boolean>)`: stream com `Content-Disposition: attachment` e nome sanitizado (RN-SEG-011/012).
- Constantes: `TIPOS_DOCUMENTO = ['pdf','docx','doc','xlsx','xls','jpg','jpeg','png','txt','odt']`, `MAX_ARQUIVO = 10 MB`, `MAX_ENVIO = 20 MB` (relatório 09).

**Testes:**
- Um `.php` renomeado para `.pdf` é recusado.
- Arquivo de 10 MB + 1 é recusado.
- Arquivo de outro escritório → 404.
- O caminho nunca aceita `..`.

- [x] Commit `feat(core): arquivos seguros`.

## Tarefa 01.6 — Preferências de lista e notificações (sino)

**Arquivos:**
- `packages/core/src/preferencias/*`
- `packages/core/src/notificacoes/notificacao.service.ts`
- `apps/web/src/app/api/topo/route.ts`
- O componente do sino no `AppHeader`

**Interfaces:**
- `salvarPreferenciaLista(ctx, listKey, config)` e `lerPreferenciaLista(ctx, listKey)`. O `ConfigurableTable` passa a persistir as preferências.
- `notificar(tx, { escritorioId, usuarioIds: number[], titulo, mensagem, link?, icone? })`.
- `GET /api/topo`: endpoint **único** do topo, com sino, contadores do APChat e do APMail (preenchidos nas fases 10 e 11) e `ETag`, respondendo `304` quando nada mudou. O cliente consulta a cada **10 s**, com pausa enquanto a aba estiver oculta (RN-PERF-005).

**Testes:**
- Mesma `ETag` → 304.
- Notificação marcada como lida some da contagem.
- Um usuário não vê a notificação de outro.

- [x] Commit `feat(core): preferências de lista e sino`.

## Tarefa 01.7 — Worker: jobs e outbox

**Arquivos:**
- `apps/worker/src/index.ts`
- `apps/worker/src/agendador.ts`
- `apps/worker/src/jobs/registro.ts`
- `packages/core/src/mensageria/outbox.ts`
- `packages/core/src/mensageria/ambiente.ts`

**Interfaces:**
- `registrarJob({ nome, cron: string, executar: (ctx: ContextoJob) => Promise<string | void> })`:
  - roda com `pg_try_advisory_lock(hash(nome))` e pula se outra instância estiver rodando;
  - grava em `job_execucao`;
  - em erro, notifica os Admins pelo sino (`MUDANCAS` §6.7).
- `enfileirarMensagem(tx, { escritorioId, canal, destino, payload, origem })`.
- `despacharMensagens(adaptadores)`:
  - `SELECT ... FOR UPDATE SKIP LOCKED LIMIT 20` nas pendentes vencidas;
  - aplica a regra de ambiente;
  - chama o adaptador do canal;
  - em falha, faz retentativa com backoff (1, 5, 15, 60 min; no máximo 5 tentativas, como os lembretes de hoje, relatório 08) e depois marca `falhou`.
- `podeEnviar(destino, canal)`: `true` em produção. Fora de produção, `true` só se o destino estiver em `DESTINOS_TESTE`; senão o status vira `bloqueado_ambiente`.
- Regras de envio e concorrência desta tarefa: relatório 08 (RN-AMB-001, RN-AMB-002, RN-AMB-003) e relatório 13 (RN-PERF-006).

**Testes:**
- Dois despachantes em paralelo não enviam a mesma mensagem duas vezes.
- Com `APP_ENV=homologacao` e sem `DESTINOS_TESTE`, nada é enviado e o status fica `bloqueado_ambiente`.
- Na 5ª falha, o status vira `falhou`.
- Um job com o lock ocupado é pulado.

- [x] Commit `feat(worker): agendador e outbox`.

## Tarefa 01.8 — Escritório (cadastro básico)

**Fontes:** `01-pessoas-cadastros.md` (EscritorioForm, §3.11) e `09-email-apmail.md` §3.3.

**Arquivos:**
- `packages/core/src/escritorio/*`
- `apps/web/src/app/api/escritorios/**`
- `apps/web/src/app/(app)/admin/escritorios/**`

Lista e formulário com os dados cadastrais, o logo do documento (arquivo), a URL do sistema e o número de aviso do cron. Os blocos de integração (APChat, APMail, SMTP) mostram só "configurado / não configurado" e são concluídos nas fases 10 e 11.

**Testes:** CRUD, CNPJ só com números e validado, permissão `escritorios:*`, inativação em vez de exclusão.

- [x] Commit `feat(escritorio): cadastro`.

**Fim da fase:** todos os testes passando, `PROGRESSO.md` atualizado e merge.

**Regras transversais cobertas nesta fase:**
- 04: RN-PRZ-006 (datas e prazos).
- 05: RN-FIN-006 (rateio e arredondamento).
- 08: RN-AMB-001, RN-AMB-002 e RN-AMB-003 (bloqueio de envios).
- 10: RN-NOT-003 e RN-NOT-004 (registro e leitura de notificações).
- 11: RN-INF-001, RN-INF-002, RN-INF-003, RN-INF-008 e RN-INF-009 (ambiente, filtros, busca e arquivos). Avisos de publicação, sessões e portal são verificados nas respectivas fases.
- 13: RN-ARQ-002, RN-PERF-003, RN-PERF-005, RN-PERF-006, RN-SEG-001, RN-SEG-003, RN-SEG-004, RN-SEG-006, RN-SEG-011, RN-SEG-012, RN-SEG-014, RN-SEG-016 e RN-SEG-019.
- O relatório 12 especifica propriedades do esquema sem IDs RN. A cobertura nesta fase é verificada em `packages/db/test/esquema.test.ts`.
