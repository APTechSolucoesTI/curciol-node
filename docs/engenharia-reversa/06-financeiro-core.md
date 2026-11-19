# Módulo: 06 — Financeiro (núcleo): contas a receber/pagar, parcelas, quitação, extrato, conta-caixa, lotes, fluxo de caixa

> Fonte: `E:\Projetos\Curciol` (branch main = produção, commit cb1ef83). Toda afirmação cita a fonte como `caminho/arquivo.php:linha` ou `commit <hash>`. Esquema real do banco: `E:\Projetos\Curciol Node\docs\banco\curciol-schema.sql` (citado como `schema:<tabela>`).
> Nunca copie senhas, tokens, chaves ou dados pessoais reais para este documento. Exemplos numéricos são fictícios ou vêm dos testes automatizados.

---

## 1. Visão geral

**Propósito.** Controlar o dinheiro do escritório: contas a receber (honorários de clientes) e a pagar (fornecedores, colaboradores, cliente), divididas em parcelas (`lancamento`); a baixa (quitação total ou parcial) gera um movimento no **extrato** de uma **conta-caixa** (conta bancária ou dinheiro); o saldo da conta-caixa é calculado a partir do extrato. Há ações em lote (quitar/compensar com "desfazer" em 30 min), fluxo de caixa projetado (analítico/sintético), dashboards e cadastros de apoio.

**Conceitos (glossário obrigatório para o novo sistema):**
| Termo | Significado |
|---|---|
| Conta (`conta`) | O título financeiro (a receber ou a pagar). Tem 1..N parcelas. |
| Parcela / lançamento (`lancamento`) | Cada vencimento de uma conta. Quitada quando `dt_pagamento` não é nulo. |
| Extrato (`extrato`) | Movimento de dinheiro numa conta-caixa: entrada ou saída. Fonte da verdade do saldo. |
| Compensado | O movimento já "caiu" no banco (`extrato.compensado = 'S'` + `data_compensacao`). Só compensados entram no saldo instantâneo. |
| Conta-caixa (`conta_caixa`) | Conta bancária ou caixa em dinheiro, com saldo inicial e data inicial. |
| Lote (`lote_pagamento`) | Registro de uma ação em lote (quitar ou compensar várias contas de uma vez). |
| Desquitar | Desfazer a quitação de uma parcela (apaga o movimento do extrato). |

**Atores.** Usuários com acesso às telas do menu Financeiro (grupos configurados em `system_group_program`; o grupo "Financeiro" tem id 5 segundo `docs/revisao-2026-11-06/relatorio-FIN.md` §4). Não há regra de perfil dentro das telas além da permissão de abrir a tela (ver §7).

**Menu (`menu.xml`):**
| Item | Classe |
|---|---|
| Financeiro > Fluxo de caixa | `FluxoCaixaView` (`menu.xml:112-114`) — dá acesso a `FluxoCaixaAnaliticoSimpleList` e `FluxoCaixaSinteticoSimpleList` |
| Financeiro > Extrato | `ExtratoList` (`menu.xml:116-118`) |
| Financeiro > Contas > Contas a receber | `ContaReceberList` (`menu.xml:123-125`) |
| Financeiro > Contas > Contas a pagar | `ContaPagarList` (`menu.xml:127-129`) |
| Dashboards > Contas Caixa / Contas a receber / Contas a pagar / Contas recebidas / Contas pagas | `DashboardContasCaixa`, `DashboardContasReceberGeral`, `DashboardContasPagarGeral`, `DashboardExtratoRecebidas`, `DashboardExtratoPagas` (`menu.xml:150-168`) |
| Configurações > Bancos / Contas Caixa / Categoria contas | `BancoList`, `ContaCaixaList`, `CategoriaContaHeaderList` (`menu.xml:388-398`) |
| Configurações > (Financeiro) | `TipoContaHeaderList`, `TipoPagamentoHeaderList`, `TipoDocumentoFinanceiroList`, `BeneficiarioCreditoList`, `FinanceiroConfiguracaoForm` (programas criados por migração `2026-10-14-financeiro-configuracao.sql`) |

**Fora deste módulo (pontos de contato):** geração automática de contas por levantamento/requisição, repasses a colaboradores, conta a pagar ao cliente, parcerias (ver módulo **07-financeiro-levantamentos-parcerias-repasses**); geração de financeiro do contrato e `ProfissionalPorParcela` (ver **05-contratos-documentos**); financeiro do agendamento (ver **02-agenda-agendamentos**); `AtendimentoContratoForm` (ver **03**).

> Observação importante: **`ContaAdmin` não é financeiro.** Apesar do nome, `app/service/ContaAdmin.php` trata de *contas de usuário* do grupo Admin (ver §7 e módulo 11/13). Está documentado aqui porque foi atribuído a este escopo.

---

## 2. Entidades e dados

**Tipos monetários (CRÍTICO).** No banco de produção, quase todos os campos de dinheiro das tabelas antigas são `double precision` (ponto flutuante binário): `conta.total_conta`, `lancamento.valor/saldo/acrescimo/desconto/valor_total`, `extrato.entrada_valor/saida_valor`, `conta_caixa.saldo_inicial/saldo_instantaneo/saldo_nao_compensado`, `conta_profissional.valor/percentual`, `lancamento_profissional.valor/percentual`, `lancamento_profissional_ajuste.valor`, `fluxo_caixa_*.entrada/saida/saldo` (`schema:conta`, `schema:lancamento`, `schema:extrato`, `schema:conta_caixa`). Só as tabelas novas usam `numeric(14,2)`: `lote_pagamento.total`, `lote_pagamento_item.valor`, `lancamento.recebido_sem_repasse`; `financeiro_configuracao.pct_nf_padrao` é `numeric(12,8)`. O PHP compensa arredondando com `round(x, 2)` em pontos específicos (descritos em cada regra). **Recomendação para o novo sistema:** todos os valores em `numeric(14,2)` no banco e inteiros em centavos (ou decimal) no TypeScript; percentuais em `numeric(7,4)` ou maior; nunca `float`/`number` JS para dinheiro.

**Flags texto.** Booleanos são `character(1)` com 'S'/'N' (alguns aceitam 'T' em `conta.quitada`, ver RN-FIN-060). Datas de vencimento/pagamento são `date`; `conta_caixa.dt_inicial` é `timestamp` (o código usa `substr(...,0,10)`).

**Colunas derivadas "ano/mes/ano_mes".** São `text` preenchidos por hooks: `Conta::onBeforeStore` a partir de `data_emissao` (`app/model/Conta.php:549-556`); `Lancamento::onBeforeStore` a partir de `dt_pagamento` e `dt_vencimento` (`app/model/Lancamento.php:466-481`; atenção: ao desquitar, o código zera os de pagamento manualmente — o hook só preenche, nunca limpa); `extrato.ano/mes/ano_mes` a partir de `data_compensacao`, preenchidos à mão em cada fluxo de compensação. Formato: `ano`='2026', `mes`='02', `ano_mes`='202602'. No novo sistema, preferir colunas geradas ou não guardar.

### 2.1 `conta` (model `Conta`, `app/model/Conta.php`)
PK `id` serial. `CREATEDAT=data_criacao`, `UPDATEDAT=data_modificacao` (`Conta.php:9-10`). Sem `SystemChangeLogTrait` (sem log de alterações).
| Campo | Tipo (schema) | Obrig. | Default | Significado |
|---|---|---|---|---|
| pessoa_id | int FK pessoa | sim | | Cliente (receber) ou fornecedor/cliente (pagar) |
| categoria_conta_id | int FK categoria_conta | sim | | Categoria contábil |
| tipo_conta_id | int FK tipo_conta | sim | | 1=Receber, 2=Pagar (`TipoConta.php:12-14`; 3=Ambos só vale para categorias/documentos) |
| escritorio_id | int FK escritorio | sim | | Escritório dono |
| tipo_documento_financeiro_id | int FK | sim | | Tipo de documento |
| atendimento_id | int FK atendimento | não | | Origem atendimento |
| contrato_id | int FK contrato | não | | Origem contrato |
| profissional_id | int FK pessoa | não | | Legado |
| processo_id | int FK processo | não | | Processo vinculado |
| numero_documento | varchar(255) | não (form exige na criação) | | Nº do documento (texto!) |
| data_emissao | date | sim | | Criação manual grava `date('Y-m-d H:i:s')` (`ContaForm.php` onSave) |
| total_parcelas | int | sim | 1 | Nº de parcelas não canceladas |
| quitada | char(1) | sim | 'N' | 'S' quando não resta parcela aberta |
| descricao | text | sim | | Maiúsculas forçadas na tela |
| conta_origem_id | int | não | | Conta de origem (contas geradas) |
| total_conta | double | sim | | Soma de `valor_total` das parcelas não canceladas (após recálculo) |
| mes/ano/ano_mes | text | | | Derivados de data_emissao |
| proximo_vencimento_lancamento | date | não | | Menor vencimento em aberto (materializado) |
| tipo_lancamento | varchar(1) | não | | 'S' simples, 'P' parcelada, 'R' recorrente |
| requisicao_pagamento_id | int FK | não | | Origem requisição (módulo 07) |
| conta_caixa_id | int FK conta_caixa | não | | Conta-caixa prevista, sugerida na quitação em lote (migração `2026-10-16-financeiro-lote-contrato.sql`) |
| agendamento_id | int FK | não | | Origem agendamento (módulo 02) |
| data_criacao, criacao_user_id, data_modificacao, modificacao_user_id | | | | Auditoria simples |
Índices: só `requisicao_pagamento_id` e `agendamento_id` parcial (`schema` linhas 5925, 5955). **Sem índice em pessoa_id, tipo_conta_id, quitada, proximo_vencimento_lancamento.**
Hook `onAfterStore`: conta a receber com `requisicao_pagamento_id` chama `RequisicaoQuitacaoService::atualizarPorConta` (`Conta.php:558-564`) — ver RN-FIN-090.
Relacionamentos: 1:N `lancamento`; 1:N `conta_profissional` (divisão entre profissionais).

### 2.2 `lancamento` (parcela) (model `Lancamento`, com `SystemChangeLogTrait` — alterações logadas)
| Campo | Tipo | Obrig. | Default | Significado |
|---|---|---|---|---|
| conta_id | int FK conta | sim | | |
| tipo_pagamento_id | int FK tipo_pagamento | sim | | Forma de pagamento prevista/efetiva |
| parcela | int | | 1 | Número da parcela |
| dt_vencimento | date | sim | | |
| valor | double | sim | | Valor original da parcela |
| dt_pagamento | date | não | | Data da baixa total (não nulo = quitada) |
| saldo | double | não | | Quanto ainda falta pagar após pagamentos parciais; 0 após quitação; NULL = nunca teve parcial |
| acrescimo / desconto | double | não | | Aplicados na quitação total |
| valor_total | double | não | | Valor final = base + acréscimo − desconto (após quitação); antes, igual a `valor` |
| ano/mes/ano_mes_pagamento, ano/mes/ano_mes_vencimento | text | | | Derivados |
| cheque_numero varchar(100), cheque_banco_id FK banco | | | | Só para pagamento em cheque |
| extrato_id | int FK extrato | não | | Linha do extrato da **quitação total** (parciais não ficam ligadas aqui) |
| cancelado | char(1) | | 'N' | 'S' = parcela cancelada |
| motivo_cancelamento | varchar(300) | | | |
| contrato_parcela_id | int FK contrato_pagamento_parcela | | | Ligação com o contrato (módulo 05) |
| anterior_publicacao | boolean NOT NULL | | false | Parcela anterior à publicação do repasse (módulo 07) |
| recebido_sem_repasse | numeric(14,2) | | | Parte recebida antes da liberação do repasse (migração `2026-11-06-lancamento-recebido-sem-repasse.sql`; módulo 07) |
Observação: `anterior_publicacao` e `recebido_sem_repasse` não estão em `addAttribute` do model; são lidos/gravados por SQL direto (`app/service/ContratoFinanceiroService.php:43-54`). **Sem índice em `conta_id` nem em `dt_vencimento`.**
Método `temRecebimentoParcial()`: verdadeiro se a parcela está aberta, não cancelada e já tem alguma linha no extrato (`Lancamento.php:458-464`).

### 2.3 `extrato` (model `Extrato`, `SystemChangeLogTrait`)
| Campo | Tipo | Obrig. | Default | Significado |
|---|---|---|---|---|
| escritorio_id | int FK | sim | | |
| conta_caixa_id | int FK | sim | | |
| lancamento_id | int FK lancamento | não | | Parcela que gerou (quitação total ou parcial) |
| categoria_conta_id | int FK | não | | Copiada da conta |
| tipo_extrato_id | int FK | sim | | 1 Receber, 2 Pagar, 3 Transferência, 4 Entrada, 5 Saída (`TipoExtrato.php:9-13`) |
| transferencia_conta_caixa_id | int FK conta_caixa | | | Outra ponta da transferência |
| extrato_vinculado | int (sem FK) | | | id da linha-par da transferência |
| entrada_valor / saida_valor | double | | | Um deles preenchido (o outro 0 ou NULL) |
| data_lancamento | date | | | Data em que o registro foi feito (hoje) |
| data_previsao_compensacao | date | | | Na baixa = vencimento da parcela |
| compensado | char(1) NOT NULL | | 'N' | |
| data_compensacao | date | | | |
| historico | varchar(3000) | | | |
| mes/ano/ano_mes | text | | | Derivados da compensação |
| lote_pagamento_id | int FK lote_pagamento | | | Lote que criou a linha (só por dentro) |
Índice só em `lote_pagamento_id`. **Sem índice em `conta_caixa_id`, `lancamento_id`, `data_compensacao`** — o saldo é recalculado com `SUM` por `conta_caixa_id` em toda operação (ver §11).

