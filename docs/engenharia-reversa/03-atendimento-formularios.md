# Módulo: 03 — Atendimento e formulários dinâmicos

> Fonte: `E:\Projetos\Curciol` (branch main = produção, commit cb1ef83, 18/11/2026). Toda afirmação cita `caminho/arquivo.php:linha` ou `commit <hash>`. Esquema confirmado em `E:\Projetos\Curciol Node\docs\banco\curciol-schema.sql`.
> Nenhuma senha, token ou dado pessoal real foi copiado. Onde o código contém segredos, só a existência e a linha são citadas.

**Sigla das regras:** `RN-ATD-nnn`.

**Aviso de contexto (importante para a reescrita):** boa parte deste módulo veio de um sistema de **clínica** gerado no Mad Builder (procedimentos, "convênio", "laudos", materiais com estoque, lote e vencimento, imagens DICOM/PACS, "Meus Atendimentos" do paciente). No escritório jurídico, o que se usa de fato é: agendamento → atendimento → histórico, formulários, anexos, documentos (modelos) e contratos. A seção 1.3 separa o que está **vivo** do que é **código morto/legado**. A LLM implementadora deve construir o que está vivo e só o que o negócio confirmar do resto (ver seção 12).

---

## 1. Visão geral

### 1.1 Propósito
Registrar o atendimento de um cliente por um profissional (advogado), nascido de um agendamento confirmado (tipo **Agendado**) ou criado diretamente como "anotação" (tipo **Avulso**). Dentro do atendimento o profissional:
- escreve o **histórico** (texto rico);
- preenche **formulários dinâmicos** (questionários configuráveis, ex.: triagem);
- anexa **arquivos**;
- gera **documentos** a partir de modelos (individualmente ou em lote por um "Documento padrão");
- vincula ou cria **contratos**;
- vê os **procedimentos** (serviços com valor) herdados do agendamento;
- **finaliza** o atendimento (fecha o agendamento como "Atendido").

### 1.2 Atores
- **Profissional responsável da agenda** (pessoa ligada a `system_users`, `agenda.profissional_id`) e **profissionais vinculados à agenda** com `agenda_profissional.fl_manipula_atendimento = 'S'`: podem entrar e manipular atendimentos agendados (`app/service/AtendimentoService.php:5-19`).
- **Qualquer usuário com permissão na tela** para atendimentos avulsos (não há checagem de profissional, `app/control/atendimento/AtendimentoTimeLine.php:303-306`).
- **Membro do grupo Profissional** (`pessoa_grupo.grupo_id = Grupo::PROFISSIONAL`): único que vê o botão "Gerar" (baixar) documento (`app/control/atendimento/AtendimentoFormView.php:754-777`).
- **Administrador/configurador**: cadastra formulários, documentos padrão, procedimentos.
- **Cliente (legado clínica)**: login próprio `LoginClienteForm` + "Meus Atendimentos" (`ClienteAtendimentoList`) — **inacessível hoje** (não está em `AcessoPublicoService`, `app/service/AcessoPublicoService.php:13-20`; commit 02f9aac).

### 1.3 Menus e telas (vivo × morto)
`menu.xml`:
- Agendamentos › **Atendimento** → `TodosAgendamentoList` (`menu.xml:14-16`).
- Configurações › Atendimento › **Formulários** → `FormularioHeaderList`; **Procedimentos** → `ProcedimentosList` (fora deste módulo, só citado); **Documento padrão** → `PadraoAtendimentoDocumentoList` (`menu.xml:245-260`).

| Classe | Tipo | Situação |
|---|---|---|
| `TodosAgendamentoList` | lista (agendamentos + atendimento) | **viva** (menu) |
| `AgendamentoList` ("Próximos atendimentos") | lista | só referenciada como destino de erro em `AtendimentoFormView.php:572`; sem menu. Contém a ação "Iniciar atendimento". Tratar como viva (é o único lugar além de `AgendamentoFormView` com "Iniciar") |
| `AtendimentoFormView` | ficha do atendimento com abas (cortina 85%) | **viva** (núcleo) |
| `AtendimentoAvulsoForm` ("Cadastro de anotação") | formulário | **viva** (botão "Nova anotação") |
| `AtendimentoHistoricoForm` | formulário | **viva** |
| `RespostaFormularioForm` | formulário dinâmico | **viva** |
| `FormularioHeaderList` / `FormularioForm` | lista / construtor de formulário | **viva** |
| `AnexoForm` (em configuracoes, mas é do atendimento) | formulário upload | **viva** |
| `DocumentoForm` / `ModalGerarDocumentosPadrao` / `DocumentoDocument` | formulário / modal / gerador | **viva** (geração do arquivo é módulo 05) |
| `PadraoAtendimentoDocumentoList` / `PadraoAtendimentoDocumentoForm` | lista / form | **viva** |
| `AtendimentoContratoForm` (app/control/financeiro) | formulário (vincular contrato) | **viva** |
| `AtendimentoTimeLine` | linha do tempo do cliente | **viva** (aba em `HistoricosAtendimentoCliente`, módulo 01) |
| `AtendimentoForm` (procedimentos + materiais) | formulário | **morta** (0 referências) |
| `AtendimentoProcedimentoForm`, `AtendimentoMaterialForm`, `AdicionarMateriaisProcedimentoForm` | formulários | **mortas** (0 referências) |
| `MaterialForm`, `MaterialList`, `MovimentacaoForm` | estoque de materiais | **legado clínica**, fora do menu; `MaterialList` só referencia `MaterialForm`/`MovimentacaoForm` |
| `LoginClienteForm`, `ClienteAtendimentoList` | portal paciente | **mortas/inacessíveis** e com falhas graves (seção 10) |
| `ProcedimentoForm` (app/control/atendimento) | cadastro de procedimento | fora do escopo (cadastro de serviços, ver módulo 06/02) |

`MovimentacaoForm` **é deste módulo** (estoque de material consumido no atendimento), mas é legado clínica.

---

## 2. Entidades e dados

Convenções do legado: PK `id serial`; flags `char(1)` com `'S'`/`'N'`; datas `timestamp without time zone`; auditoria `data_criacao`, `criacao_user_id`, `data_modificacao`, `modificacao_user_id` (FK `system_users`) preenchida pelo framework quando o model declara `CREATEDAT/UPDATEDAT/CREATED_BY_USER_ID/UPDATED_BY_USER_ID`. `SystemChangeLogTrait` grava log de alteração no banco de log (módulo 13). **Não há soft delete** em nenhuma tabela do módulo.

### 2.1 `atendimento` — `app/model/Atendimento.php`
| Campo | Tipo | Obrig. | Significado |
|---|---|---|---|
| id | serial | PK | |
| agendamento_id | int FK agendamento | não | nulo no avulso. **Sem UNIQUE**; a regra "1 atendimento por agendamento" é só no código (RN-ATD-002) |
| cliente_id | int FK pessoa | **sim** | |
| profissional_id | int FK pessoa | **sim** | no agendado = `agenda.profissional_id` |
| tipo_atendimento_id | int FK tipo_atendimento | **sim** | 1 Agendado, 2 Avulso |
| informacoes | varchar(500) | não | **não usado por nenhuma tela** |
| dt_inicio | timestamp | não | nulo = ainda não iniciado |
| dt_final | timestamp | não | nulo = em aberto; preenchido = finalizado |
| valor_total | double precision | não | soma dos procedimentos (RN-ATD-004/011). **Usar numeric(14,2) no novo sistema** |
| ano_inicial, mes_inicial, ano_mes_inicial, ano_final, mes_final, ano_mes_final | text | não | derivados de dt_inicio/dt_final no `onBeforeStore` (`Atendimento.php:1138-1153`) para dashboards: `Y`, `m` (2 dígitos), `Ym` (ex.: dt_inicio 2026-11-05 → '2026', '11', '202611'). No novo sistema: colunas geradas ou consulta com `date_trunc` |
| auditoria | | | `CREATEDAT=data_criacao`, `UPDATEDAT=data_modificacao`, usuários automáticos (`Atendimento.php:9-13`) |

