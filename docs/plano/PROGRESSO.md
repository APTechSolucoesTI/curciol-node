# Progresso da implementação

| Data | Tarefa | Resumo | Commit |
|---|---|---|---|
| 2026-11-19 | PRE.1 | Node v24.21.0 e pnpm 9.15.9 verificados | `2fec5a3` |
| 2026-11-19 | PRE.2 | Docker Engine 29.9.3 e hello-world verificados | `2fec5a3` |
| 2026-11-19 | PRE.3 | Repositório local e gitignore preparados | `2fec5a3` |
| 2026-11-19 | PRE.4 | Conferência final do ambiente | `3894fe7` |
| 2026-11-19 | 00.1 | Monorepo pnpm e lint de SQL, código dinâmico e HTML | `d336660` |
| 2026-11-19 | 00.2 | PostgreSQL 16 local e de testes com healthchecks ativos | `38b5b9f` |
| 2026-11-19 | 00.3 | Next.js 15 standalone, Design System, temas e tabela configurável | `47017ca` |
| 2026-11-19 | 00.4 | Menu do Curciol, páginas provisórias e E2E de navegação e tema | `b7b64bf` |
| 2026-11-19 | 00.5 | Imagens web e worker, checagem de conexão com o PostgreSQL local e LibreOffice | `c4aca92` |
| 2026-11-19 | 01.1 | Money imutável, datas de São Paulo e ErroNegocio | `0cc327b` |
| 2026-11-19 | 01.2 | Cliente Drizzle, oito tabelas e migração inicial do PostgreSQL | `3bbddae` |
| 2026-11-19 | 01.3 | Contexto da API, autorização, validação, erros e CSP com nonce | `68e4dfd` |
| 2026-11-19 | 01.4 | Auditoria transacional, AES-256-GCM e redação de logs | `26dc99d` |
| 2026-11-19 | 01.5 | Upload por tipo real e tamanho, download autorizado por escritório e dono | `d05218c` |
| 2026-11-19 | 01.6 | Preferências da tabela por usuário e notificações com ETag | `85d95bf` |
| 2026-11-19 | 01.7 | Agendamento com lock no PostgreSQL, registro de execuções, notificações de falha e outbox com filtro de ambiente e retentativas. | `3b14170` |
| 2026-11-19 | 01.8 | Cadastro do escritório ativo com CNPJ validado, logo privado, auditoria, inativação e estado das integrações. | `9d53d1e` |
| 2026-11-19 | 02.1 | Migração de usuários, vínculos, permissões, sessões, tokens e logs do acesso. Seed idempotente de grupos e programas do menu. | `5d09aab` |
| 2026-11-19 | 02.2 | Login com Argon2id, migração de bcrypt, limite de tentativas, TOTP, sessões com expiração e troca segura de escritório. | `98b6ac4` |
| 2026-11-19 | 02.3 | Cadastro TOTP opcional ou inicial restrito, link único de redefinição e conteúdo protegido na fila de e-mail. | `94c87f7` |
| 2026-11-19 | 02.4 | União de grupos e permissões diretas, proteção de contas Admin, revogação por troca de grupo e alertas de jobs por escritório. | `193de1b` |
| 2026-11-20 | 02.5 | Login, perfil, gestão de usuários e grupos, sessões e logs, com autorização por escritório. | `f7444a2` |
| 2026-11-20 | 03.1 | Migração de 25 tabelas de pessoas e cadastros, chaves por escritório, índices de documentos e contatos, fixtures e validação de cidade. | `a36f23a` |
| 2026-11-20 | 03.2 (documentos) | Validação de CPF/CNPJ e RG/CIN, duplicidade por escritório, aviso de RG, homônimos e auditoria transacional. | `9243b3d` |
| 2026-11-20 | 03.2 (contatos) | Sincronização transacional do contato principal, busca por telefone, representantes e confirmação de trocas. | `dfbf936` |
| 2026-11-20 | 03.2 (papéis) | Papéis implícitos, cadastro profissional, classificações, endereços e representantes no escritório. | `dcf4267` |
| 2026-11-20 | 03.2 (inativação) | Inativação com vínculos preservados, classificação em uso, retirada de consentimento e testes transacionais. | `25b372c` |
| 2026-11-20 | 03.3 | Consulta de CEP e CNPJ com adaptador fake, cache prioritário e localidade por IBGE. | `b60da25` |
| 2026-11-20 | 03.4 | Seis listas e formulário de Pessoas, API autorizada, consultas, arquivos privados e E2E de cliente e representante. | `f1690c9` |
| 2026-11-20 | 03.5 | Oito catálogos com ConfigurableTable, edição, inativação, CEP e permissões por programa. | `8cf4ade` |
| 2026-11-20 | 04.1 | Migração com 18 tabelas financeiras, precisão decimal, referências por escritório e estorno sem apagar a linha original. | `3320d7b` |
| 2026-11-20 | 04.2 | Contas e parcelas com numeração transacional, datas mensais, rateio, edição, cancelamento e auditoria. | `0186584` |
| 2026-11-20 | 04.3 | Quitações totais e parciais, descontos, estornos e movimentos de caixa com saldos transacionais e auditoria. | `d4735ec` |
| 2026-11-20 | 04.4 | Quitação, compensação, desfazimento e visão de lotes no extrato, com controle por escritório. | `6cce4d4` |
| 2026-11-20 | 04.5 | Fluxo por saldo devido, indicadores agregados e conferência noturna com alerta por escritório. | `01145bf` |
| 2026-11-20 | 04.6 | API e telas de contas, extrato, caixas, lotes, cadastros e dashboards, com PDF/XLSX em stream. | `3e36abe` |
| 2026-11-20 | 05.1 | Schema da agenda com 15 tabelas, estados e procedimentos locais, isolamento e mapeamento legado. | `7bdeb80` |
| 2026-11-20 | 05.2 | Horários livres em São Paulo, expediente, exceções, bloqueios e conflitos de agendas principais e convidadas. | `2f16d41` |
| 2026-11-21 | 05.3 | Criação transacional, repetição, edição, máquina de estados, procedimentos, auditoria e link de reunião. | `e7afd0f` |
| 2026-11-21 | 05.4 | Geração e desfazimento da ficha financeira, parceria fixa, rateio e proteção da conta originada. | `329003b` |
| 2026-11-21 | 05.5 | Agenda visual, listagem, cadastros, ficha financeira, PDF e confirmação pública. | `520c81d` |
| 2026-11-21 | 06.1 | Oito tabelas de atendimento, histórico datado, vínculos por escritório e migração 0017. | `77d5641` |
| 2026-11-21 | 06.2 | Ciclo da ficha, histórico, anexos, cobrança avulsa e interfaces com contratos e documentos. | `16d2cf1` |
| 2026-11-21 | 06.3 | Listas e ficha, anotação, histórico do cliente, anexos, exportações e formulários de documentos e contratos. | `3add4e9` |
| 2026-11-21 | 07.1 | Migração 0018 com 32 tabelas processuais, DEPRE em número e data, vínculos por escritório e índices de publicações. | `ba39f47` |
| 2026-11-21 | 07.2 | Processos e cadastros, família filtrada pelo cliente, pré-processo e adoção de publicações órfãs. | `75eab86` |
| 2026-11-23 | 07.3 | Importação, classificação, trava compartilhada, execução por escritório e painel de sincronização. | `d543d40` |
| 2026-11-23 | 07.4 | Sugestão, cálculo e confirmação de prazos, destaque textual, datas manuais e propagação confirmada para tarefas. | `0e8273a` |
| 2026-11-23 | 07.5 | Cadastro de requisições, expedição DEPRE, pagamentos e MLE, exclusão protegida e máquina de quitação ligada ao recálculo financeiro. | feat(processos): implementar requisições de pagamento |
| 2026-11-23 | 07.6 | API e telas de processos, vínculos, andamentos, publicações com keyset, prazos, requisições e cadastros processuais. | feat(processos): entregar API e telas processuais |
| 2026-11-23 | 08.1 | Migrações 0021 e 0022 com 25 tabelas, FKs de atendimento e financeiro, arquivos por escritório e preservação do histórico de clientes e documentos. | feat(contratos): criar esquema de contratos e documentos |
| 2026-11-23 | 08.2 | DOCX PhpWord, clones, moedas por extenso, conversão no LibreOffice e fila PostgreSQL com histórico e expurgo por escritório. | feat(documentos): preencher DOCX e converter PDF no worker |
| 2026-11-23 | 08.3 | Mapa dos marcadores por tipo de modelo, com 45 testes fictícios e renderização de DOCX para conferir a raiz e os dois clientes de um modelo misto. | feat(documentos): mapear variáveis por modelo |
| 2026-11-23 | 08.4 | Cadastro e assistente transacionais, condições de pagamento, descritivo manual, parcelas com centavos exatos, visibilidade e auditoria de vínculos. | feat(contratos): implementar cadastro e condições de pagamento |
| 2026-11-23 | 08.5 | Contas a receber solidárias ou por cliente, gerações com saldo, baixa de contrato assinado, preservação dos rateios históricos e desfazimento com auditoria. | feat(contratos): gerar e desfazer o financeiro dos pagamentos |
| 2026-11-23 | 08.6 | Geração privada de Word e PDF por cliente ou grupo misto, cláusulas numeradas, histórico por autor, invalidação administrativa e proteção de downloads. | feat(documentos): gerar Word e PDF com histórico privado |
| 2026-11-24 | 08.7 | API e telas de contratos, documentos e catálogos. O cenário de navegador confirmou upload, retomada da conversão, downloads, financeiro de R$ 1.000,00 e vínculo com pré-processo. Lint, typecheck, 428 testes e build passaram. | feat(contratos): entregar API e telas de contratos e documentos |
| 2026-11-24 | 09.1 | Esquema de levantamentos, repasses e contas do cliente, ficha única por pagamento, chaves por escritório e um destinatário do resíduo por parceria. Lint, typecheck, 438 testes e build passaram. | feat(levantamentos): criar esquema financeiro e de repasses |
| 2026-11-24 | 09.2 | Cálculo do levantamento e rateio de honorários em centavos. Os 20 casos da planilha, os valores intermediários e a atribuição do resíduo ao participante marcado foram conferidos. Lint, typecheck, 462 testes e build passaram. | feat(levantamentos): calcular honorários e rateios do levantamento |
| 2026-11-24 | 09.3 | Parcerias por escritório, validando a soma de 100% por período, o destinatário do resíduo, o cálculo em dias corridos e a composição Previdência. Edições preservam os repasses anteriores. Lint, typecheck, 502 testes e build passaram. | feat(levantamentos): validar parcerias e percentuais por período |
| 2026-11-24 | 09.4 | Geração única por pagamento, contas do cliente pela baixa, proteção de pagamentos conciliados e estorno com histórico. O saldo e o estado da requisição voltam ao desfazer. Lint, typecheck, 517 testes e build passaram. | feat(levantamentos): gerar e reverter financeiro dos pagamentos |
| 2026-11-24 | 09.5 | Prestação de contas em PDF A4 e DOCX Calibri 11, gerada em memória. O exemplo 14 confirmou AA de R$ 3.634,18 e os dois formatos foram inspecionados com e sem logo. Lint, typecheck, 519 testes e build passaram. | feat(levantamentos): gerar prestação de contas em PDF e Word |
| 2026-11-24 | 09.6 | Repasses por recebimento, vencimento e estorno, liberação de parcelas anteriores, acesso por colaborador e relatórios PDF/XLSX. A projeção de caixa inclui os repasses em aberto. Lint, typecheck, 536 testes e build passaram. | feat(levantamentos): gerar, liberar e consultar repasses a colaboradores |
| 2026-11-24 | 09.7 | API, prévia e ficha do levantamento, prestação em PDF e Word, listagens de parcerias e repasses e vínculo pela requisição. Lint, typecheck, 540 testes, build e 22 cenários de navegador passaram. | feat(levantamentos): disponibilizar geração, fichas e relatórios |
| 2026-11-25 | 10.1 | 14 tabelas de mensageria, templates e APChat com auditoria, referências por escritório, índices de FK, fila de até 24 tentativas e deduplicação do webhook. Lint, typecheck, 547 testes e build passaram. | feat(mensageria): criar esquema de WhatsApp e APChat |
| 2026-11-25 | 10.2 | Adaptadores HTTP e leitura do APChat, fakes, configuração cifrada por escritório e saída WhatsApp do worker com chave estável. Consultas conferidas em PostgreSQL local com funções fictícias. Lint, typecheck, 557 testes e build passaram. | feat(apchat): implementar adaptadores e ligar a saída WhatsApp |
| 2026-11-25 | 10.3 | Webhook APChat autenticado por chave e IP, com limite de 300 requisições por minuto e 1 MiB por corpo. Registra metadados idempotentes por escritório e valida instantes recebidos na janela de cinco minutos. Lint, typecheck, 562 testes e build passaram. | feat(apchat): autenticar e deduplicar webhook de eventos |
| 2026-11-25 | 10.4 | Templates padrão idempotentes, validação e prévia em texto, importação da Meta e envio pelo outbox com consentimento e revalidação da janela de 24 h. Lint, typecheck, 571 testes e build passaram. | feat(mensageria): preparar templates e envios pelo outbox |
| 2026-11-25 | 10.5 | Confirmação automática, primeira resposta válida entre telefones, lembretes com cancelamento e avisos, e jobs de respostas, contatos e limpeza do webhook. Lint, typecheck, 579 testes e build passaram, incluindo a carga nativa do worker. | feat(agenda): processar confirmações e lembretes do APChat |
| 2026-11-25 | 10.6 | Sincronização e vínculos de contatos, espelho separado, conciliação, atendentes por servidor e visibilidade de tickets e histórico. Lint, typecheck, 589 testes e build passaram. | feat(apchat): sincronizar contatos e aplicar visibilidade |
| 2026-11-25 | 10.7 | API, telas e configuração cifrada do APChat. A prévia foi inspecionada em desktop, tablet e celular. Lint, typecheck, 594 testes, build e confirmação por WhatsApp fictício no navegador passaram. | feat(apchat): ligar telas e validar confirmação por WhatsApp |
| 2026-11-25 | Revisão 10 | Encerramento das mensagens anteriores ao trocar o cliente do agendamento e desvinculação dos atendentes ao trocar a origem do APChat. Lint, typecheck, 596 testes, build, 23 E2E e verificador das 68 RN passaram. | fix(apchat): invalidar envios e vínculos após mudanças |
| 2026-11-26 | Revisão 10 | Transação por saída e revalidação do lembrete na hora do envio, com travas alinhadas à edição da agenda e vagas para lembretes prontos. Lint, typecheck, 603 testes, build, 23 E2E e verificador das 68 RN passaram. | fix(mensageria): isolar saídas e revalidar lembretes |
| 2026-11-26 | Revisão 10 | Atualização dos tickets do balão por evento do escritório ou impressão digital, índice da migração 0030 e preferência do próprio atendente. Lint, typecheck, 605 testes, build, 23 E2E e verificador das 68 RN passaram. | fix(apchat): atualizar o balão pelos eventos do escritório |
| 2026-11-26 | Revisão 10 | Filtros de origem, habilitação e categoria vazia, prévia de WhatsApp atualizada durante a edição e proteção dos templates de somente leitura. Lint, typecheck, 607 testes, build, 23 E2E e verificador das 68 RN passaram. | fix(apchat): completar filtros e prévia dos templates |
| 2026-11-26 | Revisão 10 | Situação por telefone ativo, fila, detalhe e retomada da sincronização de contatos. Lint, typecheck, 608 testes, build, 24 E2E e verificador das 68 RN passaram. | feat(apchat): detalhar e retomar sincronização de contatos |
| 2026-11-26 | Revisão 10 | Conversa dos contatos sem vínculo, abertura do ticket pelo app e troca de telefone com confirmação e transferência em fila. Lint, typecheck, 609 testes, build, 25 E2E e verificador das 68 RN passaram. | feat(apchat): abrir conversas e confirmar troca de telefone |
| 2026-11-26 | Revisão 10 | Filtros e exportações de contatos por escritório, com seleção de telefone válido, preferências de colunas e CSV protegido. Lint, typecheck, 611 testes, build, 26 E2E e verificador das 68 RN passaram. | feat(apchat): filtrar e exportar contatos |
| 2026-11-26 | Revisão 10 | Cadastro a partir da conversa de contato sem vínculo, com papéis autorizados, preenchimento inicial e retorno à conversa após salvar. Lint, typecheck, 611 testes, build, 27 E2E e verificador das 68 RN passaram. | feat(apchat): abrir cadastro pela conversa do contato |
| 2026-11-26 | Revisão 10 | Criação de templates de resposta no editor, com variáveis, seleção automática e preservação do rascunho. Lint, typecheck, 612 testes, build, 28 E2E e verificador das 68 RN passaram. | feat(apchat): criar templates de resposta pelo editor |
| 2026-11-26 | Revisão 10 | Confirmação para ignorar contatos na conversa e na listagem, com cancelamento, recuperação de falha e restauração. Lint, typecheck, 613 testes, build, 29 E2E e verificador das 68 RN passaram. | fix(apchat): confirmar antes de ignorar contatos |
| 2026-11-26 | 11.1 | Esquema SMTP e APMail, assinatura por remetente com histórico, tentativas de envio e índices de consulta por escritório. Migrações 0031 e 0032, lint, typecheck, 617 testes e build passaram. | feat(email): criar esquema de e-mail e APMail |
| 2026-11-26 | 11.2 | Envio SMTP autenticado pelo outbox, assinaturas, anexos e histórico de tentativas. Lint, typecheck, 624 testes e build passaram. | feat(email): enviar mensagens e lembretes por SMTP |
| 2026-11-26 | 11.3 | Sincronização APMail a cada cinco minutos, reconciliação diária, limite por token e histórico por pessoa, caixa e escritório. Lint, typecheck, 629 testes e build passaram. | feat(apmail): sincronizar histórico por escritório |
| 2026-11-27 | 11.4 | Prévia, envio com anexos, configuração SMTP, templates, envelope APMail e histórico integrado. Migrações 0033 e 0034, lint, typecheck, 639 testes, build e E2E focado passaram. | feat(email): disponibilizar envio e historico do APMail |
| 2026-11-27 | Revisão 11 | SMTP com assinatura por remetente, outbox e tentativas. APMail com consultas pelo worker, atualização de caixas, envelope e histórico de clientes. Lint, typecheck, 639 testes, build e 30 E2E passaram. Cobertura do relatório 09: 48 de 48 RN, zero descartes. | test(email): concluir revisao da fase 11 |
| 2026-11-27 | Merge 11 | Merge local na main em f6d2e5c. Lint, typecheck, 639 testes, build, 30 E2E e o verificador das 48 RN passaram após o merge. | docs(plano): registrar a validação da fase 11 na main |
| 2026-11-27 | 12.1 | Dez tabelas de tarefas e preferências, vínculos por escritório, validação de horas e consulta por cliente. Migrações 0035 e 0036, lint, typecheck, 643 testes e build passaram. | feat(tarefas): criar esquema e consulta por cliente |
| 2026-11-27 | 12.2 | Serviços de criação, status, permissões, comentários, horas, atribuição e prazos de publicações. Listagens com contadores e vínculos. Lint, typecheck, 653 testes e build passaram. O relatório 10 tem 26 de 26 regras com testes. | feat(tarefas): implementar serviços e regras do fluxo |
| 2026-11-27 | 12.3 | Serviços dos dashboards de Agendamento e Atendimento com filtros validados, valores decimais e escopo por escritório. PEND-087 registra os cinco indicadores de Atendimento após o descarte de convênio. Lint, typecheck, 656 testes e build passaram. | feat(dashboard): calcular indicadores de agendamento e atendimento |
| 2026-11-27 | 12.4 | API, lista, formulário, consulta, kanban, Gantt, PDF, configuração, preferências, notificações e dashboards. Fluxo da publicação até a entrega validado no navegador. | feat(tarefas): integrar API e telas de tarefas e dashboards |
| 2026-11-27 | Revisão 12 | Lint, typecheck, 660 testes, build e 31 E2E passaram. Cobertura do relatório 10 com 26 de 26 regras e zero descartes. | feat(tarefas): integrar API e telas de tarefas e dashboards |
| 2026-11-27 | Merge 12 | Após o merge local `3d1d9c8`, lint, typecheck, 660 testes, build, 31 E2E e o verificador das 26 RN passaram na main. | docs(plano): registrar a validação da fase 12 na main |
| 2026-11-28 | 13.1 | Credenciais e sessão do portal, primeiro acesso pelo outbox, recuperação de senha, compatibilidade com hash legado e delegação ao representante. Lint, typecheck, 665 testes e build passaram. | feat(portal): implementar credenciais e sessões do cliente |
| 2026-11-28 | 13.2 | API de processos, etapas, timeline, agendamentos e PDFs do titular da sessão. Lint, typecheck, 667 testes e build passaram. | feat(portal): consultar processos, agendamentos e documentos do cliente |
| 2026-11-28 | 13.3 | Telas responsivas, primeiro acesso, recuperação, acesso delegado e fluxo de envio pelo cadastro do cliente. Lint, typecheck, 669 testes, build e 33 E2E passaram. O fechamento da fase começa pela cobertura RN-INT do relatório 11. | feat(portal): entregar as telas e o fluxo de acesso do cliente |
| 2026-11-30 | Revisão 13 | 672 testes, build e 34 E2E passaram na branch. O verificador confirmou 18/18 regras do relatório 11, 9/9 do 04 e 9/9 do 13 no escopo da fase. | fix(integracoes): concluir a revisão de acesso do portal |
| 2026-11-30 | Merge 13 | Após o merge local `cbf7468`, lint, typecheck, 672 testes, build, 34 E2E e a cobertura das regras dos relatórios 11, 04 e 13 passaram na main. | docs(plano): registrar a validação da fase 13 na main |
| 2026-11-30 | 14.1 | CLI, ordem das etapas, schemas de migração, mapas versionados e recarga transacional com ajuste das identities. Lint, typecheck, 677 testes e build passaram. A repetição em série eliminou a disputa pela trava de testes entre web e worker. | feat(etl): estruturar a execução da migração |
| 2026-12-01 | 14.2 | Carga e transformações dos domínios, históricos filtrados por retenção, credenciais protegidas, valores decimais e quarentena. A carga do esquema legado fictício foi repetida duas vezes. Lint, typecheck, 681 testes e build passaram. As decisões de escopo e mapeamento estão em PEND-093 a PEND-095. | feat(etl): transformar e importar os dados legados |
| 2026-12-01 | 14.3 | Cópia privada com SHA-256, atualização de fotos, documentos, anexos e assinaturas, quarentena de referências inválidas e reversão de arquivos novos em caso de falha. Lint, typecheck, 684 testes e build passaram. | feat(etl): copiar e vincular arquivos legados |
| 2026-12-01 | 14.4 | Relatório Markdown com contagens, valores e saldos, levantamentos, percentuais e amostra do portal. A carga fictícia passou após aceitar a quarentena e reprovou com diferença de um centavo, percentual incompleto e visibilidade divergente. Lint, typecheck, 686 testes e build passaram. | feat(etl): conferir a migração com relatório auditável |
| 2026-12-01 | 14.5 | Ensaio com restauração, migrações, carga e conferência em 31 segundos, sem divergências, em banco local com dados fictícios. Roteiro registrado. Lint, typecheck, 689 testes, build e 34 E2E passaram. | feat(etl): ensaiar a virada com tempos por etapa |
| 2026-12-01 | 15.1 | Checklist P0/P1 e 24 regras cobertas. Permissão explícita no registro de rotas, varredura de segredos, verificação de rede e expurgo diário. PostCSS do Next.js corrigido, com zero avisos de severidade alta ou crítica e um moderado no uuid transitivo. Lint, typecheck, 694 testes, build e 34 E2E passaram. | feat(seguranca): verificar controles de publicação e expurgar logs |
| 2026-12-01 | 15.2 | ETL local com dados fictícios e conferência aprovada. Cinco listas medidas com p95 de até 50,87 ms e até quatro consultas. Calendário com 560 agendamentos e p95 de 33,20 ms. Lint, typecheck, 695 testes e build passaram. | test(performance): medir listas e calendário com a carga do ETL |
| 2026-12-01 | 15.3 | Cobertura de navegador das fases 03 a 13, com troca entre dois escritórios e filtro mensal dos painéis de agendamento e atendimento. Lint, typecheck, 695 testes, build e 36 E2E passaram. | test(e2e): cobrir a troca de escritório e os painéis operacionais |
| 2026-12-01 | 15.4 | Compose, volume privado compartilhado e healthchecks. Imagens implantadas no Dokploy de homologação após completar o empacotamento do worker. Os três serviços estão saudáveis, 39 migrações aplicadas e `/api/health` retornando 200 via HTTPS. Lint, typecheck, testes e build passaram. O firewall de borda foi informado pelo operador, conforme PEND-097. | feat(deploy): preparar o Compose e o roteiro do Dokploy |
| 2026-12-02 | 15.5, ensaio parcial | Restauradas 198 tabelas em banco isolado e aplicadas 41 migrações. A carga final preservou 26 requisições e 50 contas históricas, conciliou todos os valores financeiros e saldos e registrou o aceite de 3.248 concessões sem criar acessos. A conferência deixou 42 divergências e 1.893 ocorrências pendentes em PEND-104. Passaram lint, typecheck, 720 testes, build e 2 E2E. A verificação integral do relatório 13 apontou RN-SEG-015 para a revisão da fase. | fix(etl): preservar o histórico e conciliar o ensaio financeiro |
| 2026-12-02 | 15.5, compatibilidade | Comparação com o PHP e a cópia de produção. Preservação dos CEPs legados e da origem das 107 cobranças de atendimento. A conferência completa da carga e a revisão das fichas históricas seguem em PEND-104 a PEND-107. | fix(etl): preservar endereços e origens do legado |
| 2026-12-02 | 15.5, compatibilidade financeira | As contas importadas mantêm a numeração legada, a edição, a alteração de vencimento e a baixa conforme as mesmas regras das demais contas. Lint, typecheck, 721 testes, build e E2E financeiro passaram. | fix(financeiro): manter as operações das contas importadas |
| 2026-12-02 | 15.5, compatibilidade de requisições | Preservadas as operações das requisições importadas. O E2E gerou o financeiro de uma requisição marcada como histórica e conferiu sua ficha em três larguras. Lint, typecheck, 721 testes e build passaram. No reensaio real, foram confirmados 268 CEPs curtos e 600 vínculos de origem. O financeiro conciliou e a conferência deixou 40 divergências e 1.518 ocorrências em PEND-104. | fix(processos): manter as operações das requisições importadas |
| 2026-12-02 | 15.5, liberação funcional | Corrigido o pacote standalone para Node 24 e publicado no Dokploy com 42 migrações. O teste via HTTPS confirmou login, visita às telas operacionais, upload da minuta e downloads do Word preenchido e do PDF convertido pelo worker. Passaram lint, typecheck, 721 testes, build e 36 E2E. As 29 regras do relatório 13 têm testes. PEND-108 registra o backup de teste aguardado para o ensaio com dados reais. | fix(deploy): liberar homologação funcional com dados fictícios |
| 2026-12-02 | 15.5, teste com dados reais | Convertidos os três dumps entregues pelo operador e publicada a base no PostgreSQL da homologação do Dokploy. Totais financeiros e saldos conciliados. O navegador confirmou a proteção do domínio, login com segundo fator e registros em Clientes, Contratos e Contas a receber. PEND-104 registra os desvios restantes e PEND-108 confirma a produção em domínio e contêiner próprios. | chore(deploy): registrar carga real da homologação |
| 2026-12-03 | 15.5, reconferência do ETL | Preservados os 102 contatos com e-mail e telefone fora do formato, corrigida a elegibilidade do portal e carregados 1.300 logs de cron e um item encerrado do APChat. O processo com valor da causa fora da faixa voltou com seus vínculos, e cinco vínculos idênticos foram conciliados. O reensaio reduziu as divergências de 40 para 26 e manteve a conferência financeira. Passaram lint, typecheck, 721 testes, build, 36 E2E e cobertura de 29 regras do relatório 13. | fix(etl): conciliar acessos e registros do legado |
| 2026-12-03 | 15.5, permissão de atendimento | Restaurada a distinção entre consultar a agenda e manipular a ficha do atendimento. A migração preservou a permissão dos 72 vínculos existentes na cópia de ensaio. O formulário grava a concessão por profissional e o ETL a importa somente quando o indicador original é `S`. Passaram lint, typecheck, build e 37 E2E. Os 722 testes passaram por pacote, com repetição do teste PostgreSQL do APChat após um timeout. Verificação de teclado, desktop, tablet em tema escuro e celular. | fix(atendimento): restaurar a permissão do profissional relacionado |
| 2026-12-03 | 15.5, endereços do exterior | A carga mantém Maranhão e Massachusetts com seus IDs de origem e associa Boston a Massachusetts. A consulta de CEP seleciona o estado brasileiro. O ensaio transacional na cópia real confirmou zero estados ou cidades ausentes. Passaram lint, typecheck, 723 testes, build e os dois E2E de cadastro. PEND-113 registra o tratamento. | fix(etl): preservar as localidades do exterior |
| 2026-12-03 | 15.5, registros repetidos | A carga concilia dois jornais e um vínculo contrato–processo cujas diferenças se limitam à auditoria e mantém a referência das publicações no escritório. O ensaio transacional confirmou os três casos. Passaram lint, typecheck, 723 testes e build. PEND-109 e PEND-115 registram as decisões do operador para os históricos com conteúdo distinto. | fix(etl): conciliar jornais e vínculos de contrato repetidos |
| 2026-12-03 | 15.5, vínculos de incidentes | Preservados os IDs e as referências dos 26 vínculos adicionais na cópia real isolada. A ficha identifica vínculos históricos, e a árvore operacional mantém um principal por incidente. Passaram lint, typecheck, 723 testes, build, os dois E2E do módulo e os verificadores dos relatórios 04 e 13. | fix(processos): preservar vínculos históricos de incidentes |
| 2026-12-03 | 15.5, histórico de andamentos | Preservados os sete eventos adicionais com suas datas, etapas e referências de origem. A ficha interna os exibe no histórico da aba Andamentos, mantendo o evento operacional por registro. Lint, typecheck, 723 testes, build, três E2E do módulo e verificadores dos relatórios 04 e 13 passaram. | fix(processos): preservar eventos processuais do legado |
| 2026-12-03 | 15.5, fichas históricas | Preservadas cinco fichas adicionais de atendimento com os horários originais, uma anotação e cinco procedimentos. A consulta usa a autorização da ficha operacional e valida o cliente da reserva. A cópia real isolada confirmou os totais. Passaram lint, typecheck, 723 testes, build, o E2E de atendimento e os verificadores dos relatórios 03 e 13. A autorização original e o tratamento dos demais períodos estão em PEND-109 e PEND-115. | fix(atendimento): preservar fichas adicionais do legado |
| 2026-12-03 | 15.5, atualização da aplicação | Web e worker da revisão `5216c62` publicados pelo Dokploy. Cópia de segurança da base de homologação verificada antes da alteração. O serviço de migração concluiu a aplicação das 48 versões no banco existente. Web, worker e banco saudáveis. Login, portal e saúde responderam 200 por HTTPS, e o portal respondeu 401 sem o acesso de homologação. A carga incremental de dados segue em conferência. | chore(deploy): publicar correções na homologação |
| 2026-12-03 | 15.5, atualização incremental de dados | Importados na homologação 26 vínculos históricos de incidentes, 7 andamentos, 5 fichas antigas, Massachusetts e Boston. O ensaio transacional precedeu o commit do lote. A validação checou os principais ativos, o cliente das reservas e a correspondência de cada ID, sem substituir a base. Conferência posterior confirmou os totais e as 48 migrações. | chore(deploy): publicar históricos recuperados na homologação |
| 2026-12-03 | 15.5, compromissos históricos | Preservados no ensaio 29 compromissos com fim igual ou anterior ao início. O registro nº 624 conserva os horários originais. A consulta respeita as agendas acessíveis e o histórico não ocupa a grade. A conferência anterior, da revisão `5216c62`, registrou 20 diferenças de contagem, com comparações financeiras e de portal aprovadas. Passaram lint, typecheck, 724 testes, build, três E2E de agenda e os verificadores dos relatórios 02 e 13. | fix(agenda): preservar compromissos históricos do legado |
| 2026-12-03 | 15.5, publicação da agenda e da carga incremental | Revisão `8e53bbd` publicada pelo Dokploy com 49 migrações. Os 29 compromissos históricos foram importados, incluindo o nº 624 com as duas datas originais. A base também recebeu 102 contatos e 1.300 execuções encerradas. Foram conferidos 10.773 contatos e 3.159 acessos ativos do portal após desabilitar a concessão inicial sem usuário legado confirmado, sem uso ou alteração. Os três serviços ficaram saudáveis e as rotas protegidas responderam por HTTPS. | chore(deploy): publicar compromissos e correções da carga |
| 2026-12-03 | 15.5, fichas avulsas históricas | O ensaio recuperou 38 fichas e 36 anotações com os horários originais. A consulta fica no histórico do cliente e reutiliza a autorização do atendimento. A migração preserva as cinco fichas de reserva que já estavam arquivadas. Passaram lint, typecheck, 724 testes, build, E2E de atendimento e verificadores dos relatórios 03 e 13. | fix(atendimento): preservar fichas avulsas históricas |
| 2026-12-03 | 15.5, publicação das fichas avulsas | Revisão `c303d4a` publicada pelo Dokploy na base de homologação existente. Após 50 migrações, conferidos 38 atendimentos avulsos, 36 anotações e as cinco fichas históricas de reservas. Web, worker e banco saudáveis. Saúde, login interno e portal responderam por HTTPS. | chore(deploy): publicar fichas avulsas na homologação |
| 2026-12-03 | 15.5, referências históricas de lotes | O ensaio confirmou cinco itens em quatro lotes, com os IDs e os valores originais. O detalhe de Extrato permite consultar as referências, que não entram no saldo, na baixa ou na compensação. A conferência soma os registros operacionais e históricos. Passaram lint, typecheck, 727 testes, build e E2E no desktop, no tablet e no celular. O verificador cobriu 50 regras do relatório 06 e 29 do relatório 13. | fix(financeiro): preservar referências históricas de lotes |
| 2026-12-03 | 15.5, publicação do histórico dos lotes | Revisão `91d4883` publicada pelo Dokploy após a conferência do catálogo da cópia de segurança. O banco existente recebeu a migração 51 e a carga incremental dos cinco itens em quatro lotes, sem coincidência com item ativo. Web, worker e PostgreSQL saudáveis, banco sem porta publicada, e saúde, login interno e portal respondendo por HTTPS. Os 40 fluxos da suíte completa de navegador passaram em ambiente isolado. | chore(deploy): publicar referências históricas de lotes |
| 2026-12-03 | 15.5, reservas históricas | Ensaio real recuperou cinco reservas e suas datas originais, nove mudanças de estado, cinco procedimentos e uma ficha vinculada com nota e procedimento. As reservas ficam fora da grade ativa e a ficha aparece no histórico do cliente. Passaram lint, typecheck, build, quatro E2E e 728 testes somando a suíte, o reteste de APChat após um timeout e os pacotes que ainda não haviam rodado. Relatórios 02, 03 e 13 sem lacunas. | fix(agenda): preservar reservas históricas do legado |
| 2026-12-03 | 15.5, publicação do histórico das reservas | Revisão `be03ffe` publicada no Dokploy após cópia de segurança catalogada. Confirmadas 53 migrações e a carga dos cinco agendamentos históricos com nove mudanças de estado, cinco procedimentos e uma ficha. Nenhuma reserva histórica coincide com reserva ativa. Web, worker e PostgreSQL saudáveis. Saúde, login e portal responderam por HTTPS. | chore(deploy): publicar reservas históricas |
| 2026-12-03 | 15.5, bloqueio e procedimentos históricos | Ensaio isolado recuperou um bloqueio e sete procedimentos ligados a reservas operacionais. Seis procedimentos tinham valor unitário ausente e um tinha quantidade zero. O histórico preserva os dados originais para consulta. Passaram lint, typecheck, build, quatro E2E e 728 testes contabilizados na suíte e no reteste direcionado após timeout. Os relatórios 02 e 13 ficaram sem lacunas. | fix(agenda): preservar bloqueio e procedimentos históricos |
| 2026-12-03 | 15.5, publicação do histórico restante da agenda | Revisão `4daa5f1` publicada após cópia de segurança catalogada. Confirmadas 54 migrações, um bloqueio histórico e sete procedimentos de consulta. Web, worker e PostgreSQL saudáveis, banco sem porta pública e saúde, login e portal respondendo por HTTPS. | chore(deploy): publicar histórico restante da agenda |
| 2026-12-04 | 15.5, procedimentos históricos das fichas | O ensaio recuperou cinco procedimentos de fichas existentes. Quatro tinham valor unitário ausente e um tinha quantidade zero. A tela de consulta preserva os dados originais e os testes verificam o total operacional exato. Passaram lint, typecheck, 728 testes, build e quatro E2E de agenda e atendimento. Os relatórios 02, 03 e 13 ficaram sem lacunas. | fix(atendimento): preservar procedimentos históricos das fichas |
| 2026-12-04 | 15.5, publicação das fichas e reensaio | Revisão `c3d6556` publicada. Confirmadas 55 migrações, cinco procedimentos históricos sem duplicidade operacional, HTTPS e três serviços saudáveis. O ensaio isolado das 11 etapas levou 16 minutos e teve 11 diferenças de contagem. Valores financeiros e portal conferiram. PEND-104 e o roteiro registram o resultado. Os 40 E2E da revisão anterior e os quatro fluxos afetados desta revisão passaram. | chore(deploy): publicar procedimentos históricos das fichas |
| 2026-12-04 | 15.5, catálogo de nacionalidades | A carga consolida nomes idênticos após normalização NFC e mantém os vínculos de pessoas com o ID importado. A conferência da cópia real confirmou 188 nomes distintos, sem pessoas ligadas ao ID repetido. O relatório passou a ter dez diferenças de contagem. Passaram lint, typecheck, 728 testes, build e verificação do relatório 13. | fix(etl): conciliar nacionalidades idênticas |
| 2026-12-04 | 15.5, regressão de cadastro e revisão de homologação | O teste de RN-PES-092 confirmou que o cadastro sem consentimento de mensagens já está gravado ao iniciar a sincronização simulada e que a falha retorna um aviso. Passaram lint, typecheck, build, 729 testes, 40 E2E e os verificadores dos relatórios 01 e 13 sem lacunas. A revisão `c3d6556` está disponível com 55 migrações. O aceite integral da fase ficou em PEND-116. | test(pessoas): verificar falha do APChat após o cadastro |
| 2026-12-04 | 15.5, acervo legado | Cópia privada conferida por SHA-256 com 3.012 arquivos e um arquivo de assinatura. A importação respeita o nome-base usado pelo PHP e a equivalência Unicode sem aceitar caminhos ambíguos. Após ensaio revertido e backup catalogado, foram publicados 1.622 binários em 807 documentos de contrato, 20 documentos de atendimento e 32 variantes de modelos. Os hashes conferiram no volume privado da aplicação. Passaram lint, typecheck, 731 testes e 40 E2E. | fix(etl): importar caminhos de documentos do PHP |
| 2026-12-04 | 15.5, conferência após copiar o acervo | A conferência exclui do total comparado os dois logs de acesso que passaram do limite de retenção durante o ensaio. Permanecem dez diferenças de contagem e 110 ocorrências, 103 de acervo e sete de origem. Passaram lint, typecheck e 731 testes. O HTTPS e a proteção dos downloads Word e PDF foram verificados na homologação. O bloqueio para fechar a fase está em PEND-116. | fix(etl): conferir acessos na mesma janela de retenção |
| 2026-12-07 | Manutenção da homologação | PEND-116 registrada como exceção histórica e primeira alteração visual compartilhada. | `f440a05` |
| 2026-12-07 | Revisão visual, piloto | Listagens de Pessoas com funis ligados à API, ações à esquerda e validação do fluxo de Clientes. | `def010a` |
| 2026-12-07 | Revisão visual, barra superior | Correção da sobreposição da marca com os controles no celular. Passaram lint, typecheck, 33 testes de UI, build e quatro E2E do shell. | fix(ui): evitar sobreposição na barra superior móvel |
| 2026-12-08 | Revisão visual, menu | Hierarquia e ícones do menu PHP aplicados às rotas correspondentes do Node, com Preferências e Sair no menu lateral. Passaram lint, typecheck, build, 736 testes por pacote e cinco E2E do shell. | fix(ui): alinhar o menu ao Curciol legado |
| 2026-12-08 | Revisão visual, dashboards | Sete painéis com cards e filtros compartilhados, saldos de caixa separados e séries de baixas por categoria, mês e dia. Passaram lint, typecheck, build, 737 testes por pacote e três E2E com inspeção em desktop, tablet e celular. | feat(dashboards): padronizar painéis operacionais e financeiros |

