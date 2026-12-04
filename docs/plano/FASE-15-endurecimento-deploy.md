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

### Medição local do ETL

Em 1º de dezembro de 2026, medição dos serviços com 40 chamadas por cenário após uma chamada de aquecimento. O tempo inclui as consultas e a montagem da resposta do serviço. O p95 é a 38ª amostra ordenada e a coluna de consultas mostra o maior número de comandos SQL em uma chamada. O recorte de datas foi fevereiro de 2026.

| Cenário | Itens retornados | p95 | Consultas |
|---|---:|---:|---:|
| Publicações | 100 | 50,87 ms | 2 |
| Extrato | 100 | 17,85 ms | 1 |
| Contas a receber | 100 | 14,29 ms | 2 |
| Agendamentos | 100 | 20,84 ms | 4 |
| Tarefas | 100 | 28,11 ms | 3 |
| Calendário mensal | 560 | 33,20 ms | 8 |

O PostgreSQL 16 local recebeu 12.000 publicações, 12.001 movimentos de extrato, 12.001 contas, 560 agendamentos e 12.000 tarefas fictícias pelo ETL. A conferência aprovou sem quarentena. As listas passaram com os índices e a paginação atuais. O calendário foi medido à parte com 20 agendamentos por dia, além das consultas de acesso e dos recursos vinculados.

Para repetir o ensaio, copie a origem fictícia da fase 14 para `curciol_ensaio15_origem`, aplique `tools/etl/test/desempenho-legado.sql`, exporte o schema `legacy` e rode `tools/etl/ensaio.sh` num destino vazio `curciol_ensaio15_destino`. Atualize as estatísticas com `ANALYZE` no destino. Aponte `ETL_DESTINO_DATABASE_URL` para esse banco local e execute:

```powershell
node --experimental-transform-types packages/core/scripts/medir-listas.ts 4 5 1 2026-02
```

- [x] Commit.

## Tarefa 15.3 — E2E completo
A suíte Playwright cobre o fluxo principal de cada módulo (as fases 03 a 13) mais os testes de isolamento por escritório (dois escritórios) e do portal.

| Fase | Fluxo validado no navegador |
|---|---|
| 03 | Cadastro de cliente com CEP e configuração de tipo de profissional em `pessoas.spec.ts` e `cadastros-gerais.spec.ts`. |
| 04 | Conta a receber parcelada, baixa parcial, extrato e saldo em `financeiro.spec.ts`. |
| 05 | Busca de horário, agendamento e confirmação pública em `agenda.spec.ts`. |
| 06 | Abertura, histórico e finalização da ficha de atendimento em `atendimento.spec.ts`. |
| 07 | Sincronização de publicação, confirmação de prazo e preparação de tarefa em `processos-publicacoes.spec.ts`. |
| 08 | Contrato PF, geração de Word e PDF e conta a receber em `contratos.spec.ts`. |
| 09 | Geração do financeiro do levantamento e download da prestação de contas em `levantamentos.spec.ts`. |
| 10 | Contatos, templates, envio WhatsApp e confirmação simulada em `apchat.spec.ts`. |
| 11 | Envio SMTP com anexo em `email.spec.ts` e estado de indisponibilidade do APMail em `topo.spec.ts`. |
| 12 | Criação e entrega de tarefa, Gantt, painéis com filtro de mês e notificações em `tarefas.spec.ts`, `dashboards.spec.ts` e `topo.spec.ts`. |
| 13 | Envio do acesso, definição de senha, família processual e 404 de processo de outro cliente em `portal.spec.ts`. |

`isolamento-escritorios.spec.ts` troca entre dois escritórios no mesmo navegador. O teste confirma a lista da unidade ativa e o 404 no detalhe da unidade inativa, antes e depois da troca.

- [x] Suíte verde → commit.

## Tarefa 15.4 — Docker e Dokploy
- `docker-compose.prod.yml`, com os serviços `web`, `worker` e `db`:
  - volume persistente para o `db` e volume `files` compartilhado entre `web` e `worker`;
  - healthchecks;
  - rede interna, com o banco sem porta pública.
- Variáveis de ambiente documentadas em `docs/DEPLOY.md`, **sem valores**.
- O deploy no Dokploy (servidor indicado no relatório 13 §13 P0-9), com domínio e HTTPS, primeiro na **homologação**.
- Antes, cumprir o P0-9: firewall, painéis com acesso restrito e PostgreSQL só na rede Docker. **Isso é feito pelo operador humano**; o executor só documenta os passos.

O `docker-compose.prod.yml` mantém o PostgreSQL na rede interna e monta o mesmo volume privado de arquivos no web e no worker. O teste renderiza o Compose com variáveis fictícias. O ensaio local confirmou o PostgreSQL saudável com volume nomeado, e o migrador do worker aplicou e conferiu as 39 migrações em um banco descartável. A homologação e os passos P0-9 do servidor seguem em `docs/DEPLOY.md`.

- [x] Commit da implementação local.
- [x] Implanta no Dokploy de homologação e confirma o domínio HTTPS e a saúde dos três serviços (PEND-097).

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

- [x] Homologação funcional com dados fictícios, incluindo geração de Word e PDF no worker.
- [x] Cópia real dos três bancos disponibilizada na homologação para teste operacional.
- [ ] Ensaio completo na homologação, com o tempo registrado.

O reensaio das 11 etapas em banco isolado incluiu a cópia autorizada do acervo e confirmou os valores financeiros e o portal. A homologação operacional está disponível com 1.622 arquivos importados. A conferência integral permanece aberta conforme PEND-116, com 103 referências de acervo sem arquivo importável ou vínculo inequívoco e sete ocorrências de origem.

## Tarefa 15.6 — ⚠️ Lembrete: backup
O backup foi **adiado por decisão do negócio** (`MUDANCAS` §1). Antes da virada para produção, **pare e peça ao usuário** a definição da política de backup: RPO e RTO, `pg_dump` diário mais WAL/PITR, cópia fora do servidor, backup do volume `files` e teste de restauração. Não vá para produção sem essa resposta registrada.

- [ ] Política de backup definida pelo usuário e implementada.
- [ ] Virada para produção.
