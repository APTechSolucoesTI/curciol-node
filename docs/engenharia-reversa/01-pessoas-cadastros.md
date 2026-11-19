# Módulo: 01 — Pessoas e cadastros básicos

> Fonte: `E:\Projetos\Curciol` (branch main = produção, commit cb1ef83). Caminhos relativos a essa raiz. Esquema real: `E:\Projetos\Curciol Node\docs\banco\curciol-schema.sql`.
> Nenhuma senha, token ou dado pessoal real foi copiado. Exemplos de nomes/CPFs/telefones abaixo são fictícios.

## 1. Visão geral

**Propósito.** Cadastro único de pessoas (física/jurídica) usado por todo o sistema. Uma mesma linha de `pessoa` pode ter vários **papéis** (grupos): Profissional, Cliente, Fornecedor, Representante legal, Parte contrária, Parceiro (`pessoa_grupo`). Cada papel tem sua tela de cadastro e sua lista, todas gravando na mesma tabela `pessoa`. Inclui sub-entidades (endereços, contatos, representantes legais da PJ, especialidades do profissional, classificações) e as tabelas auxiliares (escritório, cidade, estado, cache de CEP, tipos de profissional, especialidades, grupos, classificações, parceiro legado).

**Atores.** Usuários internos do escritório (perfis definidos no módulo 11). Não há regra de perfil específica dentro das telas deste módulo, exceto: integrações do `EscritorioForm` só para administrador (`app/control/configuracoes/EscritorioForm.php:390`).

**Menu (`menu.xml`)** — grupo "Pessoas": Clientes (`ClienteList`/`ClienteForm`), Parceiros (`ParceirosHeaderList`/`ParceiroForm` de `app/control/pessoas`), Representantes Legais (`RepresentantesLegaisList`/`RepresentanteLegalForm`), Fornecedores (`FornecedorList`/`FornecedorForm`), Pessoas (`PessoaList`/`PessoasHeaderList`/`PessoaEditHeaderList`, visão geral de todos os papéis), Profissionais (`ProfissionalList`/`ProfissionalForm`), Parte contrária (`ContraparteList`/`ContraparteForm`). Grupo "Configurações": Tipos de profissional, Especialidades, Classificação Parte Contrária, Classificação Clientes, Parceiros (legado, `configuracoes/ParceirosHeaderList`/`ParceiroForm`), Cidades, Estados, Grupos, Escritórios, Cache de CEP.

`app/control/basico/*` (AndamentoAlterEtapaForm, ContratoDateForm, ProcessoPublicacoesForm, ProcessoViewHeaderList, ProcessosFormView*, PublicacaoAlterEtapaForm) **não pertence** a pessoas: são telas de processos/publicações/contratos — ver módulos 04 e 05.

**Padrão de UI (framework, não regra):** todos os formulários abrem numa "cortina" lateral (`adianti_right_panel`, 70% da largura), com botões Salvar / Cancelar (limpa) / Sair (fecha a cortina sem gravar, mantendo filtros — `PessoaContatoAbaTrait.php:188`) / Excluir (cabeçalho) / Fechar.

## 2. Entidades e dados

Tipos conforme o esquema de produção. "PK serial" = `id integer` com sequence.

### 2.1 `pessoa` (model `Pessoa`, `app/model/Pessoa.php`)
Timestamps automáticos `data_criacao`/`data_modificacao` (`Pessoa.php:9-10`); auditoria via `SystemChangeLogTrait` (log de alterações — ver módulo 13).

| Campo | Tipo | Obrig. | Default | Significado |
|---|---|---|---|---|
| id | int PK serial | sim | | Código |
| tipo_pessoa_id | int FK tipo_pessoa | **sim (NOT NULL)** | tela: 1 (Física) | 1=Física, 2=Jurídica (`TipoPessoa.php:9-10`) |
| nome | varchar(255) | **sim (NOT NULL)** | | Sempre em MAIÚSCULAS na tela (`forceUpperCase`) |
| nome_busca | varchar(255) | não | | Nome sem acento, espaços normalizados, MAIÚSCULO. **Só o ClienteForm preenche** (`ClienteForm.php:1067,1564-1572`); usado em buscas de tarefas/contratos |
| email | varchar(255) | não | | E-mail dos Dados cadastrais = e-mail do contato principal (RN-PES-020); minúsculo |
| telefone | varchar(20) | não | | "Telefone principal" = telefone do contato principal; gravado só DDD+número, sem 55 |
| aceita_receber_mensagen_whatsapp | char(1) | sim | 'F' | 'T'/'F'. Consentimento LGPD para lembretes/confirmações (WhatsApp/e-mail) |
| system_users_id | int | não | | Usuário do sistema vinculado (só profissional; único por pessoa) |
| dt_nascimento_abertura | date | não | | Nascimento (PF) ou abertura (PJ) |
| dt_falecimento | date | não | | |
| cpf_cnpj | varchar(14) | não | | **Só dígitos** (RN-PES-001) |
| rg_ie | varchar(15) | não | | RG/CIN (PF) ou Inscrição Estadual (PJ) |
| orgao_emissor | varchar(20) | não | | Órgão emissor do RG (escondido para PJ) |
| sexo_id | int FK sexo | não | | 1=Não informado, 2=M, 3=F (`Sexo.php:9-11`) |
| nacionalidade_id | int FK | não | | Só PF |
| estado_civil_id | int FK | não | | |
| profissao | text | não | | minúsculo (`forceLowerCase`) |
| nit, ctps | varchar(255) | não | | Dados previdenciários/trabalhistas |
| situacao_profissional_id | int FK situacao_profissional | não | | |
| orgao, unidade | varchar(255) | não | | Órgão/unidade onde trabalha (servidor público) |
| observacao | text (HTML) | não | | Editor HTML |
| assinatura | text | não | | Caminho do arquivo de assinatura do profissional (`app/profissional/assinatura`) |
| tratamento | text | não | | Ex.: "Dr.", "Dra." (profissional); prefixa `nome_formatado` |
| tipo_profissional_id | int FK tipo_profissional | não (tela Profissional: sim) | | 1=Advogado (`TipoProfissional.php:12`) |
| orgao_registro_profissional | varchar(30) | não | | Ex.: "OAB/SP" |
| registro_profissional | varchar(255) | não | | Nº OAB etc. |
| usuario | varchar(255) | não | | Login do portal = CPF/CNPJ (RN-PES-005) — ver módulo 11 |
| senha | varchar(255) | não | | Senha do portal, **em texto puro** (ver seção 10) |
| foto | text | não | | Caminho do arquivo (`fotos/`) |
| criacao_user_id / modificacao_user_id | int | não | | Preenchidos pela tela com `TSession userid` |
| chave_aasp | varchar(255) | não | | Chave AASP do profissional (publicações — ver módulo 04) |
| idapchat | int | não | | Id do contato no APChat; **fora do model de propósito** (`2026-10-26-pessoa-idapchat.sql`) — ver módulo 08 |

Campos calculados (`Pessoa.php:2637-2694`): `nome_formatado` = `tratamento + ' ' + nome`; `cor` = cor do vínculo de grupo Profissional (`pessoa_grupo.cor`) ou `#ffffff`; `foto_icone` = foto ou `app/images/favicon.png`; `cpf_cnpj_formatado` = `000.000.000-00` (11 díg.) senão `00.000.000/0000-00`; `rg_ie_formatado` (PF) = `00.000.000-0`; `dt_nasci_formatada` = dd/mm/aaaa.

Hook `onBeforeStore`: CPF/CNPJ reduzido a dígitos (`Pessoa.php:87-92`).

FKs que apontam para `pessoa.id` (esquema): todas **sem ON DELETE** (bloqueiam exclusão) exceto `apchat_contato_log` (CASCADE), `apchat_fila` (SET NULL) e `pessoa_contato.representante_id` (SET NULL). Tabelas: agenda, agenda_profissional, agendamento, atendimento (cliente/profissional), classificacoes_cliente, classificacoes_contraparte, conta (pessoa/profissional), conta_profissional, contraparte, contrato_pessoa, contrato_representante, contrato_repasse, lancamento_profissional, parceiro, pessoa_contato, pessoa_endereco, pessoa_especialidade, pessoa_grupo, pessoa_representantes_legais (as duas colunas), processo.responsavel_id, publicacao_profissional, requisicao_pagamento_cliente (pessoa/entidade_devedora), tarefa_cliente, levantamento_financeiro_repasse, lote_pagamento, parceria_levantamento_participante, repasse_colaborador.

