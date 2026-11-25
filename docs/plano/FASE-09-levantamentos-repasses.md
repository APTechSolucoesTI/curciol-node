# Fase 09 — Levantamentos, parcerias e repasses

> Leia `docs/PROMPT-MESTRE.md`. Branch: `fase-09-levantamentos`.
> **Fonte principal:** `07-financeiro-levantamentos-parcerias-repasses.md` (RN-LEV-001 a RN-LEV-051; prefixo `07/`). Ele traz tabelas de casos (entrada → saída) que viram testes **linha a linha**.
> **Mudanças:** `MUDANCAS` §4/07:
> - o rótulo da carta passa a "Honorários Levantados", com o valor AA;
> - a sobra de centavos vai sempre para o participante **marcado** na parceria;
> - o Financeiro vê todos os repasses e cada colaborador vê os seus;
> - parcerias por escritório;
> - `anterior_publicacao` e `recebido_sem_repasse` importados, com a regra mantida;
> - o tempo da parceria conta só em dias corridos;
> - um levantamento por pagamento;
> - tarifa PIX e prazo continuam só como texto.

## Tarefa 09.1 — Schema
**Tabelas:** `levantamento_financeiro`, `levantamento_financeiro_repasse`, `levantamento_conta_cliente`, `parceria_levantamento` (com `escritorio_id` e períodos de vigência), `parceria_levantamento_participante` (com `recebe_residuo boolean`, exatamente um por parceria) e `repasse_colaborador`.

As colunas de valor do levantamento (`z`, `aa`, `ac`, `ad` e as demais do relatório) ficam em `numeric(14,2)`.

- A migração `0024_levantamentos_repasses.sql` cria as fichas, os repasses e as contas do cliente. A ficha é única por pagamento e as chaves estrangeiras de domínio incluem o escritório. Os marcos da parceria e o índice parcial existente foram preservados. A validação de resíduo roda ao concluir a transação, permitindo trocar o participante marcado na mesma gravação.
- [x] Commit.

## Tarefa 09.2 — Cálculo do levantamento
`packages/core/src/levantamentos/calculo.ts`: **funções puras**, sem banco, que recebem os parâmetros e devolvem todos os valores intermediários e finais na **ordem de operações do relatório**.

**Testes:** cada exemplo numérico do relatório e cada linha das tabelas de casos; propriedade "a soma das partes é igual ao total, com o resíduo no participante marcado".

- O cálculo mantém a precisão de U, V e W até o arredondamento de AA, conforme PEND-057. Os 20 casos da planilha, os dois exemplos de resíduo e os 200 rateios reproduzíveis foram conferidos. Quando o caso legado prioriza a sociedade, vale o participante marcado (MUDANCAS 07-2).
- [x] Commit.

## Tarefa 09.3 — Parcerias e percentuais
`parceria.service.ts`: percentuais por período (100% por período, validado), parceria previdenciária, regra de tempo em dias corridos.

**Testes:** as RN de parceria; percentuais que somam 99,99% → 422.

- Os percentuais efetivos de cada período somam exatamente 100%. A composição Previdência usa as pessoas do escritório, e o cálculo temporal usa dias corridos. Alterar percentuais ou ordem da parceria preserva os registros de repasse da ficha anterior.
- [x] Commit.

## Tarefa 09.4 — Gerar, desfazer e desquitar o financeiro do levantamento
`levantamento.service.ts`: gera as contas e os repasses pela fase 04, com proteção contra duplicidade (um por pagamento, índice único), e implementa o desfazer e o desquitar.

**Testes:** as RN de geração; gerar duas vezes → 409; desfazer restaura o estado anterior.

- A geração e o desfazimento usam transação por pagamento. A desquitação reverte o saldo, preserva o histórico do extrato e remove as contas daquele recebimento. A baixa seguinte recompõe o valor ao cliente e atualiza a requisição. As contas a pagar dos colaboradores são ligadas aos fluxos de baixa na 09.6.
- [x] Commit.