### 2.4 `conta_caixa` (model `ContaCaixa`)
| Campo | Tipo | Obrig. | Default |
|---|---|---|---|
| nome | varchar(255) | sim | |
| tipo_conta_caixa_id | int FK | sim | 1 Banco, 2 Dinheiro (`TipoContaCaixa.php:9-10`) |
| dt_inicial | timestamp | sim | Data de início; compensações devem ser posteriores (ver RN-FIN-041) |
| saldo_inicial | double | sim | |
| saldo_instantaneo | double | | **Materializado**: saldo_inicial + Σ compensados (RN-FIN-040) |
| saldo_nao_compensado | double | | **Materializado**: Σ não compensados |
| ativo | char(1) | sim | 'S' |
| cor_nao_compensado / cor_compensado | varchar(7) | | '#FF0000' / '#00FF00' |
| banco_id FK, codigo_agencia varchar(10), codigo_conta varchar(30), descricao_agencia | | obrigatórios se tipo = Banco (RN-FIN-045) |

### 2.5 Tabelas de lote
`lote_pagamento` (`schema:lote_pagamento`): pessoa_id (preenchido só se todas as contas do lote são da mesma pessoa), data_pagamento date NOT NULL (data da baixa ou da compensação), conta_caixa_id, tipo_pagamento_id, quantidade int, total numeric(14,2), historico text (complemento digitado), data_criacao timestamp default now() (o PHP grava `date('Y-m-d H:i:s')` no fuso do PHP — commit `5f78247`), criacao_user_id, acao varchar(10) CHECK ('quitar','compensar'), tipo_conta_id (tela de origem), compensado char(1), desfeito_em, desfeito_user_id. Índice `(criacao_user_id, tipo_conta_id, data_criacao)`.
`lote_pagamento_item`: lote_pagamento_id FK ON DELETE CASCADE, lancamento_id, extrato_id (**sem FK de propósito**: desfazer a quitação apaga a linha do extrato), valor numeric(14,2).

### 2.6 Cadastros de apoio
| Tabela / model | Campos | Constantes de código (ids fixos usados no código!) |
|---|---|---|
| `tipo_conta` / TipoConta | nome | RECEBER=1, PAGAR=2, AMBOS=3 |
| `tipo_conta_caixa` / TipoContaCaixa | nome | BANCO=1, DINHEIRO=2 |
| `categoria_conta` / CategoriaConta (log de alterações) | tipo_conta_id FK, nome | RECEITA_DE_SERVICOS=1 |
| `banco` / Banco | codigo varchar(10), nome | |
| `tipo_pagamento` / TipoPagamento | nome, ativo char(1) default 'S' | PIX=1, BOLETO=2, DINHEIRO=3, CREDITO=4, DEBITO=5, CHEQUE=6, TRANSFERENCIA=7 |
| `tipo_documento_financeiro` / TipoDocumentoFinanceiro | codigo varchar(4) default 'Man', nome, tipo_conta_id FK, gera_codigo char(1) default 'N', padrao_id FK NOT NULL | ATENDIMENTO=1, CONTRATO=2, NOTA=3, MANUAL=4, RECIBO=5, PROCESSO=6, CUST=7, REPASSE=8 |
| `tipo_doc_financeiro_padrao` | nome | NENHUM=1, MANUAL=2, ATENDIMENTO=3, CONTRATO=4, PROCESSO=5 |
| `tipo_extrato` | nome | RECEBER=1, PAGAR=2, TRANSFERENCIA=3, ENTRADA=4, SAIDA=5 |
| `beneficiario_credito` / BeneficiarioCredito | nome varchar(120), regra varchar(30) CHECK, ativo | Regras: CLIENTE_E_HONORARIOS ("honorários = bruto × %"), SOMENTE_HONORARIOS (sem conta ao cliente), SOMENTE_CLIENTE (sem honorários) (`BeneficiarioCredito.php:11-22`). Usado pelo levantamento (módulo 07) |
| `financeiro_configuracao` / FinanceiroConfiguracao (log) | registro único id=1: pct_nf_padrao numeric(12,8) default 16 CHECK 0..100; repasse_vencimento_tipo varchar(20) default 'ULTIMO_DIA_MES'; repasse_dias_vencimento int default 0; repasse_categoria_conta_id; repasse_tipo_documento_id | ver RN-FIN-100 |
| `conta_profissional` | conta_id FK, pessoa_id FK, percentual double, valor double, ordem int | divisão da conta entre profissionais |
| `lancamento_profissional` | lancamento_id FK, pessoa_id FK, percentual, valor | divisão por parcela (base dos repasses, módulo 07) |
| `lancamento_profissional_ajuste` | lancamento_profissional_id FK, tipo char(1) 'A'/'D', valor, descricao | acréscimo/desconto rateado na quitação |
| `fluxo_caixa_analitico` / `fluxo_caixa_sintetico` | dia date, tipo char(1) ('L' lançamento, 'E' extrato), numero, historico, entrada, saida, saldo double | **tabelas de trabalho** reescritas a cada abertura da tela (RN-FIN-080) |

Não há triggers, views nem soft delete nessas tabelas (grep no schema). Exclusões são físicas.

---

## 3. Telas e funcionalidades

### 3.1 `ContaReceberList` / `ContaPagarList` (listas)
- Filtro inicial na primeira abertura da sessão: `quitada = 'N'` e ordem por vencimento exibido decrescente; voltar à tela mantém os filtros até "Limpar filtros" (`ContaReceberList.php:1355-1366`; commit `6fc3956`). Marca de sessão `<Classe>_iniciada`.
- Restrição fixa: `tipo_conta_id` da tela e `escritorio_id in (SELECT id FROM escritorio WHERE system_unit_id = <unidade do usuário>)` (`ContaReceberList.php:209-211`).
- Colunas: Pessoa, Profissional(is) (de `conta_profissional`), Tipo de documento, Número do documento (concatenação `{numero_documento}{atendimento_id}{contrato_id}{processo_id}`), Origem, Descrição, Total, Emissão, Quitada, Vencimento (`ContaReceberList.php:216-230`).
- **Origem** (`ContaListaColunas::origem`, `app/service/ContaListaColunas.php:87-119`): requisição (se `requisicao_pagamento_id`, mesmo com contrato), senão contrato, senão agendamento, senão "Manual". Link para a tela de origem.
- **Vencimento exibido** (`ContaListaColunas.php:13-15, 122-146`): se a conta não está quitada (`quitada` ∉ {'S','T'}) e tem `proximo_vencimento_lancamento`, mostra este; senão, o maior `dt_vencimento` das parcelas. A ordenação usa a mesma expressão, `NULLS LAST`, desempate por id (`:21-29`).
- Filtros da cortina: pessoa, descrição (sem acento, `unaccent ilike`), categoria, escritório, profissional, tipo de documento, número do documento, quitada, emissão de/até, vencimento de/até (conta com **alguma** parcela no intervalo), requisição/cliente da requisição/devedor/processo (`ContaRequisicaoFiltro`, RN-FIN-110) (`ContaReceberList.php:1104-1170`).
- Filtros de cabeçalho (funil): número do documento (busca no texto concatenado sem acento), origem (manual/requisição/contrato/agendamento) + número da origem, total de/até, vencimento de/até (sobre o vencimento exibido) (`ContaListaColunas.php:155-235`).
- Botões rápidos (um de cada vez, liga/desliga): **Vencidas** e **À vencer** (`ContaReceberList.php:996-1035, 1211-1216`) — ver RN-FIN-061 (há um defeito).
- Filtros se somam (cortina + cabeçalho + rápidos) via `FiltroLista::acumular` (RN-FIN-112); faixa "Filtros aplicados" com "x" por filtro.
- Ações por linha: Visualizar (`ContaFormView`), Prestação de contas (só levantamento, módulo 07). Seleção de todas as páginas + barra com quantidade e soma; botões **Quitar selecionadas**, **Compensar selecionadas**, **Desfazer último lote** (só aparece se houver lote desfazível) (`ContaLoteListTrait.php`; `tests/levantamento/LoteFinanceiroTest.php:156-161`). "Limpar filtros" também desmarca a seleção (commit `3eccb4a`). Com "selecionar todas" ativo e filtro alterado, a seleção é zerada (assinatura do filtro pelo texto, commit `626209f`).

### 3.2 `ContaForm` (cadastro de conta a receber) e `ContaPagarForm` (a pagar)
Abrem na cortina lateral. Abas "Contas a Receber" e "Profissional" (só a receber).
Campos: Tipo de documento* (combo; a receber exclui tipo de conta PAGAR e padrões ATENDIMENTO/CONTRATO/PROCESSO — `ContaForm.php:40-47`; a pagar inclui PAGAR/AMBOS — `ContaPagarForm.php:40-47`), Número do documento*, Escritório (unidade do usuário), Cliente* (a receber: pessoas do grupo CLIENTE; a pagar: Fornecedor do grupo FORNECEDOR, ou Cliente se o tipo de documento tem código 'Cust' ou 'Rep' — `ContaPagarForm.php:812-835`), botão "+" (cadastro rápido de cliente/fornecedor, volta com o novo selecionado — commit `013361a`), Categoria*, Descrição* (maiúsculas), Tipo de conta (S Simples / P Parcelada / R Recorrente), Valor, Tipo de pagamento, Data de vencimento, "Repetir até o final do ano" (só Simples), Total, Total de parcelas (1..2000), Data de vencimento padrão, botões "Atualizar parcelas", "Editar parcelas", "Cancelar parcelas", grade de parcelas (Parcela, Valor, Vencimento, Tipo de pagamento, Data pagamento), aba Profissional (Profissional*, Valor, Percentual), auditoria (criado/atualizado em/por).
Comportamento dinâmico: Simples mostra Valor/Tipo/Vencimento; P e R mostram Total/Parcelas e a grade (`ContaForm.php:1300-1322`). Ao editar: tipo de documento e pessoa ficam bloqueados (`ContaForm.php:1915-1916`); parcelas quitadas/parciais ficam só leitura; se houver parcela cancelada, mostra "Motivo do cancelamento" e esconde edição. "Editar parcelas"/"Cancelar parcelas" só aparecem se houver parcela em aberto e nenhuma cancelada.
Mensagens: ver RN-FIN-001..012.
Contas geradas pelo levantamento não podem ser editadas (`LevantamentoFinanceiroService::exigirContaNaoGerada`, módulo 07).

### 3.3 `ContaFormView` (detalhe da conta)
Mostra dados da conta, vínculos (botões para contrato, processo, requisição, levantamento, conta de origem — commit `e73389a`), parcelas com ações por linha: **Quitar** (pergunta "Quitar total" / "Quitar parcial", `ContaFormView.php:685-737`), **Desquitar** (qualquer parcela quitada, inclusive compensada — `:883-887`), **Alterar vencimento** (só parcela aberta e não cancelada, `:585-683`), Editar conta, Excluir conta (`:889-1001`). Conta a receber de levantamento mostra o quadro da conta a pagar ao cliente (`:548`, módulo 07).

### 3.4 `ModalQuitarParcela` (quitar total) e `ModalQuitarParcelaParcial`
Campos (total): Conta caixa*, Acréscimo, Desconto, Tipo de pagamento*, Data da baixa*, Compensado (S/N), Nº do cheque e Banco (obrigatórios se cheque), Histórico, Distribuição do ajuste (T = proporcional entre todos / U = um profissional; só aparece com 2+ profissionais na parcela — commit `f9efd59`) e profissional. Parcial: Conta caixa*, Valor*, Tipo*, Data*, Compensado, cheque, Histórico. Ação estática: em erro a janela não fecha nem perde o preenchido (commit `f9efd59`); faltas listadas num aviso só: "Preencha os campos: **Conta caixa**, **Tipo de pagamento**, **Data da baixa**." (`ModalQuitarParcela.php:459-468`).

### 3.5 `ModalEditarParcelasAberto`, `ModalCancelarParcelas`
Editar: grade com parcelas abertas (id, número, valor, vencimento, tipo); campo "diferença" deve ser 0 (RN-FIN-020). Cancelar: campo motivo; cancela todas as parcelas abertas (RN-FIN-022).