Índices: só `idx_pessoa_idapchat`. **Não há índice em cpf_cnpj, nome, nome_busca, telefone** (ver seção 11).

### 2.2 `pessoa_grupo` (model `PessoaGrupo`)
`id`, `pessoa_id` FK NOT NULL, `grupo_id` FK NOT NULL, `cor varchar(10) default '#ffffff'`. N:N pessoa↔grupo. Sem índice único (pessoa, grupo): unicidade garantida só pelo código. Hook `onAfterStore` cria grupos implícitos (RN-PES-010).

### 2.3 `grupo` (model `Grupo`)
`id`, `nome text NOT NULL`, `cor varchar(10) NOT NULL`, auditoria. Valores fixos usados no código (`Grupo.php:12-17`): 1 PROFISSIONAL, 2 CLIENTE, 3 FORNECEDOR, 4 REPRESENTANTE_LEGAL, 5 CONTRAPARTE, 6 PARCEIRO. Os ids são semânticos — o novo sistema deve semear esses 6 registros com esses ids (ou usar enum).

### 2.4 `pessoa_contato` (model `PessoaContato`)
| Campo | Tipo | Obrig. | Default | Significado |
|---|---|---|---|---|
| id | serial | | | |
| pessoa_id | int FK | sim | | Dono do contato |
| descricao | varchar(255) | não | | "CASA", "CELULAR", "FILHA"… (maiúsculo) |
| telefone | varchar(20) | não | | DDD+número sem 55 quando válido |
| email | varchar(255) | não | | minúsculo |
| principal | char(1) | sim | 'N' | CHECK IN ('S','N') |
| nome | varchar(255) | não | | De quem é o contato (no principal: nome do cadastro) |
| representante_id | int FK pessoa ON DELETE SET NULL | não | | Contato que veio de um representante legal |
| created_at / updated_at | timestamp | | now() | |
| idapchat | int | não | | Id no APChat (fora do model) — módulo 08 |

Índices únicos parciais (`2026-10-26-pessoa-contato-principal.sql`): `uk_pessoa_contato_principal (pessoa_id) WHERE principal='S'` (no máximo 1 principal por pessoa); `uk_pessoa_contato_telefone_principal (regexp_replace(telefone,'\D','','g')) WHERE principal='S' AND telefone<>''` (o mesmo telefone só é principal de uma pessoa). Índice `ix_pessoa_contato_representante`, `idx_pessoa_contato_idapchat`.

### 2.5 `pessoa_endereco` (model `PessoaEndereco`)
`pessoa_id` FK NOT NULL, `cidade_id` FK NOT NULL, `cep varchar(10) NOT NULL` (gravado 8 dígitos), `rua varchar(500) NOT NULL`, `bairro varchar(500) NOT NULL`, `numero varchar(100) NOT NULL`, `complemento varchar(500)`, `principal char(1) default 'F'` (tela grava 'S'/'N'; quando vazio a tela põe 'F' — `ClienteForm.php:647-650`; ver seção 9). Calculados: `cep_formatado` 00000-000; `endereco_completo` = "rua numero complemento, CEP.Bairro bairro, cidade - estado" (`PessoaEndereco.php`).

### 2.6 `pessoa_representantes_legais` (model `PessoaRepresentantesLegais`)
`pessoa_juridica_id` FK NOT NULL (o cliente "representado"; apesar do nome, pode ser PF — ex.: menor/interditado), `representante_id` FK NOT NULL (sempre PF: filtro `tipo_pessoa_id = 1` no combo, `ClienteForm.php:43-44`), `descricao varchar(255) NOT NULL` (ex.: "GERENTE", "SÓCIO", "MÃE"), `principal char(1)` ('S'/'N'), `created_at`.

### 2.7 `pessoa_especialidade`
`pessoa_id`, `especialidade_id` (ambos NOT NULL). N:N profissional↔especialidade.

### 2.8 Tabelas de domínio
- `tipo_pessoa` (`nome`, `sigla`), `sexo` (`nome`), `estado_civil` (`nome`), `nacionalidade` (`nome`), `situacao_profissional` (`nome`): sem tela de manutenção neste módulo (seed).
- `tipo_profissional`: `nome varchar(255) NOT NULL` + auditoria. Id 1 = Advogado (regra RN-PES-031).
- `especialidade`: `descricao text NOT NULL` + auditoria.
- `classificacoes` (classificações de cliente): `nome varchar(255) NOT NULL` + auditoria. Id 1 = SERVIDOR_PUBLICO (`Classificacoes.php:12`). Ligação `classificacoes_cliente (pessoa_id, classificacoes_id)`.
- `classificacoes_contraparte_dados` (catálogo de classificações de parte contrária): `nome varchar(255)` + auditoria. Ligação `classificacoes_contraparte (contraparte_id NULL, pessoa_id NOT NULL, classificacoes_contraparte_dados_id NOT NULL)`; na prática a tela grava só `pessoa_id` (`ContraparteForm.php:792-805`).
- `contraparte` (`processo_id` NOT NULL, `pessoa_id` NOT NULL): vínculo parte contrária ↔ processo (módulo 04). `onBeforeDelete` bloqueia se houver classificacoes_contraparte com esse `contraparte_id` (`Contraparte.php:231-240`).
- `estado`: `nome text NOT NULL`, `sigla char(2) NOT NULL`, `codigo_ibge text`. `Estado::fromIBGE(cod)` (`Estado.php:173`).
- `cidade`: `estado_id` FK NOT NULL, `nome text NOT NULL`, `codigo_ibge text NOT NULL`. `Cidade::fromIBGE` (`Cidade.php:287`).
- `cep_cache`: `cep varchar(12) NOT NULL` (sem índice único!), `codigo_ibge`, `rua`, `cidade`, `bairro`, `uf`, `cidade_id`.
- `parceiro` (legado de convênio/procedimento): `nome text NOT NULL`, `pessoa_id` FK NULL, `percentual double precision`, auditoria. Usado por `escritorio_parceiro`, atendimento/agendamento procedimento e preços (`Parceiro.php:117-150`) — ver módulos 02/03. **Não confundir** com o papel Parceiro (grupo 6).
- `escritorio_parceiro (parceiro_id, escritorio_id)`: convênios aceitos por escritório.
- `escritorio`: `system_unit_id` NOT NULL (unidade do Adianti = multi-escritório, módulo 11), `cidade_id` NOT NULL, `nome`, `cnpj`, `telefone`, `email`, `endereco`, `bairro`, `cep` (todos NOT NULL), `numero`, `complemento`, `logo_documento`, `url_sistema`, `token_apchat`, `url_apchat`, `url_tela_apchat`, `webhook_apchat_chave`, `webhook_apchat_ips`, `url_apmail`, `token_apmail`, `apchat_abrir_app`/`apmail_abrir_app` char(1) default 'N' CHECK S/N, `apmail_email_integracao`. Integrações: módulos 08/09.
- `conta_profissional` (`conta_id`, `pessoa_id`, `percentual`, `valor`, `ordem`): rateio de conta entre profissionais/parceiros — ver módulos 06/07.

## 3. Telas e funcionalidades

### 3.1 Campos comuns a todos os formulários de pessoa (aba "Dados cadastrais")
Presentes em Cliente, Contraparte, Fornecedor, Parceiro, RepresentanteLegal; Profissional tem variação (3.5).

