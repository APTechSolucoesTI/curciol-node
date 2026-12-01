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