### 3.6 `ExtratoList` (Extrato)
- Uma janela única de parâmetros (`ExtratoParametrosForm`, botão "Parâmetros e filtros") com: conta-caixa (várias), situação (compensados / não compensados / todos), período (tipo de data: compensação, lançamento, previsão de compensação; de/até), tipo de extrato (vários), histórico (contém), valor de entrada (igual), valor de saída (igual), pessoa, processo (inclui filhos em qualquer nível). Rodapé: Buscar, Relatório (PDF), Relatório (Excel) (`docs/spec-financeiro-lote-extrato-contrato.md` §2; `ExtratoParametrosService`).
- Filtros de cabeçalho, incluindo Entrada e Saída (`tests/levantamento/ExtratoSelecaoTest.php:77, 108-110`). Parâmetros e filtros de coluna se somam; o "x" da faixa tira só aquele parâmetro (`ExtratoSelecaoTest.php:112-118`).
- Linhas de um lote aparecem como **uma linha só** (RN-FIN-070) com botão "Ver lote" (`LoteExtratoView`); essas linhas não têm caixa de seleção, nem Editar/Visualizar.
- Botões: Nova entrada (`ExtratoEntradaForm`), Nova saída (`ExtratoSaidaForm`), Nova transferência (`ExtratoTransferenciaForm`), Compensar selecionadas (`ModalCompensarExtrato`), Descompensar selecionadas (com confirmação "Descompensar N linha(s)? Entradas R$ x · saídas R$ y...") (`ExtratoSelecaoTrait.php:194-256`). Editar e Excluir por linha só para Entrada/Saída/Transferência **não compensadas** (RN-FIN-050).
- Paginação 20 linhas (`ExtratoList.php:17`). Não filtra por escritório (ver §7).

### 3.7 `LoteExtratoView` (cortina "Ver lote")
Lista as linhas do lote com seleção, filtros (ex.: pessoa), Compensar, Descompensar, cabeçalho do lote (pessoa, situação: "Não compensado"/"Parcial"/...) (`ExtratoSelecaoTest.php:125-139`). Permissão: mesmos grupos e usuários de `ExtratoList` (migração `2026-10-23-lote-extrato-view.sql`); quem tem o Extrato na sessão ganha a cortina sem relogar (`ExtratoSelecaoTest.php:62-66`).

### 3.8 `LoteQuitarForm` / `LoteCompensarForm`
Quitar: mostra "N parcela(s)" e total; Conta-caixa (pré-preenchida se todas as contas têm a mesma `conta.conta_caixa_id`), Tipo de pagamento (o comum a todas, se não for cheque; senão Transferência), Data (hoje), Compensado, Histórico ("Complemento do histórico (opcional)") (`LoteQuitarForm.php:52-84`). Compensar: data (hoje) (`LoteCompensarForm.php:60`).

### 3.9 Extrato manual: `ExtratoEntradaForm`, `ExtratoSaidaForm`, `ExtratoTransferenciaForm`, `ExtratoFormView`, `ExtratoVerAction`
Campos: escritório, conta-caixa (e conta-caixa destino na transferência), categoria, valor* (único validador obrigatório — `ExtratoEntradaForm.php:47`), histórico, compensado, data de compensação. `ExtratoFormView` = visualização; `ExtratoVerAction` (21 linhas) = ação de abrir a visualização.

### 3.10 `ContaCaixaList` / `ContaCaixaForm` / `ContaCaixaFormView`; `ModalSelecionarContaCaixa`
Cadastro de conta-caixa com exportações CSV/XLS/PDF/XML (`ContaCaixaList.php:344-533`). `ContaCaixaFormView` mostra a conta e relatório de conta-caixa. `ModalSelecionarContaCaixa` escolhe a conta-caixa antes de abrir relatório/extrato.

### 3.11 Fluxo de caixa: `FluxoCaixaView`, `FluxoCaixaAnaliticoSimpleList`, `FluxoCaixaSinteticoSimpleList`
`FluxoCaixaView` mostra: Vencidos (A receber, A pagar, Saldo) e "Saldo de hoje" (RN-FIN-082). As listas mostram dia, tipo, número, histórico, entrada, saída, saldo acumulado (RN-FIN-080/081).

### 3.12 `ModalFiltroExtrato`, `ModalCompensarExtrato`
`ModalFiltroExtrato`: filtro antigo do extrato (substituído pela janela única, commit `482d9e4`). `ModalCompensarExtrato`: data de compensação; mostra "N linha(s) · entradas R$ ..." (`ExtratoSelecaoTest.php:100`).

### 3.13 Cadastros (Configurações)
`BancoForm/List`, `CategoriaContaForm/HeaderList`, `TipoContaForm/HeaderList`, `TipoPagamentoForm/HeaderList`, `TipoDocumentoFinanceiroForm/List`, `BeneficiarioCreditoForm/List`: CRUD simples (nome e campos da §2.6). `FinanceiroConfiguracaoForm`: % custo de NF padrão; vencimento do repasse (último dia do mês / N dias); categoria e tipo de documento das contas de repasse (RN-FIN-100).

### 3.14 Dashboards
Ver §8.

---

## 4. Regras de negócio

### 4.1 Criação e edição de contas e parcelas

**RN-FIN-001 — Campos obrigatórios na criação.**
- **Regra:** Nova conta exige tipo de documento ("O campo Tipo de documento é obrigatório."), número do documento ("O campo Número do documento é obrigatório."), pessoa ("O campo Cliente é obrigatório." ou, a pagar, "O campo Fornecedor é obrigatório." — "Cliente" se o tipo de documento tem código 'Cust' ou 'Rep'), Categoria, Descrição e Total de parcelas (validadores). Sem total → "Valor não foi preenchido". `tipo_conta_id` é fixado pela tela (1 receber, 2 pagar) e `data_emissao` = agora.
- **Fonte:** `app/control/financeiro/ContaForm.php:1578-1592, 1616-1619, 159-162`; `ContaPagarForm.php:1113-1132, 143-145`.

**RN-FIN-002 — Número automático do documento.**
- **Regra:** Se o tipo de documento tem `gera_codigo = 'S'`, o número = (número da "última" conta desse tipo, ordenada por `numero_documento`) + 1, ou 1 se não houver; o campo fica bloqueado. Senão o usuário digita. Na conta a pagar o tipo de documento padrão é o de `padrao_id = MANUAL` com tipo de conta PAGAR/AMBOS (`ContaPagarForm.php:1559-1606`).
- **Defeitos:** (a) em `ContaForm::onSelectTipoDoc` a variável usada é `$tipoDocFinanceiro` (indefinida) em vez de `$tipoDoc` (`ContaForm.php:1270`) — na conta a receber a busca vira `tipo_documento_financeiro_id = NULL` e o número sugerido é sempre 1; (b) `numero_documento` é `varchar`: a ordenação é alfabética ("9" > "10"), então o "último" pode estar errado; (c) não há trava contra dois usuários gerarem o mesmo número. **Novo sistema:** sequência por tipo de documento no banco (tabela de contadores com `UPDATE ... RETURNING` ou `SEQUENCE`), número inteiro.

**RN-FIN-003 — Conta Simples.**
- **Regra:** Tipo 'S': cria 1 parcela com `valor = valor_total = Valor`, `dt_vencimento = Data de vencimento`, tipo de pagamento informado; `total_conta = Valor`, `total_parcelas = 1`, `proximo_vencimento_lancamento = Data de vencimento`. Valor, data e tipo são obrigatórios: "Valor, data de vencimento e tipo de pagamento são obrigatórios". Ao editar para Simples, **todas** as parcelas da conta são apagadas e recriadas; se alguma parcela aberta tem recebimento parcial: "Esta conta tem recebimento parcial. Desquite o recebimento antes de alterar a conta para Simples." (a pagar: "...pagamento parcial...").
- **Fonte:** `ContaForm.php:1760-1810`; `ContaPagarForm.php:1268-1295`.
- **Risco:** se a conta era parcelada com uma parcela já quitada, mudar para Simples tenta apagar a parcela quitada; a FK `extrato.lancamento_id → lancamento` faz o banco recusar (erro técnico). Novo sistema: bloquear com mensagem clara se houver qualquer parcela quitada.

**RN-FIN-004 — "Repetir até o final do ano" (só conta Simples nova).**
- **Regra:** Cria **contas separadas** (não parcelas): para o mês M do vencimento, cria `12 − M` cópias da conta, cada uma com uma parcela vencendo `+i meses` (i = 1..12−M).
- **Exemplo:** vencimento 15/09/2026 → 3 contas extras com vencimentos 15/10, 15/11, 15/12/2026. Vencimento em dezembro → nenhuma.
- **Fonte:** `ContaForm.php:1790-1808`; `ContaPagarForm.php:1296-1312`.
- **Defeitos:** as cópias levam o mesmo `numero_documento` e o mesmo `proximo_vencimento_lancamento` da original (não o próprio); as cópias da conta a receber **não recebem profissionais** (`recalcular`/`popularProfissionais` rodam só na original, `ContaForm.php:1811-1814`); `strtotime('+1 month')` a partir do dia 31 transborda (31/01 + 1 mês = 03/03). Novo sistema: preferir conta recorrente (tipo R) ou gerar cópias completas com vencimento no último dia do mês quando o dia não existir.

**RN-FIN-005 — Gerar parcelas (conta Parcelada, botão "Atualizar parcelas").**
- **Regra:** Exige Total > 0 e nº de parcelas > 0 ("Total da conta e total de parcelas são obrigatórios.", "Total da conta deve ser maior que zero.", "Total de parcelas deve ser maior que zero."). Parcelas já quitadas ou com recebimento parcial são preservadas; as demais abertas **são apagadas do banco imediatamente** (mesmo antes de Salvar). `totalAberto = Total − Σ valor_total das preservadas`; se negativo: "O total informado é menor que o valor das parcelas já quitadas."; `parcelasAbertas = N − nº preservadas`; se ≤ 0: "Não é possível alterar parcelas quitadas. Aumente o número de parcelas." Vencimento base = "Data de vencimento padrão" (dd/mm/aaaa) ou hoje; parcela i vence base + (i−1) meses. Tipo de pagamento padrão = o informado ou BOLETO. Numeração continua de max(parcela preservada)+1.
- **Cálculo:** `valorParcela = round(totalAberto / parcelasAbertas, 2)`; as primeiras n−1 recebem `valorParcela`; a última recebe `totalAberto − valorParcela × (n−1)` (a diferença de centavos vai para a **última**).
- **Exemplo:** Total 1.000,00 em 3 → 333,33; 333,33; 333,34. Total 100,00 em 3 com parcela 1 quitada de 40,00 → totalAberto 60,00 em 2 → 30,00; 30,00 (parcelas 2 e 3).
- **Fonte:** `ContaForm.php:1326-1535` (idêntico em `ContaPagarForm.php:871-1075`).
- **Defeitos:** a última parcela é calculada em float sem `round` (`ContaForm.php:1436-1438`), ex.: 0.1+0.2 → pode gravar 0,30000000000000004 em `double`; a soma de meses transborda no dia 31; apaga parcelas abertas sem apagar `lancamento_profissional` (`ContaForm.php:1395`) — com profissionais gravados, a FK recusa. **Novo sistema:** calcular em centavos; vencimento com "mesmo dia ou último dia do mês"; tudo numa única transação no Salvar.

**RN-FIN-006 — Gerar recorrências (conta Recorrente 'R').**
- **Regra:** Exige Valor, Data de vencimento e Tipo ("Valor, data de vencimento e tipo de pagamento são obrigatórios para gerar recorrências.") e nº de repetições > 0 ("Informe o total de repetições."). Preserva quitadas/parciais; apaga as demais (e seus profissionais). `abertas = N − preservadas` (≤ 0: "Não é possível alterar recorrências já quitadas."). Cada repetição tem o **mesmo valor**; vencimentos mensais a partir da data base + nº de preservadas meses. Total da conta = Σ das repetições.
- **Exemplo:** Valor 500,00, 12 repetições a partir de 10/01/2026 → 12 parcelas de 500,00 (10/01..10/12), total 6.000,00.
- **Fonte:** `ContaForm.php:2367-2566`.

**RN-FIN-007 — Salvar conta (P/R): reconstrução das parcelas.**
- **Regra:** Ao salvar, apaga todas as parcelas abertas sem parcial e não canceladas (e os `lancamento_profissional` delas, só na conta a receber) e regrava as linhas da grade. Linhas da grade que correspondem a parcelas canceladas, quitadas ou com parcial mantêm os valores do banco (o que veio da tela é ignorado). Parcela aberta editada: `valor = valor_total = valor digitado`. Ligações com o contrato (`contrato_parcela_id`, `anterior_publicacao`, `recebido_sem_repasse`) são guardadas antes e restauradas depois (`ContratoFinanceiroService::vinculosDasParcelas/restaurarVinculosDasParcelas`; commits `4cbf310`, `d5e6c16`).
- **Fonte:** `ContaForm.php:1714-1757`; `ContaPagarForm.php:1210-1262`.
- **Observação:** como as parcelas são apagadas e recriadas, os ids mudam a cada salvamento. **Novo sistema:** atualizar no lugar (upsert por id) e só apagar o que saiu da grade.