| Campo (rótulo) | Componente | Obrig. | Máscara/regra |
|---|---|---|---|
| Código | texto, somente leitura | | |
| Autoriza receber mensagens pelo WhatsApp/E-mail? (Cliente) / "Receber informações dos seus agendamentos por whatsapp" (Contraparte e demais) | chave liga/desliga verde | | 'T'/'F'; vazio → 'F' |
| Tipo de pessoa | combo (Física/Jurídica), sem opção vazia | **sim** | default Física. Ao mudar: RN-PES-040 |
| Botão Buscar CNPJ | botão | | habilitado só para PJ; abre `ModalBuscarCNPJ` (6.3) |
| Nome | texto, MAIÚSCULO, max 255 | **sim** | botão verde "Verificar homônimo" (RN-PES-042) |
| Telefone principal | texto, max 20 | | máscara JS `(19) 99876-5432`/`(19) 3234-5678` (`app/lib/include/curciol-pessoa-campos.js`); ao sair: RN-PES-024 |
| Email | texto, minúsculo, max 255 | | validador de e-mail |
| Usuário / Senha (Cliente; Contraparte e Representante calculam mas não exibem) | somente leitura | | RN-PES-005 |
| Foto | captura/upload jpg/jpeg/png/gif, 150×150 | | grava em `fotos/` |
| Data de nascimento ↔ "Data de abertura" (PJ) | data dd/mm/aaaa | | |
| CPF ↔ "CNPJ" (PJ) | texto | | máscara `###.###.###-##` / `##.###.###/####-##` |
| RG/CIN ↔ "Inscrição Estadual" (PJ) | texto | | Fornecedor e Parceiro com máscara `##.###.###-A` |
| Órgão emissor | texto | | escondido para PJ |
| Data de falecimento | data | | (não existe no Profissional) |
| Nacionalidade | combo pesquisável | | escondido para PJ |
| Sexo, Estado civil | combos pesquisáveis | | |
| Profissão (minúsculo), NIT, CTPS, Situação (combo situacao_profissional), Órgão, Unidade | | | só Cliente e Contraparte |
| Classificações | check-group (botões, 4 por linha) | | Cliente: tabela `classificacoes`; Contraparte: `classificacoes_contraparte_dados` |
| Observação | editor HTML (160px) | | |

### 3.2 Aba "Endereços" (todos os formulários de pessoa) — grade mestre-detalhe
Campos: CEP* (máscara `99999-999`, max 8) + botão Buscar (RN-PES-050); Cidade* (busca com ≥3 letras, exibe `nome - UF`); Bairro* (max 500); Rua* (max 500); Número* (max 100); Complemento (max 500); Principal (chave S/N). Botão Adicionar valida os campos * com mensagem "<Campo> é obrigatório." (um por linha). Grade: Cidade, CEP (formatado 00000-000), Rua, Bairro, Número, Complemento, Principal (Sim/Não); ações Editar (botão vira "Salvar") e Excluir (remove só da grade). Gravação só no Salvar do rodapé. Regras: RN-PES-052.

### 3.3 Aba "Contatos" (todos os 6 formulários, `PessoaContatoAbaTrait`)
Campos: Nome (MAIÚSCULO, max 255; dica "De quem é o contato…"), Descrição (MAIÚSCULO, max 255, opcional; "Casa, Escritório, Celular, Filha..."), Principal (chave azul S/N), Telefone (max 20, máscara JS), Email (minúsculo, max 255). Texto de ajuda fixo (`PessoaContatoAbaTrait.php:89`). Botão Adicionar (na edição de linha vira "Salvar" e **grava de verdade**: dispara o Salvar do rodapé — `:285-293`). Grade ordenada por `id desc`: Nome, Descrição, Telefone, Email, Principal (Sim/Não), Editar/Excluir. Ao abrir linha principal, o Nome fica travado (readonly). Toast após Adicionar: "Contato incluído na lista. Clique em Salvar, no rodapé, para gravar." Regras completas: RN-PES-020 a RN-PES-030.

Campos ocultos auxiliares do formulário: `apchat_troca_confirmada`, `pessoa_contato_nome_decidido`, `pessoa_contato_email_decidido`, `fechar_ao_salvar`, `retorno_pessoa` (aceito só se casar `^form_\w+$`), `current_tab`. Pré-preenchimento vindo da tela "Contatos sem vínculo" do APChat: parâmetros `apchat_numero` (telefone válido) e `apchat_nome` (só se tiver letra; vira MAIÚSCULO) preenchem Telefone e Nome num cadastro novo (`:170-184`) — ver módulo 08.

### 3.4 ClienteForm (`app/control/pessoas/ClienteForm.php`) — título "Cadastro de cliente"
Abas: Dados cadastrais (3.1 completo), Endereços, Contatos, **Representantes legais**, Contratos (`ContratoClienteList`, só na edição), Atendimentos (`HistoricosAtendimentoCliente`), Processos (`ProcessoSimpleList`, só na edição), Tarefas (`ClienteTarefasSimpleList`). As 4 últimas são sub-telas carregadas sob demanda (módulos 03/04/05/10).

Aba Representantes legais: Descrição* (MAIÚSCULO, max 255, dica "Gerente, Sócio, Proprietário"), Representante* (busca ≥3 letras **só pessoas físicas**), botão "Novo" (abre `RepresentanteLegalForm` com `fechar_ao_salvar=1`), Principal (chave S/N), Adicionar. Grade: Descrição, Representante legal, Principal, Editar/Excluir. Regras RN-PES-060..062.

Parâmetros: `agendamento` (aberto pelo "Visualizar cliente" do agendamento: ao salvar fecha a cortina e recarrega o agendamento — `:1231-1234`, `Navegacao::voltarParaAgendamento`). Após salvar: recarrega o calendário de agendamentos aberto (`:1229`).

Fluxo do onSave: ver 5.1. onDelete: RN-PES-070.

### 3.5 ProfissionalForm — "Cadastro de profissional"
Dados cadastrais: Código; Tipo de pessoa (sem validação obrigatória, default Física); Nome (**sem validador obrigatório na tela**, só NOT NULL no banco — seção 9); **Tipo de profissional*** (combo); **Registro profissional** (numérico sem casas, sem negativo); **Órgão emissor** do registro (dica "Exemplo: OAB/SP"); **Assinatura para documentos** (arquivo, `app/profissional/assinatura`); Telefone principal; Email; **Tratamento** (texto com autocompletar dos valores já usados em `pessoa.tratamento`); Foto (recorte); Data de nascimento, CPF, RG/CIN, Órgão emissor; Nacionalidade, Sexo, Estado civil; Observação. Sem data de falecimento, profissão, classificações, sem consentimento WhatsApp, sem login de portal.
Abas: Dados, Endereços, Contatos, **Especialidades** (lista repetível de combos `Especialidade` por `descricao`, botão remover), **Informações de cadastro** (Usuário do sistema* — combo de `SystemUsers`; Criado em/por, Atualizado em/por; campo `chave_aasp` sem rótulo). Regras RN-PES-031..034.

### 3.6 FornecedorForm — "Cadastro de fornecedor"
Dados (sem consentimento, profissão/NIT/CTPS/situação/órgão/unidade/classificações), Endereços, Contatos, Informações de cadastro (criado/atualizado em/por). RG com máscara `##.###.###-A`. Sem login de portal e sem `exigirDocumentoValido` (mas aplica TCPF/TCNPJValidator). Grupo 3.

### 3.7 ParceiroForm (`app/control/pessoas/ParceiroForm.php`, form `form_Parceiro`) — "Cadastro de parceiro"
Igual ao Fornecedor (máscara RG `##.###.###-A`), grupo 6. Lista: `ParceirosHeaderList` (pessoas).

### 3.8 ContraparteForm — "Cadastro de parte contraria"
Dados completos como Cliente (inclusive profissão etc.), classificações de parte contrária; abas Endereços, Contatos, Informações de cadastro, Processos (`ProcessoSimpleList` com parâmetro `chave`). Gera login de portal (`:776`) — seção 12. Grupo 5. Também valida `MensagemAgendadaService::exigirCadastroDoCliente` (RN-PES-081).

### 3.9 RepresentanteLegalForm — "Cadastro de representante legal"
CPF com máscara fixa `###.###.###-##`; Nome* ("Nome do Representante"); abas Dados, Endereços, Contatos, **Linha do Tempo** (`PessoaRepresentanteLegalTimeLine`: de quem é representante), Informações de cadastro. Gera login de portal. Grupo 4. Pode ser aberto de dentro do Cliente (`fechar_ao_salvar`).

### 3.10 Listas
`ClienteList`, `ProfissionalList`, `FornecedorList`, `ContraparteList`, `RepresentantesLegaisList`, `ParceirosHeaderList` — fixam o grupo com `id IN (SELECT pessoa_id FROM pessoa_grupo WHERE grupo_id = N)` (`ClienteList.php:118-119`). Exemplo ClienteList:
- Filtros do formulário: Nome, Tipo de pessoa, CPF/CNPJ, Email, Telefone; filtros por coluna (nome_col, cpf_cnpj_col, telefone_col, email_col, tipo_pessoa_nome); filtro global (nome OU telefone OU CPF).
- Nome: `unaccent(nome) ILIKE %texto sem acento%` (no filtro de coluna os espaços viram `%`). CPF: compara só dígitos com ILIKE (se o texto não tem dígitos, busca o texto sem acento). Email: unaccent ILIKE. Telefone: RN-PES-028.
- Colunas: Código (70px), Nome, CPF ou CNPJ (formatado), Telefone (formatado), Email, Tipo de pessoa. Ação Editar (abre o form na cortina). Exportar CSV/PDF/XLS (colunas da grade).
- `PessoaList`/`PessoasHeaderList`: todas as pessoas, com filtro por "cadastro" (grupo) e coluna que lista os grupos de cada pessoa (N+1: `PessoaList.php:150-154`).
- `PessoaEditHeaderList`: lista com **edição direto na célula** (`onSaveInline`, `:940`): CPF/CNPJ (só dígitos + validação), RG (formato), consentimento (RN-PES-081), telefone/e-mail (passa pelo contato principal RN-PES-020); demais colunas gravam sem validação (seção 10).
- `PessoaConsultaFormView`: visualização de cadastro existente aberto pelo "Verificar homônimo" (RN-PES-042), com o grupo novo pretendido em sessão (`nova_pessoa_grupo`).

