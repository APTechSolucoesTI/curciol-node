# Módulo: 04 — Processos, publicações e prazos

> Fonte: `E:\Projetos\Curciol` (branch main = produção, commit cb1ef83). Toda afirmação cita a fonte como `caminho/arquivo.php:linha` ou `commit <hash>`.
> Nenhuma senha, token, chave ou dado pessoal real foi copiado. Onde o código tem segredo embutido, isso é apenas apontado (seção 10).
> Esquema confirmado em `E:\Projetos\Curciol Node\docs\banco\curciol-schema.sql` (só estrutura).

Siglas das regras: `PRC` (processo), `PRE` (pré-processo), `VIN` (vínculos/família), `PUB` (publicações/integração), `ETP` (etapas/palavras-chave), `PRZ` (prazos), `REQ` (requisição de pagamento), `POR` (portal), `CAD` (cadastros auxiliares).

---

## 1. Visão geral

**Propósito.** Controlar os processos do escritório (judiciais e extrajudiciais), inclusive o *pré-processo* (processo ainda não distribuído), as partes contrárias, os contratos que dizem de quem é o processo, os vínculos principal/incidente (família de processos), os andamentos, as **publicações** (intimações) baixadas automaticamente da API da AASP, a classificação automática das publicações em **etapas** (por palavras-chave), a **sugestão automática de prazo**, o controle de prazo/entrega da publicação, e a **requisição de pagamento** (requisitórios/MLE) por cliente do processo. Parte disso aparece para o cliente no portal (timeline e faixa de etapas).

**Atores.**
- Back-office (grupos Admin, Processos e demais com permissão nos programas; ver módulo 11-plataforma-acesso-portal). Não há regra por perfil dentro das telas deste módulo, exceto o botão "Gerar financeiro" (grupo Financeiro, módulo 07).
- Profissional (pessoa do grupo `Grupo::PROFISSIONAL` com `pessoa.chave_aasp`): é "dono" das publicações que vieram com a chave dele.
- Cliente no portal (somente leitura do que é liberado; login é do módulo 11).
- Processo automático (cron) de sincronização de publicações.

**Telas (classe → função).**
| Classe | Tipo | Função |
|---|---|---|
| `ProcessoList` | lista | Lista/filtra processos e pré-processos |
| `ProcessoForm` | formulário (abas) | Cadastro/edição de processo, pré-processo, partes contrárias, contratos |
| `ProcessoFormView` | visualização (abas) | Processo, Contratos, Vínculos, Andamentos, Parte contrária, Clientes, Tarefa, Requisição de pagamento; excluir |
| `ProcessoVinculoForm` | janela | Vincular principal/incidente |
| `ProcessoSeekWindow` | janela de busca | Escolher processo para vincular a uma publicação (nível PROCESSO ou PRINCIPAL) |
| `PreProcessoVincularList` / `PreProcessoVincularConfirmacao` | lista + confirmação embutidas na publicação | Converter pré-processo usando o número da publicação |
| `ProcessoSimpleList`, `ProcessosSimpleList`, `ProcessoListDesenvolvimento`, `ProcessoContratoPessoaSimpleList` | listas auxiliares | Listas embutidas / variante de desenvolvimento |
| `ContratoProcessoForm`, `ContratoProcessoSimpleList` | form/lista | Vínculo contrato↔processo (dono do contrato: módulo 05) |
| `EnvolvimentoForm/List` | cadastro | Envolvimento (polo) por tipo de processo |
| `AndamentoForm`, `AndamentoFormView`, `AndamentoSeekWindow` | form/visualização | Andamento manual do processo |
| `TipoAndamentoForm/List` | cadastro | Tipos de andamento |
| `ViewAndamentosPublicacoesProcesso` | lista | Aba "Andamentos" do processo (publicações + andamentos) |
| `ProcessoPublicacoesTimeLine` | timeline | Timeline do processo/família (back-office e portal) |
| `PrintPublicacaoProcessoList`, `PrintPublicacoesAndamentosProcesso` | relatório | Impressão de publicações/andamentos |
| `PublicacaoHeaderList` | lista | Caixa de entrada de publicações com contadores de status |
| `PublicacaoFormView` | visualização | Tratar uma publicação (processo, principal, prazo, tarefas, etapa) |
| `PublicacaoPrazoForm` | janela | Adicionar/alterar prazo ou data de entrega |
| `PublicacaoSugestaoPrazoFormView` | janela | Navegar e confirmar sugestões de prazo |
| `SincronizarPublicacoesAPIForm` | janela | Sincronização manual por período |
| `APIPublicacaoController` | serviço disfarçado de TPage | Integração AASP, vínculo automático, sugestão de prazo, classificação por etapa |
| `PublicacaoEtapaForm`, `PublicacaoEtapaHeaderList` | cadastro | Etapas + palavras-chave; botões "verificar" e "excluir verificação" |
| `ConfigBuscaPrazoForm/HeaderList` (configuracoes) | cadastro | Regras de sugestão de prazo (textos gatilho) |
| `ConfigBuscaAPartirForm/HeaderList` | cadastro | "A contar de" (dias a somar antes da contagem) |
| `AreaProcesso*`, `AssuntoProcesso*`, `Comarca*`, `Foro*`, `Vara*`, `Orgao*`, `Tribunal*`, `StatusProcessual*` | cadastros simples | Tabelas auxiliares |
| `MovimentacaoForm` (configuracoes) | formulário | Movimentação de **material** (estoque) — não tem relação com processos apesar do nome (`app/model/Movimentacao.php:21-24`) |
| `RequisicaoPagamentos` | wizard | Criar/editar requisição de pagamento (etapa 1) |
| `RequisicaoPagamentoVisualizacao` / `RequisicaoPagamentoVisualizacaoAba` | formulário grande | Etapas 1/2/3 por cliente, status, pagamentos (janela e aba do processo; código duplicado) |
| `RequisicaoPagamentoEtapa3Visualizacao`, `RequisicaoPagamentoCampos` | apoio | Pagamentos/descontos/trava de "Quitado" |
| `RequisicaoPagamentoListagemHeaderList`, `RequisicaoPagamentoRelatorioDinamico` | lista/relatório | Listagem e relatório dinâmico |
| `StatusRequisicaoPagamentoForm/HeaderList` | cadastro | Status da requisição (nome, cor) |
| `LevantamentoFinanceiroForm/View` | — | Fica no diretório, mas é do módulo 07 |
| `TarefaSimpleList` | lista | Tarefas do processo (módulo 10) |
| `Teste471` | tela de teste | Chama `vincularProcesso` manualmente; não deve existir no novo sistema |

Telas fora do diretório mas usadas pelo fluxo: `app/control/basico/PublicacaoAlterEtapaForm.php` (alterar etapa da publicação), `ProcessoPublicacoesForm.php` (campo "Complemento"/Informações adicionais), `ProcessosFormView.php`, `ProcessoViewHeaderList.php`, `ProcessosFormViewInterno.php` (portal; ver seção 7).

---

## 2. Entidades e dados

Convenções gerais: PK `id serial`; flags são `character(1)` com `'S'/'N'` (exceção: `gratuidade_processual` usa `'T'/'F'`). Muitas tabelas têm `data_criacao`, `criacao_user_id`, `data_modificacao`, `modificacao_user_id` (FK `system_users`), preenchidos pelo framework (`CREATEDAT/UPDATEDAT/CREATED_BY_USER_ID`). `Processo` usa `SystemChangeLogTrait` (auditoria de alterações, módulo 13). Nenhuma tabela do módulo tem soft delete.

### 2.1 `processo` (`app/model/Processo.php:5-58`)
| Campo | Tipo | Obrig. | Default | Significado |
|---|---|---|---|---|
| tipo_processo_id | int FK tipo_processo | sim | — (tela: JUDICIAL) | 1 = Judicial, 2 = Extrajudicial (`TipoProcesso.php:9-10`) |
| numero_cnj_numero | text | não (NULL no pré-processo) | — | Número CNJ (ou "Número" no extrajudicial). Índice único parcial `uk_processo_numero_cnj_numero` WHERE not null and btrim<>'' |
| numero_outro | text | não | — | Número em outro padrão |
| tribunal_id, foro_id, comarca_id, vara_id, orgao_id | int FK | não | — | Órgão só para extrajudicial; tribunal/foro/comarca/vara para judicial (só UI) |
| data_distribuicao_protocolo | date | não | — | "Data da distribuição" (judicial) / "Data do protocolo" (extrajudicial) |
| valor_causa | double precision | não | — | Valor da causa (usar `numeric(14,2)` no novo sistema) |
| area_id, assunto_id | int FK | não | — | Assunto filtrado pela área (`assunto.area_id`) |
| gratuidade_processual | char(1) | não | `'F'` | `'T'`=Sim, `'F'`=Não |
| status_processual_id | int FK | não | — | Filtrado por tipo de processo |
| responsavel_id | int FK pessoa | não | — | Profissional responsável (grupo PROFISSIONAL) |
| envolvimento_id | int FK | não | — | Polo/envolvimento, filtrado por tipo |
| observacao | text (HTML) | não | — | |
| exibir_cliente | char(1) | não | sem default no banco; tela `'N'`; wizard `'S'` | Exibir no portal |
| pre_processo | char(1) | — | `'N'` | `'S'` = pré-processo pendente |
| descricao_pre_processo | text (tela: 255) | obrig. se pré | — | Identifica o pré-processo; permanece após conversão |
| data_conversao | timestamp | — | — | Preenchido ao converter |
| conversao_user_id | int FK system_users | — | — | Quem converteu |

Estados (migração `app/database/migrations/2026-09-22-pre-processo.sql`): convencional = `pre_processo='N'` e `data_conversao IS NULL`; pré-processo pendente = `pre_processo='S'`; convertido = `pre_processo='N'` e `data_conversao NOT NULL`. Índice parcial `idx_processo_pre_processo` (pre_processo='S').

Relacionamentos 1:N de processo: andamento, conta (financeiro), contraparte (`contraparte.processo_id`, `pessoa_id`), contrato_processo, processo_vinculo (como principal e como incidente), publicacao, publicacao_movimentacao, tarefa, processo_publicacoes, requisicao_pagamento, requisicao_pagamento_etapa2/3 (`processo_filho_id`) (`Processo.php:404-519`).

`ProcessoIdentificado` (`app/model/ProcessoIdentificado.php`) é só um rótulo de combo: `"<numero> (#id)"`, ou `"<descrição> (#id)"` quando não há número, ou `"sem número e sem descrição (#id)"`.

### 2.2 `processo_vinculo` (`ProcessoVinculo.php`)
`processo_principal_id` (FK processo), `processo_incidente_id` (FK processo). Ambos anuláveis no banco. Sem unique, sem check de autovínculo, sem índice listado no schema (a spec menciona índices `idx_processo_vinculo_*`, que não aparecem no dump — confirmar). Forma árvore com possíveis ciclos, múltiplos pais, duplicatas e autovínculos (`app/service/ProcessoFamiliaService.php:7-14`).

### 2.3 `processo_publicacoes` — "ponte" da timeline (`ProcessoPublicacoes.php:21-26`)
| Campo | Tipo | Significado |
|---|---|---|
| processo_id | int NOT NULL FK | Processo |
| publicacao_id | int FK publicacao | Evento originado de publicação (exclusivo com andamento_id) |
| andamento_id | int | Evento originado de andamento manual |
| publicacao_etapa_id | int NOT NULL FK | Etapa do evento |
| date_log | timestamp | Data do evento (classificação ou data do andamento) |
| complemento | text | "Informações adicionais" exibidas na timeline (o escritório usa para identificar o item ao cliente) |
Sem índice em `processo_id` (`ProcessoFamiliaService.php:535-539`).

### 2.4 `andamento` (`Andamento.php:29-39`)
processo_id (NOT NULL), tipo_andamento_id (NOT NULL), data_andamento (timestamp), titulo (NOT NULL), texto, publicacao_etapa_id, etapa_verificada (char 1). `tipo_andamento`: nome.

