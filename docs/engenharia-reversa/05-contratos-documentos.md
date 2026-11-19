# Módulo: 05 — Contratos e Documentos

> Fonte: `E:\Projetos\Curciol` (branch main = produção, commit cb1ef83). Toda afirmação cita a fonte como `caminho/arquivo.php:linha` ou `commit <hash>`.
> Nunca copie senhas, tokens, chaves ou dados pessoais reais para este documento. Exemplos com nomes/valores são fictícios.
> Esquema real do banco conferido em `E:\Projetos\Curciol Node\docs\banco\curciol-schema.sql`.

Legenda usada no texto: **[RN]** regra de negócio a preservar · **[FW]** detalhe do Adianti (não reproduzir) · **[BUG]** gambiarra/bug (com recomendação).

---

## 1. Visão geral

**Propósito.** Cadastrar os contratos de honorários do escritório (clientes, representantes, objeto, área/assunto, formas de pagamento, divisão entre colaboradores), gerar os documentos do contrato (DOCX + PDF) a partir de modelos Word com variáveis, gerar o financeiro (conta a receber + parcelas) a partir de cada "pagamento" do contrato, desfazer esse financeiro, vincular processos ao contrato e gerar documentos avulsos (fora de contrato).

**Atores.**
- Usuários internos em geral (abrem a lista de contratos; veem só os contratos em que aparecem no repasse, ver RN-CTR-040).
- "Usuários privilegiados" identificados **por id fixo de `system_users`** (ver §7): veem todos os contratos, cadastram, alteram status, veem a aba Repasse.
- Profissionais (pessoa do usuário no grupo `Grupo::PROFISSIONAL`): podem imprimir PDF, gerar/desfazer financeiro (junto com a permissão abaixo).
- Grupo Financeiro (quem tem permissão no programa `ModalContratoGerarFinanceiro`): gerar/desfazer financeiro (commit 402fd3f).

**Menus** (`menu.xml`):
| Menu | Item | Classe |
|---|---|---|
| Contratos | Gerar Contrato | `GerarContratoForm` (`menu.xml:99-101`) |
| Contratos | Contratos | `ContratoList` (`menu.xml:103-105`) |
| Documentos | Gerar | `DocumentoAvulsoForm` (`menu.xml:53-58`) |
| Configurações > Documentos | Tipos de modelo | `TipoModeloDocumentoList` (`menu.xml:265-267`) |
| Configurações > Documentos | Modelos de documento | `ModeloDocumentoHeaderList` (`menu.xml:269-271`) |
| Configurações > Contratos | Configuração de Contrato | `ContratoConfiguracaoForm#onEdit#key=1` (`menu.xml:357-359`) |
| Configurações > Contratos | Configuração de Clones | `ClonesHeaderList` (`menu.xml:362-364`) |
| Configurações > Contratos | Status de Contrato | `ContratoStatusHeaderList` (`menu.xml:367-369`) |
| Configurações > Contratos | Opções de pagamento | `ContratoPagamentoOpcaoList` (`menu.xml:371-373`) |
| Configurações > Contratos | Eventos | `ContratoPagamentoEventoList` (`menu.xml:375-377`) |
| Configurações > Contratos | Indexadores | `ContratoPagamentoIndexadorList` (`menu.xml:379-381`) |

Telas sem menu, abertas por ações: `ContratoForm`, `ContratoDateForm` (`app/control/basico/`), `ContratoFormView`, `ContratoAlterarStatusForm`, `ContratoDocumentoForm`, `ContratoPagamentoParcelaDescritivoForm`, `ModalContratoGerarFinanceiro`, `ContratoSeekWindow` (usada por `ProcessoForm`, módulo 04), `ProfissionalPorParcela` (aberta por `ContaForm`, módulo 06), `TmpDocumentoSimpleList`.

Código morto/sem uso: `ContratoFormSemRepasse` (cópia antiga do `ContratoForm` sem numeração por ano nem soma de percentuais; nenhuma referência), `ContratoDocumentoDocument` (`app/control/financeiro/ContratoDocumentoDocument.php`, gera PDF HTML com `app/documents/ContratoDocumentoDocumentTemplate.html` via `AdiantiHTMLDocumentParser`; sem referências), `GerarContratoForm::onGerar()` (`GerarContratoForm.php:1058-1172`, usa variáveis indefinidas; nunca chamado), `apagarArquivosService` (`app/service/apagarArquivosService.php`, recursão chama função global inexistente `unlinkRecursive`).

---

## 2. Entidades e dados

Convenção: todas as PKs `id integer` serial. Campos `data_criacao`/`data_modificacao` são preenchidos pelo Adianti via `CREATEDAT`/`UPDATEDAT`; `criacao_user_id`/`modificacao_user_id` via `CREATED_BY_USER_ID`/`UPDATED_BY_USER_ID` quando a constante existe, senão manualmente na tela. Nenhuma tabela do módulo tem soft delete. **Booleans são `char(1)` 'S'/'N'** (manter semântica; no novo sistema usar boolean).

### 2.1 `contrato` (`app/model/Contrato.php`)
| Campo | Tipo | Obrig. | Significado |
|---|---|---|---|
| escritorio_id | int FK escritorio | sim | Sempre 1 no "Gerar contrato" (`GerarContratoForm.php:676`); combo obrigatório no cadastro (`ContratoForm.php:166`) |
| numero | varchar(30) | sim | "NNNNNNN/AAAA" (7 dígitos zero-padded + "/" + ano). Ver RN-CTR-001/002 |
| objeto | text | sim | Texto do objeto do contrato; vira `${objeto}` nos documentos |
| valor | double | não | Não usado (sempre gravado null, `ContratoForm.php:1376-1380`) |
| quantidade_parcelas | int | não | Não usado |
| tipo_processo_id | FK tipo_processo | não | |
| area_id | FK area | não | Define os "documentos obrigatórios" (`documento_base_contrato`) e o texto da descrição da conta |
| assunto_id | FK assunto | não | Combo dependente da área |
| envolvimento_id | FK envolvimento | não | Combo dependente do tipo de processo |
| contrato_status_id | FK contrato_status | não (no banco) | Default 1 na criação |
| data_criacao, criacao_user_id, data_modificacao, modificacao_user_id | auditoria | | |

Relacionamentos 1:N: `contrato_pessoa`, `contrato_representante`, `contrato_repasse`, `contrato_pagamento_parcela`, `contrato_documento`, `contrato_processo`, `atendimento_contrato` (módulo 03), `conta.contrato_id` (módulo 06, FK `fk_conta_10`).

### 2.2 `contrato_pessoa` — clientes do contrato (N:N contrato↔pessoa)
`contrato_id` (NN, FK), `cliente_id` (NN, FK pessoa), `percentual` double (% de participação do cliente; soma deve ser 100 — RN-CTR-012). Sem unique (`contrato_id, cliente_id`) no banco; a geração de financeiro não-solidária recusa duplicados (RN-FIN-011).

### 2.3 `contrato_representante`
`contrato_id`, `representante_id` (FK pessoa, grupo `REPRESENTANTE_LEGAL`). Preenchido automaticamente no "Gerar contrato" com o representante **principal** de cada cliente PJ (`GerarContratoForm.php:800-808`).

### 2.4 `contrato_repasse` — "Repasse"/"Profissionais"/"Parceiro" do contrato
`contrato_id`, `pessoa_id` (FK pessoa, grupos PARCEIRO ou PROFISSIONAL), `percentual` double. É a divisão prevista do honorário entre colaboradores; usada para sugerir a divisão no "Gerar financeiro" (RN-FIN-003) e para a visibilidade da lista (RN-CTR-040). Detalhe do repasse: ver módulo 07.

### 2.5 `contrato_pagamento_parcela` — "Pagamento" do contrato
Nome enganoso: cada linha é **uma forma/condição de pagamento** do contrato (ex.: "Entrada de R$ 1.000 em 3x"), não uma parcela financeira.
| Campo | Tipo | Significado |
|---|---|---|
| contrato_id | int NN FK | |
| contrato_opcao_pagamento_id | int NN FK `contrato_pagamento_opcao` | Opção de pagamento (configura quais campos são exigidos e o texto) |
| valor | double | Valor total desta condição |
| data_pagamento | date | Data (1º vencimento) |
| contrato_evento_id | FK `contrato_pagamento_evento` | Evento (ex.: "trânsito em julgado") |
| complemento_indexador | varchar(255) | "Número do indexador" (ex.: 30 → 30% / 30 salários) |
| unidade_indexador_id | FK `unidade_indexador` | Unidade (símbolo e extenso, ex.: "%" / "por cento") |
| contrato_indexador_id | FK `contrato_pagamento_indexador` | Indexador (ex.: "do proveito econômico") |
| numero_parcelas | int | Quantidade de parcelas (1..2000 no spinner) |
| descritivo | text | Cláusula gerada a partir de `descricao1`/`descricaon` da opção (RN-CTR-020); editável |
| saldo | double | Saldo ainda não gerado no financeiro (null quando nada ou tudo gerado) |
| status_contrato_pagamento_id | FK `status_contrato_pagamento` | 1 Em aberto (ou null), 2 Gerado com saldo, 3 Gerado |
| auditoria | | |

`lancamento.contrato_parcela_id` (FK `fk_lancamento_5_1`) liga cada parcela financeira gerada ao pagamento de origem (`curciol-schema.sql:2111`).

### 2.6 Tabelas de configuração de pagamento
- `contrato_pagamento_opcao`: `nome` varchar(255) NN; `recebe_valor`, `recebe_data`, `recebe_evento`, `recebe_indexador` char(1) NN default 'N'; `descricao1` text NN (texto para 1 parcela); `descricaon` text NN (texto para >1 parcela); auditoria.
- `contrato_pagamento_evento`: `nome`; auditoria.
- `contrato_pagamento_indexador`: `nome`; auditoria.
- `unidade_indexador`: `nome` varchar(255) NN, `extenso` text, `simbolo` varchar(10); auditoria. **[BUG]** o model declara `DELETEDAT = UPDATEDAT = CREATEDAT = 'data_criacao'` (`app/model/UnidadeIndexador.php:9-11`) — soft delete apontando para a data de criação; sem tela no escopo (cadastro inexistente no menu). Recomendação: tabela simples com CRUD, sem soft delete.
- `status_contrato_pagamento`: `nome`. Valores fixos usados no código: 1 Em Aberto, 2 Gerado com Saldo, 3 Gerado (`ContratoFormView.php:346-374`, `ModalContratoGerarFinanceiro.php:603-615`). `onBeforeDelete` impede excluir se usado (`StatusContratoPagamento.php:242-249`).