### 3.11 Telas de configuração (`app/control/configuracoes`)
Padrão: lista "HeaderList" (filtro, colunas, editar, excluir com "Deseja realmente excluir?") + form simples com Criado/Atualizado em/por somente leitura.

| Tela | Campos (* obrigatório) | Observações |
|---|---|---|
| TipoProfissionalForm/List | Nome* | id 1 = Advogado (não excluir/renomear) |
| EspecialidadeForm/HeaderList | Descrição* | |
| ClassificacaoClienteForm/HeaderList | Nome* ("Classificação") | tabela `classificacoes` |
| ClassificacoesContraparteDadosForm/HeaderList | Nome* | exclusão bloqueada se usada (RN-PES-072) |
| CidadeForm/HeaderList | Nome*, Código do IBGE*, Estado* (combo) | |
| EstadoForm/HeaderList | Nome*, Código do IBGE*, Sigla* (máscara `AA`) | |
| GrupoForm/HeaderList | Nome*, Cor* (seletor de cor) | ids 1–6 são fixos no código |
| CepCacheHeaderList | lista/exclusão do cache | |
| ParceiroForm/ParceirosHeaderList (legado) | Nome*, Pessoa (busca), Percentual (numérico) | tabela `parceiro` |
| EscritorioForm/EscritoriosList | Nome*, Unidade* (SystemUnit), CNPJ* (máscara + TCNPJValidator), Telefone*, E-mail* (validador), CEP* + Buscar, Cidade*, Bairro*, Endereço*, Número, Complemento, Logo para documentos (arquivo), URL do sistema, Convênios* (lista de parceiros, `TRequiredListValidator`), assinatura de e-mail (arquivo + remover), configuração SMTP (host, auth, usuário, senha, remetente, porta), APChat/APMail (URL, token em campo senha, testar) | Criar escritório chama `EscritorioService::criaTemplatesPadroes` (RN-PES-090). Integrações: só administrador (`:390`); ver módulos 08/09 |

## 4. Regras de negócio

### Documentos e duplicidade
**RN-PES-001 — CPF/CNPJ só com números.** Qualquer gravação de `pessoa` remove não-dígitos de `cpf_cnpj` (hook do model). Telas também limpam antes. Fonte: `Pessoa.php:87-92`; migração `2026-10-23-cpf-cnpj-so-numeros.sql`. Exibição sempre formatada.

**RN-PES-002 — Tipo de pessoa deduzido.** Se `tipo_pessoa_id` vazio e CPF/CNPJ tem 11 dígitos → Física; 14 → Jurídica. Fonte: `ClienteForm.php:973-976` (idem nos 6 forms).

**RN-PES-003 — CPF/CNPJ válido.** Preenchido: precisa ter 11 ou 14 dígitos ("CPF/CNPJ inválido: informe 11 dígitos (CPF) ou 14 dígitos (CNPJ).") e dígitos verificadores corretos ("CPF inválido: confira os números digitados." / "CNPJ inválido: …"). Todos os dígitos iguais = inválido. Algoritmo CPF: para t=9,10: s=Σ d[i]·(t+1−i); dv=((10·s) mod 11) mod 10. CNPJ: pesos [5,4,3,2,9,8,7,6,5,4,3,2] e [6,5,4,3,2,9,8,7,6,5,4,3,2]; r=s mod 11; dv = r<2 ? 0 : 11−r. Exemplo fictício válido: CPF 111.444.777-35. Além disso, PF valida com TCPFValidator e PJ com TCNPJValidator (CPF numa PJ é recusado). Fonte: `PessoaLoginService.php:63-73,104-127`; `ClienteForm.php:979,1059-1065`. Obs.: Fornecedor/Parceiro/Profissional não chamam `exigirDocumentoValido`, só os validadores por tipo.

**RN-PES-004 — Identificação mínima no cadastro NOVO** (12/11/2026). Só quando `id` vazio: PF sem CPF e sem RG/CIN → "Informe o CPF ou o RG/CIN."; PJ sem CNPJ → "Informe o CNPJ.". Edição de cadastro antigo não exige. Os 6 forms. Fonte: `PessoaDocumentoService.php:32-45`; teste `tests/pessoas/PessoaDocumentoTest.php`. O cadastro "completo" (endereço, documentos) só é exigido para iniciar atendimento de agendamento — `AgendamentoService::pendenciasCadastro`, ver módulo 02.

**RN-PES-005 — RG/CIN.** Só PF; vazio pode. Remove espaço, ponto, hífen e barra; válido se casar `^[A-Za-z]{0,2}\d{5,13}[0-9A-Za-z]?$` e tiver algum dígito 1–9. Mensagem "RG/CIN inválido: confira os números digitados.". PJ: Inscrição Estadual livre (ex.: "ISENTO"). Válidos: `12.345.678-X`, `MG-12.345.678`, `123.456.789-09` (CIN). Inválidos: `abc`, `SSP123456`, `1234`, `00.000.000-0`, `12345A678`. Fonte: `PessoaDocumentoService.php:11-25`; testes.

**RN-PES-006 — Usuário do portal = CPF/CNPJ** (Cliente, Contraparte, Representante legal). Ao salvar: `usuario` = dígitos do documento se válido E compatível com o tipo (PF→11, PJ→14, sem tipo→qualquer); senão NULL. `senha`: mantém a gravada no banco (o valor do formulário é ignorado); se há usuário e não há senha → gera senha aleatória de 12 caracteres com ≥1 minúscula, ≥1 maiúscula, ≥1 dígito, ≥1 especial, dos conjuntos `abcdefghijkmnpqrstuvwxyz`, `ABCDEFGHJKLMNPQRSTUVWXYZ`, `23456789`, `!@#%+=?-`, embaralhada (Fisher-Yates, `random_int`). Usuário e senha não são editáveis na tela. Fonte: `PessoaLoginService.php:28-50,80-102`; `ClienteForm.php:1075-1076`; migração `2026-10-17-usuario-igual-cpf.sql`. Login do portal: ver módulo 11.

**RN-PES-007 — Duplicidade de CPF/CNPJ** (todos os 6 forms; X = papel da tela). Se outro cadastro (id ≠ atual) tem os mesmos dígitos: se ele já está no grupo X → pergunta "Este CPF já está cadastrado como cliente. Deseja editar o cadastro existente?" (Sim abre o existente); senão → "Este CPF já está cadastrado. Deseja adicionar como cliente?" (Sim cria `pessoa_grupo` X na pessoa existente, toast "Registro salvo", volta à lista). Para PJ, texto com "CNPJ". O salvar é interrompido (nada gravado). Comparação por `regexp_replace(cpf_cnpj,'\D','','g')`. Fonte: `ClienteForm.php:983-1018,1514-1547`. Rótulos por tela: "cliente", "parte contraria", "fornecedor", "parceiro", "profissional", representante legal.

**RN-PES-008 — Duplicidade de RG/IE.** Mesma lógica com `rg_ie` comparado **literalmente** (sem normalizar pontuação): "Este RG/CIN já está cadastrado…" (PF) / "Esta Inscrição Estadual já está cadastrada…" (PJ). Fonte: `ClienteForm.php:1021-1055`. Observação: RG "12.345.678-9" e "123456789" não são considerados iguais (seção 9).

**RN-PES-009 — Duplicidade de registro profissional** (Profissional). Se `registro_profissional` e `orgao_registro_profissional` preenchidos e outra pessoa tem o mesmo par → "Este registro profissional já está cadastrado. Deseja editar o cadastro existente?" (só a opção editar). Fonte: `ProfissionalForm.php:729-744`.

