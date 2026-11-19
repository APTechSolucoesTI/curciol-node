# Módulo: 07 — Financeiro de levantamentos, parcerias e repasses a colaboradores

> Fonte: `E:\Projetos\Curciol` (branch main = produção, commit cb1ef83). Toda afirmação cita a fonte como `caminho/arquivo.php:linha` ou `commit <hash>`.
> Nunca copie senhas, tokens, chaves ou dados pessoais reais para este documento. Nomes de colaboradores/parceiros aparecem só pelos **apelidos** usados na planilha do escritório (Curciol, JAC, KCUR, DANI, IVAN, JUAN, KBÇA, CAMPOS, ALLIANCE, ESTRUTURA). Os nomes completos estão em `app/service/RepasseColaboradorService.php:26-31` e nas migrações; o novo sistema **não** deve fixar nomes no código (ver §9 e §11).
> Esquema conferido contra `E:\Projetos\Curciol Node\docs\banco\curciol-schema.sql` (produção, só estrutura).

---

## 1. Visão geral

### 1.1 Propósito
Quando um processo judicial tem um **pagamento depositado** (RPV ou precatório — a "Etapa 3" da requisição de pagamento, tabela `requisicao_pagamento_etapa3`, ver módulo 04-processos-publicacoes-prazos) e o escritório **levanta** (saca, via alvará/MLE — Mandado de Levantamento Eletrônico) esse dinheiro, o sistema:

1. calcula quanto do valor levantado (**Y**) é do **cliente** (**Z**) e quanto é **honorário** do escritório (**AA**), desconta o **custo de nota fiscal** (**AC**) e chega aos **honorários líquidos** (**AD**);
2. divide **AD** entre os participantes de uma **parceria** (fixa ou por tempo);
3. gera de uma vez (transação única): **conta a receber** do devedor, já **quitada** (com extrato na conta-caixa), com a divisão por colaborador gravada na parcela; **conta a pagar ao cliente** (Z), em aberto; **contas a pagar a cada colaborador** (repasse), exceto à pessoa do próprio escritório; e uma **ficha** (`levantamento_financeiro`) com toda a memória de cálculo;
4. emite a **prestação de contas ao cliente** (carta em PDF e Word);
5. permite **desfazer** (só depois de desquitar o recebimento e se nada a jusante foi pago).

Também faz parte do módulo o mecanismo genérico de **repasse a colaboradores**: *qualquer* recebimento numa conta a receber cuja parcela tenha colaboradores (`lancamento_profissional`) — levantamento, contrato, agendamento ou conta manual — gera uma conta a pagar por colaborador (`repasse_colaborador`). E a regra das **parcelas anteriores à publicação** (sem repasse até a liberação de 06/11/2026).

**O que é um levantamento** (confirmado no código): é o **valor efetivamente recebido** pelo escritório a partir de um pagamento judicial (Etapa 3) já depositado; o valor (Y) e a data (X) são informados pelo usuário no momento de gerar (`LevantamentoFinanceiroForm.php:266-267`: "valor levantado = o que foi efetivamente recebido (maior ou menor que o MLE): o usuário informa"). Há **um financeiro por pagamento (Etapa 3)** — índice único `uk_levantamento_financeiro_etapa3` (`2026-10-13-levantamento-financeiro.sql:56`). Cada ciclo de pagamento de cada cliente da requisição gera o seu.

### 1.2 Atores
- **Financeiro** (quem tem permissão no programa `LevantamentoFinanceiroForm`): gera e desfaz o financeiro do levantamento (`LevantamentoFinanceiroForm.php:839-843`, commit 397f436 "grupo Financeiro, 23/10/2026").
- **Quem acessa a requisição** (grupos de `RequisicaoPagamentoListagemHeaderList` ∪ `ContaFormView`): vê "Ver financeiro" (consulta) e baixa a prestação de contas (`2026-10-13-levantamento-financeiro.sql:147-165`).
- **Grupos de "Parceiros"** (`ParceirosHeaderList`): cadastros de parcerias e beneficiários.
- **Grupos de Contas a pagar** (`ContaPagarList`): tela Repasses a colaboradores (`2026-10-15-repasse-colaborador.sql:60-72`).

### 1.3 Menus e telas
| Menu (`menu.xml`) | Classe | Tipo |
|---|---|---|
| Financeiro › Repasses a colaboradores (`menu.xml:133-136`) | `RepasseColaboradorList` | lista só de consulta + relatório |
| Configurações › Beneficiários do crédito (`menu.xml:408-411`) | `BeneficiarioCreditoList/Form` | cadastro (fora do escopo detalhado; regras em §2.1) |
| Configurações › Parcerias de levantamento (`menu.xml:412-415`) | `ParceriaLevantamentoList/Form` | cadastro mestre-detalhe |
| Configurações › Configuração do financeiro | `FinanceiroConfiguracaoForm` (módulo 06) | % NF padrão, vencimento/categoria/documento do repasse |
| (sem menu) botão "Gerar financeiro"/"Ver financeiro" no histórico de pagamentos da requisição (janela, aba e detalhe) | `LevantamentoFinanceiroForm` (TWindow), `LevantamentoFinanceiroView` (TWindow) | formulário com prévia / ficha |
| (sem menu) ação "Prestação de contas" na lista de contas a receber (`ContaReceberList.php:573`) e no detalhe da conta (`ContaFormView.php:440`) | `LevantamentoFinanceiroView::onPrestacaoPdf/Word` | download |
| Parceria de repasse no agendamento | `AgendamentoParceriaCampo` (usado por telas do módulo 02) | campo + prévia JS |

---

## 2. Entidades e dados

Convenções: valores monetários novos em `NUMERIC(14,2)`; percentuais e frações `NUMERIC(12,8)`. **Atenção:** tabelas antigas do financeiro usam `double precision` (ver `lancamento_profissional`, `contrato_repasse`) — no novo sistema use `NUMERIC` em todas.

### 2.1 `beneficiario_credito` (model `BeneficiarioCredito`)
| Campo | Tipo | Obrig. | Default | Significado |
|---|---|---|---|---|
| id | serial | PK | | |
| nome | varchar(120) UNIQUE | S | | |
| regra | varchar(30) CHECK IN (`CLIENTE_E_HONORARIOS`,`SOMENTE_HONORARIOS`,`SOMENTE_CLIENTE`) | S | | regra de cálculo de U (§4 RN-LEV-003) |
| ativo | char(1) | S | 'S' | só ativos aparecem no formulário |
| data_criacao, criacao_user_id, data_modificacao, modificacao_user_id | | N | | auditoria |

Carga inicial (`2026-10-13-levantamento-financeiro.sql:69-74`): "Cliente + Honorários Contratuais" (CLIENTE_E_HONORARIOS), "Sucumbência" (SOMENTE_HONORARIOS), "Honorários Contratuais" (SOMENTE_HONORARIOS), "Cliente" (SOMENTE_CLIENTE). Não excluir beneficiário usado (só desativar) — spec `docs/spec-gerar-financeiro-levantamento.md` §6.1.

### 2.2 `parceria_levantamento` (model `ParceriaLevantamento`, `app/model/ParceriaLevantamento.php`)
| Campo | Tipo | Obrig. | Default | Significado |
|---|---|---|---|---|
| id | serial | PK | | |
| nome | varchar(120) UNIQUE (comparação exata; a tela compara sem acento/caixa) | S | | gravado em MAIÚSCULAS (`forceUpperCase`) |
| tipo | varchar(10) CHECK IN ('FIXA','TEMPORAL') | S | 'FIXA' na tela | `FIXA` = "Fixa", `TEMPORAL` = "Por tempo" (`ParceriaLevantamento.php:11-17`) |
| marco1, marco2 | date | só TEMPORAL | tela: 01/11/2016 e 01/06/2018 (`ParceriaLevantamentoForm.php:23-24`) | primeiro dia de cada nova regra; marco1 ≤ marco2 |
| ativo | char(1) | S | 'S' | inativa não aparece para gerar |
| data_criacao/data_modificacao (CREATEDAT/UPDATEDAT automáticos), criacao_user_id, modificacao_user_id | | | | auditoria |

### 2.3 `parceria_levantamento_participante` (model `ParceriaLevantamentoParticipante`)
| Campo | Tipo | Obrig. | Default | Significado |
|---|---|---|---|---|
| id | serial | PK | | |
| parceria_levantamento_id | int FK → parceria_levantamento ON DELETE CASCADE | S | | |
| pessoa_id | int FK → pessoa | S | | só pessoas do grupo Parceiro (grupo 6) na tela (`ParceriaLevantamentoForm.php:41-43`) |
| nivel | varchar(10) CHECK IN ('FIXO','MARCO1','MARCO2','MARCO12') | S | | ver RN-LEV-010 |
| percentual | numeric(12,8) | FIXA | | % na parceria fixa |
| percentual_antes / percentual_entre / percentual_depois | numeric(12,8) | TEMPORAL | | % em cada período |
| recebe_diferenca | char(1) | S | 'N' | 'S' em exatamente um participante |
| ordem | int | S | 0 | ordem de exibição; a tela grava 1..n na ordem das linhas (arrastar) |
| UNIQUE (parceria_levantamento_id, pessoa_id) | | | | uma linha por pessoa |

`paraCalculo()` devolve o array usado pelos serviços (`ParceriaLevantamentoParticipante.php:22-28`).

### 2.4 `levantamento_financeiro` — a "ficha" (model `LevantamentoFinanceiro`)
Esquema: `curciol-schema.sql:2191-2231`.
| Campo | Tipo | Obrig. | Significado (letra da planilha) |
|---|---|---|---|
| id | serial PK | | |
| requisicao_pagamento_etapa3_id | int FK, **UNIQUE** | S | o pagamento; identidade do financeiro |
| requisicao_pagamento_id, requisicao_pagamento_cliente_id | int FK | S | requisição e cliente da requisição (rpc) |
| contrato_id, processo_id | int FK | N | contrato escolhido; processo do pagamento (`processo_filho_id`) |
| beneficiario_credito_id | int FK | S | |
| parceria_levantamento_id | int FK | N | NULL quando regra SOMENTE_CLIENTE ou não escolhida |
| regra | varchar(30) | S | cópia da regra do beneficiário na época |
| bruto_depositado | numeric(14,2) | S | **N** |
| valor_mle | numeric(14,2) | S | **MLE = W** (líquido após descontos legais) |
| descontos | numeric(14,2) | S | **S** = N − MLE, arred. 2 |
| desconto_previdenciario, desconto_assistencial, desconto_irrf | numeric(14,2) | N | detalhamento de S (P, Q, R); soma = S |
| pct_honorarios | numeric(12,8) | N | **T** (só regra CLIENTE_E_HONORARIOS) |
| pct_nf | numeric(12,8) | S | **AB** em % |
| data_levantamento | date | S | **X** |
| valor_levantado | numeric(14,2) | S | **Y** |
| data_distribuicao | date | N | **G** usada (só parceria TEMPORAL) |
| fracao_a, fracao_p | numeric(12,8) | N | frações de tempo antes do 1º/2º marco |
| fator_d | numeric(12,8) | N | só fichas antigas (cascata, antes de 13/11/2026); hoje sempre NULL |
| u, v, w | numeric(**14,4**) | N | **U, V, W** (4 casas) |
| z, aa, ac, ad | numeric(14,2) | S | **Z, AA, AC, AD** |
| conta_receber_id, conta_pagar_id | int FK conta | N | conta_pagar_id = conta do cliente **mais recente** |
| extrato_id | int (sem FK) | N | extrato do recebimento atual (NULL se desquitado) |
| conta_caixa_id | int FK | N | |
| cliente_vencimento, cliente_categoria_conta_id, cliente_tipo_documento_id, cliente_tipo_pagamento_id | | N | dados para **recriar** a conta do cliente após desquitar/quitar (commit 15544bf) |
| data_criacao | timestamp default now() | S | |
| criacao_user_id | int | N | |

Relação: `repasses()` → `levantamento_financeiro_repasse` ordenado por id (`LevantamentoFinanceiro.php:23-27`).

### 2.5 `levantamento_financeiro_repasse`
`curciol-schema.sql:2244-2252`: id, levantamento_financeiro_id (FK CASCADE), pessoa_id (FK), percentual numeric(12,8) NOT NULL (em **%**, 8 casas: `round(fração×100, 8)`), valor numeric(14,2), ajuste_centavos numeric(14,2) default 0 (quanto de centavo o participante absorveu), ordem int (posição na parceria; NULL = gerada antes de 13/11/2026).

