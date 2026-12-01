# Fase 15 — Endurecimento, deploy e virada

> Leia `docs/PROMPT-MESTRE.md`. Branch: `fase-15-deploy`.
> **Fonte:** `13-auditoria-seguranca-performance.md` §13 (P0, P1 e P2), `Design.txt` §14 e o `docs/plano/ROTEIRO-VIRADA.md` da fase 14.

## Tarefa 15.1 — Varredura de segurança
Para **cada** item P0 e P1 do relatório 13 §13, escreva uma verificação automatizada (teste ou regra de lint) e registre o resultado em `docs/plano/CHECKLIST-SEGURANCA.md`. Inclua:
- o teste "todas as rotas têm `permissao`", que inspeciona as rotas registradas;
- a varredura de `dangerouslySetInnerHTML`, `sql.raw` e `eval`;
- `pnpm audit --prod` sem vulnerabilidade alta ou crítica;
- os cabeçalhos de segurança;
- a varredura de segredos no repositório (gitleaks ou um script equivalente).
- Expurgo automatizado dos logs conforme MUDANCAS. Acesso tem retenção de 12 meses. Alterações cadastrais e financeiras têm retenção de cinco anos (PEND-020).

O `CHECKLIST-SEGURANCA.md` registra os controles e os resultados da auditoria, incluindo a correção do PostCSS e o aviso moderado remanescente no `uuid` transitivo.

- [x] Commit.

## Tarefa 15.2 — Performance
- Medir com dados do ETL de staging as listas de publicações, extrato, contas, agenda e tarefas: p95 abaixo de 500 ms e no máximo 5 consultas por lista (RN-PERF-001/002).
- Medir o calendário com 1 mês de uma agenda cheia.
- Corrigir com índices ou keyset. Views materializadas só se a medição passar de 1 s.

- [ ] Commit.

## Tarefa 15.3 — E2E completo
A suíte Playwright cobre o fluxo principal de cada módulo (as fases 03 a 13) mais os testes de isolamento por escritório (dois escritórios) e do portal.

- [ ] Suíte verde → commit.

## Tarefa 15.4 — Docker e Dokploy
- `docker-compose.prod.yml`, com os serviços `web`, `worker` e `db`:
  - volume persistente para o `db` e volume `files` compartilhado entre `web` e `worker`;
  - healthchecks;
  - rede interna, com o banco sem porta pública.
- Variáveis de ambiente documentadas em `docs/DEPLOY.md`, **sem valores**.
- O deploy no Dokploy (servidor indicado no relatório 13 §13 P0-9), com domínio e HTTPS, primeiro na **homologação**.
- Antes, cumprir o P0-9: firewall, painéis com acesso restrito e PostgreSQL só na rede Docker. **Isso é feito pelo operador humano**; o executor só documenta os passos.

- [ ] Commit.

## Tarefa 15.5 — Homologação e roteiro de virada
`docs/plano/ROTEIRO-VIRADA.md`, completo:
1. congelar o PHP em modo somente leitura;
2. dump final;
3. restaurar no staging;
4. `pnpm etl run` e depois `pnpm etl conferir` sem diferenças;
5. rotacionar **todos** os segredos (APChat, APMail, SMTP, banco, chaves);
6. configurar as integrações por escritório;
7. ligar os jobs;
8. virar o DNS;
9. smoke test com a lista de verificação;
10. rollback = reabrir o PHP, que nunca é alterado.

- [ ] Ensaio completo na homologação, com o tempo registrado.

## Tarefa 15.6 — ⚠️ Lembrete: backup
O backup foi **adiado por decisão do negócio** (`MUDANCAS` §1). Antes da virada para produção, **pare e peça ao usuário** a definição da política de backup: RPO e RTO, `pg_dump` diário mais WAL/PITR, cópia fora do servidor, backup do volume `files` e teste de restauração. Não vá para produção sem essa resposta registrada.

- [ ] Política de backup definida pelo usuário e implementada.
- [ ] Virada para produção.