### Grupos (papéis)
**RN-PES-010 — Grupos implícitos.** Ao gravar um vínculo `pessoa_grupo`: Profissional(1) ⇒ cria também Parceiro(6) e Fornecedor(3); Parceiro(6) ⇒ cria Fornecedor(3); só cria se a pessoa ainda não tem o grupo. Não é recursivo além disso (mas o Parceiro criado pelo Profissional dispara de novo o hook, que acha Fornecedor já existente). Regra do escritório de 20/10/2026. Fonte: `PessoaGrupo.php` (`GRUPOS_IMPLICITOS`, `onAfterStore`); migração `2026-10-20-grupos-profissional-parceiro-fornecedor.sql`; teste `tests/levantamento/GruposPessoaTest.php` ("profissional vira parceiro e fornecedor", "parceiro vira fornecedor", "cliente continua só cliente", "sem vínculo repetido").

**RN-PES-011 — Grupo do formulário no cadastro novo.** Cliente/Contraparte/Fornecedor/Parceiro/Representante: cria o vínculo do grupo da tela só quando `id` estava vazio. Profissional: cria o grupo Profissional se a pessoa ainda não o tem (também na edição), sem tirar os outros (26/10/2026). Fonte: `ClienteForm.php:1199-1205`; `ProfissionalForm.php:813-820`.

**RN-PES-012 — Representante vinculado ganha o grupo Representante legal** (se ainda não tem), ao gravar a aba Representantes legais do Cliente. Fonte: `ClienteForm.php:1163-1176`.

**RN-PES-013 — Classificações.** Ao salvar Cliente: apaga todas as `classificacoes_cliente` da pessoa e recria as marcadas. Idem Contraparte com `classificacoes_contraparte`. Fonte: `ClienteForm.php:1122-1135`; `ContraparteForm.php:792-805`.

### Contato principal, telefones e e-mails (regras de 27/10/2026 e 05/11/2026)
**RN-PES-020 — Dados cadastrais ⇔ contato principal.** `pessoa.telefone` e `pessoa.email` são sempre o telefone e o e-mail do contato com `principal='S'`. Principal **não é obrigatório**; no máximo 1 por pessoa; o mesmo telefone só pode ser principal de uma pessoa (índices únicos); o mesmo telefone pode estar em várias pessoas como não principal. Fonte: `PessoaContatoService.php:2-14`. (A spec de 26/10 previa principal obrigatório e só telefone — foi revista; vale o código.)

**RN-PES-021 — Telefone válido** (regra do APChat). Tirar não-dígitos e zeros à esquerda; se 12 ou 13 dígitos começando com 55, tirar o 55; precisa ter 10 ou 11 dígitos; DDD = dois dígitos de 1 a 9; com 11 dígitos o 3º dígito precisa ser 9. Gravado como DDD+número (sem 55). Exemplos: "(19) 99876-5432"→19998765432; "+55 19 3234-5678"→1932345678; "19 8876-54321"(11 díg. sem 9)→inválido; "123"→inválido. Mensagem: "Telefone inválido. Informe o DDD e o número (celular com 11 dígitos, começando com 9).". Telefone dos Dados inválido **bloqueia o salvar**; vazio pode. Fonte: `APChatContactService.php:1005-1031`; `PessoaContatoService.php:17,27-55`. Formatação: 11 díg. `(DD) 9XXXX-XXXX`, 10 díg. `(DD) XXXX-XXXX`, outro: só dígitos (`:38-44`).

**RN-PES-022 — Contato da grade (Adicionar).** Exige telefone ou e-mail ("Informe o telefone ou o e-mail do contato."); telefone preenchido válido; e-mail válido. Marcado principal com telefone que já é principal de outra pessoa → erro "O telefone (19) 99876-5432 já é o contato principal de FULANO (código 123). Ele pode ser salvo aqui só como contato não principal.". Nome: no principal = nome do cadastro em maiúsculo; no não principal vazio = nome da pessoa que tem o número como principal (se houver). Descrição vazia → NULL. Fonte: `PessoaContatoAbaTrait.php:312-371`.

**RN-PES-023 — Nome digitado diferente do dono do número.** Contato não principal, com nome digitado, cujo número (novo ou alterado na edição) é principal de outro cadastro com nome diferente → pergunta "Encontramos o contato <b>NOME</b> com o número <b>(xx) …</b>. Qual nome deseja usar neste contato?" com botões "Usar <nome encontrado>" / "Manter <nome digitado>" (rótulos truncados em 35 caracteres). A resposta continua a ação (Adicionar ou Salvar). Fonte: `PessoaContatoAbaTrait.php:377-435`.

**RN-PES-024 — Avisos ao sair do campo.** Telefone principal (Dados): inválido → toast de erro; principal de outra pessoa → aviso "…Ao salvar, ele fica na aba Contatos como não principal e o Telefone principal fica vazio.". Telefone do contato: inválido → toast; nome vazio e não principal e número de outra pessoa → preenche o nome do dono (só se o campo ainda tiver esse número e o nome continuar vazio). Fonte: `PessoaContatoAbaTrait.php:594-654`.

**RN-PES-025 — Trocar o principal na grade.** Marcar um contato como principal desmarca o anterior (vira 'N', perde o nome — fica sem o nome do cliente) e copia telefone/e-mail para os Dados na hora. Se o anterior tinha e-mail diferente do novo → pergunta "O contato principal atual (xx)… tem o e-mail X. Esse e-mail vai para o novo contato principal ou continua no contato anterior?" (+ "Se for para o novo, o e-mail Y dele passa para o contato anterior." ou "…o contato anterior, que só tem esse e-mail, será excluído.") com "Levar para o novo principal" / "Manter no contato anterior". Levar: novo recebe o e-mail do anterior; anterior recebe o e-mail do novo (ou fica sem; sem telefone nem e-mail é removido). Fonte: `PessoaContatoAbaTrait.php:438-516,680-718`; testes ContatoRegrasTest.

**RN-PES-026 — Salvar com contato digitado e não adicionado.** O contato digitado na aba entra junto no Salvar do rodapé, com as mesmas regras (antes era perdido). Fonte: `PessoaContatoAbaTrait.php:524-589` (commit 02bb588).

**RN-PES-027 — Acerto no salvar** (`PessoaContatoService::aplicarPrincipal`, dentro da transação, depois de gravar pessoa e grade; a grade é gravada após desmarcar todos os principais para não bater no índice). Com `antes` = estado lido com `SELECT … FOR UPDATE` no início:
1. Mais de um principal → "Selecione apenas um contato como principal!".
2. Há principal e (a grade mudou o principal/telefone/e-mail OU os Dados não mudaram) → vale a grade: principal precisa ter telefone ou e-mail, telefone válido e não ser principal de outra pessoa; Dados recebem telefone/e-mail dele; sem nome, recebe o nome da pessoa.
3. Há principal e só os Dados mudaram: Dados sem telefone e sem e-mail → o contato deixa de ser principal; telefone novo livre → o principal recebe o novo telefone/e-mail; telefone novo é principal de outra pessoa → o principal antigo vira não principal e segue para 5.
4. Não há principal mas havia antes e os Dados não mudaram (principal excluído/desmarcado na grade) → Dados ficam vazios.
5. Sem principal e Dados com telefone/e-mail: se o telefone é principal de outra pessoa → cria/usa contato não principal com o nome do dono, Telefone principal fica vazio, e se houver e-mail o principal fica só com o e-mail; aviso "O telefone … já é o contato principal de … (código N): foi salvo na aba Contatos como não principal e o Telefone principal ficou vazio.". Senão escolhe contato "compatível" (tem o telefone e/ou e-mail dos Dados e nada diferente; prefere o que bate os dois, depois o do telefone, depois o mais antigo; ignora contatos de representante); se não houver mas existe contato com o mesmo telefone e outro e-mail, ele vira principal com o e-mail dos Dados e o e-mail antigo vai para um novo contato só com ele; senão cria contato principal com o nome da pessoa (descrição vazia).
6. O principal sempre fica com o nome atual do cadastro; ao trocar de principal, contatos não principais com o nome do cadastro (atual ou anterior) ficam sem nome.
7. Propagação: as cópias do número do principal em **outras pessoas** (não principais) acompanham mudança de telefone e de nome (descrição não), achadas pelo número antigo (com/sem 55) ou pelo `idapchat`; quem tem o número que virou principal recebe o nome. Telefone mudou → `idapchat` das cópias zerado.
Comparação de e-mail: minúsculo e sem espaços. Fonte: `PessoaContatoService.php:279-386,455-711`; testes ContatoPrincipalTest.