## Tarefa 09.5 — Prestação de contas
`prestacao-contas.service.ts`: a carta ao cliente em PDF (pdfmake, A4 retrato) e em DOCX (Calibri 11), com o layout do relatório §8.1 e o rótulo novo.

**Testes:** o conteúdo da carta com fixture fictícia; o valor exibido é o AA.

- A carta usa AA em “Honorários Levantados” e os valores gravados nos quadros de depósito e levantamento. A geração é em memória e exige acesso ao escritório. PDF e DOCX foram inspecionados em uma página A4, com e sem logo, usando dados fictícios.
- [x] Commit.

## Tarefa 09.6 — Repasses a colaboradores
`repasse.service.ts`: o cálculo, a liberação de parcelas anteriores, `recebido_sem_repasse` e o relatório. Visibilidade (07-3): com `repasses:ver_todos`, vê tudo; sem essa permissão, só os repasses da própria pessoa (`usuario.pessoa_id`).

**Testes:** as RN de repasse; um colaborador sem `ver_todos` não vê o de outro (404).

- Baixa parcial, quitação individual e lote usam o mesmo cálculo. A pessoa do escritório é excluída das contas a pagar. A liberação de parcelas anteriores simula com rollback e usa o saldo ainda elegível. Os relatórios filtrados em PDF e XLSX respeitam o escopo por pessoa e escritório.
- [x] Commit.

## Tarefa 09.7 — API e telas
**Telas** (relatório §3.1–3.6): gerar financeiro do levantamento, financeiro do levantamento, parcerias (lista e formulário), Repasses a colaboradores (lista e relatório) e o campo de parceria no agendamento.

**Testes:** autorização; E2E "levantamento → gerar financeiro → prestação de contas em PDF".

- A requisição abre a geração para pagamentos elegíveis e a ficha para os já gerados. A tela simula o financeiro conforme os campos mudam, mostra a memória e as contas e gera a prestação em PDF ou Word. As parcerias e os repasses têm listagens paginadas no servidor, filtros e exportação. O agendamento utiliza o campo de parceria fixa da fase 05.
- [x] Commit.

## Revisão da fase
- [x] Tabela RN-LEV → teste.
- [ ] Merge.

### Cobertura do relatório 07