Relacionamentos 1:N (`Atendimento.php:210-278`): `atendimento_contrato`, `atendimento_historico`, `atendimento_material`, `atendimento_procedimento`, `anexo`, `conta` (financeiro, módulo 06, campo `conta.atendimento_id`), `documento` (módulo 05), `resposta_formulario`, `imagem_estudo` (legado clínica).
Campo virtual `atendimento_historico_historico_to_string` = texto do **primeiro** histórico (`Atendimento.php:1170-1179`), usado no popover da lista de histórico do cliente.
Bug: `get_cidade_cliente()` chama função inexistente `get_cliente_endereco()` (`Atendimento.php:1165-1168`) — não portar.

### 2.2 `tipo_atendimento` — `app/model/TipoAtendimento.php`
`id`, `nome varchar(255) NOT NULL`. Constantes: `AGENDADO='1'`, `AVULSO='2'` (`TipoAtendimento.php:9-10`). Tabela de domínio fixa → no novo sistema, enum `tipo_atendimento: 'AGENDADO' | 'AVULSO'` (manter ids 1/2 na migração).

### 2.3 `atendimento_historico` — `app/model/AtendimentoHistorico.php`
`id`, `atendimento_id` FK NOT NULL, `historico text NOT NULL` (HTML do editor rico), auditoria completa. Ordem de exibição: `id asc` (`AtendimentoFormView.php:169`).

### 2.4 `atendimento_procedimento` — `app/model/AtendimentoProcedimento.php`
`id`, `parceiro_id` FK parceiro **NOT NULL** ("convênio"), `atendimento_id` FK NOT NULL, `procedimento_id` FK NOT NULL, `quantidade double NOT NULL`, `valor double` (unitário), `valor_total double` (= valor × quantidade, calculado na tela). Sem auditoria.

### 2.5 `atendimento_material` — `app/model/AtendimentoMaterial.php` (legado)
`id`, `material_id` FK NOT NULL, `atendimento_id` FK NOT NULL, `quantidade double NOT NULL`.

### 2.6 `atendimento_contrato` — `app/model/AtendimentoContrato.php`
N:N atendimento × contrato: `id`, `atendimento_id` FK NOT NULL, `contrato_id` FK NOT NULL. **Sem UNIQUE (atendimento_id, contrato_id)** e sem auditoria (o form tenta gravar `criacao_user_id`, que não existe na tabela — ignorado pelo framework).

### 2.7 `anexo` — `app/model/Anexo.php`
`id`, `atendimento_id` FK NOT NULL, `arquivo text NOT NULL` (caminho relativo, ex. `app/... atendimento/anexos/<arquivo>`; pode vir JSON url-encoded do componente de upload — ver transformer `AtendimentoFormView.php:273-334`), `observacao text`, auditoria (só datas são automáticas; usuários não têm constante no model).

### 2.8 Formulários dinâmicos
**`formulario`** (`app/model/Formulario.php`): `id`, `nome text NOT NULL` (gravado em MAIÚSCULAS: `forceUpperCase`, `FormularioForm.php`), `ativo char(1) DEFAULT 'S' NOT NULL`, `ordem integer NOT NULL` (ordem de exibição só na listagem de configuração), auditoria.

**`questao`** (`app/model/Questao.php`): `id`, `formulario_id` FK NOT NULL, `nome text NOT NULL` (enunciado), `tipo_campo text NOT NULL` (nome da classe de componente Adianti, ver RN-ATD-020), `fl_obrigatorio char(1) DEFAULT 'N' NOT NULL` (a tela sugere 'S'), `ativo char(1) DEFAULT 'S' NOT NULL`, `opcoes text` (opções separadas por `;`). **Não há campo de ordem** — a ordem das perguntas é a ordem de leitura do banco (na prática, `id`).

**`resposta_formulario`** (`app/model/RespostaFormulario.php`): uma "instância" preenchida: `id`, `formulario_id` FK NOT NULL, `atendimento_id` FK NOT NULL, `dt_resposta date` (data do último salvamento), auditoria.

**`resposta`** (`app/model/Resposta.php`): `id`, `resposta_formulario_id integer NOT NULL`, `questao_id integer NOT NULL`, `resposta text`. **Atenção: no esquema de produção `resposta` não tem nenhuma FK** (nem para `resposta_formulario` nem para `questao`) — por isso a exclusão de perguntas deixa respostas órfãs (RN-ATD-027). No novo sistema criar FKs e UNIQUE `(resposta_formulario_id, questao_id)`.

Não existe **versionamento** de formulário: editar/excluir perguntas altera retroativamente o que se vê nos preenchimentos antigos (seção 9).

### 2.9 Documento padrão
**`padrao_atendimento_documento`**: `id`, `nome varchar(255) NOT NULL`, auditoria completa (`PadraoAtendimentoDocumento.php:9-31`).
**`padrao_atend_modelo_doc`**: `id`, `tipo_padrao_doc_atendimento_id` FK → padrao_atendimento_documento NOT NULL, `modelo_documento_id` FK → modelo_documento NOT NULL (FK duplicada no esquema). Lista de modelos de documento que compõem o pacote. Sem ordem.

**Importante:** apesar do nome, o "documento padrão" **não é ligado ao tipo de atendimento**; o usuário escolhe o pacote manualmente no modal (RN-ATD-034).

### 2.10 Estoque (legado clínica)
- **`material`**: `unidade_medida_id` FK NOT NULL, `nome text NOT NULL`, `estoque_minimo double`, `dt_vencimento date`, `estoque_atualizado double` (saldo), `lote text`, `ativo char(1) DEFAULT 'S'`.
- **`unidade_medida`**: `nome text NOT NULL`, `sigla text NOT NULL`.
- **`movimentacao`**: `material_id` FK NOT NULL, `system_user_id` FK NOT NULL, `dt_movimentacao text` (!), `quantidade double` (positivo = entrada, negativo = baixa).

### 2.11 Tabelas tocadas de outros módulos
`agendamento`, `estado_agenda`, `estado_agendamento` (histórico de estados), `agenda`, `agenda_profissional` (módulo 02); `pessoa`, `pessoa_grupo` (01); `contrato`, `contrato_pessoa`, `contrato_profissional`, `documento`, `modelo_documento`, `modelo_doc_aplicacao` (05); `conta`, `lancamento`, `tipo_documento_financeiro` (06); `procedimento`, `procedimento_preco`, `parceiro`.

---

## 3. Telas e funcionalidades

### 3.1 `TodosAgendamentoList` — "Todos atendimentos" (`app/control/atendimento/TodosAgendamentoList.php`)
Lista de **agendamentos** (não de atendimentos), 20 por página, ordem padrão `id desc` (`:745-752`).
- Filtro fixo: agendas do escritório da unidade do usuário (`:130-131`) **E** (usuário é profissional vinculado à agenda **OU** profissional responsável) (`:163-168`).
- Filtros da cortina/form: Agenda, Cliente (busca ≥3 caracteres em email/nome), Período (`dt_inicial` de/até).
- Filtros no cabeçalho de cada coluna (commit 31e4baf): Nº agendamento (`id =`), Nº atendimento (`id in (select agendamento_id from atendimento where id = N)`), Cliente (nome com `unaccent ILIKE`), Especialidade, Agenda, Início (intervalo, 00:00:00–23:59:59), Fim (intervalo), Estado. Filtros se somam (`FiltroLista::acumular`, `:640`).
- Colunas: Cód. Agendamento, Cód. Atendimento, Cliente, Especialidade, Agenda, Início (dd/mm/aaaa hh:mm), Fim, Estado (etiqueta com a cor do estado).
- Ação **"Entrar no atendimento"** → `AtendimentoFormView` com `key = atendimento_id`; aparece só se existe atendimento, `dt_inicio` preenchido e `podeManipular` (`:352-375`). **Não há "Iniciar" nesta tela.**
- Botões: Filtros, Limpar filtros, Atualizar, **Nova anotação** (→ `AtendimentoAvulsoForm`), Exportar CSV/PDF/XLS.
- Atendimentos **avulsos não aparecem** aqui (não têm agendamento). Eles só são vistos no histórico do cliente (3.10).

