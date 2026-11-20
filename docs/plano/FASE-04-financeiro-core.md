# Fase 04 — Financeiro (núcleo)

> Leia `docs/PROMPT-MESTRE.md`. Branch: `fase-04-financeiro`.
> **Fonte principal:** `06-financeiro-core.md` (RN-FIN-001 a RN-FIN-120; os testes usam o prefixo `06/`).
> **Mudanças:** `MUDANCAS` §4/06 (D-01 a D-07) e §3.2: dinheiro com movimento nunca é apagado.
> **Atenção máxima:** dinheiro. Toda fórmula da seção 4 do relatório tem o seu exemplo numérico como caso de teste.

## Tarefa 04.1 — Schema
**Tabelas:** `banco` (global), `conta_caixa` (**com `escritorio_id`**, D-05), `tipo_conta`, `tipo_conta_caixa`, `categoria_conta`, `tipo_pagamento`, `tipo_documento_financeiro`, `tipo_doc_financeiro_padrao`, `beneficiario_credito`, `conta`, `lancamento` (as parcelas), `extrato`, `tipo_extrato`, `lote_pagamento`, `lote_pagamento_item`, `financeiro_configuracao`, `lancamento_profissional`, `lancamento_profissional_ajuste`.

**Regras de modelagem:**
- Valores em `numeric(14,2)`.
- `conta_caixa.saldo` mantido por transação (RN-PERF-004).
- Colunas `cancelado_em`, `cancelado_por` e `motivo_cancelamento`.
- O estorno é registrado, nunca há DELETE de linha com movimento.
- Índices `(conta_caixa_id, data_compensacao)` e `(escritorio_id, vencimento)`.
- As colunas `anterior_publicacao` e `recebido_sem_repasse` em `lancamento` (relatório 07, RN-LEV).
- `fluxo_caixa_analitico` e `fluxo_caixa_sintetico` **não** viram tabelas: são consultas (tarefa 04.5).

- [x] Commit `feat(db): schema do núcleo financeiro`.

## Tarefa 04.2 — Contas e parcelas
`packages/core/src/financeiro/conta.service.ts`:
- criar conta a receber ou a pagar, com as parcelas (geração, vencimentos com `adicionarMeses`);
- "repetir até o fim do ano" (D-04: contas separadas, com número, profissionais e vencimento corretos);
- editar parcelas em aberto;
- cancelar parcelas (D-03: com pagamento parcial → 409 "Desquite o pagamento parcial antes").

Status da conta (D-02): quitada = todas as parcelas **não canceladas** pagas.

**Testes:** todas as RN-FIN de conta e parcela, mais os casos D-02, D-03 e D-04.

- [x] Commit `feat(financeiro): implementar contas e parcelas`.

## Tarefa 04.3 — Quitação, quitação parcial, desquitação e extrato
`quitacao.service.ts`, `extrato.service.ts`, `conta-caixa.service.ts`:
- quitar total e parcial, com descontos (migração pagamento-descontos-quitacao do relatório);
- desquitar;
- entrada, saída e transferência manuais;
- compensar e descompensar.

Validações iguais às do lote em **todas** as baixas (D-01): sem data futura, conta-caixa ativa e compensação depois da data inicial da conta-caixa. Toda baixa usa `FOR UPDATE` em `conta_caixa` e em `conta`.

Desquitar, excluir e descompensar exigem as permissões `financeiro:desquitar`, `financeiro:excluir` e `financeiro:descompensar` (Financeiro, Admin ou Sócio) e um **motivo** obrigatório, que fica na auditoria (D-07).

**Testes:**
- Cada RN de quitação e extrato.
- **Concorrência:** duas quitações simultâneas da mesma parcela → uma passa e a outra recebe 409.
- O saldo da conta-caixa é igual à soma do extrato depois de 50 operações aleatórias.

- [x] Commit `feat(financeiro): registrar baixas e estornos`.

## Tarefa 04.4 — Lotes
`lote.service.ts`: quitar em lote, compensar em lote e a visão do lote (`LoteExtratoView`), seguindo as RN de lote do relatório e `docs/spec-financeiro-lote-extrato-contrato.md`, que já estão resumidas no relatório.

**Testes:** as RN de lote; um lote com uma parcela cancelada a ignora (D-02).

- [x] Commit `feat(financeiro): operar lotes de pagamento`.

## Tarefa 04.5 — Fluxo de caixa e dashboards financeiros
`fluxo.service.ts`: o analítico e o sintético por período, projetados pelo **saldo devido**, com a linha **"Atrasados"** (D-06), sem canceladas e com os dias em ordem.

Dashboards do relatório §3.14: Contas Caixa, Contas a receber, Contas a pagar, Contas recebidas e Contas pagas. Cada indicador vem de uma consulta agregada.

**Testes:** as fórmulas da seção 8 do relatório, com a mudança D-06 aplicada; o período vazio devolve zeros.

- [x] Commit `feat(financeiro): projetar fluxo e conferir saldos`.

## Tarefa 04.6 — API e telas
**Telas** (relatório §3.1–3.13):
- Contas a receber e Contas a pagar (listas com filtros e colunas configuráveis), o formulário de conta, o detalhe da conta;
- as janelas quitar, quitar parcial, editar parcelas em aberto e cancelar parcelas;
- Extrato (com filtro), Ver lote, Quitar lote e Compensar lote;
- Entrada, Saída e Transferência;
- Contas-caixa (lista, formulário e detalhe);
- Fluxo de caixa (analítico e sintético);
- os cadastros de Bancos, Categoria de contas, Tipos de pagamento, Documentos financeiros, Beneficiários do crédito e Configuração do financeiro.

**Relatórios:** extrato em PDF (pdfmake, A4 paisagem) e em XLSX (exceljs), gerados em stream (RN-PERF-007).

**Programas e ações:** `financeiro.contas_receber`, `financeiro.contas_pagar`, `financeiro.extrato`, `financeiro.contas_caixa`, `financeiro.fluxo`, `dashboard.*`. Ações especiais: `quitar`, `desquitar`, `compensar`, `descompensar`, `exportar`.

**Testes:** autorização em todas as rotas; E2E "criar conta a receber em 3 parcelas → quitar 1 parcialmente → ver no extrato e no saldo".

- [ ] Commit.

## Revisão da fase
- [ ] Tabela RN-FIN (06) → teste completa.
- [ ] Merge.