### 2.7 `contrato_status`
`nome` varchar(255) NN, `cor` varchar(10) (cor hex do rótulo na lista e na visão). `onBeforeDelete`: "Não é possível deletar este registro pois ele está sendo utilizado em outra parte do sistema" se houver contrato com o status (`app/model/ContratoStatus.php:243-251`). O id 1 é o status inicial (fixo no código).

### 2.8 `contrato_config` (linha única id=1)
`clausula_pagamento` integer NN — número da cláusula do contrato onde entram os pagamentos; usado como prefixo "N.1", "N.2"… (RN-DOC-030). Editado em `ContratoConfiguracaoForm` (spinner obrigatório, `ContratoConfiguracaoForm.php:33,37`).

### 2.9 `clones` (linha única id=1)
`qtd` integer — quantidade máxima de blocos `CLONE1..CLONEqtd` que o gerador tenta clonar em cada DOCX (RN-DOC-020). "Clones" **não** são cópias de contratos: são blocos repetíveis no Word (um por cliente).

### 2.10 `contrato_processo`
`contrato_id` NN FK, `processo_id` NN FK processo, auditoria. Sem unique no banco; a tela impede duplicar (RN-CTR-050).

### 2.11 `contrato_documento` — documentos gerados para o contrato
`contrato_id` NN, `modelo_documento_id` NN FK, `dt_preenchimento` timestamp NN, `autenticador` text, `dt_validade` timestamp, `filename` text (caminho **sem extensão**; existem `filename.docx` e `filename.pdf`), auditoria (o user é setado à mão).

### 2.12 Modelos de documento
- `tipo_modelo_documento`: `nome`; auditoria. Agrupa modelos (filtro de combo).
- `modelo_documento`: `nome` text NN (forçado maiúsculo; "/" trocado por "_", `ModeloDocumentoForm.php:98` e onSave), `ativo` char(1) NN default 'S', `tipo_modelo_documento_id` NN FK, `clausula_pagamento` int (não usado pelo gerador atual), auditoria.
- `modelo_doc_tipo_aplicacao` (fixa): 1 FINANCEIRO, 2 ATENDIMENTO, 3 CONTRATO, 4 PROCESSO, 5 GERAR (`app/model/ModeloDocTipoAplicacao.php:9-13`).
- `modelo_doc_aplicacao`: N:N modelo ↔ tipo de aplicação. CONTRATO = aparece em "Adicionar documento" do contrato; GERAR = aparece no "Gerar contrato".
- Variantes por tipo de cliente (cada uma: `modelo_documento_id`, `filename` = caminho do .docx, e flags 'S'/'N' de **dados obrigatórios**):
  - `modelo_documento_pf`: objeto, informacoes_pagamento, nacionalidade, estado_civil, profissao, rg, cpf, endereco, data_nascimento.
  - `modelo_documento_pfrep` (PF com representante legal, ex.: menor): os mesmos de PF + nacionalidade_rep, estado_civil_rep, profissao_rep, rg_rep, cpf_rep, endereco_rep, data_nascimento_rep.
  - `modelo_documento_pj`: objeto, informacoes_pagamento, cnpj, endereco, data_abertura, nacionalidade_rep, estado_civil_rep, profissao_rep, rg_rep, cpf_rep, endereco_rep, data_nascimento_rep.
  - `modelo_documento_misto` (UNIQUE `modelo_documento_id`): objeto, informacoes_pagamento, pf_cpf, pf_rg, pf_data_nascimento, pf_nacionalidade, pf_estado_civil, pf_profissao, pf_endereco, pj_cnpj, pj_data_abertura, pj_endereco, pj_rep_cpf, pj_rep_rg, pj_rep_data_nascimento, pj_rep_nacionalidade, pj_rep_estado_civil, pj_rep_profissao, pj_rep_endereco.
  - Defaults no banco: 'N' (ex.: `modelo_documento_pf`).
- `documento_base_contrato`: `area_id` FK, `modelo_documento_id` FK — modelos que o botão "Gerar documentos" do contrato gera para contratos daquela área. Cadastrado em `AreaProcessoForm` (módulo 04).
- `documento` (módulo 03): documentos de atendimento; compartilha o espaço de autenticadores.
- `tmp_documento`: `nome` varchar(255) NN, `filename` text — lista temporária dos documentos avulsos gerados (tabela global, sem usuário!).

### 2.13 Tabelas de outros módulos tocadas
`conta`, `lancamento`, `conta_profissional`, `lancamento_profissional`, `lancamento_profissional_ajuste`, `repasse_colaborador`, `extrato` (módulo 06/07); `pessoa`, `pessoa_endereco`, `pessoa_representantes_legais`, `pessoa_grupo` (módulo 01); `processo` (módulo 04); `atendimento_contrato` (módulo 03).

---

## 3. Telas e funcionalidades

### 3.1 `ContratoList` (lista) — `app/control/contratos/ContratoList.php`
- Colunas: Número (ordenável), Cliente (`contrato_pessoa_cliente_to_string`), Assunto, Parceiro (`contrato_repasse_pessoa_to_string`), Status (rótulo com fundo `contrato_status.cor`) (`:130-152`).
- Filtros do cabeçalho: número (texto, Enter), cliente (autocomplete por nome), assunto (multi-check), parceiro (autocomplete), status (combo). Cortina de filtros: número, cliente, parceiro, área (→ assunto dependente), objeto (`:48-106`). Busca de texto sem acento (`unaccent ... ilike`) e filtros somados (`FiltroLista::acumular`, commit b9866e0, 7828ebc).
- Ordem padrão: `data_criacao desc`, 20 por página (`:842-853`).
- Ações: "Visualizar Contrato" → `ContratoFormView`; botões Cadastrar (`ContratoForm`, visível só para users [1,3,4,5,17], `:282-287`), Filtros, Limpar filtros, Atualizar, Exportar (CSV/XLS/PDF/XML — padrão Adianti), Gerar Contrato (`GerarContratoForm`).
- Visibilidade: RN-CTR-040.

### 3.2 `GerarContratoForm` (assistente "Gerar contrato") — ver fluxo completo em §5.1
Passos na mesma página, alternados por "Próximo"/"Anterior" (`onAnterior` não faz nada, `:566-577`):
1. Número (oculto) + **Clientes** (multi-busca por nome, grupo CLIENTE, mín. 2 letras, máscara "{nome} - {cpf_cnpj}"; obrigatório).
2. **Objeto** (texto, label "A Contratada patrocinará em favor do Contratante, serviços profissionais de advocacia para:"), Tipo de processo, Envolvimento, Área, Assunto (buscas simples, não dependentes aqui).
3. **Pagamentos** (detalhe): Opção de pagamento, Valor, Data, Evento, Número do indexador + Unidade, Indexador, Número de parcelas (spinner 1..2000, default 1). Campos começam desabilitados e são habilitados conforme a opção (RN-CTR-021). Grid com Editar/Excluir.
4. **Tipo de modelo** + **Documentos** (multi-select de modelos do tipo que tenham aplicação GERAR, `onChangeTipo :374-395`).

### 3.3 `ContratoForm` (cadastro/edição, cortina 70%)
Abas: **Informações** (Id, Escritório*, Tipo de processo → Envolvimento, Área → Assunto, Status* (default 1), Objeto* (textarea), auditoria), **Clientes** (lista: cliente [grupo CLIENTE] + percentual, com total), **Representante** (lista de pessoas do grupo REPRESENTANTE_LEGAL, busca por cpf_cnpj/nome/rg_ie), **Pagamentos** (mesmo detalhe do §3.2, com validações RN-CTR-021), **Repasse** (lista "Parceiro" [grupos PARCEIRO/PROFISSIONAL, mín. 3 letras] + percentual, default 100) (`ContratoForm.php:250-390`).
- Comportamentos: ao escolher cliente, sugere percentual = 100 − soma dos demais (`onSelectCliente :827-865`); ao escolher parceiro, usa `parceiro.percentual` cadastrado ou 100 − soma (`onSelectPessoaRepasse :939-980`); máscara de percentual digitando centavos (0,00 a 100,00, limita a 100) e total recalculado a cada 1s (`:420-724`) [FW].
- Botões: Salvar (`onChamaDateForm`: se novo, abre `ContratoDateForm` para escolher o **ano de referência** — combo ano atual até ano−10, default atual; se edição, salva direto), Cancelar, Sair. O botão "SalvarReal" fica oculto [FW] (`:726-742`).
- Validações e efeitos: RN-CTR-001, 010-014, RN-FIN-030. Mensagens: "Você não tem permissão para alterar o status do contrato."; "A soma do percentual de repasse deve ser igual a 100! Total atual: X"; "A soma do percentual de clientes deve ser igual a 100! Total atual: X"; "Ano de referência do contrato não informado."; "Registro salvo.".
- Se veio de atendimento (`atendimento_id`), cria `atendimento_contrato` e volta para `AtendimentoFormView` aba 4 (`:1421-1433`); senão abre `ContratoFormView`.

### 3.4 `ContratoFormView` (visão do contrato, cortina 70%)
Cabeçalho: Id, Número, Status (rótulo colorido) + link "Alterar Status" (`ContratoAlterarStatusForm`), Objeto, auditoria. Botões de cabeçalho: Excluir, Editar, Fechar.
Abas:
- **Documentos**: "Adicionar documento" (`ContratoDocumentoForm`), "Gerar documentos" (oculto se o contrato já tem algum documento, `onShow :1257-1262`). Grid: Código, Tipo de documento, Autenticador, Validade, Criado em/por, Atualizado em/por; ações Invalidar (nunca aparece, `canInvalidar` retorna false, `:712-727`), Imprimir (abre `filename.pdf`, só para profissional, `:743-766`), Download (`filename.docx`).
- **Clientes**: cliente + percentual com total.
- **Pagamentos**: Opção, Descritivo, Valor, Saldo, Data, Evento, Nº do indexador, Indexador, Nº de parcelas, Status (selo; status 2/3 vira link para a última conta a receber do contrato). Ações: Gerar financeiro (RN-FIN-001), Desfazer financeiro (RN-FIN-020), Descritivo (edita só o texto, `ContratoPagamentoParcelaDescritivoForm`). Ordem `contrato_opcao_pagamento_id asc`.
- **Processos**: busca de processo (por `numero_cnj_numero`/`numero_outro`, mín. 3, exclui já vinculados) + botão Vincular; grid Processo (link para `ProcessoFormView`; sufixo "(pré-processo)"), Tipo, Área, Status processual, Responsável, Distribuição; ação Desvincular. Vazio: "Nenhum processo vinculado a este contrato." (`:481-571`).
- **Repasse** (aba separada): parceiro + percentual com total; oculta para quem não é user [1,3,4,5] (`onShow :1245-1252`).