### 2.5 `publicacao` (`Publicacao.php:27-48`; schema)
| Campo | Tipo | Origem/Significado |
|---|---|---|
| numero_arquivo | text | `numeroArquivo` da API (chave de deduplicação) |
| numero_publicacao | text | `numeroPublicacao` (chave de deduplicação) |
| titulo, texto, cabecalho, rodape | text | Conteúdo (texto é HTML) |
| processo_id | int FK processo | Processo vinculado |
| numero_unico_processo | text | Número extraído (seção 6.1) |
| numero_processo_principal | text | Número do principal extraído, se distinto |
| jornal_id | int FK jornal | Jornal (criado sob demanda pelo nome) |
| data_tratamento | timestamp | `jornal.dataTratamento` |
| data_disponibilizacao | date | `jornal.dataDisponibilizacao_Publicacao` — base da contagem de prazo |
| termo_ref_data | text | `jornal.termoReferenciaData` |
| prazo | date | Prazo fatal definido (manual ou sugestão confirmada) |
| confirma_prazo | char(1) | default `'N'`; `'S'` = "confirmado: sem prazo" |
| data_entrega | date | Data de entrega (tarefa concluída) |
| publicacao_etapa_id | int FK publicacao_etapa | Etapa classificada |
| etapa_verificada | char(1) | `'N'` na importação; `'S'` = conferida por humano (só então aparece ao cliente) |
Índices: apenas trigram em `titulo`. **Não há** índice em `numero_unico_processo`, `processo_id`, nem unique em (`numero_publicacao`,`numero_arquivo`).

### 2.6 Tabelas satélite de publicação
- `jornal` (nome).
- `publicacao_profissional` (publicacao_id NOT NULL, profissional_id NOT NULL → pessoa, codigo_relacionamento text) — de qual chave AASP a publicação veio.
- `publicacao_movimentacao` (publicacao_id, descricao, processo_id, tarefa_id, data_criacao, criacao_user_id) — histórico textual da publicação ("Publicação sincronizada.", "Processo vinculado.", "Prazo adicionado." etc.).
- `publicacao_sugestao_prazo` (publicacao_id NOT NULL, config_busca_prazo_id NOT NULL, resultado_busca text NOT NULL = texto com o gatilho destacado).
- `view_publicacao` (view): publicação + LEFT JOIN processo, jornal, envolvimento, tribunal, foro, comarca, assunto, área, responsável (`pessoa.nome AS responsavel`), status processual, vara, órgão, tipo, etapa (`etapa_nome AS etapa`) (schema linha 4180).

### 2.7 Etapas
- `publicacao_etapa` (`PublicacaoEtapa.php:25-36`): etapa_nome, ordem_prioridade (int; único pela tela), detalhamento (text, mostrado na timeline/balão), descricao ("O que acontece nesta etapa?", obrigatório; texto voltado ao cliente), cor (única pela tela), judicial (`'S'/'N'`), extrajudicial (`'S'/'N'`), padrao_pre_processo (default `'N'`). Índices únicos parciais `uk_publicacao_etapa_padrao_judicial` e `_extrajudicial`: no máximo uma etapa padrão por trilha.
- Constante `PublicacaoEtapa::TESTE = '3'` (sem uso relevante).
- Ids com significado fixo no código: **1** = etapa padrão "sem classificação" usada quando nenhuma palavra casa (`APIPublicacaoController.php:605`); **1 e 10** = nunca aparecem ao cliente (`ProcessoFamiliaService.php:60`, `processo_view`); **8 e 2** = etapas de abertura extrajudicial, **15 e 16** = abertura judicial (`ProcessoFamiliaService.php:66`). O novo sistema deve trocar ids fixos por flags no cadastro (ver dúvida 12.3).
- `etapa_palavras_chaves` (publicacao_etapa_id, palavra_chave).
- Exclusão bloqueada se houver processo_publicacoes, publicacao, etapa_palavras_chaves ou andamento usando a etapa — mensagem "Não é possível deletar este registro pois ele está sendo utilizado em outra parte do sistema" (`PublicacaoEtapa.php:444-468`). O mesmo padrão vale para `ConfigBuscaAPartir`, `ConfigBuscaPrazo`, `TipoPrazo`, `RequisicaoPagamento`, `RequisicaoPagamentoCliente`, `StatusRequisicaoPagamento`, `TiposRequisicaoPagamento`.

### 2.8 Configuração de prazo
- `config_busca_a_partir` (nome varchar(255) NOT NULL, add_dias int NOT NULL). Combo exibido como `"{nome} - Adicionar {add_dias} dias"` (`ConfigBuscaPrazoForm.php:42`).
- `config_busca_prazo` (titulo varchar(255) NOT NULL, prazo int NOT NULL, tipo_prazo_id int NOT NULL, config_busca_a_partir_id int NOT NULL, pont int default 0 = popularidade).
- `config_busca_prazo_texto` (config_busca_prazo_id, texto) — textos gatilho (1:N, `TFieldList` de `TText`).
- `tipo_prazo` (nome): `UTIL = 1`, `CORRIDO = 2` (`TipoPrazo.php:15-16`).

### 2.9 Cadastros auxiliares (`CAD`)
`tribunal`, `foro`, `comarca`, `vara`, `orgao`, `area` (nome); `assunto` (area_id, nome, descricao); `status_processual` (tipo_processo_id, nome); `envolvimento` (tipo_processo_id, nome); `tipo_processo` (nome; ids 1/2 fixos). Todos com auditoria de usuário/data.

### 2.10 Views
- `processo_view` (migração `2026-09-23-pre-processo-ajustes.sql`): uma linha por (processo × cliente do contrato) — `JOIN contrato_processo JOIN contrato_pessoa JOIN pessoa` (processo sem contrato não aparece), LEFT JOIN área/assunto/responsável; `ultima_etapa_id/ultima_etapa` = movimentação verificada mais recente por data (publicação: `data_disponibilizacao`; andamento: `data_andamento`), excluindo etapas 1 e 10; colunas pre_processo, descricao_pre_processo, data_conversao.
- `view_andamentos` (`ViewAndamentos.php`): união publicações/andamentos por processo (titulo, texto, dt, numero, tipo, jornal_tipo, origem, publicacao_etapa_id, etapa_verificada).

### 2.11 Requisição de pagamento
| Tabela | Campos | Notas |
|---|---|---|
| `requisicao_pagamento` | processo_id, tipos_requisicao_pagamento_id, auditoria | Cabeçalho (1 por processo/tipo) |
| `tipos_requisicao_pagamento` | nome, descricao | Id **3 = MLE** (fixo no código `RequisicaoPagamentoVisualizacao.php:767`, `RequisicaoPagamentos.php:906`) |
| `requisicao_pagamento_cliente` | pessoa_id NOT NULL (cliente), entidade_devedora_id NOT NULL (pessoa do grupo Parte Contrária), requisicao_pagamento_id NOT NULL, status_requisicao_pagamento_id NOT NULL, valor double, obs, conta_indicada_mle varchar(255), data_base date, data_requerimento timestamp, data_criacao **date**, status_antes_quitado_id | Uma linha por cliente da requisição |
| `requisicao_pagamento_etapa2` | requisicao_pagamento_cliente_id, processo_filho_id, data_deferimento_expedicao_requisitorio, protocolo_depre_entidade_devedora (gravado como **data**), numero_depre_entidade_devedora, numero_ordem | Expedição do requisitório (não existe para MLE) |
| `requisicao_pagamento_etapa3` | requisicao_pagamento_cliente_id NOT NULL, processo_filho_id NOT NULL, numero_ciclo, data_deposito, valor_bruto_depositado, valor_mle, desconto_previdenciario/assistencial/irrf numeric(14,2), conta_indicada_mle, data_pedido_mle, data_deferimento_mle, saldo_bruto, data_base_saldo, possui_saldo | Pagamentos (um por ciclo) |
| `status_requisicao_pagamento` | nome, cor | Status "Cadastrado(a)" (inicial) e "Quitado(a)" reconhecidos **pelo nome** |
| `requisicao_pagamento_listagem` (view) | requisicao_pagamento_id (PK), numero_processo, tipo_requisicao, cliente, status, datas, pessoa_id | Listagem |

---

## 3. Telas e funcionalidades

### 3.1 `ProcessoList` (`app/control/processos/ProcessoList.php`)
- Filtros (cortina): tipo de processo; número CNJ (ilike sem acento); **Situação** (Todos / Somente pré-processos pendentes / Somente processos definitivos → `pre_processo='S'`/`'N'`) (`:109-113`, `:893-902`); descrição do pré-processo (ilike); área; assunto; status processual (combo dependente do tipo); responsável (multi); cliente (via contrato_processo→contrato_pessoa); parte contrária (via contraparte) (`:981-986`).
- Filtros no cabeçalho da grade: tipo, número (procura em `numero_cnj_numero || ' ' || numero_outro`, `:956`), área, assunto, status, cliente por nome, contraparte por nome, responsável por nome (só pessoas com `tipo_profissional_id = 1`, `:992-1003`).
- Colunas: indicador "é principal" (bolinha verde se **não** é incidente de ninguém, cinza se é, `:202-211`); tipo; número (pré-processo: selo "PRÉ-PROCESSO" + descrição, sem número: `-`, `:283-293`); clientes (nomes dos clientes dos contratos, ordenados por percentual); partes contrárias; área; assunto; responsável (só se `tipo_profissional_id = 1`); status; indicador "tem incidentes" (verde se é principal de alguém).
- Ordem padrão: `CASE WHEN numero_cnj_numero IS NULL THEN 0 ELSE 1 END, numero_cnj_numero` ASC — pré-processos primeiro (`:19`, `:1056-1076`). 20 por página. Ação "Visualizar" → `ProcessoFormView`. Exportações CSV/XLS/PDF/XML (padrão do framework).
- Filtros guardados na sessão (`ProcessoList_filter_data`).

### 3.2 `ProcessoForm` (`app/control/processos/ProcessoForm.php`)
Abas: "Informações cadastrais", "Parte contraria", "Contratos".
- Campos (`:51-99`, `:233-253`): Id (somente leitura); "Exibir processo para o cliente" (switch S/N, default N); "É um pré-processo?" (switch S/N, default N); "Descrição do pré-processo" (máx 255, placeholder "Ex.: Reclamação trabalhista — João da Silva"); Tipo de processo (obrigatório, default JUDICIAL); Envolvimento (combo dependente do tipo); Número padrão CNJ; Número outro padrão; Tribunal; Foro; Órgão; Comarca; Vara; Valor da causa (2 decimais, `,` decimal, `.` milhar); Área → Assunto (dependente, `:401-421`); Data da distribuição (dd/mm/yyyy); Status processual (dependente do tipo); Responsável (busca ≥3 letras, grupo PROFISSIONAL); Gratuidade (Sim=T/Não=F, default F); Observação (HTML); auditoria (somente leitura). Aba Parte contrária: lista de pessoas do grupo CONTRAPARTE. Aba Contratos: busca de contrato (`ContratoSeekWindow`), grade com editar/excluir.
- Comportamento dinâmico por tipo (`onSelectTipoProcesso`, `:423-535`): **Extrajudicial** → rótulo "Número:" e "Data do protocolo:"; esconde número outro, tribunal, foro, comarca, vara, valor da causa, gratuidade; mostra Órgão. **Judicial** → o inverso, esconde Órgão.
- Camada de pré-processo, sempre aplicada por último (`aplicarEstadoPreProcesso`, `:564-604`): chave ligada → esconde e **limpa** número CNJ e número outro, rótulo da descrição fica vermelho. Processo convertido → esconde o campo descrição (valor preservado).
- Parâmetros de entrada (vindos de publicação ou de "Criar incidente"): `publicacao`, `vinculo` (`PRINCIPAL`/`INCIDENTE`), `principal_id`, `numero_processo`, `foro_id`, `vara_id`, `area_id`, `comarca_id`, `assunto_id`, `tribunal_id` (`:175-185`). Com `principal_id`, `onShow` copia do principal: tipo, tribunal, foro, comarca, vara, órgão, data distribuição, valor, área, assunto, gratuidade, status, responsável, envolvimento, observação, partes contrárias e contratos (`:1073-1138`). Se o principal não existe: "Processo principal não encontrado {id}."
- `onSave`: ver RN-PRC-001…010.
- Pós-gravação: veio de publicação → fecha painel e volta para `PublicacaoHeaderList`; veio de "Criar incidente" → abre `ProcessoFormView` do principal na aba 2 (Vínculos); senão volta para `ProcessoList`. Toast "Registro salvo".

