# Roteiro de ensaio e virada

## Ensaio cronometrado

1. Restaure os três dumps (`curciol`, `curciol_communication` e `curciol_log`) em staging. Use a conexão `LEGADO_DATABASE_URL` para a leitura dessa cópia. Reúna as tabelas brutas no schema `legacy` e mantenha os originais disponíveis para conferência. Preserve os IDs e inclua os dados de comunicação e os registros de auditoria esperados pelo ETL.
2. Exporte o schema consolidado com `pg_dump` em formato custom. O exemplo usa um serviço PostgreSQL configurado para a cópia de staging com credenciais de leitura.

   ```bash
   pg_dump --dbname='service=legado_staging' --format=custom \
     --schema=legacy --file="$DUMP_LEGACY"
   ```

3. Prepare um banco PostgreSQL vazio exclusivo do ensaio e uma pasta de arquivos vazia. Exporte `ETL_DESTINO_DATABASE_URL` com a conexão do banco, `LEGADO_FILES_DIR` com a cópia de `files/` e `assinaturas/`, `FILES_DIR` com a pasta de saída e `APP_ENCRYPTION_KEY` com a chave do ambiente. Use caminhos locais. O script resolve caminhos relativos a partir da raiz do projeto.
4. Execute com Bash, `psql`, `pg_restore`, Node e pnpm disponíveis.

   ```bash
   bash tools/etl/ensaio.sh "$DUMP_LEGACY"
   ```

5. Registre os tempos de restauração, migrações, carga e conferência. Guarde o relatório `etl-relatorio-AAAA-MM-DD.md` em local restrito. Se houver quarentena, execute `pnpm etl quarentena` com a conexão do ensaio e peça ao negócio a decisão sobre cada ocorrência. Registre quem aprovou e o motivo antes de marcar a ocorrência específica como aceita. Após os ajustes, execute `pnpm etl conferir` e valide que saiu com código zero. Em um novo ensaio, use outro banco e outra pasta vazios e reavalie as ocorrências da nova carga.

## Medição local de 1º de dezembro de 2026

O ensaio usou PostgreSQL 16 no Docker da máquina Windows, com um escritório fictício, as tabelas necessárias dos esquemas legados e dados sintéticos dos testes de transação. O acervo tinha uma foto, um DOCX e seu PDF. O destino foi criado a partir de `template0`, e a carga executou as 11 etapas. A conferência aprovou com zero divergências e zero pendências em quarentena.

| Passo | Duração |
|---|---:|
| Restauração do schema `legacy` | 1 s |
| Migrações do destino | 6 s |
| Carga dos dados e cópia dos arquivos | 15 s |
| Conferência | 9 s |
| Total | 31 s |

O tempo começa na restauração do dump consolidado. Meça também a obtenção dos dumps, a consolidação, a cópia do acervo e os testes operacionais durante a homologação. Use a medição com o volume de homologação para estimar a janela da virada, conforme a tarefa 15.5.

## Homologação no Dokploy

A infraestrutura da homologação foi validada em 1º de dezembro de 2026. O domínio `curciol-homologacao.aptechinfo.app.br` respondeu por HTTPS em `/login` e `/api/health`. O PostgreSQL aplicou as 39 migrações, o worker iniciou e o banco permanece na rede interna. Para medir o ensaio completo, use a cópia de staging aprovada dos três bancos e do acervo. Registre a revisão implantada, o total de registros, a duração de cada etapa e o resultado da conferência. A medição local de 31 segundos usa dados fictícios.

O operador autorizou em 2 de dezembro de 2026 a demonstração com dados fictícios e adiou a carga de `files/` e `assinaturas/`. A homologação recebeu as imagens `curciol-node-hom-web:53ea0c6-tracing` e `curciol-node-hom-worker:53ea0c6`, com as tags gravadas no Compose do Dokploy. O banco exclusivo da homologação aplicou 42 migrações e recebeu um escritório e uma conta fictícios.

O teste pelo domínio público confirmou HTTPS, autenticação, abertura do contrato, upload da minuta fictícia, preenchimento do Word e download do PDF convertido pelo worker.

Na rodada real de 2 de dezembro, a conversão dos três dumps em banco isolado concluiu as 11 etapas em cerca de 16 minutos. Após aplicar os 3.248 aceites de PEND-103, a conferência totalizou 40 divergências de contagem ou mapeamento e 1.518 ocorrências pendentes. Todas as comparações financeiras e de saldos passaram.

A cópia operacional restaurada no PostgreSQL da homologação manteve 1 escritório, 25 usuários legados, 12.076 pessoas, 10.829 processos, 16.485 contratos, 1.029 contas e 2.281 lançamentos. A verificação pública confirmou o bloqueio sem a credencial do ingresso HTTPS, login com segundo fator e exibição de registros em Clientes, Contratos e Contas a receber. A conta ficou pronta para o operador configurar seu autenticador. A carga publicada usa as tabelas da aplicação e mantém as integrações externas desconfiguradas. O acervo de documentos e assinaturas fica para outra rodada.