### 3.5 `ContratoAlterarStatusForm` (janela 50%)
Combo de status + Salvar → grava `contrato_status_id` e reabre a visão. **Sem checagem de usuário** (ver §10).

### 3.6 `ContratoDocumentoForm` ("Adicionar documento ao contrato")
Combo de modelos **ativos** com aplicação CONTRATO; "Data de validade" (campo não editável, na prática vazio). Salvar: gera o documento para o **primeiro cliente** do contrato (ordem id) com o primeiro profissional do repasse (RN-DOC-012) e grava `contrato_documento`.

### 3.7 `ContratoPagamentoParcelaDescritivoForm` (janela)
Edita apenas `descritivo` do pagamento (TText 140px). Permite mesmo com financeiro gerado.

### 3.8 `ModalContratoGerarFinanceiro` (janela 850px) — RN-FIN-*
Campos: Contrato (somente leitura), Categoria de conta* (contas de tipo AMBOS/RECEBER; **default id 20**), Descrição*, Valor*, Data de vencimento*, Forma de pagamento* (`tipo_pagamento`), Parcelas* (1..2000), Pagamento Solidário? (switch S/N, default S), Conta-caixa prevista (opcional, só ativas; dica "Opcional. Vem preenchida na hora de quitar, onde passa a ser obrigatória."), lista Profissional (pessoas PARCEIRO/PROFISSIONAL) / Valor / Repasse (%) (`:47-275`).
JS: mudar valor do profissional recalcula % (= valor/total×100) e vice-versa; trocar profissional, adicionar linha ou mudar o valor total redistribui igualmente (base = floor(total/qtd, 2 casas); última linha recebe a sobra; % base = floor(100/qtd, 2 casas)) (`:340-448`) [regra de UX].
`onShow`: se o contrato já tem conta a receber, preenche descrição, categoria e conta-caixa com os dela (`:1210-1229`).

### 3.9 `ProfissionalPorParcela` (janela, aberta pelo `ContaForm`, módulo 06)
Edita a divisão de profissionais (`lancamento_profissional`) de **uma parcela** (lancamento). Validações: parcela quitada não altera ("A parcela já foi quitada. A distribuição dos profissionais não pode mais ser alterada."), valor > 0, profissional único, % entre 0 e 100, valor ≤ valor da parcela, **soma dos % = 100,00 exato (em centésimos)** e **soma dos valores = valor da parcela exato (centavos)** (`ProfissionalPorParcela.php:505-615`). Detalhes no módulo 06/07.

### 3.10 `ContratoSeekWindow` — busca de contrato para vincular a processo (módulo 04)
Filtros: cliente (id), assunto, número, objeto (`:256-286`).

### 3.11 Configurações
- `ContratoConfiguracaoForm`: "Clausula padrão de pagamento" (spinner, obrigatório), sempre id=1.
- `ClonesHeaderList`/`ClonesForm`: coluna "Quantidade de Clones Disponível no Sistema:"; campo `qtd` (TEntry sem validação).
- `ContratoStatusHeaderList`/`ContratoStatusForm`: Nome* (máx 255), Cor (TColor).
- `ContratoPagamentoOpcaoList`/`Form`: Nome* (tag `[opcao_pagamento]`), Recebe valor*/data*/evento*/indexador* (switch S/N, default N), "Descrição no documento para uma parcela"* (`descricao1`), "…para mais de uma parcela" (`descricaon`), com legenda das tags (RN-CTR-020) (`ContratoPagamentoOpcaoForm.php:31-109`).
- `ContratoPagamentoEventoList`/`Form`, `ContratoPagamentoIndexadorList`/`Form`: só Nome* (máx 255).
- `TipoModeloDocumentoList`/`Form`: Nome* (máx 255).
- `ModeloDocumentoHeaderList`/`ModeloDocumentoForm`: Código, Ativo* (switch, default S), Nome* (maiúsculas), Tipo de modelo*, Aplicações (check group dos 5 tipos). Abas internas **Pessoa Física**, **Pessoa Jurídica**, **PF com representante**, **Misto**; cada uma mostra a lista de variáveis disponíveis (`ModeloDocumento::VARIAVEIS_*`), os switches de "Informações obrigatórias" (texto: "ATENÇÃO: Não será possível gerar o documento se alguma informação obrigatória estiver vazia.") e o upload do .docx (só extensão docx). Mensagens: "Falha ao armazenar arquivo de pessoa física/jurídica/física com representante." (`ModeloDocumentoForm.php:35-1104`). Arquivo salvo em `files/documents` (trait `AdiantiFileSaveTrait`, que cria subpasta pelo id) [FW].

### 3.12 Documentos avulsos: `DocumentoAvulsoForm` → `TmpDocumentoSimpleList`
- Passo 1: tipo de modelo; passo 2: modelos (check group do tipo; **não filtra por ativo nem aplicação**); passo 3: clientes (multi) e objeto opcional (`DocumentoAvulsoForm.php:171-290`). Mensagens de toast: "Selecione o tipo de modelo de documento para gerar.", "Selecione o(s) modelo(s) de documento para gerar.", "Selecione o(s) cliente(s) para gerar.".
- Ao entrar no passo, **apaga toda a tabela `tmp_documento`** (`:176`). Valida cada cliente×modelo (RN-DOC-001); gera **um documento por cliente e por modelo** (modo único) e insere em `tmp_documento` (nome = "<modelo> <cliente>").
- `TmpDocumentoSimpleList`: lista com Imprimir (PDF, condição `canPdf`) e Download (DOCX); "Finalizar" apaga toda a `tmp_documento` e tenta apagar arquivos de um caminho absoluto fixo `/var/www/.../files/documents/temporario` (`TmpDocumentoSimpleList.php:150-166`) — ver §9/§10.

---

## 4. Regras de negócio

### 4.1 Numeração e cadastro do contrato (CTR)

**RN-CTR-001 — Número no cadastro manual.** Ao salvar contrato **novo** pelo `ContratoForm`, o usuário escolhe o ano de referência (ano atual até 10 anos atrás) e o número é `LPAD(max+1, 7, '0') || '/' || ano`, onde `max` = maior parte numérica antes da "/" entre contratos do mesmo ano que casam `^[0-9]+/[0-9]{4}$`, ignorando "0000000/ano". Usa `LOCK TABLE contrato IN SHARE ROW EXCLUSIVE MODE` dentro da transação. Ex.: existem 0000041/2026 e 0000043/2026 → próximo 0000044/2026. Na edição o número não muda.
Fonte: `ContratoForm.php:1277-1284`, `:1656-1683`; `ContratoDateForm.php:44-79`.

**RN-CTR-002 — Número no "Gerar contrato".** Sempre ano atual. `onShow` sugere: se não existe "0000001/AAAA" → "0000001/AAAA"; senão pega o **último contrato carregado** do ano (sem ORDER BY), tira o sufixo e incrementa até achar número livre. No "Próximo" final, revalida incrementando até livre. Fonte: `GerarContratoForm.php:1020-1056`, `:657-672`.
**[BUG]** usa `rtrim($numero, '/2026')`, que remove **caracteres** '/', '2', '0', '6' do fim, não o sufixo: "0000120/2026" vira "00001" → testa 0000002, 0000003… até achar livre (pode preencher buracos e fazer centenas de consultas). Sem lock → corrida entre usuários. **Recomendação:** um único gerador (RN-CTR-001) com sequência/lock por ano, usado pelos dois fluxos.

**RN-CTR-003 — Defaults na criação pelo assistente.** `escritorio_id = 1`, `contrato_status_id = 1`, objeto/tipo/envolvimento/área/assunto do formulário (`GerarContratoForm.php:674-685`).

**RN-CTR-004 — Repasse inicial automático (assistente).** Insere `contrato_repasse` para a pessoa id **1882** (comentário: "Curciol Sociedade de Advogados") com percentual null e, se a pessoa do usuário logado tiver `tipo_profissional_id == 1` (advogado), também para ela, percentual null (`GerarContratoForm.php:690-710`). **[BUG]** id fixo; percentuais nulos fazem a soma ≠ 100 e a sugestão de valores no "Gerar financeiro" sair zerada (RN-FIN-003). Recomendação: parametrizar "pessoa do escritório" (há `RepasseColaboradorService::pessoasCurciol()` por CNPJ) e exigir percentuais.

**RN-CTR-005 — Percentual dos clientes no assistente.** `base = floor(100 / n)`; o último recebe `base + (100 − base×n)`. Ex.: 3 clientes → 33, 33, 34; 7 → 14×6 e 16. Inteiros (`GerarContratoForm.php:785-797`).

**RN-CTR-006 — Representantes automáticos.** Para cada cliente que tenha registro em `pessoa_representantes_legais` com `principal = 'S'` (consulta por `pessoa_juridica_id = cliente`, vale também para PF com representante), grava `contrato_representante` (`GerarContratoForm.php:799-808`).

**RN-CTR-010 — Campos obrigatórios do cadastro.** Escritório, Objeto, ao menos um Cliente (`ContratoForm.php:166-168`).

**RN-CTR-011 — Soma do repasse.** Se a soma dos percentuais de repasse for > 0, deve ser 100 (tolerância 0,0001), senão erro "A soma do percentual de repasse deve ser igual a 100! Total atual: 95,00". Soma 0 (todos vazios) é aceita. Percentuais aceitam "33,33", "33.33", "33,33%" (`ContratoForm.php:1382-1391`, `:1812-1851`; commit c99a8c0).

**RN-CTR-012 — Soma dos clientes.** Mesma regra para `contrato_pessoa.percentual` ("A soma do percentual de clientes deve ser igual a 100! …") (`ContratoForm.php:1393-1402`).