### 3.2 `AgendamentoList` — "Próximos atendimentos" (`app/control/atendimento/AgendamentoList.php`)
Igual à anterior com filtro fixo extra: estado ∈ {Confirmado(6), Em atendimento(5)} e `dt_inicial >= hoje` (`:92-97`); período padrão = hoje a hoje (`:56-57`).
- Ação **"Entrar no atendimento"**: visível se existe atendimento e `podeManipular` (`:284-302`) — aqui não exige `dt_inicio`.
- Ação **"Iniciar atendimento"**: visível se estado = Confirmado (`:340-354`); executa RN-ATD-003.

### 3.3 `AtendimentoFormView` — ficha do atendimento (`app/control/atendimento/AtendimentoFormView.php`)
Cortina lateral 85% da largura. Título "Atendimento {id}".
Cabeçalho: Cliente (nome formatado), Agenda, Data início (dd/mm/aaaa hh:mm), Observações do agendamento ("-" se vazio), Tipo de atendimento. Rodapé: Criado em/por, Atualizado em/por.
Ações de cabeçalho: **Finalizar atendimento** (só se `dt_final` vazio, `:559-567`), **Visualizar cliente** (abre `ClienteForm` em edição com `fechar_ao_salvar=1`), **Fechar**.
Abas (índice usado em `current_tab_abas`):
0. **Histórico** — botão "Adicionar histórico" (escondido por JS quando já existe ≥1 histórico, `:786-789`: **um único histórico por atendimento**, editável depois); grade: Histórico (HTML renderizado), Criado em, Criado por, Atualizado em, Atualizado por; ação Editar. Ordem id asc.
1. **Formulários** — texto "Formulários disponíveis: A, B, C" (formulários ativos, `:46-50`); botão "Preencher novo formulário"; grade: Formulário, Data (dd/mm/aaaa); ações Editar e **Apagar** (sem confirmação, RN-ATD-029). Ordem id desc.
2. **Anexos** — botão "Adicionar anexo"; grade: Arquivo (link `download.php?file=...`), Observação; ações Editar e Excluir (sem confirmação). Ordem `arquivo desc`.
3. **Documentos/Laudos** — botões "Adicionar documento" (`DocumentoForm`) e "Gerar documentos" (`ModalGerarDocumentosPadrao`); grade: Emissão (dd/mm/aaaa hh:mm), Tipo (modelo), Autenticador, Emitido por; ações: Invalidar (**sempre oculta**, `canInvalidar` retorna false, `:695-710`), Imprimir (abre `{filename}.pdf`), Gerar (baixa `{filename}`, só grupo Profissional). Ordem id desc.
4. **Contratos** — botões "Adicionar contrato" (`AtendimentoContratoForm`) e "Novo contrato" (`ContratoForm` com `atendimento_id`); grade: Id (do vínculo), Número, Objeto; ação Visualizar (`ContratoFormView`).
5. **Procedimentos** — somente leitura: Procedimento, Valor (R$ 0,00), Quantidade (0,00), Valor total (R$) com **total somado no rodapé**. Ordem id desc.

Não existe aba de Materiais (apesar dos forms legados).

Controle de acesso: se `!podeManipular && tipo == Agendado` mostra "Você não tem acesso a esse atendimento" com ação para `AgendamentoList` (`:569-574`) — **mas a página continua sendo montada** (falha, seção 10).

### 3.4 `AtendimentoAvulsoForm` — "Cadastro de anotação"
Campos: Id (somente leitura), **Cliente*** (busca ≥3, só pessoas do grupo Cliente), **Profissional*** (combo, grupo Profissional), dt_inicio (oculto por JS, `:421`), lista repetível **Procedimentos**: Parceiro, Procedimento, Valor (2 casas, `,`/`.`), Quantidade, Valor total (não editável, soma no rodapé).
Comportamento:
- Ao abrir: se o usuário logado é pessoa com `tipo_profissional_id = ADVOGADO`, pré-seleciona ele como profissional (`:422-431`); `cliente_id` vem do parâmetro.
- Escolher procedimento sem parceiro: limpa o procedimento e mostra "Antes de escolher uma procedimento, preencha o Convênio" (`:246-254`).
- Escolher procedimento: quantidade = 1, valor = `procedimento_preco.valor` do par (parceiro, procedimento), total = valor (`:256-275`). Trocar parceiro reaplica.
- Sair de Valor/Quantidade: total = valor × quantidade, 2 casas (`:191-217`).
- Salvar: RN-ATD-011.
Validações: "Cliente id" e "Profissional" obrigatórios (mensagem padrão do framework "O campo X é obrigatório").

### 3.5 `AtendimentoHistoricoForm`
Campos: Id, atendimento_id (obrigatório, vem do parâmetro), **Histórico** (editor HTML). Salvar → grava, atualiza `data_modificacao/modificacao_user_id` do atendimento (`AtendimentoHistoricoForm.php:151-159`), toast "Registro salvo", volta para a aba 0. Botão "Cancelar" limpa.

### 3.6 `RespostaFormularioForm` — preenchimento (cortina 70%)
- Combo **Formulário** (só ativos, ordem alfabética) + texto "*Escolha o formulário para responder as perguntas". Ao trocar, recarrega a tela com as perguntas (`:63-76`).
- Para cada pergunta **ativa** do formulário: rótulo (vermelho se obrigatória) + campo conforme o tipo (RN-ATD-020/021).
- Rodapé: Criado em/por, Atualizado em/por (vazios num novo).
- Botão **"Salvar respostas"** → RN-ATD-024. Volta para a aba Formulários.
- Editar (`onEdit`): mostra perguntas ativas e também as inativas **que já têm resposta**; valores preenchidos.

### 3.7 `FormularioHeaderList` — Configurações › Formulários
Colunas: Nome, **Ordem de exibição** (campo editável inline, máscara 999, salva ao sair do campo, `:88-103`, `:446-497`), Ativo (Sim/Não). Filtros no cabeçalho: nome (sem acento/maiúsculas), ordem (=), ativo. Ordem padrão `ordem` (`:557`). Ações: Editar (`FormularioForm`), **Excluir** (com confirmação "Deseja realmente excluir?") — **quebrada**: instancia a classe inexistente `Fomulario` (`:231`), logo nenhum formulário pode ser excluído hoje. Exportar CSV/PDF/XLS.

### 3.8 `FormularioForm` — construtor de formulário
Mestre: Código (somente leitura), **Nome*** (maiúsculas), **Ativo*** (Sim/Não, padrão Sim).
Detalhe "Campos dinâmicos do formulário": **Nome***, **Tipo campo***, **Obrigatório*** (padrão Sim), **Ativo*** (padrão Sim), **Opções** (multi-entrada de tags; só aparece para tipos com opções, `:249-267`). Botão "Adicionar" (vira "Editar" quando uma linha está em edição). Grade: Nome, Tipo campo (rótulo legível), Obrigatório, Ativo; ações editar/excluir linha (em memória até salvar).
Validação do detalhe: Nome, Tipo campo, Obrigatório e Ativo obrigatórios; mensagens agregadas com `<br>` (`:269-297`). **Não valida** que tipos de seleção tenham ao menos uma opção.
Salvar: RN-ATD-025/026. Depois volta para `FormularioHeaderList`. Botões "Cancelar" (limpa) e "Sair".

### 3.9 Documentos
- **`DocumentoForm`**: Tipo documento* (modelos ativos cuja aplicação é `ModeloDocTipoAplicacao::ATENDIMENTO`, `DocumentoForm.php:32-35`), Validade (data, opcional), Observação; ao trocar o modelo carrega `texto_padrao`. Salvar: RN-ATD-033.
- **`ModalGerarDocumentosPadrao`**: modal "Gerar documentos no atendimento" com combo **Padrão de documentos*** (todos, ordem alfabética); botão "Gerar" → RN-ATD-034.
- **`PadraoAtendimentoDocumentoList/Form`**: Nome* + lista repetível de "Tipo documento" (modelos de aplicação Atendimento, obrigatório ao menos o campo de cada linha) (`PadraoAtendimentoDocumentoForm.php:35-69`, `:162`). Detalhe salvo com `storeItems` (apaga e recria as linhas removidas).

