# Módulo: 10 — Tarefas, dashboards não financeiros, notificações e diversos

> Fonte: `E:\Projetos\Curciol` (branch main = produção, commit cb1ef83). Toda afirmação cita a fonte como `caminho/arquivo.php:linha` ou `commit <hash>`.
> Esquema real do banco: `E:\Projetos\Curciol Node\docs\banco\curciol-schema.sql` (abreviado aqui como `schema.sql`) e `curciol_communication-schema.sql`.
> Nenhuma senha, token ou dado pessoal real foi copiado. Exemplos usam dados fictícios.

---

## 1. Visão geral

### 1.1 Propósito
- **Tarefas**: controle de trabalho interno do escritório. Uma tarefa tem um título, um destinatário (usuário do sistema), um prazo de entrega, opcionalmente um prazo de validação (revisão interna antes da entrega), um status configurável (colunas do kanban), e pode estar ligada a uma **publicação**, a um **processo** e/ou a **clientes**. Tarefas podem ter **subtarefas** (vínculo pai→filho), **comentários**, **horas trabalhadas** e um **histórico de movimentações**. Há visão em lista, kanban, gantt e impressão em PDF.
- **Dashboards não financeiros**: dois painéis (Agendamento e Atendimento) com indicadores e gráficos de quantidade e valor, filtráveis por mês, ano e agenda.
- **Notificações do sistema (sino)**: avisos para usuários gravados em `system_notification` (banco `communication`), exibidos no topo e numa lista.
- **Diversos**: preferências do usuário (zoom da tela e menu fixado), tela de tutoriais em vídeo (fora do menu).

### 1.2 Atores
- **Usuário comum** (qualquer `system_users` logado): vê/edita tarefas das quais é destinatário ou criador.
- **Usuário master / "líder de tarefas"** (`tarefa_usuario_master`): vê todas as tarefas na lista, kanban e impressão; pode excluir qualquer tarefa (`TarefaList.php:994-1000`, `TarefaFormView.php:558-561`).
- **Administrador** (quem tem acesso ao menu Configurações): mantém status de tarefa e a configuração global.
- Não há acesso público nem do portal do cliente a nenhuma tela deste módulo.

### 1.3 Itens de menu → classes
| Menu (`menu.xml`) | Classe | Linha |
|---|---|---|
| Processos › Tarefas › Lista | `TarefaList::onShow` | `menu.xml:82` |
| Processos › Tarefas › Kanban | `TarefaKanbanHeader::onShow` (embute `TarefaKanbanView`) | `menu.xml:86` |
| Processos › Tarefas › Gantt | `TarefaGanttFormView::onShow` | `menu.xml:90` |
| Dashboard › Agendamento | `DashboardAgendamentoGeral::onShow` | `menu.xml:144` |
| Dashboard › Atendimento | `DashboardAtendimentoGeral::onShow` | `menu.xml:148` |
| Configurações › Tarefas › Configuração | `TarefaConfiguracaoForm::onEdit&key=1` | `menu.xml:346` |
| Configurações › Tarefas › Status de tarefas | `TarefaStatusList::onShow` | `menu.xml:350` |
| Preferências (raiz) | `PreferenciaSistemaForm::onEdit` | `menu.xml:468` |
| Sino no topo (sem menu) | `TopoNotificacoes` → `NotificationList`; "Ver todas" → `SystemNotificationList` | `app/control/TopoNotificacoes.class.php:11` |

Telas acessíveis só por outras telas: `TarefaForm`, `TarefaFormView`, `TarefaPrincipalFormView`, `AlterarStatusTarefaModal`, `TarefaComentarioForm`, `TarefaHorasTrabalhadasForm`, `PrintTarefaList`, `TarefaStatusForm`, `SystemNotificationFormView`.

**Código morto (não referenciado por nenhuma tela nem menu):** `TarefaDashboard`, `TarefaGanttForm`, `PublicacaoSeekWindow` (em `app/control/tarefas`), `TarefaProcessoSeekWindow`, `TutoriaisVideosList`, `VideoCardList` (verificado por grep em `app/`, menus e templates). Recomendação: não migrar, exceto se o negócio pedir (ver dúvidas).

---

## 2. Entidades e dados

Todas as tabelas abaixo estão no banco `escritorio` (schema `public`), exceto `system_notification` (banco `communication`). PK `id integer` com sequence (IDPOLICY `serial`) em todas, salvo indicação. Campos `data_criacao`/`criacao_user_id`/`data_modificacao`/`modificacao_user_id` são preenchidos automaticamente pelo framework (constantes `CREATEDAT`, `CREATED_BY_USER_ID` etc.) com a data/hora atual e `TSession::userid`. Models com `SystemChangeLogTrait` gravam log de alteração (auditoria, ver módulo 13).

### 2.1 `tarefa` — model `Tarefa` (`app/model/Tarefa.php:3-45`, `schema.sql` CREATE TABLE public.tarefa)
| Campo | Tipo | Obrig. | Default | Significado |
|---|---|---|---|---|
| id | integer | sim | serial | |
| titulo | varchar(1000) | **sim** | | Título. Tela limita a 255 (`TarefaForm.php:91`). `;` no título vira quebra de linha na lista/kanban (`TarefaList.php:229`, `TarefaKanbanView.php:141`). |
| tarefa_status_id | integer | **sim** | | FK `tarefa_status.id` (`fk_tarefa_4_1`). |
| publicacao_id | integer | não | | FK `publicacao.id` (`fk_tarefa_2_1`). Tarefa nascida de publicação. |
| processo_id | integer | não | | FK `processo.id` (`fk_tarefa_6_1`). |
| usuario_destinatario_id | integer | **sim** | | FK `system_users.id` (`fk_tarefa_3_1`). Responsável único. |
| data_disponibilizacao | timestamp | não | | Data/hora em que a tarefa foi "disponibilizada" (= salva). Ver bug RN-TAR-004. |
| prazo_validacao | date | não | | Prazo de revisão interna, habilitado pela configuração. |
| prazo_entrega | date | **sim** | | Prazo final. |
| data_entrega | timestamp | não | | Preenchido quando o status vai para o status final; zerado quando vai para cancelado. |
| observacao | text | não | | |
| arquivado | char(1) | não | 'N' | 'S'/'N'. Tarefas arquivadas somem das visões padrão. |
| prazo_processual | char(1) | não | 'N' (banco) / 'S' (tela) | Indica prazo processual (prazo legal) × prazo interno. Tela vem marcado 'S' por padrão (`TarefaForm.php:112`). |
| data_criacao, criacao_user_id, data_modificacao, modificacao_user_id | | | auto | FKs a `system_users`. O criador é quem recebe as notificações. |

Campos calculados (não existem no banco):
- `numero_processo` (`Tarefa.php:765-778`): se `processo_id` → `processo.numero_cnj_numero` ou, se nulo, `numero_outro`; senão, se `publicacao_id` → o mesmo do processo da publicação; senão nulo.
- `cliente_vinculado` (`Tarefa.php:741-763`): nome do primeiro cliente de `tarefa_cliente`; senão tenta via processo → contratos → `contrato_pessoa.cliente_id`. **Bug:** testa `$processo->resposavel_id` (erro de grafia; a coluna é `responsavel_id`, `schema.sql:1001`), então o ramo processo/publicação **nunca** retorna nada; e o ramo processo consulta a tabela `processo_contrato`, **que não existe** no banco (a correta é `contrato_processo`). Na prática a coluna "Cliente" da lista só mostra clientes de `tarefa_cliente`. Recomendação: no novo sistema, cliente vinculado = união de `tarefa_cliente` + clientes dos contratos do processo (direto ou via publicação), igual à view `cliente_tarefas` (2.10).

Índices: só `tarefa_titulo_trgm_ci` (GIN trigram em `titulo`, `schema.sql:5979`). **Não há índice** em `usuario_destinatario_id`, `criacao_user_id`, `tarefa_status_id`, `publicacao_id`, `processo_id`, `prazo_entrega`, `arquivado` (ver seção 11).

### 2.2 `tarefa_status` — `TarefaStatus` (`app/model/TarefaStatus.php:3-35`)
| Campo | Tipo | Obrig. | Significado |
|---|---|---|---|
| nome | varchar(255) | sim | Nome da coluna do kanban. |
| kanban | integer | sim | Ordem da coluna (1..2000 na tela, `TarefaStatusForm.php` setRange). Ordena kanban, gantt e combo de status. |
| cor | varchar(10) | sim | Cor hex (ex. `#FF9800`). No kanban usa-se `cor + "2F"` (alfa ~18%) como fundo da coluna (`TarefaKanbanView.php:76`). |
| inicio | char(1) | não | 'S'/'N' "Inicial". **Não é usado em nenhuma regra** (só exibido na lista). |
| fim | char(1) | não | 'S'/'N' "Final". Status com `fim='S'` arquiva a tarefa automaticamente ao entrar nele e tiram o alerta de prazo. |
| + campos de auditoria | | | FKs `fk_status_tarefa_1_1/2_2`. |