**RN-CTR-013 — Quem altera status no cadastro.** Na edição, se o status mudou e o usuário não é id 3, 4 ou 5 → "Você não tem permissão para alterar o status do contrato." (`ContratoForm.php:1266-1275`). **[BUG]** ids fixos e burlável por `ContratoAlterarStatusForm` (§10). Recomendação: permissão "alterar status de contrato".

**RN-CTR-014 — Salvar detalhes.** Clientes, representantes e repasses são regravados (delete+insert) a cada salvamento; pagamentos via master-detail preservando ids (RN-FIN-030). No caminho "novo contrato" (pacote vindo do `ContratoDateForm`) as três listas são apagadas e regravadas manualmente (`:1711-1791`).

**RN-CTR-015 — Assunto sugere objeto.** Ao escolher assunto, se objeto vazio, preenche com `AssuntoContrato.descricao` (`ContratoForm.php:807-825`). **[BUG]** lê `assunto_contrato_id`, campo que não existe no form (o campo é `assunto_id`) → nunca dispara. Dúvida §12.

**RN-CTR-016 — Exclusão do contrato.** Só com confirmação. Bloqueios em ordem: (a) algum pagamento com financeiro gerado → "Este contrato tem financeiro gerado (pagamento(s) "Opção - R$ 1.000,00", …) e não pode ser excluído. Use "Desfazer financeiro" em cada pagamento na aba Pagamentos antes de excluir o contrato."; (b) existe conta a receber (`tipo_conta_id='1'`) com o contrato → "Este contrato tem N conta(s) a receber gerada(s) e não pode ser excluído. Exclua as contas a receber do contrato antes."; (c) tem processo vinculado → "Esse contrato está vinculado a um processo e não pode ser removido!". Depois apaga `contrato_pessoa` e o contrato. Fonte: `ContratoFormView.php:1189-1239`; `ContratoFinanceiroService.php:305-324`; commit acc1acc. **[BUG]** não apaga `contrato_representante`, `contrato_repasse`, `contrato_pagamento_parcela`, `contrato_documento` → erro de FK do banco. Recomendação: excluir em cascata os detalhes (ou soft delete) após as checagens.

### 4.2 Pagamentos do contrato e descritivo (CTR-02x)

**RN-CTR-020 — Descritivo do pagamento.** Ao gravar cada pagamento, texto = `opcao.descricao1` se `numero_parcelas == 1`, senão `opcao.descricaon`; substitui as tags (substituição literal, colchetes):
| Tag | Valor |
|---|---|
| `[opcao_pagamento]` | `opcao.nome` |
| `[valor]` | valor com 2 casas, vírgula decimal, **sem** separador de milhar ("1500,00") |
| `[valor_extenso]` | extenso em moeda (lib `phputil\extenso`, `Extenso::MOEDA`) |
| `[data]` | data_pagamento "dd/mm/aaaa" |
| `[data_extenso]` | "dd de <mês por extenso> de aaaa" (`DateService::getMonthName`) |
| `[numero_parcelas]` | número |
| `[numero_parcelas_extenso]` | extenso feminino ("três") |
| `[numero_indexador]` | `complemento_indexador` |
| `[numero_indexador_extenso]` | extenso masculino do complemento |
| `[unidade_indexador]` / `[unidade_indexador_extenso]` | `unidade_indexador.simbolo` / `.extenso` |
| `[indexador]` | `contrato_pagamento_indexador.nome` |
| `[evento]` | `contrato_pagamento_evento.nome` |
Exemplo (fictício): descricaon = "[valor] ([valor_extenso]) em [numero_parcelas] ([numero_parcelas_extenso]) parcelas, a partir de [data]" → "3000,00 (três mil reais) em 3 (três) parcelas, a partir de 10/12/2026".
Fonte: `ContratoForm.php:1323-1374`; `GerarContratoForm.php:738-775`; legenda em `ContratoPagamentoOpcaoForm.php:96-105`.
**[BUG]** (a) o extenso recebe `(float)"1500,50"` = 1500 → **centavos somem do extenso** ("mil e quinhentos reais" para 1.500,50); (b) sem data, `new DateTime(null)` = hoje → `[data]` sai com a data de hoje; (c) o descritivo é regerado a cada salvar do cadastro, perdendo edição manual feita pelo "Descritivo"; (d) no `ContratoForm` erro dentro do callback só mostra mensagem e segue. Recomendação: extenso com centavos ("mil e quinhentos reais e cinquenta centavos"), tags vazias quando o dado não existe, e decidir se o descritivo editado manualmente deve ser preservado (§12).

**RN-CTR-021 — Campos exigidos pela opção.** Ao escolher a opção: `recebe_valor='N'` limpa e desabilita Valor; idem `recebe_data` (Data), `recebe_evento` (Evento), `recebe_indexador` (Indexador, Unidade e Número do indexador). Rótulo fica vermelho quando exigido. No `ContratoForm`, ao adicionar: Opção e Nº de parcelas sempre obrigatórios; se `recebe_valor='S'` → "O campo Valor é obrigatório."; `recebe_data` → "O campo Data é obrigatório."; `recebe_evento` → "O campo Evento é obrigatório."; `recebe_indexador` → "O campo Indexador é obrigatório." e "O campo Complemento do indexador é obrigatório." (unidade não é exigida) (`ContratoForm.php:867-937`, `:982-1037`). **No `GerarContratoForm` só Opção e Nº de parcelas são validados** (`GerarContratoForm.php:403-421`) — divergência; recomendação: usar as mesmas validações nos dois.

**RN-CTR-022 — Nº de parcelas padrão** = 1 quando vazio (`GerarContratoForm.php:736`).

### 4.3 Geração do financeiro a partir do pagamento (FIN) — contato com módulo 06/07

**RN-FIN-001 — Quem vê "Gerar financeiro".** Botão visível se: o usuário tem permissão no programa `ModalContratoGerarFinanceiro` **e** a pessoa do usuário está no grupo PROFISSIONAL **e** (status 1/null com valor > 0, ou status 2 com saldo > 0) (`ContratoFormView.php:959-1031`; commit 402fd3f). Chamada sem permissão: "Somente o Financeiro pode gerar ou desfazer o financeiro." (`:786`).

**RN-FIN-002 — Pré-condições ao abrir.** Status 3 → "Esta parcela do contrato já foi gerada integralmente."; status ∉ {1,2} → "Status da parcela não permite gerar financeiro."; disponível = valor (status 1) ou saldo (status 2); disponível ≤ 0 → "Adicione um valor inicial antes de gerar o financeiro."; sem cliente → "Nenhum cliente vinculado ao contrato." (`ContratoFormView.php:832-913`).

**RN-FIN-003 — Pré-preenchimento do modal.**
- Profissionais = pessoas de `contrato_repasse` que estão nos grupos PARCEIRO ou PROFISSIONAL, com o percentual do contrato.
- Valor de cada um (centavos) = `round(disponível_centavos × % / 100)`; se os % somam 100 (±0,01), quem recebe a diferença de centavos é a **Curciol** (pessoa do CNPJ do escritório ou de nome "CURCIOL SOCIEDADE DE ADVOGADOS") ou, se ela não participa, o último (`ContratoFormView.php:885-906`; `RepasseColaboradorService.php:444-474`; commit baba155). Ex.: disponível 1.000,00, 33,33%/33,33%/33,34% com Curciol no 1º → 333,30/333,30/333,40 → soma 999,99+? : 33330+33330+33340=100000 ✓.
- Cliente da conta (campo oculto) = cliente de **maior percentual** (ordena por percentual e pega o último); descrição = "Contrato <nome da área> #<número> - <cliente>[ e outros]." (`:915-938`).
- Data = `data_pagamento`; Parcelas = `numero_parcelas`; Categoria default 20; Solidário default S.

**RN-FIN-004 — Validações do "Gerar".**
1. Contrato com parcela a receber **anterior à publicação** (lancamento.anterior_publicacao = true, não paga, não cancelada) bloqueia: "Este contrato tem N parcela(s) a receber em aberto lançada(s) antes da atualização do sistema (conta nº X). O financeiro deste contrato continua pelo modo antigo: o "Gerar financeiro" só fica disponível depois que essas parcelas forem quitadas." (`ContratoFinanceiroService.php:21-35`; commit 397f436).
2. Por profissional informado: não repetir ("O mesmo profissional foi informado mais de uma vez."), valor > 0 ("Informe o valor do profissional."), % > 0 ("Informe o repasse do profissional."), % ≤ 100 ("O repasse de um profissional não pode passar de 100%.").
3. Ao menos um ("Informe pelo menos um profissional.").
4. Soma dos valores (em centavos) == valor financeiro ("A soma dos valores dos profissionais deve ser exatamente igual ao valor financeiro.").
5. |soma dos % − 100| ≤ 0,01 ("A soma dos repasses dos profissionais deve ser exatamente 100%.").
6. Valor financeiro ≤ disponível do pagamento ("O valor financeiro não pode ser maior que o valor disponível da parcela do contrato. Disponível: R$ X"); status 2 sem saldo → "Esta parcela está marcada como gerada com saldo, mas não possui saldo disponível."
7. Parcelas ≥ 1 ("Informe a quantidade de parcelas.").
Fonte: `ModalContratoGerarFinanceiro.php:461-637`.

**RN-FIN-005 — Saldo e status do pagamento.** `novo_saldo = disponível − valor gerado` (centavos). Se 0 → saldo null, status 3 (Gerado); senão saldo = novo_saldo, status 2 (Gerado com saldo). Ex.: pagamento 3.000,00, gera 1.000,00 → saldo 2.000,00, status 2; gera 2.000,00 → status 3. (`ModalContratoGerarFinanceiro.php:584-616`).

