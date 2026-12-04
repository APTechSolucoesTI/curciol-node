# Curciol Node: o que muda em relação ao sistema atual (PHP)

> Documento oficial das decisões. Ele **prevalece** sobre os relatórios de `docs/engenharia-reversa/` sempre que houver diferença. Tudo o que não aparece aqui deve ser reproduzido **igual** ao sistema atual, como descrito nos relatórios.
> Códigos como `[06 D-04]` apontam para o relatório do módulo e para a dúvida de origem.
> Situação: 2026-11-19. Os itens marcados ⏳ ainda aguardam confirmação (seção 6).

## 1. Estratégia e plataforma

| Tema | Hoje (PHP) | Sistema novo |
|---|---|---|
| Tecnologia | PHP 8.3, Adianti/Mad Builder | Next.js (App Router) + TypeScript strict + Node.js + PostgreSQL 16, Docker/Dokploy e monorepo, conforme `docs/Design.txt` |
| Interface | Tema do Mad Builder | Design System APTech (`docs/Design.txt`) |
| Implantação | Servidor aaPanel, PHP-FPM e crontab do usuário www | Containers no Dokploy, com agendador interno da aplicação para os jobs |
| Troca | — | **Uma vez só (big-bang).** O sistema novo fica completo, os dados migram por um **ETL repetível**, ensaiado em homologação com conferência de totais, e o PHP é desligado depois |
| Banco | 3 bancos (`curciol`, `curciol_communication`, `curciol_log`), 187 tabelas, 43 índices, vários ids fixos no código | Um banco novo, redesenhado: tipos corretos, FKs, índices nas colunas filtradas, ids fixos trocados por atributos ou códigos. As tabelas `bkp_*` e as vazias que não forem usadas ficam de fora |
| Backup | Só `pg_dump` manual antes de atualizar | **Adiado por decisão do usuário.** Retomar quando o sistema estiver avançado |

## 2. Escritórios (multi-tenancy) e acesso

| Tema | Hoje | Sistema novo |
|---|---|---|
| Escritórios | `multiunit=1`, mas na prática há um escritório só; o isolamento é falho (dá para abrir registro de outra unidade pelo id) | **Multi-escritório real desde o primeiro dia.** Hoje existe um só, mas o sistema suporta vários ao mesmo tempo. Todo dado operacional tem `escritorio_id`, e o backend filtra **todas** as consultas pelo escritório ativo ⏳ (ver 6.1 sobre o que é compartilhado) |
| Login | Usuário, senha e unidade | Usuário e senha. Quem pertence a **mais de um escritório escolhe o escritório** no login e pode trocar depois, sem novo login, se tiver acesso |
| Integrações | APChat e APMail com um token efetivo; um escritório sem SMTP usa o SMTP de outro | Integrações **por escritório** (APChat, APMail e SMTP), tokens cifrados. Escritório sem SMTP: o envio é bloqueado com erro claro [09-1]. Templates, SMTP e assinatura vêm todos do escritório da agenda ou do registro [09-2] |
| Perfis | Grupos e permissões do Adianti; matriz real só no banco | Perfis-semente: **Administrador** (pode tudo), **Sócio** (tudo, exceto a administração do sistema: usuários Admin, configurações de segurança e integrações), Advogado, Financeiro, Recepção/Agenda e Configurações |
| Permissões | Grupo → telas (`system_group_program`) | **Tela de permissões parecida com a atual:** um grupo de usuários recebe acesso a um conjunto de telas, com ações por tela (ver, criar, editar, excluir e ações especiais: quitar, desquitar, exportar). Totalmente configurável. A checagem acontece **sempre no backend** |
| Senhas da equipe | Sem limite de tentativas nem 2FA | Hash argon2id, limite de tentativas e "esqueci a senha". 2FA (TOTP) obrigatório para Admin e Financeiro e opcional para os demais. As senhas atuais migram (ver 6.4) |
| Portal do cliente | Senha gerada, guardada em texto puro e enviada por WhatsApp/e-mail; parte contrária e representante também recebem login | Só **clientes** têm login. O representante entra apenas se for o representante de um cliente [01-1]. O acesso novo é por **link de definição de senha**, com "esqueci a senha" e limite de tentativas. `{{usuario}}`/`{{senha}}` nos templates viram `{{link_primeiro_acesso}}` |
| "Meus atendimentos" no portal | Telas existem, inacessíveis e inseguras | **Não existe** [03-6] |
| Ferramentas do Mad Builder | SQL livre, explorador de banco, phpinfo, construtor | **Não são portadas** |
| API REST | Desativada desde 22/10/2026 | Não existe |
| Consulta de CNPJ | Serviço do Mad Builder | BrasilAPI |
| Logs e LGPD | Crescem para sempre, com dados pessoais em claro | Log de acesso por 12 meses; alterações de cadastro e financeiras por 5 anos; dados pessoais mascarados; expurgo automático |