### 3.3 `ProcessoFormView` (`app/control/processos/ProcessoFormView.php`)
Abas: Processo, Contratos, Vínculos, Andamentos (carrega `ViewAndamentosPublicacoesProcesso`), Parte contraria, Clientes (`ProcessoContratoPessoaSimpleList`), Tarefa (`TarefaSimpleList`), Requisição de Pagamento (`RequisicaoPagamentoVisualizacaoAba` embutida).
- "Exibir para o cliente": "Sim"/"Não", ou "Não (oculto pelo processo <número>)" quando há ancestral oculto (`:45-56`).
- Aba Vínculos: botão "Adicionar principal" (bloqueado se já é incidente de alguém: "Não é possível adicionar mais de um processo principal.", `:503-526`); grade do principal (número, status, clientes, Excluir vínculo, Visualizar); botões "Adicionar incidente" (abre `ProcessoVinculoForm`) e "Criar incidente" (abre `ProcessoForm` com `principal_id`); grade dos incidentes.
- Excluir processo (`:570-623`) com confirmação; bloqueios: tem publicação → "Esse processo ja tem publicação e não pode ser removido!"; tem incidentes → "Esse processo possui incidentes e não pode ser removido!"; é incidente → "Esse processo é um incidente e não pode ser removido!"; tem contratos → "Esse processo possui contratos e não pode ser removido!". Se passar: apaga contrapartes e o processo. (Andamentos, tarefas, requisições não são checados: FK do banco barra ou não — ver 9.)

### 3.4 `ProcessoVinculoForm`
Janela "Vincular processos": principal e incidente (busca por número, ≥2 letras, obrigatórios). Parâmetro `tela`: `PRINCIPAL` (vindo do incidente) ou `INCIDENTE` (vindo do principal); o campo já conhecido fica oculto. Validações: mesmo processo → "Não é possível vincular um processo a ele mesmo."; tela PRINCIPAL e o incidente já tem principal → "Não é possível adicionar mais de um processo principal."; tela INCIDENTE e par já existe → "O processo informado já é um incidente deste processo." (`ProcessoVinculoForm.php` onSave). Não verifica ciclos nem se o incidente já tem outro pai quando a tela é INCIDENTE.

### 3.5 `PublicacaoHeaderList` (lista sobre `view_publicacao`)
- Colunas: Responsável; Jornal; indicador de processo vinculado (verde/cinza); Número do processo; Título (primeiros 200 caracteres, `;` vira quebra de linha); Data da disponibilização; Número do arquivo; Número da publicação; Prazo; Data de entrega; Etapa (rótulo com a cor da etapa, buscada **pelo nome**); bolinha "Etapa verificada" (verde S / vermelha N); **Status** (RN-PUB-020). Ordem padrão `data_disponibilizacao DESC`, 20 por página.
- Filtros por coluna (ilike sem acento; espaços viram `%` em responsável e título), busca global (responsável ou número).
- Botões com contadores (calculados no construtor, `:329-352`): "Não tratado (n)", "Adicionar tarefa (n)", "Em andamento (n)", "Prazos expirados (n)", "Prazo a expirar em 5 dias (n)"; "Limpar filtros", "Atualizar", "Imprimir" (`PrintPublicacaoProcessoList`), "Sincronizar" (`SincronizarPublicacoesAPIForm`), Exportar CSV/XLS/PDF/XML. Clique numa linha/ação → `PublicacaoFormView`.

### 3.6 `PublicacaoFormView`
Mostra número do processo, processo principal, prazo, etapa, data de entrega, complemento, cabeçalho/rodapé, texto; abas Descrição, Profissionais, Tarefas, Movimentações (com botão para abrir tarefa/processo da movimentação). Botões e visibilidade (`:325-466`, `:907-976`):
| Situação | Botões visíveis |
|---|---|
| Publicação **com** processo | "Ver processo"; se o processo tem principal: "Ver principal"; senão "Vincular principal" (abre `ProcessoSeekWindow` nível PRINCIPAL) |
| Publicação **sem** processo | "Criar processo" (sempre); "Vincular pré-processo" (só se nenhum processo tem o número da publicação); principal: oculto |
| Sem prazo | "Adicionar prazo", "Confirmar status - Sem prazo", "Sugestão de prazo"; "Remover prazo" oculto se `confirma_prazo='N'` |
| Com prazo | "Alterar prazo", "Adicionar tarefa" (no lugar de confirmar), sugestão oculta |
| `confirma_prazo='S'` | esconde confirmar/adicionar prazo/sugestão; texto "Atenção: confirme o prazo..." vira "Sem prazo." |
| Com `data_entrega` | esconde tarefa, prazo, sugestão, confirmar, remover prazo |
| Tem tarefa | esconde "Remover prazo" |
| Tem etapa | "Alterar Etapa" (`PublicacaoAlterEtapaForm`) |
| Tem linha em processo_publicacoes | "Complemento" (`ProcessoPublicacoesForm`) |
Área embutida `PreProcessoVincularList::CONTAINER` recebe o fluxo de vínculo de pré-processo sem sair da tela.

### 3.7 `PublicacaoPrazoForm`
Janela "Adicionar prazo na publicação"; parâmetro `tela` = `Prazo` (só campo Prazo) ou `Entrega` (só Data de entrega). Ver RN-PRZ-010/011.

### 3.8 `PublicacaoSugestaoPrazoFormView`
Janela "Sugestão de prazo": título da regra (fundo azul) " - " prazo + tipo de prazo; texto da publicação com o gatilho destacado em amarelo; botões "Anterior", "Confirmar prazo", "Próximo" (navegação por `id ± 1` da mesma publicação; botão some se o id vizinho não existe). Ver RN-PRZ-001…006.

### 3.9 `SincronizarPublicacoesAPIForm`
Campos De / Até (dd/mm/yyyy, gravados yyyy-mm-dd). `de > ate` → "A data inicial deve ser anterior a data final." Executa `buscarPublicacoes` e depois `onVerificaPublicacaoEtapa`, volta para a lista (`:64-80`).

### 3.10 `PublicacaoEtapaForm` / `PublicacaoEtapaHeaderList`
- Campos: Nome (obrig.), Prioridade (obrig.), Cor (obrig.), Detalhamento, "O que acontece nesta etapa?" (descricao, obrig.), Judicial (S/N), Extrajudicial (S/N), "Padrão pré-processo" (switch), Palavras-chave (lista, pelo menos uma).
- Validação: prioridade repetida → mensagem info "Já existe uma etapa com esta prioridade!" e não grava; cor repetida → "Já existe uma etapa com esta cor!" (`PublicacaoEtapaForm.php:172-184`).
- Ao marcar padrão: `PreProcessoService::liberarEtapaPadrao` desmarca a concorrente de cada trilha e a tela avisa quais foram substituídas (`:205-245`).
- Lista: botões que executam `onVerificaPublicacaoEtapa` (classificar) e `onExcluirVerificacaoPublicacaoEtapa` (desfazer classificação) (`PublicacaoEtapaHeaderList.php:354`, `:367`).

### 3.11 `ConfigBuscaPrazoForm` / `ConfigBuscaAPartirForm`
- ConfigBuscaPrazo: Id, Pont (exibido), Título (obrig.), Prazo (int, obrig.), Tipo de prazo (obrig.), "A contar de" (obrig.), lista de Textos, auditoria (`ConfigBuscaPrazoForm.php:37-75`).
- ConfigBuscaAPartir: Nome, Adicionar dias.

### 3.12 Andamento (`AndamentoForm`)
Campos: processo, tipo de andamento, data, título, texto, etapa (combo restrito à trilha do tipo do processo via `PreProcessoService::criteriaEtapasDoTipo`, `AndamentoForm.php:63`), etapa verificada. Ao gravar deve existir a ponte em `processo_publicacoes` (ver RN-ETP-010).

### 3.13 Requisição de pagamento — ver seção 5.3 (telas `RequisicaoPagamentos`, `RequisicaoPagamentoVisualizacao`, `...Aba`, listagem, status).

---

## 4. Regras de negócio

### 4.1 Processo (PRC)

**RN-PRC-001 — Normalização antes de gravar.** `pre_processo` vira `'S'` somente se o valor (trim, maiúsculo) for `'S'`; senão `'N'`. `numero_cnj_numero`, `descricao_pre_processo` e `numero_outro` em branco (após trim) viram **NULL** (nunca `''`, porque o índice único parcial ignora NULL). Fonte: `app/service/PreProcessoService.php:151-165`.

**RN-PRC-002 — Validação de cadastro (servidor).** Fonte: `PreProcessoService.php:177-222`.
- Pré-processo com número → "Um pré-processo não pode ter número judicial. Desmarque "É um pré-processo?" ou remova o número."
- Pré-processo sem descrição → "Informe a descrição do pré-processo. É por ela que o registro será encontrado enquanto não existir número."
- Pré-processo sem contrato (nem nas linhas recém-adicionadas da aba Contratos, nem no banco) → "Vincule o contrato na aba "Contratos". É por ele que o cliente é identificado, e um pré-processo sem contrato não aparece no portal." (`ProcessoForm.php:797-800`).
- Não pré-processo sem número → "Informe o número do processo. Se o processo ainda não foi distribuído, marque "É um pré-processo?"."
- Sem tipo → "Informe o tipo de processo."
- Número já usado por outro id → "O número {numero} já pertence ao processo #{id}. Não é possível usá-lo novamente." (comparação exata após trim; `:230-245`). Processo convencional **não** exige contrato.

**RN-PRC-003 — Exibir para o cliente travado por ancestral.** Se o processo (edição) tem algum ancestral com `exibir_cliente <> 'S'`, ou (inclusão com `principal_id`) o principal ou algum ancestral dele está oculto, o valor enviado é **ignorado**: mantém o gravado, ou `'N'` num registro novo. Na tela o switch fica não editável com aviso "Oculto para o cliente porque o processo <rótulo> não está exibido." O rótulo é o número; sem número, `pré-processo "<descrição>"`; sem nada, "sem número". O processo citado é o oculto "reexibível" (ver RN-VIN-006). Fonte: `ProcessoForm.php:811-820`, `:1148-1164`; `ProcessoFamiliaService.php:118-192`; commit 426743d.

**RN-PRC-004 — Usuário de criação/modificação.** Novo: `criacao_user_id` = usuário logado; edição: `modificacao_user_id`. Fonte: `ProcessoForm.php:826-830`.

**RN-PRC-005 — Andamento inicial do pré-processo cadastrado à mão.** Só na **inclusão** e se for pré-processo: cria o andamento inicial (RN-PRE-005). Se não houver etapa padrão para a trilha, grava assim mesmo e mostra aviso: "O pré-processo foi salvo, mas nenhuma etapa está marcada como "Padrão pré-processo" para este tipo de processo. Marque uma em Configurações › Etapas para o andamento inicial ser criado." Fonte: `ProcessoForm.php:844-862`.

**RN-PRC-006 — Casar publicações pelo número ao salvar.** Somente se o processo tem número (`:870`):
1. Se veio de uma publicação (`publicacao`): com `vinculo` ≠ `PRINCIPAL`, preenche `publicacao.numero_unico_processo` com o número do processo **se estiver vazio**; com `vinculo = PRINCIPAL`, preenche `numero_processo_principal` se vazio (`:872-884`).
2. Todas as publicações com `numero_unico_processo = numero` passam a ter `processo_id = este processo` (mesmo as já vinculadas a outro!) e cada uma ganha movimentação "Processo adicionado." (`:886-893`).
3. `vincularIncidentesDoNumero(processo, numero)` (RN-VIN-003).
Fonte: `ProcessoForm.php:870-897`.

**RN-PRC-007 — Vínculo ao criar incidente.** Se `principal_id` veio preenchido, cria `processo_vinculo(principal = principal_id, incidente = novo)` sem checar duplicidade. Fonte: `ProcessoForm.php:899-904`.

**RN-PRC-008 — Propagação para o contrato (com bugs).** Se veio `processo_id` no parâmetro: para o contrato vinculado, copia tipo de processo, envolvimento, área e assunto do processo. Bugs: usa `->first()` e depois itera o objeto; lê `$object->asdasunto_id` (inexistente) e grava assunto NULL no contrato. Fonte: `ProcessoForm.php:906-921`. Recomendação: se a regra for desejada (dúvida 12.5), implementar corretamente.

