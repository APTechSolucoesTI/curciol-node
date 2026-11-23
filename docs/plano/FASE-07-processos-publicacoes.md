# Fase 07 — Processos, publicações, prazos e requisições de pagamento

> Leia `docs/PROMPT-MESTRE.md`. Branch: `fase-07-processos`.
> **Fonte principal:** `04-processos-publicacoes-prazos.md`, com os prefixos RN-PRC, RN-VIN, RN-PRE, RN-PUB, RN-ETP, RN-PRZ, RN-REQ e RN-CAD (nos testes, `04/`).
> **Mudanças:** `MUDANCAS` §4/04:
> - **contagem de prazo igual à de hoje** (só sábado e domingo, sem feriados nem prorrogação);
> - classificação automática por etapa depois da sincronização;
> - só as publicações órfãs são adotadas;
> - propagação correta para o contrato;
> - um processo não pode ter dois principais;
> - publicação imutável;
> - "Não tratado" exclui o que tem data de entrega;
> - MLE com data base = data do depósito;
> - DEPRE com número e data.

## Tarefa 07.1 — Schema
**Tabelas:**
- Globais: `tribunal`, `foro`, `comarca`, `vara`, `orgao`.
- Por escritório:
  - processo: `processo`, `processo_vinculo` (com `unique` em incidente → um só principal), `envolvimento`, `area`, `assunto`, `status_processual`, `tipo_processo`;
  - andamentos: `andamento`, `tipo_andamento`;
  - publicações: `jornal`, `publicacao`, `processo_publicacoes`, `publicacao_movimentacao`, `publicacao_profissional`, `publicacao_sugestao_prazo`, `publicacao_etapa` (com os atributos `oculta_cliente`, `abertura_extrajudicial`, `abertura_judicial` e `padrao`, no lugar dos ids 1, 10, 2/8 e 15/16), `etapa_palavras_chaves`;
  - prazos: `config_busca_prazo`, `config_busca_prazo_texto`, `config_busca_a_partir`, `tipo_prazo`;
  - requisições: `requisicao_pagamento`, `requisicao_pagamento_cliente`, `requisicao_pagamento_etapa2`, `requisicao_pagamento_etapa3`, `status_requisicao_pagamento`, `tipos_requisicao_pagamento`.

**Regras de modelagem:**
- O descarte do estoque em MUDANCAS §6.3 inclui a tabela legada `movimentacao`, que registrava entradas e baixas de materiais. A trilha de publicações usa `publicacao_movimentacao` e a do processo reúne publicações e andamentos em `processo_publicacoes`.
- O protocolo DEPRE vira duas colunas: `protocolo_depre_numero text` e `protocolo_depre_data date` (04-12.8).
- `publicacao` é a tabela grande (cerca de 140 mil linhas): índices para keyset em `(escritorio_id, data_disponibilizacao desc, id desc)` e em `numero_processo`.
- `processo_view`, `view_publicacao` e `view_andamentos` viram consultas no service (ou views SQL na migração, se o relatório 12 §3 recomendar).

- [x] RN-VIN-001, RN-VIN-004 e RN-VIN-008 no banco. Testes em `packages/db/test/processos.test.ts`, com as operações do serviço na tarefa 07.2.
- [x] RN-PERF-003 em `packages/db/test/esquema.test.ts`. A migração tem índice para todas as FKs e inclui a chave de paginação de publicações.
- [x] Commit.

## Tarefa 07.2 — Processos, vínculos e família
`processo.service.ts`, `familia.service.ts`, `pre-processo.service.ts`: as RN-PRC, RN-VIN, RN-PRE e RN-CAD. Inclui o autovínculo e o processo vinculado a si mesmo (proibido). O algoritmo de família do relatório é usado também pelo portal.

**Testes:** cada RN, mais "dois principais → 409".

- [x] RN-PRC-001 a RN-PRC-011, RN-VIN-001 a RN-VIN-010, RN-PRE-001 a RN-PRE-008 e RN-CAD-001 a RN-CAD-003 em `packages/core/test/processos.test.ts`, com segundo principal → 409.
- [x] Commit.

## Tarefa 07.3 — Publicações (integração e classificação)
- `packages/integrations/publicacoes/`: o cliente HTTP da API de publicações (endpoint, autenticação e formato do relatório §6), mais o fake com fixtures fictícias.
- `publicacao.service.ts`:
  - `sincronizar(de, ate)`: deduplicação por chave do relatório, publicação imutável (04-12.9), identificação do processo pelo número, adoção **só** de órfãs (04-12.4);
  - `classificarEtapas()`, executado automaticamente ao fim de cada sincronização (04-12.2);
  - o contador "Não tratado" (04-12.10).