**RN-FIN-006 — Pagamento solidário = S (uma conta para o contrato).**
- Conta = primeira `conta` com `contrato_id`, `requisicao_pagamento_id IS NULL` e `tipo_conta_id = RECEBER`; se não existe, cria (commits a869d9c, 765ee25). Recebe os campos do formulário (descrição, categoria, pessoa = cliente de maior %, escritório, conta-caixa prevista…), `data_emissao = hoje`, `tipo_conta_id = RECEBER`, `tipo_documento_financeiro_id = CONTRATO`, `total_conta = total anterior + valor gerado`.
- `conta_profissional` da conta: **apaga e recria** com valor/percentual informados no modal.
- Parcelas: `valor_parcela = round(total / n, 2)` para **todas** as parcelas; `parcela` = última parcela da conta + i (continua a numeração); 1º vencimento = data informada; i-ésimo = data + (i−1) meses (`strtotime "+k months"`). Cada lancamento copia os campos do form (tipo_pagamento, descrição, pessoa, contrato_parcela_id…), `valor_total = valor`.
- Para cada parcela, grava a divisão em `lancamento_profissional` via `RepasseColaboradorService::dividirParcela` (centavos por %, diferença para a Curciol) — base dos repasses no recebimento (módulo 07; commit 7362ed6).
Fonte: `ModalContratoGerarFinanceiro.php:645-732`.
**[BUG]** arredondamento: R$ 100,00 em 3x → 33,33 ×3 = 99,99 (falta 0,01); R$ 200,00 em 3x → 66,67 ×3 = 200,01. Recomendação: mesma regra do não-solidário (última parcela recebe a diferença). **[BUG]** datas: 31/01 + 1 mês = 03/03 (ou 02/03 em ano bissexto). Recomendação: somar meses com "último dia do mês" quando o dia não existe (31/01 → 28/02 → 31/03). Dúvida §12.

**RN-FIN-007 — Pagamento solidário = N (uma conta por cliente).**
- Valida clientes do contrato: cliente inválido ("Existe um vínculo de cliente inválido no contrato."), duplicado ("O mesmo cliente está vinculado mais de uma vez ao contrato."), % > 0 ("Informe o percentual do cliente X."), % ≤ 100, soma = 100 ±0,01 ("A soma dos percentuais dos clientes deve ser exatamente 100%. Total atual: 90,00%.").
- Rateio por cliente em centavos, na ordem de `contrato_pessoa.id`: todos menos o último = `floor(total_c × % / 100)`; último = total − acumulado. Rateio ≤ 0 → "O rateio do cliente X resultou em valor zerado." Ex.: 1.000,00 com 33,33/33,33/33,34 → 333,30 / 333,30 / 333,40.
- Conta por (contrato, cliente, sem requisição, RECEBER), reaproveitada em gerações futuras; `pessoa_id` = cliente; descrição = descrição do form com o trecho final " - <...>." trocado por " - <nome do cliente>." (regex `/ - .*?\.$/`).
- `conta_profissional` recalculada sobre o **total atual da conta** (centavos): cada profissional (menos o último) = `floor(total_conta_c × valor_prof / valor_financeiro)`; último = resto; percentual = o do modal. Ex.: financeiro 10.000; profissional 50% (5.000); cliente 30% → conta 3.000; profissional nessa conta 1.500 (comentário em `:924-930`).
- Parcelas em centavos: base = `intdiv(valor_cliente_c, n)`; última = valor − acumulado (100,00/3 → 33,33; 33,33; 33,34). Vencimentos e divisão por parcela como no solidário.
Fonte: `ModalContratoGerarFinanceiro.php:740-1110`.

**RN-FIN-008 — Pós-geração.** Para cada conta tocada: `total_parcelas = count(lancamentos não cancelados)` e `criacao_user_id = COALESCE(criacao_user_id, usuário)` (commit 887cf3e; migração `2026-10-19-contrato-total-parcelas.sql` corrigiu as contas antigas com "parcela 2/1"). Grava o status/saldo do pagamento. Recarrega o contrato na aba de pagamentos e abre a **primeira conta gerada** por cima (commit 94bf0d8). Tudo numa transação; em erro faz rollback e devolve o formulário preenchido (`:1111-1196`).

**RN-FIN-009 — Conta-caixa prevista.** `conta.conta_caixa_id` (migração `2026-10-16-financeiro-lote-contrato.sql`) guardada na geração e sugerida/obrigatória na quitação (módulo 06; teste `ContratoFinanceiroTest.php:66,79`).

**RN-FIN-010 — Gerações sucessivas não alteram a divisão anterior.** Nova geração no mesmo contrato acrescenta parcelas (3ª, 4ª…) e grava a divisão só nas novas; as parcelas antigas mantêm seus `lancamento_profissional` (teste `ContratoFinanceiroTest.php:88-92`). A divisão no nível da conta (`conta_profissional`) é sobrescrita.

**RN-FIN-011** — duplicidade de cliente: ver RN-FIN-007.

### 4.4 Desfazer financeiro (FIN-02x)

**RN-FIN-020 — Quem vê "Desfazer financeiro".** Permissão `ModalContratoGerarFinanceiro` + pessoa no grupo PROFISSIONAL + status 2 ou 3 (`ContratoFormView.php:1114-1133`).

**RN-FIN-021 — Motivos de bloqueio** (`ContratoFinanceiroService::motivo`, `:101-137`), na ordem:
- Pagamento inexistente: "Pagamento do contrato não encontrado."
- Sem lancamentos ligados (`contrato_parcela_id`) e status 2/3: "O financeiro deste pagamento foi gerado antes de o sistema ligar as parcelas ao pagamento, então não dá para identificar quais parcelas desfazer. Ajuste pela conta a receber do contrato." Sem lancamentos e status 1: "Este pagamento não tem financeiro gerado."
- Alguma parcela recebida (dt_pagamento, extrato_id, saldo ≠ valor arredondado a 2 casas, ou linha em `extrato` com o lancamento): "A parcela N da conta a receber (vencimento dd/mm/aaaa) já foi recebida [em dd/mm/aaaa | (total ou parcialmente)]. Desquite o recebimento antes de desfazer o financeiro deste pagamento."
- Alguma parcela com `repasse_colaborador.lancamento_receber_id`: "A parcela N da conta a receber já gerou repasse a colaborador. Desquite o recebimento antes de desfazer o financeiro deste pagamento."
Mensagem na tela prefixada por "Não é possível desfazer o financeiro deste pagamento. ".

**RN-FIN-022 — Confirmação.** "Desfazer o financeiro deste pagamento? N parcela(s) da conta a receber (total R$ X) e a divisão entre os profissionais serão apagadas. Se a conta ficar sem parcelas, ela também é apagada. O pagamento continua lançado no contrato e volta para "Em aberto", podendo ser editado, excluído ou ter o financeiro gerado de novo." (`ContratoFormView.php:1150-1164`).

**RN-FIN-023 — Execução** (transação própria, `SELECT ... FOR UPDATE` no pagamento e revalidação): apaga `lancamento_profissional_ajuste`, `lancamento_profissional` e os `lancamento` do pagamento; para cada conta afetada: se ficou sem lancamentos, apaga `conta_profissional` e a conta; senão renumera parcelas 1..n (ordem parcela, id), `total_conta = Σ (valor_total ou valor)` dos não cancelados (round 2), `total_parcelas = nº não cancelados`, `proximo_vencimento_lancamento` = menor vencimento não pago (mantém o anterior se não houver), `quitada = 'S'` se não sobrar nada a pagar. Pagamento: `saldo = NULL`, status 1, auditoria de modificação. Toast: "Financeiro do pagamento desfeito. O pagamento voltou para "Em aberto"." Fonte: `ContratoFinanceiroService.php:140-201`; `ContratoFormView.php:1167-1178`; commit ae5250d; teste `ContratoDesfazerTest.php:98-104`.
Nota: desfaz **todas** as gerações daquele pagamento de uma vez (não só a última parcial).

**RN-FIN-030 — Pagamento com financeiro é imutável no cadastro.** Considera "com financeiro" status 2/3 ou existir lancamento ligado. No salvar do `ContratoForm`: se sumiu da lista → "O pagamento "Opção - R$ 1.000,00" já tem financeiro gerado e não pode ser excluído. Use "Desfazer financeiro" na aba Pagamentos do contrato (possível enquanto nenhuma parcela tiver sido recebida) e depois exclua."; se mudou valor (2 casas), número de parcelas, opção ou data → "O pagamento X já tem financeiro gerado: valor, data não podem ser alterados. Use "Desfazer financeiro"…, altere e gere de novo." O botão Excluir da linha também recusa com o motivo (`ContratoFinanceiroService.php:207-265`; `ContratoForm.php:1158-1169,1322`; teste `ContratoDesfazerTest.php:86-96`). Evento, indexador e descritivo podem mudar.

**RN-FIN-031 — Conta gerada pelo contrato é protegida.** Conta com lancamentos ligados a pagamento de contrato não pode ser excluída/editada/cancelada pela tela da conta: "Esta conta foi gerada pelo financeiro do contrato <número> (pagamento(s) …) e não pode ser excluída nem alterada por aqui. Use "Desfazer financeiro" na aba Pagamentos do contrato…" (`ContratoFinanceiroService.php:272-302`). Contas antigas sem ligação continuam editáveis. Ao salvar uma conta (módulo 06), os vínculos `contrato_parcela_id`, `anterior_publicacao`, `recebido_sem_repasse` das parcelas abertas são guardados e restaurados (`:41-56`; commit 4cbf310).

### 4.5 Vínculo contrato–processo (CTR-05x)

**RN-CTR-050 — Vincular.** Exige contrato e processo ("Escolha o processo a vincular (digite parte do número e selecione na lista)."), processo existente ("Processo não encontrado."), sem duplicar ("Este processo já está vinculado ao contrato."). Grava `contrato_processo` com data/usuário. Toast "Processo vinculado ao contrato." (`ContratoFormView.php:1034-1072`; commits a7e21ae, 09a0b09; teste `ContratoProcessoVinculoTest.php`).
**RN-CTR-051 — Desvincular.** Confirmação "Desvincular o processo <nº> deste contrato? O processo e as contas já geradas não são alterados; só deixa de existir a ligação entre eles."; apaga só o vínculo (`:1075-1111`).
**RN-CTR-052 — Pré-processo.** Ao fim do assistente pergunta "O contrato <nº> foi gerado. Deseja gerar um Pré-Processo para acompanhar a preparação do trabalho antes da distribuição judicial?" (botões "Sim, gerar pré-processo" / "Não, concluir"). Sim → `PreProcessoService::criarAPartirDoContrato` (processo + vínculo + clientes + andamento, uma transação; se já existe processo do contrato, abre o existente: "Este contrato já possui o processo #N.") — ver módulo 04 (`GerarContratoForm.php:866-1018`; commit f304dd7).