## Revisão visual pós-migração

- Autorrevisão dos dashboards. O teste de RN-FIN-081 falhou sem as séries de baixas e conferiu valores exatos após a implementação, com entradas, saídas, pendentes e datas distintas por base. Nenhuma rota nova, migração, segredo ou dependência foi adicionada. As agregações preservam o escopo por escritório e usam parâmetros vinculados e strings monetárias. Os relatórios 06 e 10 mantêm 50 e 26 regras cobertas. A interface trata carregamento, vazio, erro e acesso restrito. A pendência do Chart está em PEND-119.

- Autorrevisão do menu. A ordem e os ícones correspondem ao `menu.xml` nas entradas equivalentes. Os testes cobrem hierarquia, ícones, navegação e encerramento de sessão. Nenhuma RN de negócio, regra monetária, rota, consulta, HTML dinâmico ou segredo foi acrescentado. A navegação usa os códigos de autorização existentes e o logout usa o mesmo POST da conta. O diff foi revisado conforme o Design e as mudanças do sistema novo.

- O inventário inicial e a matriz de evidências estão em `REVISAO-VISUAL-E-PARIDADE.md`. O primeiro lote parte de Pessoas → Clientes.
- A referência `ClienteList.php` confirma filtros por nome, CPF/CNPJ, telefone, e-mail e tipo de pessoa. A tela Node passa os cinco campos à API de Pessoas, que já os valida e os aplica antes de paginar. O código do cadastro continua ordenável.
- Autorrevisão do piloto. Nenhuma RN de negócio, exemplo numérico, rota ou consulta SQL foi acrescentada. O escopo por escritório, a autorização e os estados de dados continuam nos fluxos existentes. O diff preserva os contratos de dinheiro, HTML e segredos. O padrão visual aplicado à tabela e ao cabeçalho de listagem está em `Design.txt`.
- Passaram lint, typecheck, build, 734 testes por pacote, três E2E de Pessoas sobre o build e a conferência das 42 RN do relatório 01. As suítes com PostgreSQL foram executadas em sequência quando necessário. As seis capturas de Clientes foram inspecionadas em 1440, 768 e 390 px, em claro e escuro. A sobreposição da topbar no celular foi registrada em PEND-118.
- Autorrevisão da barra superior. A alteração só ajusta espaçamento, largura e truncamento. Preserva o menu, o seletor de tema, os controles por perfil e o foco. Não acrescenta RN, casos monetários, rotas, SQL, HTML dinâmico ou segredos. O teste de sobreposição falhou no build anterior e passou no build corrigido.