**RN-FIN-008 — Recalcular a conta pelas parcelas.**
- **Regra:** Após salvar (se não houver parcela cancelada): `total_conta = Σ valor_total` das parcelas não canceladas; `total_parcelas = nº de não canceladas`; `proximo_vencimento_lancamento = vencimento da primeira parcela em aberto em ordem de vencimento` (pode ficar NULL).
- **Fonte:** `ContaForm.php:2318-2355`.
- **Observação:** se há parcela cancelada, `total_conta` e `total_parcelas` ficam como estavam (`ContaForm.php:1603-1606`).

**RN-FIN-009 — Conta quitada não se edita.**
- **Regra:** Conta com pelo menos uma parcela não cancelada e todas pagas → "Conta quitada, não é possível editar." Conta com parcela cancelada → "Lançamento cancelado, não é possível editar." (no gerar parcelas/recorrências).
- **Fonte:** `ContaForm.php:1556-1558, 1336-1344, 2293-2316`.

**RN-FIN-010 — Divisão entre profissionais (só conta a receber).**
- **Regra:** Obrigatório ao menos um profissional (grupos PARCEIRO ou PROFISSIONAL): "Informe pelo menos um profissional."; sem repetição: "O mesmo profissional foi informado mais de uma vez."; cada linha com valor > 0 ("Informe o valor do profissional.") e percentual > 0 e ≤ 100 ("O percentual de um profissional não pode passar de 100%."); Σ percentuais = 100 com tolerância 0,01 ("A soma dos percentuais dos profissionais deve ser exatamente 100%."); Σ valores = total da conta com tolerância 0,01 ("A soma dos valores dos profissionais deve ser exatamente igual ao total da conta.").
- **Ajuda na tela (JS):** "distribuir igual" quando tudo vazio: `valorBase = floor(total/n × 100)/100`, `pctBase = floor(100/n × 100)/100`; o último recebe `total − Σ` e `100 − Σ`. Editar valor recalcula `pct = valor/total × 100`; editar pct recalcula `valor = pct/100 × total`.
- **Exemplo:** total 1.000,00 com 3 → 333,33 / 333,33 / 333,34 e 33,33% / 33,33% / 33,34%.
- **Fonte:** `ContaForm.php:1651-1712` (servidor), `:976-1060` (JS).

**RN-FIN-011 — Divisão por parcela (`lancamento_profissional`).**
- **Regra:** Após salvar, para cada parcela não cancelada **sem** divisão gravada: `centavos = round(valor_total × 100)`; para cada profissional da conta (ordem por id), exceto o último: `round(centavos × pct/100)`; o último recebe `centavos − Σ dos anteriores`; grava valor = centavos/100 e o percentual da conta. Parcelas que já têm divisão (gerada ou ajustada manualmente em `ProfissionalPorParcela`) não são tocadas.
- **Exemplo:** parcela 100,00, profissionais 33,33% / 33,33% / 33,34% → 3.333 + 3.333 + 3.334 centavos = 33,33 / 33,33 / 33,34.
- **Fonte:** `ContaForm.php:2585-2646`. Divisão é a base dos repasses ao colaborador (ver módulo 07).

**RN-FIN-012 — Salvar não altera campos de origem.**
- **Regra (só conta a receber):** ao editar, tipo de documento, número, atendimento, contrato, processo, pessoa, tipo de conta, data de emissão e criador são recarregados do banco (o que veio do formulário é ignorado).
- **Fonte:** `ContaForm.php:1563-1576`. **Divergência:** `ContaPagarForm::onSave` não faz essa proteção (`ContaPagarForm.php:1134-1148`); campos de origem podem ser sobrescritos pelo POST. Novo sistema: proteger nas duas.

**RN-FIN-013 — Formulários manuais não criam vínculos de origem.**
- **Regra:** Os formulários manuais não deixam escolher requisição nem contrato; esses campos só são preenchidos pelas gerações automáticas (levantamento, contrato, repasse, conta ao cliente, agendamento).
- **Fonte:** `app/service/ContaListaColunas.php:4-7`.

### 4.2 Parcelas abertas: editar, cancelar, alterar vencimento

**RN-FIN-020 — Editar parcelas em aberto.**
- **Regra:** A soma das parcelas digitadas deve ser igual ao valor em aberto (campo "diferença" = 0): "A Soma dos valores informados é diferente do valor em aberto." Cada linha preenchida exige valor ("Informe o valor da parcela."), vencimento ("Informe a data de vencimento da parcela.") e tipo ("Informe o tipo de pagamento da parcela."). Ids enviados precisam ser parcelas desta conta e não pagas ("Parcela inválida para esta conta." — commit `02ca820`). Parcelas abertas da conta que não vieram na grade são apagadas, exceto se tiverem recebimento parcial ("A parcela N tem recebimento parcial e não pode ser removida. Desquite o recebimento antes."). Linhas novas: `parcela = posição na grade (i+1)`, `valor = valor_total = digitado`. Depois grava `conta.total_parcelas` = nº não canceladas.
- **Fonte:** `app/control/financeiro/ModalEditarParcelasAberto.php:155-294`.
- **Defeitos:** a "diferença" é calculada no navegador e o servidor só confere o número recebido (confiar no cliente); a numeração `i+1` pode repetir o número de parcelas já pagas; `total_conta` e `proximo_vencimento_lancamento` não são recalculados; apaga parcelas sem apagar `lancamento_profissional`; sem rollback no catch (`:288-292`). **Novo sistema:** recalcular no servidor `Σ novas = total_conta − Σ pagas`; renumerar; recalcular a conta.

**RN-FIN-021 — Conversão de valores digitados.**
- **Regra:** Valores no formato brasileiro: remove "R$", espaços e pontos de milhar, troca vírgula por ponto, `(float)`. Se já numérico, usa direto.
- **Fonte:** `ContaForm.php:2224-2239`; parcial em `ModalQuitarParcelaParcial.php` onPagar (só remove pontos se houver vírgula).
- **Atenção:** "1.234" sem vírgula é lido como 1,234 no `valorBrParaFloat`? Não: remove pontos sempre → 1234. Já no parcial, "1.234" sem vírgula vira 1,234 (`ModalQuitarParcelaParcial.php` "arruma o valor"). No novo sistema usar um único parser de moeda.

**RN-FIN-022 — Cancelar parcelas.**
- **Regra:** Marca **todas** as parcelas sem `dt_pagamento` da conta com `cancelado='S'` e o motivo informado. Parcelas pagas ficam. Contas do levantamento não podem (exigirContaNaoGerada). Parcelas canceladas: não entram em totais, não podem ser quitadas ("Essa parcela está cancelada.") nem editadas.
- **Fonte:** `app/control/financeiro/ModalCancelarParcelas.php:61-90`; `ModalQuitarParcela.php:240-242`.
- **Defeitos:** não recalcula `conta.quitada`/`total`/`proximo_vencimento`; uma parcela com recebimento parcial também é cancelada (o dinheiro parcial continua no extrato); sem rollback no catch. Não há "descancelar". **Novo sistema:** recalcular a conta; definir o que fazer com parciais (dúvida D-03).

**RN-FIN-023 — Alterar vencimento de parcela aberta.**
- **Regra:** Só parcela não quitada e não cancelada ("Só é possível alterar o vencimento de parcela que ainda não foi quitada."). Data válida dd/mm/aaaa ou aaaa-mm-dd ("Informe uma data de vencimento válida."). Conta a pagar gerada automaticamente por recebimento (repasse a colaborador ou conta do cliente do levantamento) não pode vencer antes da data da baixa do recebimento que a gerou: mínimo = `COALESCE(MAX(repasse_colaborador.data_recebimento), MAX(levantamento_conta_cliente.data_recebimento))` → "O vencimento não pode ser anterior a dd/mm/aaaa, data da baixa da conta a receber que gerou esta conta." Depois: `conta.proximo_vencimento_lancamento` = menor vencimento das parcelas abertas.
- **Fonte:** `app/control/financeiro/ContaFormView.php:585-683`; commits `15544bf`, `0868fa1`, `d84e477`.
- **Defeito conhecido:** o calendário com `startDate` pode esvaziar a data e mostrar a mensagem genérica (`docs/revisao-2026-11-06/relatorio-FIN.md` D3).

### 4.3 Quitação total, parcial, desconto e acréscimo

**RN-FIN-030 — Quitar parcela (total): validações.**
- **Regra:** Trava a parcela (`SELECT ... FOR UPDATE`, commit `02ca820`); parcela inexistente → "Lançamento não encontrado."; já paga → "Esse lançamento já foi quitado em dd/mm/aaaa"; cancelada → "Essa parcela está cancelada."; obrigatórios Conta caixa, Tipo de pagamento, Data da baixa (formato dd/mm/aaaa estrito); acréscimo < 0 → "O acréscimo não pode ser negativo."; desconto < 0 → "O desconto não pode ser negativo."; desconto maior que o valor a quitar → "O desconto não pode ser maior que o valor a quitar."; cheque exige nº e banco ("Os campos Número do cheque e Banco são obrigatórios para pagamento em cheque.").
- **Fonte:** `app/control/financeiro/ModalQuitarParcela.php:208-468`.
- **Não validado (diferente do lote):** data futura e data anterior ao início da conta-caixa **não** são bloqueadas na quitação individual; conta-caixa inativa também não. Ver dúvida D-01.

**RN-FIN-031 — Quitar parcela (total): cálculo. (ordem exata)**
1. `base = round(valor_total, 2)` se `valor_total` não nulo/vazio, senão `round(valor, 2)`.
2. `aQuitar = round(saldo, 2)` se `saldo > 0` (houve pagamento parcial), senão `base`.
3. `movimentado = round(aQuitar + acréscimo − desconto, 2)` → vai para o extrato.
4. `novoValorTotal = round(base + acréscimo − desconto, 2)` → gravado em `lancamento.valor_total`.
5. Grava na parcela: `dt_pagamento`, `tipo_pagamento_id`, `acrescimo`, `desconto`, `valor_total = novoValorTotal`, `saldo = 0`, cheque (ou limpa).
6. `conta.total_conta = round(Σ valor_total (ou valor) das parcelas não canceladas, 2)`.
7. Se não resta parcela com `dt_pagamento IS NULL` → `conta.quitada = 'S'`.
8. Cria extrato: tipo RECEBER (entrada = movimentado) ou PAGAR (saída = movimentado); `data_lancamento = hoje`; `data_previsao_compensacao = dt_vencimento`; se compensado: `compensado='S'`, `data_compensacao = dt_pagamento`, ano/mes/ano_mes; `historico` = digitado.
9. Recalcula o saldo da conta-caixa (RN-FIN-040).
10. Conta a receber: gera repasses aos colaboradores sobre `movimentado` (módulo 07, `RepasseColaboradorService::gerarPorRecebimento(..., quitacao=true)`).
11. `lancamento.extrato_id = extrato.id`.
12. `conta.proximo_vencimento_lancamento` = vencimento da parcela de número `parcela+1`, se aberta (senão mantém).
- **Exemplo (teste):** parcela 100,00 com parcial de 30,00 (saldo 70,00); quitar com acréscimo 10,00 → extrato 80,00; `valor_total` 110,00; conta de 2×100 passa a `total_conta` 210,00 (`tests/levantamento/FluxoContaCaixaTest.php:67-83`). Parcela 100,00 com desconto 5,00 → extrato 95,00 (`:120-124`).
- **Fonte:** `ModalQuitarParcela.php:246-430`.
- **Defeitos:** passo 7 conta parcelas canceladas como abertas (critério só `dt_pagamento IS NULL`) → conta com parcela cancelada **nunca** fica quitada por esta tela (o lote usa o critério correto, RN-FIN-075); passo 12 só olha a parcela seguinte por número (não o menor vencimento aberto). Novo sistema: usar sempre "parcelas abertas = não pagas e não canceladas" e "próximo vencimento = MIN(dt_vencimento) das abertas".

**RN-FIN-032 — Rateio de acréscimo/desconto entre profissionais.**
- **Regra:** Só se acréscimo > 0 ou desconto > 0 e a parcela tem `lancamento_profissional`. Com 1 profissional, tudo para ele. Com 2+, o usuário escolhe: 'U' = tudo para um profissional da parcela ("Selecione o profissional que receberá o desconto ou acréscimo.", "O profissional selecionado não pertence a esta parcela."); 'T' = proporcional ao percentual (só profissionais com pct > 0; "Os profissionais desta parcela não possuem percentuais válidos para distribuição."). Sem escolha: "Informe como o desconto ou acréscimo deve ser distribuído entre os profissionais." Grava `lancamento_profissional_ajuste` (tipo 'A' acréscimo, 'D' desconto).
- **Cálculo (T):** `totalPct = Σ pct`; para cada um exceto o último: `round(ajuste × pct/totalPct, 2)`; o último recebe `round(ajuste − Σ anteriores, 2)`.
- **Exemplo:** desconto 10,00, pcts 50/30/20 → 5,00 / 3,00 / 2,00. Desconto 10,00 com 3 de 33,33/33,33/33,34 → 3,33 / 3,33 / 3,34.
- **Confirmação de profissional negativo:** se o ajuste deixar algum profissional com valor negativo, mostra pergunta; a confirmação usa token guardado na sessão ("A confirmação expirou. Tente realizar a quitação novamente.") (`ModalQuitarParcela.php:212-229, 274-296, 756-866`).
- **Fonte:** `ModalQuitarParcela.php:611-716`.