### 4.6 Documentos (DOC)

**RN-DOC-001 — Validação de dados obrigatórios** (`ModeloDocumentoService::onVerificarDadosCliente`, `:44-341`). Devolve `{cliente, dadosFaltantes}` ou null. Escolha da linha de obrigatoriedades: misto → `modelo_documento_misto`; PF sem representante principal → `_pf`; PF com representante → `_pfrep`; PJ → `_pj` (e PJ sem representante principal → falta "representante", sempre, mesmo que nada do representante seja exigido). Itens (flag = 'S' e valor vazio):
- "objeto" (objeto do contrato/form); "informações de pagamento" se exigido e o contrato/form tem 0 pagamentos;
- "CPF"/"CNPJ" (`cpf_cnpj`); "Data de nascimento"/"Data de abertura" (`dt_nasci_formatada`, ver bug); só PF: "rg" e "órgão emissor do rg" (ambos pela flag rg), "nacionalidade", "estado civil", "profissão"; "endereço principal" (precisa `pessoa_endereco.principal='S'`);
- Representante (se houver): "CPF do representante", "Data de nascimento do representante", se rep PF: "rg do representante", "órgão emissor do rg do representante", "nacionalidade…", "estado civil…", "profissão do representante"; "endereço principal do representante". No misto só para PJ, com as flags `pj_rep_*`; PJ sem representante e alguma flag `pj_rep_*`='S' → "representante".
Mensagem nas telas: "Não é possível gerar documento <b>MODELO</b> para <b>CLIENTE</b>. Cadastre: rg, endereço principal." (`GerarContratoForm.php:646-655`).
**[BUG]** `dt_nasci_formatada` usa `new DateTime(null)` = **hoje** quando a data é nula (`app/model/Pessoa.php:2689-2692`): a checagem de data nunca falha e o documento sai com a data de hoje como nascimento/abertura. Recomendação: tratar nulo como vazio.

**RN-DOC-010 — "Gerar contrato" (assistente).** Valida cada cliente × cada modelo escolhido (com `usarMisto` = há PF e PJ). Depois gera **um documento por modelo**: 1 cliente → modo único; >1 cliente → modo multi (todos no mesmo DOCX). Grava `contrato_documento` (filename, dt_preenchimento, autenticador — null no multi) (`GerarContratoForm.php:603-845`). **Não** passa profissional → `${nome_profissional}` vazio.

**RN-DOC-011 — "Gerar documentos" (visão do contrato).** Gera os modelos de `documento_base_contrato` da área do contrato. Se misto (PF+PJ): sem pergunta, todos os clientes, valida cada um com misto. Se não misto e há `contrato_representante`: pergunta "Utilizar o representante nos documentos?" (Sim → documento em nome do **representante** como se fosse o cliente; Não → primeiro cliente). Sem representante → primeiro cliente. Profissional = primeiro do repasse no grupo PROFISSIONAL. O botão some depois do primeiro documento (`ContratoFormView.php:1266-1624`, `:1257-1262`).
**[BUG] crítico:** no caminho não-misto chama `ModeloDocumentoService::validarDadosObriatoriosDocumento`, **método inexistente** (nunca existiu no histórico, só citado desde ab73080) → erro fatal; o botão só funciona para contratos mistos. Mesmo problema em `ModalGerarDocumentosPadrao`/`DocumentoForm` (módulo 03). Também: no não-misto com vários clientes gera só para um; sem rollback em erro. Recomendação: usar RN-DOC-001 para todos e o modo multi quando houver >1 cliente (dúvida §12).

**RN-DOC-012 — "Adicionar documento".** Primeiro cliente (ordem id), primeiro profissional do repasse, valida (RN-DOC-001 sem misto) e gera modo único (`ContratoDocumentoForm.php:112-211`). **[BUG]** a mensagem de erro usa variáveis indefinidas (`$dadosCliente`, `$modelo_documento`) → sai "Não é possível gerar documento  para <b></b>…" sem os nomes; contratos com vários clientes geram só para o primeiro.

**RN-DOC-020 — Escolha do arquivo modelo** (`preencherDocumento`, `:551-1688`).
- Multi: misto (PF e PJ juntos) → `_misto` (sem arquivo: "Este contrato possui Pessoa Física e Pessoa Jurídica. Configure o arquivo da aba Misto no modelo de documento."); senão pelo **primeiro cliente**: PF sem rep → `_pf`; PF com rep → `_pfrep`; PJ → `_pj`. Sem arquivo: "Arquivo do modelo não configurado para MULTI."
- Único: PF sem rep → `_pf`; PF com rep → `_pfrep`; PJ **com** rep → `_pj`; **PJ sem representante não tem ramo** (variável indefinida → "Arquivo do modelo não configurado.") (`:1523-1530`).
- Arquivo inexistente no disco: "Template do modelo não encontrado: <caminho>".

**RN-DOC-021 — Clones (blocos repetidos).** No DOCX, um bloco `${CLONEn} … ${/CLONEn}` (sintaxe `cloneBlock` do PhpWord) é repetido uma vez por cliente e as variáveis dentro dele viram `${variavel#1}`, `${variavel#2}`…
- Padrão (não misto): tenta clonar `CLONE1..CLONEmax` com `max = clones.qtd` (id 1; inválido/erro → 9; limitado a 1..99), cada um com a quantidade total de clientes; blocos ausentes são ignorados (só log em `app/logs/doc_multi.log`). No modo único clona 1 vez (para modelos com blocos funcionarem com 1 cliente) (`:355-387`, `:1538`).
- Misto: detecta no DOCX as variáveis `CLONE<n>` (todos os clientes), `CLONE<n>_PF` (só PF), `CLONE<n>_PJ` (só PJ); o número não tem significado; clona e preenche um bloco por vez para os `#idx` não colidirem (`:389-529`).
- Ordem dos clientes = ordem dos ids recebidos (assistente: ordem da seleção; visão: `contrato_pessoa.id`).

**RN-DOC-022 — Variáveis (placeholders `${...}`) e origem dos valores.**
No modo único cada variável é preenchida na forma simples **e** na forma `#1`; no multi, as de cliente só na forma `#idx` (dentro de blocos), e `objeto`/`informacoes_pagamento` fora dos blocos.
| Variável | Origem | Formato/observação |
|---|---|---|
| `nome_cliente` | `pessoa.nome_formatado` = tratamento + " " + (`nome_civel` ou `nome`) | |
| `nome_profissional` | profissional (1º PROFISSIONAL do repasse) `nome_formatado` | vazio no assistente |
| `data_nascimento` | `dt_nasci_formatada` (dd/mm/aaaa de `dt_nascimento_abertura`) | multi: só PF |
| `data_abertura` | idem | multi: só PJ |
| `nome_escritorio` | `escritorio` id 1 `.nome` | fixo id 1 |
| `nacionalidade`, `estado_civil` | `.nacionalidade->nome`, `.estado_civil->nome` | multi: só PF |
| `profissao`, `orgao_emissor` | campos da pessoa | multi: só PF |
| `rg` | `rg_ie_formatado` (PF: "00.000.000-0") | multi: só PF |
| `cpf` | `cpf_cnpj_formatado` ("000.000.000-00") | único: preenchido mesmo para PJ (com CNPJ) |
| `cnpj` | `cpf_cnpj_formatado` | único: preenchido mesmo para PF |
| `rua`, `bairro` | endereço principal | |
| `numero` | ", " + número | vazio se sem número |
| `complemento` | " - " + complemento | |
| `cidade` | cidade.nome | |
| `uf` | "/" + estado.sigla | ex.: "/SP" |
| `cep` | `cep_formatado` | |
| `nome_representante`, `data_nascimento_representante`, `nacionalidade_representante`, `estado_civil_representante`, `profissao_representante`, `rg_representante`, `orgao_emissor_representante`, `cpf_representante`, `rua_/numero_/complemento_/bairro_/cidade_/uf_/cep_representante` | representante **principal** (`pessoa_representantes_legais.principal='S'`) do cliente, mesmos formatos | multi: vazias se sem representante; misto: só para PJ |
| `objeto` | objeto do contrato (ou do form avulso) | |
| `informacoes_documento`, `autenticador` | autenticador gerado (RN-DOC-040) | |
| `data_vencimento` | "Data de validade: dd/mm/aaaa" se `dt_validade` foi passado (nunca nos fluxos de contrato) | |
| `data_atendimento`, `inicio_atendimento` | `atendimento.data_atendimento` (só quando chamado por atendimento, módulo 03) | |
| `espaco#idx` | duas quebras de linha (só multi) | |
| `informacoes_pagamento` | cláusulas de pagamento (RN-DOC-030) | |
No modo único, variáveis de endereço/representante **não são substituídas** se não houver endereço/representante (o texto `${rua}` fica no documento); no multi são limpas. Lista exibida ao usuário: `ModeloDocumento::VARIAVEIS_PF/PJ/PFR/MISTO` (`app/model/ModeloDocumento.php:16-167`) — a lista PF não mostra `data_abertura`/`cnpj`/representante, mas o gerador preenche todas.

**RN-DOC-030 — Cláusulas de pagamento.** Se o contrato tem pagamentos (ordem `contrato_opcao_pagamento_id`): `${informacoes_pagamento}` é trocado por `${informacoes_pagamento0}${informacoes_pagamento1}…` e cada um recebe um parágrafo: "**C.k** " (negrito, Calibri Light 10) + `descritivo` (Calibri Light 10), com 2 quebras de linha antes a partir do 2º; `C = contrato_config.clausula_pagamento`, k = 1,2,… Ex.: cláusula 5 → "5.1 …", "5.2 …". Sem pagamentos → vazio (`ModeloDocumentoService.php:1431-1459`, `:1616-1648`).

**RN-DOC-040 — Autenticador.** `base64(rand() + "-" + userid + "-" + unitid)`, repetido até não existir em `documento` nem `contrato_documento` (multi: até 5 tentativas, um por cliente; não é gravado em `contrato_documento`) (`:787-832`, `:1515-1521`). Ex.: "MTIzNDU2LTMtMQ==". Não há tela de verificação pública no escopo.

