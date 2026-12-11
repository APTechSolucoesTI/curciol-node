# Prompt de implementação e ensaio da importação do Curciol

## Objetivo

Complete e valide a migração dos dados do Curciol PHP para o Curciol Node. Use o ETL existente em `tools/etl` e preserve o modelo operacional do Node. Entregue importadores, testes, mapas versionados, um roteiro reproduzível de ensaio e um relatório de conferência. A autorização desta tarefa cobre o desenvolvimento e a carga em ambiente isolado.

Leia estes arquivos antes de alterar código.

- [AGENTS.md](../../AGENTS.md), [Prompt Mestre](../PROMPT-MESTRE.md) e [Mudanças do sistema novo](../MUDANCAS-SISTEMA-NOVO.md).
- [Diagnóstico dos backups e plano](ANALISE-E-PLANO-MIGRACAO-2026-12-11.md) e [inventário completo](INVENTARIO-DE-PARA-2026-12-11.md).
- [Relatório de banco, seções 5 a 7](../engenharia-reversa/12-banco-de-dados.md), [fase 14](../plano/FASE-14-etl-migracao.md), [pendências PEND-098 a PEND-116](../plano/PENDENCIAS.md) e [roteiro de virada](../plano/ROTEIRO-VIRADA.md).

As regras de produto vêm de `MUDANCAS-SISTEMA-NOVO.md` e das decisões registradas pelo operador. As contagens de 11/12/2026 servem de referência para este pacote. A carga final usa o manifesto e as contagens do snapshot entregue para a virada.

## Ambiente e insumos

1. Receba os backups customizados separados de `curciol`, `curciol_communication` e `curciol_log`, e os diretórios correspondentes de `files/` e `assinaturas/`. Trabalhe com cópias locais em leitura. A extração da produção pertence ao operador. Preserve o repositório PHP como fonte de leitura quando os relatórios citarem um comportamento específico.
2. Crie um manifesto com hash, versão, tamanho e timestamp de cada dump e do pacote de arquivos, corte de retenção em `America/Sao_Paulo`, revisão do ETL, versão do PostgreSQL e identidade do ambiente de ensaio. Confira o catálogo dos arquivos com `pg_restore --list`. Prepare a restauração em três bases privadas e sem saída para integrações. Revise DDL e falhe diante de objetos ou nomes inesperados. Use cliente compatível com o formato 1.16. Valide a consolidação com a versão do PostgreSQL operacional do Node.
3. Carregue a cópia bruta no schema `legacy` de um banco candidato dedicado, depois aplique as migrações do Node. `ETL_DESTINO_DATABASE_URL` aponta para esse candidato, com `LEGADO_FILES_DIR` de leitura e `FILES_DIR` exclusivo e vazio. Separe os destinos do teste de integração, do ensaio e da execução operacional. Antes de qualquer carga, valide a identidade do destino e a ausência de dados operacionais. `tools/etl/ensaio.sh` espera o dump consolidado de `legacy`, e a validação deve cobrir também a etapa anterior, partindo dos três arquivos entregues.
4. Use a chave de criptografia do ambiente para os segredos do candidato, e provedores simulados no ensaio. Mantenha workers, expurgos, APChat, APMail, sincronização de publicações e SMTP externos desligados durante a carga e a conferência. Passe credenciais por mecanismo seguro de configuração e redija mensagens de erro. Guarde SQL bruto, relatórios detalhados de quarentena e acervo em área privada.

## Implementação

### 1. Inventário executável

- Versione uma política por tabela de origem e uma matriz de campos com tipos, chaves, transformações, destino, relações e tratamento de colunas sem equivalente. Inclua decisões explícitas para manter no bruto, recalcular, aplicar retenção e preservar histórico. Use PK ou composição estável para vínculos sem ID, e distinga a origem dos três bancos.
- Reaproveite as 11 etapas. Use duas passagens em dependências cíclicas, como parcela/extrato, vínculos históricos, família processual e referências entre templates. Preserve IDs onde são estáveis. Se houver fusão, persistir o vínculo origem → destino com a razão e conferir cada referência dependente. Trate sequências/identities, contadores de documentos financeiros e a compatibilidade de IDs fixos de lookup.
- Nos loaders genéricos, detecte deriva de colunas de negócio e classifique o motivo real da rejeição, sem publicar valores pessoais. Construa o relatório em termos de chave importada, conciliada, retida como histórico, fora por decisão de escopo/retenção ou em quarentena. Verifique se cada chave recebeu um único desfecho.

### 2. Histórico do sino e lacunas de comunicação

- Implemente `system_notification` → histórico de notificações do Node. Valide o destinatário em `usuario_escritorio`, interprete a data no fuso do legado e preserve os estados de leitura `Y/N`. A origem não guarda o instante de leitura. Preserve essa distinção no modelo escolhido e mantenha a regra de visibilidade por conta e escritório.
- Transforme somente ações do PHP reconhecidas em rotas internas com registro presente e autorizado. Para destinos descartados ou desconhecidos, preserve a mensagem com tratamento seguro de texto e sem ação. Não despache notificações antigas, e-mails, mensagens ou lembretes por causa da carga. Teste as 9.408 chaves, as 376 não lidas e os vínculos de destinatário da cópia de referência.
- Classifique as 11 mensagens internas antigas como acervo privado pendente de decisão de exibição. Não use `mensagem` como destino automático para elas. Faça inventário de referências de caixas, cursor de sincronização, filas e IDs externos. Reavalie as quatro preferências, a associação APMail e a mensagem sem destino de PEND-110 com a nova cópia.