### 3.10 Histórico do cliente e linha do tempo
`HistoricosAtendimentoCliente` (módulo 01, aberto do `ClienteForm`) mostra a lista e a aba "TimeLine" (`AtendimentoTimeLine`), juntando: atendimentos do cliente (`cliente_id`, ordem `dt_inicio desc`), conversas APMail e tickets fechados do APChat (módulos 09/08), ordenados por data de início desc (`AtendimentoTimeLine.php:33-41`). Colunas da lista: Tipo, ID, Início, Fim, Profissional, Especialidade (do agendamento; no avulso, as do profissional), Fila; popover "Histórico" com o primeiro histórico. Botão **"Adicionar"** cria um atendimento avulso vazio imediatamente (RN-ATD-012). Na timeline, o card do atendimento mostra Agenda, Parceiro, Profissional, Escritório, Tipo e a ação "Acessar atendimento" (visível conforme RN-ATD-040).

### 3.11 `AtendimentoContratoForm` (app/control/financeiro)
Campos: Id, atendimento_id (oculto), Cliente (busca, grupo Cliente), Profissional (combo), **Número*** (combo de contratos, exibe `numero`), Objeto (editor). Escolher cliente recarrega o combo com contratos em que ele está em `contrato_pessoa`; escolher profissional, contratos em `contrato_profissional` (com `SqlSeguro::texto`, commit 1a62ee7). Salvar grava `atendimento_contrato` e volta à aba Contratos (4). Sem cliente/profissional, o combo inicial lista **todos os contratos** do banco (sem filtro de escritório, `:32-43`).

### 3.12 Telas mortas (resumo, não construir sem confirmação)
`AtendimentoForm` (procedimentos sem parceiro + materiais), `AtendimentoProcedimentoForm`, `AtendimentoMaterialForm`, `AdicionarMateriaisProcedimentoForm` ("Não foram encontrados materiais padrões"), `MaterialForm/List`, `MovimentacaoForm` (tipo Baixa=-1 / Reposição=1, botão "Atualizar estoque"), `LoginClienteForm`, `ClienteAtendimentoList`.

---

## 4. Regras de negócio

### Nascimento e ciclo
**RN-ATD-001 — Atendimento agendado nasce na confirmação.** Quando um agendamento passa a **Confirmado** (pela equipe em `AgendamentoFormView::onConfirmar`, exige estado atual = Agendado, `app/control/agendamentos/AgendamentoFormView.php:657-681`; ou pelo cliente via WhatsApp/link do e-mail, `AgendamentoService::respostaDoCliente`, `app/service/AgendamentoService.php:101-119`), chama-se `AgendamentoService::criarAtendimento` (`:59-96`), que cria: `agendamento_id`, `cliente_id` do agendamento, `profissional_id = agenda.profissional_id`, `tipo = AGENDADO`, `criacao_user_id` = usuário da sessão (nulo quando é o cliente). `dt_inicio` e `dt_final` ficam nulos. Detalhe do agendamento: ver módulo 02-agenda-agendamentos.
- Também copia cada `agendamento_procedimento` para `atendimento_procedimento` (quantidade, valor, valor_total, procedimento_id, parceiro_id).
- A conta a receber **não** nasce mais na confirmação (comentário de 29/10/2026, `AgendamentoFormView.php:683-684`).
- Teste: `tests/agendamentos/RespostaWhatsappTest.php:123` ("SIM: atendimento criado"), `tests/agendamentos/LembreteCadastroTest.php:153`.

**RN-ATD-002 — Idempotência: no máximo um atendimento por agendamento.** Se já existe atendimento para o agendamento, `criarAtendimento` devolve o existente e não duplica (reconfirmar após "Cancelar confirmação" reaproveita o que ficou) (`AgendamentoService.php:61-65`; teste `RespostaWhatsappTest.php:391-396`). No novo sistema: UNIQUE parcial em `atendimento(agendamento_id) WHERE agendamento_id IS NOT NULL`.

**RN-ATD-003 — Iniciar atendimento.** Ação "Iniciar atendimento" (em `AgendamentoList::onIniciar`, `app/control/atendimento/AgendamentoList.php:305-338`, e `AgendamentoFormView::onIniciar`, `app/control/agendamentos/AgendamentoFormView.php:591-631`), numa transação:
1. Se o estado atual do agendamento tem `estado_final = 'S'` → erro "Esse agendamento já está finalizado!".
2. Agendamento → **Em atendimento (5)** + linha em `estado_agendamento` (usuário, agora).
3. `AtendimentoService::iniciarAtendimento` (`app/service/AtendimentoService.php:48-62`): se o cadastro do cliente tem pendências (`AgendamentoService::pendenciasCadastro`, módulo 02/01) → erro **"Cadastro do cliente incompleto: {campos por extenso}. Complete o cadastro para iniciar o atendimento."** e tudo é desfeito (rollback). Campos (regra de 12/11/2026, `AgendamentoService.php:270-279`): PF = nome, data de nascimento, CPF, RG/CIN, órgão emissor, nacionalidade, sexo, estado civil, endereço e contato; PJ = nome, CNPJ, data de abertura, representante legal, endereço e contato. Lista por extenso "a, b e c" (`camposPorExtenso`).
4. `atendimento.dt_inicio = agora`. Abre `AtendimentoFormView`.
- Visível só com estado Confirmado (`AgendamentoList.php:340-354`). Teste: `LembreteCadastroTest.php:158` ("Iniciar bloqueado: atendimento nao comeca").
- Commit 6fc3956: "cadastro incompleto confirma mas não inicia atendimento".
- Bug: se não existir atendimento para o agendamento (ex.: confirmado antes de existir RN-ATD-001), `iniciarAtendimento` quebra com erro fatal (`$atendimento` nulo, `AtendimentoService.php:57-59`). Novo sistema: criar o atendimento se faltar (chamar RN-ATD-001).

**RN-ATD-004 — Valor total herdado do agendamento.** `valor_total = Σ atendimento_procedimento.valor` (unitário!), não `valor_total` (`AgendamentoService.php:88`). Ex.: procedimento valor 100,00 × quantidade 2 → valor_total do atendimento = 100,00 (e não 200,00). **Provável bug**; no avulso a soma usa `valor_total` (RN-ATD-011). Recomendação: `Σ valor_total`, arredondado a 2 casas (ver dúvida 12.3).

**RN-ATD-005 — Remoção do atendimento ao desfazer a confirmação.** "Cancelar confirmação" (volta a Agendado, exige observação) e "Não compareceu" (só a partir de Confirmado) **bloqueiam** se o atendimento já tem `dt_inicio` ("O atendimento deste agendamento já foi iniciado.") e, se o atendimento **não tem nada ligado**, apagam os procedimentos copiados e o atendimento (`AgendamentoService.php:172-253`). "Nada ligado" = nenhuma linha em qualquer tabela com FK para `atendimento`, exceto `atendimento_procedimento` (descoberto dinamicamente em `pg_constraint`, `:255-269`). Nota: `resposta` não tem FK, mas `resposta_formulario` tem, então formulários contam. Teste `RespostaWhatsappTest.php:375`.

**RN-ATD-006 — Finalizar atendimento.** Botão visível enquanto `dt_final` vazio. `onFinalizar` (`AtendimentoFormView.php:813-853`):
1. `atendimento.dt_final = agora`;
2. se o estado do agendamento tem `estado_final='S'` → erro "Esse agendamento já está finalizado!" (e nada é gravado: transação não confirmada);
3. agendamento → **Atendido (4)** + `estado_agendamento` (usuário, agora);
4. toast "Atendimento finalizado com sucesso", fecha a cortina, recarrega e atualiza o calendário.
- Não gera financeiro, contrato, processo nem tarefa.
- Não há "reabrir" atendimento. Depois de finalizado, tudo continua editável (histórico, formulários, anexos, documentos, contratos) — não há trava por status.
- Bug: no **avulso** já nasce com `dt_final` (RN-ATD-011/012), então o botão não aparece; mas se aparecesse, `$atendimento->agendamento` seria um Agendamento vazio e o `store()` criaria um agendamento fantasma. Novo sistema: finalizar só mexe no agendamento quando `agendamento_id` existe.