**RN-DOC-041 — Saída e caminho.** DOCX via PhpWord `TemplateProcessor` com escape de XML ligado (commit 936a91d) e PDF convertido do DOCX via `IOFactory` + **DomPDF** (`vendor/dompdf/dompdf`). Caminhos: único `files/documents/<modelo_id>/<nome do cliente>/<NOME_MODELO>_<AAAA-MM-DD>.{docx,pdf}`; multi `files/documents/<modelo_id>/<primeiros nomes únicos dos clientes> <AAAA-MM-DD>/<NOME_MODELO>_MULTI_<AAAA-MM-DD>.{docx,pdf}` (espaços do nome do modelo → "_"; pasta do cliente sanitizada por `nomePasta`: "/", "\\", NUL → "-"; "", ".", ".." → "_"; rótulo do multi limitado a 120 caracteres). `filename` gravado sem extensão (`:1462-1503`, `:1657-1681`).
**[BUG]** mesmo cliente + mesmo modelo no mesmo dia **sobrescreve** o arquivo anterior (inclusive de outro contrato) e os dois registros apontam para o mesmo arquivo. Recomendação: nome único (id do registro/uuid) e armazenamento fora da raiz web.

**RN-DOC-042 — Impressão/download.** Imprimir abre `filename.pdf` (só profissional); Download abre `filename.docx` (todos) (`ContratoFormView.php:729-780`).

**RN-DOC-043 — Invalidar documento** (desligado: `canInvalidar` sempre false). Intenção registrada no código: trocar o rodapé "Criado por <usuário> em dd/mm/aaaa | <autenticador>" por "Cancelado por <usuário> em dd/mm/aaaa", `dt_validade = hoje`, autenticador vazio (`:667-710`). Dúvida §12.

---

## 5. Fluxos de trabalho e máquinas de estado

### 5.1 "Gerar contrato" de ponta a ponta
```mermaid
flowchart TD
  A[Abrir GerarContratoForm: sugere número RN-CTR-002] --> B[Passo 1: clientes]
  B -->|Próximo| C[Passo 2: objeto, tipo, envolvimento, área, assunto]
  C -->|Próximo, objeto obrigatório| D[Passo 3: pagamentos >=1]
  D -->|Próximo, exige >=1 pagamento| E[Passo 4: tipo de modelo + modelos GERAR]
  E -->|Próximo com modelos| F{Valida cada cliente x modelo RN-DOC-001}
  F -->|faltas| X[Erro e recarrega o assistente vazio]
  F -->|ok| G[Número livre; grava contrato status 1, escritório 1]
  G --> H[Repasse: pessoa 1882 + usuário advogado, % nulos]
  H --> I[Grava pagamentos + descritivo RN-CTR-020]
  I --> J[Clientes com % iguais RN-CTR-005 + representantes principais]
  J --> K[Para cada modelo: gera DOCX/PDF único ou multi; grava contrato_documento]
  K --> L{Pergunta pré-processo}
  L -->|Sim| M[PreProcessoService - módulo 04]
  L -->|Não| N[Abre ContratoFormView]
```
Fontes: `GerarContratoForm.php:579-957`. Sem um passo, o "Próximo" apenas mostra/oculta seções. Cada bloco (contrato+repasse / pagamentos / clientes / documentos) roda em **transações separadas** (`:712-847`): falha no documento deixa o contrato criado sem documentos; em exceção, a tela recarrega vazia (`:954-955`). **[BUG]** Recomendação: uma transação para os dados e geração de arquivos após o commit, com reprocessamento.

### 5.2 Status do pagamento do contrato
```mermaid
stateDiagram-v2
  [*] --> EmAberto: cadastro (status null/1)
  EmAberto --> GeradoComSaldo: Gerar financeiro com valor < disponível
  EmAberto --> Gerado: Gerar financeiro com valor = disponível
  GeradoComSaldo --> GeradoComSaldo: gerar parte do saldo
  GeradoComSaldo --> Gerado: gerar todo o saldo
  GeradoComSaldo --> EmAberto: Desfazer (nenhuma parcela recebida/repassada)
  Gerado --> EmAberto: Desfazer (idem)
```
Efeitos: Gerar cria/atualiza conta(s) a receber, `conta_profissional`, `lancamento` (N parcelas) e `lancamento_profissional`; Desfazer apaga isso e ajusta/apaga a conta (RN-FIN-005..023). Em Aberto: pagamento editável/excluível; 2/3: imutável (RN-FIN-030).

### 5.3 Status do contrato
Tabela configurável (`contrato_status`, nome + cor); criação = id 1; **não há transições impostas** nem efeitos colaterais. Mudança pelo cadastro (só users 3,4,5) ou pela janela "Alterar Status" (qualquer um com acesso). Filtro por status na lista.

### 5.4 Documento avulso
Tipo → modelos → clientes/objeto → gera 1 doc por cliente×modelo em `tmp_documento` → lista com imprimir/baixar → "Finalizar" esvazia a lista.

---

## 6. Integrações e processos automáticos
- Sem APIs externas, webhooks ou cron no módulo.
- Bibliotecas: PhpOffice/PhpWord (`TemplateProcessor`, `IOFactory`, escape de saída), DomPDF (renderizador PDF do PhpWord), `phputil\extenso` (números/moeda por extenso), `DateService::getMonthName` (mês em português). Novo sistema: equivalentes em Node (ex.: docxtemplater para DOCX com loops, conversão PDF via LibreOffice/Gotenberg; extenso pt-BR com centavos).
- Arquivos gerados: `files/documents/...` (RN-DOC-041); log de depuração `app/logs/doc_multi.log` (inclui parâmetros e **nomes de clientes**, `ModeloDocumentoService.php:533-542,1351-1364`).
- Commit 936a91d: PDFs sem recursos remotos (DomPDF) e escape no XML do DOCX.

---

## 7. Permissões, visibilidade e multi-escritório
- **Permissões por id fixo de usuário** [BUG; recomendação: perfis/permissões]:
  - Ver todos os contratos e botão Cadastrar: users 1,3,4,5,17 (`ContratoList.php:282,919`).
  - Alterar status no cadastro: users 3,4,5 (`ContratoForm.php:1268`).
  - Ver aba Repasse na visão: users 1,3,4,5 (`ContratoFormView.php:1245`).
- **RN-CTR-040 — Visibilidade da lista.** Demais usuários veem só contratos em que a pessoa ligada ao usuário (`pessoa.system_users_id`) está em `contrato_repasse`; sem pessoa → nada (`ContratoList.php:916-954`). **[BUG]** o filtro só é aplicado em `onShow`; busca/paginação/ordenação chamam `onReload` em instância nova sem esse filtro → **o usuário passa a ver todos os contratos** ao filtrar ou mudar de página. Visão/edição por id também não checam.
- Gerar/desfazer financeiro: permissão do programa `ModalContratoGerarFinanceiro` (grupo Financeiro) + grupo PROFISSIONAL para os botões (commit 402fd3f).
- Imprimir PDF: pessoa no grupo PROFISSIONAL (`ContratoFormView.php:743-766`).
- Multi-escritório: `escritorio_id` gravado (1 fixo no assistente), não filtra nada; documentos usam sempre `Escritorio::find(1)`.
- Portal do cliente / acesso público: nenhum no escopo.

---

## 8. Relatórios, exportações e documentos gerados
- Lista de contratos: exportação CSV/XLS/PDF/XML das colunas da grade (padrão Adianti) (`ContratoList.php:263-269,382-631`).
- Documentos do contrato e avulsos: DOCX + PDF (RN-DOC-041), um por modelo (contrato) ou por cliente×modelo (avulso).
- `ContratoDocumentoDocument` (HTML→PDF com `{$texto}`, `{$autenticador}`, `{$contrato->escritorio->logo_documento}`): sem uso.

---

## 9. Casos de borda e comportamentos não óbvios
1. Parcelas anteriores à publicação (23/10/2026) em aberto bloqueiam o "Gerar financeiro" do contrato (RN-FIN-004.1; commit 397f436; teste `RegrasPublicacaoTest`).
2. Pagamento gerado antes de existir `lancamento.contrato_parcela_id` (status 2/3 sem ligações) não pode ser desfeito pelo contrato; ajustar pela conta (RN-FIN-021).
3. A busca da conta do contrato filtra `tipo_conta_id = RECEBER` e `requisicao_pagamento_id IS NULL` porque as contas de repasse e as do levantamento também levam `contrato_id` (commits a869d9c, 765ee25).
4. O selo de status 2/3 abre a **última** conta a receber do contrato (não necessariamente a do pagamento) (`ContratoFormView.php:407-449`).
5. No solidário a conta reaproveitada recebe `fromArray` do formulário a cada geração: descrição, categoria, pessoa, conta-caixa e `data_emissao` são sobrescritos pela última geração.
6. Cliente da conta solidária = cliente de **maior** percentual (empate: o último na ordenação).
7. Descrição da conta não-solidária: regex troca o último " - ….": se o usuário editar a descrição sem esse padrão, todas as contas ficam com a mesma descrição.
8. Parser de valores `valorBrParaFloat`: "1.000" é lido como mil; "1.50" como 1,5; "1,5" como 1,5 (`ModalContratoGerarFinanceiro.php:1231-1283`).
9. Distribuição igual no JS do modal sobrescreve valores digitados ao trocar profissional/valor total.
10. "Gerar documentos" some após o primeiro documento do contrato (inclusive um "Adicionar documento").
11. Gerar documento com representante ("Sim" na pergunta) usa o representante **no lugar do cliente** em todas as variáveis de cliente.
12. Modo único: placeholders de endereço/representante ficam literais no documento quando o dado não existe.
13. Documento avulso: abrir o passo apaga a lista temporária de **todos** os usuários; "Finalizar" tenta apagar uma pasta fixa de servidor que não é onde os arquivos são gravados (os arquivos ficam para sempre).
14. Desfazer é tudo-ou-nada por pagamento.
15. Número de contrato pode ter ano diferente do ano de criação (cadastro manual com ano de referência).
16. Testes (`tests/levantamento/ContratoFinanceiroTest.php`): gerar 1.000 em 2x com Curciol 30% / colaborador A 50% / B 20% → 2 parcelas de 500; quitar a 1ª gera repasses A=250, B=100 (sem o escritório); nova geração vira parcela 3. `ContratoDesfazerTest.php`: dois pagamentos solidários na mesma conta; desfazer B remove só a parcela de B e mantém as de A renumeradas; confirmação mostra "R$ 1.000,00".