## Autorrevisão da fase 14

- A CLI carrega os 11 domínios na ordem do plano. As etapas validam os mapas antes de avançar, preservam IDs, ajustam as identidades e registram arredondamentos e exceções. A suíte cobre repetição da carga e reversão transacional.
- A revisão do relatório 12 §9 confirmou o escopo por escritório, a retenção de auditoria por cinco anos e acesso por 12 meses, os descartes de materiais e formulários, os hashes e a tolerância monetária zero. O §10 é o inventário de fontes, que inclui os DDLs usados nas fixtures. A conferência reprova tabelas de origem com dados sem mapa e quarentena sem aceite.
- O ensaio local restaurou o PostgreSQL de teste do zero, aplicou migrações, carregou os domínios e aprovou o relatório em 31 segundos. Os três arquivos copiados foram conferidos por SHA-256. O roteiro registra a medição com dados fictícios e deixa a homologação com o volume real para a tarefa 15.5.
- PEND-093 registra a atribuição dos domínios sem unidade e a ordem de limpeza. PEND-094 mantém a conferência da matriz efetiva de acesso em homologação. PEND-095 registra a representação decimal do indexador. O expurgo recorrente dos logs permanece na 15.1, conforme PEND-020.
- O verificador do relatório 12 identificou zero RNs numeradas. O recorte transversal do relatório 13 confirmou uma regra coberta, 13/RN-SEG-007, com zero descartes e zero regras sem cobertura.
- A branch passou em lint, typecheck, 689 testes automatizados, build e 34 E2E. O build local usou as fontes substitutas para rodar sem acesso a serviços externos.
- O merge local `33de6ae` passou na `main` em lint, typecheck, 689 testes, build, 34 E2E e nos verificadores dos relatórios 12 e 13.