Sem `onBeforeDelete` e sem ação de exclusão na lista (`TarefaStatusList.php:130-137` só tem Editar) → status não são excluídos pela interface.

### 2.3 `tarefa_configuracao` — `TarefaConfiguracao` (`app/model/TarefaConfiguracao.php:24-35`)
Registro único, sempre lido com `TarefaConfiguracao::find(1)` (singleton por id=1 hard-coded em ~20 lugares).
| Campo | Tipo | Obrig. | Default | Significado |
|---|---|---|---|---|
| status_inicial_id | int | sim | | Status atribuído na criação (e, por bug, em toda edição — RN-TAR-003). FK `fk_tarefa_configuracao_2_2`. |
| status_final_id | int | sim | | "Concluída". Preenche `data_entrega`. FK `_3_3`. |
| status_cancelado_id | int | sim | | "Cancelada". Trava a tarefa. FK `_4_1`. |
| tem_dtvalidacao | char(1) | não | 'N' | Mostra o campo prazo de validação. |
| dtvalidacao_obrigatoria | char(1) | não | 'N' | Torna-o obrigatório. Forçado a 'N' se `tem_dtvalidacao`≠'S' (`TarefaConfiguracaoForm.php` onSave). |
| data_modificacao, modificacao_user_id | | | | |
`onBeforeDelete`: bloqueia exclusão se houver `tarefa_usuario_master` (`TarefaConfiguracao.php:207-216`), mensagem "Não é possível deletar este registro pois ele está sendo utilizado em outra parte do sistema".

### 2.4 `tarefa_usuario_master` — `TarefaUsuarioMaster`
`tarefa_configuracao_id` (FK, NOT NULL), `usuario_master_id` (FK `system_users`, NOT NULL) + auditoria. N:N configuração↔usuários "líderes de tarefas". Sem unicidade (mesmo usuário pode ser incluído duas vezes).

### 2.5 `tarefa_cliente` — `TarefaCliente`
`tarefa_id` (FK `tarefa`), `cliente_id` (FK `pessoa`), ambos NOT NULL. N:N tarefa↔pessoa. Na tela só aparecem pessoas do grupo CLIENTE (`TarefaForm.php:37-38`, `Grupo::CLIENTE`). Sem auditoria.

### 2.6 `tarefa_vinculo` — `TarefaVinculo` (subtarefas)
`tarefa_id` (pai, FK), `subtarefa_id` (filha, FK `tarefa`), auditoria. Semântica: a tarefa `subtarefa_id` é subtarefa de `tarefa_id`. Uma tarefa é tratada como tendo **no máximo um pai** (sempre `->first()`, `TarefaFormView.php:141`); só um nível é criado pela tela (a subtarefa também pode receber subtarefas, pois o botão existe em toda tarefa — não há bloqueio). Sem checagem de ciclo.

### 2.7 `tarefa_movimentacao` — `TarefaMovimentacao`
`tarefa_id` (FK), `descricao` text, `data_movimentacao` timestamp NOT NULL, auditoria. Histórico textual. Gravado somente em: troca de status (RN-TAR-010) e criação de subtarefa no pai (RN-TAR-006).

### 2.8 `tarefa_comentario` — `TarefaComentario`
`tarefa_id` (FK), `texto` text NOT NULL, auditoria. Sem edição/exclusão pela interface (o form tem `onEdit` mas nada o chama).

### 2.9 `tarefa_horas_trabalhadas` — `TarefaHorasTrabalhadas`
`tarefa_id` (FK), `data_inicio` timestamp NOT NULL, `data_fim` timestamp (opcional), `observacao`, `data_criacao`, `criacao_user_id` (quem apontou). **Nenhum total é calculado em lugar algum**; não há validação fim ≥ início.

### 2.10 `cliente_tarefas` — VIEW, model `ClienteTarefas` (PK lógica `tarefa_id`, `app/model/ClienteTarefas.php`; `schema.sql:1063`)
`UNION ALL` de três origens, colunas `origem, pessoa_id, tarefa_id, tarefa_status_id, usuario_destinatario_id, titulo, prazo_entrega, data_entrega, complemento_id`:
1. `'Processo'`: tarefa.processo_id → contrato_processo → contrato → contrato_pessoa.cliente_id; `complemento_id = processo.id`.
2. `'Publicação'`: tarefa.publicacao_id → publicacao.processo_id → contrato_processo → contrato → contrato_pessoa; `complemento_id = publicacao.id`.
3. `'Cliente'`: tarefa_cliente.cliente_id; `complemento_id = NULL`.
Usada pela aba "Tarefas" do cadastro de pessoa (`app/control/pessoas/ClienteTarefasSimpleList.php:196`, filtro `pessoa_id`) — ver módulo 01. Uma mesma tarefa pode aparecer mais de uma vez para a mesma pessoa.

### 2.11 `system_notification` (banco `communication`) — `SystemNotification` (`app/model/communication/SystemNotification.php`)
`id` (IDPOLICY **max**, não serial), `system_user_id` (remetente = usuário logado no momento), `system_user_to_id` (destinatário), `subject`, `message`, `dt_message` (**text**, não timestamp), `action_url` (TAction serializada, ex. `class=TarefaFormView&method=onShow&key=123`), `action_label`, `icon` (classe font-awesome), `checked` char(1) 'N'/'Y'. Sem FKs nem índices (`curciol_communication-schema.sql`).

### 2.12 `preferencia_sistema` — `PreferenciaSistema`
`system_users_id` int NOT NULL, `zoom` int NOT NULL default 100 (percentual), `menu_fixado` int (1 = sim, 0 = não), auditoria. 1 registro por usuário (sem unique no banco).

### 2.13 `video` — `Video`
`nome` varchar(255), `url` text, `tag_iframe` text. Só usado pela tela morta `VideoCardList`.

### 2.14 Diagrama
```mermaid
erDiagram
  tarefa_status ||--o{ tarefa : status
  tarefa_configuracao }o--|| tarefa_status : "inicial/final/cancelado"
  tarefa_configuracao ||--o{ tarefa_usuario_master : masters
  system_users ||--o{ tarefa : destinatario
  publicacao ||--o{ tarefa : origem
  processo ||--o{ tarefa : processo
  tarefa ||--o{ tarefa_cliente : clientes
  pessoa ||--o{ tarefa_cliente : cliente
  tarefa ||--o{ tarefa_vinculo : "pai (tarefa_id)"
  tarefa ||--o{ tarefa_vinculo : "filha (subtarefa_id)"
  tarefa ||--o{ tarefa_movimentacao : historico
  tarefa ||--o{ tarefa_comentario : comentarios
  tarefa ||--o{ tarefa_horas_trabalhadas : horas
  tarefa ||--o{ publicacao_movimentacao : "tarefa_id (mod. 04)"
```

---

## 3. Telas e funcionalidades

### 3.1 `TarefaList` — lista de tarefas (`app/control/tarefas/TarefaList.php`)
- **Abertura (`onShow`, :1117-1135):** filtros padrão = `arquivado IN ('N')` e `usuario_destinatario_id IN (usuário logado)`. "Limpar filtros" volta exatamente para isso (:581-599).
- **Visibilidade sempre aplicada (:994-1000):** se o usuário não for master → `(usuario_destinatario_id = eu OR criacao_user_id = eu)`.
- **Ordenação padrão:** `prazo_entrega asc` (:953-961); colunas ordenáveis: Prazo, Título, Entrega. Paginação 20 por página (:15).
- **Cortina de filtros** (`onShowCurtainFilters`, :525-580; campos :150-160): Ver tarefas (Não arquivadas/Arquivadas, múltipla), Data de entrega de/até, Título (contém, sem acento, espaços viram `%`), Status, Destinatário (multi, mín. 3 letras, só usuários ativos), Prazo processual (Sim/Não), Data de disponibilização de/até, Prazo de validação de/até (oculto se `tem_dtvalidacao`≠'S'), Prazo de entrega de/até. "de" recebe `00:00:00` e "até" `23:59:59` (:750-772).
- **Filtros no cabeçalho das colunas** (aplicam ao sair do campo/Enter/mudar): Destinatário (=), Prazo (= data), Processo (texto), Cliente (texto), Título, Entrega (= data), Status.
  - Processo (:1020-1029): casa se `processo.numero_cnj_numero LIKE %x%` (pelo `processo_id` da tarefa ou da publicação), ou `publicacao.numero_unico_processo LIKE %x%`, ou `publicacao.numero_processo_principal LIKE %x%`.
  - Cliente (:1030-1046): `tarefa_cliente` com `pessoa.nome_busca ILIKE %x%`, ou processo/publicação cujo contrato tem esse cliente. **Bug:** além disso é adicionado `arquivado <> x` (:882-886), filtro sem sentido gerado pelo builder; praticamente sempre verdadeiro.
  - Escolher no cabeçalho o status final ou cancelado inclui automaticamente arquivadas (`arquivado IN ('S','N')`, :775-779).
  - Se nenhum filtro de arquivado vier, força `arquivado IN ('N')` (:913-915).