---

## 10. Vulnerabilidades e riscos de segurança

| Severidade | Descrição | Arquivo:linha | Recomendação |
|---|---|---|---|
| Crítica | SQL injection: filtros de cabeçalho "Parceiro" e "Cliente" interpolam o texto em `ILIKE '%{$valor}%'` sem escape | `ContratoList.php:701-733` | Consultas parametrizadas sempre |
| Alta | Visibilidade da lista contornável: filtro por repasse só no `onShow`; buscar/paginar mostra todos os contratos; visão/edição/exclusão por id sem checagem | `ContratoList.php:916-954`, `ContratoFormView.php:31` | Autorização no servidor em toda consulta e em cada recurso |
| Alta | Download/abertura de arquivo pelo parâmetro `filename` vindo da requisição (só acrescenta `.pdf`/`.docx`) — permite pedir outros arquivos do servidor com essas extensões | `ContratoFormView.php:729-780`, `TmpDocumentoSimpleList.php:108-141` | Baixar por id do registro, checar permissão, arquivos fora da raiz web |
| Alta | Alteração de status sem controle: `ContratoAlterarStatusForm` grava qualquer status, contornando RN-CTR-013 | `ContratoAlterarStatusForm.php:54-98` | Permissão única para mudar status |
| Média | Permissões por ids fixos de usuário (1,3,4,5,17) e pessoa fixa 1882 | `ContratoList.php:282,919`; `ContratoForm.php:1268`; `ContratoFormView.php:1245`; `GerarContratoForm.php:696` | Perfis/papéis configuráveis; parâmetro "pessoa do escritório" |
| Média | Documentos com dados pessoais (CPF, RG, endereço) em `files/documents/<modelo>/<nome do cliente>/` com nome previsível; diretórios criados com 0777 | `ModeloDocumentoService.php:1462-1476,1657-1661` | Storage privado, nomes aleatórios, URLs assinadas |
| Média | Log `app/logs/doc_multi.log` grava parâmetros e nomes de clientes; `mkdir 0777` | `ModeloDocumentoService.php:533-542` | Log estruturado sem dados pessoais |
| Média | Autenticador previsível (`base64(rand-userid-unitid)`), não verificável | `ModeloDocumentoService.php:794-800,1517` | Token aleatório criptográfico + página de verificação, se o negócio quiser |
| Média | `tmp_documento` global: um usuário apaga/vê a lista de outro | `DocumentoAvulsoForm.php:176`; `TmpDocumentoSimpleList.php:155` | Vincular ao usuário/sessão; expirar |
| Baixa | Desserialização PHP (`unserialize(base64_decode(__row__data))`) de dado vindo do navegador | `ContratoFinanceiroService.php:214`; `ContratoForm.php:1122,1163`; `GerarContratoForm.php:493,720` | [FW] Não reproduzir; enviar JSON validado |
| Baixa | Exclusão de modelo/status por outras telas depende só de FK; `canImprimir` deixa transação aberta | `ContratoFormView.php:743-760` | Tratamento explícito |

---

## 11. Performance e melhorias sugeridas
- N+1: `ContratoList` usa `contrato_pessoa_cliente_to_string`/`contrato_repasse_pessoa_to_string` por linha; selo de status abre transação e consulta por linha (`ContratoFormView.php:396-458`); `canGerar`/`canDesfazer`/`canImprimir` abrem transação e consultam pessoa/grupo por linha; `preencherDocumento` consulta pessoa/endereço/representante várias vezes por cliente.
- Índices sugeridos: `lancamento(contrato_parcela_id)`, `contrato_pessoa(contrato_id)`, `contrato_repasse(contrato_id, pessoa_id)`, `contrato_pagamento_parcela(contrato_id)`, `contrato_processo(contrato_id, processo_id)` **UNIQUE**, `contrato(numero)` **UNIQUE**, `conta(contrato_id, tipo_conta_id)`.
- Código duplicado: `ContratoForm`/`ContratoFormSemRepasse`/`GerarContratoForm` (pagamentos, descritivo, numeração); parsers de número BR repetidos em 5 lugares; modo único × multi do gerador. Centralizar: `ContratoService` (numeração, descritivo, validações), `FinanceiroContratoService` (gerar/desfazer — hoje parte na tela), `DocumentoService` (um gerador só, multi com 1 cliente = único).
- Geração de PDF síncrona na requisição; mover para fila.
- UX: assistente perde tudo em qualquer erro; validações de opção de pagamento divergentes entre telas; mensagens com HTML.

---

## 12. Dúvidas abertas para o negócio

1. **Arredondamento das parcelas no pagamento solidário.** Hoje cada parcela = round(total/n, 2) e a soma pode diferir do total (100,00/3 = 99,99); no não-solidário a última parcela fica com a diferença. Opções: (a) última parcela ajusta (igual ao não-solidário); (b) primeira parcela ajusta; (c) manter. Muda o cálculo e os testes de parcelas.
2. **Vencimento em dias 29-31.** Hoje 31/01 + 1 mês = 03/03. Opções: (a) último dia do mês (31/01 → 28/02 → 31/03); (b) manter o estouro; (c) dia fixo escolhido pelo usuário. Muda o gerador de datas.
3. **"Gerar documentos" do contrato fora do misto está quebrado** (método inexistente). Qual o comportamento desejado com vários clientes não mistos: (a) um documento único com todos (modo multi, como o assistente); (b) um documento por cliente; (c) só o primeiro cliente (como hoje pretendia)? E a pergunta "Utilizar o representante nos documentos?" deve continuar existindo (o representante substituindo o cliente)?
4. **Descritivo editado manualmente** é sobrescrito a cada salvar do contrato. Deve: (a) ser preservado depois de editado; (b) ser sempre regerado; (c) regerar só se valor/data/opção mudarem?
5. **Extenso com centavos.** Hoje o valor por extenso ignora centavos. Confirmar que deve sair "… reais e cinquenta centavos".
6. **Status do contrato**: há transições obrigatórias (ex.: só "Ativo" pode gerar financeiro; "Cancelado" bloqueia) ou ele é apenas informativo? Quem pode mudar (perfil)?
7. **Invalidar documento** está desligado. Deve existir no novo sistema (marcar como cancelado, validade, quem pode)? E deve haver verificação pública do autenticador?
8. **Repasse inicial com percentual nulo** (escritório + advogado logado) no assistente: os percentuais devem ser exigidos/sugeridos (ex.: 100% escritório) ou continuar vazios até alguém editar?
9. **Sugestão de objeto pelo assunto** (`AssuntoContrato.descricao`) nunca funcionou. Deve existir?
10. **Mesmo arquivo para o mesmo cliente/modelo/dia**: confirmar que cada geração deve ser um arquivo novo e guardado (histórico), sem sobrescrever.
11. **Exclusão de contrato**: excluir em cascata pagamentos, repasses, representantes e documentos (e arquivos), ou proibir excluir contrato com documentos e usar status "Cancelado"?
12. **Data de nascimento/abertura vazia**: hoje passa na validação e sai a data de hoje no documento. Confirmar que deve bloquear quando a flag de obrigatoriedade estiver ligada e sair vazia quando não estiver.

---

## 13. Inventário de arquivos analisados
- Controls: `app/control/contratos/{ContratoAlterarStatusForm, ContratoDocumentoForm, ContratoForm, ContratoFormSemRepasse (comparado), ContratoFormView, ContratoList, ContratoPagamentoParcelaDescritivoForm, ContratoSeekWindow, GerarContratoForm, ModalContratoGerarFinanceiro, ProfissionalPorParcela}.php`; `app/control/documentos/{DocumentoAvulsoForm, TmpDocumentoSimpleList}.php`; `app/control/financeiro/ContratoDocumentoDocument.php`; `app/control/basico/ContratoDateForm.php`; `app/control/configuracoes/{ContratoConfiguracaoForm, ClonesForm, ClonesHeaderList, ContratoStatusForm, ContratoPagamentoOpcaoForm, ContratoPagamentoEventoForm, ContratoPagamentoIndexadorForm, ModeloDocumentoForm, ModeloDocumentoHeaderList, TipoModeloDocumentoForm}.php` (as `*List` de configuração são CRUDs padrão Adianti).
- Models: `Contrato, ContratoConfig, ContratoDocumento, ContratoPagamentoEvento, ContratoPagamentoIndexador, ContratoPagamentoOpcao, ContratoPagamentoParcela, ContratoPessoa, ContratoProcesso, ContratoRepasse, ContratoRepresentante, ContratoStatus, StatusContratoPagamento, Clones, UnidadeIndexador, DocumentoBaseContrato, Documento, ModeloDocAplicacao, ModeloDocTipoAplicacao, ModeloDocumento, ModeloDocumentoMisto, ModeloDocumentoPf, ModeloDocumentoPfrep, ModeloDocumentoPj, TipoModeloDocumento, TmpDocumento`; trechos de `Pessoa.php` (formatadores).
- Services: `ContratoFinanceiroService.php`, `documentos/ModeloDocumentoService.php`, `PessoaDocumentoService.php` (validação RG/CIN e CPF/RG obrigatório no cadastro novo — módulo 01), `apagarArquivosService.php`, trechos de `RepasseColaboradorService.php`, `FiltroLista.php`, `SqlSeguro.php`.
- Templates: `app/documents/ContratoDocumentoDocumentTemplate.html`, `DocumentoDocumentTemplate.html`. (`app/reports`, `app/output` vazios; `app/templates` só tema.)
- Testes: `tests/levantamento/ContratoDesfazerTest.php`, `ContratoFinanceiroTest.php`, `ContratoProcessoVinculoTest.php`, `tests/pessoas/PessoaDocumentoTest.php`.
- Migrações: `app/database/migrations/2026-10-16-financeiro-lote-contrato.sql`, `2026-10-19-contrato-total-parcelas.sql`.
- Esquema: `E:\Projetos\Curciol Node\docs\banco\curciol-schema.sql` (tabelas e FKs do módulo).
- Menu: `menu.xml`. Git: log dos arquivos do módulo (commits 402fd3f, 397f436, 4cbf310, acc1acc, a7e21ae, ae5250d, 09a0b09, c99a8c0, 887cf3e, a869d9c, 7362ed6, 765ee25, 94bf0d8, baba155, 936a91d, f304dd7, ab73080).