**RN-FIN-033 — Quitação parcial.**
- **Regra:** Obrigatórios Conta caixa, Valor, Tipo, Data. `valorPago = round(valor, 2)` > 0 ("O valor pago deve ser maior que zero."). `disponível = round(saldo,2)` se saldo > 0, senão `round(valor_total ou valor, 2)`. Compara em centavos: pago > disponível → "O valor pago não pode ser maior que o saldo disponível de R$ x."; pago = disponível → "Esse valor quita completamente a parcela. Utilize a opção Quitar parcela." `novoSaldo = (disponívelCent − pagoCent)/100`. Grava `saldo`, `tipo_pagamento_id`, cheque; **não** grava `dt_pagamento`. Conta: `quitada='N'`, `proximo_vencimento_lancamento = vencimento desta parcela`. Cada parcial gera uma linha de extrato (entrada ou saída = valorPago; o outro lado 0), com histórico `"<digitado> VALOR PAGO: R$ x. SALDO RESTANTE: R$ y."`, compensado se marcado (data de compensação = data da baixa). Recalcula saldo da conta-caixa. Conta a receber: repasses proporcionais (`gerarPorRecebimento(..., quitacao=false)`, módulo 07). A linha do extrato **não** é ligada em `lancamento.extrato_id`.
- **Exemplo (teste):** parcela 100,00, parcial 30,00 → saldo 70,00; conta-caixa: instantâneo 0, não compensado 30 (`FluxoContaCaixaTest.php:66-72`).
- **Fonte:** `app/control/financeiro/ModalQuitarParcelaParcial.php:141-316`.
- **Defeitos:** não trava a parcela (`FOR UPDATE`) nem recusa parcela cancelada (a quitação total faz as duas coisas); acréscimo/desconto não existem no parcial. Novo sistema: mesmas travas e validações da quitação total.

**RN-FIN-034 — Desquitar parcela.**
- **Regra:** Só parcela com `dt_pagamento`. Pergunta antes: "Desquitar a parcela N? O registro do pagamento de R$ x será apagado do extrato da conta-caixa **Nome** (já compensado) e o saldo dela será recalculado." + aviso de repasses quando for conta a receber do levantamento. Ao confirmar: (1) conta a receber: apaga os repasses gerados por essa quitação (recusa se algum já foi pago — módulo 07); conta a receber do levantamento: só desquita se a conta a pagar ao cliente não tiver pagamento (`exigirDesquitavel`); (2) `parciais = Σ (entrada+saída)` das outras linhas de extrato da parcela; (3) `base = round(valor_total − acréscimo + desconto, 2)`; (4) apaga os `lancamento_profissional_ajuste` da parcela; (5) parcela: `dt_pagamento` e ano/mes pagamento = NULL, `extrato_id` = NULL, acréscimo = desconto = 0, `valor_total = base`, `saldo = round(base − parciais, 2)` se parciais > 0, senão NULL; (6) desvincula e **apaga fisicamente** a linha do extrato da quitação (sem estorno) e recalcula a conta-caixa; (7) conta: `total_conta = round(Σ valor_total não canceladas, 2)`, `quitada='N'`, `proximo_vencimento = menor vencimento aberto`. Mensagem: "Lançamento desquitado com sucesso".
- **Exemplo (teste):** após quitar com acréscimo 10 (valor_total 110, extrato 80, parcial 30): desquitar → valor_total 100, acréscimo 0, saldo 70, só a linha parcial fica no extrato, conta 200 e 'N' (`FluxoContaCaixaTest.php:85-95`).
- **Fonte:** `app/control/financeiro/ContaFormView.php:763-881`; commit `10ac242`.
- **Observações:** desquitar funciona mesmo com extrato compensado (decisão registrada, `ContaFormView.php:883-887`); não há trava `FOR UPDATE`; parcela quitada **por lote** também pode ser desquitada individualmente (o lote deixa de ser desfazível, RN-FIN-074). Desquitar não apaga os pagamentos parciais (eles continuam no extrato).

**RN-FIN-035 — Excluir conta.**
- **Regra:** Recusa se alguma parcela tem linha no extrato (paga total ou parcialmente): "Esta conta tem parcela paga (total ou parcialmente). Desquite as parcelas pagas antes de excluir a conta." Recusa conta gerada pelo levantamento. Conta com contrato: as parcelas do contrato ligadas voltam a "em aberto" (`status_contrato_pagamento_id = NULL`, `saldo = NULL`). Apaga ajustes, divisões por parcela, parcelas, `conta_profissional` e a conta (exclusão física).
- **Fonte:** `ContaFormView.php:889-1001`; teste `FluxoContaCaixaTest.php:125-127`; commit `acc1acc` ("Conta, contrato e pagamento com financeiro gerado só saem depois de desfazer").

### 4.4 Saldo da conta-caixa

**RN-FIN-040 — Saldo é recalculado a partir do extrato (materializado).**
- **Regra:** O extrato é a fonte da verdade. Toda operação que cria, altera, compensa, descompensa ou apaga extrato chama `recalcular(contasCaixa...)` na mesma transação, depois de gravar. Ninguém soma/subtrai saldo "na mão".
- **Fórmula:**
  - `saldo_instantaneo = COALESCE(saldo_inicial,0) + Σ (COALESCE(entrada,0) − COALESCE(saida,0))` das linhas com `compensado = 'S'`;
  - `saldo_nao_compensado = Σ (COALESCE(entrada,0) − COALESCE(saida,0))` das linhas com `COALESCE(compensado,'N') <> 'S'`.
  - Os somatórios são calculados pelo PostgreSQL em `double`, convertidos com `sprintf('%.2f')` e gravados com `CAST(... AS numeric)` (arredonda para 2 casas antes de gravar).
- **Concorrência:** ids das contas-caixa deduplicados e ordenados (ordem fixa de travamento), `SELECT ... FOR UPDATE` em cada conta-caixa; exige transação aberta ("Recalculo de saldo da conta-caixa exige uma transação aberta."); conta-caixa inexistente → "Conta-caixa não encontrada.".
- **Exemplo (teste):** saldo_inicial 1.000; linhas compensadas +300,10 e −50,05; não compensada +80 → instantâneo 1.250,05, não compensado 80,00; compensando a de 80 → 1.330,05 e 0,00 (`tests/levantamento/ContaCaixaSaldoTest.php:35-48`). Sequência completa em `FluxoContaCaixaTest.php` (instantâneo/não compensado): início 0/0 → parcial 30 não comp. 0/30 → quitar 80 comp. 80/30 → desquitar 0/30 → quitar 70 comp. 70/30 → compensar parcial 100/0 → descompensar a quitação 30/70 → parcela 2 com desconto 5 comp. 125/70.
- **Conferência:** `ContaCaixaSaldoService::conferir()` devolve gravado × calculado por conta-caixa (somente leitura).
- **Fonte:** `app/service/ContaCaixaSaldoService.php:1-78`; commit `10ac242`.
- **Novo sistema:** manter o saldo derivado do extrato (pode ser calculado na hora com índice em `extrato(conta_caixa_id, compensado)` ou materializado com a mesma regra); somar em `numeric`.

**RN-FIN-041 — Data de compensação × início da conta-caixa e baixa.**
- **Regra:** Compensação não pode ser futura e deve ser **posterior** (`>`) à `dt_inicial` da conta-caixa e **igual ou posterior** (`>=`) à data da baixa da parcela. Mensagens: "A data da compensação não pode ser superior a data de hoje." / "A data da compensação deve ser mais recente que a data do inicio da conta caixa." / "A data da compensação deve ser mais recente que a data da baixa do lançamento." (`ModalCompensarExtrato.php:72-146`); no lote: "...não pode ser superior à data de hoje.", "...deve ser mais recente que o início da conta-caixa X.", "...deve ser igual ou posterior à baixa (dd/mm/aaaa) de "descrição"." (`LoteFinanceiroService.php:194-226`).
- **Divergência:** entrada/saída/transferência manuais usam `data_compensacao < dt_inicial` → permite **igual** ao início ("Informe uma data de compensação superior a data inicial da conta caixa.") (`ExtratoEntradaForm.php` onSave); quitação individual compensada não valida nada (RN-FIN-030). Ver dúvida D-01.

**RN-FIN-045 — Cadastro de conta-caixa.**
- **Regra:** Tipo Banco exige banco ("O campo Banco é obrigatório"), agência ("O campo Agencia é obrigatório") e conta ("O campo Conta é obrigatório"); tipo Dinheiro limpa esses campos. `ativo` vazio vira 'N'. Na criação `saldo_instantaneo = saldo_inicial`, `saldo_nao_compensado = 0`; depois sempre recalcula (alterar `saldo_inicial` atualiza o saldo instantâneo).
- **Fonte:** `app/control/financeiro/ContaCaixaForm.php` onSave.
- **Observação:** alterar `dt_inicial` depois não revalida compensações antigas; exclusão de conta-caixa com extrato é barrada só pela FK.

### 4.5 Extrato manual

**RN-FIN-050 — Editar/excluir extrato.**
- **Regra:** Só linhas de tipo Entrada, Saída ou Transferência e **não compensadas** podem ser editadas ou excluídas (`canEdit`/`canDelete`); vale também no servidor (commit `d682d3b`): "Este lançamento do extrato não pode ser alterado." / "...não pode ser excluído." Linhas de Receber/Pagar (baixas) só saem por Desquitar. Excluir uma transferência apaga também a linha vinculada e recalcula as duas contas-caixa.
- **Fonte:** `app/control/financeiro/ExtratoList.php:534-662`; teste `FluxoContaCaixaTest.php:149-163`.

**RN-FIN-051 — Entrada e Saída manual.**
- **Regra:** Tipo fixo 4 (Entrada) ou 5 (Saída); `data_lancamento = hoje` na criação; escritório e conta-caixa obrigatórios ("O campo Escritório é obrigatório.", "O campo Conta caixa é obrigatório."); na edição, conta-caixa e escritório não mudam; compensado vazio → 'N' e data de compensação vazia. Recalcula a conta-caixa.
- **Exemplo (teste):** entrada 50,00 não compensada → não compensado +50; editar para 60,00 → +60 (sem somar duas vezes); excluir → volta (`FluxoContaCaixaTest.php:138-151`).
- **Fonte:** `ExtratoEntradaForm.php` / `ExtratoSaidaForm.php` onSave.
- **Falta validar:** valor > 0 (só "obrigatório").

**RN-FIN-052 — Transferência entre contas-caixa.**
- **Regra:** Cria duas linhas tipo 3: origem com `saida_valor = V` e `transferencia_conta_caixa_id = destino`; destino (clone) com `entrada_valor = V`, `conta_caixa_id = destino`, `transferencia_conta_caixa_id = origem`; cada uma aponta a outra em `extrato_vinculado`. Ambas nascem com o mesmo compensado/data. Ao editar, atualiza na vinculada só entrada/saída (invertidas), histórico e categoria. Recalcula as duas contas-caixa.
- **Exemplo (teste):** transferência de 40,00 da conta A para B (B com saldo inicial 500): A não compensado −40; B não compensado +40 (`FluxoContaCaixaTest.php:154-158`).
- **Fonte:** `app/control/financeiro/ExtratoTransferenciaForm.php` onSave.
- **Defeitos:** não impede origem = destino; compensar/descompensar uma ponta não mexe na outra; editar a data de compensação não se propaga. Novo sistema: tratar a transferência como uma entidade com duas pernas sincronizadas.

**RN-FIN-053 — Compensar e descompensar no extrato.**
- **Regra:** Compensar (janela): todas as linhas marcadas devem estar não compensadas ("Selecione uma transação que não esteja compensada."), validações de data RN-FIN-041; grava `compensado='S'`, data, ano/mes/ano_mes, usuário; recalcula. Descompensar: só as marcadas compensadas; `compensado='N'`, data e ano/mes NULL; recalcula. Mensagens: "Marque as linhas que quer compensar.", "Todas as linhas marcadas já estão compensadas.", "Nenhuma das linhas marcadas está compensada.", "Compensação concluída", "Descompensação concluída".
- **Fonte:** `ModalCompensarExtrato.php:72-146`; `ExtratoSelecaoTrait.php:194-256`.

### 4.6 Lotes