## 3. Políticas gerais

1. **Bugs não são copiados.** O comportamento correto é implementado, e a diferença fica registrada no relatório do módulo.
2. **Exclusão:**
   - cadastros são **inativados**, com uma mensagem dizendo onde o registro está em uso;
   - registro financeiro com movimento **nunca** é apagado: há estorno ou cancelamento, com motivo e histórico;
   - exclusão física só para registros sem nenhum vínculo;
   - contrato com documentos ou financeiro vai para "Cancelado".
3. **Código morto não vira tela.** Isso inclui os campos sem uso de [02 D-09], o gantt duplicado, a sugestão de objeto pelo assunto [05-9], os tutoriais em vídeo [10-12.10] e o formato antigo dos links de agendamento [11-D-04], este último desde que o ETL confirme que nenhum agendamento futuro o usa.
4. **Ids fixos viram atributos** (etapa oculta, etapa de abertura, estado inicial, tipo que exige registro…), com o mapeamento feito no ETL [04-12.3], [01-5].
5. **Segurança por padrão:**
   - consultas parametrizadas;
   - escape de toda saída e sanitização do HTML de e-mails e templates;
   - CSRF;
   - uploads validados por tipo e tamanho, guardados fora da área pública;
   - downloads autorizados por registro;
   - webhook autenticado e idempotente;
   - nada de desserializar dados do navegador.

## 4. Mudanças de regra por módulo

### 01 Pessoas
- Uma pessoa pode ter vários papéis, como hoje [01-2].
- RG duplicado só gera aviso [01-4]; nome obrigatório no Profissional [01-6].
- "Exige registro profissional" vira atributo do tipo de profissional [01-5].
- Parte contrária e representante não recebem login próprio [01-1].

### 02 Agenda
- **Sem opções novas de feriado.** Feriados, folgas, férias e recessos continuam como hoje: bloqueios, compromissos e exceções da agenda.
- "Todos os dias úteis" continua sendo de segunda a sexta, como hoje [02 D-07].
- Choque de horário: as agendas novas não permitem choque, e as existentes mantêm o valor atual [02 D-01].
- O estado "Aguardando validação" e o botão Validar deixam de existir [02 D-02/03].
- Repetição com conflito: as datas livres são criadas e as puladas aparecem numa lista [02 D-04].
- Data no passado só na edição, com confirmação [02 D-05].
- As repetições levam os convidados [02 D-06].
- Novo agendamento só nas agendas a que o usuário tem acesso [02 D-10].
- Um profissional relacionado pode consultar a agenda. A permissão de abrir e manipular atendimentos agendados continua configurável por vínculo, conforme RN-ATD-008.

### 03 Atendimento
- **Procedimento** continua (consulta ou retorno).
- **Materiais, estoque, convênio e o construtor de formulários ficam de fora** ⏳: estão vazios no banco (ver 6.3).
- O valor total passa a ser Σ(valor × quantidade), recalculado no ETL [03-3].
- O atendimento avulso gera a conta a receber **uma única vez** e a atualiza enquanto não houver pagamento [03-2].
- O histórico pode ter várias entradas com data [03-4].
- Depois de finalizado, o atendimento fica bloqueado; só Admin ou Sócio reabrem [03-7].
- O documento padrão continua escolhido à mão [03-8].
- "Invalidar documento" existe, só para Admin [03-9].

