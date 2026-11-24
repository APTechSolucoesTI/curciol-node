# Fase 08 — Contratos e documentos

> Leia `docs/PROMPT-MESTRE.md`. Branch: `fase-08-contratos`.
> **Fonte principal:** `05-contratos-documentos.md` (RN-CTR, RN-DOC e RN-FIN; nos testes, o prefixo `05/` separa do RN-FIN do relatório 06).
> **Mudanças:** `MUDANCAS` §4/05.
> - **Status:**
>   - Cancelado bloqueia o financeiro;
>   - Gerado e Assinado permitem gerar o financeiro;
>   - só Assinado permite criar o financeiro já quitado.
> - **Vários clientes (não misto):** um documento por cliente. "Usar o representante" só aparece quando o cliente tem um representante cadastrado.
> - **Parcelas e valores:**
>   - arredondamento solidário com a diferença na última parcela;
>   - vencimento 29–31 cai no último dia do mês;
>   - extenso com centavos;
>   - repasse inicial sugere 100% para o escritório.
> - **Documentos:**
>   - descritivo editado à mão é preservado, com "Regerar";
>   - um arquivo novo por geração;
>   - data obrigatória vazia bloqueia;
>   - invalidar só pelo Admin.

## Tarefa 08.1 — Schema
**Tabelas:**
- contrato: `contrato`, `contrato_config`, `contrato_status` (com o `codigo`: `gerado`, `assinado`, `cancelado`), `contrato_pessoa`, `contrato_processo`, `contrato_representante`, `contrato_repasse`, `clones`;
- pagamento: `contrato_pagamento_opcao`, `contrato_pagamento_evento`, `contrato_pagamento_indexador`, `contrato_pagamento_parcela`, `status_contrato_pagamento`, `unidade_indexador`;
- documentos: `contrato_documento` (com `arquivo_docx_id` e `arquivo_pdf_id` → `arquivo`), `documento`, `documento_base_contrato`, `modelo_documento`, `modelo_documento_pf`, `modelo_documento_pj`, `modelo_documento_pfrep`, `modelo_documento_misto`, `modelo_doc_aplicacao`, `modelo_doc_tipo_aplicacao`, `tipo_modelo_documento`.

`descritivo_editado boolean` em `contrato_pagamento_parcela` ou no pagamento, conforme o relatório.

- [x] Commit.

## Tarefa 08.2 — packages/documents
**Arquivos:** `docx.ts`, `pdf.ts`, `extenso.ts`.
- `preencherDocx(modelo: Buffer, dados: Record<string, unknown>, clones: Record<string, unknown[]>): Buffer`, com docxtemplater configurado com os delimitadores `${` e `}` (a sintaxe dos modelos atuais do PhpWord). Os blocos `${CLONEn}…${/CLONEn}` viram laços. Escape de XML ligado.
- `docxParaPdf(docx: Buffer): Promise<Buffer>`, via `soffice --headless --convert-to pdf`, com timeout de 60 s, executado no **worker** (a web enfileira e espera o resultado).
- `valorPorExtenso(Money)`: "mil duzentos e trinta e quatro reais e cinquenta e seis centavos".

**Testes:**
- Um modelo de exemplo com todas as variáveis da lista do relatório gera o texto esperado.
- Um bloco CLONE com 3 clientes gera 3 cópias.
- `valorPorExtenso('1234.56')` dá o texto acima.
- Uma variável com `<` e `&` sai escapada.
- RN-DOC-021 e RN-DOC-022 em `apps/worker/test/modelos-docx.test.ts`; conversão, isolamento e expurgo em `apps/worker/test/conversao-documentos.test.ts`.

- [x] Commit.

## Tarefa 08.3 — Variáveis dos modelos
`packages/core/src/contratos/variaveis.ts`: o mapa **completo** de variáveis e placeholders do relatório (a lista "todas as variáveis"), com a origem de cada valor, por tipo de modelo (PF, PJ, PF com representante e misto).

**Testes:** um caso por variável, com fixture fictícia.

- RN-DOC-022 em `packages/core/test/contratos-variaveis.test.ts`, com os marcadores simples e indexados e exemplos dos quatro tipos de modelo. `apps/worker/test/modelos-docx.test.ts` verifica a raiz e os clones no DOCX misto.
- [x] Commit.