**RN-PRC-009 — Partes contrárias e contratos** são gravados como detalhes do processo (substitui as linhas). Fonte: `ProcessoForm.php:935-945`.

**RN-PRC-010 — Exclusão** bloqueada por publicação, incidentes, ser incidente, contratos (mensagens em 3.3). Fonte: `ProcessoFormView.php:570-623`.

**RN-PRC-011 — Rótulos.** `PreProcessoService::estado`: "Aguardando distribuição" (pré), "Convertido em processo", "Processo". `rotuloNumero`: número; sem número e pré → "Aguardando distribuição"; senão "-". `identificacao`: "#id - número" ou "#id - descrição" ou "#id - sem número e sem descrição". Selo HTML "PRÉ-PROCESSO" + descrição + "Aguardando distribuição". Fonte: `PreProcessoService.php:71-135`, `:919-944`.

### 4.2 Pré-processo (PRE)

**RN-PRE-001 — Conceito.** O pré-processo é o próprio registro de `processo` com `pre_processo='S'` e número NULL; ao converter, o **mesmo id** recebe o número. Nada é copiado. Fonte: `PreProcessoService.php:1-19`; migração 2026-09-22.

**RN-PRE-002 — Dono do processo = contrato.** Clientes do processo = `SELECT DISTINCT pessoa FROM contrato_processo cp JOIN contrato_pessoa cpe ON cpe.contrato_id = cp.contrato_id JOIN pessoa ON pessoa.id = cpe.cliente_id WHERE cp.processo_id = ?` ordenado por nome. A tabela `processo_cliente` existiu de 22 a 23/09/2026 e foi removida. Fonte: `PreProcessoService.php:264-295`; migração 2026-09-23-pre-processo-ajustes.sql.

**RN-PRE-003 — Criação pelo wizard de contratos** (`criarAPartirDoContrato`, `:599-654`; ponto de contato com módulo 05): contrato inexistente → "Contrato #{id} não encontrado. O pré-processo não foi criado."; se o contrato já tem processo (primeiro `contrato_processo` por id) devolve esse (idempotência). Senão cria processo com `pre_processo='S'`, tipo do contrato (ou JUDICIAL), envolvimento/área/assunto do contrato, número NULL, `exibir_cliente='S'`, descrição = objeto do contrato sem HTML, espaços colapsados, cortado em 179 caracteres + "…" se passar de 180; sem objeto → "Contrato {numero}". Cria `contrato_processo` e o andamento inicial. Tudo numa transação de quem chama.

**RN-PRE-004 — Etapa padrão do pré-processo.** Etapa com `padrao_pre_processo='S'` e da trilha (`judicial='S'` para tipo 1, `extrajudicial='S'` para tipo 2; outros tipos: sem filtro), menor `ordem_prioridade`. No máximo uma por trilha (índice único + `liberarEtapaPadrao`). Fonte: `PreProcessoService.php:349-430`.

**RN-PRE-005 — Andamento inicial** (`criarAndamentoInicial`, `:475-528`): sem etapa padrão → não cria (null). Se já existe andamento do processo nessa etapa → reaproveita e garante a ponte. Senão: `data_andamento = agora`, `titulo = etapa.etapa_nome`, `texto = etapa.descricao` ou "O escritório iniciou o trabalho contratado." se vazia, `etapa_verificada='S'`, tipo de andamento = primeiro cujo nome contém "organiza" (ilike), senão "outro", senão o de menor id. Cria/atualiza a ponte `processo_publicacoes` (processo, andamento_id, etapa, `date_log = data_andamento`) sem duplicar (`:534-555`).

**RN-PRE-006 — Conversão** (`converter`, `:710-825`; tela `PreProcessoVincularConfirmacao::onConfirmar`):
Entrada: pré-processo, publicação (sempre explícita), nível `PROCESSO` (usa `numero_unico_processo`) ou `PRINCIPAL` (usa `numero_processo_principal`).
1. Processo não existe → "Pré-processo #{id} não encontrado."; não é pré → "O processo #{id} não é um pré-processo pendente. Não há o que converter." (na tela: "...não é mais um pré-processo pendente. Nada foi alterado.").
2. Publicação não existe → "Publicação #{id} não encontrada."; sem número no nível → "A publicação #{id} não traz o número do processo|do processo principal. Sem número não há como converter o pré-processo."
3. Número já é de outro processo → "O número {n} já pertence ao processo #{id}. A conversão foi cancelada e nada foi alterado. Verifique se a publicação não deveria ser vinculada àquele processo."
4. Nível PROCESSO e publicação já vinculada a outro processo → "A publicação #{id} já está vinculada ao processo #{outro}. Desfaça esse vínculo antes de convertê-la em outro registro."
5. Grava no processo: número, `pre_processo='N'`, `data_conversao=agora`, `conversao_user_id`, `modificacao_user_id`. Descrição permanece. Tribunal/foro/comarca/vara/distribuição **não** são preenchidos.
6. Nível PROCESSO: `publicacao.processo_id = processo`; se `numero_unico_processo` vazio, recebe o número. Nível PRINCIPAL: se a publicação tem processo diferente, cria vínculo principal=convertido → incidente=processo da publicação (sem duplicar, sem autovínculo); se `numero_processo_principal` vazio, recebe o número.
7. Adota publicações órfãs com o mesmo `numero_unico_processo` (só as sem processo), cada uma com movimentação "Processo vinculado." (`:831-858`).
8. Movimentação na publicação de origem: "Pré-processo vinculado e convertido em processo definitivo."
9. Depois a tela roda `onVerificaPublicacaoEtapa` (`PreProcessoVincularConfirmacao.php:211`).

**RN-PRE-007 — Lista de pré-processos para vincular** (`PreProcessoVincularList`): só `pre_processo='S'`; filtro por descrição (ilike sem acento); colunas descrição, clientes, contrato, criação. O botão "Vincular pré-processo" só aparece se nenhum processo tem o número da publicação (`PublicacaoFormView.php:959-964`).

**RN-PRE-008 — Combos de etapa por trilha**: `judicial='S'` para tipo 1, `extrajudicial='S'` para tipo 2. Fonte: `PreProcessoService.php:373-388`.

### 4.3 Vínculos e família (VIN)

**RN-VIN-001 — Nunca autovínculo.** `garantirVinculoPrincipal(p, i)` não faz nada se algum id ≤ 0, se p = i, ou se o par já existe; senão cria. Fonte: `PreProcessoService.php:884-907`; commit c71d237.

**RN-VIN-002 — Principal distinto na importação.** `principalDistinto(principal, unico)`: trim do principal; vazio ou igual ao trim do único → NULL. Testes: igual → null; igual com espaços → null; diferente (`1000001-01.2020.8.26.0019` vs `.../01`) → mantém; vazio → null; null → null. Fonte: `APIPublicacaoController.php:449-458`; `tests/processos/ProcessoAutoVinculoTest.php:11-15`.

**RN-VIN-003 — Vincular incidentes do número.** Para cada publicação com `numero_processo_principal = numero` e `processo_id` preenchido: `garantirVinculoPrincipal(processo, publicacao.processo_id)`. Rodar duas vezes não duplica; a publicação do próprio processo não cria autovínculo. Fonte: `PreProcessoService.php:868-879`; teste `ProcessoAutoVinculoTest.php:54-62`.

**RN-VIN-004 — Limpeza histórica** (migração `2026-10-15-processo-autovinculo.sql`): backup e remoção de `processo_vinculo` com principal = incidente; `numero_processo_principal = NULL` onde igual ao único. Origem: eproc traz "Nº <numero>/SP", lido como incidente. O novo sistema deve ter `CHECK (processo_principal_id <> processo_incidente_id)` e `UNIQUE(processo_principal_id, processo_incidente_id)`.

**RN-VIN-005 — Leitura da árvore.** Arestas válidas = `DISTINCT (principal, incidente)` com ambos não nulos e diferentes. Recursões com `UNION` (não `UNION ALL`) para cortar ciclos; ancestrais com teto de 50 níveis (`ProcessoFamiliaService.php:32-42`, `:827-873`). Ancestrais ordenados do mais próximo (nível mínimo) ao mais distante, depois id.

**RN-VIN-006 — Ancestral oculto.** `primeiroAncestralOculto(P)` = primeiro ancestral (mais próximo) com `exibir_cliente <> 'S'`. `ancestralOcultoParaReexibir(P)` = entre os ancestrais ocultos (do mais próximo ao mais distante), o primeiro que **não** tem ancestral oculto acima dele (o que o usuário consegue religar); num ciclo em que todos se travam, o mais distante. Para incidente novo, o próprio pai entra na lista com nível 0. Fonte: `ProcessoFamiliaService.php:101-169`, `:895-915`.

**RN-VIN-007 — Exibição liberada.** `exibir_cliente='S'` no processo **e** em todos os ancestrais (todos os caminhos). Fonte: `ProcessoFamiliaService.php:197-207`.

**RN-VIN-008 — Um só principal pela tela.** "Adicionar principal" bloqueado se o processo já é incidente; a tela INCIDENTE não checa (permite múltiplos pais). Fonte: `ProcessoFormView.php:503-526`; `ProcessoVinculoForm.php`.

**RN-VIN-009 — Vincular principal a partir da publicação** (`ProcessoSeekWindow::onVincular`, `:292-335`): usa `TSession` (`nivel_processo`, `publicacao_id`, `processo_id`). Nível PROCESSO: `publicacao.processo_id = escolhido` e, se a publicação não tem número, recebe `Processo->numero` (atributo inexistente → fica NULL; bug). Nível PRINCIPAL: cria `processo_vinculo(principal = escolhido, incidente = processo da publicação)` **sem** checar autovínculo/duplicidade, e preenche `numero_processo_principal` vazio de todas as publicações do incidente com `Processo->numero` (mesmo bug: grava NULL). Depois roda `onVerificaPublicacaoEtapa`. Recomendação: passar ids por parâmetro, usar `numero_cnj_numero`, usar `garantirVinculoPrincipal`.

**RN-VIN-010 — "Criar processo" a partir da publicação** (`PublicacaoFormView::onCriarProcesso`, `:1003-1089`): valida número disponível (RN-PRC-002). Se o principal da publicação existe no sistema e a publicação ainda não tem processo: **clona** o principal (sem id, auditoria, data_conversao, descrição), `pre_processo='N'`, número = da publicação, cria vínculo principal→novo, vincula todas as publicações com esse número (movimentação "Processo adicionado."), vincula incidentes do número, copia contratos e partes contrárias do principal; abre `ContratoProcessoSimpleList` (se havia contratos) ou `ProcessoForm::onEdit`. Sem principal: abre `ProcessoForm` com o número preenchido (o vínculo acontece no salvar, RN-PRC-006). No fim roda `onVerificaPublicacaoEtapa`.

### 4.4 Publicações (PUB) — ver algoritmo completo em 6.1

**RN-PUB-001 — Origem das chaves.** Para cada pessoa do grupo PROFISSIONAL com `chave_aasp` não nula, uma chave. Fonte: `APIPublicacaoController.php:88-96`.

**RN-PUB-002 — Deduplicação.** Publicação existente = mesma `numero_publicacao` **e** mesmo `numero_arquivo` **e** (`numero_unico_processo` = número extraído **ou** `numero_unico_processo IS NULL`), limit 1. Existente não é atualizada (texto, datas). Fonte: `:235-247`, `:286-288`.

**RN-PUB-003 — Limpeza do texto** na criação: remove a substring literal `a target="_blank" href="` e corta tudo a partir da **última** ocorrência de `"https://`. Fonte: `:255-261`.

**RN-PUB-004 — Campos gravados na criação**: texto limpo, titulo, numero_publicacao, numero_arquivo, cabecalho, rodape, numero_unico_processo, numero_processo_principal, jornal_id, data_tratamento, data_disponibilizacao, termo_ref_data, `etapa_verificada='N'`; movimentação "Publicação sincronizada.". Fonte: `:253-284`.

**RN-PUB-005 — Jornal** procurado pelo nome exato; se não existe é criado. Fonte: `:131-137`.