## Autorrevisão da fase 13

- A revisão conferiu os três passos do plano, esquema, rotas e estados visuais. O login do portal usa sessão própria, primeiro acesso por link de 72 horas, recuperação e delegação por vínculo. Os testes cobrem a troca de documento, senhas legadas, o limite de falhas e a inatividade.
- As sete rotas de conteúdo conferem a sessão em cada consulta. A família é calculada pelo cliente e escritório da sessão. A timeline exclui etapas ocultas, não verificadas e fora da trilha do topo. Os PDFs são servidos pelo identificador autorizado e enviados em stream.
- O navegador cobre primeiro acesso, consultas, logout, entradas públicas explícitas e recusa de rotas externas ao portal. As telas foram conferidas em desktop, tablet e celular. O Kanban teve uma falha intermitente de arraste, passou em três repetições isoladas e na repetição da suíte completa.
- APChat e APMail explicam os estados bloqueados sem expor os dados das integrações. Os atalhos do APChat revalidam o acesso no clique. PEND-091 registra o cache em memória e a confirmação de empresa no adaptador. PEND-088, PEND-089 e PEND-090 registram a delegação, o escopo por escritório e a disponibilidade do acervo de PDFs.
- A revisão das seções 9 e 10 conferiu autorização, validação dos links e disponibilidade, cookies seguros, CSRF, conteúdo textual e escopo dos downloads. A verificação por relatório usou `--regras-da-fase` para as referências transversais do plano.
- Na `main`, a primeira execução dos testes do banco atingiu o limite de espera pela trava de isolamento. A suíte completa passou com um processo Vitest por pacote. O build de validação usou fontes locais de teste para rodar sem chamadas externas.

