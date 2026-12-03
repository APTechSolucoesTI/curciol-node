# Módulo: 02 — Agenda e agendamentos

> Fonte: `E:\Projetos\Curciol` (branch main = produção, commit cb1ef83). Toda afirmação cita a fonte como `caminho/arquivo.php:linha` ou `commit <hash>`.
> Esquema real do banco: `E:\Projetos\Curciol Node\docs\banco\curciol-schema.sql` (linhas citadas como `schema:NNN`).
> Nenhuma senha, token, chave ou dado pessoal real foi copiado. Onde o código tem uma chave fixa, só se diz que ela existe.

---

## 1. Visão geral

**Propósito.** Gerenciar as agendas dos profissionais (advogados/colaboradores) do escritório: grade de atendimento (dias da semana, horário, intervalo, duração do slot), agendamentos de clientes (com procedimentos e valores), compromissos internos (reunião, perícia, audiência, outros), bloqueios e exceções (períodos liberados fora do horário normal), agendas convidadas, histórico de estados, confirmação/cancelamento pelo cliente (link de e-mail e resposta de WhatsApp), lembretes agendados e o "financeiro do agendamento" (conta a receber com divisão de parceria de repasse).

**Atores.**
- Usuário interno (secretaria/atendimento): cria, edita, confirma, cancela agendamentos; cria compromissos, bloqueios, exceções.
- Profissional (pessoa do grupo `Grupo::PROFISSIONAL` vinculada a `system_users`): vê por padrão a própria agenda; inicia o atendimento.
- Grupo "Financeiro" e grupo "Financeiro do agendamento": únicos que veem a aba Financeiro e podem Gerar/Desfazer financeiro (`app/database/migrations/2026-10-29-agendamento-financeiro.sql:39-48`, `2026-10-30-grupo-financeiro-agendamento.sql:1-21`).
- Cliente (público, sem login): abre o link do e-mail para confirmar/cancelar (`AgendamentoView`, liberado em `app/service/AcessoPublicoService.php:13`) e responde a confirmação por WhatsApp (processado por cron).
- Sistema (cron): lê respostas de WhatsApp a cada 5 s e envia lembretes vencidos a cada minuto (ver módulo 08-whatsapp-apchat-templates).

**Menus** (`menu.xml`):
| Menu | Ação | Classe |
|---|---|---|
| Agendamentos > Agendamentos | agenda visual (calendário) | `AgendamentosFilterForm` (contém `AgendamentoCalendarFormView`) `menu.xml:6-9` |
| Agendamentos > Listagem | lista de agendamentos | `AgendaAgendamentoList` `menu.xml:10-13` |
| Agendamentos > Atendimento | lista de atendimentos | `TodosAgendamentoList` — ver módulo 03-atendimento-formularios |
| Dashboards > Agendamento | `DashboardAgendamentoGeral` — ver módulo 10-tarefas-dashboards `menu.xml:142-145` |
| Configurações > Agendas | `AgendaList` / `AgendaForm` `menu.xml:186-189` |
| Configurações > Tipos de compromisso | `TipoCompromissoList` / `TipoCompromissoForm` `menu.xml:194-197` |
| Configurações > Estados de agendamento | `EstadoAgendaHeaderList` / `EstadoAgendaForm` `menu.xml:206-209` |
| Configurações > Procedimentos | `ProcedimentosList` `menu.xml:252-255` |

Telas abertas a partir da agenda (sem menu): `AgendamentoFormBtn` (novo agendamento), `AgendamentoCalendarForm` (editar agendamento), `AgendamentoFormView` (detalhe/estado), `ModalBuscarHorariosDisponiveis` (modal de horários, em `app/control/pessoas/`), `CompromissoForm`, `BloqueioForm`, `AgendaExcecaoForm`, `AgendamentoFinanceiroForm`, `EnviarMensagemForm` (módulo 08), `MessageTimeLine`, `AgendamentoView` (pública), `CompromissoList`.

---

## 2. Entidades e dados

Convenções do legado: booleanos como `char(1)` — atenção, há **dois padrões**: `'T'/'F'` (agenda, agendamento.online/ativo) e `'S'/'N'` (estado_agenda, procedimento.ativo, agenda_profissional, quitado_ao_gerar). No novo sistema usar `boolean`, mas a migração de dados precisa converter os dois padrões. Auditoria campo a campo por `SystemChangeLogTrait` grava em `system_change_log` (banco `log`) — ver módulo 13.

### 2.1 `agenda` — classe `Agenda` (`app/model/Agenda.php`, `schema:17-38`)
| Campo | Tipo | Obrig. | Default | Significado |
|---|---|---|---|---|
| id | serial | sim | | |
| escritorio_id | int FK escritorio | sim | | unidade/escritório dono (`fk_agenda_1`) |
| profissional_id | int FK pessoa | sim | | profissional responsável/dono (`fk_agenda_2`) |
| nome | text | sim | | |
| horario_inicial | time | sim | 08:00 | início do expediente |
| horario_final | time | sim | 18:00 | fim do expediente |
| visualizacao_inicial | varchar(30) | sim | 'agendaWeek' | visão inicial (month/agendaWeek/agendaDay/listWeeky) — hoje ignorado: a agenda sempre abre na semana (`AgendamentoCalendarFormView.php:74`) |
| horario_inicio_intervalo / horario_fim_intervalo | time | não | | intervalo (almoço); ambos ou nenhum |
| duracao | int | sim | 30 (DB); tela sugere 60 (`AgendaForm.php:123`) | duração do slot em minutos |
| dias | text | sim | | dias que atende, CSV de `date('w')`: 0=domingo … 6=sábado, ex. `"1,2,3,4,5"`. Vazio = atende todos os dias |
| procedimento_id | int FK procedimento | não (tela: obrigatório `AgendaForm.php:77`) | | procedimento padrão sugerido ao escolher a agenda |
| cor | varchar(10) | não | | cor hex; sem cor usa a do profissional (`Agenda.php:782-791`); visual usa `#528bb7` se inválida (`AgendaVisual.php:15`) |
| aceita_agendamento_online | char(1) T/F | não | 'F' | mostra o campo "Tipo de atendimento" (Online/Presencial) |
| publica | char(1) T/F | não | 'F' | sem uso de regra encontrado no escopo |
| fl_permite_choque_horario | char(1) T/F | não (tela obrigatório) | **'T'** | se 'T', aceita agendamento sobre agendamento (nunca sobre bloqueio/compromisso) |
| data_criacao, criacao_user_id, data_modificacao, modificacao_user_id | | | | auditoria (FK system_users) |

Relacionamentos: 1:N agendamento, bloqueio, compromisso, agenda_excecao (ON DELETE CASCADE), agenda_profissional, convidado, convidado_compromisso.