**RN-PUB-006 — Vínculo automático com processo** (para nova **e** existente): processo com `numero_cnj_numero = numero_unico_processo` (exato). Se existe: `publicacao.processo_id = processo` (sobrescreve) e todas as publicações com o mesmo número **sem** processo recebem o processo + movimentação "Processo vinculado.". Não cria processo (código comentado). Fonte: `:322-357`.

**RN-PUB-007 — Vínculo com principal.** Se a publicação tem processo, tem `numero_processo_principal`, e o principal existe como processo: `garantirVinculoPrincipal(principal, processo)`. Em seguida, todas as publicações do mesmo processo sem `numero_processo_principal` recebem o da publicação atual. Só é chamado quando principal e único extraídos estão preenchidos. Fonte: `:294-296`, `:359-389`.

**RN-PUB-008 — Profissional da publicação.** Cria `publicacao_profissional(publicacao, profissional da chave, codigoRelacionamento)` se ainda não existir com os três valores. Fonte: `:391-406`.

**RN-PUB-009 — Sugestão de prazo é recalculada a cada sincronização** (nova ou existente), ver RN-PRZ-001.

**RN-PUB-010 — Log do cron.** Sucesso: `LogCrontab::registrarLog("Buscar Publicações", método, 0, 'Publicações sincronizadas. X novas e Y atualizadas.')`, onde Y = (total processado − novas). Erro: status 1 com a mensagem. Exceção artificial: se `error_get_last()` não está vazio e nada foi processado → "Erro ao acessar a URL: ...". Fonte: `:309-319`. (LogCrontab: módulo 13.)

