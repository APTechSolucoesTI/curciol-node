# Fase 06 — Atendimento

> Leia `docs/PROMPT-MESTRE.md`. Branch: `fase-06-atendimento`.
> **Fonte principal:** `03-atendimento-formularios.md` (RN-ATD-001 a RN-ATD-041; prefixo `03/`).
> **Mudanças:** `MUDANCAS` §4/03 e §6.3. **Ficam de fora:** materiais, estoque, convênio, construtor de formulários e "Meus atendimentos" no portal. Não implemente as RN desses recursos e marque-as como "descartada (MUDANCAS 6.3)" na tabela de revisão.

## Tarefa 06.1 — Schema
**Tabelas:** `atendimento`, `atendimento_historico` (várias entradas com data, 03-4), `atendimento_procedimento`, `tipo_atendimento`, `atendimento_contrato`, `padrao_atendimento_documento`, `padrao_atend_modelo_doc` e `anexo`. Colunas novas em `atendimento`: `finalizado_em`, `finalizado_por` e `reaberto_em`.

- [ ] Commit.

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

- [ ] Commit.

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

- [ ] Commit.

## Revisão da fase
- [ ] Tabela RN-ATD → teste ou "descartada".
- [ ] Merge.