### 04 Processos, publicações e prazos
- A publicação é classificada por etapa **automaticamente** depois de cada sincronização [04-12.2].
- Ao salvar um processo, só as publicações órfãs são adotadas [04-12.4].
- Tipo, envolvimento, área e assunto do processo vão para o contrato sem o bug atual [04-12.5].
- Um processo só pode ter um principal ativo [04-12.6]. Vínculos adicionais de principal da base legada ficam disponíveis para consulta na ficha, sinalizados como históricos.
- A publicação importada é imutável [04-12.9].
- O contador "Não tratado" exclui o que tem data de entrega [04-12.10].
- Na MLE, a data base do cálculo continua sendo a data do depósito [04-12.7].
- O "Protocolo DEPRE" guarda **as duas coisas, número e data**, porque a data aparece no meio do número [04-12.8].
- **Contagem de prazo: igual à de hoje.** Dias úteis excluem só sábado e domingo, sem feriados, recessos ou suspensões, e não há prorrogação [04-12.1].

### 05 Contratos e documentos
- **Status:**
  - **Cancelado** bloqueia o financeiro;
  - **Gerado** e **Assinado** permitem gerar o financeiro;
  - só **Assinado** permite criar o financeiro já quitado.
- **Gerar documentos com vários clientes (não misto):** sai **um documento por cliente**.
  - A opção "usar o representante nos documentos" continua.
  - Ela só fica disponível quando o cliente tem um representante cadastrado.
- Arredondamento do pagamento solidário: a última parcela fica com a diferença [05-1].
- Vencimento nos dias 29 a 31 cai no último dia do mês [05-2].
- O descritivo editado à mão é preservado, com um botão "Regerar" [05-4].
- O valor por extenso inclui os centavos [05-5].
- "Invalidar documento" existe, só para Admin, sem verificação pública [05-7].
- O repasse inicial sugere 100% para o escritório [05-8].
- Cada geração cria um arquivo novo, guardado no histórico [05-10].
- Data obrigatória vazia bloqueia a geração [05-12].

### 06 Financeiro
- A quitação individual segue as mesmas validações de data e de conta-caixa do lote [06 D-01].
- A conta fica quitada quando todas as parcelas não canceladas estão pagas [06 D-02].
- Parcela com pagamento parcial não pode ser cancelada antes de desquitar o parcial [06 D-03].
- "Repetir até o fim do ano" continua criando contas separadas, agora com número, profissionais e vencimento corretos [06 D-04].
- Conta-caixa, extrato e fluxo passam a ser por escritório [06 D-05].
- O fluxo de caixa e os dashboards projetam pelo saldo devido, com uma linha "Atrasados" [06 D-06].
- Desquitar, excluir e descompensar ficam restritos a Financeiro, Admin ou Sócio, com motivo obrigatório [06 D-07].

### 07 Levantamentos, parcerias e repasses
- O rótulo da carta passa a ser "Honorários Levantados", com o mesmo valor (AA) [07-1].
- A sobra de centavos vai sempre para o participante marcado na parceria [07-2].
- O Financeiro vê todos os repasses; cada colaborador vê só os seus [07-3].
- As parcerias passam a ser por escritório [07-4].
- `anterior_publicacao`/`recebido_sem_repasse` são importados, e a regra é mantida [07-5].
- O tempo da parceria conta só em dias corridos; as fichas antigas aparecem como estão [07-6].
- Um levantamento por pagamento [07-7]; tarifa PIX e prazo da carta continuam só como texto [07-8].

### 08 WhatsApp / APChat
- **A integração segue exatamente o padrão atual,** porque não há acesso ao código do APChat:
  - os mesmos endpoints da API;
  - o mesmo webhook;
  - a mesma leitura direta do banco do APChat (schema `curciol`).
- O que muda é só a segurança do lado do Curciol: credenciais cifradas, conexão só de leitura onde der e webhook validado.
- **Botões fora da janela de 24 h:** o sistema confere a última mensagem do cliente; fora da janela, envia texto sem botões [08-12.1].
- **Confirmações e lembretes:**
  - resposta NÃO com financeiro gerado avisa a equipe no sino [08-12.2];
  - com dois números no mesmo agendamento, vale a primeira resposta válida [08-12.6];
  - lembrete que falha 5 vezes avisa no sino quem agendou [08-12.7].
