# Fase 05 — Agenda e agendamentos

> Leia `docs/PROMPT-MESTRE.md`. Branch: `fase-05-agenda`.
> **Fonte principal:** `02-agenda-agendamentos.md` (RN-AG-001 a RN-AG-080; prefixo `02/`).
> **Mudanças:** `MUDANCAS` §4/02:
> - a agenda **não** ganha opções novas de feriado; "dias úteis" continua sendo seg–sex;
> - D-01: choque de horário;
> - D-02/03: o estado "Aguardando validação" é removido;
> - D-04: repetição com conflito;
> - D-05: data no passado só na edição, com confirmação;
> - D-06: as repetições levam os convidados;
> - D-10: só as agendas a que o usuário tem acesso.

## Tarefa 05.1 — Schema
**Tabelas:** `agenda` (sem os campos descartados em D-09), `agenda_profissional`, `agenda_excecao`, `bloqueio`, `compromisso`, `convidado`, `convidado_compromisso`, `tipo_compromisso`, `estado_agenda`, `estado_agendamento`, `agendamento`, `agendamento_procedimento`, `agendamento_financeiro`, `procedimento` (CONSULTA e RETORNO) e `procedimento_preco`.

O estado do agendamento é um enum `codigo` (os estados do relatório §5, sem "aguardando_validacao"). O ETL mapeia os ids antigos.

### Mapeamento para o ETL (fase 14)

| ID anterior | Código no novo esquema |
|---|---|
| 1 | `agendado` |
| 2 | `cancelado` |
| 3 | `nao_compareceu` |
| 4 | `atendido` |
| 5 | `em_atendimento` |
| 6 | `confirmado` |
| 7 | `agendado` com o estado anterior preservado na trilha de importação |

O ETL resolve os novos IDs pelo código do estado no escritório do registro. Um ID desconhecido deve aparecer no relatório de inconsistências da importação. As agendas importadas mantêm a política de choque: apenas `T` permite a sobreposição. Valores `F` ou nulos constam como falso. O CSV legado de dias converte para inteiros de 0 a 6. Os horários legados são interpretados em `America/Sao_Paulo` para gravar os instantes. Registros explicitamente inativos são preservados com exclusão lógica.

- [x] Commit `feat(db): schema de agenda e agendamentos`.

## Tarefa 05.2 — Horários disponíveis e conflitos
`packages/core/src/agenda/horarios.service.ts` e `conflito.service.ts`.

Implemente o algoritmo descrito no relatório (horários por agenda e profissional, duração, exceções, bloqueios, compromissos que bloqueiam, fuso SP) **exatamente na ordem** em que ele está escrito.

**Testes:** cada RN de horário e de conflito; os cenários de `tests/agendamentos/*` citados no relatório, convertidos em casos.

- [x] RN-AG-001, RN-AG-002, RN-AG-003, RN-AG-004, RN-AG-005, RN-AG-006, RN-AG-007, RN-AG-008, RN-AG-009, RN-AG-010, RN-AG-011, RN-AG-014, RN-AG-015, RN-AG-016, RN-AG-017, RN-AG-018 e RN-AG-019 → `packages/core/test/agenda-horarios.test.ts`.
- [x] Commit `feat(agenda): calcular horários e validar conflitos`.

## Tarefa 05.3 — Agendamento: criar, repetir, editar e estados
`agendamento.service.ts`:
- criação com a checagem de conflito dentro da transação (`FOR UPDATE` na agenda, RN de concorrência do relatório);
- repetição: cria as datas livres e devolve `{ criados, pulados: [{data, motivo}] }` (D-04), levando os convidados (D-06);
- edição e a máquina de estados (409 em transição inválida);
- auditoria;
- link de reunião.

Os gatilhos de mensagem (confirmação e lembrete) só **chamam** `enfileirarConfirmacao(tx, agendamento)`, que é um stub aqui e ganha implementação na fase 10.

**Testes:**
- Cada RN de agendamento.
- **Concorrência:** dois agendamentos simultâneos no mesmo horário de uma agenda sem choque → um recebe 409.
- Horário passado na criação → 422.
- Na edição, horário passado exige `confirmarPassado: true`.

- [x] RN-AG-012, RN-AG-013, RN-AG-022, RN-AG-023, RN-AG-024, RN-AG-025, RN-AG-026, RN-AG-027, RN-AG-030, RN-AG-031, RN-AG-040, RN-AG-068, RN-AG-069 e RN-AG-080 → `packages/core/test/agendamento.test.ts`.
- [x] RN-AG-029 descartada (D-02/03 em MUDANCAS §4/02 retirou o estado Aguardando validação e a ação Validar).
- [x] Commit `feat(agenda): registrar agendamentos e estados`.

## Tarefa 05.4 — Financeiro do agendamento e parceria
`agendamento-financeiro.service.ts`: gera a conta a receber a partir do agendamento, usando o `conta.service` da fase 04. Inclui o campo de parceria (`AgendamentoParceriaCampo`, relatório 07 §3.6).

**Testes:** as RN de financeiro do agendamento.

- [x] RN-AG-060, RN-AG-061, RN-AG-062, RN-AG-063, RN-AG-064, RN-AG-065, RN-AG-066 e RN-AG-067 → `packages/core/test/agendamento-financeiro.test.ts` e `apps/web/test/seed-acesso.test.ts`.
- [x] Commit `feat(agenda): gerar e desfazer o financeiro do agendamento`.

## Tarefa 05.5 — API e telas
**Telas** (relatório §3.1–3.10):
- a agenda visual (calendário dia, semana e mês, com filtros);
- novo agendamento (`Sheet`) e o modal de horários disponíveis;
- editar agendamento e detalhe do agendamento;
- compromisso, bloqueio e exceção;
- financeiro do agendamento;
- a listagem;
- as configurações de agendas, estados e tipos de compromisso;
- a página pública do agendamento (§3.10), com confirmação e cancelamento por **POST** depois de um clique (RN-SEG-006). O token segue o formato novo (`token_uso_unico`, sem compatibilidade com os links antigos, `MUDANCAS` 6.5).

**Calendário:** um componente próprio em `features/agenda/calendario/`, feito com date-fns e CSS grid. **Sem** biblioteca de calendário nova.

**Testes:** autorização; E2E "buscar horário livre → agendar → confirmar pela página pública".

- [x] RN-AG-020, RN-AG-021, RN-AG-070, RN-AG-071, RN-AG-080, RN-SEG-001 e RN-SEG-006 → `apps/web/test/agenda.test.ts` e `e2e/agenda.spec.ts`.
- [x] Commit `feat(web): publicar agenda e confirmação pública`.

## Revisão da fase
- [ ] Tabela RN-AG → teste completa.
- [ ] Merge.

Os efeitos sobre Atendimento e Mensageria são concluídos nas fases 06 e 10, conforme PEND-034. A cobertura usa `--regras-da-fase` para as regras aplicáveis agora.
