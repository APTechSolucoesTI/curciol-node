# Plano de implementação — visão geral

> **Para agentes executores:** leia `docs/PROMPT-MESTRE.md` antes. Execute **uma fase por vez, na ordem**, e uma tarefa por vez dentro da fase. Cada tarefa segue o ciclo TDD do Prompt Mestre §5.6. Marque `- [x]` ao concluir.

**Objetivo:** reescrever o Curciol (PHP/Adianti) em Next.js + Node + PostgreSQL com todas as funcionalidades e regras atuais, mais as mudanças aprovadas, e migrar os dados de uma vez.

**Arquitetura:** monorepo pnpm.
- `apps/web` (Next.js) concentra as telas e a API.
- `apps/worker` roda os jobs agendados e o despachante de mensagens.
- As regras ficam em `packages/core`, uma vez cada, testadas contra um PostgreSQL real.
- O esquema fica em `packages/db` (Drizzle), as integrações em `packages/integrations` (sempre com versão fake) e o ETL em `tools/etl`.

**Especificação:** `docs/MUDANCAS-SISTEMA-NOVO.md` (manda) + `docs/engenharia-reversa/01..13-*.md` (o que reproduzir) + `docs/Design.txt` (visual e stack).

## Restrições globais
Valem para todas as fases e estão detalhadas no Prompt Mestre:
- **Stack fixa** (§3) e **estrutura fixa** (§4).
- **Escopo por escritório** em toda consulta; registro de outro escritório responde 404.
- **Permissão no servidor** em toda rota, no formato `<programa>:<acao>`.
- **Dinheiro:** `numeric(14,2)` no banco e decimal.js com `ROUND_HALF_UP` no código.
- **Fuso:** `America/Sao_Paulo`.
- **Listas:** paginadas no servidor, com padrão de 10 por página e opções 10/20/30/50/100.
- **Fora de produção:** nada sai para destinos reais (`DESTINOS_TESTE`).
- **Requisitos P0 e P1** do relatório 13, §13.

## Fases e dependências

| Fase | Arquivo | Entrega | Depende de |
|---|---|---|---|
| PRE | `FASE-PRE-ambiente.md` | Node, pnpm, Docker, git e commit inicial (Windows) | — |
| 00 | `FASE-00-fundacao.md` | Monorepo, Docker, CI local, Design System, AppShell | — |
| 01 | `FASE-01-plataforma-base.md` | Banco base, escritório, contexto, erros, money/datas, auditoria, arquivos, notificações, jobs, outbox | 00 |
| 02 | `FASE-02-acesso.md` | Login, sessões, 2FA, escolha de escritório, usuários, grupos e telas (permissões), logs de acesso | 01 |
| 03 | `FASE-03-pessoas-cadastros.md` | Pessoas (6 papéis), contatos, endereços, cadastros gerais | 02 |
| 04 | `FASE-04-financeiro-core.md` | Contas, parcelas, quitação, extrato, conta-caixa, lotes, fluxo de caixa, dashboards financeiros | 03 |
| 05 | `FASE-05-agenda.md` | Agendas, horários, conflitos, agendamentos, compromissos, bloqueios, exceções, financeiro do agendamento | 03, 04 |
| 06 | `FASE-06-atendimento.md` | Atendimentos, histórico, procedimentos, documentos padrão | 05 |
| 07 | `FASE-07-processos-publicacoes.md` | Processos, vínculos, andamentos, publicações e API, etapas, prazos, requisições de pagamento | 03 |
| 08 | `FASE-08-contratos-documentos.md` | Contratos, assistente "Gerar contrato", modelos DOCX, geração DOCX/PDF, financeiro do contrato | 04, 07 |
| 09 | `FASE-09-levantamentos-repasses.md` | Levantamentos, parcerias, prestação de contas, repasses a colaboradores | 04, 07, 08 |
| 10 | `FASE-10-whatsapp-apchat.md` | APChat (API, webhook, leitura do banco), templates, mensagens, confirmações, lembretes, fila, contatos | 05, 03 |
| 11 | `FASE-11-email-apmail.md` | SMTP por escritório, envio, assinaturas, anexos, APMail (histórico e sincronização) | 10 |
| 12 | `FASE-12-tarefas-dashboards.md` | Tarefas (lista, kanban, gantt, comentários, horas), dashboards de agenda e atendimento, notificações | 07, 06 |
| 13 | `FASE-13-portal.md` | Portal do cliente (login, processos da família, agendamentos e documentos permitidos) | 07, 05, 02 |
| 14 | `FASE-14-etl-migracao.md` | ETL repetível legado → novo, quarentena e relatório de conferência | 03 a 13 |
| 15 | `FASE-15-endurecimento-deploy.md` | Varredura de segurança e performance, E2E completo, Docker/Dokploy, homologação, roteiro de virada, **lembrete de backup** | 14 |

## Arquivos de controle (criados na fase 00)
- `docs/plano/PROGRESSO.md`: uma linha por tarefa concluída (data, tarefa, commit).
- `docs/plano/PENDENCIAS.md`: dúvidas registradas pelo executor (formato no Prompt Mestre §2).

## Foco de revisão (falhas prováveis que os testes de cada módulo precisam cobrir)
1. **Escopo por escritório:** um usuário com dois escritórios troca de escritório e não vê nenhum dado do anterior, inclusive em autocompletes, contadores, dashboards e exportações. Teste em cada fase, na tarefa de API.
2. **Centavos:** a divisão de valores (parcelas, levantamentos, repasses, solidário) sempre fecha exatamente com o total. Teste de propriedade com 200 valores aleatórios nas fases 04, 08 e 09.
3. **Dupla submissão e concorrência:** dois cliques em "Quitar" ou "Agendar" ao mesmo tempo não geram duplicidade. Teste de concorrência com `Promise.all` nas fases 04 e 05.
4. **Datas na virada do dia e do mês:** um evento às 23:30 de São Paulo continua no mesmo dia em qualquer fuso do servidor; vencimento em 31/01 + 1 mês cai em 28/02 ou 29/02. Teste nas fases 01, 04, 05 e 08.
5. **Fora de produção nada sai:** com `APP_ENV=homologacao` e sem `DESTINOS_TESTE`, nenhum WhatsApp ou e-mail é enviado. Teste nas fases 01, 10 e 11.