- Os três grupos de filtros (cortina, cabeçalho e botões rápidos) se somam (`FiltroLista::acumular`, :747; commit b9866e0) e aparecem numa faixa "Filtros aplicados" (`FiltroLista::faixa`, commit 5fce6dc) — comportamento comum às listagens, ver módulo 11.
- **Colunas:** checkbox de seleção (para impressão), Destinatário, Prazo (dd/mm/aaaa), bolinha de prazo processual (verde `#4CAF50` = S, cinza `#5B5B5B` = N), Processo (`numero_processo`), Cliente (`cliente_vinculado`), Título (com selos), Entrega (dd/mm/aaaa hh:mm), Status (etiqueta na cor do status + selo de prazo). Popover com a observação.
  - Selos do título (:224-273): se é subtarefa → "Subtarefa de #<id do pai>" (vermelho). Senão, se o status não é `fim='S'` e tem subtarefas → "Subtarefas finalizadas" (cor do status final) quando todas as filhas estão em status `fim='S'` e a própria não está no status final; caso contrário "N subtarefas não finalizadas". (Há contagem errada para cancelamento, ver 9.)
  - Selo de prazo (RN-TAR-014).
- **Botões:** Cadastrar (`TarefaForm`), Filtros, Limpar filtros, Atualizar, "Prazos expirados (n)", "Prazo a expirar (n)", "Pendentes (n)", Kanban, Imprimir (`PrintTarefaList`). Ação de linha: Visualizar (`TarefaFormView`).
- **Botões rápidos com contadores** (RN-TAR-015/016).

### 3.2 `TarefaForm` — cadastro/edição (cortina 60%) (`TarefaForm.php`)
Aba "Tarefa":
| Campo | Componente | Regra |
|---|---|---|
| Id | texto, só leitura | |
| Prazo processual? | switch S/N | padrão S (:112) |
| Publicação | busca (mín. 2 car.) por `numero_unico_processo`; exibe `{numero_unico_processo} - {numero_arquivo} -{numero_publicacao}` | pré-preenchido por `param publicacao_id` |
| Processo | busca (mín. 2) por `numero_cnj_numero` ou `numero_outro` | **não** é pré-preenchido: `onAddSubtarefa` envia `processo_id` mas o form não lê (:115 só lê publicacao_id) |
| Cliente | lista de linhas (adicionar; sem remover nem clonar, :80-82) de pessoas do grupo Cliente, busca por `nome_busca` (mín. 2) | grava `tarefa_cliente` |
| Tarefa (título) | texto, máx. 255, **obrigatório** | |
| Destinatário | combo com busca de usuários `active='Y'`, **obrigatório** | |
| Prazo de validação | data dd/mm/aaaa | oculto se `tem_dtvalidacao`≠'S'; obrigatório se `tem_dtvalidacao`='S' e `dtvalidacao_obrigatoria`≠'N' (rótulo fica vermelho) (:190-203) |
| Prazo de entrega | data, **obrigatório** | pré-preenchido por `param prazo` (dd/mm/aaaa) |
| Observação | texto longo | |
Aba "Dados Cadastrais": criado em/por, atualizado em/por (só leitura).
Campos ocultos: `tarefa_principal_id` (pai, quando criando subtarefa), `retorno` (`Classe,key` para onde voltar).
Botões: Salvar, Limpar formulário, Voltar (`TarefaList`), Fechar.
Mensagens: validação do framework ("O campo Tarefa é obrigatório" etc.); "O prazo de entrega da tarefa não pode ser maior que o prazo de entrega da publicação."; toast "Registro salvo".
Depois de salvar: fecha a cortina, espera 1 s (`sleep(1)`, :281) e abre `retorno` (classe + key) ou `TarefaList`.

### 3.3 `TarefaFormView` — consulta da tarefa (cortina 60%) (`TarefaFormView.php`)
- Cabeçalho: Número do processo (+ "Ver processo"), Número do processo principal, Jornal, Data do tratamento da publicação, Data da disponibilização da publicação (+ "Ver publicação"). Campos da publicação ocultos se não houver publicação (:502-507); "Ver processo" oculto se não houver processo nem processo da publicação (:523-525).
- Título; Data da disponibilização; Disponibilizado por (= criador); Destinatário; Status (com selo de prazo) + botões **Alterar status**, **Arquivar**, **Desarquivar**; Prazo de validação; Prazo de entrega; Prazo processual (Sim/Não); Data de entrega; Observação.
- Abas: **Movimentações** (data desc; data, descrição, autor), **Horas trabalhadas** (botão "Adicionar horas"; início, fim, observação, usuário; ordem `data_fim desc`), **Subtarefas** (duas grades: a tarefa principal desta, e as subtarefas desta, cada uma com status colorido e "Visualizar"), **Comentários** (botão "Adicionar comentário"; texto quebrado a cada 100 caracteres, criado em, por; ordem desc), **Principal** (mostra `TarefaPrincipalFormView` da tarefa pai, ou "Essa não é uma subtarefa.").
- Ações de cabeçalho: **Excluir**, **Editar** (`TarefaForm::onEdit`), **Adicionar Subtarefa**, Fechar.
- Visibilidade dos botões: se status = cancelado → esconde Alterar status, Arquivar e Desarquivar (:175-179). Arquivar só aparece se `status.fim='S'` e não arquivada (:509-512). Desarquivar só aparece se arquivada e o usuário é destinatário ou criador (:514-517). **Atenção:** é só ocultação no navegador; os métodos `onArquivar`/`onDesarquivar` não validam nada no servidor.
- **Não há checagem de permissão para abrir a consulta**: qualquer usuário logado que saiba o id vê a tarefa (ver seção 10).

### 3.4 `TarefaPrincipalFormView` — resumo da tarefa pai (embutida, só leitura)
Mostra número do processo (processo da tarefa; senão processo da publicação; senão `numero_unico_processo`), dados da publicação, título, datas, destinatário, status com selo de prazo, prazo processual (`TarefaPrincipalFormView.php:24-60`).

### 3.5 `AlterarStatusTarefaModal` — janela 600px (`AlterarStatusTarefaModal.php`)
Combo "Status" (obrigatório, todos os status ordenados por `kanban`). Salvar → `Tarefa::alterarStatusTarefa` (RN-TAR-010) → se a tarefa tem publicação e **nenhuma** tarefa daquela publicação está fora de {final, cancelado}, pergunta "Deseja adicionar data de entrega na publicação?" (Sim → `publicacao.data_entrega = hoje`; Não → nada) (:82-91, :115-130). Depois recarrega a tela de origem (`onRefresh`) e reabre a consulta.

### 3.6 `TarefaComentarioForm` e `TarefaHorasTrabalhadasForm` — janelas
- Comentário: "Comentario" (texto, obrigatório). Salvar grava, toast "Registro salvo", reabre a consulta.
- Horas: Início (data-hora dd/mm/aaaa hh:mm, obrigatório), Fim (opcional), Observação. Sem validação de ordem nem de sobreposição.

### 3.7 `TarefaKanbanHeader` + `TarefaKanbanView` — kanban
- Cabeçalho de filtros (`TarefaKanbanHeader.php`): Data de disponibilização de/até, Prazo de validação de/até (oculto conforme configuração), Prazo de entrega de/até, Data de entrega de/até, Ver (Não arquivadas/Arquivadas), Destinatário (um só, mín. 3 letras). Padrão: não arquivadas + destinatário = eu. Botões Buscar, Limpar Filtros, ação de cabeçalho "Lista". Filtros guardados na sessão (`TarefaKanbanView_filters`).
- Quadro (`TarefaKanbanView.php:15-256`): uma coluna por `tarefa_status` (ordem `kanban asc`), cor de fundo = cor do status + alfa 2F. Cartões ordenados por `prazo_entrega asc`, ou `prazo_validacao, prazo_entrega` se validação habilitada e obrigatória (:35-39). 20 cartões por coluna + "carregar mais". Visibilidade igual à lista (não master → destinatário ou criador, :41-47).
- Cartão: título (com selos de subtarefa, mesma lógica da lista), corpo "Prazo de entrega: dd/mm/aaaa", linha, `numero_unico_processo` da publicação (se houver), observação (primeiros 300 caracteres). Borda na cor do status.
- Ações do cartão: Visualizar tarefa; Arquivar (só se status = status final **da configuração** e não arquivada — difere da consulta, que usa `fim='S'`); Desarquivar (só se arquivada; sem checar dono).
- **Arrastar e soltar** (`onUpdateItemDrop`, :339-394): chama `alterarStatusTarefa(stage_id)` com as mesmas regras do modal, a mesma pergunta sobre a data de entrega da publicação e recarrega o quadro. A ordem dentro da coluna **não é persistida** (o código que gravaria a ordem em `prazo_entrega` está comentado, :364-384). Se a regra recusar, mostra a mensagem de erro e o quadro é recarregado (o cartão volta).