- Jobs no worker, conforme `MUDANCAS` §4/11 e 6.7:
  - `publicacoes.hoje`, cron `0 8,12 * * *` (todos os dias, inclusive sábado e domingo);
  - `publicacoes.sete_dias`, cron `0 7 * * 1`.
  - **Trava única:**
    - o cron e o botão manual usam o mesmo `pg_try_advisory_lock(hash('publicacoes.sincronizar'))`;
    - o botão manual chama `POST /api/publicacoes/sincronizar`, que tenta pegar a trava e, se estiver ocupada, responde **409** com `{ codigo: 'sincronizacao_em_andamento', mensagem: 'Sincronização em andamento, aguarde' }`;
    - a trava é liberada no `finally`;
    - na tela, o botão fica desabilitado enquanto `GET /api/publicacoes/sincronizacao` responder `{ emAndamento: true }`, lido do `job_execucao` sem `fim`.
  - Testes:
    - um cron e um manual simultâneos → uma sincronização roda e a outra recebe 409 (ou é pulada, no cron);
    - dois cliques manuais seguidos → o segundo recebe 409;
    - depois de um erro, a trava é liberada e uma nova sincronização começa.
  - Ao fim de cada execução, uma mensagem ao `escritorio.cron_aviso_whatsapp`: "Curciol: Crontab concluído", ou "Curciol: Verificar execução de crontab" em erro. A falha também notifica os Admins pelo sino.

**Testes:** cada RN-PUB(04) e RN-ETP; uma sincronização repetida não duplica; a classificação por palavras-chave usa os casos do relatório.

- [x] RN-PUB-001 a RN-PUB-010, RN-PUB-020 a RN-PUB-025, RN-ETP-001 a RN-ETP-004 e RN-ETP-010 em `packages/core/test/publicacoes.test.ts`.
- [x] Trava cron/manual, dois envios manuais, recuperação após erro, 401/403/404 e escopo do estado em `packages/core/test/publicacoes.test.ts` e `apps/web/test/publicacoes.test.ts`. Horários em `apps/worker/test/agendador.test.ts` e bloqueio do botão em `e2e/publicacoes-sincronizacao.spec.ts`.
- [x] Commit.

## Tarefa 07.4 — Prazos
`prazo.service.ts`: a sugestão automática de prazo (o algoritmo do relatório, RN-PRZ) com `adicionarDiasUteis` (seg–sex) e os dias corridos, **exatamente** como hoje (04-12.1 = opção "manter").

**Testes:** cada RN-PRZ, com os exemplos de data do relatório.

- [x] RN-PRZ-001 a RN-PRZ-006, RN-PRZ-010 e RN-PRZ-011 em `packages/core/test/prazo.test.ts`. As datas esperadas incluem 04/12/2026 em prazo útil e 28/11/2026 em prazo corrido.
- [x] Commit.

## Tarefa 07.5 — Requisições de pagamento
`requisicao.service.ts`: as etapas 1, 2 e 3, os status e o tipo MLE (data base = data do depósito, 04-12.7). A quitação usa a fase 04.

**Testes:** cada RN-REQ e a máquina de estados.

- [x] RN-REQ-001 a RN-REQ-009 em `packages/core/test/requisicao.test.ts`.
- [x] RN-FIN-090 e RN-FIN-091 no mesmo arquivo, incluindo o recálculo financeiro transacional e a proteção do pagamento com financeiro gerado.
- [x] Commit.

## Tarefa 07.6 — API e telas
**Telas** (relatório §3.1–3.13):
- processos: lista, formulário, detalhe e vínculos;
- publicações: lista em keyset, detalhe, prazo, sugestão de prazo e sincronizar manualmente;
- configurações: etapas, busca de prazo e "a partir de";
- andamento;
- requisição de pagamento (as telas da §5.3);
- os cadastros de tribunais, foros, comarcas, varas, órgãos, envolvimentos, áreas, assuntos, status processuais, status de requisição, tipos de andamento, prazos, prazos padrão e contagem de prazo.

**Testes:** autorização; E2E "sincronizar (fake) → publicação vinculada ao processo → sugestão de prazo → criar tarefa (stub)".

- RN-SEG-001, RN-SEG-003 e RN-SEG-006: autenticação, permissões e escopo por escritório em `apps/web/test/processos.test.ts`.
- RN-PERF-001: paginação de publicações com desempate por identificador, datas iguais e datas ausentes no mesmo arquivo.

- [x] Commit.

## Revisão da fase
- [x] Tabela das RN do relatório 04 → teste.
- [x] Merge.