**RN-ATD-007 — Status derivado (não existe coluna de status).** O estado do atendimento é derivado:
- `dt_inicio IS NULL` → **Aguardando início** (criado na confirmação);
- `dt_inicio NOT NULL AND dt_final IS NULL` → **Em andamento**;
- `dt_final NOT NULL` → **Finalizado**.
O estado "oficial" visto pelo usuário é o do agendamento (Confirmado/Em atendimento/Atendido). Recomendação: no novo sistema manter os timestamps e expor um `status` calculado (ou coluna enum mantida pelo serviço).

### Acesso
**RN-ATD-008 — Quem pode manipular um atendimento agendado** (`AtendimentoService::podeManipular`, `:5-19`): verdadeiro se o usuário é o `system_users_id` do **profissional responsável da agenda do agendamento** OU é pessoa vinculada à agenda em `agenda_profissional` com `fl_manipula_atendimento='S'`. Aplicado em: ações "Entrar no atendimento" (3.1/3.2), "Acessar atendimento" na timeline e mensagem de bloqueio da ficha. **Não** é aplicado nos forms filhos (histórico, anexos, formulários, documentos, contratos) nem nas exclusões (seção 10).

**RN-ATD-009 — Avulso é visível para todos** que acessam a timeline/histórico do cliente (`AtendimentoTimeLine.php:303-306`).

**RN-ATD-010 — Listas por escritório e por profissional.** As listas de agendamentos/atendimentos mostram só agendas de escritórios da unidade ativa do usuário (`system_unit_id = userunitid`) e só agendas em que o usuário é responsável ou vinculado (qualquer vínculo, mesmo sem `fl_manipula_atendimento`) (`TodosAgendamentoList.php:130-168`).

### Atendimento avulso ("anotação")
**RN-ATD-011 — Salvar anotação** (`AtendimentoAvulsoForm::onSave`, `:284-359`): `tipo = AVULSO`; `dt_inicio` = valor do campo oculto (padrão = agora); **`dt_final = agora` sempre** (nasce finalizado); `criacao_user_id` (novo) ou `modificacao_user_id` (edição). Procedimentos gravados com `storeItems` (apaga linhas removidas). `valor_total = Σ valor_total` das linhas. **Se `valor_total > 0` → `AtendimentoService::gerarContaReceber`** (RN-ATD-013). Toast "Registro salvo" e abre a ficha. Não exige cadastro completo.
- Bug: a cada novo salvamento do mesmo atendimento com valor > 0 gera **outra** conta a receber (não verifica se já existe). Novo sistema: gerar uma vez (ou atualizar a existente) — ver dúvida 12.2.

**RN-ATD-012 — "Adicionar" no histórico do cliente** cria na hora um avulso sem procedimentos: profissional = pessoa do usuário logado (se houver), cliente = o do cadastro, `dt_inicio = dt_final = agora`, sem exigência de cadastro (comentário 12/11/2026), e abre a ficha (`app/control/pessoas/HistoricosAtendimentoCliente.php` método `addAtendimentoAvulso`). Se o usuário não for pessoa, `profissional_id` fica nulo e o insert falha (coluna NOT NULL).

**RN-ATD-013 — Conta a receber do avulso** (`AtendimentoService::gerarContaReceber`, `:64-100`; detalhes do financeiro no módulo 06):
- `conta`: `atendimento_id`, `pessoa_id = cliente`, `profissional_id`, `categoria_conta_id = CategoriaConta::RECEITA_DE_SERVICOS`, `tipo_conta_id = TipoConta::RECEBER`, `tipo_documento_financeiro_id` = o **último** `tipo_documento_financeiro` com `padrao_id = TipoDocFinanceiroPadrao::ATENDIMENTO` e tipo Receber ou Ambos, `escritorio_id` = escritório da unidade da sessão, `data_emissao = hoje`, `total_parcelas = 1`, `quitada = 'N'`, `descricao = "Atendimento: #{id}"`, `conta_origem_id = atendimento.id`, `total_conta = atendimento.valor_total`, `criacao_user_id`.
- 1 `lancamento`: parcela 1, `tipo_pagamento_id = DINHEIRO`, `dt_vencimento = hoje`, `valor = total_conta`.
- Ex.: 2 procedimentos 150,00×1 e 80,00×2 → valor_total 310,00 → conta 310,00, 1 parcela vencendo hoje em dinheiro.
- Sem escritório na unidade → erro de objeto nulo.

### Procedimentos
**RN-ATD-014 — Preço do procedimento por parceiro.** Na anotação, o preço vem de `procedimento_preco(parceiro_id, procedimento_id).valor`; parceiro é obrigatório antes do procedimento (3.4). Na tela morta `AtendimentoForm` vinha de `procedimento.valor`.
**RN-ATD-015 — Total da linha** = valor × quantidade, formatado com 2 casas (`AtendimentoAvulsoForm.php:200-208`). A conversão do texto BR remove "." e troca "," por "." (`1.234,56` → 1234.56). Ex.: 1.234,56 × 1,50 = 1.851,84.
**RN-ATD-016 — Procedimentos são somente leitura na ficha.** A aba Procedimentos só lista; só a anotação avulsa edita procedimentos (via "Editar" não exposto na ficha — `AtendimentoAvulsoForm::onEdit` existe mas nenhuma tela chama com `key`).

### Histórico
**RN-ATD-017 — Um histórico por atendimento (na interface).** O botão "Adicionar histórico" some quando já existe um histórico (`AtendimentoFormView.php:786-789`); depois só se edita. O banco permite vários. Novo sistema: decidir (dúvida 12.4); hoje tratar como 1:1 editável.
**RN-ATD-018 — Histórico é HTML** (editor rico), exibido sem escapar (`disableHtmlConversion`, `AtendimentoFormView.php:130`) → sanitizar no novo sistema.
**RN-ATD-019 — Salvar histórico "toca" o atendimento** (`data_modificacao`, `modificacao_user_id`) (`AtendimentoHistoricoForm.php:151-159`).

### Formulários dinâmicos
**RN-ATD-020 — Tipos de campo** (`app/service/FormularioService.php:106-119`; combo em `FormularioForm.php`). O valor gravado em `questao.tipo_campo` é o nome da classe:
| tipo_campo | Rótulo | Componente no novo sistema | Opções | Formato gravado em `resposta.resposta` |
|---|---|---|---|---|
| `TEntry` | Texto simples | input text 100% | não | texto livre |
| `TText` | Texto múltiplas linhas | textarea 100% × 250px | não | texto livre |
| `THtmlEditor` | Texto estilizado | editor rico 100% × 250px | não | HTML |
| `TDate` | Data | date, máscara dd/mm/aaaa | não | ver RN-ATD-023 |
| `TSpinner` | Números inteiros | input number inteiro | não | texto do número |
| `TNumeric` | Números decimais | decimal 2 casas, "," decimal, "." milhar | não | texto como digitado (ex. "1.234,50") |
| `TRadioGroup` | Seleção única | botões de rádio horizontais (estilo botão) | **sim** | a opção escolhida |
| `TCombo` | Escolha única | select | **sim** | a opção escolhida |
| `TCheckGroup` | Seleção múltipla | checkboxes horizontais (estilo botão) | **sim** | opções unidas por **vírgula** (`implode(',')`) |
- Opções: `questao.opcoes` = valores separados por **`;`** (`FormularioForm.php` onSave: `implode(';')`; leitura `explode(';')`). Cada opção é chave e rótulo ao mesmo tempo (`FormularioService::getOptions`, `:126-138`). Ex.: `"Sim;Não;Talvez"`.
- Inconsistência: opções separadas por `;` mas respostas múltiplas por `,` → uma opção contendo vírgula ("Sim, parcialmente") é partida ao reabrir. Novo sistema: guardar opções e respostas múltiplas como JSON array.
- O campo de "Opções" só aparece para RadioGroup/CheckGroup/Combo (`FormularioService::needOptions`, `:121-124`; `FormularioForm.php:249-267`).

**RN-ATD-021 — Renderização.** Nome do campo `questao_{id}`; rótulo com o enunciado, **vermelho se obrigatório** (`FormularioService::getLabel`, `:185-190`). Ao editar, CheckGroup recebe `explode(',')` da resposta (`:146-156`).