- A fila de contatos tenta até 24 vezes e depois alerta o Admin [08-12.5].

### 09 E-mail / APMail
- **APMail:** limite de **300 consultas por minuto por token** [09-4]; visibilidade por caixa [09-6]; conversa em ordem cronológica [09-3].
- **Envio:**
  - status por e-mail (enviado, falhou, rejeitado), com histórico das tentativas [09-7];
  - o envio sem SMTP autenticado deixa de existir [09-9].
- **Anexos e assinaturas:** guardados para sempre, com limite de tamanho; **uma assinatura por caixa de e-mail** ⏳ [09-10].

### 10 Tarefas e dashboards
- **Tarefas:**
  - todos veem, mas só o destinatário, o criador ou o master editam [10-12.1];
  - editar não reinicia o status [10-12.2];
  - "pendente" e "expirado" deixam de fora canceladas e arquivadas [10-12.3];
  - tarefa em publicação sem prazo é permitida [10-12.4];
  - horas trabalhadas com totais e fim ≥ início [10-12.5];
  - o vínculo com o andamento é guardado [10-12.9];
  - avisar o destinatário na atribuição, nunca quem fez a ação [10-12.8].
- **Dashboards e gantt:**
  - os dashboards deixam de fora cancelados e faltas, abrem no mês atual e respeitam o filtro de agenda [10-12.6];
  - gantt só leitura, respeitando a visibilidade [10-12.7].

### 11 Jobs agendados (inventário levantado no código, nos docs e no log)

| Job | Hoje | Sistema novo |
|---|---|---|
| Busca de publicações (hoje) | Pelo log, roda nos dias úteis por volta das 08:00 (os horários mais comuns são 08:02 e 09:02) e várias vezes à mão durante o dia. O crontab não está no repositório | Agendado **todos os dias às 08:00 e às 12:00**. Sincronização **manual** a qualquer momento, com trava: se já houver uma sincronização em andamento (do cron ou manual), não começa outra e o usuário vê "Sincronização em andamento, aguarde" |
| Busca de publicações (7 dias) | Existe o método, mas não há registro de execução | **Toda segunda às 07:00** ⏳ |
| Aviso do cron por WhatsApp | Vai para um **número fixo escrito no código**, com "concluído" ou "verificar" | **O mesmo número** (19) 98879-0174, com as mesmas mensagens, guardado como configuração do escritório (já preenchida com esse número) em vez de ficar no código |
| Fila de contatos do APChat | A cada 5 min | A cada 5 min |
| Vigia de respostas do APChat | A cada 1 min | A cada 1 min (ou pelo webhook, se cobrir) |
| Sincronização do APMail | A cada 5 min, com reconciliação diária | Igual |
| Mensagens agendadas e lembretes | Ver relatório 08 | Igual |

## 5. Dados e migração (ETL)
- Tudo o que tem valor migra: cerca de 140 mil publicações, 280 mil movimentações, 16 mil contratos, 12 mil pessoas, 11 mil processos, financeiro e histórico de tarefas.
- **Ficam de fora:** `bkp_*`, `tmp_documento`, as tabelas do Mad Builder, os logs de SQL e de requisição, e as tabelas vazias de recursos descartados.
- **Validação:** o ETL é idempotente e roda várias vezes em homologação. Ao final, gera um relatório de conferência com contagens por tabela, soma de valores por conta, saldo de cada conta-caixa e totais de repasse.
- **Ajustes feitos no próprio ETL:**
  - senhas do portal em texto puro viram hash;
  - os ids fixos são mapeados para os atributos novos;
  - o valor total dos atendimentos é recalculado.

## 6. Itens confirmados em 2026-11-19 (prevalecem sobre as recomendações da tabela abaixo)