O banco usado pela homologação continua se chamando `curciol` e a base de demonstração foi preservada como `curciol_demo_20261202`. Para reverter na homologação, pare apenas web e worker desse ambiente, renomeie os dois bancos na mesma transação e reinicie os serviços. O operador definiu domínio e contêiner distintos para a futura produção.

## Ensaio com os dumps de 2 de dezembro de 2026

O ensaio no PostgreSQL 17 isolado restaurou uma cópia de cada dump em seu próprio banco. A consolidação copiou 198 tabelas de origem para o schema `legacy` do destino descartável. O operador deixou `files/` e `assinaturas/` fora desta rodada.

| Passo | Duração |
|---|---:|
| Restauração de `curciol` | 23 s |
| Restauração de `curciol_communication` | Menos de 1 s |
| Restauração de `curciol_log` | 15 s |
| Consolidação no schema `legacy` | 56 s |
| Aplicação das 39 migrações do destino | 10 s |

Os mapas foram conferidos com os catálogos dos dumps. As decisões sobre Cartão e sobre os estados históricos das requisições estão em PEND-099.

Uma tentativa foi revertida depois de 27 min 48 s ao validar a restrição de resíduo das parcerias. O legado grava os percentuais em pontos percentuais e o destino guarda frações. O ETL passou a dividir os quatro campos por 100, preservando o participante marcado. Foram também mapeados os códigos legados `A` e `D` dos ajustes por profissional para acréscimo e desconto, respectivamente, com os valores originais.

A segunda tentativa passou pela etapa de levantamentos e foi revertida aos 17 min 57 s porque o PostgreSQL com `max_locks_per_transaction = 64` esgotou a tabela de travas durante a etapa de comunicação. Para a repetição, a suíte sintética e a carga usam instâncias distintas. O novo destino usa `max_locks_per_transaction = 512`, recebeu as 198 tabelas do dump consolidado em 31 s e aplicou as migrações em 7 s.

O operador aprovou preservar como históricas as 26 requisições adicionais que repetem as combinações de processo e tipo. A migração mantém os IDs das requisições e os vínculos de credores, pagamentos, levantamentos e contas. As requisições importadas seguem as regras usuais de edição e levantamento, com as permissões existentes. Veja PEND-100.

A carga com a migração de requisições históricas concluiu as 11 etapas em 26 min 44 s. Foram conferidas 26 requisições históricas, 49 vínculos de credores, 3 levantamentos e 16 contas vinculadas. Também foram carregadas as 14 parcerias e 1.055.394 alterações de auditoria. Dos 109 lançamentos de Cartão, 100 entraram. Os outros 9 pertencem a contas ausentes no destino.

A conferência terminou em 38 s e reprovou com 66 divergências, distribuídas em 48 contagens por tabela, 2 tabelas sem mapeamento, 8 comparações de contas e lançamentos e 8 comparações de saldos. A quarentena soma 6.115 ocorrências abertas, incluindo 3.248 concessões sem correspondência confirmada e 962 ocorrências de arquivos ausentes. As 50 contas ausentes têm conflito com o tipo e o número de documento de outra conta do mesmo escritório. Veja PEND-101.

O operador aprovou preservar as 50 contas, seus números de documento e seus lançamentos como histórico. A migração identifica as contas adicionais pelo ID por escritório, tipo de documento e número. Todas as contas e parcelas entram na conferência de valores e seguem as regras de edição e baixa conforme seu estado, inclusive as 20 com parcelas abertas. Veja PEND-102 e PEND-107.

Na repetição com as contas históricas, o dump consolidado foi restaurado e indexado em 34 s. As 41 migrações levaram 7 s e as 11 etapas de carga, 18 min 49 s. Foram conferidas 50 contas históricas, 258 lançamentos vinculados, todos os 109 lançamentos de Cartão e os 107 ajustes de profissionais. As contagens das requisições históricas e de seus vínculos permaneceram iguais às da rodada anterior.

Todas as comparações de valores financeiros e saldos passaram. Com o aceite registrado das 3.248 concessões de acesso em PEND-103, a conferência levou 24 s e reprovou com 42 divergências de contagens e mapeamento. Restaram 1.893 ocorrências, incluindo 962 do acervo excluído nesta rodada. Entre as demais estão 268 endereços com CEP inválido, 218 acessos ao portal com documento inválido ou ausente e 107 contas cujo ID de origem também está ausente no dump. Consulte PEND-104 para retomar.

O operador confirmou que o comportamento em produção é a referência de compatibilidade. A inspeção da cópia confirmou 8.035 endereços, dos quais 268 têm CEP de um ou sete dígitos. A migração de compatibilidade conserva esses valores e permite manter o CEP registrado ao editar o endereço. Nos 218 cadastros de portal em análise, a cópia mostrou ausência de usuário numérico, que é o campo consultado pelo PHP. O código do PHP e a cópia confirmaram que 107 referências em `conta_origem_id` identificam atendimentos. A carga preserva esses vínculos pela coluna `atendimento_id` e trata como origem financeira as outras 493 referências. Veja PEND-105 a PEND-107.