**RN-ATD-022 — Perguntas exibidas.** Novo preenchimento: só perguntas `ativo='S'`. Edição: ativas + inativas que já têm resposta (`RespostaFormularioForm.php` onShow/onEdit). Ordem = ordem natural do banco (não há coluna de ordem; tratar como `id asc`).

**RN-ATD-023 — Datas em respostas.** O valor gravado é o que o navegador envia (`$param` cru, sem conversão de máscara, `RespostaFormularioForm.php` onAction) — na prática "dd/mm/aaaa"; ao reabrir, o campo espera `yyyy-mm-dd` (`setDatabaseMask`, `FormularioService.php:158-162`), o que pode exibir a data errada. Novo sistema: gravar ISO `yyyy-mm-dd` e exibir dd/mm/aaaa. Migração: converter respostas `^\d{2}/\d{2}/\d{4}$` de questões TDate.

**RN-ATD-024 — Salvar respostas** (`RespostaFormularioForm::onAction`):
1. Exige `atendimento_id` ("Atendimento é obrigatório") e `formulario_id` ("Formulário é obrigatório").
2. Cria (ou carrega, se `id`) `resposta_formulario`; `dt_resposta = hoje`; `formulario_id`, `atendimento_id`; criação/modificação de usuário.
3. Para **cada pergunta do formulário (inclusive inativas)**: se `fl_obrigatorio='S'` e o valor é "vazio" no sentido PHP (`''`, nulo, `"0"`, array vazio) → erro **`A questão "{enunciado}", é obrigatória`** e rollback de tudo.
4. Faz upsert de `resposta` por (`resposta_formulario_id`, `questao_id`); CheckGroup → `implode(',')`.
5. Toast "Registro salvo"; volta à aba Formulários (1).
- Bugs: (a) pergunta **inativa e obrigatória** nunca é exibida mas é validada → o formulário fica impossível de salvar; (b) resposta "0" em campo numérico obrigatório é rejeitada; (c) perguntas inativas recebem resposta nula gravada. Novo sistema: validar e gravar só as perguntas exibidas; obrigatoriedade = valor ausente/string vazia/array vazio (0 é válido).
- Um atendimento pode ter **vários preenchimentos do mesmo formulário** (não há unicidade).
- `CheckGroup` obrigatório sem marcação: `$value` nulo → erro de obrigatoriedade; não obrigatório sem marcação → `implode` em nulo (erro no PHP 8). Novo sistema: gravar `[]`.

**RN-ATD-025 — Cadastro do formulário (ordem).** Novo formulário recebe `ordem = MAX(ordem) + 1` (ou 1 se nenhum) (`FormularioForm.php` onSave). Na edição a ordem não é alterada pelo form; só pela edição inline da lista (inteiro de até 3 dígitos, sem checar duplicidade). A ordem só afeta a listagem de configuração — o combo de preenchimento e o texto "Formulários disponíveis" usam ordem alfabética/sem ordem.

**RN-ATD-026 — Perguntas salvas em lote com o formulário.** `storeMasterDetailItems` (`app/lib/builder/BuilderMasterDetailTrait.php`): grava/atualiza as linhas da grade e **apaga do banco** as perguntas do formulário que não estão mais na grade (`:78-91` do trait).

**RN-ATD-027 — Sem versionamento.** Excluir uma pergunta apaga `questao` mas mantém `resposta` órfã (sem FK); alterar enunciado/tipo/opções altera a leitura de todos os preenchimentos antigos. Inativar (`ativo='N'`) é a forma "segura" de aposentar uma pergunta (some de novos preenchimentos, continua nos antigos que a responderam). Recomendação no novo sistema: proibir exclusão de pergunta com respostas (só inativar) ou versionar (ver dúvida 12.1).

**RN-ATD-028 — Formulário inativo** some do combo de preenchimento e do texto "Formulários disponíveis"; preenchimentos antigos continuam visíveis e editáveis.

**RN-ATD-029 — Apagar preenchimento** (`AtendimentoFormView::onRemoverFormulario`, `:605-626`): apaga as `resposta` e o `resposta_formulario`, **sem confirmação** e sem checar permissão; volta para a aba 5 (Procedimentos) em vez de 1 (bug). Novo sistema: pedir confirmação e voltar para Formulários.

### Anexos
**RN-ATD-030 — Anexo**: arquivo obrigatório, observação opcional; gravado em `atendimento/anexos` (`AnexoForm.php:121-130`) via `saveFile` do framework. Sem restrição de extensão/tamanho. Download por `download.php?file=...`. Excluir apaga só o registro (o arquivo físico fica), sem confirmação (`AtendimentoFormView.php:627-650`).

### Documentos
**RN-ATD-031 — Modelos disponíveis**: só modelos ativos com aplicação "Atendimento" (`modelo_doc_aplicacao.tipo_aplicacao_id = ModeloDocTipoAplicacao::ATENDIMENTO`) (`DocumentoForm.php:32-35`, `PadraoAtendimentoDocumentoForm.php:35`).
**RN-ATD-032 — Validação de dados obrigatórios do modelo**: antes de gerar, `ModeloDocumentoService::validarDadosObriatoriosDocumento(modelo, cliente, profissional, atendimento[, dt_validade])`; se retornar texto ≠ "" → erro com esse texto e nada é gravado. (Regra do módulo 05-contratos-documentos.)
**RN-ATD-033 — Documento avulso** (`DocumentoForm::onSave`, `:149-206`): `dt_preenchimento = agora`, `ModeloDocumentoService::preencherDocumento` devolve `autenticador`, `complemento_id` (gravado em `atendimento_id`) e `novo_nome_arquivo` (gravado em `filename`); volta à aba 3. Mensagem se faltar modelo: "O campo Modelo de Documento é obrigatório."
**RN-ATD-034 — Gerar documentos em lote (Documento padrão)** (`ModalGerarDocumentosPadrao::onGerar`, `:57-115`): para cada `padrao_atend_modelo_doc` do pacote escolhido, valida (RN-ATD-032) e gera um `documento` (mesmos campos de RN-ATD-033, sem validade). Se o 2º modelo falhar na validação, a mensagem aparece e **nada** é confirmado (a transação não é fechada; os arquivos físicos do 1º já gerados ficam no disco). O pacote é escolhido manualmente — não há ligação com tipo de atendimento.
**RN-ATD-035 — Invalidar documento** (desativado: `canInvalidar` sempre false). O código existente substituiria no RTF a assinatura "Criado por {nome} em {dd/mm/aaaa} | {autenticador}" por "Cancelado por {usuário} em {hoje}", poria `dt_validade = hoje` e `autenticador = ''` (`AtendimentoFormView.php:651-694`). Não portar sem confirmação.
**RN-ATD-036 — Baixar documento ("Gerar")** só para usuário cuja pessoa está no grupo Profissional (`AtendimentoFormView.php:754-777`); "Imprimir" para todos (abre `{filename}.pdf`).

### Contratos
**RN-ATD-037 — Vincular contrato existente**: grava `atendimento_contrato` (contrato obrigatório). Sem checagem de duplicidade nem de que o contrato pertence ao cliente do atendimento.
**RN-ATD-038 — Novo contrato a partir do atendimento**: `ContratoForm` recebe `atendimento_id` oculto; ao salvar, grava `contrato.atendimento_id` e cria `atendimento_contrato` (`app/control/contratos/ContratoForm.php:1294`, `:1421-1430`) e volta à aba Contratos. Bug: cada novo salvamento do contrato aberto por esse caminho cria outro vínculo duplicado. Detalhe do contrato: módulo 05.
**RN-ATD-039 — Pré-processo NÃO nasce do atendimento.** O pré-processo nasce do **contrato** ("Sim" ao final do wizard `GerarContratoForm::onGerarPreProcesso` → `PreProcessoService::criarAPartirDoContrato`, `app/control/contratos/GerarContratoForm.php:970-1018`, `app/service/PreProcessoService.php:599-657`), idempotente por contrato (`processoDoContrato`). O atendimento só toca isso indiretamente: atendimento → (Novo contrato / contrato vinculado) → contrato → pré-processo. `GerarContratoForm` não recebe nem grava `atendimento_id`. Ver módulos 04 e 05.

### Timeline
**RN-ATD-040 — "Acessar atendimento" na timeline**: oculto para itens APChat/APMail; para Agendado exige `podeManipular`; para Avulso sempre visível (`AtendimentoTimeLine.php:296-310`).

