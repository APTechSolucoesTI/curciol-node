# Pendências da implementação

## BLOQUEIO PRE.2 — Docker Desktop (2026-11-19)

BLOQUEIO PRE.2 | Instalar e abrir o Docker Desktop | A CLI docker está indisponível e o Docker Desktop não foi localizado no Windows. A instalação altera arquivos fora do workspace e deve ser feita pelo usuário.

1. Em um PowerShell como administrador, execute:
   winget install --id Docker.DockerDesktop -e --accept-source-agreements --accept-package-agreements
2. Se o instalador solicitar WSL 2, execute wsl --install como administrador e reinicie o Windows. Reinicie também se o instalador do Docker solicitar.
3. Abra o Docker Desktop, aceite os termos e aguarde o engine iniciar.
4. Em Settings > General, marque Start Docker Desktop when you sign in.
5. Abra um PowerShell novo e confira docker version. A saída deve mostrar Client e Server.
6. Apague .codex-parar na raiz do Curciol Node e mande o Codex continuar.

**Resolvido em 2026-11-19.** O usuário ativou a Plataforma de Máquina Virtual do Windows. O Docker Desktop respondeu nos testes da PRE.2 e executou o contêiner `hello-world`.

| ID | Fase/tarefa | Dúvida | Opção adotada |
|---|---|---|---|
| PEND-001 | PRE.3 | Identidade do git ausente | Identidade local Curciol Dev <dev@curciol.local>. O usuário pode trocá-la via git config --local. |
| PEND-002 | 00.3 | A paleta clara oficial tem contraste abaixo de 4,5:1 em muted/muted-foreground (4,47) e primary/primary-foreground (4,20). | Preservar os tokens oficiais. Aplicar foreground sobre muted e usar primary-action com primary-foreground em botões operacionais, conforme Design.txt §4. |
| PEND-003 | 01.1 | O arredondamento da cota pode fazer as demais parcelas excederem um total de poucos centavos. | Manter ROUND_HALF_UP no caso comum. Na borda, truncar a cota e alocar a diferença à parcela indicada, preservando o sinal de cada parcela e a soma. |
| PEND-004 | 01.1 | O plano não define os extremos do intervalo de dias úteis. | Excluir a data inicial, incluir o fim se for útil e devolver a contagem com sinal quando o intervalo for invertido. |
| PEND-005 | 01.2 | O esquema legado exige system_unit_id; novos escritórios têm código próprio e nenhuma unidade legada. | Preservar system_unit_id como chave opcional e única para o ETL. Usar codigo como identificador estável para escritórios novos. |
| PEND-006 | 01.2 | Usuário e cidade ainda não existem no esquema da fundação. | A 02.1 criou as FKs indexadas de usuário para auditoria, notificações e preferências. A 03.1 criou as FKs de cidade e pessoa. `NOT VALID` preserva os registros anteriores e protege novas gravações. Na fase 14, reconciliar as referências existentes e validar essas FKs. |
| PEND-007 | 01.3 | A abertura e a persistência de sessões pertencem à fase 02. | Resolvido na 02.2. O resolvedor padrão usa a sessão de equipe do PostgreSQL. Permissões por programa entram na 02.4. |
| PEND-008 | 01.5 | O plano não define os nomes das permissões HTTP de arquivos. | Usar arquivos:enviar e arquivos:baixar. Downloads gerais exigem o dono ou administrador, sempre no escritório ativo. Ações de módulos podem passar a autorização do registro vinculado ao serviço. |
| PEND-009 | 01.6 | O relatório sugere coordenar consultas entre abas e o isolamento de sessão só entra na fase 02. | Usar uma consulta agregada por aba visível com ETag, pausa e cancelamento. Revisitar a coordenação entre abas com identificação de sessão e escritório na fase 02. |
| PEND-010 | 01.7 | Uma conexão pode cair após o provedor aceitar o envio e antes de o worker confirmar o status no banco. | Passar a mesma chave de idempotência a cada tentativa. Nas fases 10 e 11, confirmar se os provedores aceitam a chave e implementar a deduplicação correspondente. |
| PEND-011 | 01.7 | A lista de administradores e os adaptadores de envio dependem de fases posteriores. | A 02.4 liga o resolvedor de administradores ativos por escritório. Os adaptadores de envio entram nas fases 10 e 11. |
| PEND-012 | 01.8 | O vínculo de acesso de um usuário com o escritório criado exige o esquema da fase 02. | A 02.2 vincula o criador na transação de cadastro e exclui escritórios inativos da escolha e das sessões. O campo de cidade usa o ID existente, até a lista da fase 03. |
| PEND-013 | 01.8 | Os templates padrão do escritório exigem tabelas das fases de integração. | Implementar o RN-PES-090 na fase 10. Criar os templates padrão na transação de cadastro e completar os escritórios já existentes sem duplicar templates. A UI básica exibe apenas a situação por escritório. |
| PEND-014 | 02.1 | O esquema descreve sessões de equipe e do portal, mas a seleção de escritório e a pessoa do portal são resolvidas em etapas distintas. | Uma sessão de equipe pode aguardar seleção sem escritório e não autoriza rotas operacionais até escolher. Sessões do portal exigem pessoa e escritório. A 03.1 incluiu a FK composta para conferir o escritório da pessoa. |
| PEND-015 | 02.2 | Admin e Financeiro precisam cadastrar o TOTP antes de ter sessão operacional. | Resolvido na 02.3. A primeira autorização expira em 10 minutos, só serve ao cadastro de TOTP e não abre sessão operacional. |
| PEND-016 | 02.2 | A origem confiável do IP depende da configuração do proxy no deploy. | Habilitar `TRUST_PROXY=1` só atrás de proxy privado que sobrescreva `X-Real-IP`. Sem proxy confiável, o limite de IP usa um grupo compartilhado. Conferir na fase 15. |
| PEND-017 | 02.3 | O plano não define o escritório remetente para um usuário que pode acessar mais de um. | Usar o escritório padrão ativo. Na ausência dele, usar o primeiro escritório ativo por nome e ID. O despacho recebe o conteúdo decifrado depois da checagem de ambiente. |
| PEND-018 | 02.5 | O relatório descreve personificação, clonagem e exportações administrativas, além das ações listadas na tarefa. | Entregar as ações explícitas da 02.5. Tratar a portabilidade desses fluxos legados à parte. Uma eventual personificação precisa de auditoria, aviso visível e retorno à conta original, conforme V-14 do relatório 11. |
| PEND-019 | 02.5 | A lista de dependências aprovadas não especifica uma biblioteca para renderizar QR Code de TOTP. | Oferecer a URI otpauth para abrir o aplicativo autenticador e a chave manual. O segredo permanece cifrado no banco. |
| PEND-020 | 02.5 | A política de retenção precisa de um expurgo consistente após a importação dos logs. | Aplicar máscara de IP e dados pessoais na leitura administrativa. Programar o expurgo com os prazos de MUDANCAS na fase 15. |
| PEND-021 | 03.1 | Os cadastros de pessoa são separados por escritório e referenciam módulos posteriores. | CPF/CNPJ e telefone principal são únicos no escritório. Processos e contas ganham as FKs de `contraparte.processo_id` e `conta_profissional.conta_id` nas tarefas de esquema correspondentes. Mapear o catálogo de cidades, as fotos e as assinaturas do legado no ETL. A seleção de cidade entra na 03.5. |
| PEND-022 | 03.2 | O serviço de contatos confirma e audita trocas de número. O envio ao APChat depende da integração da fase 08. | A integração da fase 08 deve enfileirar as trocas confirmadas na transação do cadastro e enviar somente após o commit. Usar o adaptador de testes ao verificar esse fluxo. |
| PEND-023 | 03.2 | A retirada de consentimento pode afetar lembretes que ainda serão modelados no agendamento. | Ligar `LembretesPessoa` ao armazenamento do agendamento quando ele existir. A contagem e o cancelamento usam a transação e o escritório do cadastro. Complementar os vínculos informados na inativação conforme entrarem as tabelas de atendimento, agenda, contratos e contas. |
| PEND-024 | 03.4 | Sublistas de atendimento, processos, contratos e tarefas dependem dos respectivos módulos. O relatório também descreve a lista agregada com edição avulsa e exportação das grades em CSV, PDF e Excel. | Ligar as sublistas e o retorno de cadastro aos módulos de origem quando existirem. A lista agregada deve reaproveitar as validações e permissões do formulário. A exportação fica associada aos geradores de documentos, com permissão de exportar e sem reintroduzir a edição livre do legado. |
| PEND-025 | 04.1 | Os campos de origem de contas e parcelas dependem dos esquemas de atendimento, processo, contrato, requisição e agendamento. A tabela de vínculos de profissionais antecede o esquema financeiro. | Adicionar as chaves compostas por escritório quando os módulos forem criados. Na migração do legado, mapear saldo_instantaneo para saldo, preencher totais históricos antes da importação e validar conta_profissional_conta_fk após resolver todas as referências. |
