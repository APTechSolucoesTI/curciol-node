# Revisão visual e paridade do Curciol Node

O padrão visual de referência é o documento `PADROES_SISTEMA.md` do APTicket, fornecido pelo operador. A imagem de Clientes complementa a seção de listagens. As regras do Curciol continuam definidas em `MUDANCAS-SISTEMA-NOVO.md` e nos relatórios de engenharia reversa.

## Ordem de execução

- [x] Piloto Pessoas → Clientes. Estabelecer o padrão compartilhado de tabela, conferir os filtros no servidor e validar o fluxo em desktop, tablet e celular.
- [x] Restaurar a ordem, a hierarquia e os ícones da navegação do Curciol PHP nas rotas equivalentes do Node. A referência é o `menu.xml` da revisão legada `f86301a`. O Node conserva os próprios links e programas de acesso, incluindo as entradas adicionais do APChat e o log de tarefas agendadas. A lista genérica de Pessoas e a segunda tela legada de grupos ficam sem atalho equivalente, pois o Node tem listas por papel e uma tela de grupos.
- [x] Padronizar os sete dashboards operacionais e financeiros. O período dos painéis de contas em aberto recorta por vencimento. Nos painéis de baixas, a base escolhida recorta os totais e as séries de compensados. O agrupamento legado por convênio tem equivalente por parceiro apenas em Agendamento. A ficha de atendimento do Node não possui parceiro por procedimento, conforme o modelo de atendimento e a retirada de convênios definida nas Mudanças.
- [x] Reformular os sete dashboards pelo objetivo de cada tela. Destacar volume operacional, saldo de caixa, vencimentos ou movimentos conforme o painel. Oferecer Todo o período nos painéis em que a data é filtrável e mostrar as cores cadastradas de agenda no ranking e no filtro. Usar a série diária no recorte mensal e a mensal no anual ou histórico de Agendamento e Atendimento.
- [ ] Aplicar a base visual ao shell, navegação, formulários, diálogos e estados de dados.
- [ ] Revisar e migrar, em sequência, Agenda e Atendimento, Processos e Publicações, Contratos, Financeiro e Levantamentos, Tarefas, Integrações, Administração e Portal.
- [ ] Consolidar a matriz por rota e fluxo, revisar as exceções e executar a suíte completa.

## Matriz inicial de conferência

| Módulo e fluxo | Referência | Evidência no Node | Classificação e próximo teste |
|---|---|---|---|
| Pessoas — consulta e ficha de cliente | Relatório 01, seção 3 | A rota de Pessoas consulta por escritório e papel. A ficha tem fluxos E2E de cadastro, contato e endereço. | Conferir busca, filtros, contagem, navegação e ficha no piloto. |
| Pessoas — filtro individual por coluna | Relatório 01, seção 3 (`ClienteList`), referência visual, seção 3, e contrato de listagem do Prompt Mestre | O cabeçalho emitia filtros, mas a rota de Clientes usava somente o formulário separado para montar a consulta. O piloto liga os funis de nome, CPF/CNPJ, telefone, e-mail e tipo aos filtros existentes da API. | Divergência confirmada na interface. Cobrir filtro e ordenação combinados, incluindo registro fora da primeira página. O código segue ordenável e os funis cobrem os cinco campos do relatório. |
| Pessoas — papéis e cadastro | Mudanças, seção 4.01, e relatório 01 | O Node tem cadastro por papel e ficha com abas próprias. | Validação de paridade pendente. Conferir múltiplos papéis, permissões e casos de borda. |
| Demais módulos e portal | Relatórios 02–11 e Mudanças | Menus e tabelas compartilhadas coexistem com grades específicas, calendário e outras visões de domínio. | Inventário detalhado e validação por fluxo pendentes. Preservar as visões e registrar evidências por lote. |

As ocorrências de acervo e dados históricos permanecem registradas em PEND-116. A auditoria visual e funcional usa dados fictícios e registra suas próprias divergências.

## Normalização das listagens operacionais