### Estoque (legado — só se o negócio confirmar)
**RN-ATD-041 — Baixa de estoque por material usado**: cada `atendimento_material` gravado gera `movimentacao` com quantidade negativa e subtrai de `material.estoque_atualizado` (`AtendimentoService::subtrairEstoque`, `:35-46`); `adicionarEstoque` é o inverso (`:22-33`, não usado). "Adicionar materiais do procedimento" copia `procedimento_material` para o atendimento e dá baixa de cada um. `MovimentacaoForm`: estoque += tipo(±1) × quantidade. `MaterialForm` (novo): gera movimentação inicial com **estoque_minimo** em vez do estoque inicial (bug). Nenhum alerta de estoque mínimo ou vencimento existe.

---

## 5. Fluxos de trabalho e máquinas de estado

### 5.1 Ciclo do atendimento agendado
```mermaid
stateDiagram-v2
    [*] --> AguardandoInicio: Agendamento confirmado (equipe, WhatsApp ou link) / cria atendimento + copia procedimentos
    AguardandoInicio --> [*]: Cancelar confirmação ou Não compareceu / apaga atendimento se nada ligado
    AguardandoInicio --> EmAndamento: Iniciar (cadastro completo) / agendamento=Em atendimento, dt_inicio=agora
    EmAndamento --> Finalizado: Finalizar / dt_final=agora, agendamento=Atendido
    Finalizado --> Finalizado: edições continuam permitidas
```
Estados do agendamento envolvidos (`app/model/EstadoAgenda.php:11-17`): 1 Agendado, 2 Cancelado, 3 Não compareceu, 4 Atendido, 5 Em atendimento, 6 Confirmado, 7 Aguardando validação do escritório. Toda troca grava `estado_agendamento` (agendamento, estado, usuário, `atribuido_em`).

### 5.2 Avulso
`[*] → Finalizado` direto (dt_inicio = dt_final = agora), com conta a receber se houver valor (RN-ATD-011/013).

### 5.3 O que cada transição dispara
| Evento | Atendimento | Agendamento | Financeiro | Contrato/Processo | Tarefas/mensagens |
|---|---|---|---|---|---|
| Confirmar | cria (RN-001) | Confirmado | nada (desde 29/10/2026) | nada | lembretes (módulo 02/08) |
| Cancelar confirmação / Não compareceu | apaga se sem vínculo | Agendado / Não compareceu | — | — | cancela mensagens agendadas pendentes (`MensagemAgendadaService::cancelarPendentes`) |
| Iniciar | dt_inicio | Em atendimento | — | — | — |
| Finalizar | dt_final | Atendido | — | — | — |
| Salvar avulso com valor | — | — | conta + 1 lançamento | — | — |
| Novo contrato | vínculo | — | (financeiro do contrato: módulo 05/06) | pré-processo só pelo wizard do contrato | — |
Nenhuma tarefa (módulo 10) é criada por este módulo.

---

## 6. Integrações e processos automáticos
- Sem cron ou webhook próprio. A criação do atendimento pode ser disparada pela resposta do cliente no WhatsApp/link de e-mail (módulos 02/08), sem usuário de sessão.
- Arquivos: anexos em `atendimento/anexos`; documentos gerados pelo `ModeloDocumentoService` (RTF/DOCX/PDF, módulo 05).
- Linha do tempo lê APMail (`ApmailHistoricoService::conversas`) e APChat (`ApchatHistoricoService::tickets`, só se o banco do APChat está configurado e disponível); erro nessas fontes = lista vazia, sem quebrar (`AtendimentoTimeLine.php:173-181`, `:217-225`).
- Legado: `ClienteAtendimentoList::verImagem/downloadImagem` chamava um servidor PACS/Keycloak externo (OAuth password grant) para imagens DICOM — **não portar**.

## 7. Permissões, visibilidade e multi-escritório
- Escritório: listas filtram pela unidade ativa (`userunitid` → `escritorio.system_unit_id`). A ficha do atendimento, os forms filhos e `AtendimentoContratoForm` **não** filtram por escritório.
- Profissional: RN-ATD-008/010. Avulso sem restrição.
- Grupo Profissional: baixar documento.
- Portal do cliente: não há acesso do cliente a atendimentos hoje (as telas legadas estão fora de `AcessoPublicoService`). Se for desejado, é decisão de negócio (dúvida 12.6).
- Permissão de tela: controlada pelo cadastro de programas/grupos do Adianti (módulo 11).

## 8. Relatórios, exportações e documentos gerados
- `TodosAgendamentoList` e `AgendamentoList`: exportação CSV, PDF e XLS das colunas visíveis com os filtros aplicados.
- `FormularioHeaderList`: CSV/PDF/XLS.
- Documentos por modelo (individual ou pacote) — geração no módulo 05.
- Não há relatório de respostas de formulários (respostas só são vistas abrindo cada preenchimento). Dashboard de atendimento (`DashboardAtendimentoGeral`) é do módulo 10 e usa os campos `ano_mes_*`.

## 9. Casos de borda e comportamentos não óbvios
1. "Todos atendimentos" lista agendamentos; avulsos não aparecem. Entrar só após iniciado (3.1).
2. Reconfirmar não duplica atendimento; atendimento com formulário/anexo/documento/contrato sobrevive ao "Cancelar confirmação" (RN-002/005).
3. Cadastro incompleto confirma mas não inicia (commit 6fc3956; avulso não exige nada, 12/11/2026).
4. Valor total do agendado ignora a quantidade (RN-004).
5. Avulso nasce finalizado; editar e salvar de novo duplica conta (RN-011).
6. Botão "Adicionar histórico" some após o 1º (RN-017).
7. Opções `;` × respostas múltiplas `,` (RN-020).
8. Pergunta inativa obrigatória bloqueia o salvamento (RN-024).
9. Excluir pergunta deixa respostas órfãs; excluir formulário está quebrado (`Fomulario`) — e, se funcionasse, falharia por FK de `questao`/`resposta_formulario`.
10. Apagar preenchimento volta para a aba errada (RN-029).
11. `ModalGerarDocumentosPadrao`: falha num modelo desfaz todos os registros, mas não os arquivos.
12. `onFinalizar` grava `dt_final` antes de checar estado final; o erro desfaz por não fechar a transação.
13. Aba Formulários mostra a lista de formulários ativos como texto.
14. `AgendamentoList` período padrão: "de" e "até" usam ambos `$param['de']` (`AgendamentoList.php:56-57`) — sem parâmetro, ambos hoje.
15. Timeline: atendimentos ainda não iniciados aparecem com data vazia e vão para o fim da ordenação.
16. A anotação avulsa chama o parceiro de "Convênio" na mensagem de erro (herança de clínica).