## Autorrevisão da fase 12

- As migrações 0035 e 0036 criam o esquema e os índices. A consulta de clientes inclui vínculos diretos e contratos do processo da tarefa ou da publicação. A edição preserva o status e a disponibilização. A movimentação de criação da subtarefa identifica a própria subtarefa. Os testes de serviço também conferem o total de horas, os limites de prazo e os arquivamentos em cascata.
- A confirmação da entrega só aparece depois de uma transição bem-sucedida. O serviço revalida a conclusão das tarefas ao confirmar e usa o dia de São Paulo. As rotas de publicação consultam as tarefas persistidas para tratar a lista, a alteração de prazo e a remoção de prazo. Isso resolve PEND-044.
- O kanban consulta cada coluna com os filtros ativos e a ordenação do serviço. O Gantt usa os dados de disponibilidade, validação, prazo e entrega do registro. O PDF A4 é produzido em memória e a seleção de IDs é conferida no escritório. O ciclo de edição e comentário mantém as regras de criador, destinatário e líder.
- Os dashboards validam mês, ano e agenda. Todos os agregados respeitam o escritório e o filtro. O histórico do sino mantém escopo por destinatário, texto escapado e consultas condicionais por ETag no topo. A alteração de líderes tem permissão própria e trilha de auditoria. As cores cadastradas usam o formato hexadecimal validado. Tutoriais e convênio de Atendimento seguem o descarte no MUDANCAS.
- PEND-085 a PEND-087 registram a preferência por usuário e escritório, a classificação de status por flags e o recorte dos indicadores. A revisão do relatório 10 conferiu as seções 9 e 10 e o diff da fase.