- **6.1, escopo por escritório:** segue a recomendação da tabela.
- **6.2, feriados:** *revisto pelo usuário.* A agenda **não ganha opções novas**: continua com os bloqueios, compromissos e exceções de hoje. A contagem de prazos **não considera feriados** nem recessos e fica igual à atual (só exclui sábado e domingo).
- **6.3, materiais, estoque, convênio e formulários:** são descartados.
- **6.4, senhas atuais:** continuam valendo, como na recomendação.
  - Os hashes bcrypt da equipe e as senhas do portal (que viram hash no ETL) continuam funcionando.
  - **Exceção:** os poucos usuários com hash MD5 antigo recebem um link de redefinição (RN-SEG-007), porque o MD5 não é seguro.
- **6.5, links antigos:** **sem compatibilidade.** Os links enviados até hoje eram só de teste; o sistema novo usa um formato próprio.
- **6.6, perfis:** os grupos por módulo são mantidos, com os vínculos atuais, e o grupo Sócio é acrescentado.
- **6.7, jobs de publicação:**
  - a busca do dia roda **todos os dias às 08:00 e às 12:00**;
  - a busca de 7 dias, toda segunda às 07:00;
  - o botão manual funciona a qualquer momento, mas usa **a mesma trava** do cron: nunca há duas sincronizações ao mesmo tempo;
  - hoje o aviso vai para o número fixo (19) 98879-0174 (`APIPublicacaoController.php:23`), pela integração externa do APChat;
  - no sistema novo, o **mesmo número** continua recebendo o aviso, mas guardado como configuração do escritório.
  - O aviso de falha vai também para o sino dos Admins.
- **6.8, assinatura:** uma assinatura por endereço de envio, que representa o escritório.

### Tabela original das perguntas

| # | Pergunta | Recomendação |
|---|---|---|
| 6.1 | **O que é compartilhado entre escritórios?** | **Global:** tabelas de referência públicas (estados, cidades, CEP, bancos, tribunais, foros, comarcas, varas, órgãos, feriados nacionais). **Por escritório:** todo o resto (pessoas, processos, contratos, financeiro, agendas, tarefas, templates, configurações). Uma pessoa atendida por dois escritórios tem dois cadastros |
| 6.2 | **Os feriados e suspensões entram na contagem de prazo processual?** | Sim. O cálculo de prazo em dias úteis pula os feriados e suspensões cadastrados e prorroga para o próximo dia útil o vencimento que cair num dia sem expediente. As exceções por agenda só valem para a agenda, nunca para o prazo |
| 6.3 | **Materiais, estoque, convênio e construtor de formulários.** No banco: `material`, `atendimento_material`, `formulario`, `questao` e `resposta` estão vazias ou têm 1 registro; `parceiro` (convênio) tem 3 | Descartar todos. Fica só o procedimento (CONSULTA e RETORNO) |
| 6.4 | **Senhas atuais.** A equipe usa bcrypt, com alguns md5 antigos; o portal guarda em texto puro | A equipe continua com a mesma senha: no primeiro login, o hash é refeito em argon2id. No portal, o ETL transforma a senha em hash e o cliente continua entrando com a mesma senha, sem nenhum reenvio |
| 6.5 | **Links já enviados** (confirmar ou cancelar agendamento por WhatsApp/e-mail, formato v2) | Continuam funcionando depois da troca: o sistema novo aceita o token v2 com a mesma chave |
| 6.6 | **Perfis.** Hoje os grupos são **por módulo**: Admin, Agendamentos, Atendimento, Pessoas, Processos, Contratos, Documentos, Financeiro, Financeiro do agendamento, Tarefas, Dashboard, Configurações e Básico, e cada usuário entra em vários | Manter esse modelo (grupo = conjunto de telas), que é justamente a tela que você pediu. Migrar os grupos e os vínculos atuais e acrescentar o grupo **Sócio**. Os perfis Advogado, Recepção etc. viram só combinações desses grupos |
| 6.7 | **Jobs de publicação** | Busca do dia às 08:00, 12:00 e 17:00 nos dias úteis; busca de 7 dias toda segunda às 07:00. O aviso de falha vai para o sino dos Admins, e o WhatsApp para um número configurável no escritório (hoje é um número fixo no código) |
| 6.8 | **"Uma assinatura por caixa de e-mail"** (resposta B8) | Entendido assim: cada caixa ou endereço de envio tem **uma** assinatura. Hoje a assinatura é por escritório ou por usuário |