**RN-PES-028 — Pesquisa por telefone nas listas.** Texto com dígitos: acha pessoas com o número em `pessoa.telefone` **ou em qualquer contato** (LIKE %dígitos%; se ≥12 dígitos começando com 55, também sem o 55). Sem dígitos: `unaccent(telefone) ILIKE`. Quando o telefone é o único filtro, quem tem o número como principal vem primeiro. Coluna Telefone mostra só o principal. Fonte: `PessoaContatoService.php:407-449`.

**RN-PES-029 — Contatos dos representantes legais (só Cliente).** Depois do acerto, para cada representante vinculado que tem contato principal: o contato da pessoa já ligado a ele, ou um não principal sem representante com o mesmo telefone/e-mail, passa a ser dele (nome do representante, `representante_id`, completa telefone/e-mail, mantém descrição ou usa a descrição do vínculo); senão cria contato não principal (descrição = descrição do vínculo). Representante sem contato principal não gera contato. Representante desvinculado → seus contatos não principais saem. Fonte: `PessoaContatoService.php:533-603`.

**RN-PES-030 — Troca de número (APChat).** Se algum contato existente mudou de número (variante com/sem nono dígito não conta; incluir número novo não é troca) o salvar é desfeito e aparece aviso obrigatório "Você está trocando o número X por Y…" (lista outras pessoas com o número; explica que no APChat o histórico passa para o número novo) com "Confirmar a troca"/"Cancelar"; confirmando, salva de novo com `apchat_troca_confirmada=1`, zera `idapchat` dos contatos trocados e registra a troca para o APChat. Fonte: `PessoaContatoAbaTrait.php:834-848`; `PessoaContatoService.php:158-243`. Detalhe da sincronização: módulo 08.

### Profissional
**RN-PES-031** — Tipo de profissional = Advogado (id 1) exige Registro profissional ("O campo Registro profissional é obrigatório.") e Órgão emissor ("O campo Orgão emissor é obrigatório."). Fonte: `ProfissionalForm.php:639-646`.
**RN-PES-032** — Usuário do sistema obrigatório e único: outra pessoa com o mesmo `system_users_id` → "Já existe uma pessoa vinculado com o usuário do sistema informado" (rollback). Fonte: `ProfissionalForm.php:110,822-834`.
**RN-PES-033** — Especialidades: lista repetível gravada em `pessoa_especialidade` (substitui o conjunto). Fonte: `ProfissionalForm.php:785-789`.
**RN-PES-034** — Cor do profissional (agenda) = `pessoa_grupo.cor` do vínculo Profissional (`Pessoa.php:2645-2663`); default `#ffffff`.

### Consentimento (LGPD)
**RN-PES-080 — Tirar autorização no Cliente.** Se estava 'T', passa a não 'T' e há mensagens agendadas pendentes do cliente: o salvar é desfeito e pergunta (título "Lembrete agendado", botões "Tirar a autorização"/"Manter a autorização"; texto de `MensagemAgendadaService::perguntaAoTirarAutorizacao`, singular/plural). Confirmado: salva e cancela os lembretes pendentes (com motivo). Manter: a chave volta marcada, nada gravado. Fonte: `ClienteForm.php:1101-1120,1454-1466`; teste AutorizacaoClienteFormTest. Detalhe: módulo 02/08.
**RN-PES-081** — Nas outras telas (Contraparte, Representante) e na edição em lista: tirar a autorização de quem tem lembrete agendado é bloqueado: "Este cliente tem lembrete agendado. Para tirar a autorização, use o cadastro do cliente." Fonte: `MensagemAgendadaService.php:190-203`.

### Endereços
**RN-PES-050 — Busca de CEP.** 8 dígitos ("CEP inválido: informe os 8 números."). Procura em `cep_cache`; senão consulta ViaCEP; resposta ilegível/sem rede → "Não foi possível consultar o CEP agora. Tente de novo ou preencha o endereço à mão."; `erro` → "CEP não encontrado.". Acha a cidade pelo código IBGE; se não existir, cria (e cria o estado pelo código IBGE de 2 dígitos se preciso) e grava no cache. Preenche Cidade, Bairro, Rua. Fonte: `CEPService.php:20-87`; teste ClienteVoltarAgendamentoTest.
**RN-PES-052 — Endereço principal.** Se a grade tem endereços: exatamente um principal ("Selecione apenas um endereço como principal!" / "Selecione algum endereço como principal!"). Sem endereços: salva. Fonte: `ClienteForm.php:1180-1191` (Profissional só bloqueia >1 — `ProfissionalForm.php:794-802`, mesmo efeito).

### Representantes legais
**RN-PES-060** — Se houver representantes, exatamente um principal ("Se houver representantes, é necessário selecionar exatamente um como principal!"). Fonte: `ClienteForm.php:1151-1161`.
**RN-PES-061** — Representante deve ser pessoa física (filtro do combo). Fonte: `ClienteForm.php:43-44`.
**RN-PES-062** — Botão "Novo" abre o cadastro de representante; ao salvar, a cortina fecha e volta ao cliente (`fechar_ao_salvar`). Fonte: `ClienteForm.php:181`; `Navegacao.php:60-68`.

### Exclusão (o que impede e o que cascateia)
**RN-PES-070 — Excluir pelo formulário** (pergunta "Deseja realmente excluir?"). Bloqueios por tela:
- Cliente: tem agendamento ("Esse cliente já possui agendamento e não pode ser removido!"), contas (`conta.pessoa_id`: "…possui contas vinculadas…"), representantes legais como representado ("…possui representantes legais…"). `ClienteForm.php:1267-1277`.
- Profissional: tem agenda ("Esse profissional possui uma agenda…"), contas. `ProfissionalForm.php:879-885`.
- Fornecedor, Parceiro: contas. Contraparte: representantes legais. Representante: vinculado a alguma pessoa ("Esse representante está vinculado a uma empresa e não pode ser removido!").
- Se a pessoa tem **mais de um grupo**: só remove o vínculo do grupo da tela (a pessoa continua). Se tem 1 grupo (ou nenhum): apaga `pessoa_grupo`, todos os contatos (guardando os números para o APChat), endereços e a pessoa. Depois do commit: `APChatContactService::aposExcluirPessoa` (módulo 08). Toast "Registro excluído" e volta/fecha a cortina.
- Outras referências (atendimento, processo, contrato, classificações, especialidades, tarefas…) **não são verificadas**: o banco recusa (FK sem cascade) e o usuário vê o erro do banco (seção 9).
**RN-PES-072** — Classificação de parte contrária em uso não pode ser excluída: "Não é possível deletar este registro pois ele está sendo utilizado em outra parte do sistema". Fonte: `ClassificacoesContraparteDados.php:178-186`.

### Outras
**RN-PES-040 — Campos conforme tipo de pessoa.** Física: mostra CPF (máscara CPF) e Nacionalidade, Órgão emissor; rótulos "CPF", "RG/CIN", "Data de nascimento"; Buscar CNPJ desabilitado. Jurídica: rótulos "CNPJ", "Inscrição Estadual", "Data de abertura"; máscara CNPJ; esconde Nacionalidade e Órgão emissor; Buscar CNPJ habilitado. Outro/vazio: esconde CPF e Nacionalidade. Fonte: `ClienteForm.php:1398-1451`.
**RN-PES-042 — Verificar homônimo.** Cadastro novo com nome: se existe pessoa com nome **exatamente igual** → "Nome já cadastrado, deseja visualizar?" (Sim abre `PessoaConsultaFormView` do existente com o grupo pretendido); senão toast "Nome não cadastrado", desabilita o botão e foca o telefone. Não bloqueia o salvar. Fonte: `ClienteForm.php:577-610`.
**RN-PES-090 — Escritório novo** recebe templates padrão (e-mail de confirmação e lembrete, WhatsApp de confirmação SIM/NÃO, lembrete e respostas SIM/NÃO, todos `readonly='T'`, habilitados), com categorias e fluxo de confirmação. Fonte: `EscritorioService.php:5-109`. Conteúdo: ver módulo 08.
**RN-PES-091 — Após salvar** a cortina reabre o registro na mesma aba (`Navegacao::continuarNoRegistro`); com `fechar_ao_salvar` fecha e, se `retorno_pessoa` = nome de formulário, seleciona a pessoa nova no campo `pessoa_id` da tela de baixo (ex.: "+ Cliente" da conta). Fonte: `Navegacao.php:60-95`.
**RN-PES-092 — APChat após commit.** Toda pessoa salva com telefone válido é enviada ao APChat (sem olhar consentimento); falha nunca desfaz o cadastro, só mostra aviso. Fonte: `ClienteForm.php:1215-1226`. Ver módulo 08.