### 2.6 `levantamento_conta_cliente`
`2026-10-20-conta-cliente-vencimento-repasse.sql:15-31`. Uma linha por conta a pagar ao cliente gerada por um recebimento: levantamento_financeiro_id (FK CASCADE), conta_pagar_id (FK CASCADE, UNIQUE), lancamento_pagar_id (FK SET NULL), conta_receber_id (FK CASCADE), lancamento_receber_id, extrato_recebimento_id (sem FK), valor numeric(14,2), valor_recebido, data_recebimento, data_criacao, criacao_user_id.

### 2.7 `repasse_colaborador` (model `RepasseColaborador`)
`curciol-schema.sql:3153-3169`. Uma linha por conta a pagar de repasse: pessoa_id, conta_pagar_id (UNIQUE), lancamento_pagar_id, conta_receber_id, lancamento_receber_id, extrato_recebimento_id (**sem FK de propósito**: o desquitar apaga o extrato depois de apagar o repasse — `2026-10-15-repasse-colaborador.sql:26`), levantamento_financeiro_id (N), percentual numeric(12,8) (cópia do % do colaborador na parcela), valor_recebido numeric(14,2) (quanto entrou no recebimento), valor numeric(14,2) **CHECK valor > 0**, data_recebimento date, data_criacao, criacao_user_id. Índices em pessoa_id, lancamento_receber_id, extrato_recebimento_id.

### 2.8 `lancamento_profissional` / `lancamento_profissional_ajuste` / `contrato_repasse`
- `lancamento_profissional` (`curciol-schema.sql:2130-2136`): divisão de uma **parcela a receber** entre colaboradores: lancamento_id, pessoa_id, percentual **double precision**, valor **double precision**. É a **base do repasse** no recebimento. `onBeforeDelete` recusa apagar se houver ajuste (`LancamentoProfissional.php:119-128`).
- `lancamento_profissional_ajuste` (`:2138-2144`): tipo 'A' (acréscimo) ou 'D' (desconto), valor double, descricao ("ACRÉSCIMO APLICADO A: {nome}"/"DESCONTO APLICADO A: {nome}"). Criados **só na quitação** (módulo 06, `ModalQuitarParcela.php:873-884`) e apagados no desquitar (`ContaFormView.php:822-825`).
- `contrato_repasse` (`:1509-1514`): divisão do contrato entre profissionais (contrato_id, pessoa_id, percentual double). No módulo: (a) sugere a parceria fixa do levantamento; (b) fonte dos colaboradores na liberação das parcelas anteriores. **Não é o % de honorários.**
- `conta_profissional` (módulo 06): divisão por colaborador no nível da conta; o levantamento grava uma linha por repasse com `ordem` (`LevantamentoFinanceiroService.php:443-451`).

### 2.9 Colunas em tabelas de outros módulos
- `conta.requisicao_pagamento_id` int FK + índice (`2026-10-13...sql:65-66`).
- `lancamento.anterior_publicacao boolean NOT NULL default false` e `lancamento.recebido_sem_repasse numeric(14,2)` (§4 RN-LEV-040..045).
- `extrato.lote_pagamento_id` e tabela `lote_pagamento` (pagamento em lote — módulo 06; `curciol-schema.sql:2285-2302`).
- `financeiro_configuracao`: `pct_nf_padrao`, `repasse_dias_vencimento int NOT NULL default 0`, `repasse_vencimento_tipo varchar(20) default 'ULTIMO_DIA_MES'` ('ULTIMO_DIA_MES' | 'DIAS'), `repasse_categoria_conta_id`, `repasse_tipo_documento_id` (`app/model/FinanceiroConfiguracao.php:16-72`).
- `agendamento.parceria_levantamento_id` FK (`2026-10-29-agendamento-parceria.sql`).
- Tipo de documento "Repasse Colaborador" (código 'RCol', tipo conta 2=pagar) criado pela migração `2026-10-15...sql:49-51`.

### 2.10 Diagrama
```mermaid
erDiagram
  requisicao_pagamento_etapa3 ||--o| levantamento_financeiro : "1 ficha (UNIQUE)"
  levantamento_financeiro ||--o{ levantamento_financeiro_repasse : repasses
  levantamento_financeiro ||--o{ levantamento_conta_cliente : "contas do cliente"
  levantamento_financeiro }o--|| beneficiario_credito : regra
  levantamento_financeiro }o--o| parceria_levantamento : parceria
  parceria_levantamento ||--o{ parceria_levantamento_participante : participantes
  levantamento_financeiro }o--|| conta : "conta_receber_id"
  conta ||--o{ lancamento : parcelas
  lancamento ||--o{ lancamento_profissional : "divisão da parcela"
  lancamento_profissional ||--o{ lancamento_profissional_ajuste : "ajustes da quitação"
  lancamento ||--o{ repasse_colaborador : "lancamento_receber_id"
  repasse_colaborador }o--|| conta : "conta_pagar_id (colaborador)"
```

---

## 3. Telas e funcionalidades

### 3.1 `LevantamentoFinanceiroForm` — janela "Gerar financeiro do levantamento"
Arquivo `app/control/processos/LevantamentoFinanceiroForm.php`. TWindow 85% largura. Parâmetros: `etapa3_id` (obrigatório), `origem` (janela|aba|detalhe), `url_recarga`, `origem_pai`, `url_pai`.
- Se o pagamento já tem ficha → mostra a ficha (`LevantamentoFinanceiroView::montar`) em vez do formulário (`:34-38`).
- Erro ao carregar o contexto → caixa de aviso vermelha com a mensagem.

