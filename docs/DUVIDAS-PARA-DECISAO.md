# Curciol Node: decisões pendentes

Este documento junta as dúvidas encontradas nos 13 relatórios de `docs/engenharia-reversa/` (o código de referência de cada item, como `[02 D-04]`, aponta para o módulo e a dúvida). Cada item traz a minha **recomendação**. Responda só onde **discordar** ou onde estiver marcado **❓ só você sabe**. O que ficar sem resposta segue a recomendação.

Decisões já tomadas:
- Troca de uma vez (big-bang), com banco novo redesenhado e migração por ETL repetível, ensaiada na homologação.
- Atende só a Curciol, sem multi-tenant.

---

## Parte A: políticas gerais (resolvem cerca de 45 dúvidas de uma vez)

**A1. Bugs não são copiados.** Quando o PHP faz algo claramente errado, o sistema novo faz o certo e o relatório registra a diferença. Exemplos:
- o valor total do atendimento passa a ser Σ(valor × quantidade), recalculado no ETL [03-3];
- editar uma tarefa não reinicia o status [10-12.2];
- os contadores "pendente/expirado" deixam de fora canceladas e arquivadas [10-12.3];
- tarefa em publicação sem prazo é permitida [10-12.4];
- valor por extenso com centavos [05-5];
- data de nascimento obrigatória bloqueia, e a vazia sai vazia [05-12];
- nome obrigatório no Profissional [01-6];
- ao salvar um processo, só as publicações órfãs são adotadas [04-12.4];
- tipo, envolvimento, área e assunto do processo são propagados ao contrato, sem bug [04-12.5];
- a conta fica quitada quando todas as parcelas **não canceladas** estão pagas [06-D-02];
- a sobra de centavos vai sempre para o participante marcado na parceria [07-2];
- a conversa do APMail fica em ordem cronológica, com o mais antigo em cima [09-3];
- o contador "Não tratado" exclui o que tem data de entrega [04-12.10].

**A2. Exclusão.**
- Cadastros (pessoas, configurações) usam **inativação** (`ativo` / `excluido_em`), com mensagem dizendo onde o registro está em uso.
- Registro **financeiro com movimento nunca é apagado**: há estorno ou cancelamento, com motivo e histórico.
- Exclusão física só para registros sem nenhum vínculo.
- Contrato com documentos ou financeiro vai para o status "Cancelado".

Resolve [01-3], [05-11] e [13-7].

**A3. Segurança.**
- Toda permissão é checada no backend, e o acesso por id a registro de outro usuário é bloqueado.
- Senhas guardadas com hash (argon2id) e limite de tentativas.
- O portal deixa de enviar senha: o cliente recebe um **link para definir a senha** e há "esqueci a senha" (equipe e portal).
- 2FA (TOTP) obrigatório para Admin e Financeiro, opcional para os demais.
- Tokens de APChat, APMail e SMTP cifrados no banco.
- As ferramentas do Mad Builder (SQL livre, explorador de banco, phpinfo) não serão portadas.
- A consulta de CNPJ passa para a BrasilAPI.
- As variáveis `{{usuario}}`/`{{senha}}` dos templates viram `{{link_primeiro_acesso}}`.
- O envio de e-mail sem SMTP autenticado deixa de existir.

Resolve [11-D-07], [11-D-08], [13-3], [13-4], [13-5], [13-6], [09-8] e [09-9].

**A4. Código morto e campos sem uso não viram tela.** O ETL preserva os dados só quando eles têm valor histórico. Ficam de fora:
- `agenda.publica`, `visualizacao_inicial` e os demais campos de [02 D-09];
- o gantt antigo duplicado;
- a sugestão de objeto pelo assunto [05-9];
- a API REST [11-D-03];
- os links de agendamento no formato antigo [11-D-04], com a condição de o ETL confirmar que nenhum agendamento futuro os usa.

**A5. Ids fixos no código viram atributos.** Exemplos: "etapa oculta ao cliente", "etapa de abertura", "estado inicial", "tipo exige registro". O ETL faz o mapeamento dos ids atuais [04-12.3], [01-5].

**A6. Auditoria e LGPD.**
- Log de acesso guardado por 12 meses; alterações financeiras e de cadastro, por 5 anos.
- Dados pessoais mascarados nos logs.
- Expurgo automático.

Resolve [13-1].

---