| Fluxo | Conferência e implementação |
|---|---|
| Agenda e Atendimento | Conferidos no PHP aberto no navegador. A listagem padrão usa 20 registros. Atendimento tem uma única tela de todos os registros e apresenta a cor do estado cadastrada em `estado_agenda`, conforme o transformador de `TodosAgendamentoList.php`. Os funis de Agenda, Especialidade e Estado aplicam os códigos selecionados antes da paginação. |
| Pessoas e cadastros gerais | Código, nome, documento, telefone, e-mail e tipo de pessoa têm funis próprios. Os catálogos oferecem filtros pelos campos que exibem. Cidades usam seleção múltipla de estados. |
| Processos | A ordem segue os campos do registro legado. A lista consulta os catálogos de tipo, área, assunto e status, e exibe clientes e partes contrárias. Os nomes dos clientes respeitam a visibilidade dos contratos vinculados. |
| Publicações e Requisições | Publicações mantêm a paginação por cursor na ordem padrão e aceitam ordenação explícita nos cabeçalhos. O filtro de etapa e o status da requisição exibem a cor cadastrada. As opções de etapa, jornal, tipo e status aceitam seleção múltipla. |
| Contratos | Área, assunto e status passam ao cabeçalho. Busca, filtros e ordenação entram também nos parâmetros de exportação. |
| Financeiro, Repasses e Tarefas | Os filtros migrados para os cabeçalhos atuam nas consultas do servidor. Na lista de tarefas, o seletor de arquivamento fica ao lado da busca, e Kanban e Gantt conservam os próprios controles. |
| Integrações e Administração | Templates, contatos e sincronização do APChat usam filtros nos cabeçalhos. As exportações reaproveitam os parâmetros da lista. Escritórios, usuários, grupos e logs também têm funis e ordenação por coluna. |
| Portal | Processos, agendamentos e documentos têm busca e filtros aplicados ao escopo do titular. Os catálogos do cliente são derivados de seus próprios registros. Os cards continuam disponíveis no celular. |
| Janelas | O componente compartilhado de cortina abre uma janela central com redimensionamento no desktop, minimizar, maximizar e restaurar. Minimizar mantém o formulário montado. |

A revisão das grades internas de fichas, dos ícones de ações secundárias e dos diálogos próprios de cadastro continua em PEND-117.

Nas listagens operacionais, a consulta começa com 20 registros por página. A busca, os filtros rápidos e os funis de coluna se combinam com a ordenação. A paginação mostra o intervalo e o total filtrado e se repete no rodapé a partir de 50 registros por página. O botão de limpeza conta as alterações feitas pelo usuário, restaura os filtros padrão da tela e preserva o tamanho escolhido para a página.

O navegador guarda a consulta por tela e as preferências por listagem durante a sessão autenticada na aba. A saída da conta elimina essas preferências. A busca e os atalhos ficam no cabeçalho com o ícone do menu. Na Agenda, o cabeçalho também inclui os filtros e a legenda. As tabelas largas têm rolagem horizontal sincronizada acima e abaixo. Atendimento usa a cor cadastrada da agenda na célula e nas opções do funil. Publicações calcula o total com os mesmos filtros usados na consulta paginada.

## Inventário inicial de grades

Os caminhos abaixo são relativos a `apps/web/src/features`. O inventário estático identifica pontos de adoção e não comprova equivalência dos fluxos.

| Área | Pontos de adoção | Conferência prioritária |
|---|---|---|
| Pessoas e cadastros | `pessoas/lista.tsx`, `cadastros-gerais/lista.tsx` | Preservar filtros por papel e as ações por perfil. |
| Agenda e Atendimento | `agenda/{pagina,configuracao,detalhe,divisao}.tsx`, `atendimento/{pagina,ficha}.tsx` | Distinguir listagens de agenda, tabelas internas de cálculo e sublistas de ficha. |
| Processos e publicações | `processos/comum.tsx` e consumidores | Identificar cada consumidor e seu contrato de paginação e ordenação. |
| Contratos | `contratos/{pagina,catalogos}.tsx` | Conferir permissões de emissão, ações e catálogos. |
| Financeiro, levantamentos e repasses | `financeiro/{lista,operacoes,visoes}.tsx`, `levantamentos/{parcerias,repasses,pagamento}.tsx` | Preservar totais, moeda, ações por estado e tabelas de conferência. |
| Tarefas | `tarefas/{lista,configuracao,notificacoes}.tsx` | Manter navegação entre lista e visões de trabalho. |
| Integrações | `apchat/{usuarios,templates,contatos}.tsx` | Preservar filtros existentes, visibilidade e os critérios das exportações. Inventariar os fluxos do APMail separadamente. |
| Administração | `acesso/lista-administracao.tsx`, `escritorios/lista.tsx` | Conferir ações administrativas e escopo entre escritórios. |
| Portal | `portal/tabelas.tsx` | Validar consulta e estados com a sessão própria do cliente. |