### 3. Domínios e exceções históricas

- **Escritório, equipe e portal.** Mapeie unidade padrão e adicionais, grupos e ações confirmadas. Compare permissões efetivas pós-carga. Preserve os logins elegíveis conforme MUDANCAS §6.4. Bcrypt legado é readaptado no login, MD5 exige redefinição e senhas elegíveis do portal são convertidas para Argon2id. Não publique senha em texto, tokens, hash ou credencial de integração. Não atribua conta de portal a outra pessoa pelo CPF ou telefone sem vínculo confirmado. A associação a um representante depende do cliente autorizado.
- **Agenda e fichas.** Preserve a permissão por vínculo de profissional e os períodos históricos. Mapeie o estado 7 e documente vínculos antigos de estado. Preserve a precificação dos procedimentos, anexos e históricos aplicáveis. Recalcule total de atendimento com decimal. Verifique reservas futuras que precisem de novos links. Históricos fora das condições atuais ficam identificados, sem efeito em disponibilidade, baixa ou envio.
- **Processos, publicações e requisições.** Preserve família processual, vínculos de publicações, etapas, prazos, tarefas e andamentos. Confira histórico de múltiplos principais e eventos repetidos. Se houver valor da causa acima da precisão, preserve o processo e vínculos e mantenha o valor original em trilha restrita conforme PEND-112. Separe número e data DEPRE. Teste os 30 registros adicionais de requisições com a mesma chave processo/tipo, seus dependentes e seus fluxos autorizados.
- **Contratos, contas, parcelas e lotes.** Mantenha contraparte, cliente, caixa, centro de origem, ajustes, estados e vínculo quando pagos ou estornados. Use `numeric`/decimal com arredondamento registrado. Teste as 52 contas históricas por chave de numeração duplicada, os 107 vínculos de atendimento e os 643 vínculos de conta de origem. Preserve as cinco referências de lote incompletas como histórico. Reconcilie os totais financeiros com diferença de 0,00.
- **Levantamentos e repasses.** Converta pontos percentuais em frações e preserve períodos e participante do resíduo. Reconcilie por pagamento, ficha e beneficiário. Confira `anterior_publicacao`, `recebido_sem_repasse` e os totais `z`, `aa`, `ac` e `ad` definidos no código. Teste cancelamento, estorno e vínculo de saldo nos casos históricos elegíveis.
- **Documentos e logs.** Concilie metadados, caminhos, tamanho, hash, tipo, versionamento, documentos invalidados, associação DOCX/PDF e permissões de download. Investigue os 103 casos do aceite de homologação sem aplicar o aceite por padrão. Aplique as janelas de retenção com um corte fixo para o par carga/conferência. Valide mascaramento e classifique perdas deliberadas de conteúdo de auditoria ou cron. A política de guardar valores de antes/depois exige decisão e tratamento de dados pessoais.

### 4. Ensaio e aprovação

- Execute o fluxo completo em uma base dedicada com a mesma versão operacional da produção do Node. Meça restauração, consolidação, inserção, conferência, espaço e locks. Rode o segundo ensaio em base nova e exercite a reexecução de uma carga interrompida, a perda de vínculo e a recuperação de arquivo no ambiente isolado. Trate a recarga por etapa com a mesma trava e a ordem de dependências, pois o executor usa `TRUNCATE ... CASCADE` em parte das etapas.
- Verifique chaves e vínculos físicos e lógicos, valores e livros financeiros, saldos por caixa, estados/períodos, acessos do portal, ano/data e contadores, conteúdos visíveis nos fluxos de atendimento e processo, avisos do sino e o acervo. Inclua prova de que o próximo ID e a próxima numeração financeira são válidos. Faça testes de autorização com dois escritórios e de caminhos de arquivo rejeitados. Teste integrações com adaptadores simulados e prove ausência de envios durante o ensaio.
- Execute `pnpm lint`, `pnpm typecheck`, `pnpm test` e `pnpm build`, e os testes E2E dos fluxos impactados. A entrega operacional exige `pnpm etl conferir` com saída zero, diferença monetária de 0,00, nenhuma quarentena pendente, reconciliação por chave e arquivos obrigatórios abertos pelo fluxo autorizado. Exceções exigem evidência e aceite explícito pela chave da origem no snapshot corrente.
- Entregue o procedimento executado e os tempos, o relatório agregado, o manifesto de aceites, o resultado da reexecução e o roteiro de rollback. Mantenha decisões abertas registradas e faça commits no padrão do repositório. Revisões de contagem, schema e acervo precisam ficar rastreáveis até o manifesto do pacote.

## Operação após o ensaio

Aplique a sequência de virada somente com autorização operacional separada, backup restaurável aprovado na tarefa 15.6, janela confirmada e um responsável pela decisão de retorno.

1. O operador pausa as escritas do PHP e seus jobs, extrai os três dumps e sincroniza o acervo. A carga parte das cópias entregues com hashes conferidos.
2. Repita a carga e a conferência no candidato dedicado. Confirme autenticação, portal, dados financeiros, visibilidade entre escritórios e abertura de arquivos.
3. Na janela aprovada, o operador direciona o tráfego, libera escritas no Node e habilita integrações com cursor e verificações de duplicidade. Monitore os fluxos essenciais e mantenha o PHP somente para leitura durante a validação.
4. No retorno, suspenda escritas e envios no Node antes de voltar o tráfego. Se o Node gravou operações, registre, preserve e concilie a diferença antes de reabrir o PHP para escrita. Registre a decisão de descarte/retorno do candidato e a retenção do pacote de origem.