### 2.2 `agenda_profissional` — `AgendaProfissional` (`schema:73-78`)
N:N agenda × pessoa (profissionais "relacionados", além do dono). Campos: `profissional_id` FK pessoa, `agenda_id` FK agenda, `fl_manipula_atendimento` char(1) S/N default 'N'. O vínculo define **quem enxerga a agenda** (seção 7). O indicador é consultado por `AtendimentoService.php:5-19` para permitir a manipulação da ficha, conforme a [regra de acesso à ficha no relatório 03](03-atendimento-formularios.md#4-regras-de-negócio).

### 2.3 `agendamento` — `Agendamento` (`app/model/Agendamento.php`, `schema:90-111`)
| Campo | Tipo | Obrig. | Default | Significado |
|---|---|---|---|---|
| id | serial | | | |
| cliente_id | FK pessoa | sim | | pessoa do grupo Cliente |
| estado_agenda_id | FK estado_agenda | sim | novo = 1 (Agendado) | estado atual |
| agenda_id | FK agenda | sim | | agenda principal |
| especialidade_id | FK especialidade | não | | especialidade do profissional |
| dt_inicial / dt_final | timestamp (sem fuso) | sim | | período; precisão usada = minuto |
| agendamento_original_id | int (sem FK) | não | | id do agendamento que gerou esta repetição |
| observacao | text | não | | |
| ativo | char(1) | não | 'T' | 'F' = desconsiderado em conflito e calendário; nenhum código do escopo grava 'F' |
| ano_inicial, mes_inicial, ano_mes_inicial, ano_final, mes_final, ano_mes_final | text | | | **calculados** em `onBeforeStore` a partir das datas (`Agendamento.php:718-728`): `Y`, `m`, `Ym` (ex. "2026","11","202611"). Usados por dashboards |
| online | char(1) T/F | | 'F' | atendimento online (sem link de reunião desde 04/11/2026) |
| parceria_levantamento_id | FK parceria_levantamento | não | | parceria de repasse do financeiro (`2026-10-29-agendamento-parceria.sql`) |

A coluna `link_atendimento_online` foi **removida** (`2026-11-04-sem-link-reuniao.sql:4`, commit f8dde3e): o sistema não gera nem envia link de reunião (Jitsi). Ficam a marca `online` e `agenda.aceita_agendamento_online`.

Relações 1:N: agendamento_procedimento, convidado, estado_agendamento, mensagem, mensagem_agendada (ON DELETE CASCADE), atendimento (`fk_atendimento_1`), conta (`conta.agendamento_id`), agendamento_financeiro (1:1 por índice único).

Hooks (`Agendamento.php:696-760`):
- `onBeforeStore`: se já existe, `SELECT ... FOR UPDATE` na linha (serializa edições concorrentes, commit fc3a0a1); guarda horário/estado anteriores; se o estado anterior era Cancelado(2) ou Não compareceu(3) e o novo é outro, chama `AgendaConflitoService::exigirPodeSairDeCancelado` (RN-AG-019); calcula os campos ano/mes.
- `onAfterStore`: auditoria do trait; se dt_inicial ou dt_final mudaram (comparação no minuto), cria linha em `estado_agendamento` com `evento='HORARIO'`, estado atual, usuário da sessão e observação `"Horário alterado de dd/mm/aaaa HH:MM às HH:MM para dd/mm/aaaa HH:MM às HH:MM"`.
- `validate()`: true se `exigirLivre` não lança (usado só no arrastar, desligado).
- `get_horario_texto`: `"30/10/2026 14:30 às 15:00"`; datas diferentes: `"30/10/2026 22:00 às 31/10/2026 01:00"` (`AgendaVisual.php:67-76`).

### 2.4 `agendamento_procedimento` — `AgendamentoProcedimento` (`schema:148-156`)
`agendamento_id` FK, `procedimento_id` FK (sim), `parceiro_id` FK parceiro (**NOT NULL**, preenchido automaticamente — RN-AG-030), `quantidade` double (sim), `valor` double, `valor_total` double (= valor × quantidade). Valores em double (recomenda-se `numeric(15,2)`).

### 2.5 `procedimento` — `Procedimento` (`schema:2908-2917`; IDPOLICY 'max')
`nome` text sim, `cor` varchar(10) sim, `ativo` char(1) S/N default 'S'. Só procedimentos `ativo='S'` aparecem no combo do agendamento (`AgendamentoCalendarForm.php:45-46`). Excluir procedimento com atendimentos é recusado: "Esse procedimento já possui atendimentos" (`ProcedimentosList.php:263`); a exclusão apaga os preços (`:267`).

### 2.6 `procedimento_preco` — `ProcedimentoPreco` (`schema:2919-2924`)
`procedimento_id` FK, `parceiro_id` FK parceiro (convênio), `valor` double sim. Preço padrão do agendamento = primeira linha `ORDER BY parceiro_id, id` (RN-AG-030). Filtro "convênio" na lista de procedimentos (`ProcedimentosList.php:632`).

### 2.7 `estado_agenda` — `EstadoAgenda` (`schema:1828-1836`)
Cadastro dos estados (tela `EstadoAgendaHeaderList/Form`; nome, cor, estado_inicial, estado_final obrigatórios `EstadoAgendaForm.php:39-42`). Ids fixos no código (`EstadoAgenda.php:11-17`):
| id | constante | nome (rótulo usual) |
|---|---|---|
| 1 | AGENDADO | Agendado |
| 2 | CANCELADO | Cancelado |
| 3 | NAO_COMPARECEU | Não compareceu |
| 4 | ATENDIDO | Atendido |
| 5 | EM_ATENDIMENTO | Em atendimento |
| 6 | CONFIRMADO | Confirmado |
| 7 | AGUARDANDO_VALIDACAO_ESCRITORIO | Aguardando validação do escritório |
Flags `estado_inicial`/`estado_final` (S/N) controlam quais botões aparecem (seção 3.5). Os valores das flags estão nos dados, não no código — conferir na migração. No novo sistema os ids 1–7 devem ser **semente fixa** (o código depende deles).

### 2.8 `estado_agendamento` — `EstadoAgendamento` (histórico; `schema:1848-1856`)
`agendamento_id` FK, `estado_agenda_id` FK (sim), `system_users_id` FK (nulo = "Automático", resposta do cliente), `atribuido_em` timestamp sim, `observacao` text (migração `2026-11-04-estado-agendamento-observacao.sql`), `evento` varchar(30): vazio = mudança feita pela equipe; ou `CONFIRMACAO_CANCELADA`, `HORARIO`, `CONFIRMADO_WHATSAPP`, `CANCELADO_WHATSAPP`, `CONFIRMADO_EMAIL`, `CANCELADO_EMAIL`, `LEMBRETE_AGENDADO`, `LEMBRETE_ENVIADO`, `LEMBRETE_FALHOU`, `LEMBRETE_CANCELADO` (`EstadoAgendamento.php:8-23`). Rótulos dos lembretes: "Lembrete agendado/enviado/não enviado/cancelado".

### 2.9 `tipo_compromisso` — `TipoCompromisso` (`schema:3810-3817`)
Só `nome`. Ids fixos: 1 Reunião, 2 Perícia, 3 Audiência, 4 Outros (`TipoCompromisso.php:12-15`). **Nenhum tipo tem regra própria: todos os compromissos bloqueiam a agenda igualmente** (RN-AG-008).

### 2.10 `compromisso` — `Compromisso` (`schema:1147-1158`)
`agenda_id` FK sim, `tipo_compromisso_id` FK sim, `dt_inicio`, `dt_final` timestamp sim, `observacao`, auditoria.

### 2.11 `convidado` (agenda convidada de agendamento) e `convidado_compromisso` (agenda convidada de compromisso) (`schema:1558-1575`)
`convidado`: `agendamento_id` FK, `agenda_id` FK. `convidado_compromisso`: `compromisso_id` FK, `agenda_id` FK. Uma agenda convidada fica ocupada no horário do agendamento/compromisso como se fosse a principal.

### 2.12 `bloqueio` — `Bloqueio` (`schema:790-801`)
`agenda_id` FK sim, `dt_inicio`, `dt_final` sim, `observacao`, `horario_bloqueio_original` int (sem uso encontrado), auditoria. O método `Bloqueio::validate()` (`Bloqueio.php:114-177`) é **código morto** (não é chamado) com regra antiga (encostar contava como conflito).

### 2.13 `agenda_excecao` — `AgendaExcecao` (`schema:40-51`, migração `2026-11-05-agenda-excecao.sql`)
Período liberado: `agenda_id` FK ON DELETE CASCADE, `dt_inicio`, `dt_final` NOT NULL, `observacao` text **NOT NULL**, CHECK `dt_final > dt_inicio`, índice `(agenda_id, dt_inicio, dt_final)`. Substituiu a antiga tela "Agendamento de Exceção" (`AgendamentoExcecao`): o programa foi renomeado para `AgendaExcecaoForm` / "Exceção da agenda".

### 2.14 `agendamento_financeiro` — `AgendamentoFinanceiro` (`schema:113-124`)
Um por agendamento (índice único `uk_agendamento_financeiro_agendamento`). `agendamento_id` FK, `conta_receber_id` FK conta, `lancamento_id` FK lancamento (a parcela única), `parceria_levantamento_id` FK, `valor` numeric(15,2), `conta_caixa_id` FK, `quitado_ao_gerar` S/N default 'N', `data_criacao` default now(), `criacao_user_id`. Também existe `conta.agendamento_id` (FK, índice parcial) marcando contas originadas do agendamento.

### 2.15 Tabelas de outros módulos tocadas
`atendimento` / `atendimento_procedimento` (módulo 03), `mensagem`, `mensagem_agendada`, `template_escritorio` (módulo 08), `conta`, `lancamento`, `lancamento_profissional`, `conta_profissional`, `extrato`, `repasse_colaborador`, `parceria_levantamento` (módulos 06/07), `system_preference` (chave `agendamento_token_legado_ate`).

**Índices ausentes:** não há índice em `agendamento(agenda_id, dt_inicial, dt_final)`, `bloqueio(agenda_id, ...)`, `compromisso(agenda_id, ...)`, `convidado(agenda_id)`, `estado_agendamento(agendamento_id)` — só FKs (grep em `curciol-schema.sql`, índices só para agenda_excecao e mensagem_agendada).

---

## 3. Telas e funcionalidades

### 3.1 Agenda visual — `AgendamentosFilterForm` + `AgendamentoCalendarFormView`
**Cabeçalho** (`AgendamentosFilterForm.php:127-147`): "Visualizar como listagem" (abre `AgendaAgendamentoList` pelo menu); dropdown "Adicionar" com Compromisso, Bloqueio, Exceção; "Cliente" (cadastro rápido, `ClienteForm` com `fechar_ao_salvar=1`); "Novo agendamento" (`AgendamentoFormBtn`); "Limpar filtros"; "Atualizar" (refetch).

**Filtros** (uma linha; guardados na sessão `agendamentos_filter_data` e `agendamentos_filter_agenda_id`):
- Clientes: multisseleção com busca remota (mín. 3 letras, `unaccent(nome) ILIKE`, só grupo Cliente, até 50) (`:250-264`).
- Agendas: multisseleção com cor, só agendas da unidade logada em que o usuário é profissional relacionado (agenda_profissional) ou dono (`:52-57`).
- Período (data início/fim, calendário abre só pelo ícone). Padrão hoje–hoje = **não filtra** (`:235-240`).
- Legenda recolhível (estado na `localStorage` `curciol_agenda_legenda`).
- Ao abrir pelo menu (`method=onShow`): filtros zerados e, se o usuário é pessoa do grupo Profissional com agenda, a primeira agenda dele marcada (`:210-222`).

**Calendário** (FullCalendar 5): visões Dia, Semana (padrão, domingo a sábado, `firstDay=0`), "Mês" (5 semanas a partir da semana atual), "Agenda" (lista de 1 semana a partir de hoje) (`AgendamentoCalendarFormView.php:27-58`). Faixa horária: padrão 08:00–23:00; com agendas filtradas, do menor horário inicial ao maior final entre elas; slot = 30 min com várias agendas, ou `min(30, max(5, duracao))` com uma (`:62-95`). O script cresce a faixa até caber eventos fora do horário (`AgendaVisual.php:502-522`). Período filtrado: abre em Dia (1 dia), Semana (≤7) ou Mês (`:525-535`). **Arrastar para remarcar não existe** (decisão em `docs/agenda/PROMPT-melhorias-agenda.md:7`; `onUpdateEvent` lança exceção incondicional, `AgendamentoCalendarForm.php:771`). Clicar em espaço vazio não abre nada (não há dateClick).

**Eventos carregados (`getEvents`, `:114-477`)** para o intervalo pedido (`dt_inicial <= fim 23:59:59 AND dt_final >= início 00:00:00`):
1. Para cada agenda filtrada: fundo "Não atende" em dias fora de `dias` (do horario_inicial ao final) e fundo "Intervalo" (camada 4) nos dias que atende. Sem agenda filtrada não há fundos.
2. Bloqueios (das agendas filtradas; sem filtro: todos, viram só um ícone de cadeado no topo do dia com resumo — `AgendaVisual::bloqueioNoTopo`).
3. Exceções (só com agenda filtrada).
4. Compromissos da agenda; compromissos em que a agenda é convidada ("Compromisso convidado").
5. Agendamentos em que a agenda é convidada ("Convidado por {profissional}").
6. Agendamentos: `ativo='T'`, da unidade logada, das agendas/clientes/período filtrados.
Cartão do agendamento: bolinha na cor do estado, nome do cliente, selo "Online" se `online='T'`, 2ª linha "procedimentos · estado"; resumo ao passar o mouse com Horário, Atendimento (Online/Presencial), Profissional, Cliente, Procedimentos. Agendamento ainda não terminado com cliente de **cadastro incompleto** (RN-AG-040): borda vermelha (não em cancelado) e "Cadastro Incompleto" no topo do resumo.
Clique: exceção → `AgendaExcecaoForm::onEdit`; bloqueio → `BloqueioForm::onEdit`; compromisso → `CompromissoForm::onEdit`; agendamento → `AgendamentoFormView` (`:495-522`).

**Visual (`AgendaVisual`)**: cores derivadas da cor da agenda (fundo = 85% branco, texto = 60% preto, listras 65%, borda 45%; `AgendaVisual.php:11-27`). Agendamento: fundo claro; compromisso: fundo branco borda tracejada; bloqueio: listrado; exceção: verde pontilhado; intervalo/não atende: hachurado cinza. Camadas na mesma agenda: agendamento 1 < compromisso 2 < bloqueio 3 < intervalo 4 < exceção 5; o trecho coberto por camada maior é **recortado** do bloco de baixo (pode virar 0, 1 ou 2 pedaços); exceção só recorta bloqueio e, dentro dela, bloqueio e intervalo não cobrem nada (`:160-226`). Bloqueio/compromisso "dia inteiro" (vários dias ou ≥ 8 h) vira um bloco por dia na grade e uma barra contínua no mês/lista (`:146-271`). Agendas diferentes nunca se cobrem: cartões lado a lado (`slotEventOverlap=false`).

### 3.2 Novo agendamento — `AgendamentoFormBtn` (cortina lateral 70%)
Abas: "Informações gerais", "Repetições", "Convidados".
Campos: Código (só leitura); **Agenda*** (combo com busca, agendas da unidade logada — sem filtro de acesso, diferente da edição); Profissional (só leitura, preenchido); Especialidade (especialidades do profissional da agenda, `PessoaEspecialidade`); **Cliente*** (busca ≥3 letras, grupo Cliente); botão "Horários disponíveis" (desabilitado até escolher a agenda) que abre o modal (3.4); "Horário" (texto "dd/mm/aaaa - HH:MM até HH:MM", só leitura) e botão lixeira que limpa; `dt_inicial`/`dt_final` escondidos (só o modal preenche); Tipo de atendimento Online/Presencial (padrão Presencial; a linha só aparece se a agenda aceita online); Procedimentos (lista: Procedimento*, Valor, Quantidade*, Valor total só leitura; botão clonar linha); Parceria de repasse + tabela "Divisão por colaborador" (3.7); Observação.
Ao escolher a agenda (`onChange`, `:347-401`): preenche profissional, recarrega especialidades, mostra/esconde online, recarrega parcerias do colaborador da agenda, **sugere o procedimento padrão da agenda com quantidade 1,00**, guarda `agenda_id` na sessão e habilita o botão de horários.
Ao escolher procedimento: quantidade 1, valor = preço padrão (RN-AG-030), total = valor. Ao sair de valor/quantidade: total = valor × quantidade, formatado `1.234,56`.
Trocar agenda convidada com horário já escolhido: aviso "Verifique o horario do agendamento novamente." e limpa o horário (`:461-475`).
Aba Repetições: Habilitar (Sim/Não, padrão Não), Tipo de repetição (opções carregadas pelo modal ao escolher o horário), Repetir até (data) **ou** Quantidade (1–2000); preencher um apaga o outro. Aviso fixo "Informe uma data ou uma quantidade".
Salvar: RN-AG-001…, RN-AG-012 (repetições), estado inicial Agendado e linha de histórico. Mensagem "Registro salvo", fecha a cortina e recarrega o calendário.

### 3.3 Editar agendamento — `AgendamentoCalendarForm` (botão "Editar" do detalhe)
Campos como em 3.2, mas com `dt_inicial`/`dt_final` editáveis (máscara `dd/mm/aaaa hh:ii`, Fim obrigatório), sem aba Convidados; a aba Repetições fica escondida ao editar (`:237-240`). Combo de agenda filtrado pela unidade **e** pelo acesso (profissional relacionado ou dono, `:48-56`). Trocar a agenda ao editar **não** limpa os procedimentos (`:347-352`). Com financeiro gerado, agenda e parceria ficam só leitura com aviso "Financeiro gerado (conta a receber nº N): para trocar a agenda ou a parceria, desfaça o financeiro antes (aba Financeiro do agendamento)." (`AgendamentoParceriaCampo.php:487-494`). Ao salvar, se mudou agenda ou parceria e o usuário pode gerar financeiro, abre o detalhe na aba Financeiro (`:561-566`). Botão Excluir (pergunta "Deseja realmente excluir?") — RN-AG-026.

### 3.4 Modal de horários — `ModalBuscarHorariosDisponiveis` (`app/control/pessoas/ModalBuscarHorariosDisponiveis.php`)
Passo 1: lista até **30 dias** (a partir de hoje, tentando até 400 dias) que tenham pelo menos um horário livre para a agenda e as convidadas marcadas (`:59-67`), rótulo "Segunda-Feira - 23/11/2026". Passo 2: ao clicar no dia, lista os horários (botões de marcar, vários). "Avançar": exige pelo menos um ("Selecione um horário!") e que sejam **sequenciais** (cada um = anterior + duração; senão "Selecione apenas horários sequênciais!"); devolve `dt_inicial = dia + primeiro`, `dt_final = dia + último + duração` (passa da meia-noite corretamente — teste `ModalHorarioExcecaoTest`), o texto do campo Horário, e carrega as opções de repetição (`:166-239`). "Voltar" reabre o passo 1. Algoritmo dos horários: RN-AG-010.

### 3.5 Detalhe do agendamento — `AgendamentoFormView` (cortina 85%)
Cabeçalho: "Visualizar cliente" (abre `ClienteForm`), "Editar" (`AgendamentoCalendarForm`), "Fechar".
Aba **Atendimento**: Agenda, Cliente (+telefone), Estado (etiqueta na cor), Data início/fim, Profissional, Especialidade, Online Sim/Não, Observação. Botões "Enviar WhatsApp" e "Enviar e-mail" (`EnviarMensagemForm`, módulo 08): desabilitados se o estado não é Agendado nem Confirmado (`MensagemService::categoriaDoEnvio`: Agendado → template de Confirmação; Confirmado → Lembrete; outro → nada) ou se o cliente não autorizou mensagens (LGPD; aviso "O cliente não autorizou receber mensagens.") (`:131-151`). Linha da confirmação (e-mail ou WhatsApp, RN-AG-052), linhas de lembretes (pendente com "Cancelar lembrete", enviado, falhou com motivo) e enviados na hora.
Separador "Ajustar estado do agendamento" com botões: Cancelar, Confirmar, Cancelar confirmação, Não compareceu, Iniciar Atendimento, Acessar atendimento, Validar agendamento. Visibilidade (`:346-396`):
| Condição (em ordem) | Botões visíveis |
|---|---|
| estado com `estado_final='S'` | nenhum de estado; "Acessar atendimento" só se Atendido |
| `estado_inicial='S'` | Cancelar, Confirmar |
| Confirmado | Cancelar confirmação, Não compareceu, Iniciar |
| Em atendimento | Acessar atendimento |
| Aguardando validação | Cancelar, Validar |
| outros | Cancelar, Confirmar |
Confirmado com cadastro incompleto: Iniciar fica esmaecido e aparece "Cadastro incompleto: a, b e c" + botão "Completar cadastro".
Aba **Procedimentos**: grade Procedimento, Convênio (parceiro), Quantidade, Valor, Total, com totais.
Aba **Financeiro** (só quem tem permissão `AgendamentoFinanceiroForm`): parceria e divisão, valor (da ficha ou soma dos procedimentos), botão "Gerar financeiro" ou dados da conta (nº, valor, "Recebida"/"Em aberto"), "Ver conta a receber" (se tem `ContaFormView`) e "Desfazer financeiro".
Aba **Histórico**: cor, Estado (com rótulos especiais "Confirmação cancelada (voltou para Agendado)" e rótulos de lembrete), Usuário ("Automático" se vazio), Data `dd/mm/aaaa HH:MM`, Observação; ordem `atribuido_em desc`.

### 3.6 Compromisso — `CompromissoForm`; Bloqueio — `BloqueioForm`; Exceção — `AgendaExcecaoForm`
- **Novo**: campo "agendas" multisseleção (mesmo componente do filtro, `AgendaSelecaoMultipla`); um registro por agenda marcada; nenhuma marcada → "Marque pelo menos uma agenda."; sucesso "N compromissos salvos, um em cada agenda marcada" ou "Registro salvo" (`AgendaSelecaoMultipla.php:113-127`). **Editar**: combo agenda única.
- Compromisso: tipo, período, observação, agendas convidadas (`convidado_compromisso`), repetições (mesmos tipos do agendamento). Excluir apaga os convidados e o compromisso (`CompromissoForm.php:394-417`).
- Bloqueio: período, observação, repetições; excluir sem confirmação de regra (`BloqueioForm.php:385-406`).
- Exceção: agendas, período, observação (obrigatória); ao editar **só a observação muda** (`AgendaExcecaoForm.php:119-124`); "Remover exceção" (RN-AG-024).

### 3.7 Financeiro do agendamento — `AgendamentoFinanceiroForm` (janela) e `AgendamentoParceriaCampo`
Janela "Gerar financeiro": Valor (padrão = soma dos procedimentos), Parceria (só se o agendamento não tem), Conta-caixa, Forma de pagamento, Categoria (padrão "Recebimentos de agendamentos"), Documento (padrão "Atendimento"), Vencimento, "Valor já quitado?" com N "Não, ainda a quitar" / S "Sim, já quitado" / C "Sim, já quitado e compensado" (`AgendamentoFinanceiroForm.php:88-110`). Regras RN-AG-060…067. Na tela do agendamento, a tabela de divisão é recalculada no navegador a cada 700 ms (`AgendamentoParceriaCampo.php:496-536`): "Escolha a parceria de repasse para ver quanto fica com cada colaborador." / "A parceria não tem participantes com percentual." / colunas Colaborador, Porcentagem, Valor e total "Total dos procedimentos".

### 3.8 Listagem — `AgendaAgendamentoList`
Colunas: cor do estado (bolinha com nome no hover), Data, Início, Fim, Cliente, Especialidade, Online, Estado (`:151-158`). Sempre restrita à unidade logada **e** às agendas em que o usuário é relacionado ou dono (`:146`, `:240-242`). Filtros (cortina + topo, somados; badge com a contagem): cliente, profissional (agendas do profissional), especialidade, agenda, estado, data inicial ≥, data final (filtra `dt_inicial <=` fim do dia), online; no topo: data de/até (`dt_inicial` no dia), hora início (`CAST(dt_inicial AS TIME) >=`), hora fim (`CAST(dt_final AS TIME) <=`), cliente por nome (`unaccent ILIKE`) (`:608-727`). Botões Dia (hoje), Semana (domingo a sábado da semana atual), Mês (1º ao último dia) que só trocam o período e somam com a agenda do profissional logado (`:436-476`). Ao abrir: filtros zerados e agenda do profissional logado (`:822-850`). "Novo agendamento" (origin=list). Exportação PDF (`onExportPdf`). Ver `AgendamentoListasFiltrosTest`.

### 3.9 Configurações
- `AgendaList`/`AgendaForm`: colunas Nome, Escritório, Início, Fim, Duração (min), Cor; filtros escritório, nome (sem acento), duração, dias. Form: Nome*, Profissional*, Clínica/escritório* (padrão = id da unidade logada — ver bug B-10), Atendimento em* (dias, checkboxes Seg…Dom → CSV), Horário inicial* (08:00), final* (18:00), intervalo início/fim, Duração* (60), Visualização inicial*, Procedimento padrão*, Cor, Aceita online (Não), Pública (Não), Permite choque* , e a grade de profissionais relacionados (com "manipula atendimento" S/N). Validações: intervalo com só um lado → "Para preencher um horário de intervalo, é necessário preencher inicio e fim"; início ≥ fim → "O inicio do Intervalo deve ser menor que o fim dele" (`AgendaForm.php:455-467`). **Não valida** horário inicial < final nem que o intervalo esteja dentro do expediente.
- `EstadoAgendaHeaderList/Form`: nome, cor, estado inicial, estado final; filtro nome.
- `TipoCompromissoList/Form`: nome; filtro nome; exportações.
- `ProcedimentosList`: nome, ativo; filtros nome, convênio, ativo; preços por parceiro; excluir recusado se há atendimentos.

### 3.10 Página pública — `AgendamentoView`
Rotas `.htaccess:136-140`: `confirmar-agendamento-{id}-{token}` e `cancelar-agendamento-{id}-{token}`. Sem token: "Token não informado"; token inválido ou de outro id: "Token inválido". Abrir mostra o detalhe (código, situação, cliente, data, profissional, observação, especialidade, escritório com endereço, e-mail e telefone) e **um botão** ("Confirmar agendamento"/"Cancelar agendamento"); só o clique (`respondeu=1`) muda o estado, porque antivírus de e-mail abrem os links sozinhos (`AgendamentoService.php:121-125`). A página de detalhe isolada foi excluída em 09/11/2026 (`AgendamentoView.php:133`; teste `AgendaErrosIdentificadosTest`).

---

## 4. Regras de negócio

### Horário livre, conflito e grade

**RN-AG-001 — Normalização de horário.** Todos os horários são comparados como texto `"AAAA-MM-DD HH:MM"` (troca `T` por espaço, corta segundos) (`AgendaConflitoService.php:527-530`). Segundos são ignorados. Fim ≤ início → "O fim do horário tem que ser depois do início." (`:29`).

**RN-AG-002 — Sobreposição = intervalo semiaberto.** Dois períodos [i1,f1) e [i2,f2) conflitam se `i1 < f2 AND f1 > i2`. Encostar (um termina quando o outro começa) **não** conflita. Ex.: agendamento 10:00–10:30 e outro 10:30–11:00 → permitido (`:45`, `:58`; teste `AgendaErrosIdentificadosTest` "validacao do calendario aceita encostar em bloqueio").

**RN-AG-003 — Ordem de validação do agendamento (`exigirLivre`, `:24-61`).** Entrada: agenda, início, fim, id a ignorar. Se agenda ≤ 0 ou datas vazias, não valida nada. Passos:
1. Calcula `foraDaExcecao` = período menos as exceções da agenda que o tocam (subtração de intervalos, RN-AG-006).
2. Para cada trecho fora de exceção: `exigirAtendimento` (RN-AG-004), com a dica " Para liberar este horário, crie uma exceção em Adicionar > Exceção.".
3. Se a agenda **não** permite choque (`fl_permite_choque_horario <> 'T'`, ou agenda inexistente): procura agendamento que conflite, da agenda como principal **ou convidada**, `id <> ignorar`, `COALESCE(ativo,'T')='T'`, estado **não** em {2 Cancelado, 3 Não compareceu}. Achou → "Já existe um agendamento na agenda {nome} em dd/mm/aaaa das HH:MM às HH:MM ({cliente}). Escolha outro horário." (o detalhe é cortado em 60 caracteres e escapado; períodos em dias diferentes: "de dd/mm/aaaa HH:MM a dd/mm/aaaa HH:MM").
4. Para cada trecho fora de exceção: bloqueio da agenda que conflite → "Já existe um bloqueio … ({observação})…".
5. Compromisso da agenda como principal ou convidada que conflite (sem filtro de tipo e **mesmo dentro de exceção**) → "Já existe um compromisso … ({tipo})…".
Só a primeira ocorrência (ORDER BY início LIMIT 1) aparece.

**RN-AG-004 — Horário de atendimento (`exigirAtendimento`, `:483-516`).** Para cada dia civil tocado pelo período (de `data(início)` enquanto `dia 00:00 < fim`): o trecho do dia é `[max(início, dia 00:00), min(fim, dia+1 00:00))`; fim exatamente à meia-noite vira "24:00".
- Se `agenda.dias` não vazio e o dia da semana (0=dom) não está na lista → "A agenda {nome} não atende em dd/mm/aaaa ({domingo|segunda-feira|…})."
- Se `horaIni(trecho) < horario_inicial` ou `horaFim(trecho) > horario_final` → "O horário fica fora do atendimento da agenda {nome} em dd/mm/aaaa (das HH:MM às HH:MM)."
- Se intervalo definido e `horaIni < fim_intervalo AND horaFim > inicio_intervalo` → "O horário cai no intervalo da agenda {nome} em dd/mm/aaaa (das HH:MM às HH:MM)."
Agenda inexistente: não valida. Ex.: agenda 09:00–18:00, intervalo 12:00–13:00, seg–sex: 11:30–12:00 ok; 11:30–12:15 → intervalo; 17:45–18:15 → fora; sábado 10:00 → não atende; 12:00–13:00 encostando nas pontas é intervalo (a sobreposição aqui é ≥/≤ estrita: 12:00<13:00 e 13:00>12:00 → barra).

**RN-AG-005 — Agenda que permite choque.** `fl_permite_choque_horario='T'`: aceita agendamento sobre agendamento, **nunca** sobre bloqueio ou compromisso; atendimento/intervalo continuam valendo (`:5-7`, `:41`). Atenção: o **default do banco é 'T'** (`schema:32`); a fixture de teste usa 'F'.

**RN-AG-006 — Subtração de intervalos (`subtrair`, `:124-139`).** Para cada período a tirar [a,b) e cada trecho [i,f): se `b <= i` ou `a >= f` mantém; senão gera `[i,a)` se `a > i` e `[b,f)` se `b < f`. Retorna lista (pode ser vazia = todo coberto).

**RN-AG-007 — Estados que não ocupam horário.** Cancelado (2) e Não compareceu (3) não ocupam (`:44`, `:428`). Agendado, Confirmado, Em atendimento, Atendido e Aguardando validação ocupam.

**RN-AG-008 — Tipos de compromisso que bloqueiam.** **Todos.** As consultas de compromisso não filtram `tipo_compromisso_id` (`:56-60`, `:433-437`); Reunião, Perícia, Audiência e Outros bloqueiam igualmente, em qualquer agenda (inclusive as que permitem choque) e inclusive dentro de exceção.

**RN-AG-009 — Agendas convidadas.** Ao salvar um agendamento, cada agenda convidada (sem repetir e sem a principal, `convidadosPostados` `:406-411`) passa pela mesma `exigirLivre` (`:388-394`). Na edição pelo `AgendamentoCalendarForm`, as convidadas gravadas são reconferidas só se agenda/horário mudaram (`AgendamentoCalendarForm.php:497-499`). Compromisso: `exigirLivreConvidadosCompromisso`.

**RN-AG-010 — Cálculo dos horários disponíveis (`AgendaHorarioDisponivelService::listar`, `:6-71`).** Entrada: agenda principal, dia (`AAAA-MM-DD`), convidadas, `apenasPrimeiro`.
1. `duracao = max(5, agenda_principal.duracao) * 60` segundos (só a da principal vale para todas).
2. Para cada agenda (principal + convidadas, sem repetir): faixas = [expediente do dia, se o dia da semana está em `dias` ou `dias` vazio: `dia + horario_inicial` (vazio → 00:00) até `dia + horario_final` (vazio → meia-noite seguinte)] + [cada exceção da agenda que toca o dia, recortada ao dia `[max(00:00), min(24:00))]`. **O intervalo não é subtraído aqui** (é barrado depois pela validação). Se alguma agenda não tem faixa nenhuma no dia → retorna vazio.
3. Cobertura por agenda = união das faixas (ordenadas; funde se `início <= fim do anterior`).
4. Candidatos: para **cada faixa de cada agenda**, `de = início; enquanto de + duracao <= fim: candidato; de += duracao` (a grade de slots começa no início de cada faixa, inclusive da exceção de uma convidada — ex. exceção 10:15 gera 10:15, 10:45…).
5. Para cada candidato em ordem: precisa caber inteiro (`de >= início e de+duracao <= fim`) numa faixa de cobertura de **todas** as agendas; e `exigirLivre` (RN-AG-003) sem erro para todas as agendas no período `[de, de+duracao)`. Passa → horário `HH:MM`.
6. Fuso: tudo em hora local de servidor `America/Sao_Paulo` (`app/config/application.ini:6`), timestamps sem fuso no banco. Sem tratamento de horário de verão (o Brasil não tem desde 2019).
Ex.: agenda 09:00–18:00, intervalo 12:00–13:00, duração 30, agendamento 10:00–10:30: horários 09:00, 09:30, 10:30, 11:00, 11:30, 13:00 … 17:30. Exceção sábado 19:00–20:00 → sábado aparece com 19:00 e 19:30 (`ModalHorarioExcecaoTest`). Expediente até 18:00 + exceção da convidada 17:45–18:15 e da principal 18:00–19:00 → 17:45 é oferecido (cruza a emenda).
**Não filtra horários já passados** (hoje às 15h o modal oferece 09:00) — ver B-06.

**RN-AG-011 — Duração do agendamento.** Pelo modal: múltiplos de `agenda.duracao` (vários slots sequenciais). Pela edição: livre. Pelo calendário (onStartEdit legado): `início + duracao` minutos (`AgendamentoCalendarForm.php:735`).

**RN-AG-012 — Repetições (agendamento, compromisso, bloqueio).** Só na criação. Tipos (rótulos gerados pela data inicial, `ModalBuscarHorariosDisponiveis.php:212-224`): `TD` "Todos os dias", `TDU` "Todos os dias utéis" (seg–sex, **sem feriados**), `S` "Semanal a cada: {dia}", `M` "Toda a {1ª Segunda-Feira|…|última Sexta-Feira} do mês", `A` "Anual em {dd} de {Mês}". Limite por data (`repetir_ate` > data do agendamento, senão "O limite de repetições deve ser maior que a data do agendamento") **ou** quantidade (1–2000); nenhum → "Repetições ativadas!<br/>Informe uma data de limite ou uma quantida de repetições" (`AgendamentoFormBtn.php:679-779`). Datas (`DateService`):
- TD/TDU por data: dias após o inicial até `repetir_ate` inclusive, filtrando dias da semana; por quantidade: os N próximos dias válidos.
- S: mesmo dia da semana, a cada 1 semana, até a data / N ocorrências.
- M: tipo `M` usa "N-ésimo dia-da-semana do mês" (`weekOfMonth`: ex. "Second Tuesday"; se for a última ocorrência no mês vira "Last"), a cada 1 mês. Qualquer outro tipo cairia em "mesmo dia do mês" (`getDaysOfMonths`: pula meses sem o dia, ex. 31).
- A: mesma data nos anos seguintes; 29/02 vira 28/02 em ano não bissexto (`DateService.php:343-354`, commit 87d5638).
Cada repetição: mesma hora inicial e mesma duração em minutos, `agendamento_original_id = id do original`, estado e histórico próprios, cópia dos procedimentos; **as agendas convidadas não são copiadas** para as repetições (só conferidas) (B-08). Qualquer repetição em conflito/fora do atendimento → exceção e **rollback de tudo**, inclusive o original (`AgendamentoFormBtn.php:807`). Bloqueio é diferente: repetição sem horário normal ou já bloqueada é **pulada** e conta "N repetição(ões) não criada(s): sem horário normal ou já bloqueada(s)" (`BloqueioForm.php:571-600`).

**RN-AG-013 — Edição sem mudar agenda nem horário não revalida.** No `AgendamentoCalendarForm` a validação de horário só roda se agenda, dt_inicial ou dt_final (no minuto) mudaram (`:489-500`) — para não travar quem já estava fora da regra (ex.: os antigos agendamentos de exceção). Compromisso: mesma regra (`CompromissoForm.php:327-336`). No `AgendamentoFormBtn` (criação) valida sempre.

**RN-AG-014 — Compromisso (`exigirLivreCompromisso`, `:64-82`).** Mesma regra do agendamento: para cada trecho fora de exceção, sem bloqueio e dentro do atendimento; depois sem nenhum agendamento ativo não cancelado (independente de choque permitido) e sem outro compromisso (ignorando o próprio id), principal ou convidada. Testes: "compromisso em agenda com choque: barra igual".

### Exceção e bloqueio

**RN-AG-015 — Exceção.** Libera o período para agendamentos e compromissos: dentro dela, bloqueio, intervalo e "não atende" não contam; a sobreposição entre marcados continua barrada. Criação exige que **pelo menos uma parte** do período esteja em bloqueio, intervalo ou não atende: calcula trechos de atendimento normal (RN-AG-016) menos bloqueios; se a soma em segundos ≥ duração do período → "A exceção precisa pegar pelo menos uma parte de bloqueio, intervalo ou não atende. Nesse período, a agenda {nome} atende normalmente." (`:181-200`). Uma exceção por agenda marcada.

**RN-AG-016 — Trechos de atendimento normal (`trechosDeAtendimento`, `:151-175`).** Por dia do período: se o dia atende, `[max(início, dia+horario_inicial), min(fim, dia+horario_final))` menos o intervalo.

**RN-AG-017 — Bloqueio.** Novo (ou mudando agenda/horário): (a) se só repete bloqueio existente → aviso e não cria; (b) o período final (após estender) precisa pegar horário normal: algum trecho de atendimento com **mais de 60 s** (folga de 1 minuto para intervalo cadastrado como 12:01–12:59) — senão "O bloqueio precisa pegar pelo menos uma parte do horário normal de atendimento na agenda {nome}. Esse período está todo em intervalo ou não atende."; (c) os trechos **novos** não podem tocar exceção ("Já existe uma exceção …") nem agendamento ativo não cancelado/não compareceu, nem compromisso, **seja qual for o estado** → "Não é possível bloquear este horário na agenda {nome}. Cancele ou reagende antes:<br><br>" + lista "Agendamento em dd/mm/aaaa HH:MM às HH:MM (cliente)" / "Compromisso em …" (até 10 linhas e "e mais N.") (`:282-310`, `:448-477`). (d) Pegando também intervalo/não atende: grava e avisa "Bloqueio salvo. Ele está sobrepondo o período sem atendimento:<br><br>{motivos}" (`BloqueioForm.php:316-338`, `avisosAtendimento`).

**RN-AG-018 — Bloqueio sobre bloqueio / exceção sobre exceção (`planoDoPeriodo` + `fundirPeriodos`, `:241-355`, commit 3156495).** Busca existentes da mesma agenda que se sobreponham (encostar não conta). Nenhum → `criar`. Novo todo contido nos existentes → `ja_existe`: "Já existe um bloqueio na agenda X em dd/mm/aaaa das HH:MM às HH:MM. Nenhum bloqueio novo foi criado." (exceção: "Já existe uma exceção … Nenhuma exceção nova foi criada."). Passa do existente → `estender`: o primeiro existente (ou o que está sendo editado) passa a `[min(inícios), max(fins)]`, os outros sobrepostos são **apagados**, as observações diferentes (comparação em maiúsculas) são juntadas com " / ", e avisa "O bloqueio que já existia na agenda X (…) foi estendido e agora fica em dd/mm/aaaa das HH:MM às HH:MM." Ex.: existe 13:00–13:30, novo 13:15–13:45 → um bloqueio 13:00–13:45.

**RN-AG-019 — Cancelado sob bloqueio não volta.** Agendamento Cancelado/Não compareceu que fica sob um bloqueio criado depois não pode mudar para estado que ocupa: "Este agendamento não pode mudar de situação porque há um bloqueio nesse horário. Para atender esse cliente, crie um novo agendamento em outro horário." Dentro de exceção o bloqueio não conta (`:361-370`; acionado em `Agendamento::onBeforeStore`).

**RN-AG-020 — Remover exceção.** Se há agendamento Confirmado ou Em atendimento dentro → recusa "Não é possível remover esta exceção porque há agendamento confirmado ou em atendimento dentro dela:…". Se há outros marcados → pergunta "Há horários marcados dentro desta exceção: … Eles continuam na agenda, mas ficarão em período sem atendimento. Deseja remover mesmo assim?" (`AgendaExcecaoForm.php:188-232`).

**RN-AG-021 — Excluir bloqueio/compromisso**: sem regra (apaga direto; compromisso apaga convidados antes).

### Estados

**RN-AG-022 — Criação.** Todo agendamento novo nasce Agendado (1) com linha de histórico (estado 1, usuário, agora) (`AgendamentoFormBtn.php:494-521`).

**RN-AG-023 — Cancelar (equipe).** Só de Agendado ou Aguardando validação, senão "Você não pode cancelar esse agendamento!"; com financeiro gerado: "Este agendamento já tem financeiro gerado (conta a receber nº N) e não pode ser cancelado. Use "Desfazer financeiro" no agendamento antes (possível enquanto a conta a receber não tiver recebimento)." Grava estado 2 + histórico (`AgendamentoFormView.php:551-589`). Confirmado não se cancela direto: primeiro "Cancelar confirmação".

**RN-AG-024 — Confirmar (equipe).** Só de Agendado ("Você não pode confirmar esse agendamento!"). Cadastro incompleto não impede (04/11/2026). Grava 6 + histórico e cria o atendimento (RN-AG-028). Não gera conta a receber (desde 29/10/2026) (`:658-701`).

**RN-AG-025 — Cancelar confirmação.** Só de Confirmado ("Só é possível cancelar a confirmação de um agendamento confirmado."); observação obrigatória ("Escreva a observação."); se o atendimento já tem `dt_inicio` → "O atendimento deste agendamento já foi iniciado." Volta a Agendado; histórico com `evento=CONFIRMACAO_CANCELADA`, usuário e observação; cancela lembretes pendentes (motivo "Confirmação cancelada"); apaga o atendimento e seus procedimentos **se** nenhuma outra tabela referencia o atendimento (descoberto dinamicamente por `pg_constraint`) (`AgendamentoService.php:176-215`). A janela avisa "O agendamento volta para Agendado… O cliente não é avisado automaticamente."

**RN-AG-026 — Não compareceu.** Só de Confirmado ("Só um agendamento confirmado pode ser marcado como Não compareceu."), atendimento não iniciado; grava 3 + histórico; cancela lembretes ("O cliente não compareceu"); apaga atendimento sem vínculos (`:222-253`).

**RN-AG-027 — Iniciar atendimento.** Servidor só barra estado com `estado_final='S'` ("Esse agendamento já está finalizado!"); grava 5 + histórico e chama `AtendimentoService::iniciarAtendimento`, que exige cadastro completo ("Cadastro do cliente incompleto: {campos}. Complete o cadastro para iniciar o atendimento.") e grava `atendimento.dt_inicio`; abre `AtendimentoFormView`. Atendido (4) é gravado pela finalização do atendimento (`app/control/atendimento/AtendimentoFormView.php:830`) — ver módulo 03.

**RN-AG-028 — Atendimento criado na confirmação (`criarAtendimento`).** Se já existe atendimento do agendamento, reaproveita (reconfirmação). Senão cria com cliente, profissional = dono da agenda, `tipo_atendimento_id = TipoAtendimento::AGENDADO`, copia procedimentos (quantidade, valor, valor_total, procedimento, parceiro) e `valor_total = soma de valor` (**não** de valor_total — B-11) (`AgendamentoService.php:60-96`).

**RN-AG-029 — Validar agendamento.** Só de Aguardando validação (7) com `FOR UPDATE` ("Somente um agendamento aguardando validação pode ser validado."); vai a Agendado + histórico (`AgendamentoFormView.php:895-933`).

**RN-AG-040 — Cadastro incompleto (`pendenciasCadastroDe`, `AgendamentoService.php:288-334`, regra 12/11/2026).** PF: nome, data de nascimento, CPF, RG/CIN, órgão emissor, nacionalidade, sexo, estado civil, endereço (qualquer) e contato (telefone com algum dígito 1–9 ou e-mail `%_@_%` nos dados ou em qualquer contato). PJ: nome, CNPJ, data de abertura, representante legal, endereço, contato. Texto "a, b e c". Formato de CPF/RG não é conferido aqui. Ver módulo 01.

### Procedimentos e valores

**RN-AG-030 — Preço e parceiro padrão.** Valor sugerido = `procedimento_preco.valor` da linha `ORDER BY parceiro_id, id LIMIT 1` (independe da agenda; ex. Consulta R$ 300, Retorno R$ 0); sem preço = 0. O `parceiro_id` do item (obrigatório no banco) é o dessa linha ou, sem preço, `min(parceiro.id)` (o escritório só usa "Particular") (`AgendamentoProcedimentoPadrao.php:1-39`, commit d5cbf13). Valor editável.

**RN-AG-031 — Total do item** = valor × quantidade (sem arredondamento explícito; exibido com 2 casas). Total do agendamento = `round(SUM(valor_total), 2)` (`AgendamentoFinanceiroService.php:23-28`). Se a lista de procedimentos vier com uma linha vazia, apaga todos os itens (`AgendamentoFormBtn.php:529-537`).

### Financeiro gerado pelo agendamento (ver também módulos 06/07)

**RN-AG-060 — Quem.** Só quem tem permissão do programa `AgendamentoFinanceiroForm` (grupos "Financeiro" e "Financeiro do agendamento").

**RN-AG-061 — Pode gerar** se o agendamento existe, não está Cancelado ("Agendamento cancelado não gera financeiro.") e não tem ficha ("Este agendamento já tem financeiro gerado."). Estado Agendado é aceito (não exige confirmação).

**RN-AG-062 — Parcerias válidas.** Ativas (`ativo='S'`), tipo percentual fixo (`TIPO_FIXA`) e das quais o colaborador dono da agenda participa (`parceria_levantamento_participante.pessoa_id = agenda.profissional_id`) (`:64-79`). Parceria gravada que deixou de valer continua aparecendo na edição.

**RN-AG-063 — Agenda/parceria travadas.** Com ficha, mudar agenda ou parceria → "Este agendamento já tem financeiro gerado (conta a receber nº N). Para alterar a {agenda|parceria}, desfaça o financeiro antes (aba Financeiro do agendamento)." Parceria de que o colaborador não participa → "A parceria {nome} não tem o colaborador da agenda {agenda}. Escolha uma parceria de que ele participe." (`:85-99`).

**RN-AG-064 — Gerar (`gerar`, `:173-336`)**, em transação com `FOR UPDATE` no agendamento e na conta-caixa: valor `round(valor,2) > 0` ("Informe o valor da conta a receber (maior que zero)."); parceria = a do agendamento ou a da janela (gravada no agendamento); conta-caixa ativa ("Escolha uma conta-caixa válida."); forma de pagamento, categoria e documento existentes; vencimento válido `AAAA-MM-DD`; quitação N/S/C; em C, vencimento ≥ início da conta-caixa. Cria `conta` (a receber, pessoa = cliente, profissional = dono da agenda, escritório = o da agenda ou da unidade logada, `agendamento_id`, `total_parcelas=1`, `quitada` S/N, descrição "Agendamento nº {id} - {cliente} - dd/mm/aaaa HH:MM - {agenda}" até 500 caracteres), uma `lancamento` (parcela 1; quitado: `dt_pagamento = vencimento`, saldo 0), a divisão (`RepasseColaboradorService::dividirParcela`) e `conta_profissional` na ordem; quitado: `extrato` de entrada (compensado S em C, com ano/mes/ano_mes do vencimento), recalcula saldo e gera repasses na hora; grava a ficha. Violação do índice único → "Este agendamento já tem financeiro gerado." (concorrência).

**RN-AG-065 — Divisão em centavos.** `base = round(valor*100)`; cada participante com percentual > 0: `round(base * percentual)`; se os percentuais somam 1 (±0,0001), o participante indicado por `RepasseColaboradorService::indiceDaDiferenca` (o escritório/Curciol, senão o último) recebe `base − soma dos outros`. Ex.: R$ 100,00 dividido 1/3 ×3 → 33,33 + 33,33 + **33,34** (para quem fica com a diferença). Ex.: R$ 300,00 em 60/40 → 180,00 / 120,00 (`:105-128`).

**RN-AG-066 — Desfazer.** Só sem nenhum recebimento: recusa se alguma parcela tem `dt_pagamento`, `extrato_id`, extrato ligado, saldo ≠ valor, ou repasse → "A conta a receber nº N deste agendamento está quitada (total ou parcialmente). Estorne/desquite o recebimento da conta a receber antes de desfazer o financeiro (não é possível se algum repasse ao colaborador já foi pago)." Apaga ajustes, lancamento_profissional, ficha, lançamentos, conta_profissional e conta (`:339-384`).

**RN-AG-067 — Efeitos colaterais.** Agendamento com ficha: não pode ser cancelado (equipe, link de e-mail, WhatsApp), nem excluído ("… não pode ser excluído. Use "Desfazer financeiro" no agendamento antes."), nem ter agenda/parceria trocadas. A conta gerada não pode ser editada/excluída/cancelada pela tela de contas: "Esta conta foi gerada pelo financeiro do agendamento nº N e não pode ser excluída nem alterada por aqui…" (quitar/desquitar seguem pela conta) (`:390-401`).

### Exclusão, auditoria, token

**RN-AG-068 — Excluir agendamento** (`AgendamentoCalendarForm::onDelete`): recusa com ficha financeira; apaga procedimentos, histórico, convidados e o agendamento. Não trata atendimento/mensagens (FK pode falhar — B-09).

**RN-AG-069 — Auditoria.** Toda alteração em agenda, agendamento, bloqueio, compromisso, exceção, convidados, procedimentos, estados é auditada campo a campo (trait). Edições simultâneas do mesmo agendamento são serializadas pelo `FOR UPDATE` e o log encadeia corretamente (2ª edição tem como valor antigo o resultado da 1ª) — `AgendamentoConcorrenciaTest`. Mudança de horário também vira linha `HORARIO` no histórico de estados (RN em 2.3).

**RN-AG-070 — Token do link do e-mail.** Formato `v2-{id}-{assinatura}`, assinatura = primeiros 32 hex de `HMAC-SHA256("agendamento:{id}", APPLICATION_NAME + seed da aplicação + "agendamento")`, comparação em tempo constante (`AgendamentoService.php:14-53`). Gerado ao montar o template (`TemplateEscritorio.php:403`). Token legado (cifrado com chave fixa no código, AES-128-CBC + unserialize restrito a stdClass) só vale para agendamentos com id ≤ `system_preference.agendamento_token_legado_ate` (gravado na primeira checagem = maior id existente) **e** `dt_inicial >= agora − 1 dia` (`:336-361`). O token v2 **não expira**; a validade prática vem de RN-AG-071.

**RN-AG-071 — Resposta pelo link.** Abrir só mostra o botão. Aviso em vez do botão (e nada muda) se: já Confirmado ("Este agendamento já foi confirmado."); já Cancelado ("Este agendamento já foi cancelado."); estado ≠ Agendado/Aguardando validação ("Este agendamento está {estado}. Nada foi alterado."); `dt_inicial <= agora` ("O horário deste agendamento já passou. Nada foi alterado."); cancelar com financeiro ("Não foi possível cancelar este agendamento pelo link. Nada foi alterado."). Clique: estado 6 (`CONFIRMADO_EMAIL`, "Cliente confirmou pelo link do e-mail", cria atendimento) ou 2 (`CANCELADO_EMAIL`), histórico sem usuário (`:126-170`). Atenção: de Aguardando validação o link confirma direto (pula a validação) — dúvida D-03.

### Lembretes e WhatsApp (ponto de vista da agenda; envio no módulo 08)

**RN-AG-050 — Gatilhos.** Envio manual pelo detalhe: Agendado → template categoria Confirmação (pede SIM/NÃO); Confirmado → categoria Lembrete (na hora ou agendado); outros estados: botões desabilitados. Exige autorização LGPD do cliente.

**RN-AG-051 — Lembrete agendado** (`MensagemAgendadaService::agendar`): só com agendamento Confirmado ("Só é possível agendar o lembrete de um agendamento confirmado."); data/hora `dd/mm/aaaa HH:MM` válida, no futuro e **antes** de `dt_inicial`; histórico `LEMBRETE_AGENDADO` "Envio em dd/mm/aaaa HH:MM - {destino}". Cron a cada minuto envia os vencidos se ainda Confirmado, antes do horário e autorizado (senão encerra com motivo "O agendamento não está mais confirmado" / "O horário do agendamento já passou" / "O cliente tirou a autorização"); até 5 tentativas; histórico `LEMBRETE_ENVIADO`/`LEMBRETE_FALHOU`/`LEMBRETE_CANCELADO`. Pendentes são cancelados em Cancelar confirmação, Não compareceu, cancelamento manual e quando o cliente tira a autorização (`MensagemAgendadaService.php:14-179, 304-323`).

**RN-AG-052 — Resposta da confirmação por WhatsApp** (`ApchatRespostaService`, cron `vigiar` a cada minuto, leitura a cada 5 s): por número, vale a confirmação enviada mais recente (as anteriores = `SUBSTITUIDA`). Se o agendamento não está **Agendado** ou `dt_inicial` passou → `ENCERRADA`. Lê a conversa depois do envio: vale a **primeira** resposta válida (lista de respostas do template, ignorando maiúsculas/acentos/pontuação/emoji, assinatura "*Nome*:"; botão vale pelo texto); mensagens não válidas são ignoradas; mensagem de atendente antes → `ATENDENTE`, nada automático. **SIM** → `respostaDoCliente(6, CONFIRMADO_WHATSAPP, "{telefone} respondeu "{texto}"")`: estado Confirmado, histórico sem usuário ("Automático"), cria atendimento, envia o template "Confirmado". **NÃO** → se tem financeiro, não cancela (obs. "Cliente respondeu que cancela, mas o agendamento tem financeiro gerado: não foi cancelado."); senão Cancelado (`CANCELADO_WHATSAPP`) e template "Cancelado". Linha na tela do agendamento: "aguardando resposta", "Agendamento confirmado pelo cliente - … respondeu "sim" em …", etc. (`AgendamentoFormView.php:707-776`).

### Filtros/visibilidade

**RN-AG-080 — Acesso a agendas.** Combos e listas mostram só agendas do escritório da unidade logada (`escritorio.system_unit_id = userunitid`) em que o usuário é dono (`agenda.profissional_id` → pessoa com `system_users_id`) ou relacionado (`agenda_profissional`). Exceção: `AgendamentoFormBtn` (novo) lista **todas** as agendas da unidade e as agendas convidadas de qualquer unidade (`AgendamentoFormBtn.php:38-46, 74`).

---

## 5. Fluxos de trabalho e máquinas de estado

```mermaid
stateDiagram-v2
    [*] --> Agendado: criar (equipe)
    AguardandoValidacao --> Agendado: Validar (equipe)
    AguardandoValidacao --> Cancelado: Cancelar (equipe) / link e-mail
    AguardandoValidacao --> Confirmado: link e-mail (confirma direto)
    Agendado --> Confirmado: Confirmar (equipe) / WhatsApp SIM / link e-mail [cria atendimento]
    Agendado --> Cancelado: Cancelar (equipe) / WhatsApp NÃO / link e-mail [sem financeiro]
    Confirmado --> Agendado: Cancelar confirmação [obs. obrigatória; cancela lembretes; apaga atendimento sem vínculo]
    Confirmado --> NaoCompareceu: Não compareceu [cancela lembretes; apaga atendimento sem vínculo]
    Confirmado --> EmAtendimento: Iniciar [cadastro completo; atendimento.dt_inicio]
    EmAtendimento --> Atendido: finalizar atendimento (módulo 03)
    Cancelado --> [*]
    NaoCompareceu --> [*]
    Atendido --> [*]
```
Observações: quem entra em Aguardando validação (7) não está no código do escopo (D-02). Toda transição grava `estado_agendamento` (usuário ou nulo = Automático). Sair de Cancelado/Não compareceu sob bloqueio é proibido (RN-AG-019) — hoje só é possível por edição direta, nenhum botão faz isso. O servidor não valida a origem em "Iniciar" (só `estado_final`), mas o botão só aparece em Confirmado (B-05).

Fluxo típico: Novo agendamento → modal de horários → salvar (Agendado) → enviar WhatsApp de confirmação → cliente responde SIM (Confirmado + atendimento + resposta automática) → agendar lembrete → no dia: Iniciar atendimento → atendimento finalizado (Atendido) → Gerar financeiro (pode ser antes).

---

## 6. Integrações e processos automáticos
| Processo | Frequência | Efeito na agenda | Fonte |
|---|---|---|---|
| `cmd.php class=ApchatRespostaService&method=vigiar` | cron a cada minuto, roda 55 s lendo a cada 5 s, com trava de arquivo | Confirma/cancela pela resposta (RN-AG-052) | `ApchatRespostaService.php:1-32`; `docs/producao-2026-11-06/PROMPT-publicacao-producao.md:54` |
| Envio de lembretes vencidos (`MensagemAgendadaService::processar`, chamado pelo vigia) | a cada minuto | histórico LEMBRETE_* | `MensagemAgendadaService.php:3-5, 212-245` |
| Links do e-mail `confirmar-/cancelar-agendamento-{id}-{token}` | sob demanda (público) | RN-AG-071 | `.htaccess:136-140` |
| Banco do APChat (leitura de conversas) | — | módulo 08 | `ApchatBancoService::conversaDepois` |
Não há integração de vídeo (Jitsi removido, commit f8dde3e). Nenhum arquivo é gerado pela agenda além de exportações das listas.

---

## 7. Permissões, visibilidade e multi-escritório
- Permissão por programa (Adianti `system_program` / grupos): telas acima. `AgendamentoFinanceiroForm` só grupos Financeiro e "Financeiro do agendamento" (o segundo criado para uma usuária específica, id fixo na migração — no novo sistema, modelar como permissão atribuível). `ContaFormView` controla o link "Ver conta a receber".
- Multi-escritório: agenda pertence a um `escritorio`; filtros por `escritorio.system_unit_id = unidade logada` em combos, calendário e lista (RN-AG-080). Bloqueios/compromissos/convidados no calendário **sem** agenda filtrada não são filtrados por unidade (B-13).
- Por profissional: visão padrão = agenda do profissional logado; acesso = dono ou relacionado.
- "Iniciar/Acessar atendimento" deveriam aparecer só para profissional relacionado à agenda, mas a checagem é inócua (B-04).
- Acesso público: só `AgendamentoView` com token.
- Ações de estado (`onCancelar`, `onConfirmar`, `onValidarAgendamento`, `onNaoCompareceu`, `onIniciar`) recebem só `key` e **não verificam** se o usuário tem acesso àquela agenda/unidade (V-02).

## 8. Relatórios, exportações e documentos gerados
- `AgendaAgendamentoList`: exportação PDF da grade filtrada (`:478-532`).
- `CompromissoList`: CSV, XLS, PDF, XML (`CompromissoList.php:232-235`).
- `AgendaList`, `TipoCompromissoList`, `ProcedimentosList`, `EstadoAgendaHeaderList`: exportações padrão (CSV/PDF/XLS) com colunas da grade.
- Dashboard de agendamentos: módulo 10.

## 9. Casos de borda e comportamentos não óbvios
1. Encostar é permitido em tudo (agendamento, bloqueio, compromisso, exceção) — RN-AG-002.
2. Agenda com `dias` vazio atende todos os dias (`AgendaErrosIdentificadosTest`).
3. Período que atravessa a meia-noite é validado dia a dia; exceção 23:00–00:00 gera `dt_final` no dia seguinte 00:00 (`ModalHorarioExcecaoTest`).
4. Exceção cobrindo só parte do agendamento: a parte fora dela precisa estar em horário normal e sem bloqueio ("passa da excecao e entra no bloqueio: barra") (`AgendaExcecaoTest`).
5. Compromisso dentro de exceção ainda conflita com agendamento e vice-versa.
6. Bloqueio pode pegar intervalo/não atende desde que pegue um pedaço (>1 min) de horário normal, e avisa (commit 87d5638, 23718c1).
7. Bloqueio novo sobre agendamento **cancelado** é permitido; o cancelado fica "congelado" (RN-AG-019).
8. Bloqueio que estende outro não pode cobrir agendamento ("estender sobre agendamento nao passa").
9. Repetição de bloqueio que cai em fim de semana é pulada; de agendamento/compromisso aborta tudo.
10. "Não atende" no calendário é calculado pela data real de cada dia (bug corrigido: semana começando no domingo riscava a sexta; commit d74db31). Intervalo não aparece em dias que não atende (domingo tratado com `isset`).
11. Na visão "sem agenda filtrada", bloqueios aparecem só como cadeado no topo do dia; exceções, intervalos e não atende não aparecem.
12. Reconfirmar após "Cancelar confirmação" reaproveita o atendimento existente (não duplica).
13. Lembretes cancelados por mudança de estado **não voltam** ao reconfirmar ("nada do que estava agendado sai, nem se confirmar de novo").
14. Linha de confirmação na tela: só a posterior ao último "Cancelar confirmação"; se o cliente confirmou mas o estado mudou depois, a linha some.
15. Data padrão do filtro de período (hoje–hoje) é tratada como "sem filtro".
16. Campo `observacoes` (plural) usado no resumo do cartão não existe — a observação nunca aparece no popover (B-12).
17. `TempoService::getSiglaMeses` troca '06'=>'Jul' e '07'=>'Jun' (B-14); usado em dashboards.
18. Duração 0 na agenda: modal usa `max(5, duracao)` para listar, mas `avancar` usa `duracao` cru (loop infinito se 0 com dois horários) (`ModalBuscarHorariosDisponiveis.php:191-194`).

**Bugs e gambiarras (recomendação para o novo sistema):**
- B-01 Concorrência na criação: a checagem de livre e o INSERT não têm trava; dois usuários marcando o mesmo horário na mesma agenda ao mesmo tempo passam os dois (o `FOR UPDATE` só existe para edição de linha existente, `Agendamento.php:698-702`). Recomendação: `pg_advisory_xact_lock(agenda_id)` (e de cada convidada, em ordem crescente) antes de validar+gravar, ou constraint `EXCLUDE USING gist (agenda_id WITH =, tsrange(dt_inicial, dt_final) WITH &&) WHERE (estado NOT IN (2,3) AND ativo)` para agendas sem choque.
- B-02 `onUpdateEvent` lança exceção antes de validar (drag desligado). Novo sistema: não implementar arrastar.
- B-03 `$object->aceita_agendamento_online` lido do agendamento (atributo inexistente): `online` nunca é forçado a 'F' quando a agenda não aceita online (`AgendamentoFormBtn.php:499-502`). Recomendação: forçar `online=false` no servidor se a agenda não aceita.
- B-04 `AgendaProfissional::where(...)` retorna repositório (sempre verdadeiro) — esconder Iniciar/Acessar nunca acontece (`AgendamentoFormView.php:404-412`).
- B-05 `onIniciar` aceita qualquer estado não final; de Agendado, `Atendimento` não existe → erro fatal. Validar origem = Confirmado.
- B-06 Modal oferece horários já passados de hoje e permite marcar no passado. Recomenda-se filtrar `de > agora` (confirmar com o negócio, D-05).
- B-07 Repetição que conflita desfaz o agendamento original inteiro; mensagem não diz qual data.
- B-08 Convidados não copiados nas repetições.
- B-09 Excluir agendamento não apaga atendimento/mensagens (FK `fk_atendimento_1`, `fk_message_1` → erro); apaga `estado_agendamento` duas vezes.
- B-10 `AgendaForm` usa o id da unidade (`userunitid`) como default de `escritorio_id` (ids diferentes).
- B-11 `atendimento.valor_total` soma `valor` em vez de `valor_total` dos itens (quantidade > 1 fica errado) — ver módulo 03.
- B-12 `get_detalhe_html` usa `observacoes` inexistente.
- B-13 Calendário sem filtro de agenda carrega bloqueios, compromissos e **todos os convidados de todas as datas e unidades** (`AgendamentoCalendarFormView.php:279-433`).
- B-14 Siglas de junho/julho trocadas.
- B-15 `DateService::getDayWeek(null)` retorna variável indefinida; "Terca-Feira" sem acento.
- B-16 `Bloqueio::validate()` morto com regra antiga.
- B-17 `AgendaForm` não valida horário inicial < final nem intervalo dentro do expediente.

## 10. Vulnerabilidades e riscos de segurança
| Severidade | Descrição | Arquivo:linha | Recomendação |
|---|---|---|---|
| Alta | Ações de estado e o detalhe carregam qualquer agendamento pelo `key` sem verificar unidade/agenda do usuário (IDOR): qualquer usuário com acesso à tela confirma/cancela/inicia agendamentos de outra unidade | `AgendamentoFormView.php:29, 551-933`; `AgendamentoCalendarForm.php:627-674` | Autorizar no servidor: agendamento ∈ agendas acessíveis (RN-AG-080) |
| Alta | Corrida na criação permite dupla marcação (B-01) | `AgendamentoFormBtn.php:508-511` | Lock por agenda / exclusion constraint |
| Média | Chave fixa de criptografia no código para tokens legados (valor não reproduzido) ainda aceita; `unserialize` de dado decifrado (restrito a stdClass) | `AgendamentoService.php:5-41` | Não migrar tokens legados; só HMAC com segredo de ambiente |
| Média | Token v2 nunca expira e não é revogável; a página pública mostra nome do cliente, profissional, observação e dados do escritório a quem tiver o link | `AgendamentoService.php:43-53`; `AgendamentoView.php:81-98` | Token com expiração (ex. `dt_inicial`), uso único por ação, não exibir observação interna |
| Média | XSS armazenado: cartões e popover usam `render("{cliente->nome_formatado}")`, estado e procedimentos sem escape; `get_detalhe_html` concatena nomes sem escape; etiqueta de estado com `cor` sem escape | `AgendamentoCalendarFormView.php:393-398, 458-465`; `Agendamento.php:800-824`; `AgendamentoFormView.php:36` | Escapar tudo no front (React escapa por padrão) |
| Média | SQL montado por interpolação de valores de sessão (`userunitid`, `userid`) e escape manual de aspas no filtro de cliente | `AgendamentoCalendarForm.php:41-54`; `AgendamentosFilterForm.php:52-56`; `AgendaAgendamentoList.php:709-719` | Consultas parametrizadas sempre |
| Média | `desfazer` usa `exec` com `{$conta}` interpolado (inteiro do banco, baixo risco) e `atendimentoTemVinculo` monta SQL com nomes de tabela do catálogo | `AgendamentoFinanceiroService.php:372-377`; `AgendamentoService.php:258-268` | Parametrizar; listar FKs explicitamente |
| Baixa | Busca de clientes do filtro devolve nomes de qualquer cliente (sem filtro de unidade) | `AgendamentosFilterForm.php:251-264` | Restringir por escritório |
| Baixa | `AgendamentoView` usa `die` após mensagem; sem rate limit nas rotas públicas | `AgendamentoView.php:24-36` | Rate limit e respostas HTTP corretas |
| Baixa | Migração grava vínculo de usuária por id/login fixos | `2026-10-30-grupo-financeiro-agendamento.sql:17-21` | Seed sem dados pessoais |

## 11. Performance e melhorias sugeridas
- Índices: `agendamento (agenda_id, dt_inicial, dt_final) WHERE ativo`, `agendamento (cliente_id)`, `bloqueio (agenda_id, dt_inicio, dt_final)`, `compromisso (agenda_id, dt_inicio, dt_final)`, `convidado (agenda_id)`, `convidado (agendamento_id)`, `convidado_compromisso (agenda_id)`, `estado_agendamento (agendamento_id, atribuido_em)`.
- Modal de horários: até 400 dias × N candidatos × (3–4 consultas por agenda) — milhares de queries. Calcular em memória: carregar de uma vez ocupações/bloqueios/exceções do intervalo e aplicar o algoritmo puro (função testável).
- `getEvents`: N+1 (`Agenda::find` por bloqueio/compromisso, lazy `convidado->agendamento`, `estado_agenda`, `cliente`); convidados sem filtro de data (B-13). Uma consulta por tipo com JOIN e filtro de período.
- Lógica de repetição triplicada (`AgendamentoFormBtn`, `AgendamentoCalendarForm`, `CompromissoForm`, `BloqueioForm`) e formulários duplicados (Btn × CalendarForm). Centralizar em um serviço `RecorrenciaService` e um único formulário (criar/editar).
- Regras de estado espalhadas em controllers; centralizar numa máquina de estados (`AgendamentoEstadoService.transicionar(de, para, ator)`), com o histórico gravado no mesmo lugar.
- Valores em `double precision` → `numeric(15,2)`.
- Divisão de parceria recalculada no navegador por `setInterval(700ms)` → recalcular em evento de mudança.
- UX: mostrar o primeiro conflito com link para o item; repetição que falha deveria listar as datas ruins e permitir criar as demais (como no bloqueio).

## 12. Dúvidas abertas para o negócio
- **D-01 Choque de horário padrão.** O banco tem `fl_permite_choque_horario` default 'T' (agendamento sobre agendamento permitido); a tela obriga escolher. O que fazer com agendas existentes e qual o padrão no novo sistema? Muda a constraint de exclusão (só para agendas sem choque).
- **D-02 Estado "Aguardando validação do escritório".** Nenhum código atual cria agendamentos nesse estado (provável agendamento online/portal antigo). O estado continua existindo? Se sim, quem o cria (portal do cliente, módulo 11)? Se não, remove-se o botão Validar e o tratamento no link.
- **D-03 Link de e-mail confirmando agendamento em validação.** Hoje o cliente confirma direto de "Aguardando validação" para "Confirmado", pulando a validação; o WhatsApp não aceita esse estado. Manter, bloquear, ou exigir validação antes?
- **D-04 Repetição de agendamento com conflito.** Hoje uma data ruim cancela toda a série. Preferem criar as datas livres e listar as puladas (como no bloqueio)?
- **D-05 Agendar no passado.** O modal oferece horários já passados de hoje e a edição aceita datas passadas (para lançamentos retroativos?). Deve-se bloquear horários passados?
- **D-06 Convidados nas repetições.** As repetições não levam as agendas convidadas. É intencional?
- **D-07 "Todos os dias úteis" e feriados.** Hoje ignora feriados (só seg–sex). Deve considerar o calendário de feriados (há feriados no módulo de prazos, 04)?
- **D-08 Atendimento valor_total.** Deve ser a soma dos totais (valor × quantidade) ou dos valores unitários, como hoje?
- **D-09 Campos sem uso aparente.** `agenda.publica`, `agenda.visualizacao_inicial`, `bloqueio.horario_bloqueio_original`, `agendamento.ativo`: podem ser descartados ou têm uso planejado (agenda pública/online)?
- **D-10 Novo agendamento em qualquer agenda da unidade.** A criação lista todas as agendas da unidade (e convidadas de qualquer unidade), enquanto edição e calendário só as do usuário. Qual é a regra desejada?

## 13. Inventário de arquivos analisados
- Controls: `app/control/agendamentos/` AgendaAgendamentoList, AgendaExcecaoForm, AgendaForm, AgendamentoCalendarForm, AgendamentoCalendarFormView, AgendamentoFinanceiroForm (parcial), AgendamentoFormBtn, AgendamentoFormView, AgendamentoView, AgendamentosFilterForm, BloqueioForm, CompromissoForm, MessageTimeLine, TipoCompromissoForm (grep), CompromissoList (grep), EnviarMensagemForm (só citado, módulo 08); `app/control/configuracoes/` AgendaList, EstadoAgendaForm, EstadoAgendaHeaderList, ProcedimentosList, TipoCompromissoList (grep); `app/control/pessoas/ModalBuscarHorariosDisponiveis.php`; `app/control/atendimento/AtendimentoFormView.php:830` (ponto de contato).
- Models: Agenda, AgendaExcecao, AgendaProfissional, Agendamento, AgendamentoFinanceiro, AgendamentoProcedimento, EstadoAgenda, EstadoAgendamento, TipoCompromisso, Compromisso, Convidado, ConvidadoCompromisso, Bloqueio, Procedimento, ProcedimentoPreco; `TemplateEscritorio.php:403`.
- Services: AgendaConflitoService, AgendaHorarioDisponivelService, AgendaSelecaoMultipla, AgendaVisual, AgendamentoService, AgendamentoFinanceiroService, AgendamentoParceriaCampo, AgendamentoProcedimentoPadrao, DateService, calculaDataService, TempoService; pontos de contato: MensagemAgendadaService, ApchatRespostaService, MensagemService (categoriaDoEnvio), AtendimentoService (iniciarAtendimento), AcessoPublicoService.
- Testes: `tests/agenda-fixture.php`, `tests/agendamentos/` AgendaSobreposicaoTest, AgendaExcecaoTest, AgendamentoConcorrenciaTest, AgendamentoAuditoriaTest, AgendaErrosIdentificadosTest, ModalHorarioExcecaoTest, AgendamentoListasFiltrosTest, AgendamentoFinanceiroTest (cabeçalho); demais (AgendaVisualTest, LembreteCadastroTest, MensagemApchatTest, MensagemEstadoTest, RespostaWhatsappTest, TemplateRespostaTest, AutorizacaoMensagemTest, WhatsappNumeroTesteTest) cobrem módulo 08 e não foram lidos em detalhe.
- Docs: `docs/agenda/PROMPT-melhorias-agenda.md`; `docs/producao-2026-11-06/PROMPT-publicacao-producao.md` (cron).
- Migrações: 2026-10-29-agendamento-financeiro, 2026-10-29-agendamento-parceria, 2026-10-30-grupo-financeiro-agendamento, 2026-11-04-estado-agendamento-observacao, 2026-11-04-sem-link-reuniao, 2026-11-05-agenda-excecao.
- Esquema: `E:\Projetos\Curciol Node\docs\banco\curciol-schema.sql` (tabelas e FKs citadas).
- Configuração: `menu.xml`, `.htaccess:136-140`, `app/config/application.ini:6` (só a linha de timezone).
- Git: `git log` de AgendaConflitoService/Agendamento (commits d0a5e04, fc3a0a1, 169d534, 3156495, 23718c1, fcbba63, 87d5638, 02bb588, f8dde3e, dfac0a8, d74db31, d5cbf13, 0e30646).