## 10. Vulnerabilidades e riscos de segurança
| Sev. | Descrição | Arquivo:linha | Recomendação |
|---|---|---|---|
| Crítica | Credenciais OAuth (client_secret e senha de usuário técnico) **hard-coded** no código e versionadas no git | `app/control/atendimento/ClienteAtendimentoList.php:383-391`, `:417-425` | Revogar/rotacionar no provedor; remover do histórico; não portar a tela; segredos só em variáveis de ambiente |
| Crítica | `openDocument` lê qualquer arquivo `.pdf` do servidor pelo caminho recebido em `file`, sem login nem checagem de dono (path traversal) | `ClienteAtendimentoList.php:293-319` | Não portar; downloads sempre por id com checagem de autorização |
| Alta | Login de cliente compara `usuario`/`senha` em texto puro na tabela `pessoa` | `app/control/atendimento/LoginClienteForm.php:60-66` | Não portar; portal usa o auth do módulo 11 com hash (argon2/bcrypt) |
| Alta | `ClienteAtendimentoList::onReload` não filtra por `cliente_id` da sessão: lista atendimentos de todos os clientes | `ClienteAtendimentoList.php:99-120` | Não portar; se houver portal, filtrar sempre pelo cliente autenticado |
| Alta | Ficha do atendimento mostra "Você não tem acesso" mas **renderiza todo o conteúdo** (cliente, histórico, formulários, documentos); `HistoricosAtendimentoCliente::onAbrir` abre qualquer id | `AtendimentoFormView.php:569-597` | Autorização no servidor antes de carregar dados (403) |
| Alta | Ações sem autorização por registro: apagar preenchimento, apagar anexo, editar histórico/anexo, gerar documento, vincular contrato — basta saber o id | `AtendimentoFormView.php:605-650`; forms filhos | Toda mutação checa `podeManipular`/escritório do atendimento |
| Alta | `unserialize(base64_decode(...))` de dados vindos do navegador (object injection) | `FormularioForm.php` onEditDetailQuestao/onDeleteDetailQuestao; `BuilderMasterDetailTrait.php:38`; `FormularioHeaderList.php:455` | Nunca desserializar entrada do cliente; JSON validado por schema |
| Alta | Edição inline grava **qualquer coluna** informada em `column` no registro de formulário | `FormularioHeaderList.php:446-497` | Endpoint específico só para `ordem` |
| Média | `tipo_campo` vindo do banco é instanciado como classe (`new $questao->tipo_campo`) | `FormularioService.php:144` | Enum fechado e mapa tipo→componente |
| Média | XSS armazenado: histórico HTML exibido sem sanitização; respostas THtmlEditor | `AtendimentoFormView.php:130` | Sanitizar HTML (allowlist) na gravação e exibição |
| Média | Upload de anexo sem restrição de tipo/tamanho; arquivo apagado do banco permanece acessível por `download.php?file=` | `AnexoForm.php:35-45,121-130` | Allowlist de extensões/MIME, limite de tamanho, armazenamento fora do webroot, download autenticado |
| Média | Combo de contratos sem filtro: lista contratos de todos os escritórios | `AtendimentoContratoForm.php:32-43` | Filtrar por escritório e cliente do atendimento |
| Baixa | Subconsultas montadas por interpolação (`'{$filterVar}'` com valores de sessão; `str_replace("'", "''")` no filtro de nome) | `TodosAgendamentoList.php:130,166-168,702-710` | Consultas parametrizadas |

## 11. Performance e melhorias sugeridas
- **N+1** em toda grade: `cliente->nome`, `agenda->nome`, `estado_agenda->nome`, `atendimento` (por linha, `getAtendimentos`) e `podeManipular` (2 consultas por linha) em `TodosAgendamentoList`/`AgendamentoList`; `criacao_user->name` nas abas; `Questao::find` por pergunta no salvamento; `Resposta::where` por pergunta na edição. Usar joins/`IN`.
- Índices inexistentes no esquema para: `atendimento(agendamento_id)` (criar UNIQUE parcial), `atendimento(cliente_id, dt_inicio)`, `atendimento_historico(atendimento_id)`, `resposta_formulario(atendimento_id)`, `resposta(resposta_formulario_id, questao_id)` UNIQUE, `questao(formulario_id)`, `anexo(atendimento_id)`, `atendimento_contrato(atendimento_id, contrato_id)` UNIQUE.
- `double precision` para dinheiro → `numeric(14,2)`.
- `atendimentoTemVinculo` consulta o catálogo a cada chamada — no novo sistema, lista explícita de relações.
- Centralizar num `AtendimentoService`: criar, iniciar, finalizar, status calculado, autorização, gerar financeiro (hoje espalhado em 2 telas de iniciar duplicadas e em `AgendamentoService`).
- Formulários: coluna `ordem` em `questao` (arrastar e soltar), tipos como enum, opções como JSON, respostas tipadas (`valor_texto`, `valor_numero`, `valor_data`, `valor_json`) ou JSON, versionamento ou snapshot do enunciado/opções no preenchimento, validação de "tipos com opções exigem ≥1 opção", relatório/exportação de respostas.
- UX: confirmação em exclusões; mostrar avulsos na lista de atendimentos; badge de status do atendimento.
- Remover código morto (seção 1.3) e campos não usados (`informacoes`).

## 12. Dúvidas abertas para o negócio
1. **Versionamento de formulários.** Hoje editar/excluir pergunta altera retroativamente preenchimentos antigos e deixa respostas órfãs. Opções: (a) proibir excluir pergunta com resposta (só inativar); (b) versionar o formulário a cada alteração; (c) guardar snapshot do enunciado/opções junto da resposta. Muda o modelo de dados de `questao`/`resposta` e a tela do construtor.
2. **Conta a receber do atendimento avulso.** Hoje cada salvamento com valor > 0 cria uma nova conta (duplicando) e o agendado não gera nada (só o "Gerar financeiro" do agendamento, módulo 02/07). Opções: gerar uma única vez (e atualizar se o valor mudar), nunca gerar (só manual) ou gerar na finalização. Muda RN-ATD-011/013.
3. **Valor total do atendimento agendado.** Hoje soma o valor unitário dos procedimentos, ignorando a quantidade. É intencional? Se não, migrar recalculando `Σ valor_total`. Afeta dashboards e financeiro.
4. **Um ou vários históricos por atendimento?** A tela permite só um (editável); o banco aceita vários. Manter 1:1 ou permitir várias entradas datadas (diário)?
5. **Procedimentos, parceiro/"convênio", materiais e estoque** são usados no escritório? Se não, eliminar abas/telas/tabelas; se sim, definir quem edita procedimentos de um atendimento agendado (hoje ninguém).
6. **Portal do cliente com "Meus atendimentos"** (anexos e documentos do atendimento) deve existir? Hoje as telas existem mas estão inacessíveis e inseguras. Muda o escopo do módulo 11.
7. **Edição após finalizar.** Hoje tudo continua editável depois de "Finalizar". Deve travar (somente leitura, com reabertura por perfil) ou continuar livre?
8. **Documento padrão por tipo de atendimento.** O pacote de documentos é escolhido à mão. Deve haver pacote sugerido/automático por tipo de atendimento, especialidade ou agenda?
9. **Invalidar documento** (código existe, botão oculto). Deve existir no novo sistema? Quem pode?

## 13. Inventário de arquivos analisados
- Telas: `app/control/atendimento/` AdicionarMateriaisProcedimentoForm, AgendamentoList, AtendimentoAvulsoForm, AtendimentoForm, AtendimentoFormView, AtendimentoHistoricoForm, AtendimentoMaterialForm (parcial), AtendimentoTimeLine, ClienteAtendimentoList, DocumentoForm, FormularioForm, LoginClienteForm, ModalGerarDocumentosPadrao, RespostaFormularioForm, TodosAgendamentoList; `app/control/configuracoes/` AnexoForm, FormularioHeaderList, MaterialForm, MovimentacaoForm, PadraoAtendimentoDocumentoForm (parciais); `app/control/financeiro/AtendimentoContratoForm.php`; pontos de contato: `app/control/agendamentos/AgendamentoFormView.php:591-700`, `app/control/pessoas/HistoricosAtendimentoCliente.php`, `app/control/contratos/ContratoForm.php:1294,1421-1430`, `app/control/contratos/GerarContratoForm.php:960-1018`.
- Models: Atendimento, AtendimentoContrato, AtendimentoHistorico, AtendimentoMaterial, AtendimentoProcedimento, TipoAtendimento, Formulario, Questao, Resposta, RespostaFormulario, Material, UnidadeMedida, Movimentacao, PadraoAtendimentoDocumento, PadraoAtendModeloDoc, Anexo, EstadoAgenda, Agendamento (get_atendimento).
- Services: AtendimentoService, FormularioService, PreProcessoService (`:1-42`, `:560-684`), AgendamentoService (`:40-300`), AcessoPublicoService; `app/lib/builder/BuilderMasterDetailTrait.php` (storeMasterDetailItems).
- Banco: `E:\Projetos\Curciol Node\docs\banco\curciol-schema.sql` (tabelas do módulo).
- Testes: `tests/agendamentos/RespostaWhatsappTest.php`, `LembreteCadastroTest.php`, `MensagemEstadoTest.php` (trechos sobre atendimento). Não há teste específico de formulários.
- Menus: `menu.xml`. Git: commits 6fc3956, be3a988, 31e4baf, 1a62ee7, 02f9aac, b2f42ae, cdd4c94, 33edc4d.
- Não lidos por segurança: arquivos de configuração listados nas instruções.