**RN-FIN-070 — Visão de lote no extrato (uma linha por lote).**
- **Regra:** No banco o lote grava uma linha de extrato por parcela. Na tela do Extrato, as linhas de um mesmo `lote_pagamento_id` que passam pelos filtros aparecem como **uma linha**: a de menor id (representante), com `entrada = round(Σ,2)`, `saída = round(Σ,2)`, `quantidade`, situação `'N'` (nenhuma compensada), `'S'` (todas) ou `'P'` (parcial), `data_compensacao = max(datas)` só se todas compensadas, histórico `"LOTE Nº <id> - <complemento>"`. Linhas sem lote aparecem todas. O relatório PDF/Excel continua por linha.
- **Fonte:** `app/service/ExtratoLoteService.php:1-75`; commit `d239a36`; teste `ExtratoSelecaoTest.php:58-75, 139` e `ExtratoParametrosTest.php:100`.

**RN-FIN-071 — Quitar em lote.**
- **Regra:** Para cada conta selecionada, quita **a próxima parcela em aberto** (menor número de parcela não paga e não cancelada; `DISTINCT ON (conta_id) ORDER BY parcela, id`). Valor = `saldo` se > 0, senão `COALESCE(valor_total, valor)`. Validações (nesta ordem): nenhuma parcela aberta → "Nenhuma das contas selecionadas tem parcela em aberto."; conta de outra tela → "Selecione contas desta tela."; parcela com acréscimo ou desconto ≠ 0 → "A parcela N de "descrição" tem acréscimo ou desconto: quite essa conta individualmente."; data inválida → "Informe a data do pagamento."; data futura → "A data do pagamento não pode ser futura."; conta-caixa inexistente ou inativa → "Escolha a conta-caixa."; compensado com data ≤ início da conta-caixa → "A data deve ser mais recente que o início da conta-caixa X."; sem tipo → "Escolha o tipo de pagamento."; cheque → "Pagamento em cheque precisa do número de cada cheque: quite essas contas individualmente."; trava as parcelas e confere que continuam abertas ("Alguma parcela foi quitada enquanto isso. Atualize a lista.").
- **Efeitos:** cria `lote_pagamento` (acao 'quitar', `total = round(Σ valores, 2)`, `pessoa_id` só se todas as contas forem da mesma pessoa); para cada parcela: `dt_pagamento`, tipo, acréscimo = desconto = 0, cheque NULL, `saldo = 0`; extrato tipo Receber/Pagar com o valor, `data_lancamento = hoje`, previsão = vencimento, compensado se marcado (data = data do pagamento), histórico `"RECEBIMENTO|PAGAMENTO - <categoria> - <PESSOA> - REF. <DOCUMENTO> #<número> - PARCELA n/N. LOTE Nº <id>[ - complemento]"`, `lote_pagamento_id`; `lancamento.extrato_id`; reavalia a conta (RN-FIN-075); grava `lote_pagamento_item`; conta a receber gera repasses (módulo 07). Recalcula a conta-caixa.
- **Observação:** no lote **não** se atualiza `valor_total` (fica o valor original), diferente da quitação individual; não chama `recalcular total_conta`.
- **Fonte:** `app/service/LoteFinanceiroService.php:22-184`; teste `LoteFinanceiroTest.php:56-65`.

**RN-FIN-072 — Compensar em lote.**
- **Regra:** Compensa todas as linhas do extrato não compensadas das parcelas das contas selecionadas (incluindo pagamentos parciais). Validações: data inválida → "Informe a data da compensação."; futura → "A data da compensação não pode ser superior à data de hoje."; nada a compensar → "Nenhuma das contas selecionadas tem pagamento a compensar."; contas de tipos misturados ou de outra tela → "Selecione contas desta tela."; trava e confere ("Alguma linha foi compensada enquanto isso. Atualize a lista."); por linha, data > início da conta-caixa e ≥ data da baixa (RN-FIN-041; conta-caixa inativa é aceita aqui). Cria lote 'compensar' com `total = round(Σ (entrada+saída), 2)` e itens; recalcula todas as contas-caixa afetadas.
- **Fonte:** `LoteFinanceiroService.php:45-59, 188-251`.

**RN-FIN-073 — Desfazer o último lote (Ctrl+Z).**
- **Regra:** Disponível só para o **último lote não desfeito do próprio usuário naquela tela** (tipo de conta), até **30 minutos** depois da criação: `minutos_restantes = ceil((data_criacao + 1800 s − agora)/60)`; disponível se > 0. Contado no fuso do PHP (commit `5f78247`). Outro usuário ou outra tela não vê o lote (`LoteFinanceiroTest.php:69-70, 96`). Fora disso: "Só dá para desfazer a sua última ação em lote nesta tela, até 30 minutos depois dela."
- **Desfazer quitação:** para cada item confere que a parcela continua paga e ligada à mesma linha ("Uma das contas do lote foi desquitada ou alterada depois. O lote não pode ser desfeito.") e que o compensado não mudou ("Um pagamento do lote foi compensado depois. Descompense-o antes de desfazer o lote."); depois, por item: conta a receber estorna repasses (recusa se algum pago, módulo 07); parcela volta a aberta (`dt_pagamento`/ano/mes = NULL, `extrato_id` NULL); `saldo = round(item.valor,2)` se `item.valor < base` (havia parcial antes), senão NULL; apaga a linha do extrato; reavalia a conta.
- **Desfazer compensação:** confere que cada linha continua compensada na mesma data ("Uma das linhas do lote foi descompensada ou alterada depois. O lote não pode ser desfeito."); descompensa.
- Marca `desfeito_em` e `desfeito_user_id`; recalcula as contas-caixa.
- **Fonte:** `LoteFinanceiroService.php:253-357`; `docs/spec-financeiro-lote-extrato-contrato.md` §1.

**RN-FIN-074 — Depois do prazo, o lote vira contas comuns.**
- **Regra:** Passados 30 min, as contas do lote se comportam como qualquer outra: desquitadas uma a uma.
- **Fonte:** `docs/spec-financeiro-lote-extrato-contrato.md` §1.

**RN-FIN-075 — Reavaliar conta (usado no lote).**
- **Regra:** `proximo = MIN(dt_vencimento)` das parcelas sem pagamento e não canceladas; `quitada = proximo ? 'N' : 'S'`; se houver próximo, grava em `proximo_vencimento_lancamento` (se não houver, mantém o antigo).
- **Fonte:** `LoteFinanceiroService.php:362-371`. **Recomendação:** usar esta regra (e não a da RN-FIN-031) em todas as baixas do novo sistema.

### 4.7 Fluxo de caixa

**RN-FIN-080 — Fluxo de caixa analítico.**
- **Regra:** Ao abrir a tela, **apaga toda a tabela** `fluxo_caixa_analitico` e a regrava: `saldoInicial = Σ saldo_instantaneo` das contas-caixa ativas; insere (a) parcelas com `dt_vencimento > hoje`, `cancelado = 'N'`, sem pagamento: tipo 'L', dia = vencimento, número = "<tipo de documento> - <atendimento_id | contrato_id | numero_documento>", histórico "<pessoa> / <descrição>", entrada = `lancamento.valor` (receber) ou saída = `lancamento.valor` (pagar); (b) linhas do extrato com `data_previsao_compensacao > hoje` e sem data de compensação: tipo 'E', entrada/saída da linha. Depois, em ordem de `dia`, `saldo = saldo anterior + entrada − saída`.
- **Exemplo:** saldo das contas ativas 1.000,00; 20/12 receber 300,00; 22/12 pagar 500,00 → saldos 1.300,00 e 800,00.
- **Fonte:** `app/control/financeiro/FluxoCaixaAnaliticoSimpleList.php:537-614`.
- **Defeitos:** usa `valor` (não `saldo` nem `valor_total`) — parcela com parcial é projetada pelo valor cheio e o parcial não compensado com previsão futura entra de novo (contagem dupla); vencidos (≤ hoje) não entram; a tabela é global (dois usuários abrindo juntos se atrapalham); desempate da ordem só por id; `cancelado = 'N'` exclui parcelas com `cancelado` NULL. **Novo sistema:** calcular em consulta (sem tabela), base = `saldo > 0 ? saldo : valor_total`.

**RN-FIN-081 — Fluxo de caixa sintético.**
- **Regra:** Mesmo saldo inicial; dias = vencimentos das parcelas abertas futuras + previsões de extrato não compensado futuras (únicos); para cada dia: entrada = Σ valor das parcelas a receber abertas do dia + Σ entradas de extrato não compensado do dia; saída idem; `saldo = saldo anterior + entrada − saída`.
- **Fonte:** `FluxoCaixaSinteticoSimpleList.php:515-600`.
- **Defeitos (além dos de RN-FIN-080):** os dias **não são ordenados** (`array_unique` mantém a ordem de inserção: primeiro dias das parcelas, depois os dos extratos) — o saldo acumulado sai fora da ordem cronológica; a soma por dia **não exclui parcelas canceladas** nem vencimento ≤ hoje (a consulta do dia não filtra `cancelado`).

**RN-FIN-082 — Resumo do fluxo (`FluxoCaixaView`).**
- **Regra:** Vencidos: parcelas com `dt_vencimento ≤ hoje`, `cancelado='N'` e **sem nenhuma linha no extrato** somam `valor` em "A receber" ou "A pagar"; extratos com previsão ≤ hoje e não compensados somam `entrada` (se conta a receber ou tipo Entrada) ou `saída` (se a pagar ou tipo Saída). "Saldo" = A receber − A pagar. "Saldo de hoje" = Σ `saldo_instantaneo` das contas-caixa ativas.
- **Fonte:** `app/control/financeiro/FluxoCaixaView.php:90-136`.
- **Defeitos:** parcela vencida com pagamento parcial não entra (tem extrato) — o restante devido some; transferência não compensada é ignorada; extrato manual sem lançamento acessa `$extrato->lancamento->conta` (nulo).

### 4.8 Pontos de contato com levantamento/requisição (resumo; detalhes no módulo 07)

**RN-FIN-090 — Status "Quitado" automático da requisição.**
- **Regra:** Ao gravar uma conta a receber com requisição, reavalia o cliente da requisição: fica "Quitado" quando há pagamento lançado com depósito, o último não tem saldo remanescente (`possui_saldo <> 'S'`), todos têm financeiro gerado e todas as contas a receber desses financeiros estão quitadas (as a pagar não contam). Motivos, nessa ordem: "Nenhum pagamento lançado." / "Ainda há saldo remanescente a receber." / "Gere o financeiro de todos os pagamentos." / "Quite a conta a receber de todos os pagamentos.". Ao ficar Quitado guarda o status anterior (`status_antes_quitado_id`; se não havia, o status "Cadastrado"); se a condição deixa de valer volta ao anterior. Requisições que já estavam Quitado sem status anterior guardado não são mexidas. Escolher "Quitado" manualmente sem a condição: "O status Quitado ainda não pode ser escolhido: <motivo>". O status Quitado é achado pelo nome ('QUITADO'/'QUITADA').
- **Fonte:** `app/service/RequisicaoQuitacaoService.php:1-145`; `app/model/Conta.php:558-564`; migração `2026-10-19-pagamento-descontos-quitacao.sql`; commit `03aabd8`.

**RN-FIN-091 — Excluir pagamento da requisição.**
- **Regra:** Pagamento com financeiro gerado não é excluído: "Este pagamento tem financeiro gerado e não pode ser excluído. Desfaça o financeiro antes: botão "Ver financeiro" > "Desfazer financeiro" (...)". Sem financeiro: trava o pagamento, confere de novo ("O financeiro deste pagamento foi gerado de novo enquanto isso. Atualize a tela."), apaga e reavalia o status Quitado.
- **Fonte:** `app/service/PagamentoExclusaoService.php:1-81`; teste `tests/levantamento/PagamentoExclusaoSaldoTest.php:80-89`.

**RN-FIN-092 — Vencimento da conta de repasse.**
- **Regra:** Configuração `repasse_vencimento_tipo`: `ULTIMO_DIA_MES` (padrão) → último dia do mês do recebimento (`date('Y-m-t')`); `DIAS` → data do recebimento + N dias (`repasse_dias_vencimento`, ≥ 0).
- **Exemplo:** recebimento 10/02/2026 → 28/02/2026 (padrão); com DIAS=15 → 25/02/2026. Recebimento 31/01/2026 com DIAS=0 → 31/01/2026.
- **Fonte:** `app/model/FinanceiroConfiguracao.php:177-196`; migração `2026-10-20-conta-cliente-vencimento-repasse.sql`.

**RN-FIN-093 — Recebido sem repasse.**
- **Regra:** Parcela anterior à publicação recebida em parte antes da liberação guarda em `lancamento.recebido_sem_repasse` quanto entrou sem repasse; ao quitar, o repasse sai só sobre a proporção do restante: `fator = max(0, 1 − recebido_sem_repasse / valor)` (1 se não houver). Ex.: valor 1.000, recebido sem repasse 400 → fator 0,6.
- **Fonte:** `app/service/RepasseColaboradorService.php:425-432`; `app/service/RepasseParcelasAnterioresService.php:1-16`; migração `2026-11-06-lancamento-recebido-sem-repasse.sql`; commit `4cbf310`. Ver módulo 07.

