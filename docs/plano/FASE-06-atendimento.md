# Fase 06 — Atendimento

> Leia `docs/PROMPT-MESTRE.md`. Branch: `fase-06-atendimento`.
> **Fonte principal:** `03-atendimento-formularios.md` (RN-ATD-001 a RN-ATD-041; prefixo `03/`).
> **Mudanças:** `MUDANCAS` §4/03 e §6.3. **Ficam de fora:** materiais, estoque, convênio, construtor de formulários e "Meus atendimentos" no portal. Não implemente as RN desses recursos e marque-as como "descartada (MUDANCAS 6.3)" na tabela de revisão.

## Tarefa 06.1 — Schema
**Tabelas:** `atendimento`, `atendimento_historico` (várias entradas com data, 03-4), `atendimento_procedimento`, `tipo_atendimento`, `atendimento_contrato`, `padrao_atendimento_documento`, `padrao_atend_modelo_doc` e `anexo`. Colunas novas em `atendimento`: `finalizado_em`, `finalizado_por` e `reaberto_em`.

- [x] Commit.

## Tarefa 06.2 — Services
`atendimento.service.ts`:
- origem no agendamento e atendimento avulso ("Anotação");
- valor total = Σ(valor × quantidade) (03-3);
- conta a receber do avulso **gerada uma vez só**, atualizada enquanto não houver pagamento (03-2);
- finalizar bloqueia a edição; reabrir exige `atendimento:reabrir` (Admin ou Sócio, 03-7);
- documentos padrão escolhidos à mão (03-8);
- invalidar documento só pelo Admin (03-9);
- vínculo com contrato;
- pré-processo (ver fase 07: aqui só a chamada para `criarPreProcesso`, que é implementada lá).

**Testes:** as RN-ATD que valem, mais os casos 03-2, 03-3 e 03-7.

- [x] RN-ATD-001, RN-ATD-002, RN-ATD-003, RN-ATD-004, RN-ATD-005, RN-ATD-006, RN-ATD-007, RN-ATD-008, RN-ATD-009, RN-ATD-010, RN-ATD-011, RN-ATD-012, RN-ATD-013, RN-ATD-015, RN-ATD-016, RN-ATD-017, RN-ATD-018, RN-ATD-019, RN-ATD-030, RN-ATD-031, RN-ATD-032, RN-ATD-033, RN-ATD-034, RN-ATD-035, RN-ATD-036, RN-ATD-037, RN-ATD-038, RN-ATD-039 e RN-ATD-040 → `packages/core/test/atendimento.test.ts`.
- [x] RN-ATD-014 descartada (MUDANCAS 6.3, convênio).
- [x] RN-ATD-020, RN-ATD-021, RN-ATD-022, RN-ATD-023, RN-ATD-024, RN-ATD-025, RN-ATD-026, RN-ATD-027, RN-ATD-028 e RN-ATD-029 descartadas (MUDANCAS 6.3, formulários).
- [x] RN-ATD-041 descartada (MUDANCAS 6.3, materiais e estoque).

- [x] Commit.

## Tarefa 06.3 — API e telas
**Telas** (relatório §3.1–3.5 e §3.9–3.11):
- Todos os atendimentos e Próximos atendimentos;
- a ficha do atendimento;
- a anotação (avulso);
- o histórico;
- documentos;
- o histórico do cliente e a linha do tempo;
- o vínculo atendimento-contrato.

**Testes:** autorização; E2E "agendamento → abrir atendimento → registrar histórico → finalizar → edição bloqueada".

- [x] RN-SEG-001, RN-SEG-003 e RN-SEG-006 → `apps/web/test/atendimento.test.ts`.
- [x] Commit.

## Revisão da fase
- [x] Tabela RN-ATD → teste ou "descartada".
- [x] Merge.