## 5. Fluxos de trabalho e máquinas de estado

### 5.1 Salvar cadastro de pessoa (ordem exata, Cliente)
```mermaid
flowchart TD
A[Abrir transação; validar campos obrigatórios] --> B[Limpar telefone e CPF; deduzir tipo]
B --> C[Identificação mínima se novo; CPF/CNPJ válido]
C --> D{CPF/CNPJ ou RG/IE duplicado?}
D -- sim --> D1[Pergunta editar existente / adicionar ao grupo; para]
D -- não --> E[RG válido; TCPF/TCNPJ; nome_busca; login/senha do portal]
E --> F[Telefone dos Dados válido; estadoAtual FOR UPDATE]
F --> G{Tirou consentimento com lembrete?}
G -- sim e não confirmado --> G1[Rollback; pergunta; para]
G -- não/confirmado --> H[Gravar pessoa; cancelar lembretes se confirmado]
H --> I[Classificações; foto; representantes + grupo Rep. legal]
I --> J[Contatos: grade + acerto principal + contatos de representantes]
J --> K{Troca de número sem confirmação?}
K -- sim --> K1[Rollback; aviso; para]
K -- não --> L[Endereços: 1 principal; gravar]
L --> M[Grupo Cliente se novo; COMMIT]
M --> N[APChat; refetch agenda; reabrir/fechar cortina]
```
Qualquer exceção: mensagem de erro e rollback total. Teste `CadastroRollbackTest`: erro depois dos contatos não deixa id nem transação; salvar de novo cria uma só pessoa com o grupo e um contato.

### 5.2 Papéis
Não há status. "Estados" de uma pessoa = conjunto de grupos. Transições: adicionar grupo (cadastro novo pela tela do papel, "adicionar como X" na duplicidade, vínculo como representante, grupos implícitos); remover grupo (Excluir na tela do papel quando há mais de um grupo).

## 6. Integrações e processos automáticos
- **ViaCEP** `GET https://viacep.com.br/ws/{cep}/json/`, timeout 10 s, sem autenticação, sem retentativa; cache permanente em `cep_cache` (`CEPService.php:9-10,90-101`). Trocou a API antiga em 05/11/2026 (licença).
- **Consulta de CNPJ** (`CNPJService` → `BuilderCNPJService`, `app/service/builder/`): retorna dados do CNPJ e busca a cidade pelo CEP; erro grava `api_error (url, error_message)` e retorna null. `ModalBuscarCNPJ` preenche nome, telefone, CPF/CNPJ e endereço nos campos informados no parâmetro `campo`.
- **APChat** (contato, troca de número, exclusão, trigger APChat→Curciol que atualiza `pessoa`/contato principal por `idapchat`): ver módulo 08. Docs: `docs/contatos-producao/apchat-trigger-curciol-v2.sql`.
- **Normalização de contatos em produção** (`docs/contatos-producao/normalizar-contatos*.php`, fases 1–4, executadas uma vez): telefone válido nos Dados e 1 contato igual → marca principal; sem contato → cria principal; repetido → principal = mais antigo sem descrição; casos inválidos ficaram para revisão manual. Para a migração de dados do novo sistema, reaplicar as regras de RN-PES-027.
- Sem cron neste módulo.
- `FakeDataService`: gerador de dados de teste (2.000 agendamentos aleatórios de 2022 com procedimentos/materiais). Não usado por nenhuma tela; não migrar.
- `LogoSistemaService`: HTML dos ícones APChat (PNG) e APMail (SVG azul `#13799C`) do topo; `TextService`: `slug()` e `toBRL()` (número com 2 casas, vírgula decimal, ponto de milhar); `TratamentosService`: `removerAcentos` (NFD sem marcas, cobre ç; igual ao `unaccent` do banco) e `expandirAcentos` (letra → classe regex com variantes acentuadas). Utilitários gerais.

## 7. Permissões, visibilidade e multi-escritório
- Cadastro de pessoas é **global**: não há filtro por escritório/unidade nas listas nem no form (todas as unidades veem todas as pessoas). O escritório (`escritorio.system_unit_id`) só separa agendas/contas/templates (módulos 02, 06, 08).
- Acesso às telas pelo controle de permissão do Adianti por classe (módulo 11). Não há checagem por ação (ex.: excluir) nas telas.
- Pessoa com login (`usuario`/`senha`) acessa o portal do cliente: ver módulo 11. Hoje Contraparte e Representante legal também recebem login (dúvida 12.1).

## 8. Relatórios e exportações
Listas de pessoas: exportação CSV, PDF e XLS da grade com os filtros aplicados (colunas da grade). Sem totais ou agrupamentos.

## 9. Casos de borda e comportamentos não óbvios
- O mesmo número pode estar em várias pessoas como não principal ("MÃE" no cadastro da filha); só uma pessoa o tem como principal.
- Nono dígito: na troca de número, 1998765432 ↔ 19998765432 não é troca (`APChatContactService::variantes`); mas para "mesmo número" no principal/duplicidade a comparação é exata.
- Representantes legais: o nome da tabela diz "pessoa_juridica", mas o representado pode ser PF.
- `pessoa_endereco.principal` tem default 'F' no banco e a tela grava 'F' se a chave vier vazia, mas a validação conta 'S'; dados podem ter S/N/F/T. Normalizar para boolean.
- `nome_busca` só é mantido pelo ClienteForm: pessoas criadas/alteradas nas outras telas, na edição em lista ou por importação ficam com `nome_busca` desatualizado/vazio, e buscas de tarefa/contrato por `nome_busca` não as acham. **Bug.** Recomendação: coluna gerada ou calculada sempre no serviço.
- `rg_ie` é varchar(15), mas a validação aceita até 16 caracteres sem pontuação e o valor é gravado **com** a pontuação digitada (ex.: "MG-12.345.678-90" tem 16) → erro do banco. Recomendação: gravar normalizado ou aumentar.
- Duplicidade de RG compara texto literal; RG com/sem pontuação não é detectado.
- Homônimo compara nome exato (não usa unaccent).
- Exclusão: Cliente não apaga `classificacoes_cliente`; Profissional não apaga `pessoa_especialidade`; nenhuma tela verifica atendimentos, processos, contratos, tarefas → exclusão falha com erro de FK do banco mostrado cru. Recomendação: checar todas as referências e mostrar mensagem clara (ou soft delete).
- Excluir pessoa com mais de um grupo pela tela de um papel **não** verifica os bloqueios do outro papel (só remove o vínculo), correto; mas os bloqueios (ex.: "cliente tem agendamento") são aplicados mesmo quando só o vínculo seria removido.
- `ProfissionalForm`, `FornecedorForm` e `ContraparteForm` leem `$param['key']` no onDelete (Cliente lê `id`); como o botão Excluir do cabeçalho não leva `key`, a exclusão nessas telas provavelmente não funciona ou opera sobre id nulo (não testado; verificar em homologação). Recomendação: excluir sempre pelo id do registro aberto.
- `ProfissionalForm` não tem validador de Nome nem de Tipo de pessoa (NOT NULL no banco → erro cru).
- Contraparte/Representante geram senha de portal; Cliente mostra a senha em claro no formulário (somente leitura).
- Edição direto na lista (`PessoaEditHeaderList`) alterando CPF **não recalcula o `usuario`** do portal e não verifica duplicidade.
- Transação travada com `FOR UPDATE` evita duplo clique criando dois principais (`PessoaContatoService.php:108-112`).
- Histórico git relevante: b9c7448/52c8df0 (contato principal 26/10), a0d3942 (regras revistas 27/10: e-mail sincronizado, principal não obrigatório, telefone único como principal), e9c0134 e aa9273f (telefone de outro e e-mail preservado), 7be33aa (troca de número APChat 03/11), 1765968 (nome acompanha), 02bb588/6b92d53/fe0cec0 (05/11: contato digitado não se perde, pergunta do e-mail e do nome, pesquisa em todos os contatos).

## 10. Vulnerabilidades e riscos de segurança

