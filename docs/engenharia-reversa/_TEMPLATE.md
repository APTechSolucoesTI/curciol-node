# Módulo: <NOME>

> Fonte: `E:\Projetos\Curciol` (branch main = produção, commit cb1ef83). Toda afirmação deve citar a fonte como `caminho/arquivo.php:linha` ou `commit <hash>`.
> Nunca copie senhas, tokens, chaves ou dados pessoais reais para este documento.

## 1. Visão geral
- Propósito do módulo, atores (perfis de usuário), itens de menu e classes de tela correspondentes.

## 2. Entidades e dados
Para cada entidade: tabela, classe model, campos (nome, tipo, obrigatório, default, significado), chaves estrangeiras, relacionamentos (1:N, N:N), campos calculados, soft delete, auditoria, views/triggers/sequences usadas.

## 3. Telas e funcionalidades
Para cada tela: classe, tipo (lista/formulário/kanban/relatório/etc.), filtros, colunas, ações/botões, validações de campo, máscaras, valores padrão, comportamento dinâmico (campos que aparecem/somem, combos dependentes), mensagens exibidas ao usuário, permissões exigidas.

## 4. Regras de negócio
Numeradas `RN-<SIGLA>-001`, `RN-<SIGLA>-002`... Cada uma com:
- **Regra:** descrição precisa e testável (condição → resultado).
- **Cálculo/fórmula** (se houver), com arredondamento e exemplo numérico.
- **Fonte:** arquivo:linha (e commit que a introduziu/alterou, quando relevante).

## 5. Fluxos de trabalho e máquinas de estado
Status possíveis, transições permitidas, quem/que evento dispara, efeitos colaterais (registros criados, mensagens enviadas, lançamentos financeiros). Use diagramas mermaid quando ajudar.

## 6. Integrações e processos automáticos
APIs externas (endpoint, payload, autenticação, tratamento de erro, retentativas), webhooks recebidos, jobs/cron (frequência, o que fazem), e-mails/WhatsApp disparados, arquivos gerados/armazenados.

## 7. Permissões, visibilidade e multi-escritório
Grupos/perfis, restrições por unidade/escritório, por profissional, portal do cliente, acessos públicos.

## 8. Relatórios, exportações e documentos gerados
Formato (PDF/XLSX/DOCX/HTML), colunas, totais, agrupamentos, filtros.

## 9. Casos de borda e comportamentos não óbvios
Inclua comportamentos descobertos no histórico git (bugs corrigidos, decisões de negócio registradas em mensagens de commit) e nos testes em `tests/`.

## 10. Vulnerabilidades e riscos de segurança
Tabela: severidade (Crítica/Alta/Média/Baixa) | descrição | arquivo:linha | recomendação para o novo sistema.

## 11. Performance e melhorias sugeridas
Consultas N+1, ausência de índices, cargas desnecessárias, código duplicado, regras espalhadas que deveriam ser centralizadas, melhorias de UX.

## 12. Dúvidas abertas para o negócio
Somente perguntas que o código NÃO responde e cuja resposta muda o que será construído. Para cada uma: contexto, o que o código faz hoje, opções, e o que muda conforme a resposta.

## 13. Inventário de arquivos analisados
Lista de arquivos lidos (controls, models, services, testes, docs, migrações).