### 4.9 Configurações

**RN-FIN-100 — Configuração do financeiro (registro único id = 1).**
- **Regra:** "% custo de NF padrão": só dígitos com vírgula/ponto ("% custo de NF padrão inválido: 'x'. Use apenas números com vírgula ou ponto (ex.: 16 ou 15,5)."), 0 a 100 ("O % custo de NF padrão deve estar entre 0 e 100."); se a configuração não existir, padrão 16 (`FinanceiroConfiguracao::pctNfPadrao`). Vencimento do repasse: DIAS ou ULTIMO_DIA_MES; dias 0..999 ("Vencimento do repasse: informe o número de dias (0 a 999)."; vazio com último dia do mês vira 0). Categoria e tipo de documento das contas de repasse (gravados como inteiro; 0 = não configurado).
- **Fonte:** `app/control/configuracoes/FinanceiroConfiguracaoForm.php` onSave; `app/model/FinanceiroConfiguracao.php:136-186`; migração `2026-10-14-financeiro-configuracao.sql`.

### 4.10 Filtros (comportamento comum)

**RN-FIN-110 — Filtros por requisição nas contas.**
- **Regra:** Requisição (id exato); cliente da requisição e entidade devedora (contas a receber ou a pagar das fichas de levantamento cujo cliente da requisição casa); processo: se o texto tem dígitos, compara só os dígitos com `numero_cnj_numero`/`numero_outro` sem pontuação (LIKE %dígitos%); sem dígitos, ILIKE no texto; casa a conta pela requisição do processo **ou** pelo `processo_id` da própria conta.
- **Fonte:** `app/service/ContaRequisicaoFiltro.php:1-78`; commit `253e6cb`.

**RN-FIN-111 — Parâmetros do extrato.**
- **Regra:** Normalização: listas de ids inteiros > 0 únicos; datas dd/mm/aaaa ou aaaa-mm-dd; valores "R$ 1.234,56" → 1234.56 (`round 2`); situação 'S'/'N'/''; tipo de período 'compensacao' (padrão), 'lancamento', 'previsao' → colunas `data_compensacao`, `data_lancamento`, `data_previsao_compensacao`. "A data inicial não pode ser maior que a final." Filtros: conta-caixa IN; situação; período na coluna escolhida (inclusive); tipos IN; histórico ILIKE %texto%; entrada = valor; saída = valor; pessoa (parcelas de contas da pessoa); processo = o processo e todos os descendentes (`processo_vinculo` principal → incidente, recursivo); casa contas com aquele `processo_id` **ou**, se a conta não tem processo, com contrato vinculado ao processo (`contrato_processo`). Guardados na sessão (`ExtratoList_parametros`); badge com quantidade de parâmetros ativos; "x" tira um (período tira as duas datas).
- **Fonte:** `app/service/ExtratoParametrosService.php:1-190`; teste `ExtratoParametrosTest.php:61-103`.
- **Nota:** pessoa/processo só filtram linhas ligadas a parcelas; entradas/saídas manuais nunca aparecem com esses filtros.

**RN-FIN-112 — Filtros que se somam.**
- **Regra:** Cortina, cabeçalho e botões rápidos se somam: cada busca parte dos filtros guardados na sessão (`<Classe>_filter_data`) e só troca os campos do formulário que disparou (campos esvaziados deixam de filtrar). Botão rápido é liga/desliga. "Aba fechada e aberta de novo" limpa a sessão da tela (`curciol_limpar_filtros=1`). Busca de texto sem diferença de maiúsculas e acentos dos dois lados.
- **Fonte:** `app/service/FiltroLista.php:1-212`; commits `b9866e0`, `7828ebc`, `1cb09b3`.
- **`FiltroMultiplo`:** componente de seleção múltipla (lista fixa ou busca no servidor a partir de 3 letras, "Todas", itens marcados empilhados com "x", envia `nome[]`) — usado na agenda (módulo 02), não nas telas financeiras (`app/service/FiltroMultiplo.php:1-14`).

### 4.11 Administrador (`ContaAdmin`) — não financeiro

**RN-FIN-120 — Conta de usuário Admin só alterada por Admin.**
- **Regra:** Usuário que não está no grupo Admin (id 1) não pode personificar, editar, excluir, ativar/desativar ou clonar um usuário do grupo Admin, nem colocar alguém no grupo Admin: "Somente um administrador pode alterar uma conta de administrador". Quem não é Admin continua gerenciando os demais.
- **Fonte:** `app/service/ContaAdmin.php:1-55`; usado em `app/control/admin/SystemUserForm.php`, `SystemUserList.php`, `app/control/configuracoes/EscritorioForm.php`; commit `ab7b8ca`; teste `tests/seguranca/ContaAdminTest.php`. Ver módulo 11/13.

---

## 5. Fluxos de trabalho e máquinas de estado

### 5.1 Parcela (`lancamento`)
```mermaid
stateDiagram-v2
    [*] --> Aberta: criar conta / gerar parcelas
    Aberta --> AbertaComParcial: quitar parcial (saldo>0, extrato +1)
    AbertaComParcial --> AbertaComParcial: novo parcial
    Aberta --> Quitada: quitar total / lote
    AbertaComParcial --> Quitada: quitar total (movimenta só o saldo)
    Quitada --> Aberta: desquitar sem parciais / desfazer lote
    Quitada --> AbertaComParcial: desquitar com parciais (saldo = base - parciais)
    Aberta --> Cancelada: cancelar parcelas
    AbertaComParcial --> Cancelada: cancelar parcelas (parcial fica no extrato)
    Aberta --> [*]: apagada ao salvar/editar parcelas
```
Estados derivados: Aberta = `dt_pagamento NULL` e `cancelado<>'S'` e sem extrato; Com parcial = aberta com extrato (`temRecebimentoParcial`); Quitada = `dt_pagamento` preenchido; Cancelada = `cancelado='S'` (terminal).

### 5.2 Conta
`quitada`: 'N' → 'S' quando não sobra parcela aberta (critério difere por tela, RN-FIN-031 × RN-FIN-075); 'S' → 'N' ao desquitar/desfazer. Excluir só sem nenhum extrato.

### 5.3 Linha do extrato
Não compensada → Compensada (compensar individual, lote ou já na baixa) → Não compensada (descompensar ou desfazer lote de compensação). Baixas (tipo 1/2) são apagadas por desquitar/desfazer lote; manuais (3/4/5) apagadas por Excluir só se não compensadas.

### 5.4 Lote
Criado (`desfeito_em NULL`) → Desfeito (dentro de 30 min, último do usuário, nada alterado) ou "expirado" (implícito, sem coluna).

### 5.5 Efeitos colaterais por ação
| Ação | Extrato | Saldo conta-caixa | Repasses (07) | Requisição (07) |
|---|---|---|---|---|
| Quitar total | +1 linha | recalcula | gera (receber) | reavalia Quitado (receber com requisição) |
| Quitar parcial | +1 linha | recalcula | gera proporcional | reavalia |
| Desquitar | −1 linha | recalcula | estorna (recusa se pago) | reavalia |
| Lote quitar / desfazer | +N / −N | recalcula | gera / estorna | reavalia (via store da conta) |
| Compensar/descompensar | altera | recalcula | — | — |
| Excluir conta | — (recusa se tem) | — | — | parcelas do contrato voltam a abertas (05) |

---

## 6. Integrações e processos automáticos
- Sem APIs externas, webhooks ou cron neste módulo.
- Arquivos gerados: relatório do extrato em PDF (Dompdf, A4 paisagem, `tmp/extrato_<uniqid>.pdf`, download "Extrato_AAAAMMDD.pdf") e Excel (`TTableWriterXLS`, `tmp/extrato_<uniqid>.xls`) (`app/service/ExtratoRelatorioService.php:99-202`). Arquivos ficam em `tmp/` sem limpeza.
- Automatismos internos: recálculo de saldo em toda gravação de extrato; status Quitado da requisição no `onAfterStore` da conta; repasses gerados no recebimento.
- Migrações SQL de permissões (criam `system_program` e copiam grupos das telas de origem): `2026-10-14-financeiro-configuracao.sql`, `2026-10-16-financeiro-lote-contrato.sql` (também remove a tela `RepasseColaboradorPagarForm`), `2026-10-23-lote-extrato-view.sql`.

---

## 7. Permissões, visibilidade e multi-escritório
- Acesso por tela (`system_group_program`/`system_user_program`). Janelas novas herdam os grupos das telas de origem: `LoteQuitarForm`/`LoteCompensarForm` ← `ContaPagarList`/`ContaReceberList`; `ExtratoParametrosForm`/`LoteExtratoView` ← `ExtratoList`; configuração e cadastros do levantamento ← `ContaCaixaList` (migrações citadas).
- Não há distinção de perfil dentro das telas (qualquer um que abre Contas pode quitar, desquitar, excluir, compensar). Únicas restrições de usuário: o desfazer do lote é só do próprio usuário (RN-FIN-073); financeiro do agendamento é só do grupo Financeiro (módulo 02, commit `78aed47`).
- Multi-escritório: listas de contas filtram por escritórios da unidade do usuário (`ContaReceberList.php:209`); formulários sugerem o escritório da unidade (`ContaForm.php:2147`). **Extrato, conta-caixa, fluxo de caixa e dashboards não filtram por escritório** (somam tudo). Contas-caixa não têm `escritorio_id`.
- `ContaAdmin`: ver RN-FIN-120.

---

## 8. Relatórios, exportações e documentos gerados
- **Relatório do Extrato (PDF/Excel)** (`ExtratoRelatorioService`): uma seção por conta-caixa (ordenadas por nome; contas pedidas sem movimento também aparecem): cabeçalho (tipo, data inicial, agência/conta/banco), saldo anterior, movimentações (data da coluna escolhida, compensação se a coluna for outra — "não comp." se vazia —, tipo, histórico, entrada, saída; não compensadas em cor diferente), subtotal (entradas, saídas, movimentação = entradas − saídas), saldo posterior; total geral se mais de uma conta. Limite 20.000 linhas ("O relatório mostra as primeiras 20.000 movimentações. Refine os filtros."). **Saldos (só compensados, conta inteira):** com período pela compensação: anterior = saldo_inicial + Σ compensados com `data_compensacao < data_de` (ou saldo_inicial sem data_de); posterior = saldo_inicial + Σ compensados com `data_compensacao <= data_ate` (ou hoje); sem período por compensação: só "Saldo compensado atual" = saldo_inicial + Σ compensados. Nota quando há filtros de situação/tipo/histórico/valor/pessoa/processo: as movimentações são só as filtradas, os saldos são da conta inteira. Valores "R$ 1.234,56". Teste: `ExtratoParametrosTest.php:105-117`.
- **ContaCaixaList:** exportação CSV, XLS, PDF, XML da lista.
- **Dashboards (BIndicator/BChart):**
  - `DashboardContasReceberGeral`/`PagarGeral`: indicadores Vencidas (`dt_vencimento < hoje`, sem pagamento), A vencer (`>= hoje`, sem pagamento), Todas (sem pagamento), por categoria, movimentação por mês — somando `lancamento.valor` (`DashboardContasReceberGeral.php:30-64, 96-287`). **Não excluem canceladas e usam `valor` cheio (ignoram parciais).**
  - `DashboardExtratoRecebidas`/`Pagas`: compensado, a receber (não compensado), total, por categoria, movimentação, somando `extrato.entrada_valor` (ou saída) com filtros de data de compensação/lançamento (`DashboardExtratoRecebidas.php:38-386`).
  - `DashboardContasCaixa`: Σ `saldo_instantaneo` e `saldo_nao_compensado` por tipo (Banco, Dinheiro) e geral, com gráficos.

---