## Parte B: perguntas que só você responde ❓

1. **Escritórios.** Quantos escritórios ou filiais estão realmente em uso hoje? Se houver mais de um:
   - cada um tem seu próprio SMTP, APChat e APMail?
   - um usuário de um escritório pode ver os dados de outro?

   Isso decide [11-D-06], [13-2], [06-D-05], [07-4], [08-12.3], [09-1], [09-2] e [09-5]. *Recomendação, se for um só:* sem seleção de unidade e uma integração global.
2. **Perfis de acesso.** Quais grupos existem hoje no banco e o que cada um faz? *Recomendação:* redesenhar em Administrador, Sócio, Advogado, Financeiro, Recepção/Agenda e Configurações, com permissão de ver/criar/editar/excluir por tela [11-D-01], [11-D-02] e [11-D-09]. Se preferir, me mande a lista de grupos e eu monto a matriz.
3. **Contagem de prazos.** O sistema novo deve considerar feriados (nacionais, estaduais e municipais), o recesso forense de 20/12 a 20/01, as suspensões por tribunal e a prorrogação para o próximo dia útil (CPC, arts. 219, 220 e 224)? Hoje conta só seg–sex. *Recomendação:* sim, com uma tabela de feriados e suspensões, que a agenda também usaria [04-12.1], [02 D-07].
4. **APChat.** Hoje o Curciol lê o banco do APChat direto (PDO no schema `curciol`). Como o APChat é da APTech, dá para expor isso por API (tickets, mensagens, status de entrega, atendentes, templates)? *Recomendação:* sim. Isso muda a arquitetura e elimina um risco de segurança [08-12.4].
5. **Limite de consultas do APMail por token:** o código diz 1.200/min e a especificação diz 300/min. Qual vale [09-4]?
6. **Horários do cron de publicações:** em que horários rodam hoje a busca "hoje" e a de "7 dias", e quem recebe o aviso por WhatsApp [11-D-05]?
7. **Backup.** Quanto de dado vocês aceitam perder (RPO) e em quanto tempo o sistema precisa voltar (RTO)? *Recomendação:* backup diário mais WAL/PITR (RPO de 15 min, RTO de 2 h), com cópia fora do servidor [13-8].
8. **Retenção de anexos de e-mail e assinaturas:** existe um prazo? *Recomendação:* guardar para sempre, com limite de tamanho por arquivo [09-10].
9. **Prestação de contas do levantamento:** a carta mostra "Líquido Honorários Levantado" com o valor AA (antes do custo de NF). Troco só o rótulo para "Honorários Levantados" (a) ou mostro o valor AD (b)? *Recomendação:* (a), porque não muda o número que o cliente já recebe [07-1].
10. **Parcelas anteriores à publicação:** a marcação `anterior_publicacao`/`recebido_sem_repasse` ainda tem efeito, ou o assunto está encerrado? *Recomendação:* importar e manter a regra [07-5].
11. **Requisição de pagamento:**
    - na MLE, a data base do cálculo é mesmo a data do depósito [04-12.7]?
    - o "Protocolo DEPRE" é uma data ou um número [04-12.8]?
12. **"Gerar documentos" do contrato com vários clientes (não misto):** um documento único com todos (a), um por cliente (b) ou só o primeiro (c)? E a pergunta "usar o representante nos documentos" continua existindo [05-3]?
13. **Status do contrato:** ele trava alguma coisa (por exemplo, só "Ativo" gera financeiro) ou é só informativo? Quem pode mudar [05-6]?
14. **Procedimentos, convênio, materiais e estoque no atendimento:** são usados de fato? Se não, ficam fora [03-5].
15. **Portal do cliente:** deve ter "Meus atendimentos" (anexos e documentos)? Hoje as telas existem, mas estão inacessíveis [03-6].
16. **Tutoriais em vídeo,** hoje fora do menu: migrar ou descartar [10-12.10]?
17. **Login no portal para parte contrária e representante legal:** hoje os dois recebem login. *Recomendação:* só o cliente tem login; o representante entra apenas se for o representante de um cliente [01-1].

---

## Parte C: comportamento, com a recomendação já aplicada (discorde só se quiser)