### 3.8 `TarefaGanttFormView` — gantt (`TarefaGanttFormView.php`)
- Visão em dias, intervalo de 1 mês a partir do dia 1 do mês atual, com botões de visão e zoom (guardados na sessão), linhas = status (ordem `kanban`).
- Eventos = todas as tarefas com `data_disponibilizacao <= fim da janela` e `prazo_entrega >= início da janela` (:72-74), barra de `data_disponibilizacao` a `prazo_entrega`, cor do status, popover "Disponibilizado em / Destinado a / Validação em / Entrega em".
- **Não há dependências entre tarefas, nem arrastar, nem edição**: o form `TarefaGanttForm::onUpdateEvent` (que gravaria início/prazo ao arrastar) não está ligado. **Não há filtro de visibilidade nem de arquivado**: mostra as tarefas de todos os usuários (ver 10). Bugs no popover: "Validação em" lê `data_validacao` (campo inexistente → mostra a data/hora atual) e "Entrega em" mostra a `data_disponibilizacao` (:83-88).

### 3.9 `PrintTarefaList` — impressão PDF
Aberta por "Imprimir" na lista. Reaproveita os filtros da `TarefaList` (sessão `TarefaList_filter_data`/`_filters`), aplica a mesma visibilidade, sem limite de página, agrupa por destinatário (título `<h3>nome</h3>`), ordem `usuario_destinatario_id, prazo_entrega`. Se houver linhas marcadas na lista, imprime **somente as marcadas** e **descarta todos os outros filtros, inclusive a visibilidade** (`PrintTarefaList.php:501-505`). Cada item: "Prazo: dd/mm/aaaa", "Prazo processual: Sim/Não", "Processo: n" (se houver), "Status: nome", título, observação, linha. PDF A4 retrato via Dompdf com fonte DejaVu Sans e sem recursos remotos (commit 936a91d), gravado em `app/output/<uniqid>.pdf` e mostrado numa janela 80%×80%.

### 3.10 `TarefaConfiguracaoForm` (cortina, `key=1`)
Status inicial (combo restrito ao(s) status com o **menor** `kanban` > 0), Status final (restrito ao(s) status com o **maior** `kanban`), Status cancelado (restrito a `fim='S'`) — todos obrigatórios exceto cancelado na tela (mas NOT NULL no banco); switches "Habilitar prazo de validação" e "Prazo de validação obrigatório"; lista de "Usuários lideres de tarefas" (adicionar/remover/clonar linhas); "Atualizado em/por". Salvar: toast e `Navegacao::voltarParaLista('TarefaList')`. O JS que deveria esconder "obrigatório" quando a validação está desligada procura o rótulo "Data de validação obrigatória:" que não existe (o rótulo é "Prazo de validação obrigatório:"), então nunca esconde (:onSelectTemValidacao) — o servidor corrige forçando 'N'.

### 3.11 `TarefaStatusList` / `TarefaStatusForm`
Lista: filtros Nome (contém, sem acento) e Kanban (=), colunas Nome, Kanban, Cor (amostra), Inicial, Final (Sim/Não), ordem padrão `nome`; exportar CSV/XLS/PDF/XML; ação Editar. Form: Nome (obrig., 255), Kanban (obrig., 1..2000), Cor (obrig., seletor), Inicial (S/N, padrão N), Final (S/N, padrão N), auditoria. Sem validação de unicidade de nome/ordem.

### 3.12 Dashboards — ver seção 8.

### 3.13 Notificações
- **Sino** (`NotificationList`, tema `theme-builder`, `app/control/NotificationList.class.php:240-306`): ícone com a contagem de notificações `checked='N'`, `dt_message <= hoje 23:59:59` e `system_user_to_id = eu`, ordem `id desc`, todas (sem limite). Cada item: ícone, assunto, tempo decorrido ("3 days", "5 minutes" — em inglês, `getShortPastTime`). Clique → `SystemNotificationFormView::onView`. Rodapé "View all/Ver todas" → `SystemNotificationList`.
- **Atualização** (`TopoNotificacoes::onCarregar`, commit 7e0ab6c): o JS pede `engine.php?class=TopoNotificacoes&method=onCarregar&static=1` a cada 10 s, só com a aba visível; ao voltar para a aba pede na hora (com `fresco=1` para o APMail). Resposta JSON `{mensagens, mail, notificacoes}`, cada um `{html, assinatura: md5(html)}`; o navegador só redesenha a parte cuja assinatura mudou; a sessão PHP é liberada no início; uma parte que falha volta vazia sem derrubar as outras (testes `tests/apchat/TopoNotificacoesTest.php:30-56`). Liberado para qualquer usuário logado (`engine.php:96`).
- **Consulta** (`SystemNotificationFormView::onView`): mostra De (nome (id)), Assunto, Mensagem, Data, Lida; só se `system_user_to_id = eu`, senão "Permission denied". Botão com o rótulo da ação (se não lida) → `onExecuteAction`: marca `checked='Y'`, abre a `action_url` e atualiza o sino.
- **Lista** (`SystemNotificationList`): só as minhas, ordem `id desc`, filtros Assunto e Mensagem (LIKE), coluna ação (não lida → botão "executar"; lida → "Marcar como não lida" → `onUncheck`), coluna com remetente, data dd/mm/aaaa hh:mm, assunto e mensagem; lidas em cinza.

### 3.14 `PreferenciaSistemaForm`
Zoom da Tela (1..2000, obrigatório, padrão 100) e Menu Fixado (Sim=1/Não=0, obrigatório). `onEdit` carrega o registro do usuário logado. Salvar recarrega a página inteira (`location.reload()`).

### 3.15 Tutoriais (mortas)
`TutoriaisVideosList`: página com um iframe do YouTube fixo no código. `VideoCardList`: cards com o `tag_iframe` da tabela `video` (HTML bruto), filtro por nome.

---

## 4. Regras de negócio

### Tarefas (TAR)

**RN-TAR-001 — Criação é sempre manual.**
- **Regra:** não existe criação automática de tarefas (nem por publicação, prazo, atendimento, agendamento ou cron). Toda tarefa nasce em `TarefaForm::onSave`. Pontos de entrada: (a) "Cadastrar" na lista; (b) "Adicionar tarefa" na publicação (`PublicacaoFormView.php:410,419,848-859`), que passa `publicacao_id`, `prazo` = prazo da publicação (dd/mm/aaaa) e `retorno`; (c) "Adicionar tarefa" no andamento (`AndamentoFormView.php:249-258`), que passa `andamento_id` **que é ignorado** (tarefa não tem coluna `andamento_id`) — a tarefa fica sem vínculo; (d) "Adicionar Subtarefa" (RN-TAR-006). O único "automatismo" é a publicação pedir tarefa: a lista de publicações mostra "Adicionar tarefa" (cor `#FFCECE`) quando a publicação tem prazo e nenhuma tarefa (`PublicacaoHeaderList.php:243-258`) — ver módulo 04.
- **Fonte:** grep de `new Tarefa`/`store` em `app/` (só `TarefaForm.php:225-240`).

**RN-TAR-002 — Campos obrigatórios e defaults na criação.**
- Título, Destinatário e Prazo de entrega obrigatórios (`TarefaForm.php:84-86`); Prazo de validação obrigatório se `tem_dtvalidacao='S'` e `dtvalidacao_obrigatoria<>'N'` (:199-202). `tarefa_status_id = configuracao.status_inicial_id` (:238). `prazo_processual` padrão 'S' na tela. `arquivado` 'N' (default do banco). Destinatário só entre usuários ativos.

**RN-TAR-003 — (BUG) Editar uma tarefa reinicia o status e a disponibilização.**
- **Regra atual:** `onSave` sempre grava `tarefa_status_id = status_inicial_id` e `data_disponibilizacao = agora`, também na edição (`TarefaForm.php:236-238`). Editar uma tarefa "Concluída" a devolve ao status inicial sem movimentação nem notificação, mantendo `data_entrega` e `arquivado`.
- **Recomendação:** no novo sistema, status inicial e `data_disponibilizacao` só na criação; edição não muda status (status só por RN-TAR-010). Confirmar com o negócio (dúvida 12.2).

**RN-TAR-004 — (BUG) Hora da disponibilização gravada com o mês no lugar dos minutos.**
- `date('Y-m-d H:m:s')` (`TarefaForm.php:236`): `m` é o mês. Ex.: salva às 14:37:05 de 19/11 → grava `2026-11-19 14:11:05`. Recomendação: gravar o timestamp correto (`now()`).