## 9. Casos de borda e comportamentos não óbvios
1. O extrato da quitação recebe só o que faltava (saldo) ± ajustes, mas `valor_total` da parcela guarda o valor cheio ± ajustes: com parcial 30 de 100 e acréscimo 10, extrato 80 e valor_total 110 (`FluxoContaCaixaTest.php:75-83`).
2. `total_conta` muda ao quitar com acréscimo/desconto (vira a soma dos `valor_total`) e volta ao desquitar.
3. Desquitar uma quitação compensada é permitido e altera o saldo instantâneo (`ContaFormView.php:883-887`).
4. Parcela paga por lote tem `valor_total` = valor original (o lote não grava ajustes) e não aceita acréscimo/desconto.
5. Lote com várias pessoas fica com `pessoa_id` NULL.
6. Uma linha de lote no extrato pode mostrar situação "Parcial" quando só parte das linhas foi compensada (`ExtratoSelecaoTest.php:139`).
7. `conta.quitada` aceita 'T' nas consultas de vencimento (`ContaListaColunas.php:13`), mas nenhum código grava 'T' — legado.
8. Quitação parcial liga a linha ao lançamento, mas não em `lancamento.extrato_id`; o desquitar identifica a quitação pelo `extrato_id` e preserva as parciais.
9. Salvar a conta com recebimento parcial não apaga nem refaz a parcela (commit `c270e3d`).
10. Conta gerada pelo levantamento não pode ser editada, ter parcelas geradas/canceladas/editadas nem ser excluída (commits `2101992`, `26acc75`).
11. "Vencidas" nas listas de contas (`ContaReceberList.php:1211`): `id IN (SELECT conta_id FROM lancamento WHERE dt_vencimento < hoje AND quitada = 'N')` — `quitada` não existe em `lancamento` e o PostgreSQL resolve para `conta.quitada` da consulta externa. Resultado: conta não quitada com **qualquer** parcela vencida, inclusive paga ou cancelada (ex.: parcela 1 paga vencida e parcela 2 a vencer → aparece em "Vencidas" e em "À vencer"). Novo sistema: parcela aberta e não cancelada com vencimento < hoje.
12. Data de criação do lote gravada pelo PHP (fuso local) porque o banco está em UTC (commit `5f78247`).
13. `FluxoCaixaAnalitico` e `FluxoCaixaSintetico` são tabelas físicas apagadas e reescritas a cada abertura.
14. Testes de `tests/levantamento` estão parcialmente desatualizados (nome de pessoa e regra de desquitar antes de desfazer) — falso alarme, não bug (`docs/revisao-2026-11-06/relatorio-FIN.md` §6).
15. Commit `76da51f`: quitação aceita valor total zerado (desconto = valor) — `movimentado = 0` é válido (só < 0 é recusado).
16. Gravações simultâneas podem falhar pelo log de SQL com id por `max` (fora deste módulo, `relatorio-FIN.md` D1).

---

## 10. Vulnerabilidades e riscos de segurança
| Severidade | Descrição | Arquivo:linha | Recomendação |
|---|---|---|---|
| Alta | Nenhuma autorização por ação: quem abre Contas/Extrato pode quitar, desquitar (inclusive compensados), excluir contas e lançamentos, sem trilha de aprovação. `conta` não tem log de alterações (só `lancamento`/`extrato`). | `ContaFormView.php:763, 889`; `ExtratoList.php:588`; `Conta.php` (sem `SystemChangeLogTrait`) | Permissões por ação (quitar, desquitar, excluir, compensar); auditoria completa de conta, parcela e extrato; exclusões lógicas. |
| Alta | Dinheiro em `double precision` e cálculos em float PHP/JS; última parcela calculada sem `round`. | `schema:conta/lancamento/extrato/conta_caixa`; `ContaForm.php:1436` | `numeric(14,2)` + aritmética decimal/centavos. |
| Média | Corrida na quitação parcial e no desquitar (sem `FOR UPDATE`): dois parciais simultâneos podem pagar mais que o saldo. | `ModalQuitarParcelaParcial.php:141-200`; `ContaFormView.php:763` | Travar a parcela em todas as baixas; checagem otimista por versão. |
| Média | Numeração de documento sem trava (duplicidade) e com bug de variável. | `ContaForm.php:1259-1297`; `ContaPagarForm.php:781-843` | Sequência no banco + restrição única (tipo, número). |
| Média | `ContaPagarForm::onSave` aceita do POST campos de origem (pessoa, tipo de documento, número, contrato...) ao editar. | `ContaPagarForm.php:1134-1148` | Lista branca de campos editáveis no servidor. |
| Média | Validação da soma das parcelas editadas depende do campo "diferença" enviado pelo navegador. | `ModalEditarParcelasAberto.php:161-163` | Calcular no servidor. |
| Média | Extrato, conta-caixa, fluxo e dashboards sem filtro por escritório (vazamento entre escritórios se houver mais de um). | `ExtratoList.php:919-1007`; `FluxoCaixaView.php:131` | Escopo por escritório em todas as consultas. |
| Baixa | SQL montado por concatenação com valores já convertidos (`(int)`, `SqlSeguro`), ex.: listas de ids, `quitada`, `escritorio_id`. Hoje seguros, mas frágeis. | `LoteFinanceiroService.php:33, 56, 199`; `ContaReceberList.php:1122, 1164-1216`; `ExtratoParametrosService.php:458, 563-586` | Consultas parametrizadas sempre. |
| Baixa | Relatórios gravados em `tmp/` com nome previsível por `uniqid` e sem limpeza. | `ExtratoRelatorioService.php:153, 199` | Gerar em memória/stream ou armazenamento com expiração e controle de acesso. |
| Baixa | `onSalvarVencimento`, cancelar e editar parcelas sem rollback consistente (transação pode ficar aberta no erro). | `ModalCancelarParcelas.php:86-89`; `ModalEditarParcelasAberto.php:288-292` | Transação por requisição com rollback garantido. |

---

## 11. Performance e melhorias sugeridas
- **Índices ausentes:** `lancamento(conta_id)`, `lancamento(dt_vencimento) WHERE dt_pagamento IS NULL`, `extrato(conta_caixa_id, compensado)`, `extrato(lancamento_id)`, `extrato(data_compensacao)`, `conta(tipo_conta_id, quitada, proximo_vencimento_lancamento)`, `conta_profissional(conta_id)`, `lancamento_profissional(lancamento_id)` (schema só tem os listados em §2).
- **Recálculo de saldo** faz `SUM` sobre todo o extrato da conta-caixa a cada operação; com índice é aceitável; alternativa: calcular na leitura.
- **N+1:** `ContaListaColunas::origem/vencimento` abrem transação e consultam por linha da grade; `FluxoCaixa*` carregam todos os lançamentos e acessam `->conta->pessoa` por linha; `FluxoCaixaSintetico` consulta parcelas e extratos uma vez **por dia**; `FluxoCaixaView` consulta o extrato por parcela vencida; `contaEstaQuitada`/`existeLancamentoCancelado` carregam todas as parcelas várias vezes no mesmo save.
- **Regras duplicadas** (devem virar um serviço único no novo sistema): `ContaForm` × `ContaPagarForm` (≈90% iguais); critério de "conta quitada" e "próximo vencimento" implementado de 4 formas (RN-FIN-008, 031, 075, `onSalvarVencimento`); parser de moeda em 4 versões; validação de data de compensação com `<` e `<=` em lugares diferentes.
- **Reescrita das parcelas** apaga e recria registros a cada salvar (ids mudam, perde vínculos — já houve perda de ligação com o contrato, `RepasseParcelasAnterioresService.php:15`).
- **UX:** desfazer lote só por 30 min e só o último; fluxo de caixa sem filtro de período/conta-caixa; dashboards ignoram parciais e cancelamentos.

---

## 12. Dúvidas abertas para o negócio

**D-01 — Validações de data na quitação individual.**
Contexto: o lote recusa data de pagamento futura, conta-caixa inativa e compensação na data inicial da conta-caixa ou antes; a quitação individual (total e parcial) não valida nada disso; os lançamentos manuais aceitam compensação **no mesmo dia** do início da conta-caixa, o lote e a janela de compensar exigem dia posterior. Opções: (a) aplicar as regras do lote em todas as baixas; (b) manter permissivo. Muda: validações e mensagens de todas as telas de baixa e se pagamentos retroativos/futuros são possíveis.

**D-02 — Quando a conta fica "quitada" se há parcela cancelada.**
Contexto: a quitação individual ignora o cancelamento (conta com parcela cancelada nunca fica quitada); o lote considera só parcelas não canceladas. Opções: cancelada não conta (como o lote) ou cancelada impede quitar a conta. Muda: status, listas "Em aberto/Vencidas" e o status Quitado da requisição.

**D-03 — Cancelar parcela que já recebeu parte.**
Contexto: hoje "Cancelar parcelas" cancela também a parcela com pagamento parcial; o dinheiro parcial continua no extrato e no saldo, e a parcela some dos totais. Opções: bloquear; cancelar só o saldo restante; exigir desquitar o parcial. Muda: regra de cancelamento e conciliação.

**D-04 — "Repetir até o final do ano" cria contas separadas.**
Contexto: cria 12−M contas independentes com o mesmo número de documento e, na conta a receber, sem profissionais. Opções: manter contas separadas (corrigindo número/profissionais/vencimento próprio) ou substituir por conta Recorrente (parcelas). Muda: modelo de dados e repasses dessas contas.

**D-05 — Lançamentos do extrato e fluxo de caixa por escritório.**
Contexto: contas são filtradas por escritório da unidade do usuário; extrato, contas-caixa, fluxo e dashboards somam tudo, e conta-caixa não tem escritório. Opções: conta-caixa por escritório; tudo global. Muda: modelo (`conta_caixa.escritorio_id`) e todos os filtros.

**D-06 — Base do fluxo de caixa e dos dashboards.**
Contexto: usam `lancamento.valor` (valor original), ignorando o que já foi recebido em parte e ajustes; o sintético inclui canceladas e não ordena os dias; vencidos ficam fora das listas. Opções: projetar pelo saldo devido (`saldo` ou `valor_total`) e incluir vencidos numa linha "atrasados". Muda: números exibidos ao usuário (os atuais divergem).

**D-07 — Quem pode desquitar, excluir e descompensar.**
Contexto: qualquer usuário com acesso à tela pode desquitar (inclusive movimentos já compensados/conciliados) e excluir. Opções: restringir a um perfil (ex.: Financeiro/Admin) ou exigir motivo. Muda: modelo de permissões e auditoria.

---

## 13. Inventário de arquivos analisados
**Controls (financeiro):** `ContaForm.php`, `ContaPagarForm.php`, `ContaFormView.php`, `ContaReceberList.php` (partes), `ContaPagarList.php` (partes), `ContaLoteListTrait.php` (via testes), `ModalQuitarParcela.php`, `ModalQuitarParcelaParcial.php`, `ModalCancelarParcelas.php`, `ModalEditarParcelasAberto.php`, `ModalCompensarExtrato.php`, `ExtratoList.php` (partes), `ExtratoSelecaoTrait.php`, `ExtratoEntradaForm.php`, `ExtratoTransferenciaForm.php`, `ExtratoSaidaForm.php` (validações), `LoteQuitarForm.php`, `LoteCompensarForm.php`, `ContaCaixaForm.php`, `ContaCaixaList.php` (métodos), `FluxoCaixaView.php`, `FluxoCaixaAnaliticoSimpleList.php`, `FluxoCaixaSinteticoSimpleList.php`; listados sem leitura detalhada: `BancoForm/List`, `ContaCaixaFormView`, `ExtratoFormView`, `ExtratoParametrosForm`, `ExtratoVerAction`, `LoteExtratoView`, `ModalFiltroExtrato`, `ModalSelecionarContaCaixa`.
**Dashboards:** `DashboardContasReceberGeral.php`, `DashboardExtratoRecebidas.php`, `DashboardContasCaixa.php` (indicadores); `DashboardContasPagarGeral.php`, `DashboardExtratoPagas.php` (espelhos).
**Configurações:** `FinanceiroConfiguracaoForm.php`; demais CRUDs só listados.
**Models:** `Conta`, `Lancamento`, `Extrato`, `ContaCaixa`, `TipoConta`, `TipoContaCaixa`, `CategoriaConta`, `Banco`, `TipoPagamento`, `TipoDocumentoFinanceiro`, `TipoDocFinanceiroPadrao`, `TipoExtrato`, `BeneficiarioCredito`, `FluxoCaixaAnalitico`, `FluxoCaixaSintetico`, `LotePagamento`, `LotePagamentoItem`, `FinanceiroConfiguracao`.
**Services:** `ContaCaixaSaldoService`, `ExtratoLoteService`, `ExtratoParametrosService`, `ExtratoRelatorioService`, `LoteFinanceiroService`, `PagamentoExclusaoService`, `RequisicaoQuitacaoService`, `ContaAdmin`, `ContaListaColunas`, `ContaRequisicaoFiltro`, `FiltroLista`, `FiltroMultiplo`; trechos de `RepasseColaboradorService`, `RepasseParcelasAnterioresService`, `ContratoFinanceiroService`.
**Testes:** `tests/levantamento/ContaCaixaSaldoTest.php`, `FluxoContaCaixaTest.php`, `LoteFinanceiroTest.php`, `ExtratoSelecaoTest.php`, `ExtratoParametrosTest.php`, `PagamentoExclusaoSaldoTest.php` (asserções).
**Docs:** `docs/spec-financeiro-lote-extrato-contrato.md`, `docs/revisao-2026-11-06/relatorio-FIN.md`, `docs/analise-financeiro-levantamentos.md`.
**Migrações:** `2026-10-14-financeiro-configuracao.sql`, `2026-10-16-financeiro-lote-contrato.sql`, `2026-10-19-pagamento-descontos-quitacao.sql`, `2026-10-20-conta-cliente-vencimento-repasse.sql`, `2026-10-23-lote-extrato-view.sql`, `2026-11-06-lancamento-recebido-sem-repasse.sql`; `2026-10-23-parcelas-anteriores-sem-repasse.sql` (grep).
**Esquema:** `E:\Projetos\Curciol Node\docs\banco\curciol-schema.sql` (DDL, FKs e índices das tabelas do módulo).
**Git:** `git log` dos services/models/controls do módulo (commits citados).