**Bloco "Origem do pagamento"** (somente leitura, `:75-97`): Cliente (+ CPF/CNPJ formatado), Entidade devedora, Requisição (#id − tipo), Processo do pagamento, Processo principal (só se a raiz for diferente e tiver número), Pagamento ("Nº pagamento", contagem), Data do depósito, Bruto depositado (com "Atual: …"), Valor do MLE, Descontos (bruto − MLE) (com "Atual: …"), Saldo remanescente (`saldo_bruto` ou "-").

**Bloco "Dados do levantamento"** (rótulo vermelho = obrigatório):
| Campo | Widget | Default | Regra |
|---|---|---|---|
| Contrato * | combo dos contratos elegíveis (RN-LEV-021); com >1 mostra "– processo X · área" | o único, se só houver 1 | sem contratos: combo travado |
| Beneficiário do crédito * | combo (ativos, ordem id) | o único com regra CLIENTE_E_HONORARIOS, se houver exatamente 1 (`:251-264`) | |
| Data do levantamento * | data dd/mm/aaaa | `data_deferimento_mle` do pagamento, senão `data_deposito` (`:265`) | |
| Valor levantado (R$) * | numérico 2 casas | vazio (usuário informa) | > 0 |
| % honorários * | texto, placeholder "ex.: 20 ou 17,5" | % do contrato (RN-LEV-022) | rótulo "(do contrato)" ou "(informado)"; visível só se regra = CLIENTE_E_HONORARIOS ou nenhuma escolhida |
| % custo de NF * | texto | `financeiro_configuracao.pct_nf_padrao` (constante PCT_NF_PADRAO se ausente; a spec cita 16%) | 0..100 |
| Parceria de repasse | combo (ativas, por nome) | parceria sugerida (RN-LEV-023) | escondido se regra SOMENTE_CLIENTE |
| Data de distribuição * | data | `data_distribuicao_protocolo` do processo raiz | visível só se a parceria escolhida for TEMPORAL |
| Desconto previdenciário / assistencial / IRRF (R$) | numéricos | se o pagamento tem descontos lançados: os do pagamento, **travados**; senão vazios (ou "0,00" se bruto − MLE = 0) | soma = bruto − MLE; texto de ajuda mostra o total |

**Bloco "Lançamento financeiro"**:
| Campo | Default | Obs. |
|---|---|---|
| Conta-caixa que recebeu * | a única ativa, se só houver uma | |
| Forma de pagamento | tipo cujo nome contém "transferencia" (sem acento/caixa) | `padroes()` `:666-681`, nunca assume id |
| Valor já compensado? | 'S' ("Sim, já compensado") / 'N' | |
| Vencimento do pagamento ao cliente * | vazio | visível só se Z > 0 |
| Categoria das contas | nome = "entradas e repasses de clientes" | |
| Documento da conta a receber | nome = "processo" | |
| Documento da conta a pagar (cliente) | nome = "repasse cliente" | visível só se Z > 0 |

**Prévia ao vivo** (`onSimular`, `:392-427`): disparada ao mudar beneficiário, data do levantamento, parceria, data de distribuição (change) e ao sair de valor levantado, % honorários, % NF e descontos (exit); primeira prévia 400 ms após abrir. Mudar o contrato (`onMudarContrato`) recarrega % honorários e parceria sugerida daquele contrato e refaz a prévia. A prévia mostra: Valor levantado, Honorários (AA), Custo de NF (AC), Honorários líquidos (AD), Valor ao cliente (Z, destacado); tabela Parceiro | % (4 casas) | Repasse (R$) com "(inclui R$ x de ajuste de centavos)"; nota "Parceria por tempo: peso dos períodos: antes do 1º marco X%, entre os marcos Y%, depois do 2º marco Z%"; ou "Sem repasse a parceiros (não há honorários líquidos a dividir)."; aviso se faltam descontos ou se não somam o total; "Conta a receber (quitada): R$ Y" e "Conta a pagar ao cliente (aberta): R$ Z" ou "Sem conta a pagar ao cliente."; conferências ✓/✗ "Valor ao cliente + honorários = valor levantado" e "Soma dos repasses = honorários líquidos". Erros de validação aparecem como aviso laranja **no lugar da prévia**.

**"Atual: R$ …"** (só exibição, JS `:332-364`): abaixo do bruto, dos descontos e de cada desconto, quando |Y − MLE| ≥ 0,005: `round(valor × Y / MLE, 2)`. Não entra no cálculo.

**Botão "Gerar financeiro"** (`onGerar`): o botão se desabilita no clique até a resposta (proteção contra duplo clique no cliente, `:246`). Lê o formulário em modo estrito (RN-LEV-030), chama o serviço, fecha a janela, toast "Financeiro gerado", recarrega a tela de origem e, 900 ms depois, abre o "Ver financeiro" com `recem_gerado=1`.

**Parsing dos números** (`:537-553`): dinheiro aceita "1.234,56", "1234,56", "1234.56"; percentual aceita `^\d+([.,]\d+)?$`; qualquer outra coisa → "Valor inválido em {rótulo}: '{texto}'. Use apenas números com vírgula ou ponto (ex.: 20 ou 17,5)." Datas dd/mm/aaaa ou aaaa-mm-dd, validadas com checkdate → "Data inválida em {rótulo}: '{t}'."

**Mensagens de erro do formulário** (`dadosDoForm`, `:460-535`): "Escolha o contrato." · "Escolha o beneficiário do crédito." · "Informe a data do levantamento." · "Informe o valor levantado (o valor efetivamente recebido)." · "Informe o % de honorários: é obrigatório quando o beneficiário é "Cliente + honorários"." (+ " O contrato não define o percentual (por exemplo, honorários em multiplicador): digite o % acertado." quando o contrato não tem %) · "Informe o % de custo de NF (entre 0 e 100)." · (gerar) "Informe os descontos do depósito (previdenciário, assistencial e IRRF; use 0 quando não houver)." · "A parceria escolhida é por tempo: informe a data de distribuição do processo." · (gerar) "Escolha a conta-caixa que recebeu o valor." / "Escolha a forma de pagamento." / "Escolha a categoria das contas." / "Escolha o tipo de documento da conta a receber." Erro de banco (PDOException) vira "Não foi possível gravar o financeiro (erro no banco de dados). Nada foi gravado. Avise o suporte se persistir." (`:799-803`).

**Recarregar a origem com segurança** (`recarregarOrigem`/`urlSegura`, `:735-790`): a URL de recarga vinda do navegador é **reconstruída** no servidor: só aceita `engine.php?` com uma única `class=` e `method=onShow`, classe de uma lista fixa por origem e só chaves permitidas com valores escalares. Detalhe do framework, mas o princípio (não confiar em URL de retorno do cliente) deve ser mantido.

**Botão nas outras telas** (`botaoFinanceiro`, `:845-873`): no histórico de pagamentos/detalhe: com ficha → "Ver financeiro" (verde); sem ficha e com permissão e com depósito (data_deposito, bruto > 0, MLE > 0) → "Gerar financeiro"; caso contrário nada. `idsComFinanceiro` busca as fichas da lista inteira em uma consulta.

### 3.2 `LevantamentoFinanceiroView` — janela "Financeiro do levantamento"
`app/control/processos/LevantamentoFinanceiroView.php`. Lê **somente a ficha** (o que valeu na época), não a parceria/contrato atuais (`:7-8`).
- Aviso verde "Financeiro gerado." (+ "Baixe a prestação de contas (PDF ou Word) para enviar ao cliente." se disponível) quando `recem_gerado`.
- Seções: Origem do pagamento (do contexto atual, se ainda carrega; senão só os valores da ficha); Dados usados no cálculo (contrato, beneficiário, X, Y, % honorários, % NF, parceria, G, conta-caixa, descontos detalhados); Memória de cálculo (descontos legais S, honorários sobre o bruto U, parte do cliente no bruto V, líquido W, honorários sobre o levantado AA, custo NF AC, honorários líquidos AD, valor ao cliente Z; para ficha por períodos: "Peso antes do 1º marco", "Peso entre os marcos", "Peso depois do 2º marco"; ficha antiga com fator_d: a, p, D); Repasses (Pessoa | % | Valor | Ajuste de centavos) na ordem gravada (RN-LEV-016); Contas geradas (links para conta a receber "quitada" e conta a pagar ao cliente "paga"/"em aberto" ou "Sem conta a pagar ao cliente."); Repasses aos colaboradores (quadro `RepasseColaboradorList::secaoHtml`: Colaborador | Recebido em | Vencimento | Valor | Situação | Abrir conta).
- Botões: "Prestação de contas (Word)" e "(PDF)" se `disponivel` (RN-LEV-050); "Desfazer financeiro" (vermelho) só para quem tem permissão de gerar. O clique chama `onConfirmarDesfazer`: se bloqueado, `TMessage warning` "**Não é possível desfazer o financeiro.**<br>{motivo}" (sem pergunta); senão pergunta "Desfazer o financeiro deste pagamento? A baixa de R$ {Y} na conta-caixa {nome} será estornada e as contas geradas serão excluídas." Confirmado → `onDesfazer` → toast "Financeiro desfeito" e recarga da origem. Ambas as ações revalidam a permissão no servidor ("Somente o Financeiro pode gerar ou desfazer o financeiro.").

### 3.3 `ParceriaLevantamentoList` (Configurações)
`app/control/configuracoes/ParceriaLevantamentoList.php`. Colunas: Código, Nome, Tipo ("Fixa"/"Por tempo"), Participantes (contagem — **N+1**, `:104-107`), Ativo (Sim/Não). Ordem padrão id desc. Filtros: busca global e coluna Nome (ilike sem acento, espaços viram `%`), Tipo; cortina de filtros; botões Cadastrar, Filtros, Atualizar, Limpar filtros; exportar CSV/PDF/XLS. Ação editar → `ParceriaLevantamentoForm::onEdit`.

### 3.4 `ParceriaLevantamentoForm` (painel lateral 85%)
`app/control/configuracoes/ParceriaLevantamentoForm.php`.
- Cabeçalho: Código (só leitura), Nome* (maiúsculas, máx 120), Tipo* (Fixa/Por tempo; default Fixa), Ativo (switch, default S). Marcos 1 e 2 (datas; só no tipo Por tempo; default 01/11/2016 e 01/06/2018 em parceria nova).
- Faixa visual dos 3 períodos: "Antes de {m1}" | "{m1} a {m2 − 1 dia}" | "A partir de {m2}". Cabeçalhos das colunas: "Antes do 1º marco (%) até {m1−1}", "Entre os marcos (%) {m1} a {m2−1}", "Depois do 2º marco (%) a partir de {m2}".
- Lista de participantes (TFieldList): Pessoa (busca, mín. 3 letras, só grupo Parceiro), Nível (Fixo (não muda) / Nível 1 / Nível 2 / Nível 1 e 2; só no Por tempo), Percentual (%) (só Fixa), Antes / Entre / Depois (só Por tempo), Recebe a diferença (Sim/Não), excluir, alça ☰ para arrastar (ordem).
- Comportamento JS: campos travados espelham outra coluna (cinza, itálico): Fixo → entre = depois = antes; Nível 1 → entre = depois; Nível 2 → entre = antes; Nível 1 e 2 → livres. Linha "Total" por coluna: verde em 100%, sem cor em 0%, vermelho com "faltam x%"/"sobram x%" nos demais. Escolher pessoa já presente limpa o campo e avisa "Participante repetido — {nome} já está nesta parceria. Cada pessoa fica numa linha só: para percentuais diferentes em cada período use o nível "Nível 1 e 2"." Campos de % só aceitam dígitos, vírgula e ponto.
- Ajuda: Fixa "os percentuais devem somar 100%. Arraste pela alça (☰) para mudar a ordem."; Por tempo "cada coluna é um período e deve somar 100%. O nível diz em qual marco o percentual da pessoa muda. …".
- **Salvar** (`onSave`, `:484-572`): valida nome obrigatório e tipo; nome único comparando sem acento/caixa/ç ("Já existe uma parceria com o nome "{nome}"."); lê linhas (RN-LEV-012); **força "recebe a diferença" na Curciol** se ela participa (RN-LEV-015); valida (RN-LEV-011); Por tempo: "Informe os dois marcos da parceria por tempo." e "O primeiro marco deve ser anterior ao segundo." (marco1 > marco2 recusa; iguais passam); grava; **apaga e regrava todos os participantes** com ordem 1..n; toast "Registro salvo" e volta à lista.
- **Excluir**: "Salve a parceria antes de excluir." se nova; se usada em alguma ficha → "Parceria usada em financeiros gerados — desative em vez de excluir."; senão pergunta "Deseja realmente excluir esta parceria e seus participantes?" e revalida no confirmar.

### 3.5 `RepasseColaboradorList` — Financeiro › Repasses a colaboradores
`app/control/financeiro/RepasseColaboradorList.php`. **Só consulta** ("Para pagar, use Financeiro › Contas › Contas a pagar (marque as contas e clique em Quitar selecionadas).", `:59`).
- Topo: Filtros (badge com a quantidade), Limpar filtros, Atualizar, Relatório (PDF), Relatório (Excel).
- Resumo: cartões "A pagar", "Pago", "Repasses" (qtd) + tabela por colaborador (Colaborador | Repasses | A pagar | Pago); clicar no nome filtra por ele (de novo, tira).
- Grade: Colaborador | Origem (texto de `origem()`, link para a conta a receber) | Recebido em | Vencimento | Valor | Situação ("A pagar" ou "Pago em dd/mm/aaaa" + selo "compensado"); ação lupa abre a conta a pagar. Ordem: recebimento mais recente primeiro (`:48`). **Limite 500 linhas** na tela com aviso "Mostrando os primeiros 500 de N repasses. Use os filtros para refinar (o relatório traz todos)."
- Filtros do cabeçalho (sessão `_colunas`): colaborador (só pessoas com repasse), origem (texto: cliente, processo, contrato, descrição), recebido em, vencimento, valor exato, situação. Cabeçalho prevalece sobre a cortina para colaborador e situação.
- Cortina (sessão `_filtros`, sem filtro padrão): Colaborador, Processo (autocomplete; inclui os **processos filhos**), Contrato (só contratos com repasse), Situação (A pagar/Pagos/Todos), Período por (Data do recebimento/vencimento/pagamento), De, Até. Faixa "Filtros aplicados" com "x" para remover cada um.

### 3.6 `AgendamentoParceriaCampo` (componente usado no agendamento, ver módulo 02)
`app/service/AgendamentoParceriaCampo.php`. Combo "Parceria de repasse:" com **só parcerias fixas de que o colaborador dono da agenda participa** (recarregadas ao trocar a agenda; a atual só fica se continuar válida). Ao lado, tabela "Divisão por colaborador" (Colaborador | Porcentagem | Valor; rodapé "Total dos procedimentos") recalculada a cada 700 ms no navegador em **centavos inteiros**: `cent[i] = Math.round(base × pct/100)`; o índice marcado "diferença" recebe `base − Σcent`. Mensagens: "Escolha a parceria de repasse para ver quanto fica com cada colaborador." / "A parceria não tem participantes com percentual.". Com financeiro gerado, agenda e parceria ficam só leitura com o aviso "Financeiro gerado (conta a receber nº N): para trocar a agenda ou a parceria, desfaça o financeiro antes (aba Financeiro do agendamento)." O cálculo oficial é do `AgendamentoFinanceiroService` (módulo 02).

---

## 4. Regras de negócio

Glossário das letras (da planilha "Valores Pagos RPV-Precatório", mantido no código):
N = bruto depositado; MLE = valor do MLE (líquido após descontos legais) = W; S = N − MLE (descontos legais); T = % honorários; U = honorários sobre o bruto; V = parte do cliente no bruto; W = U + V; X = data do levantamento; Y = valor levantado; Z = valor ao cliente; AA = honorários sobre o levantado; AB = % custo de NF; AC = custo de NF; AD = honorários líquidos; G = data de distribuição.

**Arredondamento (vale para todo o módulo):** PHP `round(x, 2)` = **meio para longe do zero** (0,005 → 0,01; −0,005 → −0,01), com pré-arredondamento que corrige erros de ponto flutuante (ex.: 1,005 → 1,01). No Node use **decimal** (ex.: `decimal.js`/`big.js`) com `ROUND_HALF_UP` (valores positivos), nunca `Math.round(x*100)/100` sobre `number`. Comparações de igualdade de dinheiro sempre após arredondar a 2 casas.

### RN-LEV-001 — Pagamento elegível
- **Regra:** só pagamento (Etapa 3) com `data_deposito` preenchida, `valor_bruto_depositado > 0` e `valor_mle > 0` pode gerar; senão "Pagamento sem depósito lançado." Pagamento inexistente → "Pagamento não encontrado."
- **Fonte:** `LevantamentoContextoService.php:74-78`; botão `LevantamentoFinanceiroForm.php:853`.

### RN-LEV-002 — Validações de entrada do cálculo (ordem exata)
`LevantamentoCalculoService::calcular` (`app/service/LevantamentoCalculoService.php:15-38`):
1. N, MLE, Y = round(·, 2).
2. data_deposito vazia → "Informe a data do depósito."
3. pct_nf ausente/'' → "Informe o % de custo de NF (entre 0 e 100)."
4. MLE > N → "O valor do MLE não pode ser maior que o bruto depositado."
5. MLE ≤ 0 → "O pagamento não tem valor do MLE."
6. Y ≤ 0 → "Informe o valor levantado."
7. data do levantamento vazia ou < data do depósito (comparando só aaaa-mm-dd) → "A data do levantamento não pode ser anterior à data do depósito." (mesmo dia é aceito, mesmo com hora no depósito).
8. data do levantamento > hoje → "A data do levantamento não pode ser futura." (hoje é aceito).
9. NF < 0 ou > 100 → "O % de custo de NF deve estar entre 0 e 100."

### RN-LEV-003 — Honorários sobre o bruto (U) por regra do beneficiário
- S = N − MLE (sem arredondar além de N e MLE já arredondados).
- CLIENTE_E_HONORARIOS: T obrigatório em [0, 100] ("Informe o % de honorários (entre 0 e 100)."); **U = N × T / 100** (sobre o **bruto**, antes dos descontos).
- SOMENTE_HONORARIOS (Sucumbência, Honorários Contratuais): **U = N − S** (= MLE; tudo é honorário).
- SOMENTE_CLIENTE: **U = 0**.
- Outra regra → "Beneficiário do crédito sem regra de cálculo válida."
- **Fonte:** `LevantamentoCalculoService.php:40-58`.

### RN-LEV-004 — Parte do cliente e líquido
- V = N − S − U; se V < −0,000001 → "Os honorários ultrapassam o valor do cliente (verifique o % de honorários e os descontos)." W = U + V (= MLE). U, V, W **não são arredondados** no cálculo (gravados com 4 casas na ficha).
- **Fonte:** `:60-62`.

### RN-LEV-005 — Valores do levantamento (ordem e arredondamento)
```
AA = round2( Y × U / W )
Z  = round2( Y − AA )          (garante Z + AA = Y)
AC = round2( AA × AB / 100 )
AD = round2( AA − AC )
```
- **Fonte:** `:64-67`; decisão "MLE do sistema = W da planilha", `:7-8` e spec 13/10 §3.
- **Exemplo (ID 9 da planilha, teste `LevantamentoCalculoTest.php:8-22`):** N 13.195,26; MLE 11.479,87; T 20%; AB 16%; Y 12.019,57. S = 1.715,39; U = 2.639,052; V = 8.840,818; W = 11.479,87; Y×U/W = 2.763,121033 → **AA 2.763,12**; **Z 9.256,45**; AA×0,16 = 442,0992 → **AC 442,10**; **AD 2.321,02**.
- SOMENTE_HONORARIOS no mesmo caso: U = W → AA = Y = 12.019,57, Z = 0. SOMENTE_CLIENTE: AA = AC = AD = 0, Z = Y, sem repasses.

### RN-LEV-006 — Divisão de AD entre os participantes e sobra de centavos
Só se AD > 0 (`:69-98`):
1. Sem participantes → "Escolha a parceria para dividir os honorários."
2. Para cada participante, na **ordem da parceria**: `valor_i = round2(AD × fração_i)` (fração = % / 100, alta precisão, sem arredondar o %). `ajuste_centavos = 0`.
3. Receptor da diferença: o **primeiro participante que é "a Curciol"** (`pessoas_curciol`, RN-LEV-015); se nenhum, o (último) marcado `recebe_diferenca`.
4. diferença = round2(AD − Σ valor_i). Se ≠ 0: sem receptor → "A parceria não tem participante para receber a diferença de centavos."; novo = round2(valor_receptor + diferença); se novo < 0 → "Não foi possível distribuir os centavos do repasse."; grava valor e `ajuste_centavos = diferença` (pode ser negativa).
5. Qualquer valor < 0 → mesmo erro. **Remove participantes com valor 0** (não geram linha).
6. Se round2(Σ) ≠ AD → mesmo erro.
- **Não é "maiores restos"**: toda a sobra (positiva ou negativa) vai para um só participante.
- **Exemplo ID 9:** 5 × 20% de 2.321,02 = 464,204 → 464,20 cada; Σ = 2.321,00; diferença +0,02 → Curciol **464,22**, demais 464,20 (ajuste_centavos = 0,02).
- **Exemplo prestação ID 14:** AD 3.052,71; 5 × 20% = 610,542 → 610,54; diferença +0,01 → Curciol 610,55.

### RN-LEV-007 — Tabela de casos do cálculo (de `tests/levantamento/LevantamentoCalculoTest.php` e `DiferencaCurciolTest.php`)
Base: regra CLIENTE_E_HONORARIOS, N 13.195,26, MLE 11.479,87, T 20, NF 16, depósito 10/01/2026, levantamento 10/02/2026, Y 12.019,57, 5 participantes de 20% (o 1º recebe a diferença).
| # | Entrada (diferença da base) | Saída esperada |
|---|---|---|
| 1 | base | S 1.715,39; U 2.639,0520; W 11.479,87; AA 2.763,12; Z 9.256,45; AC 442,10; AD 2.321,02; repasses 464,22 / 464,20 ×4; Σ = AD |
| 2 | regra SOMENTE_HONORARIOS, T nulo | Z 0,00; AA 12.019,57 |
| 3 | regra SOMENTE_CLIENTE, T nulo, sem participantes | AA 0; Z 12.019,57; 0 repasses |
| 4 | MLE 14.000 | erro contendo "MLE" |
| 5 | levantamento 01/01/2026 | erro "…levantamento…" |
| 6 | Y = 0 | erro "Informe o valor levantado." |
| 7 | T nulo na regra mista | erro "…honorários…" |
| 8 | T = 120 | erro "…honorários…" |
| 9 | MLE 0, regra SOMENTE_CLIENTE | erro "…MLE…" |
| 10 | sem participantes (regra mista) | erro "…parceria…" |
| 11 | T = 95 | V < 0 → erro "…cliente…" |
| 12 | SOMENTE_HONORARIOS, Y 0,05, NF 0, 10 participantes de 10% | cada round2(0,005) = 0,01 → Σ 0,10; diferença −0,05 → receptor 0,01−0,05 < 0 → erro "…centavos…" |
| 13 | SOMENTE_HONORARIOS, Y 0,01, NF 0, 3 × 1/3 | 1 repasse só (o receptor) de 0,01; os de 0 somem |
| 14 | sem data do depósito | erro "…depósito…" |
| 15 | sem pct_nf | erro "…NF…" |
| 16 | levantamento = amanhã | erro "…futura…" |
| 17 | levantamento = hoje | aceito (Z 9.256,45) |
| 18 | depósito "2026-01-10 10:00:00", levantamento "2026-01-10" | aceito |
| 19 | N = MLE = Y = 1.000, SOMENTE_HONORARIOS, NF 0, [JAC 1/3 'S', Curciol 1/3 'N', KCUR 1/3 'N'] com lista da Curciol | JAC 333,33; **Curciol 333,34**; KCUR 333,33 |
| 20 | mesmo, sem lista da Curciol | **JAC 333,34** (marcado); Curciol 333,33; KCUR 333,33 |

### RN-LEV-008 — Percentual de cada participante: parceria FIXA
- fração_i = percentual_i / 100 (`ParceriaPercentualService.php:236-240`). Ex.: 20/80 → 0,2/0,8.
- Parcerias fixas semeadas (`2026-10-13...sql:105-117`, `2026-10-22-parceria-previdencia.sql`): Curciol (Sociedade 25, JAC 25, KCUR 25, DANI 25); Custas (Sociedade 100); Parceria Ivan (Sociedade, JAC, KCUR, DANI, IVAN 20 cada); Parceria Juan (idem com JUAN 20); Parceria Juan Estágio (Sociedade, JAC, KCUR, DANI 24,5; JUAN 2); **Previdência** (Sociedade 50, KCUR 25, DANI 25). Em todas a Sociedade "recebe a diferença".

### RN-LEV-009 — Percentual por tempo (TEMPORAL), por períodos em **dias corridos**
Fórmula (decisões de 13/11/2026, commit bec2eb8, e 16/11/2026, commit e3451ec):
```
diasCorridos(de, ate) = número de dias de 'de' até 'ate' (o dia 'de' conta, o dia 'ate' não); 0 se ate ≤ de; em UTC (sem horário de verão)
fracaoAntes(G, X, marco):
    se G ≥ marco → 0
    se X ≤ marco → 1
    total = diasCorridos(G, X); se total = 0 → 1 (inalcançável)
    senão clamp(diasCorridos(G, marco) / total, 0, 1)
a = fracaoAntes(G, X, marco1)
p = max(a, fracaoAntes(G, X, marco2))
fração_i = ( a × antes_i + (p − a) × entre_i + (1 − p) × depois_i ) / 100
```
- entre_i e depois_i dependem do nível (RN-LEV-010). Nada é arredondado aqui; a fração vai sem arredondar para RN-LEV-006 e é gravada como % com 8 casas.
- Validações (`:242-255`): marcos vazios → "Informe os dois marcos da parceria por tempo."; marco1 > marco2 → "O primeiro marco deve ser anterior ao segundo."; G ou X vazio ou G > X → "Informe a data de distribuição (anterior ou igual à data do levantamento) para a parceria por tempo."
- G: a informada no formulário; senão `data_distribuicao_protocolo` do processo **raiz** da família (`LevantamentoFinanceiroService.php:670`; `LevantamentoContextoService.php:88-95`).
- O "dia do marco já é do período seguinte" (`ParceriaPercentualService.php:113-115`).
- Sempre soma 100% (pois cada coluna soma 100%). Função `mesesCompletos` existe só para informação (regra antiga).
- **Exemplo (ID 13, `ParceriaPercentualTest.php:39-48`):** G 01/01/2010, X 27/09/2026, marcos 01/11/2016 e 01/06/2018 → 6.113 dias; até m1 2.496; até m2 3.073. a = 2.496/6.113 = 0,408310159; p − a = 577/6.113 = 0,094389007; 1 − p = 3.040/6.113 = 0,497300834. Sociedade (antes 8, entre 12, depois 22,5): (0,408310159×8 + 0,094389007×12 + 0,497300834×22,5)/100 = **0,155884 (15,5884%)**. DANI (nível 1, antes 50, depois 25): (0,408310×50 + 0,591690×25)/100 = **0,352078**.

### RN-LEV-010 — Níveis na parceria por tempo
| Nível | Rótulo | entre | depois |
|---|---|---|---|
| FIXO | "Fixo (não muda)" | = antes | = antes (o depois digitado é ignorado) |
| MARCO1 | "Nível 1" (muda só no 1º marco) | = depois | informado |
| MARCO2 | "Nível 2" (muda só no 2º marco) | = antes | informado |
| MARCO12 | "Nível 1 e 2" | informado | informado |
- **Fonte:** `ParceriaPercentualService.php:173-188`; `ParceriaLevantamentoParticipante.php:9-12`. Na parceria FIXA o nível é sempre FIXO (`ParceriaLevantamentoForm.php:428`).

### RN-LEV-011 — Validação de uma parceria (no salvar e em toda geração)
`ParceriaPercentualService::validar` (`:190-226`), nesta ordem:
1. Lista vazia → "Informe ao menos um participante."
2. Qualquer percentual/antes/entre/depois < 0 → "Os percentuais não podem ser negativos."
3. TEMPORAL com nível fora dos 4 → "Nível inválido na parceria por tempo (use fixo, nível 1, nível 2 ou nível 1 e 2)."
4. Pessoa repetida → "Há participante repetido na parceria."
5. Marcados `recebe_diferenca` ≠ 1 → "Marque exatamente um participante para receber a diferença de centavos." ("marcado" = true, 1, 'S' ou 't'; 'N', '' e outros = falso.)
6. FIXA: round(Σ percentual, 6) ≠ 100 → "Os percentuais da parceria devem somar 100%."
7. TEMPORAL: round6(Σ antes), round6(Σ entre efetivo), round6(Σ depois efetivo) todos = 100; senão "Cada período deve somar 100%: antes do 1º marco X%, entre os marcos Y%, depois do 2º marco Z%." (X/Y/Z com até 4 casas, vírgula).

Casos (`ParceriaPercentualTest.php:86-115`):
| Entrada | Saída |
|---|---|
| FIXA [90 'S'] | erro "…100%" |
| FIXA [100 'N'] | erro "…diferença…" |
| FIXA mesma pessoa 50+50 | erro "…repetid…" |
| TEMPORAL com só 4 dos 7 participantes da SERVIDORES | erro "Cada período…" |
| SERVIDORES com entre da Sociedade = 11 | erro "…entre os marcos 99%" |
| entre −1 / antes −1 / FIXA −10 e 110 | erro "…negativ…" |
| nível 'MARCO3' | erro "…nível…" |
| dois 'S' | erro "…exatamente um…" |
| 't' e 1 | tratados como verdadeiro |

### RN-LEV-012 — Leitura das linhas no formulário da parceria
`participantesDoPost` (`ParceriaLevantamentoForm.php:404-482`): linha sem pessoa e sem % é ignorada; sem pessoa mas com % → "Informe a pessoa de cada participante (linha N) ou remova a linha em branco."; **vazio não vale 0**: FIXA sem % → "Informe o percentual de {nome} (use 0 se não participa)."; TEMPORAL sem nível → "Escolha o nível de {nome}."; FIXO sem antes → "Informe o percentual de {nome} (nível fixo: vale nos 3 períodos; use 0 se não participa)."; nível 1/2/1e2 sem antes ou depois → "Informe os percentuais "antes do 1º marco" e "depois do 2º marco" de {nome} (use 0 se não participa)."; 1e2 sem entre → "Informe o percentual "entre os marcos" de {nome} (use 0 se não participa)."; número inválido → "Percentual inválido para {nome}: '{texto}'. Use apenas números com vírgula ou ponto." Grava entre/depois **efetivos** (espelhados) no banco.

### RN-LEV-013 — Parcerias por tempo semeadas (após conversão)
Conversão da cascata antiga para períodos (`2026-11-13-parceria-periodos.sql:9-14, 42-72`): D_antes/D_depois = soma do nível 1; nível 1: antes = antes, entre = depois, depois = depois; nível 2: antes = (100 − D_antes)·antes/100, entre = (100 − D_depois)·antes/100, depois = (100 − D_depois)·depois/100 (round 8). Resultado "SERVIDORES" (KLEBER FERREIRA / CAMPOS): DANI 50/25/25 (nível 1); Sociedade 8/12/22,5 (1e2); JAC 16,7/25,05/18,75 (1e2); KCUR 12,5/18,75/18,75 (nível 1); KBÇA ou CAMPOS 10/15/15 (nível 1); ALLIANCE 1,4/2,1/0 (1e2); ESTRUTURA 1,4/2,1/0 (1e2). Cada coluna = 100. A migração para com erro se alguma TEMPORAL não somar 100 em cada período.

### RN-LEV-014 — Casos de tempo (de `ParceriaPercentualTest.php`)
| Entrada | Saída |
|---|---|
| diasCorridos(01/01/2010, 27/09/2026) | 6.113 |
| diasCorridos(01/01/2016, 01/01/2017) | 366 |
| diasCorridos invertido | 0 |
| mesesCompletos(01/01/2010, 27/09/2026) / mesmo mês / 28/08→27/09 / invertido | 200 / 0 / 0 / 0 |
| fracaoAntes(01/01/2010, 27/09/2026, 01/11/2016) | 2.496/6.113 |
| fracaoAntes(…, 01/06/2018) | 3.073/6.113 |
| fracaoAntes(22/10/2016, 11/11/2016, 01/11/2016) | 0,5 (10 de 20 dias) |
| G 01/01/2019 ≥ marco 01/06/2018 | 0 |
| X 01/01/2016 ≤ marco 01/11/2016 | 1 |
| G e X no mesmo mês antes do marco / depois do marco | 1 / 0 |
| levantamento no dia do marco (X = marco) | 1 |
| datas com hora ("2010-01-01 00:00:00", "2026-09-27 12:00:00") | 2.496/6.113 |
| ID 13 SERVIDORES CAMPOS (G 01/01/2010, X 27/09/2026) | DANI 35,2078%; Sociedade 15,5884%; JAC 18,5076%; KCUR 16,1981%; CAMPOS 12,9584%; ALLIANCE 0,7699%; soma 100%; d = null |
| Caso A (G 10/12/2010, X 05/11/2026; 5.809 dias = 2.153/577/3.079) | Sociedade 16,0829%; JAC 18,616%; DANI 34,2658%; ALLIANCE 0,7275%; soma 100% |
| G 04/10/2013, X 21/09/2026 | soma 100% (a planilha dava 99,55%) |
| "POUPANÇA" (marcos 01/06/2018 e 01/01/2019; Sociedade 7,67/16,66 n1; JAC 25,66/16,67 n1; KCUR 16,67/16,67 n1; pessoa 8 50/0 n2; pessoa 9 0/50 n2), Caso A | soma 100%; pessoa 8 = 0,5 × p; pessoa 9 = 0,5 × (1 − p) |
| mesmo com KCUR em FIXO e depois 999 | KCUR = 16,67% em qualquer data; soma 100% |
| FIXA 20/80 | 0,2/0,8 |

### RN-LEV-015 — A sobra de centavos fica sempre com "a Curciol"
- **Regra (22/10/2026, commit baba155):** em qualquer divisão entre colaboradores (levantamento, parcela do contrato, parceria salva, agendamento), se participa uma pessoa "Curciol", ela recebe a diferença, mesmo que outro esteja marcado. "Curciol" = pessoas cujo CPF/CNPJ (só dígitos) = CNPJ de **algum** escritório, mais a pessoa de nome igual ao 1º da lista fixa (`pessoasCurciol`, `RepasseColaboradorService.php:445-461`). No salvar da parceria, o 'S' é movido para ela (`ParceriaLevantamentoForm.php:499-507`).
- **Recomendação:** no novo sistema, marcar explicitamente a pessoa-escritório (`escritorio.pessoa_id`) em vez de casar nome/CNPJ.

### RN-LEV-016 — Ordem dos colaboradores
- Financeiro gerado guarda `ordem` (1..n, ordem da parceria) em `levantamento_financeiro_repasse.ordem` e `conta_profissional.ordem`; as telas exibem nessa ordem. Sem ordem gravada (fichas antes de 13/11/2026, contratos, contas manuais): ordem fixa da planilha (lista de 11 nomes: Sociedade, JAC, KCUR, DANI, IVAN, JUAN, KBÇA, CAMPOS, ALLIANCE, ESTRUTURA); quem não está na lista vem depois, por nome (`RepasseColaboradorService.php:61-107`). Reordenar a parceria **não** altera financeiros já gerados (`ParceriaAlteracaoTest.php`).

### RN-LEV-017 — Alterar a parceria não afeta o passado
Teste `ParceriaAlteracaoTest.php`: parceria [KCUR 50 'N', Sociedade 50 'S'], caso base (AD 2.321,02) → 1.160,51 / 1.160,51; ficha na ordem [KCUR, Sociedade]; `ordemDaConta` = {KCUR:1, Sociedade:2}. Alterada para [Sociedade 70 'S', KCUR 30]: ficha e `lancamento_profissional` continuam 50/50 e na ordem antiga; nova simulação dá **Sociedade 1.624,71 (= round(1.624,714)) e KCUR 696,31 (= round(696,306))**, Σ = 2.321,02, ordem [Sociedade, KCUR].

### RN-LEV-020 — Contexto do pagamento
`LevantamentoContextoService::montar` (`:52-162`): carrega Etapa 3 + cliente da requisição (rpc: `pessoa_id`, `entidade_devedora_id`) + requisição + tipo + nomes + número do processo do pagamento (`numero_cnj_numero` ou `numero_outro` ou id). Número do pagamento = quantidade de Etapas 3 do mesmo rpc com (coalesce(numero_ciclo,1), id) ≤ o atual. `descontos_pagamento` = os 3 descontos do pagamento arredondados, ou null se os 3 forem null. `ja_gerado` = existe ficha.

### RN-LEV-021 — Contratos elegíveis (do processo mais próximo)
Contratos onde `contrato_pessoa.cliente_id` = cliente do rpc e `contrato_processo.processo_id` ∈ nível; níveis em ordem: [processo do pagamento], [processo da requisição], [pais nível 1 do pagamento], [pais nível 1 da requisição], [nível 2 …]… Para no **primeiro nível com algum contrato** (commit e comentário `:99-101`: resolveu 75 de 77 pagamentos com mais de um contrato). Exatamente 1 contrato → sugerido (e escritório dele); 2+ → usuário escolhe; requisição com 2 clientes só traz os do cliente certo (`LevantamentoContextoTest.php:37-52`). O contrato enviado ao gerar precisa estar nessa lista ("Contrato inválido para este pagamento.").

### RN-LEV-022 — % de honorários sugerido do contrato
De `contrato_pagamento_parcela` com `contrato_opcao_pagamento_id = 3` ("Honorários finais – Com Indexador") e unidade de símbolo '%': `complemento_indexador` interpretado tirando '%' e espaços, vírgula → ponto; numérico e em [0,100]. Só vale se houver **um único valor distinto**; valores diferentes → nulo. Multiplicador ('x') → nulo (usuário informa). Casos (`LevantamentoContextoTest.php:59-87`): '17,5%' → 17,5; ['20','25'] → nulo; ['20','20'] → 20; '150' → nulo; unidade 'x' com '3' → nulo (contrato ainda sugerido).

### RN-LEV-023 — Parceria sugerida pelo repasse do contrato
A primeira parceria **FIXA ativa** (por id) cujos participantes têm exatamente as mesmas pessoas que `contrato_repasse` e cada % difere ≤ 0,01 (`:222-247`). Casos: 5 × 20,005 → aceita; 5 × 20,02 → nula; repasse vazio → nula; repasse 60+30 → nula.

### RN-LEV-024 — Descontos detalhados (prestação de contas)
`descontosDetalhados` (`LevantamentoFinanceiroService.php:743-760`): se nenhum dos 3 informado → null (ficha sem detalhe). Se algum informado, os 3 obrigatórios e numéricos ("Informe o desconto {previdenciário|assistencial|IRRF} (use 0 se não houve)."), ≥ 0 ("O desconto {nome} não pode ser negativo."), e |round2(Σ) − round2(N − MLE)| ≤ 0,004, senão "Os descontos informados (previdenciário + assistencial + IRRF = R$ x) não batem com o total de descontos do pagamento (bruto − MLE = R$ y)." Se o pagamento tem descontos lançados, eles **prevalecem** sobre os do formulário (`:373`). No gerar pela tela os 3 são obrigatórios (`LevantamentoFinanceiroForm.php:489-495`); pelo serviço, omitir os 3 é permitido.

### RN-LEV-030 — Gerar financeiro (transação única)
`LevantamentoFinanceiroService::gerar` (`:330-566`). Passos na ordem:
1. Abre transação; `SELECT … FROM requisicao_pagamento_etapa3 WHERE id = ? FOR UPDATE` (trava) — "Pagamento não encontrado."
2. Já existe ficha → "Já existe financeiro para este pagamento."
3. Simula (RN-LEV-002..024; inclui `exigirSemParcelaAnteriorAberta` do contrato, RN-LEV-042; beneficiário inexistente/inativo → "Beneficiário do crédito inválido."; parceria inexistente/inativa → "Parceria inválida."; parceria só é usada se regra ≠ SOMENTE_CLIENTE e informada).
4. Conta-caixa: `FOR UPDATE`; inexistente/inativa/≤0 → "Conta-caixa inválida."
5. Cadastros existentes: tipo_pagamento ("Informe um tipo de pagamento válido."), categoria ("Informe uma categoria da conta válida."), documento da receber ("Informe um tipo de documento válido para a conta a receber.").
6. compensado ∈ {S,N} ("Informe se o valor já está compensado."). Se compensado e X < `conta_caixa.dt_inicial` → "A data do levantamento é anterior ao início da conta-caixa {nome} (dd/mm/aaaa)." (não compensado é aceito).
7. Se Z > 0: vencimento aaaa-mm-dd válido ("Informe uma data de vencimento válida para o pagamento ao cliente.") e documento da conta a pagar ("Informe um tipo de documento válido para a conta a pagar ao cliente.").
8. Descontos detalhados (RN-LEV-024).
9. Escritório = `contrato.escritorio_id`; ausente → "O contrato escolhido não tem escritório."
10. Descrição: `"Levantamento judicial - {cliente} - {processo} - {n}º pagamento"`.
11. **Conta a receber:** tipo RECEBER; pessoa = **entidade devedora**; categoria, documento, escritório, contrato, processo do pagamento, requisição; emissão = X; total = Y; 1 parcela; quitada 'S'; próximo vencimento = X. **Parcela:** valor = valor_total = Y; saldo 0; acréscimo/desconto 0; vencimento = pagamento = X; forma de pagamento.
12. **Extrato** de entrada Y na conta-caixa: tipo RECEBER, categoria, data_lancamento = hoje, previsão de compensação = X; se compensado: compensado 'S', data_compensacao = X, ano/mes/ano_mes de X; senão 'N'; histórico = descrição. Saldo da conta-caixa **recalculado a partir do extrato** (`ContaCaixaSaldoService::recalcular`, módulo 06). Parcela recebe `extrato_id`.
13. **Repasses na conta e na parcela:** para cada repasse do cálculo (ordem), `conta_profissional` (percentual = round(fração×100, 8), valor, ordem) e `lancamento_profissional` (mesmo percentual e valor) — **inclusive a parte do escritório**.
14. Se Z > 0: **conta a pagar ao cliente**: tipo PAGAR; pessoa = cliente; categoria (a mesma), documento a pagar, escritório, contrato, processo, requisição; emissão X; total Z; 1 parcela aberta (vencimento informado, forma de pagamento); `conta_origem_id` = conta a receber.
15. **Ficha** com todos os campos (§2.4); pct_honorarios só na regra mista; data_distribuicao só se TEMPORAL; fracao_a/p da parceria TEMPORAL; fator_d null; dados do cliente para recriação (cliente_vencimento só se Z > 0). Se houve conta do cliente: linha em `levantamento_conta_cliente` (valor Z, valor_recebido Y, data X, extrato).
16. `levantamento_financeiro_repasse` (ordem, pessoa, % ×100 8 casas, valor, ajuste_centavos).
17. `RepasseColaboradorService::gerarPorRecebimento(parcela, extrato, Y, X, quitação=true, ficha)` (RN-LEV-031) — contas a pagar dos colaboradores exceto o escritório.
18. `RequisicaoQuitacaoService::atualizar(rpc)` — status do cliente da requisição vai para "Quitado" quando não há motivo pendente, guardando o anterior (módulo 04).
19. Commit. Qualquer erro: rollback total; violação do índice `uk_levantamento_financeiro_etapa3` (corrida que escapou da trava) vira "Já existe financeiro para este pagamento."
- **Casos (`LevantamentoGerarTest.php`):** base → receber pessoa = devedor, total 12.019,57, quitada, parcela paga 10/02/2026, extrato ligado, saldo da conta-caixa de teste +12.019,57; 5 linhas `conta_profissional`; Σ `lancamento_profissional` = 2.321,02; pagar pessoa = cliente, 9.256,45, aberta, vence 15/02/2026, origem = receber; ficha AD 2.321,02 e 5 repasses; gerar de novo → "Já existe"; Sucumbência → sem conta a pagar; Cliente → AA 0, Z 12.019,57, 0 repasses, com conta a pagar; contrato 2000000000 → "Contrato inválido"; categoria/documento inexistentes → mensagens; vencimento "2026-13-45" → "…vencimento…"; conta-caixa −1 → "…conta-caixa…" e nenhuma conta gravada; conta-caixa iniciada 01/01/2020 com X 31/12/2019 compensado → "…anterior ao início da conta-caixa… 01/01/2020"; não compensado → aceito; `simular` não valida conta-caixa e não grava.

### RN-LEV-031 — Repasse a colaborador em cada recebimento (genérico)
`RepasseColaboradorService::gerarPorRecebimento(lancamentoReceber, extrato, valorRecebido, data, quitacao, ficha?)` (`:119-180`), chamado por: gerar levantamento, quitação (`ModalQuitarParcela.php:411`), pagamento parcial (`ModalQuitarParcelaParcial.php:296`), quitação em lote (`LoteFinanceiroService.php:173`), financeiro do agendamento, liberação das parcelas anteriores.
1. Parcela inexistente, conta não-RECEBER → nada.
2. Parcela `anterior_publicacao` → nada (RN-LEV-040).
3. Se não veio a ficha: procura ficha com `conta_receber_id` = esta conta (a mais recente); se é quitação, faz `UPDATE levantamento_financeiro SET extrato_id = :extrato WHERE id = :ficha AND extrato_id IS NULL`.
4. Se há ficha: `gerarContaClientePorRecebimento` (RN-LEV-033).
5. Colaboradores = `lancamento_profissional` da parcela (por id). Nenhum → nada.
6. Configuração do repasse exige categoria e documento; senão "Configure a categoria e o documento padrão do repasse em Configurações › Financeiro › Configuração do financeiro."
7. Vencimento (RN-LEV-034).
8. Para cada colaborador com pessoa > 0 e **≠ pessoa do escritório da conta** (CPF/CNPJ = CNPJ do escritório da conta):
   - **Quitação:** `total = round2( (lp.valor + Σ ajustes A − Σ ajustes D) × parteComRepasse )`; `valor = round2(total − Σ repasse_colaborador.valor já gerados para esta parcela e pessoa)`.
   - **Parcial:** `valor = round2( lp.valor × valorRecebido / parcela.valor )` (0 se parcela.valor ≤ 0).
   - `parteComRepasse = max(0, 1 − recebido_sem_repasse / parcela.valor)` se recebido_sem_repasse > 0 e valor > 0; senão 1.
   - valor ≤ 0 → pula.
   - Cria conta a pagar (RN-LEV-032).
- **Exemplo (RepasseColaboradorTest.php:58-92):** parcela 1.000 com Sociedade 30% (300), JAC 50% (500), JUAN 20% (200). Pagamento parcial de 400 → JAC round(500×400/1000)=200, JUAN 80; Sociedade não gera. Quitação do restante com acréscimo 10 rateado proporcionalmente (ajustes Sociedade 3, JAC 5, JUAN 2) → JAC round(505×1) − 200 = **305**, JUAN 202 − 80 = **122**. Totais JAC 505, JUAN 202; 4 repasses. Desquitar a quitação apaga só os 2 da quitação (ficam 200 e 80).
- **Exemplo levantamento (base ID 9 + Parceria Juan):** 4 contas a pagar (JAC, KCUR, DANI, JUAN) de **464,20**; a Sociedade (464,22) fica como receita. Total a pagar 1.856,80.

### RN-LEV-032 — Conta a pagar do repasse
`criarContaPagar` (`:345-397`): tipo PAGAR; pessoa = colaborador; categoria/documento da configuração; escritório, contrato, processo, requisição e agendamento da conta a receber; emissão = data do recebimento; total = valor; 1 parcela; quitada 'N'; descrição `"Repasse - {descrição da receber}"` + `" - parcela n/N"` se a receber tem >1 parcela (corte em 500 caracteres); `conta_origem_id` = conta a receber; parcela com vencimento e forma **Transferência**; linha em `repasse_colaborador` (percentual do lp, valor_recebido arred., data).

### RN-LEV-033 — Conta a pagar ao cliente nasce do recebimento
`gerarContaClientePorRecebimento` (`LevantamentoFinanceiroService.php:202-255`, commit 15544bf): só se a ficha é desta conta a receber e tem cliente. `restante = round2(Z − Σ levantamento_conta_cliente.valor)`; `valor = restante` (quitação) ou `min(restante, round2(Z × recebido / Y))` (parcial); valor ≤ 0 → nada. Vencimento = `cliente_vencimento` da ficha ou a data do recebimento. Categoria = a da ficha ou da receber; documento da ficha; forma = da ficha ou Transferência; descrição = da receber; `conta_origem_id` = receber. Registra em `levantamento_conta_cliente` e a ficha passa a apontar para ela.
- **Casos (`LevantamentoDesquitarTest.php:121-140`):** com Z 9.256,45 e Y 12.019,57, recebimento parcial de 6.009,79 (Y/2 arred.) → conta do cliente = round2(9.256,45 × 6.009,79 / 12.019,57) ≈ 4.628,22; quitação de 6.009,79 → restante (soma = 9.256,45); nova quitação de 1,00 → nada (null). Desfazer apaga todas.

### RN-LEV-034 — Vencimento das contas de repasse
`FinanceiroConfiguracao::vencimentoRepasse` (`app/model/FinanceiroConfiguracao.php:65-72`): tipo `ULTIMO_DIA_MES` (padrão) → último dia do mês da data do recebimento; `DIAS` → recebimento + N dias (N = max(0, repasse_dias_vencimento)). Casos: 10/02/2026 ULTIMO_DIA_MES → 28/02/2026; DIAS 5 → 15/02/2026.

### RN-LEV-035 — Divisão de uma parcela entre colaboradores (contrato)
`dividirParcela(lancamento, [[pessoa, %], …])` (`RepasseColaboradorService.php:217-250`), usada pelo financeiro do contrato e do agendamento: ignora pessoa ≤ 0 ou % ≤ 0 (% arred. 8); apaga a divisão anterior; base em **centavos inteiros** = round(valor×100); `centavos_i = round(base × % / 100)`; se Σ% fecha 100 (±0,01) o receptor (Curciol, senão o **último**) recebe `base − Σ outros`; se não fecha 100, sem ajuste. Ex.: parcela 100,00 com JAC/Sociedade/KCUR 100/3% → 33,33 / **33,34** / 33,33 (`DiferencaCurciolTest.php:153-161`).

### RN-LEV-036 — Proteções das contas geradas
`exigirContaNaoGerada(conta, bloqueiaPagar=true)` (`LevantamentoFinanceiroService.php:310-328`), chamada em editar/excluir/cancelar parcela/editar parcelas em aberto (ContaForm, ContaPagarForm, ContaFormView, ModalCancelarParcelas, ModalEditarParcelasAberto, ExtratoList):
- Conta a receber da ficha (sempre) ou conta do cliente (se bloqueiaPagar) → "Conta gerada pelo financeiro do levantamento. Para corrigir, use "Desfazer financeiro" no pagamento da requisição." A conta do cliente **pode** ser quitada/desquitada (é o pagamento real) — `bloqueiaPagar=false`.
- Conta do agendamento → motivo do módulo 02.
- Conta de repasse (bloqueiaPagar) → "Conta de repasse a colaborador: ela acompanha o recebimento que a gerou. Para corrigir, desquite a parcela recebida (ou desfaça o financeiro do levantamento)."
- Conta do financeiro do contrato → motivo do módulo 05.
- Conta comum → livre.

### RN-LEV-037 — Pagamento com financeiro não pode mudar
`garantirPagamentoEditavel(etapa3, novos)` (`:98-139`), chamada nos 3 salvamentos da Etapa 3 (`RequisicaoPagamentos.php:1389`, `RequisicaoPagamentoVisualizacao.php:1208`, `RequisicaoPagamentoVisualizacaoAba.php:1520`): se tem ficha e mudou (só os campos presentes em `novos`) data do depósito (aaaa-mm-dd), bruto, MLE, os 3 descontos (comparados arredondados a 2) ou `processo_filho_id` (inteiro, null distinto) → "Este pagamento já tem o financeiro gerado: data do depósito, valor bruto, descontos, valor do MLE e processo não podem ser alterados. Desfaça o financeiro antes de alterar." Casos (`LevantamentoProtecaoTest.php`): mesmos valores passam; "2026-01-10 00:00:00", "13195.260" e 11.479,874 passam; campo não protegido passa; bruto 13.195,27, MLE 1, depósito 11/01, outro processo, processo null → bloqueiam. `garantirClienteRemovivel(rpc)`: cliente com pagamento com ficha → "Este cliente tem pagamento com financeiro gerado e não pode ser removido da requisição. Desfaça o financeiro do pagamento antes." Exclusão do pagamento também barrada (`PagamentoExclusaoService.php:53`).

### RN-LEV-038 — Desquitar o recebimento do levantamento
No desquitar da parcela (módulo 06, `ContaFormView.php:763-860`), para conta a receber de levantamento:
1. `exigirDesquitavel`: se alguma conta do cliente da ficha tem pagamento (RN-LEV-039) → "A conta a pagar ao cliente deste levantamento já foi paga (total ou parcialmente). Desquite o pagamento ao cliente antes de desquitar o recebimento."
2. A pergunta de confirmação acrescenta que as contas dos colaboradores e a do cliente geradas por este recebimento serão apagadas e voltam ao quitar de novo.
3. `estornarPorRecebimento(extrato)`: trava os repasses (`FOR UPDATE`); se algum já pago → "O repasse ao colaborador {nome} já foi pago ({lote nº N | pago em dd/mm/aaaa | pago em parte}). Estorne o pagamento ao colaborador antes."; estorna as contas do cliente desse recebimento (recusa se pagas: "A conta a pagar ao cliente gerada por este recebimento já foi paga (total ou parcialmente). Desquite o pagamento ao cliente antes."); apaga repasses e suas contas.
4. Apaga ajustes dos profissionais da parcela; parcela volta ao valor base; `desvincularExtrato` (ficha.extrato_id = NULL); apaga o extrato e recalcula o saldo.
5. Requisição volta do "Quitado" ao status anterior (teste: 7 → 5).
- Quitar de novo (inclusive em lote) recria os repasses ligados à ficha, a ficha aponta para o novo extrato e a conta do cliente é recriada **com o valor e o vencimento originais** (`LevantamentoDesquitarTest.php:93-107`).

### RN-LEV-039 — "Conta com pagamento"
`contaComPagamento` (`:186-194`): alguma parcela com `dt_pagamento` ou `extrato_id`, ou `saldo` não nulo e ≠ `valor`, ou algum extrato apontando para a parcela.

### RN-LEV-040 — Desfazer o financeiro
`motivoBloqueio` (`:713-737`), em ordem:
1. Sem ficha → "Este pagamento não tem financeiro gerado."
2. Alguma conta do cliente com pagamento → "A conta a pagar ao cliente já foi paga (total ou parcialmente). Estorne o pagamento ao cliente antes de desfazer."
3. Conta a receber com pagamento (sempre, pois nasce quitada; regra de 29/10/2026, commit f9efd59) → "A conta a receber nº N deste levantamento está quitada (total ou parcialmente). Estorne/desquite o recebimento da conta a receber antes de desfazer o financeiro."
4. Algum repasse da ficha já pago → mensagem ESTORNE_PRIMEIRO.
`desfazer` (`:587-639`): trava a Etapa 3; revalida; coleta contas (receber + todas do cliente); estorna repasses de cada extrato da receber; zera extrato_id das parcelas; apaga extratos da receber; recalcula saldos; apaga ajustes, `lancamento_profissional`, parcelas, `conta_profissional`, a ficha e as contas (pagar antes de receber, por causa de `conta_origem_id`); reavalia o status da requisição. Depois pode gerar de novo.
- **Casos (`LevantamentoDesfazerTest.php`):** recém-gerado → bloqueado "Estorne/desquite…", clique mostra o aviso sem pergunta; desquitado → desfaz, saldos [0,0], 0 contas, 0 extratos, pode gerar de novo; extrato descompensado depois → saldo volta pelo não compensado; gerado não compensado → saldo [0; 12.019,57] e volta a [0,0]; conta do cliente paga ou paga em parte (saldo 4.000 + extrato de saída 5.256,45) → bloqueado e nada muda (saldo esperado 6.763,12 = 12.019,57 − 5.256,45).

### RN-LEV-041 — Parcelas anteriores à publicação (23/10/2026)
- Migração `2026-10-23-parcelas-anteriores-sem-repasse.sql`: na **primeira** execução cria `lancamento.anterior_publicacao` (default false) e marca **true** todas as parcelas de contas tipo 1 e 3 (a receber) existentes.
- Parcela marcada **não gera repasse** ao ser quitada (`RepasseColaboradorService.php:127`), mesmo com colaboradores.
- `exigirSemParcelaAnteriorAberta(contrato)` (`ContratoFinanceiroService.php:21-35`): contrato com parcela a receber marcada, não paga e não cancelada → bloqueia o Gerar financeiro do contrato e do levantamento: "Este contrato tem N parcela(s) a receber em aberto lançada(s) antes da atualização do sistema (conta nº A, nº B). O financeiro deste contrato continua pelo modo antigo: o "Gerar financeiro" só fica disponível depois que essas parcelas forem quitadas." Parcelas novas nascem false.

### RN-LEV-042 — Liberação do repasse das parcelas anteriores (06/11/2026)
`RepasseParcelasAnterioresService::executar(aplicar, contas=[])` (commit 4cbf310), rodado uma vez pela CLI `2026-11-06-repasse-parcelas-anteriores.php` (sem `--aplicar` = simulação com rollback; recusa execução via web com 404). Seleciona parcelas a receber marcadas, não canceladas ('S'/'T'), **não pagas ou pagas a partir de 23/10/2026** (CORTE). Para cada:
1. Garante colaboradores (origem): já tinha `lancamento_profissional` → `ja_tinha`; senão de `conta_profissional` → `conta`; senão do `contrato_repasse` se somar 100 (±0,011) → `contrato`; senão conta de atendimento com profissional → 100% para ele (`profissional`); senão `nenhum`. Se a origem não é `conta`, grava também `conta_profissional` (para a edição da conta não apagar). Divisão em centavos: cada um `round(centavos × %/100)`, **o escritório** (ou o último) fica com o resto (`dividir`, `:329-348`).
2. Tira a marca.
3. Não paga: se `saldo` < valor e > 0, grava `recebido_sem_repasse = valor − saldo` (a quitação repassa só a proporção restante); aviso se houver recebimento parcial no extrato ≥ corte.
4. Paga (≥ 23/10): gera agora o repasse daquele recebimento como quitação (sem extrato → aviso e pula).
5. Religa contas a pagamentos de contrato fixos `RELIGAR = [1144 => 1233, 1148 => 1682]` (correção de dados pontual; só se mesmo contrato e parcela sem ligação).
- Relatório: parcelas, em_aberto, valor_em_aberto, recebidas, colaboradores por origem, sem_colaborador, parciais, repasses, avisos, aplicado.
- **Casos (`RepasseParcelasAnterioresTest.php`):** simulação não tira a marca; aberta 1.000 (Sociedade 30/JAC 50/JUAN 20) → quitada gera JAC 500, JUAN 200; sem colaborador, contrato, 100,01 → JAC **50,01**, Sociedade 30,00, JUAN 20,00 (Σ 100,01; centavo de arredondamento ficou com JAC porque 5.000,5 → 5.001, e o escritório absorveu o resto); atendimento 300 → 100% ao profissional (300); recebida em parte (saldo 400 de 1.000) → recebido_sem_repasse 600, quitação gera só 40%: JAC 200, JUAN 80; recebida após o corte → gera JAC 500/JUAN 200 (700) e rodar de novo não repete; paga em 01/10/2026 → fica de fora e marcada.

### RN-LEV-050 — Prestação de contas: disponibilidade
`disponivel(ficha)` = regra ≠ SOMENTE_HONORARIOS **e** Z > 0 (`LevantamentoPrestacaoContasService.php:16-19`). Sem prestação: "Este financeiro não tem valor ao cliente: não há prestação de contas a enviar."; sem ficha: "Este pagamento não tem financeiro gerado."

### RN-LEV-051 — Linhas da prestação de contas (valores da ficha)
`dados()` (`:47-112`), 3 quadros:
1. "Cálculos Homologados (bruto)" = `requisicao_pagamento_cliente.valor` (só se > 0); "Valor Atualizado para Depósito (bruto)" = round2(N + saldo_bruto).
2. "Valor Depositado (atualizado)" = N; se a ficha tem descontos detalhados: "Desconto Previdenciário (-)", "Desconto Assistencial (-)", "Desconto IRRF (-)"; senão "Descontos Legais (-)" = S; "Desconto de Honorários Contratuais (-)" = U (só se > 0); "Líquido Cliente na data do Depósito" = V.
3. "Líquido Honorários Levantado (atualizado)" = **AA** (só se > 0); "**Líquido Cliente Levantado (atualizado)**" = Z (negrito).
Desconto zerado aparece como "-". Valores "R$ 1.234,56".
- **Caso (PrestacaoContasTest.php, ID 14):** N 17.908,21; MLE 16.599,09; requisitado 15.140,76; saldo 0; T 20; NF 16; Y 16.842,59; descontos 1.101,25 / 207,87 / 0 (Σ 1.309,12 = S). Saídas: Cálculos Homologados 15.140,76; Atualizado 17.908,21; Depositado 17.908,21; Prev. 1.101,25; Assist. 207,87; IRRF "-"; Honorários 3.581,64 (U = 3.581,642); Líquido Cliente no depósito 13.017,45 (V = 13.017,448); Líquido Honorários Levantado 3.634,18 (Y×U/W = 3.634,182822); Líquido Cliente Levantado **13.208,41**. Descontos que não somam (IRRF 10) → "não batem"; IRRF faltando → "IRRF". Sucumbência → sem prestação; gerar PDF recusa "não há prestação".

---

## 5. Fluxos de trabalho e máquinas de estado

### 5.1 Ciclo do financeiro de um pagamento
```mermaid
stateDiagram-v2
  [*] --> SemDeposito: Etapa 3 sem depósito/MLE
  SemDeposito --> Elegivel: depósito, bruto>0, MLE>0
  Elegivel --> Gerado: Gerar financeiro (receber quitada + cliente aberto + repasses + ficha; rpc -> Quitado)
  Gerado --> RecebimentoDesquitado: desquitar a conta a receber (se cliente e repasses não pagos) — apaga repasses e contas do cliente, rpc volta ao status anterior
  RecebimentoDesquitado --> Gerado: quitar de novo (total) — recria repasses e conta do cliente (vencimento original)
  RecebimentoDesquitado --> ParcialRecebido: pagamento parcial — repasses e conta do cliente proporcionais
  ParcialRecebido --> Gerado: quitação do restante
  RecebimentoDesquitado --> Elegivel: Desfazer financeiro (apaga tudo)
  Gerado --> ClientePago: conta do cliente paga (total/parcial) — bloqueia desquitar e desfazer
  ClientePago --> Gerado: desquitar o pagamento ao cliente
```

### 5.2 Repasse a colaborador
```mermaid
stateDiagram-v2
  [*] --> APagar: recebimento gera conta a pagar (repasse_colaborador)
  APagar --> Pago: quitação individual ou em lote (Contas a pagar; módulo 06)
  Pago --> APagar: desquitar / desfazer lote
  APagar --> [*]: desquitar o recebimento de origem (conta apagada)
  Pago --> Pago: desquitar o recebimento é recusado ("Estorne o pagamento ao colaborador antes")
```

### 5.3 Efeitos colaterais da geração
Conta a receber + parcela + extrato + saldo da conta-caixa; `conta_profissional` + `lancamento_profissional`; conta a pagar ao cliente + parcela + `levantamento_conta_cliente`; ficha + repasses da ficha; contas a pagar dos colaboradores + `repasse_colaborador`; status do cliente da requisição. Nenhuma mensagem (WhatsApp/e-mail) é enviada.

---

## 6. Integrações e processos automáticos
- Nenhuma API externa, webhook ou cron.
- Script CLI único: `app/database/migrations/2026-11-06-repasse-parcelas-anteriores.php` (simula por padrão; `--aplicar` grava; carrega `tests/bootstrap.php`; usuário de sessão 1).
- Arquivos gerados em `tmp/`: `prestacao_contas_{etapa3}_{uniqid}.pdf|.docx`, `repasses_colaboradores_{uniqid}.pdf|.xls`; download com nome sem acento (`Prestacao_de_contas_{Cliente}.pdf`, `Repasses_colaboradores_AAAAMMDD.pdf`). Não são apagados depois (§11).
- Imagens: logo do cadastro do escritório (`escritorio.logo_documento`) ou cabeçalho padrão `app/images/prestacao_contas_cabecalho.jpg`.

---

## 7. Permissões, visibilidade e multi-escritório
- Programas criados (`2026-10-13...sql:147-165`, `2026-10-15...sql:60-72`): BeneficiarioCreditoList/Form, ParceriaLevantamentoList/Form (grupos de ParceirosHeaderList); LevantamentoFinanceiroForm/View (grupos de RequisicaoPagamentoListagemHeaderList ∪ ContaFormView); RepasseColaboradorList, RepasseColaboradorPagarForm (grupos de ContaPagarList; o segundo não existe mais como tela — pagamento é pelo lote).
- Gerar/desfazer exigem `SystemPermission::checkPermission('LevantamentoFinanceiroForm')`, checado também no servidor no desfazer (`LevantamentoFinanceiroView.php:83,107`). **O `onGerar` não revalida a permissão** — só o botão some (§10).
- Escritório: as contas usam o escritório do contrato. **Não há filtro por escritório nem por profissional** nas telas do módulo: qualquer usuário com acesso à lista de repasses vê os repasses de todos (§10, §12).
- A pessoa "do escritório" (CNPJ = CNPJ do escritório da conta) não recebe conta a pagar de repasse.

---

## 8. Relatórios, exportações e documentos gerados

### 8.1 Prestação de contas ao cliente (PDF A4 retrato via Dompdf, dpi 128; Word .docx via PhpWord, Calibri 11)
Conteúdo (`LevantamentoPrestacaoContasService.php:115-263`): logo; "Ilmo(a) Sr(a)" / **nome do cliente** / "CPF: 000.000.000-00" ou "CNPJ: …" (ou "CPF/CNPJ: {texto}"); **"Processo {número do pagamento} ({número do principal})"** (principal só se diferente); "Objeto: {assunto}" (assunto do processo do pagamento ou do principal); dois parágrafos fixos ("Temos a satisfação de comunicar que ocorreu a liberação do depósito judicial realizado no processo em epígrafe." / "Nos termos dos cálculos apurados nos autos, Vossa Senhoria faz jus à importância líquida atualizada conforme o seguinte:"); os 3 quadros de RN-LEV-051 (notas "(bruto)"/"(atualizado)" em letra menor); texto "Por gentileza, informe os dados bancários … em até 2 (dois) dias úteis, contados do envio dos dados bancários:"; caixa "DADOS BANCÁRIOS PARA CRÉDITO" com linhas em branco (Banco, Agência/Conta, Tipo de Conta, Chave PIX*, Tipo de Chave) e nota "* Em caso de pagamento via PIX, será descontado do valor a ser creditado o montante correspondente à respectiva tarifa bancária."; "Atenciosamente,"; nome do escritório em maiúsculas (padrão "Curciol Sociedade de Advogados" se não houver); rodapé com endereço, número, bairro, cidade/UF, CEP 00000-000 | telefone (00) 0000-0000 ou (00) 00000-0000 | e-mail. A carta **não muda** se cadastros mudarem depois (valores da ficha), exceto nome/CPF/endereço/assunto, lidos na hora.

### 8.2 Relatório de repasses a colaboradores (PDF A4 paisagem dpi 110; Excel .xls)
Mesmos filtros da tela (cortina + cabeçalho), **sem limite de linhas**. Agrupado por colaborador (ordem por nome, recebimento, id): Recebido em | Origem | Vencimento | Valor | Situação ("A pagar" / "Pago em dd/mm/aaaa" + " - compensado"). Subtotal por colaborador: "A pagar R$ x · Pago R$ y · Total R$ x+y". Total geral idem. Cabeçalho com a descrição dos filtros (ex.: "Colaborador: X · Processo: N (e filhos) · Pagos · Recebimento: 01/02/2026 a 28/02/2026") e "emitido em dd/mm/aaaa hh:mm". Vazio: "Nenhum repasse encontrado com os filtros informados." Excel colunas: Colaborador, Recebido em, Origem, Vencimento, Valor, Situação; linhas "Subtotal {nome}" e "Total geral". Nomes normalizados em NFC.
- **Texto de origem** (`origem()`, `RepasseColaboradorService.php:325-341`): partes unidas por " · ": cliente (rpc da ficha, senão 1º cliente do contrato, senão pessoa da receber); "Processo {nº}"; e então: "Requisição {tipo} (depósito de dd/mm/aaaa)" se há requisição; senão "Contrato {nº} - parcela n/N"; senão "Agendamento nº N"; senão a descrição da receber (+ parcela n/N).
- Caso (`RepasseColaboradorTelaTest.php`): 4 repasses de 464,20, 2 pagos em lote → aberto 928,40 e pago 928,40.

---

## 9. Casos de borda e comportamentos não óbvios
1. **MLE = líquido (W)**: o sistema não pede P/Q/R para calcular; S = N − MLE. Os descontos detalhados servem só à carta (decisão 13/10, `docs/spec-gerar-financeiro-levantamento.md` §3 e commit 03aabd8).
2. **U incide sobre o bruto N** (antes dos descontos), conforme a planilha; Z + AA = Y sempre.
3. **Na carta, "Líquido Honorários Levantado" mostra AA** (antes do custo de NF), herdado da planilha; a análise de 02/10 apontou que o rótulo deveria corresponder a AD (`docs/analise-financeiro-levantamentos.md:53-55`). Ver §12.
4. A sobra de centavos pode ser **negativa** (o receptor perde centavo) e é toda de um só participante; com muitos participantes e AD pequeno o cálculo falha em vez de descartar centavos (caso 12).
5. Participantes com repasse 0,00 não geram linha na ficha nem na conta.
6. A pessoa-escritório recebe a sua parte só como "receita" (linha em `lancamento_profissional`), sem conta a pagar.
7. **Histórico das regras de tempo**: até 22/10 "levantamento + 30 dias" (planilha); 22/10 data exata em meses completos; 13/11 cascata → 3 períodos (fichas antigas guardam `fator_d`); 16/11 dias corridos (commit e3451ec). Fichas antigas **não são recalculadas**. Diferenças medidas: cerca de 1 mês em 190–225; centavos a poucos reais por colaborador (`docs/parcerias-tempo-2026-11-13/RESUMO-DATA-LEVANTAMENTO.md`).
8. A data padrão do levantamento é a do **deferimento do MLE**, não a do depósito.
9. "Atual: R$ …" (valor × Y/MLE) é só exibição.
10. Repasses gerados no levantamento nascem como **quitação** (o recebimento é total na geração).
11. Quitar de novo após desquitar religa os repasses à ficha pelo `conta_receber_id` e atualiza `ficha.extrato_id` só se estava NULL.
12. `extrato_recebimento_id` sem FK; contas do cliente antigas sem extrato são achadas pela parcela recebida (`estornarClientePorRecebimento`, `:280-283`).
13. Pessoas provisórias "ALLIANCE"/"ESTRUTURA" foram trocadas pelos cadastros reais (ESTRUTURA → uma imobiliária, "provisório; deve ser trocado") em todas as tabelas (`2026-10-20-parceiros-alliance-estrutura.sql`).
14. Parcerias do agendamento: só fixas e só as que incluem o dono da agenda.
15. Nomes com acento decomposto (NFD) no banco: comparações sempre em NFC.
16. Mesmo dia depósito/levantamento é aceito; levantamento hoje aceito; futuro recusado.
17. Desfazer não é possível com o recebimento quitado — o usuário precisa desquitar antes (dois passos).

---

## 10. Vulnerabilidades e riscos de segurança
| Severidade | Descrição | arquivo:linha | Recomendação |
|---|---|---|---|
| Alta | `onGerar` não verifica permissão no servidor (só o botão some); qualquer usuário que acesse a classe pode gerar financeiro por URL | `LevantamentoFinanceiroForm.php:429-450` | Checar permissão "gerar levantamento" no endpoint/serviço |
| Alta | Sem controle por escritório/profissional: lista e relatório de repasses mostram todos os colaboradores e valores; financeiro de qualquer pagamento acessível por `etapa3_id` | `RepasseColaboradorList.php:44-56`; `LevantamentoFinanceiroView.php:29-41` | Autorização por escritório e por perfil; colaborador só vê os próprios repasses |
| Média | SQL montado por concatenação com ids inteiros (`implode` de ints, `(int)` casts) — seguro hoje por casts, frágil | `LevantamentoFinanceiroService.php:605-627`; `RepasseColaboradorService.php:496,510`; `LevantamentoContextoService.php:178,190-205` | Sempre parâmetros (`= ANY($1)`) |
| Média | Dados de identificação de pessoas e ids fixos no código/migração (nomes de sócios, ids 1144/1233/1148/1682, grupo 6, opção 3) | `RepasseColaboradorService.php:26-31`; `RepasseParcelasAnterioresService.php:198`; migrações | Configuração/flags no banco (pessoa-escritório, ordem por parceria) |
| Média | Arquivos de prestação de contas (com nome, CPF, valores) ficam em `tmp/` com nome previsível parcial e nunca são apagados | `LevantamentoPrestacaoContasService.php:135,206` | Gerar em memória/stream; storage privado com expiração |
| Baixa | Script CLI de dados carrega bootstrap de testes e fixa `userid=1` | `2026-11-06-repasse-parcelas-anteriores.php:7-9` | Migração de dados versionada com usuário de sistema e log |
| Baixa | `htmlspecialchars` aplicado ao nome no TTextDisplay; no novo sistema garantir escape em todo conteúdo dinâmico (nomes em PDFs/HTML) | `LevantamentoFinanceiroForm.php:78` | Escape padrão do framework |

---

## 11. Performance e melhorias sugeridas
- **N+1** na lista de parcerias (contagem por linha, `ParceriaLevantamentoList.php:104-107`) e em `exigirNomeUnico` (carrega todas as parcerias, `ParceriaLevantamentoForm.php:584-595`) — usar índice único em `lower(unaccent(nome))`.
- `onSimular` recarrega o contexto (várias consultas + família de processos) a cada mudança de campo; `simular` carrega de novo — cachear o contexto por requisição ou calcular no cliente com a mesma biblioteca e revalidar no servidor.
- `RepasseColaboradorService::listar` sem paginação no banco (a tela corta em 500 em memória) e com subconsultas correlacionadas por linha (tipo de requisição, 1º cliente do contrato).
- Lógica de divisão de centavos duplicada em 5 lugares com regras **diferentes** (levantamento: round por participante + sobra ao receptor; `dividirParcela`: centavos inteiros, Curciol ou último; `dividir` das anteriores: escritório ou último, receptor calculado como resto; JS do agendamento; rateio de acréscimo: último fica com o resto). Centralizar numa função única e explícita.
- Tipos `double precision` em `lancamento_profissional`, `contrato_repasse`, `lancamento_profissional_ajuste` → `NUMERIC(14,2)`/`NUMERIC(12,8)`.
- Ordem fixa por nome de pessoa → usar sempre a `ordem` da parceria/conta.
- "Pessoas Curciol" por CNPJ/nome → FK explícita do escritório para a pessoa.
- Prestação de contas: a tela pode oferecer "enviar ao cliente" (hoje só download).
- UX: desfazer exige desquitar antes; considerar um assistente "Desfazer tudo" que faça os dois passos com uma confirmação, se o negócio aceitar.

---

## 12. Dúvidas abertas para o negócio
1. **Rótulo "Líquido Honorários Levantado" na prestação de contas.** Contexto: a carta mostra AA (honorários antes do custo de NF), como na planilha; a análise de 02/10 sugeriu que "líquido" seria AD. Hoje: AA (`LevantamentoPrestacaoContasService.php:95`). Opções: (a) manter AA e trocar o rótulo para "Honorários Levantados"; (b) mostrar AD. Muda o valor impresso ao cliente.
2. **Quem recebe a sobra de centavos quando a Curciol não participa.** Hoje o levantamento usa o participante marcado; a divisão da parcela do contrato usa o **último**; a liberação das anteriores usa o escritório ou o último; o rateio de acréscimo usa o último. Opções: unificar em "marcado na parceria" ou em "último". Muda os centavos de cada colaborador.
3. **Visibilidade dos repasses.** O código não restringe: qualquer usuário com acesso vê todos os colaboradores. Opções: (a) só Financeiro vê tudo e cada colaborador vê os seus; (b) manter. Muda permissões e telas.
4. **Multi-escritório.** As parcerias e a lista de repasses não têm escritório. Se houver mais de um escritório operando, parcerias devem ser por escritório? Muda o modelo de dados.
5. **Parcelas anteriores à publicação ainda existentes.** A liberação de 06/11 tirou a marca das parcelas em aberto e pagas desde 23/10; as pagas antes de 23/10 continuam marcadas. O novo sistema precisa importar `anterior_publicacao`/`recebido_sem_repasse` e manter a regra, ou pode considerar o assunto encerrado? Muda a migração de dados e o cálculo do repasse na quitação.
6. **Regra de tempo para fichas novas e antigas.** Hoje dias corridos; fichas antigas guardam meses/cascata e não são recalculadas. Confirmar que o novo sistema só reproduz dias corridos (e exibe as fichas antigas como estão). Muda se for preciso recalcular.
7. **Mais de um levantamento por pagamento (D07 da spec de 02/10).** Hoje é 1 financeiro por Etapa 3 (índice único); um depósito sacado em duas vezes exige outro pagamento ou desfazer/refazer. Confirmar se é suficiente. Muda o modelo (1:N).
8. **Tarifa PIX e prazo de 2 dias úteis da carta** são só texto; o sistema não desconta tarifa nem controla prazo. Confirmar se deve continuar só texto.

---

## 13. Inventário de arquivos analisados
- **Telas:** `app/control/processos/LevantamentoFinanceiroForm.php`, `app/control/processos/LevantamentoFinanceiroView.php`, `app/control/financeiro/RepasseColaboradorList.php`, `app/control/configuracoes/ParceriaLevantamentoForm.php`, `app/control/configuracoes/ParceriaLevantamentoList.php`; trechos de `app/control/financeiro/ContaFormView.php` (desquitar, 760-860), `app/control/financeiro/ModalQuitarParcela.php` (ajustes, 36-46, 684-884); pontos de chamada listados por grep (ContaForm, ContaPagarForm, ContaPagarList, ContaReceberList, ExtratoList, ModalCancelarParcelas, ModalEditarParcelasAberto, ModalQuitarParcelaParcial, RequisicaoPagamentos, RequisicaoPagamentoVisualizacao/Aba, ContratoFormView, ModalContratoGerarFinanceiro).
- **Models:** `LevantamentoFinanceiro`, `LevantamentoFinanceiroRepasse`, `ParceriaLevantamento`, `ParceriaLevantamentoParticipante`, `RepasseColaborador`, `LancamentoProfissional`, `LancamentoProfissionalAjuste`, `ContratoRepasse`, `FinanceiroConfiguracao` (trecho).
- **Services:** `LevantamentoCalculoService`, `LevantamentoContextoService`, `LevantamentoFinanceiroService`, `LevantamentoPrestacaoContasService`, `ParceriaPercentualService`, `RepasseColaboradorService`, `RepasseColaboradorRelatorioService`, `RepasseParcelasAnterioresService`, `AgendamentoParceriaCampo`; trechos de `ContratoFinanceiroService` (21-75) e `RequisicaoQuitacaoService` (102-141).
- **Testes:** `tests/levantamento/LevantamentoCalculoTest.php`, `ParceriaPercentualTest.php`, `DiferencaCurciolTest.php`, `LevantamentoGerarTest.php`, `LevantamentoDesfazerTest.php`, `LevantamentoDesquitarTest.php`, `LevantamentoProtecaoTest.php`, `LevantamentoContextoTest.php`, `ParceriaAlteracaoTest.php`, `PrestacaoContasTest.php`, `RepasseColaboradorTest.php`, `RepasseColaboradorTelaTest.php`, `RepasseParcelasAnterioresTest.php`, `RegrasPublicacaoTest.php` (trechos). (Não há testes do módulo em `tests/processos/`.)
- **Docs:** `docs/analise-financeiro-levantamentos.md`, `docs/auditoria-financeiro-levantamentos.sql` (estrutura), `docs/plano-gerar-financeiro-levantamento.md` (restrições e decisões), `docs/spec-financeiro-levantamentos.md`, `docs/spec-gerar-financeiro-levantamento.md`, `docs/spec-repasse-colaborador.md`, `docs/parcerias-tempo-2026-11-13/DIAGNOSTICO.md`, `PLANO.md`, `RESUMO-DATA-LEVANTAMENTO.md` (o `prototipo-parceria.html` não foi lido).
- **Migrações:** `2026-10-13-levantamento-financeiro.sql`, `2026-10-14-levantamento-descontos.sql`, `2026-10-15-repasse-colaborador.sql`, `2026-10-20-conta-cliente-vencimento-repasse.sql`, `2026-10-20-parceiros-alliance-estrutura.sql`, `2026-10-22-parceria-previdencia.sql`, `2026-10-23-parcelas-anteriores-sem-repasse.sql`, `2026-10-29-agendamento-parceria.sql`, `2026-11-06-lancamento-recebido-sem-repasse.sql`, `2026-11-06-repasse-parcelas-anteriores.php`, `2026-11-13-parceria-periodos.sql`.
- **Esquema:** `E:\Projetos\Curciol Node\docs\banco\curciol-schema.sql` (grep das tabelas do módulo).
- **Outros:** `menu.xml`; `git log` dos serviços principais.
