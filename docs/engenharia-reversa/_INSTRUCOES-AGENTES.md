# Instruções comuns — engenharia reversa do Curciol

## Contexto
O Curciol é um sistema de gestão para escritório jurídico (agenda, atendimentos, processos, publicações, prazos, contratos, financeiro, levantamentos, repasses, WhatsApp/APChat, e-mail/APMail, portal do cliente). Foi feito em PHP com Adianti Framework / Mad Builder e PostgreSQL 16. Ele será reescrito em Next.js + TypeScript + Node.js + PostgreSQL (ver `E:\Projetos\Curciol Node\docs\Design.txt`). Esta extração vai virar um prompt de implementação para uma LLM **básica, que só executa**: ela não vai ler o PHP. Então o que você escrever é tudo o que ela vai saber. Seja exaustivo, preciso e testável. Prefira excesso a omissão.

## Regras de segurança (obrigatórias)
- O código-fonte em `E:\Projetos\Curciol` é **somente leitura**. Não crie, edite, mova ou apague nada ali. Git só para leitura: `git -C E:/Projetos/Curciol log|show|blame|grep|ls-files`. Nada de checkout, reset, stash, fetch, pull ou commit.
- Não abra nem copie o conteúdo de `app/config/escritorio.php`, `communication.php`, `log.php`, `permission.php`, `apchat.php`, `apchat-teste.php`, `apmail.php` e `ambiente.php`, nem de qualquer arquivo com senhas ou tokens. Você pode citar que existem e quais chaves são lidas no código (`$config['host']`, por exemplo), nunca os valores.
- Não se conecte a nenhum servidor, banco de dados ou API externa. Não execute os testes nem scripts PHP do projeto.
- Não copie dados pessoais reais (nomes de clientes, CPFs, telefones) de planilhas, SQLs ou relatórios. Use exemplos fictícios.

## Fontes de informação (use todas)
1. Telas: `app/control/**`. Classes Adianti: `TPage`, `TWindow`, formulários (`BootstrapFormBuilder`), datagrids, ações `onSave`, `onEdit`, `onDelete`, `onReload`, `onSearch`, `onChange*`, `TTransaction`, `TSession`, `TApplication::loadPage`, `new TAction`.
2. Models: `app/model/**` (`TRecord`: `TABLENAME`, `PRIMARYKEY`, `IDPOLICY`, `addAttribute`, `get_*`/`set_*`, `onBefore*`/`onAfter*`, `store`, `delete`).
3. Services: `app/service/**`, onde fica a maior parte das regras.
4. Testes: `tests/**`. Eles mostram o comportamento esperado, inclusive casos de borda.
5. Documentação: `docs/**` (specs, planos, relatórios, diagnósticos) e `docs/superpowers/**`.
6. Migrações e SQL: `app/database/migrations/**`, `app/database/apchat/**`, `docs/**/*.sql`.
7. Histórico git: as mensagens de commit são muito detalhadas e registram decisões de negócio. Exemplo: `git -C E:/Projetos/Curciol log --format="%h %ad %s" --date=short -- app/service/AgendamentoService.php`. Use `git show <hash> --stat` ou o diff quando precisar.
8. Menus: `menu.xml`, `menu-public.xml`, `menu-navbar-dropdown.xml`.

## O que extrair
Siga o modelo `E:\Projetos\Curciol Node\docs\engenharia-reversa\_TEMPLATE.md` (leia antes). Em especial:
- Todas as regras de negócio, com condições, cálculos (fórmulas, arredondamento, exemplos numéricos), validações, valores padrão, mensagens ao usuário e efeitos colaterais.
- Status e transições (máquinas de estado), gatilhos automáticos, cron e webhooks.
- Toda afirmação precisa de fonte: `caminho/arquivo.php:linha` ou `commit <hash>`.
- Separe com clareza o que é **regra de negócio** (precisa ser preservado) do que é **detalhe do framework Adianti** (não precisa) e do que é **gambiarra ou bug** (anote, com a recomendação para o novo sistema).
- Vulnerabilidades e problemas de performance que você encontrar no seu escopo.
- Dúvidas que só o negócio responde, apenas quando o código não esclarece.

## Escopo
Fique no seu módulo. Quando uma regra tocar outro módulo, descreva o ponto de contato e escreva "ver módulo NN-xxx". Não descreva o outro módulo por completo.

Módulos (para referências cruzadas):
01-pessoas-cadastros · 02-agenda-agendamentos · 03-atendimento-formularios · 04-processos-publicacoes-prazos · 05-contratos-documentos · 06-financeiro-core · 07-financeiro-levantamentos-parcerias-repasses · 08-whatsapp-apchat-templates · 09-email-apmail · 10-tarefas-dashboards · 11-plataforma-acesso-portal · 12-banco-de-dados · 13-auditoria-seguranca-performance

## Entrega
1. Escreva **um único arquivo** `E:\Projetos\Curciol Node\docs\engenharia-reversa\<NN-modulo>.md`, em português. Não escreva em nenhum outro lugar.
2. Sua resposta final para mim deve ter **no máximo 400 palavras**: o caminho do arquivo; as contagens (entidades, telas, regras); as 5 regras mais críticas ou complexas; os achados de segurança mais graves; e a lista completa da seção 12 (dúvidas abertas), copiada literalmente.