## Autorrevisão da fase 11

- Conferidos o plano, as migrações 0031 a 0034, os adaptadores, os serviços, as rotas, as telas e o diff da fase. O teste de navegador confirma prévia, envio com anexo, status e download. A asserção aguarda o intervalo de atualização do histórico.
- Revisitados os casos de borda e riscos do relatório 09. As assinaturas preservam versões, e-mail e APMail usam credenciais por escritório e o histórico respeita as caixas. Os corpos renderizados usam limpeza de HTML e iframe com CSP. A fila registra tentativa e falha e a consulta APMail usa cursor durável.
- O mapa da fase liga 48 RN aos testes. As decisões sobre versões, repetição de envio, consultas e armazenamento estão em PEND-076 a PEND-084. A cota acumulada de armazenamento ficou registrada em PEND-084 para definição.

## Autorrevisão PRE.1

- Regras RN e exemplos numéricos: a tarefa prepara ferramentas e não cita regras ou exemplos.
- Autorizações: nenhuma rota criada.
- Escopo por escritório: nenhuma consulta criada.
- Dinheiro, SQL, HTML e segredos: nenhum código de aplicação alterado.
- Mudanças de sistema: a tarefa não altera módulos.
- Telas e Design.txt: nenhuma tela criada.
- Alterações revisadas: checkboxes de ambiente e registro de progresso, antes da inicialização do git.
- Verificação: o pnpm disponível inicialmente era 11.25.0. Após a preparação pelo Corepack, o pnpm retornou 9.15.9. O manifesto e os scripts de lint, typecheck, test e build serão criados na fase 00.

No Windows, o cache do Corepack e os shims do pnpm foram instalados dentro de `.tooling` para respeitar o limite do workspace. Antes de usar o pnpm, execute na raiz em cada nova sessão do PowerShell:

```powershell
$env:COREPACK_HOME = Join-Path (Get-Location) '.tooling/corepack'
$env:PATH = "$(Join-Path (Get-Location) '.tooling/bin');$env:PATH"
pnpm --version
```

## Autorrevisão PRE.2

- Regras RN e exemplos numéricos: a verificação do Docker não cita regras nem exemplos.
- Autorizações e escopo por escritório: nenhuma rota ou consulta criada.
- Dinheiro, SQL, HTML e segredos: nenhum código de aplicação alterado.
- Mudanças de sistema e Design.txt: nenhum módulo ou tela alterado.
- Alterações revisadas: checkboxes da fase, registro de progresso e resolução do bloqueio.
- Verificação: a CLI e o servidor responderam em `docker version`; `docker run --rm hello-world` terminou com código 0.

## Resumo da fase PRE

| Comando | Saída |
|---|---|
| `node --version` | `v24.21.0` |
| `pnpm --version` | `9.15.9` |
| `docker version --format '{{.Server.Version}}'` | `29.9.3` |
| `git log --oneline -1` | `2fec5a3 docs: plano de implementacao do Curciol Node` |

O contêiner `hello-world` executou com sucesso. A PRE não tem relatório de módulo nem regras RN a cobrir. Os scripts da suíte passam a existir na fase 00. A PRE foi executada diretamente na main porque cria o repositório. Nenhum bloqueio aberto. A identidade git ficou local, conforme PEND-001.

## Resumo da fase 00 — Fundação

- Monorepo pnpm 9, TypeScript strict, lint de SQL parametrizado, HTML e código dinâmico. PostgreSQL 16 isolado em loopback para desenvolvimento e testes.
- Next.js 15 standalone, Design System com tema em cookie, catálogo `/_design` restrito ao desenvolvimento, tabela configurável, AppShell e páginas provisórias do menu.
- Imagens web e worker testadas como usuário sem privilégios. O healthcheck web respondeu 200 conectado ao PostgreSQL local e 503 sem configuração. Worker iniciado com LibreOffice, Carlito e DejaVu Sans.
- Cobertura da fase: 1/1 regra citada do relatório 13, `13/RN-SEG-003`, com 8 casos de lint. Nenhuma regra da fase descartada ou sem teste. As outras 28 regras do relatório são verificadas conforme entram no plano dos módulos. Comando: `node scripts/verificar-cobertura-rn.mjs 13 docs/plano/FASE-00-fundacao.md --regras-da-fase`.
- Verificações: lint, typecheck, 41 testes, 4 E2E, build standalone no Windows e build das duas imagens Linux. Temas e fluxos do catálogo conferidos em desktop, tablet e celular.
- Decisões registradas: identidade git local (PEND-001), pares de contraste operacional preservando a paleta (PEND-002) e `node-linker=hoisted` para empacotar standalone no Windows sem privilégios de links simbólicos. O bloqueio PRE.2 foi encerrado.

## Resumo da fase 01 — Plataforma base

- As oito tarefas entregaram dinheiro e datas exatos, esquema PostgreSQL, contexto e autorização, validação de rotas, cabeçalhos e CSRF, auditoria e criptografia, arquivos seguros, preferências por usuário, notificações, agendamento, outbox e cadastro de escritórios.
- A cobertura verificou as 25 regras aplicáveis à fase. Os relatórios 04, 05, 08, 10, 11 e 13 tiveram respectivamente 1, 1, 3, 2, 5 e 13 regras com teste. Nenhuma regra foi descartada ou ficou sem teste. O relatório 12 não possui IDs RN e as propriedades do esquema são verificadas pela suíte do PostgreSQL.
- A revisão dos relatórios 11, 12 e 13 conferiu isolamento, consultas parametrizadas, arquivos privados, sigilo da configuração, tema e segurança da API. Login, sessões, permissões persistidas, portal, jobs de publicação e provedores reais seguem nas fases de seus módulos.
- O worker iniciou em contêiner sem rede. Os jobs e a fila foram testados com PostgreSQL local e adaptadores simulados. Foram verificados a concorrência, os quatro intervalos de retentativa e o bloqueio de envios por ambiente.
- O cadastro e as notificações foram conferidos em desktop, tablet e celular. O cadastro preserva os dados ao inativar o escritório e revela apenas a situação das integrações. O logo está sujeito às permissões e ao escopo do escritório.
- Lint, typecheck, 104 testes, build e 10 E2E passaram na branch da fase.
- As decisões e dependências futuras constam em PEND-003 a PEND-013. Destaque para a sessão e os administradores na fase 02, cidades na fase 03, os templates na fase 10 e os adaptadores de envio nas fases 10 e 11.

## Resumo da fase 02 — Acesso e administração