**RN-PUB-020 — Status da publicação (derivado, não gravado)**, avaliado nesta ordem (`PublicacaoHeaderList.php:241-264`):
1. `data_entrega` preenchida → "Tarefa concluída" (#D1FFD1).
2. sem prazo e `confirma_prazo='S'` → "Sem prazo" (#EDE6DB).
3. sem prazo → "Não tratado" (#FFFAA6).
4. com prazo e 0 tarefas (`tarefa.publicacao_id`) → "Adicionar tarefa" (#FFCECE).
5. com prazo e ≥1 tarefa → "Em andamento" (#DEE9FF).
Selo adicional (sem `data_entrega` e com prazo): `prazo < hoje` → "Prazo expirado"; `hoje ≤ prazo ≤ hoje+5 dias` (corridos) → "Prazo a expirar".

**RN-PUB-021 — Contadores da lista** (`:329-352`): Não tratado = `prazo IS NULL AND confirma_prazo='N'` (sem considerar data_entrega; o filtro do botão considera `data_entrega IS NULL` — divergência); base dos demais = `prazo NOT NULL AND data_entrega IS NULL`: expirados (`prazo < hoje`), a expirar (até +5 dias), "Adicionar tarefa" (sem tarefa), "Em andamento" (com tarefa). Botão com contador 0 não filtra.

**RN-PUB-022 — Confirmar "sem prazo"**: `confirma_prazo='S'`, movimentação "Prazo confirmado.". **Remover prazo**: `prazo=NULL`, `confirma_prazo='N'`, movimentação "Prazo removido.". Fonte: `PublicacaoFormView.php:767-810`.

**RN-PUB-023 — Etapa verificada (toggle)**: alterna `etapa_verificada` S↔N (nulo conta como N). Fonte: `PublicacaoFormView.php:1091-1145`.

**RN-PUB-024 — Alterar etapa** (`PublicacaoAlterEtapaForm.php:100-120`): grava a publicação e atualiza `processo_publicacoes.publicacao_etapa_id` de todas as linhas da publicação.

**RN-PUB-025 — Adicionar tarefa** a partir da publicação abre `TarefaForm` com `publicacao_id`, título = número do processo, prazo da publicação (dd/mm/yyyy) e retorno para a publicação (módulo 10). Fonte: `PublicacaoFormView.php:848-866`.

### 4.5 Etapas e palavras-chave (ETP) — algoritmo em 6.2

**RN-ETP-001 — Classificação automática** de publicações vinculadas a processo e ainda sem etapa (ver 6.2). Etapa default id 1.
**RN-ETP-002 — Idempotência da ponte**: insere em `processo_publicacoes` só se **não existe nenhuma** linha com aquela `publicacao_id`. Fonte: `APIPublicacaoController.php:579-596`.
**RN-ETP-003 — Excluir verificação**: `publicacao_etapa_id = NULL` em todas as publicações e apaga de `processo_publicacoes` só linhas com `publicacao_id NOT NULL AND andamento_id IS NULL` (antes apagava a tabela inteira, inclusive andamentos). Mensagem: "Sincronização excluída. {n} evento(s) de publicação removido(s); andamentos preservados." Fonte: `:694-744`.
**RN-ETP-004 — Unicidade na tela**: prioridade e cor únicas (3.10).
**RN-ETP-010 — Andamento na timeline**: todo andamento com etapa deve ter ponte em `processo_publicacoes` (RN-PRE-005; `AndamentoForm`).

### 4.6 Prazos (PRZ) — algoritmo em 6.3

**RN-PRZ-001 — Sugestão de prazo (busca de gatilhos).** Apaga as sugestões da publicação; percorre `config_busca_prazo` ordenadas por `pont DESC`; para cada texto da regra, se o texto aparece no `publicacao.texto` (busca de substring sem diferenciar maiúsculas ASCII), cria uma sugestão. Fonte: `APIPublicacaoController.php:417-439`.
**RN-PRZ-002 — Cálculo do prazo ao confirmar a sugestão** (fórmula em 6.3). Fonte: `PublicacaoSugestaoPrazoFormView.php:116-167`.
**RN-PRZ-003 — Aprendizado**: confirmar soma 1 ao `pont` da regra, que sobe na ordem das próximas sugestões. Fonte: `:148-149`.
**RN-PRZ-004 — Efeito**: grava `publicacao.prazo`, movimentação "Prazo adicionado.", reabre a publicação. Não verifica tarefas (diferente de RN-PRZ-011).
**RN-PRZ-005 — Sem sugestão**: "Não há prazos sugeridos nessa publicação." A primeira exibida é a de menor id (`->first()`), isto é, a da regra de maior `pont` no momento da sincronização. Fonte: `PublicacaoFormView.php:812-834`.
**RN-PRZ-006 — Contagem**: dias úteis = segunda a sexta; **não** considera feriados nem suspensões; prazo corrido **não** é prorrogado se cair em fim de semana. `calculaDataService` só tem `seDiaUtil` (sábado/domingo) e `primeiroDiaUtil` (não usado neste módulo). Fonte: `app/service/calculaDataService.php:6-37`. Não existe tabela de feriados no módulo (o calendário de feriados de `AgendamentoCalendarFormView.php:256` é do módulo 02).
**RN-PRZ-010 — Prazo/entrega manual** (`PublicacaoPrazoForm::onSave`, `:79-158`): tela Entrega sem data → "O campo Data de entrega é obrigatório."; tela Prazo sem data → "O campo Prazo é obrigatório.". Movimentação "Data de entrega adicionada." se há data de entrega, senão "Prazo adicionado.".
**RN-PRZ-011 — Prazo × tarefas**: na tela Prazo, se alguma tarefa da publicação tem `prazo_entrega` **maior** que o novo prazo → erro "Não é possível alterar o prazo.<br/>Existem tarefas com o prazo superior ao informado, altere-as e tente novamente." + lista (#id, título, data). Se há tarefas e nenhuma é maior: grava o prazo e pergunta "A publicação atual tem N tarefa(s) criada(s). Deseja alterar o prazo para a data informada?"; "Sim" grava `tarefa.prazo_entrega = novo prazo` em **todas** as tarefas da publicação; "Não" nada faz. Fonte: `PublicacaoPrazoForm.php:103-126`, `:207-235`.

### 4.7 Requisição de pagamento (REQ) — fluxo em 5.3

**RN-REQ-001 — Etapa inicial (onSeguir)**: obrigatórios tipo, processo, entidade devedora, "Conta Indicada para Levantamento", "Data do requerimento", "Data base do cálculo" (mensagens: "Selecione o tipo da requisição.", "Selecione o processo.", "Selecione a entidade devedora/devedor.", "Informe a Conta Indicada para Levantamento.", "Informe a Data do requerimento.", "Informe a Data base do cálculo."). Processo cujo número (CNJ ou outro) termina em `/<dígitos>` → "O processo selecionado não parece ser um processo principal. Selecione um processo sem final /01, /02, /03 etc." Entidade devedora precisa ser do grupo Parte Contrária → "A entidade devedora/devedor selecionada não pertence ao grupo de Parte Contrária." Fonte: `RequisicaoPagamentos.php:670-733`, `:1274-1292`.
**RN-REQ-002 — Seleção de clientes**: candidatos = clientes dos contratos do processo (RN-PRE-002); ao menos um → "Selecione pelo menos um cliente para continuar." Fonte: `:735-789`, `:993-1033`.
**RN-REQ-003 — Salvar**: por cliente, obrigatórios entidade devedora, valor, data base, data do requerimento, conta indicada (mensagens "...para todos os clientes."). Novo cliente nasce com o **status inicial** = primeiro status cujo nome é "CADASTRADO/CADASTRADA", senão "RASCUNHO", senão menor id; sem status → "Cadastre pelo menos um status em status_requisicao_pagamento.". Em edição, clientes desmarcados são removidos (antes, `LevantamentoFinanceiroService::garantirClienteRemovivel` — módulo 07 — e apagam-se as linhas de **todas** as tabelas que tenham coluna `requisicao_pagamento_cliente_id`, descobertas via `information_schema`). Mensagens "Requisição de pagamento cadastrada com sucesso." / "atualizada com sucesso."; depois abre a listagem e a visualização. Fonte: `RequisicaoPagamentos.php:791-941`, `:1155-1236`.
**RN-REQ-004 — Tipo 3 (MLE) cria o pagamento inicial**: para tipo 3, cria/atualiza o primeiro `requisicao_pagamento_etapa3` do cliente com `processo_filho_id = processo`, `numero_ciclo = 1`, `data_pedido_mle = data do requerimento`, `data_deposito = data base`, `valor_mle = valor`, conta indicada, `possui_saldo='N'`. Se já existe, passa por `garantirPagamentoEditavel` (módulo 07). Fonte: `RequisicaoPagamentos.php:906-916`, `:1355-1450`. (Data base virar data do depósito parece intencional para MLE; confirmar — dúvida 12.7.)
**RN-REQ-005 — Visualização/edição por cliente** (`RequisicaoPagamentoVisualizacao::onSave`, `:745-890`): campo que não veio no POST mantém o valor gravado. Atualiza `pessoa.dt_nascimento_abertura` do cliente (efeito em módulo 01), dados do cliente da requisição; sem entidade devedora → "Entidade devedora/devedor não informada para o cliente: <nome>". Não MLE → salva etapa 2; sempre salva etapa 3; aplica regra de status Quitado. Mensagem "Requisição de pagamento salva com sucesso." e recarrega a página.
**RN-REQ-006 — Etapa 2** (`:895-960`): só grava se algum campo veio preenchido; exige processo vinculado → "Informe o processo vinculado dos dados de expedição do requisitório."; uma linha por cliente (atualiza se existe).
**RN-REQ-007 — Etapa 3 (pagamento)** (`:962-1300`):
- MLE: processo = principal da requisição; data pedido = data do requerimento; data depósito = data base; valor MLE = valor do cliente; bruto do campo da etapa 3. Tipos 1/2: campos próprios da etapa 3.
- Novo pagamento depois de um já depositado só é criado se o usuário clicou "Lançar outro pagamento" (`etapa3_novo_<rpc>=1`); senão ignora. Os campos do próximo pagamento ficam ocultos até o clique (`RequisicaoPagamentoCampos.php:199-226`).
- Descontos e MLE: RN-REQ-008. No MLE com bruto e MLE, `requisicao_pagamento_cliente.valor = valor_mle`.
- Sem data de depósito: `possui_saldo='N'`, saldo e data base do saldo nulos (é só "preparação"). Com depósito: `possui_saldo` ≠ 'S' vira 'N' e zera saldo; `possui_saldo='S'` exige saldo bruto > 0 → "Quando sobrar saldo, informe o Saldo bruto remanescente."; data base do saldo opcional.
- Processo vinculado obrigatório → "Informe o processo vinculado do pagamento/MLE." (MLE: "Não foi possível identificar o processo principal da requisição MLE.").
- `numero_ciclo` vazio → `MAX(numero_ciclo)+1` do cliente (`:1329-1341`).
- Pagamento existente: `LevantamentoFinanceiroService::garantirPagamentoEditavel` (bloqueia alteração com financeiro gerado — módulo 07) e UPDATE; senão INSERT.
**RN-REQ-008 — Cálculo do MLE** (`RequisicaoPagamentoCampos::calcularMle`, `:80-117`):
- Descontos digitados `1.234,56` → 1234.56; vazio → null; inválido → "Valor inválido em <desconto>: '<v>'.".
- Sem bruto (null ou ≤ 0): com algum desconto → "Informe o valor bruto depositado para lançar os descontos."; senão MLE = informado e descontos null.
- Legado: sem descontos digitados, pagamento gravado sem descontos, com MLE e com o **mesmo** bruto (2 casas) → mantém o MLE gravado.
- Caso geral: cada desconto (null = 0) arredondado a 2 casas; negativo → "O <desconto> não pode ser negativo."; soma > bruto → "Os descontos (R$ x) não podem passar do valor bruto depositado (R$ y)."; **MLE = round(bruto − soma, 2)**.
- Exemplo: bruto 10.000,00; previdenciário 1.100,00; assistencial vazio; IRRF 275,50 → soma 1.375,50; MLE 8.624,50. Na tela o MLE é recalculado em JS e fica só leitura enquanto há bruto.
**RN-REQ-009 — Status Quitado automático** (`app/service/RequisicaoQuitacaoService.php`): status Quitado = primeiro com nome "QUITADO"/"QUITADA" (sem ele, a regra é desligada). **Motivo** (null = pode quitar), por cliente da requisição, olhando os pagamentos com `data_deposito` ordenados por ciclo e id: nenhum → "Nenhum pagamento lançado."; último com `possui_saldo='S'` → "Ainda há saldo remanescente a receber."; algum sem `levantamento_financeiro` → "Gere o financeiro de todos os pagamentos."; alguma conta a receber desses financeiros não quitada → "Quite a conta a receber de todos os pagamentos." (contas a pagar não contam).
- `atualizar(rpc)`: motivo null e status ≠ Quitado → guarda o status atual (ou o inicial "Cadastrado") em `status_antes_quitado_id` e muda para Quitado. Motivo não null, status = Quitado e há status anterior guardado → volta ao anterior e limpa. Quitado legado sem anterior guardado não é mexido. Usa `SELECT ... FOR UPDATE`.
- `aplicarEscolha(rpc, anterior, escolhido)` (salvar da tela): sem troca → `atualizar`; escolheu Quitado com motivo → "O status Quitado ainda não pode ser escolhido: <motivo>"; escolheu Quitado ok → guarda anterior; saiu de Quitado manualmente → limpa anterior.
- `atualizarPorConta(conta)`: ao quitar/desquitar uma conta a receber, reavalia os clientes de requisição dela (gatilho no módulo 06).
- Na tela, a opção Quitado fica desabilitada com dica "Quitado indisponível: <motivo>" (`RequisicaoPagamentoCampos.php:163-197`).

### 4.8 Cadastros auxiliares (CAD)
**RN-CAD-001** Assunto pertence a uma área; combo de assunto filtra pela área. **RN-CAD-002** Envolvimento e Status processual pertencem a um tipo de processo; combos filtram pelo tipo. **RN-CAD-003** Exclusões bloqueadas por uso (mensagem padrão) nos cadastros com `onBeforeDelete` (2.7).

---

## 5. Fluxos de trabalho e máquinas de estado

### 5.1 Ciclo de vida do processo
```mermaid
stateDiagram-v2
  [*] --> Convencional: cadastro com número
  [*] --> PreProcesso: cadastro manual (contrato obrigatório) / wizard de contrato
  PreProcesso --> Convertido: converter(publicação, PROCESSO|PRINCIPAL)
  PreProcesso --> PreProcesso: edição (sem número)
  Convencional --> [*]: excluir (sem publicação, vínculo, contrato)
```
Efeitos da conversão: RN-PRE-006. Criação de pré-processo: andamento inicial (RN-PRE-005) que aparece no portal.

### 5.2 Ciclo de vida da publicação
```mermaid
stateDiagram-v2
  [*] --> Importada: cron/manual (etapa_verificada=N, confirma_prazo=N)
  Importada --> Vinculada: número casa com processo / Criar processo / Vincular / conversão de pré-processo
  Vinculada --> Classificada: onVerificaPublicacaoEtapa (etapa + ponte processo_publicacoes)
  Classificada --> Verificada: toggle etapa_verificada=S (passa a aparecer no portal)
  state "Status de tratamento" as T {
    NaoTratado --> SemPrazo: Confirmar sem prazo
    NaoTratado --> AdicionarTarefa: prazo (manual ou sugestão)
    AdicionarTarefa --> EmAndamento: tarefa criada
    EmAndamento --> Concluida: data_entrega
    SemPrazo --> NaoTratado: Remover prazo
    AdicionarTarefa --> NaoTratado: Remover prazo (só sem tarefa)
  }
```
Movimentações registradas em `publicacao_movimentacao` a cada passo (textos em 4.4/4.6).

### 5.3 Requisição de pagamento
1. **Etapa 1 — cadastro** (`RequisicaoPagamentos`, wizard em 3 passos: dados iniciais → seleção de clientes → dados por cliente): cria `requisicao_pagamento` + um `requisicao_pagamento_cliente` por cliente com status inicial. Tipo 3 (MLE) já cria o pagamento ciclo 1.
2. **Etapa 2 — expedição do requisitório** (não existe em MLE): processo filho (incidente de cumprimento), data de deferimento, protocolo DEPRE, número DEPRE, número de ordem.
3. **Etapa 3 — pagamentos/MLE** (ciclos): pedido e deferimento do MLE, depósito, bruto, descontos, MLE líquido, saldo remanescente (gera novo ciclo quando o usuário lança outro pagamento).
4. **Financeiro** (módulo 07): "Gerar financeiro" por pagamento → `levantamento_financeiro` com conta a receber.
5. **Quitado** automático (RN-REQ-009).
```mermaid
stateDiagram-v2
  [*] --> Cadastrado
  Cadastrado --> Outros: escolha manual (status livres do cadastro)
  Outros --> Quitado: motivo()==null (automático ou manual)
  Cadastrado --> Quitado: motivo()==null
  Quitado --> Anterior: condição deixou de valer (volta a status_antes_quitado_id)
```
Os demais status são livres (cadastro `StatusRequisicaoPagamento`, nome + cor); o código só reconhece "Cadastrado(a)", "Rascunho" e "Quitado(a)" pelo nome.

---

## 6. Integrações e processos automáticos

### 6.1 Leitura de publicações (API de intimações da AASP)

**Endpoint**: `GET https://intimacaoapi.aasp.org.br/api/Associado/intimacao/json?chave=<pessoa.chave_aasp>&data=<dd/mm/aaaa>` via `file_get_contents` (sem timeout configurado, sem retentativa, sem cabeçalhos). **Autenticação**: a chave do associado vai na query string. Há uma URL alternativa comentada de proxy ngrok (`APIPublicacaoController.php:110`). Fonte: `:111-113`.

**Frequência** (o crontab do servidor não está no repositório):
- `sincronizarHoje()` (de = ate = hoje) e `sincronizarSeteDias()` (de = hoje−7, ate = hoje) existem para o cron (`:37-71`); não há chamada a eles no código.
- Botão em `LogCrontabHeaderList::onPublicacoes`: de = ontem, ate = hoje (`app/control/configuracoes/LogCrontabHeaderList.php:233-243`).
- Manual: `SincronizarPublicacoesAPIForm` (período livre).
- Observação: o cron chama só `buscarPublicacoes`; a **classificação por etapa** (`onVerificaPublicacaoEtapa`) só roda na sincronização manual e em ações de tela (dúvida 12.2).

**Algoritmo `buscarPublicacoes(de, ate)`** (`:79-320`):
1. Apaga **todo** o `system_sql_log` (banco `log`) — no início e antes de cada intimação (gambiarra para não estourar o log; ver 10).
2. Monta `chaves[profissional_id] = chave_aasp` (RN-PUB-001).
3. Para cada chave, para cada dia de `de` até `ate` inclusive: chama a URL; se a resposta não é falsa e o JSON tem `intimacoes`, para cada intimação `v`:
   1. Jornal por `v.jornal.nomeJornal` (cria se não existe).
   2. **Extração do número do processo** (`unico`, `principal`), com `T = v.textoPublicacao` e `N = v.numeroUnicoProcesso`:
      - (a) Se `T` contém `N + "/"`: se os 5 caracteres a partir dessa posição + len(N)... (concretamente `substr(T, pos, len(N)+1+5) == N + "/50000"`) → `unico = N`. Senão `unico` = trecho de `T` desde `pos` até o primeiro espaço após a barra (sem espaço: `N + "/" + 2 caracteres`) e `principal = N`. Ex.: `N = 1000001-01.2020.8.26.0019`, texto "...1000001-01.2020.8.26.0019/01 ..." → unico `1000001-01.2020.8.26.0019/01`, principal `1000001-01.2020.8.26.0019`.
      - (b) Senão, se `T` contém `"(processo principal "`: `unico = N`; `principal` = texto entre esse marcador e o próximo `)`.
      - (c) Senão, se `T` contém `"Nº origem: "`: `unico = N`; `principal` = texto entre o marcador e o próximo `;`.
      - (d) Senão, se `N` termina em `.0500`: `unico = N`; se `T` contém `"Processo de origem: "`, pega o resto do texto após o marcador; se tiver `/`, `principal = antes_da_barra + "/" + X`, onde `X = (int) depois_da_barra` (inteiro dos dígitos iniciais), com 2 dígitos à esquerda se ≤ 99.
      - (e) Senão: `unico = N`.
   3. Normaliza `unico`: trim; se tiver `/`, e o que vem depois da primeira barra (trim) não for só dígitos (ou for vazio), corta e fica só o que vem antes; se for só dígitos, mantém `antes/depois` (`:460-487`). Ex.: `6100122-51.2026.8.26.0019/SP` → `6100122-51.2026.8.26.0019`.
   4. Se `unico` ficou vazio: procura no texto o padrão `\(\d{4}/\d{7}-\d\)` (ex.: "(2019/0123456-7)") e usa sem parênteses; normaliza de novo.
   5. Se `unico` tem exatamente 20 caracteres (só dígitos), aplica a máscara CNJ `NNNNNNN-DD.AAAA.J.TR.OOOO` (posições 0-7, 7-9, 9-13, 13-14, 14-16, 16-20).
   6. `principal = principalDistinto(principal, unico)` (RN-VIN-002). Atenção: o `principal` **não** é normalizado nem mascarado.
   7. Deduplicação (RN-PUB-002); cria se nova (RN-PUB-003/004).
   8. `buscarPrazo` (RN-PRZ-001), `vincularProcesso` (RN-PUB-006), `vincularProcessoPrincipal` se `principal` e `unico` preenchidos (RN-PUB-007), `vincularProfissionais` (RN-PUB-008).
4. Log (RN-PUB-010). Erros de uma intimação não isolam as demais: qualquer exceção interrompe a rotina inteira (transações por intimação já fechadas permanecem).

Campos JSON consumidos: `intimacoes[]` → `jornal.nomeJornal`, `jornal.dataTratamento`, `jornal.dataDisponibilizacao_Publicacao`, `jornal.termoReferenciaData`, `numeroUnicoProcesso`, `textoPublicacao`, `titulo`, `numeroPublicacao`, `numeroArquivo`, `cabecalho`, `rodape`, `codigoRelacionamento`.

**Recomendação para o novo sistema**: job agendado (ex.: diário, D-1 a D0, mais reprocesso de 7 dias), HTTP com timeout e retentativa por (chave, dia), unique `(numero_publicacao, numero_arquivo, numero_unico_processo)`, função pura e testada para extração de número (casos acima), e encadear a classificação por etapa no mesmo job.

### 6.2 Classificação por etapa (`onVerificaPublicacaoEtapa`, `:489-692`)
1. Carrega todas as palavras-chave com a etapa (LEFT JOIN), ordenadas por `ordem_prioridade DESC`.
2. Normaliza cada palavra: transliteração para ASCII (remove acentos), remove tudo que não for `[a-zA-Z0-9 espaço _ -]`, minúsculas, trim; descarta vazias.
3. Monta dois dicionários e duas regex de alternância, na ordem de prioridade decrescente: trilha judicial (etapas com `judicial='S'`) e extrajudicial (`extrajudicial='S'`). Se a mesma palavra normalizada aparece em várias etapas, vale a de maior prioridade (primeira a entrar no dicionário).
4. Seleciona publicações com `publicacao_etapa_id IS NULL` e `processo_id NOT NULL` (JOIN processo para o tipo).
5. Para cada publicação: etapa = 1 (default). Texto vazio → etapa 1. Senão normaliza o texto (remove tags HTML, translitera, remove caracteres fora de `[a-zA-Z0-9\s_-]`, minúsculas, colapsa espaços). Tipo 1 → aplica a regex judicial; tipo 2 → extrajudicial; outros tipos → etapa 1. A regex devolve a **primeira ocorrência no texto** (posição mais à esquerda); empate na mesma posição → alternativa de maior prioridade. Sem `\b`: casa substring (ex.: "ata" casa "contratação"). A etapa é a do dicionário para a palavra encontrada.
6. `UPDATE publicacao SET publicacao_etapa_id` e `INSERT processo_publicacoes (processo, publicacao, etapa, date_log = agora)` só se não houver linha da publicação (RN-ETP-002). Lotes de 1000. Toast "{n} registros atualizados" (n = publicações em que alguma palavra casou).
7. `etapa_verificada` não é alterada (fica 'N' até conferência humana).
Exemplo: etapas "Sentença" (prior. 50, palavra "sentença", judicial) e "Audiência" (prior. 30, palavra "audiência designada"); texto "Fica designada audiência... Audiência designada para 10/12. Proferida sentença." → normalizado "...audiencia designada para 1012 proferida sentenca" → primeira ocorrência é "audiencia designada" → etapa "Audiência".
Limitação: palavra com espaços duplos nunca casa (o texto teve espaços colapsados).

### 6.3 Sugestão e contagem de prazo
**Busca** (`buscarPrazo`): para cada regra (ordem `pont DESC`), para cada texto gatilho: `stripos(publicacao.texto, gatilho)` (texto HTML bruto; maiúsculas/minúsculas só ASCII; acentos e espaços contam). Cada gatilho encontrado gera uma sugestão (`resultado_busca` = texto com **todas** as ocorrências do gatilho, sem diferenciar caixa, envoltas em `<span style='background-color:#fff000;'>` + gatilho com a grafia da regra + `</span>`). Duas regras ou dois gatilhos da mesma regra → várias sugestões.

**Contagem ao confirmar** (`onConfirmaPrazo`):
```
D0 = publicacao.data_disponibilizacao
N  = config_busca_a_partir.add_dias - 1 + config_busca_prazo.prazo
contados = 0; d = D0
repita:
   d = d + 1 dia
   se tipo_prazo = ÚTIL: se d é seg..sex: contados++
   senão (CORRIDO): contados++
até contados >= N
prazo = d
```
- O laço roda pelo menos uma vez: com N ≤ 0 o resultado é D0+1 (ou o próximo dia útil, se ÚTIL).
- Exemplo ÚTIL: disponibilização 13/11/2026 (sexta), "a contar de" com add_dias = 1, prazo 15 dias úteis → N = 15 → conta 16-20/11, 23-27/11, 30/11-04/12 → **04/12/2026**. (20/11, Consciência Negra, foi contado como útil: feriados não são considerados.)
- Exemplo CORRIDO: mesma data, add_dias 1, 15 corridos → N = 15 → **28/11/2026** (sábado; não prorroga).
- Interpretação: `add_dias` representa o deslocamento da disponibilização até o "termo inicial" (ex.: publicação = disponibilização + 1 dia útil); como o laço já começa no dia seguinte, o código subtrai 1. Nota: os dias de `add_dias` também seguem a regra útil/corrido do tipo de prazo.
- Recomendação: o novo sistema deve ter calendário de feriados (nacionais, estaduais, municipais/forenses), suspensões de prazo (recesso 20/12–20/01, art. 220 CPC, portarias de tribunais) e prorrogação do vencimento para o próximo dia útil; isso é **mudança de regra** e precisa de aprovação (dúvida 12.1).

### 6.4 Outras integrações
- `APIPublicacaoController::enviarAppChat($mensagem)` envia mensagem via API externa do APChat para um número fixo com token Bearer fixo no código (`:7-35`). Não é chamado neste módulo; ver módulo 08 e seção 10.
- Nenhum e-mail/WhatsApp é disparado por publicações ou prazos neste módulo.

---

## 7. Permissões, visibilidade e multi-escritório

- Acesso às telas via `system_program`/`system_group_program` (módulo 11). As telas `PreProcessoVincularList` e `PreProcessoVincularConfirmacao` receberam os mesmos grupos de `ProcessoSeekWindow` (Admin e Processos) (migrações 2026-09-22 e 2026-09-23-pre-processo-vinculo-inline.sql).
- Não há filtro por escritório/unidade nem por profissional nas listas de processos e publicações: todos com acesso veem tudo.
- **Portal do cliente** (login: módulo 11; spec `docs/spec-portal-processos-vinculados.md`; commits 8b5ebe2, 7e37a3c, 1af5510):
  - Cliente da requisição: `TSession portal_cliente_id` se houver sessão de portal (parâmetro da URL ignorado); senão, só usuário logado no back-office pode passar `cliente_id`; caso contrário 0 (`ProcessoFamiliaService.php:222-237`).
  - **Visível para C**: exibição liberada (RN-VIN-007) e C é cliente de contrato do processo.
  - **Topos de C** ("Meus processos"): visíveis para C sem ancestral visível para C; num ciclo, fica o de menor id (`:244-314`).
  - **Família visível** de um topo: o topo e todos os descendentes visíveis para C (um intermediário invisível não esconde quem está abaixo); vazia se o processo pedido não é topo de C → "Você não tem acesso a este processo." / "Este processo não está disponível para acompanhamento." (`:325-433`; `ProcessosFormViewInterno.php:70-114`; `ProcessoPublicacoesTimeLine.php:91-99`). Pré-processo sem cliente: "Este processo ainda não tem cliente vinculado. Vincule o cliente no cadastro do processo para que ele apareça no portal."
  - **Itens exibidos** (timeline e faixa): `processo_publicacoes` da família cuja etapa efetiva = `COALESCE(pp.publicacao_etapa_id, pub.publicacao_etapa_id, andam.publicacao_etapa_id)`; item de publicação exige `publicacao.etapa_verificada='S'`; item de andamento exige `andamento.etapa_verificada='S'`; exclui etapas 1 e 10; etapas fora da trilha do **topo** são ocultadas (`:443-458`, `:541-577`). Ordem: mais recente primeiro (disponibilização/data do andamento, desempate id). Números, ids, tipo e assunto dos processos da família **não** aparecem; só o número do topo (D7 da spec). O campo `complemento` aparece como "Informações adicionais". O texto do andamento inicial vem de `publicacao_etapa.descricao`; `detalhamento` aparece no balão.
  - **Etapa atual** (lista e cabeçalho): entre as etapas aparecidas (fora as de abertura 8/2/15/16), a de maior `ordem_prioridade` (desempate menor id); sem nenhuma, a **última** etapa de abertura da trilha (ordem de prioridade), ou a **primeira** se o topo é pré-processo (`:736-767`). Faixa de etapas: abertura sempre como percorridas, aparecidas, futuras em cinza.
  - A lista do portal ainda filtra `processo_view.pessoa_id = C` (uma linha por cliente).

---

## 8. Relatórios, exportações e documentos gerados
- `ProcessoList`, `PublicacaoHeaderList`: exportação CSV, XLS, PDF, XML das colunas da grade (padrão Adianti; "No records found" quando vazio; "Permission denied" se não consegue gravar o arquivo).
- `PrintPublicacaoProcessoList` (botão "Imprimir" na lista de publicações) e `PrintPublicacoesAndamentosProcesso`: impressão HTML/PDF de publicações e andamentos do processo.
- `RequisicaoPagamentoRelatorioDinamico` (1922 linhas): relatório configurável de requisições (colunas escolhidas pelo usuário; datas dd/mm/aaaa). Detalhar colunas na implementação lendo a tela se necessário.
- `RequisicaoPagamentoListagemHeaderList`: lista sobre a view `requisicao_pagamento_listagem` (número do processo, tipo, cliente, status com cor, data do requerimento, pedido/deferimento MLE, deferimento do requisitório).

---

## 9. Casos de borda e comportamentos não óbvios
1. Pré-processo grava número NULL; `''` colidiria no índice único (RN-PRC-001).
2. Lista de processos põe pré-processos (número NULL) no topo; antes caíam na última página (`ProcessoList.php:1056-1076`, medido em 23/09/2026).
3. eproc: "Nº <numero>/SP" gerava autovínculo; corrigido no extrator (normalização após barra e `principalDistinto`) e limpo por migração (commit c71d237; `2026-10-15-processo-autovinculo.sql`).
4. `onExcluirVerificacaoPublicacaoEtapa` apagava a tabela `processo_publicacoes` inteira (incluía andamentos do pré-processo: 1.999 de 137.576 linhas em homologação, 22/09/2026); agora preserva andamentos (`APIPublicacaoController.php:708-729`).
5. Classificação era INSERT puro e duplicava eventos na timeline; agora `NOT EXISTS` (`:579-596`). Mas, se a etapa for apagada (`publicacao_etapa_id = NULL`) sem apagar a ponte, a reclassificação muda a publicação e **não** atualiza a ponte antiga.
6. `ProcessoForm` ao salvar reatribui `processo_id` de **todas** as publicações com aquele número, inclusive vinculadas a outro processo (RN-PRC-006), enquanto `vincularProcesso`/conversão só adotam órfãs.
7. Publicação existente nunca é atualizada pela sincronização (só sugestões/vínculos são recalculados).
8. Sugestões de prazo são apagadas e recriadas a cada sincronização que traz a publicação de novo; ids mudam; a navegação Anterior/Próximo por `id±1` quebra se os ids não forem contíguos (outras publicações intercaladas).
9. `confirma_prazo` default 'N'; o contador "Não tratado" conta publicações com data de entrega preenchida e sem prazo; o filtro do botão não (divergência).
10. Prazo corrido que cai em fim de semana não prorroga; feriados ignorados (RN-PRZ-006).
11. `ProcessoSeekWindow` usa `Processo->numero` (inexistente) e dados da sessão; abrir duas publicações em abas mistura `publicacao_id` (o código novo de pré-processo passou a usar parâmetro explícito por isso, `PublicacaoFormView.php:335-344`).
12. Família: múltiplos pais e ciclos existem na base (planilha `docs/processos-vinculados-a-si-mesmos-producao.xlsx`); um processo sob dois topos aparece nas duas famílias; com qualquer caminho oculto, fica oculto.
13. `processo_view.ultima_etapa` usa "mais recente por data", enquanto portal/cabeçalho usam "maior prioridade" (spec, seção 2); manter só a regra de prioridade.
14. A cor da etapa na lista de publicações é buscada pelo **nome** da etapa (nomes repetidos pegam a cor errada).
15. `PublicacaoEtapaForm` valida prioridade/cor únicas só na tela; `onVerificaPublicacaoEtapa` depende da prioridade para desempates.
16. Exclusão de processo não verifica andamentos, tarefas, requisições, contas, processo_publicacoes: depende das FKs do banco (mensagem crua de erro de FK).
17. `RequisicaoPagamentos` remove dependências do cliente varrendo `information_schema` (apaga de qualquer tabela que tenha a coluna `requisicao_pagamento_cliente_id`, incluindo futuras) (`:1180-1212`).
18. `protocolo_depre_entidade_devedora` é tratado como data (`dataParaBanco`) embora o nome sugira número de protocolo (`RequisicaoPagamentoVisualizacao.php:899`).
19. Requisição recusa processo cujo número termina com `/NN` (incidente) — o processo da requisição deve ser o principal; os incidentes entram como `processo_filho_id` nas etapas 2/3.
20. `tests/levantamento/RegrasPublicacaoTest.php` trata da "publicação" **do sistema** (deploy de 23/10/2026: login do portal, parcelas anteriores à atualização), não de publicações jurídicas: pertence aos módulos 06/07/11.
21. `RequisicaoPagamentoVisualizacao` e `RequisicaoPagamentoVisualizacaoAba` são cópias (~3.300 e ~4.000 linhas) com a mesma regra (`ehMle` em `:767` e `Aba:1032`).
22. Testes do módulo rodam só em `curciol_homologacao` dentro de transação com rollback (`ProcessoAutoVinculoTest.php:17-21`).

---

## 10. Vulnerabilidades e riscos de segurança

| Severidade | Descrição | Arquivo:linha | Recomendação |
|---|---|---|---|
| Crítica | Token Bearer do APChat e número de telefone fixos no código-fonte (versionados no git) | `app/control/processos/APIPublicacaoController.php:9-24` | Revogar o token, mover para cofre/variável de ambiente, remover do histórico |
| Alta | Rotina de sincronização apaga **todo** `system_sql_log` (log de auditoria SQL) a cada intimação, também quando chamada por qualquer usuário | `APIPublicacaoController.php:73-77`, `:82`, `:126` | Nunca apagar auditoria; configurar o log para não registrar o job ou usar retenção |
| Alta | `APIPublicacaoController` estende `TPage`: métodos estáticos públicos (`onExcluirVerificacaoPublicacaoEtapa`, `buscarPublicacoes`, `zerarSystemSqlLog`...) podem ser chamados por URL `?class=APIPublicacaoController&method=...` por quem tiver o programa liberado | `APIPublicacaoController.php:3` | Serviço sem rota; endpoints explícitos com autorização |
| Alta | Timeline e tela do processo aceitavam `processo_id` arbitrário (corrigido com família visível); manter a checagem no servidor | `ProcessoPublicacoesTimeLine.php:91-99`, spec seção 2 | Autorização por cliente em toda rota do portal; nunca aceitar lista de ids do cliente |
| Média | SQL montado por concatenação: `"... cliente_id = $data->cliente_id"` sem sanitização | `ProcessoSeekWindow.php:168`, `:173` | Parâmetros preparados |
| Média | Filtros por nome com escape manual de aspas (`str_replace("'", "''")`) em SQL concatenado | `ProcessoList.php:992-1019` | Parâmetros preparados |
| Média | Chave AASP trafega em query string (aparece em logs de proxy) e `file_get_contents` sem timeout (requisição pode travar o worker) | `APIPublicacaoController.php:111-113` | Cliente HTTP com timeout; mascarar a chave em logs; guardar chaves cifradas |
| Média | Filtro sem sentido `modificacao_user_id IN (SELECT id FROM system_users WHERE password != '<id>')` compara senha com id do cliente | `ProcessoList.php:937`, `:943`; `ProcessoSeekWindow.php:168` | Remover |
| Média | Texto da publicação (HTML vindo da API) é exibido sem sanitização; `resultado_busca` injeta HTML | `APIPublicacaoController.php:434`, `PublicacaoSugestaoPrazoFormView.php:48` | Sanitizar HTML (allowlist) antes de gravar/exibir |
| Média | `ProcessoSeekWindow`/`PublicacaoFormView` dependem de `TSession` (`publicacao_id`, `processo_id`, `nivel_processo`) — ações em outra aba alteram o registro errado | `ProcessoSeekWindow.php:299-320` | Ids explícitos e validados por requisição |
| Baixa | Exclusão dinâmica via `information_schema` apaga de qualquer tabela com a coluna | `RequisicaoPagamentos.php:1180-1212` | FKs com regra explícita |
| Baixa | Tela de teste `Teste471` em produção | `app/control/processos/Teste471.php` | Remover |

---

## 11. Performance e melhorias sugeridas
- **N+1** na lista de processos: cada linha abre transação e faz 2 counts de vínculo + contratos + pessoas + responsável (`ProcessoList.php:202-252`). Usar JOIN/agregação.
- **N+1** na lista de publicações: contadores carregam todas as publicações com prazo e fazem 1 consulta de tarefa por publicação a cada abertura da tela (`PublicacaoHeaderList.php:329-352`); a cor da etapa é uma consulta por linha; status conta tarefas por linha.
- Faltam índices: `publicacao(numero_unico_processo)`, `publicacao(processo_id)`, `publicacao(numero_publicacao, numero_arquivo)` (unique), `publicacao(numero_processo_principal)`, `processo_publicacoes(processo_id)`, `processo_publicacoes(publicacao_id)` e `(andamento_id)`, `processo_vinculo(principal)`/`(incidente)` + unique do par, `publicacao_sugestao_prazo(publicacao_id)`, `tarefa(publicacao_id)`.
- Consultas recursivas: desligar JIT (`SET LOCAL jit = off`) reduziu `familiaVisivel` de ~770 ms para ~25 ms; CTE `MATERIALIZED` reduziu ~85 ms para ~12 ms (`ProcessoFamiliaService.php:535-539`, `:876-886`). No novo sistema, considerar tabela de fechamento (closure table) ou ltree para a árvore.
- Sincronização: um `Pessoa::find` por profissional, uma transação por intimação, sem paralelismo/timeout; classificação percorre todas as publicações sem etapa a cada execução.
- Regras duplicadas: lógica "vincular publicações pelo número" em 4 lugares (`ProcessoForm`, `PublicacaoFormView::onCriarProcesso`, `APIPublicacaoController::vincularProcesso`, `PreProcessoService::adotarPublicacoesOrfas`) com comportamentos diferentes (sobrescreve × só órfãs). Centralizar em um serviço com uma única regra.
- Duas telas de requisição quase idênticas: unificar.
- Ids fixos (etapas 1, 2, 8, 10, 15, 16; tipo de requisição 3; tipos de processo 1/2) e status por nome: substituir por flags/códigos no cadastro.
- UX: prazo calculado sem feriados pode induzir perda de prazo — exibir aviso "contagem sem feriados" até haver calendário; destacar sugestões de mais de uma regra.

---

## 12. Dúvidas abertas para o negócio

**12.1 Contagem de prazo com feriados e suspensões.** Contexto: o cálculo do prazo sugerido. Hoje: só exclui sábado e domingo; feriados, recesso forense (20/12–20/01) e suspensões não contam; prazo corrido que vence em fim de semana não é prorrogado; `add_dias` também segue útil/corrido. Opções: (a) manter exatamente; (b) adicionar calendário de feriados nacionais/estaduais/municipais e suspensões por tribunal/comarca, com prorrogação para o próximo dia útil (CPC arts. 219, 220, 224). Muda: novas tabelas (feriado, suspensão por tribunal/comarca), vínculo do processo com a comarca/tribunal na contagem e datas diferentes das atuais.

**12.2 Classificação por etapa no cron.** Hoje o cron só baixa publicações; a classificação (`onVerificaPublicacaoEtapa`) roda só na sincronização manual e em ações de tela. Opções: (a) classificar automaticamente após cada sincronização; (b) manter manual. Muda: se o portal mostra etapas sem ação humana (só após `etapa_verificada='S'`, de qualquer forma).

**12.3 Etapas com id fixo.** O código depende das etapas 1 (sem classificação), 10 (oculta), 2/8 (abertura extrajudicial) e 15/16 (abertura judicial). Opções: (a) manter ids na migração de dados; (b) criar flags no cadastro ("oculta ao cliente", "etapa de abertura", "etapa default"). Muda: modelo de `publicacao_etapa` e migração de dados.

**12.4 Reatribuição de publicações ao salvar processo.** `ProcessoForm` move para o processo salvo todas as publicações com o mesmo número, mesmo as de outro processo; os demais caminhos só adotam órfãs. Opções: (a) só órfãs; (b) manter a sobrescrita. Muda: risco de mover publicação vinculada manualmente.

**12.5 Propagar tipo/envolvimento/área/assunto do processo para o contrato.** O código tenta (com bugs, grava assunto NULL). Opções: (a) propagar corretamente; (b) não propagar. Muda: consistência contrato × processo (módulo 05).

**12.6 Múltiplos pais.** A tela "Adicionar principal" impede, mas "Adicionar incidente", a importação e a conversão permitem um processo com dois principais. Opções: (a) proibir (unique em incidente); (b) permitir (como hoje, com regra conservadora no portal). Muda: constraint e algoritmo de família.

**12.7 MLE: data base = data do depósito.** Na criação de requisição tipo 3 a "data base do cálculo" é gravada como `data_deposito` do pagamento inicial e a data do requerimento como `data_pedido_mle`. É intencional? Muda: quando o pagamento conta como "depositado" (afeta Quitado e financeiro).

**12.8 Protocolo DEPRE é data ou número?** `protocolo_depre_entidade_devedora` é gravado como data. Muda: tipo da coluna e a tela.

**12.9 Reprocessamento de publicações existentes.** Publicação já importada nunca é atualizada (texto, datas). Opções: (a) atualizar campos vindos da API; (b) manter imutável. Muda: deduplicação/upsert.

**12.10 Contador "Não tratado".** Deve excluir publicações com data de entrega (como o filtro) ou não (como o contador)? Muda: número exibido e definição de status.

---

## 13. Inventário de arquivos analisados
- Controls (processos): `APIPublicacaoController.php`, `ProcessoForm.php`, `ProcessoFormView.php`, `ProcessoList.php`, `ProcessoVinculoForm.php`, `ProcessoSeekWindow.php`, `PreProcessoVincularList.php`, `PreProcessoVincularConfirmacao.php`, `PublicacaoHeaderList.php`, `PublicacaoFormView.php`, `PublicacaoPrazoForm.php`, `PublicacaoSugestaoPrazoFormView.php`, `SincronizarPublicacoesAPIForm.php`, `PublicacaoEtapaForm.php`, `PublicacaoEtapaHeaderList.php` (trechos), `AndamentoForm.php` (trechos), `ProcessoPublicacoesTimeLine.php` (trechos), `ConfigBuscaAPartirForm.php` (trechos), `RequisicaoPagamentos.php`, `RequisicaoPagamentoVisualizacao.php` (onSave, etapas 2/3), `RequisicaoPagamentoCampos.php`, `RequisicaoPagamentoVisualizacaoAba.php` / `RequisicaoPagamentoListagemHeaderList.php` / `RequisicaoPagamentoRelatorioDinamico.php` / `RequisicaoPagamentoEtapa3Visualizacao.php` (grep); demais listados em 1 por nome/tamanho.
- Controls (configuracoes): `ConfigBuscaPrazoForm.php`, `MovimentacaoForm.php` (modelo), cadastros auxiliares (padrão gerado); `LogCrontabHeaderList.php:233-243`.
- Controls (basico): `PublicacaoAlterEtapaForm.php`, `ProcessosFormViewInterno.php` (trechos).
- Models: todos os listados no escopo (atributos, constantes, `onBeforeDelete`), `ProcessoIdentificado.php`.
- Services: `PreProcessoService.php`, `ProcessoFamiliaService.php`, `calculaDataService.php`, `RequisicaoQuitacaoService.php`.
- Testes: `tests/processos/ProcessoAutoVinculoTest.php`, `tests/levantamento/RegrasPublicacaoTest.php`.
- Docs: `docs/spec-portal-processos-vinculados.md`; `docs/processos-vinculados-a-si-mesmos-producao.xlsx` (só citado, não aberto).
- Migrações: `2026-09-22-pre-processo.sql`, `2026-09-23-pre-processo-ajustes.sql`, `2026-09-23-pre-processo-vinculo-inline.sql`, `2026-09-24-publicacao-etapa-detalhamento.sql`, `2026-10-15-processo-autovinculo.sql`.
- Esquema: `E:\Projetos\Curciol Node\docs\banco\curciol-schema.sql` (tabelas processo, publicacao, processo_vinculo, processo_publicacoes, publicacao_etapa, config_busca_*, publicacao_sugestao_prazo, publicacao_profissional, andamento, requisicao_pagamento_cliente/etapa3; índices; FKs; view_publicacao).
- Git: commits f304dd7, f02b939, 456abaf, 8b5ebe2, 7e37a3c, 1af5510, 426743d, c71d237, 2e78bd5.