## Tarefa 08.4 — Contrato, pagamentos e parcelas
`contrato.service.ts`:
- o assistente "Gerar contrato" de ponta a ponta;
- opções de pagamento, eventos e indexadores;
- geração das parcelas (fórmulas do relatório, com o arredondamento e o vencimento da mudança);
- vínculo contrato-processo, com propagação de tipo, envolvimento, área e assunto (04-12.5);
- status e transições;
- exclusão como "Cancelado" quando houver documentos ou financeiro.

**Testes:**
- Cada RN-CTR.
- Propriedade: a soma das parcelas é igual ao total.
- 31/01 com mensal → 28/02 e 31/03.
- Contrato Cancelado tentando gerar financeiro → 409.
- RN-CTR-015 → descartada (MUDANCAS §3 [05-9], retirar a sugestão de objeto pelo assunto).
- Os contratos persistidos alimentam a ficha de processo, os candidatos da requisição e os vínculos da ficha de atendimento. A configuração e as telas de contrato entram na 08.7.

- [x] Commit.

## Tarefa 08.5 — Financeiro do contrato
`contrato-financeiro.service.ts`: gerar o financeiro a partir de cada pagamento (conta e parcelas, pela fase 04), gerar já quitado (só com status Assinado) e desfazer (RN-FIN do relatório 05).

**Testes:** cada RN-FIN(05), mais as regras de status da mudança.

- As regras financeiras estão em `packages/core/test/contrato-financeiro.test.ts`, `contratos-pagamentos.test.ts` e `contratos.test.ts`. A integração com o cadastro de repasses da fase 09 está em PEND-053.
- [x] Commit.

## Tarefa 08.6 — Geração de documentos
`documento.service.ts`:
- gera um documento por cliente no caso não misto e um documento único no misto;
- opção "usar o representante" só quando o cliente tem representante;
- cada geração cria um arquivo novo (DOCX + PDF) guardado no histórico;
- data obrigatória vazia → 422;
- invalidar só pelo Admin;
- documentos avulsos (§3.12).

**Testes:** as RN-DOC.

- A geração, o histórico privado e a autorização dos downloads são verificados em `apps/worker/test/documentos-contrato.test.ts` e `apps/web/test/arquivos.test.ts`. A PEND-054 registra o histórico avulso e o procedimento de invalidação.
- [x] Commit.

## Tarefa 08.7 — API e telas
**Telas** (relatório §3.1–3.12):
- Contratos (lista) e o assistente Gerar contrato (página própria, em passos);
- formulário, detalhe e alteração de status do contrato;
- adicionar documento e descritivo das parcelas;
- gerar financeiro e busca de contrato;
- as configurações de contrato, clones, status, opções de pagamento, eventos e indexadores;
- modelos e tipos de modelo de documento (com upload do DOCX);
- documentos avulsos.

**Testes:** autorização; E2E "gerar contrato PF → DOCX e PDF baixáveis → gerar financeiro → ver a conta a receber".

- A API e as telas incluem a busca paginada, os catálogos com upload, o financeiro com reabertura da conta, o vínculo com processos e a geração avulsa. A ficha de atendimento usa os mesmos modelos e a fila privada de documentos.
- `apps/web/test/contratos.test.ts` verifica permissões, escopo por escritório, preservação de repasses e os quatro formatos de exportação. `e2e/contratos.spec.ts` percorre o upload e o fluxo do contrato, com retomada após falha na conversão.
- [x] Commit.

## Revisão da fase

| Regras do relatório 05 | Testes |
| --- | --- |
| RN-CTR-001 a 006, 010 a 014, 016, 040, 050 a 052 | `packages/core/test/contratos.test.ts`. Permissões e consulta também em `apps/web/test/contratos.test.ts` e `apps/web/test/processos.test.ts`. |
| RN-CTR-020 a 022 | `packages/core/test/contratos-pagamentos.test.ts` |
| RN-DOC-001, 010 a 012, 020, 021, 030, 040 a 043 | `apps/worker/test/documentos-contrato.test.ts`. A proteção do download também está em `apps/web/test/arquivos.test.ts`. |
| RN-DOC-022 | `packages/core/test/contratos-variaveis.test.ts` e `apps/worker/test/modelos-docx.test.ts` |
| RN-FIN-001 a 011, 020 a 023 e 031 | `packages/core/test/contrato-financeiro.test.ts`. Parcelas, datas e centavos também em `packages/core/test/contratos-pagamentos.test.ts`, `packages/shared/test/datas.test.ts` e `packages/shared/test/money.test.ts`. |
| RN-FIN-030 | `packages/core/test/contratos.test.ts` |

- [x] Tabela RN-CTR/DOC/FIN(05) → teste.
- [x] Merge.