**RN-TAR-005 — Prazo da tarefa não pode passar o prazo da publicação.**
- **Regra:** se `publicacao_id` preenchido e `publicacao.prazo < tarefa.prazo_entrega` → erro "O prazo de entrega da tarefa não pode ser maior que o prazo de entrega da publicação." (`TarefaForm.php:230-234`). Igual é permitido. Se a publicação não tem prazo (nulo), a comparação de string `'' < '2026-...'` é verdadeira → **bloqueia** qualquer tarefa em publicação sem prazo (comportamento PHP; tratar no novo sistema: só validar se a publicação tiver prazo — dúvida 12.4). Exemplo: publicação prazo 20/11/2026, tarefa 21/11/2026 → erro; 20/11/2026 → ok.

**RN-TAR-006 — Subtarefa.**
- **Regra:** "Adicionar Subtarefa" abre o form com `tarefa_principal_id` = pai, `publicacao_id` do pai, `prazo` = prazo do pai e retorno para a consulta do pai (`TarefaFormView.php:600-621`). Ao salvar uma tarefa **nova** com `tarefa_principal_id`: cria `tarefa_vinculo(tarefa_id=pai, subtarefa_id=nova)` e uma movimentação **no pai**: "Subtarefa #<id do vínculo> criada em dd/mm/aaaa hh:mm:ss" (`TarefaForm.php:242-255`). **Bug:** o número exibido é o id do vínculo, não da subtarefa; deveria ser `#<id da subtarefa>`. O processo do pai não é herdado (RN em 3.2). A regra RN-TAR-005 vale para a subtarefa (prazo ≤ prazo da publicação). Não há regra de prazo da subtarefa ≤ prazo do pai.

**RN-TAR-007 — Vínculo com publicação gera movimentação na publicação.**
- Ao salvar com `publicacao_id`: `APIPublicacaoController::adicionarMovimentacao(publicacao_id, "Tarefa criada.", tarefa_id, null)` → insere `publicacao_movimentacao` (`TarefaForm.php:269-271`, `APIPublicacaoController.php:408-415`). **Bug:** acontece também em toda edição (grava "Tarefa criada." de novo). Recomendação: só na criação. Ver módulo 04.

**RN-TAR-008 — Clientes da tarefa.** Lista de pessoas do grupo Cliente gravada em `tarefa_cliente` (`TarefaForm.php:260-264`, `storeItems` = substitui o conjunto). Na tela não há botão de remover linha (`disableRemoveButton`), então só dá para tirar um cliente esvaziando o campo.

**RN-TAR-009 — Configuração define três status especiais.** Inicial = um dos de menor ordem `kanban`; Final = um dos de maior ordem; Cancelado = um dos com `fim='S'` (`TarefaConfiguracaoForm.php` construtor, critérios). Recomendação: no novo sistema, validar no servidor (o combo só restringe a tela).

**RN-TAR-010 — Troca de status (`Tarefa::alterarStatusTarefa`, `app/model/Tarefa.php:780-867`).** Entrada: novo status. Na ordem:
1. Novo status inexistente → "Status inválido!".
2. Se a tarefa tem subtarefas e o novo status é o **final** e nem todas as subtarefas estão no status **final** (exatamente o `status_final_id`; cancelada não conta como finalizada) → "Não é possível alterar o status para <nome do final> até que todas as subtarefas sejam alteradas para <nome do final>." Ex.: 3 subtarefas, 2 concluídas e 1 cancelada → bloqueia.
3. Se `arquivado='S'` → "Não é possível alterar o status. Desarquive a tarefa e tente novamente."
4. Se o status **atual** é o cancelado → "Não é possível alterar o status de uma tarefa cancelada." (cancelamento é terminal).
5. Grava `tarefa_movimentacao`: "Status alterado de <atual> para <novo>." com `data_movimentacao = agora`.
6. Se novo = final → `data_entrega = agora`.
7. `tarefa_status_id = novo`; se `novo.fim='S'` → `arquivado='S'` (arquiva automaticamente).
8. Se novo = cancelado → `data_entrega = null`.
9. Salva e notifica o **criador** da tarefa (RN-NOT-001).
- Permite "mudar" para o mesmo status (gera movimentação e notificação). Permite voltar de final para outro status? Não, porque o final normalmente tem `fim='S'` e arquiva (passo 3 bloqueia até desarquivar). Ao sair do final para outro status (após desarquivar), `data_entrega` **não** é limpa.
- **Gambiarra:** os erros são capturados dentro do próprio model e mostrados com `TMessage` (não propagam) — quem chama continua executando (o modal ainda pergunta da publicação e fecha). No passo 2 o model ainda chama `TApplication::loadPage('TarefaKanbanHeader')` antes do erro (:807), mesmo vindo do modal. Recomendação: serviço de domínio que lança erro tipado; a UI decide.
- Não há validação de quem pode trocar status: qualquer usuário que abre a tarefa pode (ver 7).

**RN-TAR-011 — Fechar a publicação quando todas as tarefas terminam.** Após trocar o status (modal ou kanban), se a tarefa tem `publicacao_id` e `COUNT(tarefas da publicação com status NOT IN (final, cancelado)) = 0` → pergunta "Deseja adicionar data de entrega na publicação?"; Sim → `publicacao.data_entrega = hoje (date)` (`AlterarStatusTarefaModal.php:82-91,115-130`; `TarefaKanbanView.php:349-360,525-539`). Na publicação, existindo tarefa, o botão "Remover prazo" some; e se a (primeira) tarefa estiver no status final, some "Remover data de entrega" (`PublicacaoFormView.php:467-473`). Ver módulo 04.

**RN-TAR-012 — Arquivar/desarquivar.**
- Arquivar (consulta ou kanban): marca `arquivado='S'` na tarefa **e em todas as suas subtarefas diretas** (`TarefaFormView.php:628-652`, `TarefaKanbanView.php:258-282`). Disponível (na tela) só quando o status tem `fim='S'` (consulta) ou é o status final (kanban).
- Desarquivar: `arquivado='N'` só na própria tarefa (subtarefas continuam arquivadas). Na consulta só aparece para destinatário/criador; no kanban, para qualquer um.
- Arquivada: não muda status (RN-TAR-010 passo 3); some das listas padrão.

**RN-TAR-013 — Exclusão.**
- Só destinatário, criador ou master: senão "Você não tem permissão para excluir essa tarefa." (`TarefaFormView.php:558-561`).
- Bloqueada se existir qualquer movimentação, hora trabalhada, vínculo (como pai ou filha) ou movimentação de publicação ligada: "Essa tarefa já possui registros e não pode ser removida!" (:563-572). Comentários **não** bloqueiam, mas também não são apagados → a exclusão falha por FK (`fk_tarefa_comentario_1_1`) com erro do banco. Recomendação: incluir comentários na verificação ou apagá-los.
- Apaga `tarefa_cliente` e a tarefa (exclusão física). Confirmação "Deseja realmente excluir?".
- Consequência prática: tarefa criada de publicação nunca pode ser excluída (RN-TAR-007 grava movimentação de publicação); tarefa que já mudou de status também não.

**RN-TAR-014 — Alerta de prazo (selo).** Só para status com `fim='N'` (status com `fim` nulo **não** mostra selo): se `hoje <= prazo_entrega <= hoje+5 dias` → "Prazo a expirar" (laranja); se `prazo_entrega < hoje` → "Prazo expirado" (vermelho) (`TarefaList.php:291-304`, igual em `TarefaFormView.php:33-46`, `TarefaPrincipalFormView`, `PublicacaoFormView.php:621-634`). Ex. hoje 19/11/2026: prazo 24/11 → a expirar; 25/11 → nada; 18/11 → expirado. O prazo de validação não gera alerta.

**RN-TAR-015 — Contadores dos botões rápidos** (`TarefaList::getQuantidadePorStatus`, :1233-1262), calculados a cada carga se houver filtro de destinatário: universo = tarefas com `prazo_entrega` não nulo, `data_entrega` nula e destinatário ∈ destinatários filtrados. Pendentes = total do universo; Expirados = `prazo < hoje`; A expirar = `hoje <= prazo <= hoje+5`. **Divergência:** os contadores não excluem status `fim='S'` nem arquivadas, mas os filtros dos botões excluem status `fim='S'` (RN-TAR-016). Como cancelar zera `data_entrega`, **tarefas canceladas entram na contagem de pendentes/expirados**, mas não aparecem ao clicar. Recomendação: mesma consulta para contar e listar: `data_entrega IS NULL AND status.fim <> 'S' AND arquivado='N'` (dúvida 12.3).

**RN-TAR-016 — Botões rápidos "Prazos expirados", "Prazo a expirar", "Pendentes"** (:605-727): só agem se o contador > 0; substituem todos os filtros por: `id IN (tarefas com prazo não nulo, destinatário = <valor guardado na sessão 'id'>, data_entrega nula, status NOT IN (status com fim='S')` e o critério de data do botão). O valor de sessão `'id'` é o **array** de destinatários do último filtro (:1258) e é comparado com `=` (frágil). Removem o filtro de arquivado (mostram também arquivadas que satisfaçam). Recomendação: implementar como filtros combináveis, por destinatário selecionado.