O reensaio com 42 migrações carregou as 11 etapas em 17 min 19 s. Foram confirmados no destino os 268 CEPs curtos originais, os 107 vínculos de atendimento e os 493 vínculos de origem financeira. Após aplicar novamente o aceite de acesso de PEND-103, a conferência manteve os totais e saldos conciliados, com 38 divergências de contagem, duas tabelas sem mapeamento e 1.518 ocorrências pendentes, incluindo 962 do acervo.

O reensaio mais recente restaurou as 198 tabelas em PostgreSQL isolado e carregou as 11 etapas com a revisão `c3d6556`. Os tempos registrados somaram 16 minutos. A restauração levou 64 s, as 55 migrações levaram 25 s, a carga levou 830 s e a conferência levou 41 s. O relatório registrou 3.256 ocorrências aceitas, 969 pendentes e 11 diferenças de contagem. Contas, lançamentos, saldos, levantamentos, repasses e portal conferiram. As diferenças e o acervo adiado estão em PEND-104, PEND-108, PEND-110 e PEND-112.

Após conciliar o nome de nacionalidade duplicado na mesma cópia, a conferência confirmou os 188 nomes distintos esperados. O relatório passou a registrar 3.257 ocorrências aceitas, 969 pendentes e 10 diferenças de contagem. A linha duplicada não tinha vínculos com pessoas nessa cópia. Em cargas futuras, os cadastros que apontarem para um ID duplicado com o mesmo nome serão associados ao registro importado.

Em 4 de dezembro o operador autorizou a cópia de leitura de `files/` e `assinaturas/`. O arquivo compactado continha 3.013 arquivos e foi verificado por SHA-256 antes da extração no staging privado. A carga restaurou 198 tabelas em 25 s, aplicou as migrações em 10 s e concluiu as 11 etapas em 825 s. O reensaio da etapa 11 com a leitura dos nomes-base do PHP levou 56 s, incluindo a conferência. Foram inseridos 807 documentos de contrato, 20 de atendimento e 32 variantes de modelos na homologação existente, com 1.622 arquivos verificados no volume privado. Nenhuma linha do dump vincula a assinatura avulsa copiada a um cadastro ou remetente.

## Verificações antes de liberar o tráfego

- [ ] Conferência do ETL com código zero, sem divergência monetária e com cada ocorrência de quarentena resolvida ou aceita pelo negócio.
- [ ] Domínio com certificado HTTPS válido, `/api/health` com `ok` e `db` verdadeiros, e web, worker e banco saudáveis no Dokploy.
- [ ] Equipe entra com uma conta de teste autorizada, conclui o segundo fator e vê os recursos do escritório ativo. A troca de escritório muda os resultados e o detalhe de outra unidade retorna 404.
- [ ] Conta de teste do portal entra, vê a família processual esperada e só abre o PDF vinculado ao seu próprio cadastro.
- [ ] Contas, extrato, saldo e repasses coincidem com a amostra aprovada no relatório do ETL. A equipe abre ao menos um DOCX e um PDF migrados pelo fluxo de download autorizado.
- [ ] Rotação registrada para as credenciais de APChat, APMail, SMTP, banco e chaves do aplicativo. A chave de cifragem usada no ETL é a mesma usada para ler os segredos cifrados no destino. Se a chave mudar após a carga, cifre novamente as integrações com a chave nova antes de habilitá-las.
- [ ] Integrações configuradas por escritório. Em homologação, confira a fila e o worker com destinos de teste autorizados. Registre sucesso e falhas sem copiar tokens, senhas ou dados pessoais para o roteiro.
- [ ] Janela e ponto de rollback confirmados. Política de backup e teste de restauração aprovados na tarefa 15.6 antes de alterar o DNS de produção.

## Sequência da virada

1. Confirme a aprovação da homologação e da política de backup da tarefa 15.6. Combine a janela e o ponto de decisão de rollback com o operador.
2. Congele o PHP em modo somente leitura, gere os dumps finais e copie o acervo. Repita a restauração em staging e a carga para o destino novo.
3. Revise o relatório, a quarentena e uma amostra dos arquivos. Avance após a conferência aprovada.
4. Rotacione os segredos e configure as integrações por escritório. Verifique permissões, login da equipe e do portal, visibilidade de processos, totais financeiros e abertura dos documentos antes de liberar o tráfego.
5. Na janela acordada, ligue os jobs, vire o DNS e confirme HTTPS e os fluxos operacionais. Mantenha o PHP em modo somente leitura durante a validação.
6. Se a validação falhar, interrompa as escritas e os jobs do sistema novo, reverta o DNS e reabra o PHP. Se o sistema novo já tiver recebido operações, registre-as para conciliação antes de liberar escritas novamente.