| # | Tema | Recomendação |
|---|---|---|
| 01-2 | Mesmo CPF em vários papéis | Uma pessoa com vários papéis, como hoje |
| 01-4 | RG duplicado | Só avisar (o RG não é único entre estados) |
| 02 D-01 | Choque de horário | Novas agendas não permitem choque; as existentes mantêm o valor atual |
| 02 D-02/03 | Estado "Aguardando validação" | Remover (nada cria esse estado hoje) |
| 02 D-04 | Repetição com conflito | Criar as datas livres e listar as puladas |
| 02 D-05 | Agendar no passado | Permitir só na edição, com confirmação (lançamento retroativo) |
| 02 D-06 | Convidados nas repetições | As repetições levam os convidados |
| 02 D-10 | Agendas para novo agendamento | Só as agendas a que o usuário tem acesso |
| 03-1 | Formulário alterado depois de respondido | Pergunta com resposta só pode ser inativada, e a resposta guarda uma cópia do enunciado |
| 03-2 | Conta a receber do atendimento avulso | Gerar uma única vez; atualizar enquanto não houver pagamento |
| 03-4 | Histórico do atendimento | Várias entradas com data (diário) |
| 03-7 | Editar depois de finalizar | Bloqueado; reabertura só pelo Admin ou Sócio |
| 03-8 | Documento padrão por tipo | Manual, como hoje |
| 03-9 / 05-7 | Invalidar documento | Existe, só para Admin, sem verificação pública |
| 04-12.2 | Classificar publicação por etapa | Automática depois de cada sincronização |
| 04-12.6 | Processo com dois principais | Proibido |
| 04-12.9 | Publicação já importada | Imutável |
| 05-1 | Arredondamento no solidário | A última parcela fica com a diferença |
| 05-2 | Vencimento nos dias 29 a 31 | Último dia do mês |
| 05-4 | Descritivo editado à mão | Preservado, com botão "Regerar" |
| 05-8 | Repasse inicial com percentual vazio | Sugerir 100% para o escritório |
| 05-10 | Documento gerado | Arquivo novo a cada geração, guardado no histórico |
| 06 D-01 | Validações na quitação individual | As mesmas regras do lote |
| 06 D-03 | Cancelar parcela com pagamento parcial | Bloqueado: é preciso desquitar o parcial antes |
| 06 D-04 | "Repetir até o fim do ano" | Contas separadas, corrigindo o número, os profissionais e o vencimento |
| 06 D-06 | Base do fluxo de caixa e dos dashboards | Saldo devido, com uma linha "Atrasados" |
| 06 D-07 | Desquitar, excluir e descompensar | Só Financeiro ou Admin, com motivo obrigatório |
| 07-3 | Visibilidade dos repasses | O Financeiro vê tudo; cada colaborador vê os seus |
| 07-6 | Regra de tempo da parceria | Só dias corridos; fichas antigas exibidas como estão |
| 07-7 | Levantamento por pagamento | Um para um, como hoje |
| 07-8 | Tarifa PIX e prazo da carta | Continuam só como texto |
| 08-12.1 | Janela de 24 h dos botões | Conferir a última mensagem do cliente; fora da janela, enviar texto sem botões |
| 08-12.2 | Resposta NÃO com financeiro gerado | Avisar a equipe no sino |
| 08-12.5 | Fila de contatos | Até 24 tentativas, depois alerta ao Admin |
| 08-12.6 | Dois números, mesmo agendamento | Vale a primeira resposta válida, como hoje |
| 08-12.7 | Lembrete que falhou 5 vezes | Avisar no sino quem agendou |
| 09-1 | Escritório sem SMTP | Bloquear com erro claro (depende de B1) |
| 09-6 | Visibilidade por conversa no APMail | Filtrar por caixa, como hoje |
| 09-7 | Falhas de envio de e-mail | Status por e-mail (enviado, falhou, rejeitado) e histórico de tentativas |
| 10-12.1 | Quem age numa tarefa | Todos veem; só destinatário, criador ou master editam |
| 10-12.5 | Horas trabalhadas | Totais por tarefa e usuário, fim ≥ início, edição pelo autor |
| 10-12.6 | Dashboards | Sem cancelados e faltas, mês atual como padrão, respeitando o filtro de agenda |
| 10-12.7 | Gantt | Só leitura, respeitando a visibilidade |
| 10-12.8 | Notificações de tarefa | Avisar o destinatário na atribuição; não avisar quem fez a ação |
| 10-12.9 | Tarefa criada a partir de andamento | Guardar o vínculo com o andamento |