**RN-TAR-017 — Selos de subtarefa.** Subtarefa → "Subtarefa de #<pai>". Pai não finalizado com filhas: conta filhas com `status.fim='S'` (lista) ou `= status_final_id` (kanban); "Subtarefas finalizadas" se todas; senão "N subtarefas não finalizadas", N = filhas fora do final. Bugs: na lista, o ajuste de cancelamento testa o status do **pai** em vez da filha (`TarefaList.php:255`); no kanban, filha cancelada decrementa as duas contagens, podendo gerar número negativo. Regra desejada (recomendação): finalizada = final; cancelada é ignorada no total.

**RN-TAR-018 — Ordem por prazo de validação.** Kanban ordena por `prazo_validacao, prazo_entrega` quando a validação está habilitada **e** obrigatória (`TarefaKanbanView.php:35-39`). Na lista existe código equivalente mas só ativado com `order = "usuario_destinatario_id, prazo_entrega"`, que nenhuma tela envia (:975-992) — inativo.

**RN-TAR-019 — Horas trabalhadas.** Lançamento livre por qualquer usuário (`criacao_user_id` = quem lança), início obrigatório, fim opcional, sem totais, sem edição nem exclusão pela tela. Sugestão para o novo sistema: mostrar total = Σ(fim − início) em horas:minutos das linhas com fim preenchido (não existe hoje; dúvida 12.5).

**RN-TAR-020 — Comentários.** Qualquer usuário que abre a tarefa comenta; não notifica ninguém; não editável.

**RN-TAR-021 — Lista de tarefas do processo** (`app/control/processos/TarefaSimpleList.php:166-167`): tarefas com `processo_id = X` ou cuja publicação tem `processo_id = X` (aba "Tarefa" do processo, ver módulo 04). Lista do cliente: view `cliente_tarefas` (2.10, ver módulo 01).

### Notificações (NOT)

**RN-NOT-001 — Notificação na troca de status** (`Tarefa.php:842-860`). Destinatário da notificação = **criador da tarefa** (sempre, mesmo que tenha sido ele mesmo a mudar; o destinatário da tarefa nunca é avisado). Ícone `fas fa-check`, ação "Ver tarefa" → `TarefaFormView&key=<id>`:
- novo = final → assunto "Tarefa finalizada", mensagem "A tarefa #<id> atingiu o status final."
- novo = cancelado → "Tarefa cancelada", "A tarefa #<id> atingiu o status de cancelamento."
- outro → "Movimentação de tarefa", "Tarefa #<id>. Status alterado de <A> para <B>."
- Decisão registrada: "notificações de Tarefas continuam exatamente como estão" e 9.010 antigas foram marcadas como lidas em produção (`docs/continuar-2026-11-10/RELATORIO-CONTINUIDADE.md:77-81`).
- Não há notificação ao criar/atribuir tarefa, ao comentar, nem por prazo vencendo.

**RN-NOT-002 — Outra origem: WhatsApp não entregue** (`app/service/MensagemEntregaService.php:148-162`): assunto "WhatsApp não entregue", ícone `fab fa-whatsapp`, ação "Ver agendamento". Regra de quem recebe e quando: ver módulo 08 (teste `tests/apchat/MensagemEntregaTest.php`).

**RN-NOT-003 — Registro genérico** (`SystemNotification::register`): `system_user_id` = usuário logado (nulo em cron), `dt_message` = agora (ou data futura informada → só aparece no sino a partir desse dia), `checked='N'`.

**RN-NOT-004 — Leitura.** Executar a ação marca lida (`checked='Y'`) e navega para `action_url`. Só o destinatário vê/marca/desmarca (checagem `system_user_to_id == userid` em `onView`, `onExecuteAction`, `onCheck`, `onUncheck`). Não há exclusão.

### Preferências (PRF)

**RN-PRF-001** — Em toda requisição de página com usuário logado, `index.php:24-50` busca a preferência do usuário; se não existir, cria com zoom 100 e menu_fixado 0. Aplica `body { zoom: <zoom>% }` e, se `menu_fixado = 1`, adiciona a classe `fixed` à barra lateral. Recomendação: no novo sistema guardar no perfil do usuário e aplicar no layout (CSS scale/zoom do app), criando o registro de forma idempotente (unique em `system_users_id`).

### Dashboards (DSH) — ver seção 8 para as fórmulas.

---

## 5. Fluxos de trabalho e máquinas de estado

### 5.1 Estado da tarefa
Status são cadastrados pelo cliente; o sistema só conhece três papéis (configuração) mais o atributo `fim`.
```mermaid
stateDiagram-v2
  [*] --> Inicial: criar (status_inicial_id)
  Inicial --> Intermediario: arrastar/alterar
  Intermediario --> Intermediario
  Intermediario --> Final: todas as subtarefas no Final
  Inicial --> Final
  Intermediario --> Cancelado
  Inicial --> Cancelado
  Final --> Arquivada: automático se fim='S'
  Cancelado --> Arquivada: automático se fim='S'
  Arquivada --> Final: desarquivar (volta ao status em que estava)
  Cancelado --> [*]: terminal (não muda mais)
```
Transições: qualquer status → qualquer status, exceto (a) a partir do cancelado; (b) tarefa arquivada; (c) para o final com subtarefas não finalizadas. Toda transição grava movimentação e notifica o criador. Efeitos: final → `data_entrega=agora`; cancelado → `data_entrega=null`; `fim='S'` → `arquivado='S'`; possível `publicacao.data_entrega=hoje` (RN-TAR-011).

### 5.2 Fluxo publicação → tarefa (contato com módulo 04)
Publicação recebida → usuário define prazo → lista mostra "Adicionar tarefa" → usuário cria tarefa (prazo pré-preenchido = prazo da publicação; não pode ultrapassar) → `publicacao_movimentacao` "Tarefa criada." → publicação fica "Em andamento" → tarefas concluídas/canceladas → pergunta para gravar `data_entrega` da publicação → publicação "Tarefa concluída".

### 5.3 Notificação
`SystemNotification::register` → sino (polling 10 s) → clique → `onView` → botão ação → `checked='Y'` + navega.

---

## 6. Integrações e processos automáticos
- **Nenhum cron, webhook ou API externa** neste módulo. Nenhum e-mail ou WhatsApp é disparado por tarefas.
- Polling do topo a cada 10 s (`TopoNotificacoes`, 3.13). No novo sistema: endpoint `GET /api/topo` (ou SSE/WebSocket) com ETag por parte.
- Arquivos gerados: PDF da impressão em `app/output/<uniqid>.pdf` (nunca apagado). Recomendação: gerar em memória e devolver como download.
- Embeds externos: iframe do YouTube fixo em `TutoriaisVideosList` (tela morta).

---

## 7. Permissões, visibilidade e multi-escritório
- **Acesso às telas:** controlado pelo cadastro de programas/grupos do framework (ver módulo 11); nenhuma tela deste módulo tem checagem própria de grupo.
- **Visibilidade de tarefas** (lista, kanban, impressão): master vê tudo; os demais veem as tarefas em que são destinatário **ou** criador. **Não** se aplica em: consulta (`TarefaFormView` por id), gantt, "carregar mais" do kanban (`onLoadMore` não aplica filtros nem visibilidade, `TarefaKanbanView.php:396-408`), impressão com itens marcados, embutidas de processo/cliente/publicação.
- **Ações por papel:** excluir = destinatário/criador/master (servidor). Desarquivar = destinatário/criador (só na tela da consulta). Alterar status, editar, comentar, lançar horas, arquivar, criar subtarefa = qualquer usuário que abre a tarefa (sem checagem). Recomendação para o novo sistema: aplicar a mesma regra de visibilidade em **todas** as leituras e exigir "pode ver" para comentar/horas e "destinatário, criador ou master" para editar, mudar status, arquivar e desarquivar (dúvida 12.1).
- **Multi-escritório:** tarefas **não** têm escritório/unidade; não há filtro por unidade. Dashboards filtram por unidade do usuário (seção 8).
- Notificações: estritamente por destinatário.

---

## 8. Relatórios, exportações e documentos gerados

### 8.1 Impressão de tarefas — ver 3.9 (PDF A4).
### 8.2 Exportação de status — CSV/XLS/PDF/XML da grade de status (`TarefaStatusList.php:221-224`).