| Regra | Testes |
| --- | --- |
| RN-LEV-001 | [levantamentos.test.ts](../../apps/web/test/levantamentos.test.ts) |
| RN-LEV-002 | [levantamento-calculo.test.ts](../../packages/core/test/levantamento-calculo.test.ts) |
| RN-LEV-003 | [levantamento-calculo.test.ts](../../packages/core/test/levantamento-calculo.test.ts) |
| RN-LEV-004 | [levantamento-calculo.test.ts](../../packages/core/test/levantamento-calculo.test.ts) |
| RN-LEV-005 | [levantamento-calculo.test.ts](../../packages/core/test/levantamento-calculo.test.ts) |
| RN-LEV-006 | [levantamento-calculo.test.ts](../../packages/core/test/levantamento-calculo.test.ts) |
| RN-LEV-007 | [levantamento-calculo.test.ts](../../packages/core/test/levantamento-calculo.test.ts) |
| RN-LEV-008 | [parceria-levantamento.test.ts](../../packages/core/test/parceria-levantamento.test.ts) |
| RN-LEV-009 | [parceria-levantamento.test.ts](../../packages/core/test/parceria-levantamento.test.ts) |
| RN-LEV-010 | [parceria-levantamento.test.ts](../../packages/core/test/parceria-levantamento.test.ts) |
| RN-LEV-011 | [parceria-levantamento.test.ts](../../packages/core/test/parceria-levantamento.test.ts) |
| RN-LEV-012 | [levantamentos.test.ts](../../apps/web/test/levantamentos.test.ts), [parceria-levantamento.test.ts](../../packages/core/test/parceria-levantamento.test.ts), [parceria-persistencia.test.ts](../../packages/core/test/parceria-persistencia.test.ts) |
| RN-LEV-013 | [parceria-levantamento.test.ts](../../packages/core/test/parceria-levantamento.test.ts) |
| RN-LEV-014 | [parceria-levantamento.test.ts](../../packages/core/test/parceria-levantamento.test.ts) |
| RN-LEV-015 | [levantamento-calculo.test.ts](../../packages/core/test/levantamento-calculo.test.ts), [parceria-levantamento.test.ts](../../packages/core/test/parceria-levantamento.test.ts), [parceria-persistencia.test.ts](../../packages/core/test/parceria-persistencia.test.ts) |
| RN-LEV-016 | [parceria-persistencia.test.ts](../../packages/core/test/parceria-persistencia.test.ts) |
| RN-LEV-017 | [parceria-persistencia.test.ts](../../packages/core/test/parceria-persistencia.test.ts) |
| RN-LEV-020 | [levantamento-financeiro.test.ts](../../packages/core/test/levantamento-financeiro.test.ts) |
| RN-LEV-021 | [levantamento-financeiro.test.ts](../../packages/core/test/levantamento-financeiro.test.ts) |
| RN-LEV-022 | [levantamento-financeiro.test.ts](../../packages/core/test/levantamento-financeiro.test.ts) |
| RN-LEV-023 | [levantamento-financeiro.test.ts](../../packages/core/test/levantamento-financeiro.test.ts) |
| RN-LEV-024 | [levantamento-financeiro.test.ts](../../packages/core/test/levantamento-financeiro.test.ts) |
| RN-LEV-030 | [levantamentos.test.ts](../../apps/web/test/levantamentos.test.ts), [levantamentos.spec.ts](../../e2e/levantamentos.spec.ts), [levantamento-financeiro.test.ts](../../packages/core/test/levantamento-financeiro.test.ts) |
| RN-LEV-031 | [levantamentos.test.ts](../../apps/web/test/levantamentos.test.ts), [repasse-calculo.test.ts](../../packages/core/test/repasse-calculo.test.ts), [repasse-financeiro.test.ts](../../packages/core/test/repasse-financeiro.test.ts) |
| RN-LEV-032 | [repasse-financeiro.test.ts](../../packages/core/test/repasse-financeiro.test.ts) |
| RN-LEV-033 | [levantamento-financeiro.test.ts](../../packages/core/test/levantamento-financeiro.test.ts) |
| RN-LEV-034 | [repasse-calculo.test.ts](../../packages/core/test/repasse-calculo.test.ts) |
| RN-LEV-035 | [repasse-calculo.test.ts](../../packages/core/test/repasse-calculo.test.ts) |
| RN-LEV-036 | [levantamento-financeiro.test.ts](../../packages/core/test/levantamento-financeiro.test.ts) |
| RN-LEV-037 | [levantamento-financeiro.test.ts](../../packages/core/test/levantamento-financeiro.test.ts) |
| RN-LEV-038 | [levantamento-financeiro.test.ts](../../packages/core/test/levantamento-financeiro.test.ts) |
| RN-LEV-039 | [levantamento-financeiro.test.ts](../../packages/core/test/levantamento-financeiro.test.ts) |
| RN-LEV-040 | [levantamento-financeiro.test.ts](../../packages/core/test/levantamento-financeiro.test.ts) |
| RN-LEV-041 | [repasse-financeiro.test.ts](../../packages/core/test/repasse-financeiro.test.ts) |
| RN-LEV-042 | [repasse-calculo.test.ts](../../packages/core/test/repasse-calculo.test.ts), [repasse-financeiro.test.ts](../../packages/core/test/repasse-financeiro.test.ts) |
| RN-LEV-050 | [levantamentos.spec.ts](../../e2e/levantamentos.spec.ts), [levantamento-financeiro.test.ts](../../packages/core/test/levantamento-financeiro.test.ts) |
| RN-LEV-051 | [levantamento-financeiro.test.ts](../../packages/core/test/levantamento-financeiro.test.ts) |