- As cinco tarefas entregaram o esquema de acesso, os grupos e programas iniciais, login com Argon2id e TOTP, sessões com troca de escritório, recuperação de senha, permissões por grupo e usuário e as telas administrativas.
- O E2E criou um grupo com acesso a Contas a receber, autenticou um usuário desse grupo, escolheu o escritório e confirmou que o menu exibia apenas a tela concedida. A API aplicou os controles 401, 403 e 404 nos cenários de sessão ausente, operação sem permissão e registro de outro escritório.
- Os relatórios 11 e 13 tiveram respectivamente 19/19 e 6/6 regras aplicáveis com teste, sem descartes. A revisão dos casos de borda conferiu revogação, bloqueio de login, senha atual no perfil, permissões próprias, navegação autenticada, CSRF, mascaramento e entradas de lista validadas.
- Na branch da fase passaram lint, typecheck, 134 testes, build e 12 E2E.
- PEND-014 a PEND-020 registram as decisões da fase. As chaves estrangeiras de pessoa entram na fase 03, o proxy confiável e o expurgo de logs na fase 15. O cadastro TOTP oferece a URI para o autenticador e a chave manual. Portabilidade de clonagem, personificação e exportações administrativas ficou registrada em PEND-018.

## Resumo da fase 03 — Pessoas e cadastros gerais

- O esquema separa cadastros por escritório, restringe CPF/CNPJ e contato principal, mantém papéis múltiplos e vincula o registro profissional à configuração do tipo.
- As seis listas e o formulário compartilhado cobrem dados, endereços, contatos, representantes e os campos de cada papel. Os oito catálogos usam a mesma interface, com inativação lógica e verificação de vínculos.
- O CEP consulta primeiro o cache global. Os testes usaram respostas simuladas e PostgreSQL local para indisponibilidade, CNPJ, validação da cidade e preenchimento do formulário.
- Os relatórios 01 e 13 tiveram 40/40 e 8/8 regras aplicáveis com testes, respectivamente. A revisão conferiu variações do nono dígito, RG/CIN normalizado, homônimo, vínculo de representante, inativação, escopo por escritório, JSON validado, MIME de arquivos privados, ordenação fechada e limite da resposta de CEP.
- Lint, typecheck, 179 testes, build e 15 E2E passaram na branch. Os formulários foram inspecionados em desktop, tablet e celular, nos temas claro e escuro.
- PEND-021 a PEND-024 registram o escopo do telefone, referências futuras, lembretes, sincronização com APChat, sublistas e exportações. Os templates de escritório permanecem na fase 10 conforme PEND-013. A sincronização e os templates correspondem às duas regras restantes do relatório 01 e pertencem a outras fases.

A validação na main repetiu lint, typecheck, 179 testes, build e 15 E2E. O teste de Pessoas aguarda a resposta dos detalhes antes de verificar a aba reaberta.

## Resumo da fase 04 — Núcleo financeiro

- As seis tarefas entregaram o esquema financeiro por escritório, contas a receber e a pagar, parcelas, baixas individuais e em lote, estornos, extrato, caixas, projeção de saldos, cinco painéis e os cadastros básicos.
- O E2E criou uma conta em três parcelas, recebeu 30,00 de 100,00 em uma parcela e conferiu 70,00 em aberto. O fluxo verificou o movimento e o saldo de 30,00, além dos formatos PDF e XLSX. A listagem e os detalhes foram inspecionados em desktop claro, tablet escuro e celular claro.
- O relatório 06 teve 46/46 regras aplicáveis com teste. O relatório 13 teve 3/3. Nenhuma regra da fase foi descartada. RN-FIN-090 e RN-FIN-091 pertencem à fase 07, e RN-FIN-092 e RN-FIN-093 à fase 09, conforme PEND-032.
- A revisão dos casos de borda e riscos conferiu cálculos por centavos, preservação dos recebimentos parciais, cancelamentos, concorrência, trilha de auditoria, ações sensíveis, escopo de escritório, numeração e regras de vencimento. Os relatórios leem o extrato em blocos e geram os dois formatos em stream.
- Lint, typecheck, 219 testes, build e 16 E2E passaram na branch da fase.
- PEND-025 a PEND-032 registram vínculos e filtros dependentes de esquemas posteriores, o encaminhamento de repasses e requisições, a importação dos dados históricos e a regra de abertura do fluxo. A conferência diária de saldos e os cadastros financeiros básicos estão implementados.

A validação na main repetiu lint, typecheck, 219 testes, build e 16 E2E. No navegador, os testes aguardam as consultas da listagem financeira e a navegação após escolher o escritório.

## Resumo da fase 05 — Agenda e agendamentos

- As cinco tarefas entregaram esquema, expediente e conflitos no fuso São Paulo, agendamento transacional com repetição e histórico, ficha financeira com parceria, calendário, listagem, cadastros e resposta pública.
- A cobertura teve 43 regras com teste e uma retirada expressa no relatório 02. O relatório 13 teve 2/2. A criação do atendimento e as três regras de mensageria seguem nas fases 06 e 10 em PEND-034.
- A revisão dos casos de borda conferiu intervalos semiabertos, encaixe na emenda, passagem da meia-noite, bloqueios e exceções, colaboradores convidados, mudança de estado e bloqueio da ficha com recebimento.
- A revisão de segurança conferiu escritórios, programas, trava das agendas, transação financeira, saída textual escapada, token de uso único por ação com vencimento, limite por origem e omissão da observação interna.
- Lint, typecheck, 258 testes, build e 17 E2E passaram na branch. A Agenda e a listagem foram inspecionadas em desktop claro, tablet escuro e celular, com navegação por teclado.
- PEND-033 a PEND-036 registram o mapeamento histórico, os efeitos em Atendimento e Mensageria, os repasses na fase 09 e a retenção da proteção pública na fase 15.

A validação na main passou com lint, typecheck, 258 testes, build e 17 E2E. O teste de acesso aguarda as respostas do cadastro de grupo, do login e da escolha de escritório antes de verificar o resultado na interface.

## Resumo da fase 06 — Atendimento

- As três tarefas entregaram o esquema e a ficha de atendimento, a criação na confirmação da agenda, as anotações com cobrança única, o histórico datado, os anexos, as listas e as exportações em CSV, PDF e XLSX.
- O ciclo impede iniciar com cadastro incompleto, finaliza junto com a agenda e bloqueia alterações. Admin ou Sócio podem reabrir. O financeiro preserva o pagamento e reaproveita a mesma conta quando uma anotação volta a ter valor.
- O relatório 03 teve 29 regras com teste e 12 retiradas expressamente pela MUDANCAS. O relatório 13 teve 3/3 regras aplicáveis. O caso 02/RN-AG-028 passou com a criação de atendimento no link público.
- A revisão conferiu reconfirmação com vínculo, cópia de procedimentos, concorrência, datas e centavos, escopo de escritório e agenda, anexos com tipo e tamanho validados, saída textual escapada e entradas de API restritas.
- Documentos, contratos e pré-processo possuem operações e formulários testados por adaptadores simulados. Os provedores reais e os itens das integrações na linha do tempo continuam nas fases 07, 08, 10 e 11 em PEND-037 e PEND-038. PEND-039 e PEND-040 registram o tratamento de texto e da cobrança zerada.
- A primeira verificação na `main` atingiu o limite de conexões do PostgreSQL de testes durante o E2E. O servidor web passou a reutilizar um pool por processo mesmo quando o Next recarrega módulos. A nova verificação passou em lint, typecheck, 277 testes, build e 18 E2E.
- Lint, typecheck, 275 testes, build e 18 E2E passaram na branch. O navegador confirmou reserva, iniciou atendimento, registrou histórico e verificou o bloqueio após finalizar. A listagem e a ficha foram conferidas em desktop claro, tablet escuro e celular claro.

## Resumo da fase 07 — Processos, publicações e prazos

- As seis tarefas entregaram esquema processual, família e pré-processo, integração de publicações com trava, sugestão de prazos, requisições em etapas, cadastros, API e telas. A API usa os serviços do domínio para gravar dados, com permissões por programa e referências por escritório.
- A cobertura teve 70/70 regras do relatório 04, 5/5 regras aplicáveis do relatório 13 e 2/2 do relatório 06. Os exemplos mantêm 04/12/2026 para 15 dias úteis e 28/11/2026 para prazo corrido, com o protocolo DEPRE separado em número e data.
- A revisão conferiu números ausentes de pré-processos, o desempate da paginação de publicações, a proteção contra ciclos e segundos principais, o tratamento de publicações órfãs, a reclassificação que preserva andamentos, a exclusão com dependências e a quitação baseada na conta a receber.
- A revisão de segurança conferiu 401, 403 e 404 de outro escritório, escopo por escritório, CSRF, parâmetros SQL, preservação da auditoria na sincronização, chaves cifradas e exibição textual das publicações e sugestões.
- Lint, typecheck, 320 testes e build passaram. Os três cenários de navegador repetidos em série passaram, incluindo publicação simulada, confirmação do prazo, rascunho de tarefa, criação de incidente e abertura da ficha após o cadastro de processo. A inspeção visual cobriu desktop claro, tablet escuro e celular escuro, com teste de navegação por teclado nas abas.
- A rodada completa de navegador passou na branch com 20 testes em série. O merge foi feito localmente na `main`.
- PEND-041 a PEND-047 registram decisões de migração e as ligações com os módulos de contratos, levantamentos, mensageria e tarefas. O assistente de requisições usa clientes dos contratos, e a publicação informa os dados do rascunho da tarefa.
- A validação do merge `764a8a7` na `main` passou em lint, typecheck, 320 testes, build e 20 testes de navegador em série.