### 8.3 `DashboardAgendamentoGeral` (`app/control/dashboard/DashboardAgendamentoGeral.php`)
Filtros: Mês (combo `TempoService::getMeses()`, valores '01'..'12'), Ano (combo `TempoService::getAnos()`, a partir do ano atual − 5, `TempoService.php:54-57`), Agenda (agendas cujo `escritorio.system_unit_id = unidade atual`), botão Buscar. Sem período padrão: sem filtros mostra **todo o histórico**. Mês e ano filtram as colunas texto `agendamento.mes_inicial` e `agendamento.ano_inicial` (`schema.sql:101-103`; derivadas da data inicial — ver módulo 02/12). Escopo de unidade aplicado a todos: agendamentos cuja agenda pertence a um escritório da unidade do usuário (`userunitid`), exceto "total bruto", que usa todas as unidades do usuário (`userunitids`).
| Indicador | Tipo | Fórmula | Filtros aplicados |
|---|---|---|---|
| agendamentos | número | `COUNT(agendamento.id)` | unidade, mês, ano, agenda |
| total bruto | número R$ (`R$ 1.234,56`, nulo → 0) | `SUM(agendamento_procedimento.valor_total)` | unidades (todas), mês, ano, agenda |
| Total Bruto por Agenda | barras verticais | `SUM(agendamento_procedimento.valor_total)` agrupado por `agenda.nome` (join agendamento→agenda), ordem por valor asc | unidade, mês, ano (**ignora o filtro de agenda**) |
| Total Bruto por Procedimento | pizza com % | `SUM(valor_total)` por `procedimento.nome` | unidade, mês, ano, agenda |
| Agendamento mês | linha | `COUNT(agendamento.id)` por `ano_mes_inicial` (legenda "Mmm/AAAA" via `TempoService::getMesAno`) | unidade, mês, ano, agenda |
| Total por convênio | rosca com % | `SUM(valor_total)` por `parceiro.nome` (join `agendamento_procedimento.parceiro_id`) | unidade, mês, ano, agenda |
Observações: não filtra por estado do agendamento (cancelados, faltas etc. entram — dúvida 12.6); procedimentos sem parceiro/agenda podem sumir dos gráficos agrupados (depende de join interno do BChart).

### 8.4 `DashboardAtendimentoGeral` (`app/control/dashboard/DashboardAtendimentoGeral.php`)
Mesmos filtros. Escopo de unidade: atendimentos cujo agendamento pertence a agenda de escritório da unidade (`:36-52`) — **atendimento sem agendamento nunca aparece**.
| Indicador | Fórmula | Filtros |
|---|---|---|
| atendimentos | `COUNT(atendimento.id)` | unidade, `atendimento.mes_inicial`, `ano_inicial`, agenda (via agendamento) (:232-245) |
| total bruto | `SUM(atendimento.valor_total)` | unidade, mês, ano, agenda (:247-260) |
| Total por agenda (barras) | `SUM(atendimento.valor_total)` por `agenda.nome` | unidade, mês, ano (ignora agenda) |
| Total por procedimento (pizza, título com erro "pocedimento") | `SUM(atendimento_procedimento.valor_total)` por `procedimento.nome` | unidade, mês, ano, agenda |
| Atendimento mês (linha) | `COUNT(atendimento.id)` por `ano_mes_inicial` | unidade, ano, agenda; **bug:** o filtro de mês usa o valor do **ano** em `mes_inicial` (:292-295) → escolher ano faz o gráfico ficar vazio |
| Total por convênio (rosca) | `SUM(atendimento_procedimento.valor_total)` por `parceiro.nome` | unidade, mês, ano, agenda |

### 8.5 `TarefaDashboard` (morto)
Pizza "soma de `tarefa_status_id`" por usuário (fórmula sem sentido) e barras `COUNT(tarefa.id)` por usuário e status, só tarefas com `data_entrega` nula. Não migrar; se o negócio quiser painel de tarefas, definir (dúvida 12.7).

---

## 9. Casos de borda e comportamentos não óbvios
1. Editar tarefa volta o status ao inicial e regrava "Tarefa criada." na publicação (RN-TAR-003/007).
2. Hora de disponibilização com mês no lugar dos minutos (RN-TAR-004).
3. Publicação sem prazo bloqueia a criação de tarefa vinculada (RN-TAR-005, comparação de string vazia).
4. Contadores incluem canceladas; filtros não (RN-TAR-015).
5. Coluna "Cliente" só mostra `tarefa_cliente` (bugs `resposavel_id` e tabela `processo_contrato` inexistente, `Tarefa.php:747-758`).
6. "Adicionar tarefa" no andamento não vincula o andamento (RN-TAR-001c).
7. Subtarefa não herda o processo do pai, embora o código tente enviar `processo_id` (`TarefaFormView.php:608`).
8. Movimentação "Subtarefa #N" usa o id do vínculo (RN-TAR-006).
9. Ordem dentro da coluna do kanban não é salva.
10. `onLoadMore` do kanban ignora filtros, visibilidade e ordenação por validação; e as ações do cartão usam `key = $stage->id` com `$stage` indefinido (`TarefaKanbanView.php:221,414`) — o framework sobrescreve a chave com o id do item ao clicar (detalhe Adianti).
11. Gantt mostra tudo de todos, com datas de popover erradas (3.8).
12. Impressão com itens marcados ignora visibilidade; impressão com filtro "Processo" ativo quebra com erro SQL, pois filtra `andamento_id`, coluna inexistente em `tarefa` (`PrintTarefaList.php:491`).
13. Exclusão de tarefa com comentários falha por FK.
14. Arquivar arquiva as subtarefas; desarquivar não as desarquiva.
15. Status com `fim` nulo: sem selo de prazo e não arquiva.
16. A pergunta sobre data de entrega da publicação aparece mesmo quando a troca de status falhou (erro engolido no model).
17. Mudar para o mesmo status gera movimentação e notificação.
18. Notificações: tempo decorrido em inglês; mensagens e assuntos renderizados como HTML.
19. Histórico git: commit 6e30db2 e 1a62ee7 (22/10/2026) passaram os filtros de texto da `TarefaList`/`PrintTarefaList`/`TarefaSimpleList` por `SqlSeguro`; commit 7828ebc (filtros sem acento); b9866e0/5fce6dc (filtros somados e faixa); 7e0ab6c (topo unificado); 02f9aac (limpeza Mad Builder, sino mantido). As tarefas não mudaram de regra desde a importação (ab73080, 05/11/2025).
20. Não existem testes automatizados de tarefas nem de dashboards em `tests/`; só `tests/apchat/TopoNotificacoesTest.php` (topo) e `MensagemEntregaTest.php` (aviso de WhatsApp).

---

## 10. Vulnerabilidades e riscos de segurança
| Severidade | Descrição | Arquivo:linha | Recomendação |
|---|---|---|---|
| **Crítica** | SQL injection nos dashboards: `mes`, `ano` e `agenda_id` do formulário são interpolados entre aspas em subconsultas (`... WHERE mes_inicial = '$filterVar'`). Combos não validam o valor enviado. | `DashboardAgendamentoGeral.php` (bloco de filtros após `getData`, ex. `agendamento_id in (SELECT id FROM agendamento WHERE mes_inicial = '$filterVar')`); `DashboardAtendimentoGeral.php:245,260,275-315` | Parâmetros vinculados; validar mês 01-12, ano numérico, agenda inteiro e pertencente à unidade. |
| Alta | IDOR: `TarefaFormView` abre qualquer tarefa por id, sem checar visibilidade; idem comentários, horas, troca de status, arquivar/desarquivar, editar (`TarefaForm::onEdit`) | `TarefaFormView.php:29`, `:628-670`; `AlterarStatusTarefaModal.php:78`; `TarefaForm.php:301-336` | Autorização no servidor em toda leitura/escrita (seção 7). |
| Alta | Vazamento de tarefas de todos os usuários no gantt e no "carregar mais" do kanban; impressão de itens marcados ignora visibilidade | `TarefaGanttFormView.php:72-74`; `TarefaKanbanView.php:396-408`; `PrintTarefaList.php:501-505` | Mesmo filtro de visibilidade em todas as consultas. |
| Média | XSS armazenado: título e observação da tarefa, nome do status, comentários e mensagens de notificação são renderizados como HTML sem escape (transformers concatenam `$value`, cards `{titulo}`, `{observacao}`, notificação `{$message}`) ; `cor` do status vai para `style=` | `TarefaList.php:229,293`; `TarefaKanbanView.php:138-208`; `PrintTarefaList.php:155-175`; `system_notification_view.html`; `SystemNotificationList.php` (coluna message); `MensagemEntregaService.php:159` | Escapar tudo; validar `cor` como `#RRGGBB`. |
| Média | Escalada de privilégio: "usuário master" (vê e exclui tudo) é editável por quem acessa a configuração; sem trilha específica | `TarefaConfiguracaoForm.php` onSave | Permissão própria para configurar masters; auditoria. |
| Média | HTML arbitrário (`tag_iframe`) renderizado sem sanitização em `VideoCardList` | `VideoCardList.php:48` | Se migrar, guardar só o id do vídeo e montar o iframe. |
| Baixa | PDFs de tarefas (com dados de clientes/processos) ficam em `app/output/` com nome `uniqid` previsível por tempo e nunca são apagados | `PrintTarefaList.php:238-276` | Gerar em memória, sem disco. |
| Baixa | Subconsultas montadas por concatenação (mitigado por `SqlSeguro`) | `TarefaList.php:1024-1043`, `PrintTarefaList.php:491-494` | Parâmetros vinculados. |
| Baixa | Polling a cada 10 s por aba (custo); a resposta inclui HTML de 3 partes | `TopoNotificacoes.class.php` | SSE/WebSocket ou polling com ETag/304. |