| Severidade | Descrição | Arquivo:linha | Recomendação |
|---|---|---|---|
| Crítica | `unserialize(base64_decode($param['__row__data']))` e `$param['_builder_field_options']` vindos do navegador: injeção de objeto PHP | `PessoaContatoAbaTrait.php:442,560,666,684,725,764`; `ClienteForm.php:816,855,890,925`; `PessoaEditHeaderList.php:~952` | Grades enviadas como JSON validado por schema (zod); nunca desserializar entrada |
| Alta | Edição em lista grava qualquer coluna informada em `column` (`$object->$column = $value`), inclusive `senha`, `usuario`, `system_users_id`, `tipo_pessoa_id` | `PessoaEditHeaderList.php:~1000` | Lista branca de colunas editáveis + mesmas regras do formulário |
| Alta | Senha do portal gravada e exibida em texto puro (`pessoa.senha`), devolvida ao navegador no `sendData` | `PessoaLoginService.php:43-50`; `ClienteForm.php:57,1076` | Hash (argon2/bcrypt), troca/reenvio por fluxo próprio (módulo 11) |
| Alta | Tokens de integração (APChat, APMail, SMTP) guardados em texto puro em `escritorio`/config | `Escritorio.php:41-48` | Segredos cifrados/cofre; nunca retornar ao front |
| Média | SQL montado com interpolação: `limparIdApchat` (ints, ok), `condicaoTelefone` (só dígitos, ok) e filtros de grupo — hoje seguros pelo saneamento, mas frágeis | `PessoaContatoService.php:251,408-434`; `PessoaList.php:630` | Sempre parâmetros |
| Média | Upload de foto/assinatura por extensão, gravado em pasta pública (`fotos/`, `app/profissional/assinatura`) | `ClienteForm.php:110,1137`; `ProfissionalForm.php:118,758` | Validar MIME, renomear, storage privado com URL assinada |
| Média | Consulta de CEP via `file_get_contents` sem TLS pinning nem limite de tamanho; CEP normalizado a 8 dígitos (sem SSRF) | `CEPService.php:97-98` | Cliente HTTP com timeout/limite |
| Baixa | Mensagens expõem nome e código de outra pessoa dona do telefone a qualquer usuário (vazamento interno de dado pessoal) | `PessoaContatoService.php:20-22` | Aceitável internamente; registrar em auditoria |
| Baixa | Sem checagem de permissão por ação (excluir, adicionar grupo) | forms | RBAC por ação |

## 11. Performance e melhorias sugeridas
- Índices ausentes: `pessoa(regexp_replace(cpf_cnpj…))` ou cpf_cnpj (já só dígitos: índice simples), `pessoa(rg_ie)`, `pessoa(unaccent(nome))` trigram, `pessoa_grupo(pessoa_id, grupo_id)` **único**, `pessoa_contato(pessoa_id)`, índice funcional de telefone em `pessoa_contato`, `cep_cache(cep)` único.
- Filtro de telefone com `LIKE '%…%'` sobre `regexp_replace` em duas tabelas: varredura completa. Gravar telefone normalizado em coluna própria e indexar (trigram para "contém").
- N+1 nas listas de pessoas (grupos por linha) e no `get_cor` (carrega todos os grupos).
- Duplicidade consultada duas vezes (count + first) por documento.
- Seis formulários quase idênticos (≈1.000 linhas cada): no novo sistema, **um** formulário de pessoa com seções condicionais pelo papel, e um serviço único de salvar (documentos, duplicidade, contatos, endereços, grupos).
- Regras espalhadas entre telas (ex.: `nome_busca`, login do portal, `exigirDocumentoValido` só em algumas): centralizar no serviço de domínio.
- Datas/valores: usar boolean para `principal` e consentimento.

## 12. Dúvidas abertas para o negócio
1. **Login de portal para Parte contrária e Representante legal.** Contexto: o portal é do cliente. Hoje: Contraparte e Representante com CPF válido recebem usuário e senha (`ContraparteForm.php:776`, `RepresentanteLegalForm.php:741`); Fornecedor/Parceiro/Profissional não. Opções: (a) só quem é Cliente tem login; (b) manter como está; (c) representante tem login para ver o representado. Muda: regras de geração de credenciais, telas do portal e risco de exposição de dados a partes contrárias.
2. **Duplicidade de CPF/CNPJ entre papéis.** Hoje a pergunta "adicionar como X" reaproveita a mesma pessoa (uma pessoa = vários papéis). Confirmar que parte contrária e cliente podem ser a mesma linha (ex.: cliente que vira parte contrária em outro processo). Muda: modelo único de pessoa vs. cadastros separados.
3. **Exclusão.** Hoje é física e falha com erro de banco quando há atendimentos/processos/contratos. Opções: (a) bloquear com mensagem listando onde é usado; (b) inativação (soft delete). Muda: esquema (`ativo`/`excluido_em`) e todas as listas.
4. **RG duplicado é aviso ou bloqueio?** Hoje bloqueia o salvar com pergunta (comparação literal). RG não é único nacionalmente (mesmo número em estados diferentes). Opções: manter bloqueio; só avisar; comparar normalizado + órgão emissor. Muda: validação e normalização do campo.
5. **Registro profissional obrigatório só para Advogado (tipo id 1)?** Outros tipos (estagiário, perito) também têm registro? Muda: regra RN-PES-031 e se o tipo de profissional precisa de um atributo "exige registro".
6. **Nome obrigatório no Profissional** e Tipo de pessoa: a tela não valida (o banco exige nome). Confirmar que é obrigatório como nas demais. Muda só a validação.

## 13. Inventário de arquivos analisados
- Controls: `app/control/pessoas/ClienteForm.php` (integral), `PessoaContatoAbaTrait.php` (integral), `ContraparteForm.php`, `ProfissionalForm.php`, `FornecedorForm.php`, `ParceiroForm.php`, `RepresentanteLegalForm.php`, `ClienteList.php`, `PessoaList.php`, `PessoasHeaderList.php`, `PessoaEditHeaderList.php` (onSaveInline), `ProfissionalList.php`, `FornecedorList.php`; `app/control/configuracoes/{ParceiroForm,EscritorioForm,EspecialidadeForm,TipoProfissionalForm,ClassificacaoClienteForm,ClassificacoesContraparteDadosForm,CidadeForm,EstadoForm,GrupoForm}.php`, `ParceirosHeaderList.php`, `CepCacheHeaderList.php`; listagem de `app/control/basico`.
- Models: Pessoa, PessoaContato, PessoaEndereco, PessoaEspecialidade, PessoaGrupo, PessoaRepresentantesLegais, TipoPessoa, Sexo, EstadoCivil, Nacionalidade, SituacaoProfissional, TipoProfissional, Especialidade, Estado, Cidade, CepCache, Classificacoes, ClassificacoesCliente, ClassificacoesContraparte, ClassificacoesContraparteDados, Contraparte, Parceiro, EscritorioParceiro, Escritorio (atributos), ContaProfissional, Grupo.
- Services: PessoaContatoService, PessoaDocumentoService, PessoaLoginService, Navegacao, CEPService, CEPCacheService, CNPJService, EscritorioService, TratamentosService, TextService, LogoSistemaService, FakeDataService, trechos de APChatContactService (normalizarTelefone, variantes) e MensagemAgendadaService (exigirCadastroDoCliente).
- JS: `app/lib/include/curciol-pessoa-campos.js`.
- Migrações: 2026-10-17-usuario-igual-cpf, 2026-10-20-grupos-profissional-parceiro-fornecedor, 2026-10-23-cpf-cnpj-so-numeros, 2026-10-26-pessoa-contato-principal, 2026-10-26-pessoa-idapchat, 2026-10-27-pessoa-contato-idapchat.
- Esquema: `E:\Projetos\Curciol Node\docs\banco\curciol-schema.sql` (tabelas do módulo, FKs para pessoa, índices).
- Testes: `tests/pessoas/*` (ContatoPrincipalTest, ContatoRegrasTest, PessoaDocumentoTest, CadastroRollbackTest, ProfissionalAvisoTest, AutorizacaoClienteFormTest, ClienteVoltarAgendamentoTest, LogOperacaoTest), `tests/levantamento/GruposPessoaTest.php` (o caminho `tests/processos/GruposPessoaTest.php` não existe).
- Docs: `docs/superpowers/specs/2026-10-26-contato-principal-design.md`; lista de `docs/contatos-producao/` (só regras).
- Git: log de PessoaContatoService e PessoaContatoAbaTrait.