## Resumo da fase 08 — Contratos e documentos

- As sete tarefas entregaram o esquema, o preenchimento de Word, a conversão de PDF em fila, as variáveis dos modelos, o cadastro do contrato, os pagamentos e as telas. Os documentos de atendimento usam os modelos e a fila da mesma fase.
- O relatório 05 tem 48 regras com teste e uma retirada expressa em MUDANCAS, RN-CTR-015. A tabela de cobertura está no arquivo da fase. A revisão conferiu os exemplos de rateio, os vencimentos de 29 a 31, a conta solidária, o desfazimento, os vínculos históricos e a preservação do descritivo manual. O parcelamento passou em 200 valores pseudoaleatórios reproduzíveis e nos extremos com até 2.000 parcelas.
- A revisão de segurança conferiu o escopo de escritório e autoria em consultas e arquivos, as permissões de status, repasse, exportação e invalidação, o armazenamento privado e o escape de conteúdo em documentos. A emissão com erro de conversão pode ser retomada no assistente usando o número já reservado.
- O filtro do extrato passou a incluir o processo selecionado, seus incidentes e as contas sem processo direto vinculadas pelo contrato. A consulta é compartilhada com a exportação. PEND-031 foi atualizada.
- O navegador percorreu upload de modelo, falha e retomada, downloads, uma conta de R$ 1.000,00 e o vínculo ao pré-processo. A ficha foi inspecionada em desktop claro, tablet escuro e celular claro. O teste confirmou a seleção da aba Documentos pelo teclado.
- Lint, typecheck, 436 testes, build, 21 cenários de navegador e cobertura RN passaram na branch. Os cenários usaram `CURCIOL_E2E_BUILD=1` para testar o build compilado com o PostgreSQL isolado. A execução em desenvolvimento havia atingido limites durante a compilação sob demanda.
- PEND-038 e PEND-048 a PEND-056 registram as integrações e decisões. A exportação usa XLSX para planilhas. O vínculo de repasses do desfazimento com a tabela real segue na fase 09 em PEND-053.

- O merge `532f128` passou na `main` com lint, typecheck, 436 testes, build e 21 cenários de navegador sobre o build compilado.

## Resumo da fase 09 — Levantamentos, parcerias e repasses

- As sete tarefas entregaram o cálculo, as parcerias por escritório, a geração e o estorno do financeiro, a prestação de contas e os repasses a colaboradores. A requisição liga cada pagamento elegível ao formulário e expõe a ficha depois da geração.
- O relatório 07 tem 37 regras com teste. A tabela da fase referencia os testes do cálculo, da persistência, dos documentos e dos fluxos de autorização e de navegador.
- A revisão conferiu os descontos do depósito, a incidência dos honorários sobre o bruto, a diferença de centavos positiva e negativa, os marcos em dias corridos, a ficha histórica, os recebimentos parciais e os dois passos para desfazer. As correções das pessoas provisórias do legado usam o mapa de importação da fase 14 em PEND-060.
- A revisão reproduziu dois impasses entre a quitação e as operações de geração e desfazimento. A trava da conta precede a da ficha, e a trava do caixa precede a do credor. A quitação e a requisição preservam o estado quando duas operações disputam a mesma conta ou caixa. O rateio de parcela anterior recusa uma cota negativa.
- Os filtros da lista e do relatório usam o escritório ativo, a visibilidade do colaborador e o mesmo contrato de consulta. Os subtotais e o total do relatório partem das linhas exportadas. A ficha aplica a mesma permissão à divisão nominal, conforme PEND-062.
- A revisão de segurança conferiu a autorização na API e no serviço, as consultas parametrizadas por escritório, as chaves compostas e o tratamento textual de dados dinâmicos. PDF e DOCX da prestação são gerados em memória. A liberação histórica recebe a pessoa do escritório por configuração e registra a operação em auditoria.
- A ficha foi inspecionada em desktop claro, tablet escuro e celular escuro. O teste de navegador confere a prévia, o estado das contas geradas, os downloads em PDF e Word, a largura no celular e a abertura dos filtros de repasse.
- A revisão da branch passou com lint, typecheck, 544 testes, build, 22 E2E e 37 de 37 regras cobertas. A suíte de navegador passou após o teste de Contratos aguardar a mudança de foco entre as abas.
- O merge local `3427422` passou na `main` com lint, typecheck, 544 testes, build, 22 E2E e cobertura das 37 regras do relatório 07.

## Revisão da fase 10

- A tabela do relatório 08 relaciona 68 regras a testes. O verificador não encontrou regras sem teste ou descartadas.
- A troca de cliente, horário ou agenda encerra confirmações sem resposta e envios de WhatsApp ainda pendentes. Os testes conferem que a resposta de um cliente anterior não cria atendimento e que lembretes vencidos, reagendados ou com telefone removido não são enviados. Lembretes em retentativa do outbox deixam de consumir o limite dos candidatos prontos.
- Mudar a URL da API, o token ou a conexão do banco desvincula os atendentes do escritório na mesma transação. O teste troca a origem no mesmo hostname e confirma que as preferências e os vínculos dos demais escritórios são preservados.
- O despacho registra cada saída em sua própria transação. A reserva e o cliente são travados antes da saída, na ordem compatível com edição e cancelamento. O horário é reavaliado por envio. Uma falha de persistência preserva as saídas concluídas anteriormente e a chave externa permanece a mesma na retentativa do envio afetado, conforme PEND-010.
- Na consulta periódica, o balão relê os tickets ao identificar um evento com ticket do escritório, uma mudança na impressão digital do APChat ou 60 segundos desde a última leitura. O índice parcial da migração 0030 atende à consulta do último evento. A preferência de abertos usa o vínculo do próprio atendente. Os testes de mutações conferem as permissões e a separação dos registros, incluindo os casos em que o endereço tem o escritório ativo e o ID pertence a outro.
- Os templates têm filtros por origem, habilitação e categoria vazia. A prévia aberta acompanha a edição, cancela consultas obsoletas e devolve o foco ao ser ocultada. A API recusa a exclusão dos templates protegidos, inclusive por administradores.
- A integração de contatos mostra situação, fila e histórico por escritório. A sincronização percorre lotes de até 100 cadastros e guarda, na sessão do navegador, o último lote confirmado por usuário e escritório.
- A lista de contatos sem vínculo abre a conversa em leitura, incluindo mensagens arquivadas e cópias WABA sem contato na mensagem. A troca confere os dois telefones da confirmação e registra a transferência do histórico na fila junto da alteração do cadastro. O link abre o ticket recente elegível pelo protocolo do app e revalida a visibilidade pelo vínculo do atendente.
- As telas de contatos têm filtros por campo. A exportação usa os mesmos filtros da listagem e exige a ação de exportar. A integração de contatos gera CSV, PDF e XLSX com a ordem e visibilidade das colunas configuradas pelo usuário. A lista de contatos sem vínculo gera CSV com a data da última mensagem e proteção contra fórmulas. PEND-074 registra o formato da planilha.
- A conversa do contato sem vínculo abre o formulário de cadastro para os papéis que o usuário pode criar, com nome e telefone preenchidos. Depois de salvar, atualiza os cadastros associados ao telefone e mantém a conversa disponível.
- A listagem e a conversa pedem confirmação antes de ignorar o contato. O filtro Ignorados permite restaurá-lo. O teste de navegador verifica o cancelamento, a tentativa após falha e a restauração.
- O editor cria os templates de WhatsApp para SIM e NÃO na categoria adequada, insere variáveis na mensagem, seleciona o novo modelo e mantém o rascunho da confirmação. Os testes conferem que a criação e a edição respeitam as permissões e o escritório ativo.
- As migrações e os testes conferem o esquema, os contratos dos adaptadores e as tarefas periódicas. No §9 do relatório 08, foram conferidos o reconhecimento de respostas com assinatura e botões, a identificação de envios pelos IDs do APChat, o encerramento sem `closedAt`, o NÃO com financeiro, o usuário do envio, a categoria de importação, os números compartilhados e a retentativa inicial de 10 minutos. O vigia segue a frequência de um minuto aprovada no plano e consulta o banco. O webhook atualiza os eventos do balão.
- A revisão do §10 conferiu as consultas parametrizadas, o escopo por escritório nas mutações, a transação somente leitura com validação da empresa, as operações de espelho separadas, o token cifrado da integração, o webhook com lista obrigatória de IPs em produção e o rate-limit. A revisão também conferiu o texto escapado, a ausência de variáveis de credenciais no WhatsApp e o uso da chave estável no outbox. PEND-063 a PEND-075 registram as decisões, incluindo a verificação de proxy, TLS e privilégios na fase 15.
- A branch de implementação passou em lint, typecheck, 613 testes, build e 29 E2E. O verificador do relatório 08 confirmou 68 de 68 regras cobertas, sem descartes.
- O merge local `3b4d67c` passou na `main` em lint, typecheck, 613 testes, build, 29 E2E e no verificador das 68 regras do relatório 08.