---

## 11. Performance e melhorias sugeridas
- **N+1 grave na lista e no kanban:** para cada linha, `TarefaConfiguracao::find(1)`, `TarefaStatus::where(fim='S')`, busca de vínculos e um `Tarefa::find` por subtarefa (`TarefaList.php:227-269`, `TarefaKanbanView.php:161-196`); `numero_processo` e `cliente_vinculado` fazem 2-4 consultas por linha (`Tarefa.php:741-778`). Recomendação: uma consulta com joins/agregados (`COUNT(*) FILTER (WHERE ...)` das subtarefas, cliente via `cliente_tarefas` ou `LEFT JOIN LATERAL`).
- `getQuantidadePorStatus` e os botões rápidos carregam todas as tarefas em memória para contar/filtrar por data em PHP (`TarefaList.php:618-631,1239-1251`). Fazer `COUNT` com `CASE` no SQL.
- Sino carrega **todas** as não lidas sem limite (`NotificationList.class.php:19-23`); `dt_message` é text (comparação lexical). Usar `timestamptz`, índice `(system_user_to_id, checked, dt_message)`, limite de 20 + contador.
- Índices ausentes em `tarefa`: criar `(usuario_destinatario_id, arquivado, prazo_entrega)`, `(criacao_user_id)`, `(tarefa_status_id)`, `(publicacao_id)`, `(processo_id)`; em `tarefa_vinculo (tarefa_id)`, `(subtarefa_id)`; `tarefa_movimentacao/comentario/horas (tarefa_id)`; unique `preferencia_sistema(system_users_id)`, unique `tarefa_usuario_master(usuario_master_id)`.
- `index.php` consulta a preferência em toda requisição de página: guardar em sessão/cookie.
- `TarefaConfiguracao::find(1)` espalhado em ~20 pontos: centralizar num serviço de configuração com cache.
- Regras de status e de selos duplicadas entre lista, kanban, consulta, publicação e impressão (com divergências): centralizar em `TarefaService` (estado, selo de prazo, resumo de subtarefas).
- UX: mostrar total de horas; permitir editar/excluir comentário e hora própria; persistir ordem no kanban; notificar o destinatário ao ser atribuído (a confirmar); mensagens de tempo em português.

---

## 12. Dúvidas abertas para o negócio

12.1 **Quem pode agir numa tarefa?** Contexto: hoje qualquer usuário que abre uma tarefa (por id) pode alterar status, editar, arquivar, comentar e lançar horas; só a exclusão é restrita (destinatário, criador ou master). Opções: (a) manter aberto; (b) restringir a destinatário/criador/master; (c) visualização ampla, ações restritas. Muda: as checagens do backend e o que a consulta mostra.

12.2 **Editar uma tarefa deve reiniciar o status?** Contexto: hoje toda edição volta o status ao inicial e regrava a data de disponibilização (RN-TAR-003), provavelmente um bug. Opções: (a) corrigir (edição não mexe em status); (b) manter como regra ("reabrir ao editar"). Muda: o fluxo de edição e o histórico.

12.3 **O que conta como "pendente" e "expirado"?** Contexto: os contadores incluem canceladas e arquivadas; os filtros excluem status finais (RN-TAR-015/016). Opções: (a) pendente = não concluída e não cancelada, não arquivada; (b) incluir arquivadas. Muda: as consultas dos contadores e filtros.

12.4 **Tarefa em publicação sem prazo:** hoje é bloqueada pela comparação de prazo (RN-TAR-005). Deve ser permitida (validar só quando houver prazo)? Muda: a validação do formulário.

12.5 **Horas trabalhadas:** devem ter total (por tarefa, por usuário), validação fim ≥ início, edição/exclusão, ou uso em faturamento? Hoje são só anotações. Muda: o modelo e as telas.

12.6 **Dashboards de agendamento/atendimento:** devem excluir agendamentos cancelados/faltas? Devem ter período padrão (mês atual)? O gráfico "por agenda" deve respeitar o filtro de agenda? Atendimentos sem agendamento devem entrar? Muda: as fórmulas da seção 8.

12.7 **Gantt e dashboard de tarefas:** o gantt hoje é só leitura, sem dependências e mostra tarefas de todos. Deve ter dependências entre tarefas, arrastar datas e respeitar a visibilidade? Deseja-se um painel de tarefas (por destinatário e status)? Muda: escopo das telas de planejamento.

12.8 **Notificações de tarefa:** hoje só o criador é avisado, mesmo quando ele mesmo muda o status, e o destinatário nunca é avisado (nem ao receber a tarefa). Decisão registrada de "manter como está" (`RELATORIO-CONTINUIDADE.md:79`). Confirmar para o novo sistema: manter idêntico, ou avisar o destinatário na atribuição e não avisar quem fez a ação? Muda: os gatilhos de notificação.

12.9 **Tarefa a partir de andamento:** deve guardar o vínculo com o andamento (hoje o parâmetro é perdido)? Muda: nova coluna `andamento_id` e telas do módulo 04.

12.10 **Tutoriais em vídeo:** as telas `TutoriaisVideosList`/`VideoCardList` e a tabela `video` estão fora do menu. Migrar (e onde exibir) ou descartar? Muda: escopo.

---

## 13. Inventário de arquivos analisados
- Controls (tarefas): `app/control/tarefas/AlterarStatusTarefaModal.php`, `PrintTarefaList.php`, `PublicacaoSeekWindow.php` (scan), `TarefaComentarioForm.php`, `TarefaDashboard.php`, `TarefaForm.php`, `TarefaFormView.php`, `TarefaGanttForm.php`, `TarefaGanttFormView.php`, `TarefaHorasTrabalhadasForm.php`, `TarefaKanbanHeader.php`, `TarefaKanbanView.php`, `TarefaList.php`, `TarefaPrincipalFormView.php`, `TarefaProcessoSeekWindow.php` (referências).
- Controls (config/diversos): `app/control/configuracoes/TarefaConfiguracaoForm.php`, `TarefaStatusForm.php`, `TarefaStatusList.php` (scan), `TutoriaisVideosList.php`, `VideoCardList.php` (scan); `app/control/pessoas/PreferenciaSistemaForm.php`; `app/control/communication/SystemNotificationFormView.php`, `SystemNotificationList.php`; `app/control/TopoNotificacoes.class.php`; `app/control/NotificationList.class.php`; `app/control/dashboard/DashboardAgendamentoGeral.php`, `DashboardAtendimentoGeral.php` (scan).
- Pontos de contato: `app/control/processos/AndamentoFormView.php:190-258`, `PublicacaoFormView.php:400-475,848-915`, `PublicacaoHeaderList.php:238-262`, `APIPublicacaoController.php:408-415`, `TarefaSimpleList.php:166-167`; `app/control/pessoas/ClienteTarefasSimpleList.php:196`; `app/service/MensagemEntregaService.php:148-162`; `app/service/TempoService.php`; `index.php:20-50`; `engine.php:80-100`.
- Models: `app/model/Tarefa.php`, `TarefaCliente.php`, `TarefaComentario.php`, `TarefaConfiguracao.php`, `TarefaHorasTrabalhadas.php`, `TarefaMovimentacao.php`, `TarefaStatus.php`, `TarefaUsuarioMaster.php`, `TarefaVinculo.php`, `ClienteTarefas.php`, `PreferenciaSistema.php`, `Video.php`, `app/model/communication/SystemNotification.php`, `app/model/admin/SystemUsers.php` (relações).
- Recursos: `app/resources/system_notification_view.html`; `menu.xml`.
- Banco: `docs/banco/curciol-schema.sql` (tabelas, view `cliente_tarefas`, FKs, índices), `docs/banco/curciol_communication-schema.sql` (`system_notification`).
- Testes: `tests/apchat/TopoNotificacoesTest.php`, `tests/apchat/MensagemEntregaTest.php` (referência). Não há testes de tarefas/dashboards.
- Docs: `docs/continuar-2026-11-10/RELATORIO-CONTINUIDADE.md`, `docs/superpowers/plans/2026-11-09-limpeza-madbuilder.md`.
- Git: `git log` dos arquivos do módulo; commits ab73080, 1a62ee7, 6e30db2, 7828ebc, b9866e0, 5fce6dc, 887ab00, 936a91d, 02f9aac, 7e0ab6c.
