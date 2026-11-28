# Fase 12 — Tarefas, dashboards e notificações

> Leia `docs/PROMPT-MESTRE.md`. Branch: `fase-12-tarefas`.
> **Fonte principal:** `10-tarefas-dashboards.md` (RN-TAR, RN-NOT e RN-PRF; prefixo `10/`).
> **Mudanças:** `MUDANCAS` §4/10:
> - todos veem, mas só o destinatário, o criador ou o master editam;
> - editar não reinicia o status, e a hora de disponibilização é gravada certa (o bug RN-TAR-004 corrigido);
> - "pendente" e "expirado" deixam de fora as canceladas e arquivadas;
> - tarefa em publicação sem prazo é permitida;
> - horas trabalhadas com totais e validação;
> - o vínculo com o andamento é guardado;
> - quem é avisado: o destinatário, na atribuição, nunca quem fez a ação;
> - dashboards sem cancelados e faltas, no mês atual, respeitando o filtro;
> - gantt só leitura, respeitando a visibilidade;
> - tutoriais em vídeo descartados.

## Tarefa 12.1 — Schema
**Tabelas:** `tarefa` (com `andamento_id null`), `tarefa_cliente`, `tarefa_comentario`, `tarefa_configuracao`, `tarefa_horas_trabalhadas` (com `CHECK fim >= inicio`), `tarefa_movimentacao`, `tarefa_status` (com as flags `fim`, `cancelado` e `inicial` no lugar dos ids fixos), `tarefa_usuario_master`, `tarefa_vinculo` e `preferencia_sistema`. A view `cliente_tarefas` vira uma consulta.

- As migrações 0035 e 0036 criam as tabelas e os índices. A consulta de tarefas por cliente mantém os vínculos diretos e os que vêm de contratos ligados a processos e publicações.
- O prazo de entrega da tarefa é obrigatório. O prazo da publicação continua opcional. As preferências do sistema são vinculadas ao usuário no escritório.

- [x] Commit.

## Tarefa 12.2 — Services
`tarefa.service.ts`:
- criar, a partir da lista, de uma publicação, de um andamento ou como subtarefa;
- trocar o status (RN-TAR-010: bloqueios por subtarefa, arquivada e cancelada; movimentação; `data_entrega`; arquivamento automático quando o status tem `fim`);
- comentários e horas;
- ao concluir todas as tarefas de uma publicação, perguntar se grava a `data_entrega` (RN-TAR-011);
- permissões de ação conforme a mudança;
- notificações.

**Testes:** cada RN-TAR e RN-NOT, com as mudanças aplicadas; um usuário que não é destinatário, criador nem master recebe 403 ao editar.

- RN-TAR-001 a RN-TAR-021 cobertas nos testes de serviço e esquema. RN-NOT-001 a RN-NOT-004 cobertas nos testes de atribuição, entrega APChat e sino.
- A criação manual guarda o andamento e a atualização da publicação verifica a conclusão dentro da transação. A ligação do adaptador de tarefas às rotas e telas entra na 12.4.
- [x] Commit.

## Tarefa 12.3 — Dashboards
`dashboard-agenda.service.ts` e `dashboard-atendimento.service.ts`: indicadores da seção 8 do relatório, com consultas parametrizadas e escopo por escritório. Agendamento entrega seis indicadores. Atendimento entrega cinco, conforme o descarte de convênio em MUDANCAS §4/03 e §6.3, registrado em PEND-087.

**Testes:** cada fórmula, com fixture; um filtro malicioso é recusado pelo Zod.

- As fixtures conferem os valores e contagens, o mês no fuso de São Paulo, os cancelamentos, as faltas, a seleção de agenda e o isolamento entre escritórios.
- [x] Commit.

## Tarefa 12.4 — API e telas
**Telas** (relatório §3.1–3.14):
- a lista de tarefas, com os contadores;
- formulário, consulta e resumo da tarefa pai;
- alterar status, comentário e horas;
- o kanban, com arrastar entre colunas e "carregar mais" respeitando a visibilidade;
- o gantt só leitura, feito com CSS grid, sem biblioteca nova;
- a impressão em PDF;
- a configuração e os status de tarefa;
- as preferências do sistema;
- os dashboards de Agendamento e de Atendimento.

**Testes:** autorização; E2E "criar a tarefa a partir da publicação → mover no kanban até concluir → a publicação pergunta sobre a data de entrega".

- A criação pode partir da publicação ou do andamento. Cliente, processo e publicação mostram as tarefas vinculadas. O PDF e o carregamento por coluna usam o escopo da listagem. O Gantt mantém os rótulos visíveis durante a rolagem.
- [x] Commit.

## Revisão da fase
- [x] Tabela RN-TAR/NOT/PRF → teste.
- [x] Merge local na `main` (`3d1d9c8`), com a suíte completa e o verificador de regras executados após a integração.

| Regras | Testes |
|---|---|
| RN-TAR-001 a RN-TAR-008 | `packages/core/test/tarefas.test.ts` e `e2e/tarefas.spec.ts` |
| RN-TAR-009 a RN-TAR-013 | `packages/core/test/tarefas.test.ts`, `apps/web/test/tarefas.test.ts` e `e2e/tarefas.spec.ts` |
| RN-TAR-014 a RN-TAR-021 | `packages/core/test/tarefas.test.ts` e `packages/db/test/tarefas.test.ts` |
| RN-NOT-001 | `packages/core/test/tarefas.test.ts` |
| RN-NOT-002 | `packages/core/test/apchat-entregas.test.ts` |
| RN-NOT-003 e RN-NOT-004 | `apps/web/test/topo.test.ts`, `apps/web/test/tarefas.test.ts` e `e2e/topo.spec.ts` |
| RN-PRF-001 | `packages/db/test/tarefas.test.ts` e `apps/web/test/tarefas.test.ts` |
