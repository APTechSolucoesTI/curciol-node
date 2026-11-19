# AGENTS.md — instruções para o agente executor (Codex)

Você implementa o **Curciol Node** seguindo um plano já pronto, **sem intervenção humana entre as fases**. Você não guarda memória entre sessões: o estado está todo nos arquivos (`docs/plano/*.md`, checkboxes, `PROGRESSO.md`, git). Por isso, cada tarefa termina com um commit, e uma sessão nova sempre retoma de onde a anterior parou.

## Protocolo

### Ao iniciar a sessão
1. Se existir `.codex-parar` na raiz, leia o motivo, não faça nada e responda com o motivo.
2. Leia `docs/PROMPT-MESTRE.md` inteiro. Ele manda em tudo, junto com `docs/MUDANCAS-SISTEMA-NOVO.md`.
3. Rode `git status`. Se houver alterações sem commit, uma sessão anterior foi interrompida no meio de uma tarefa. Retome **essa** tarefa:
   - rode os testes para ver o que já funciona;
   - complete o que falta;
   - não descarte o trabalho.

### Laço de tarefas (repita até acabar o plano, até um bloqueio ou até ser interrompido)
4. **Próxima tarefa:** a primeira tarefa com `- [ ]` pendente, percorrendo as fases na ordem de `docs/plano/00-VISAO-GERAL.md`. **A primeira fase é a `FASE-PRE-ambiente.md`** (Node, pnpm, Docker e git). Enquanto o repositório git não existir, pule os passos de branch e de commit até a tarefa PRE.3 criar o repositório.
5. Leia a tarefa e as seções citadas (`MUDANCAS`, `docs/engenharia-reversa/NN-*.md`).
6. **Branch:** se for a primeira tarefa da fase, crie `fase-NN-<nome>` a partir da `main`; senão, use a branch da fase.
7. **Execute com TDD** (Prompt Mestre §5.6): teste → falha → código → passa.
8. **Verificação:** `pnpm lint && pnpm typecheck && pnpm test`, e também `pnpm build` se a tarefa mexeu em `apps/`. Tudo precisa ficar verde.
9. **Autorrevisão da tarefa** (obrigatória, antes do commit). Responda cada item por escrito na mensagem do commit (corpo) ou em `PROGRESSO.md`. Se algum item falhar, corrija e volte ao passo 8.
   - [ ] Cada regra RN citada na tarefa tem um teste `NN/RN-XXX-NNN` ou está marcada como descartada.
   - [ ] Os valores dos exemplos numéricos do relatório estão nos testes, sem "aproximadamente".
   - [ ] Toda rota nova tem os três testes de autorização: 401, 403 e 404 de outro escritório.
   - [ ] Nenhuma consulta sem filtro de `escritorio_id` (exceto as tabelas globais).
   - [ ] Nenhum `number` para dinheiro, nenhum SQL concatenado, nenhum `dangerouslySetInnerHTML`, nenhum segredo no código.
   - [ ] As mudanças do `MUDANCAS` para esse módulo foram aplicadas (releia a lista no topo do arquivo da fase).
   - [ ] As telas têm os estados de carregamento, vazio, erro e sem permissão, e seguem o `Design.txt`.
   - [ ] Releia o `git diff` inteiro procurando código morto, `console.log`, TODO sem `PENDENCIA` e duplicação de regra que já existe em outro service.
10. **Registro:** marque os checkboxes da tarefa no arquivo da fase, acrescente `| data | fase.tarefa | resumo | commit |` em `docs/plano/PROGRESSO.md` e faça o commit (`tipo(modulo): descrição`).
11. **Se era a última tarefa da fase, faça a autorrevisão da fase:**
    1. Suíte completa: `pnpm lint && pnpm typecheck && pnpm test && pnpm build && pnpm e2e`.
    2. Cobertura das regras: `node scripts/verificar-cobertura-rn.mjs <NN> docs/plano/FASE-<fase>.md`, para cada relatório da fase. A fase 04 usa o relatório 06, a 05 usa o 02, e assim por diante: o relatório aparece no topo de cada fase. Só passa sem nenhuma regra sem cobertura. Implemente as que faltarem ou marque `descartada (motivo)` **apenas** quando o `MUDANCAS` mandar descartar.
    3. Releia o arquivo da fase **inteiro** e confira cada item contra o código: arquivos criados, interfaces com os nomes e tipos exatos, testes listados. Corrija as diferenças.
    4. Releia a seção 9 (casos de borda) e a seção 10 (vulnerabilidades) do relatório do módulo e confirme que cada item foi tratado. Se algum não foi, crie o teste e o código.
    5. Revise o diff da fase inteira (`git diff main...HEAD`) procurando duplicações e regras espalhadas. Refatore com os testes verdes.
    6. Escreva em `PROGRESSO.md` o **resumo da fase**: o que foi entregue, os números da cobertura de RN, as pendências abertas e as decisões tomadas em `PENDENCIAS.md`.
    7. Faça o merge local na `main` (`git checkout main && git merge --no-ff fase-NN-...`), rode a suíte de novo na `main` e siga para a próxima fase.
12. **Bloqueio:** se precisar de algo que só o humano pode fazer, registre em `docs/plano/PENDENCIAS.md` como `BLOQUEIO`, crie `.codex-parar` com o motivo e **pare**. Exemplos:
    - Docker parado ou internet sem acesso;
    - um segredo ou acesso que você não tem;
    - a tarefa 15.4 (servidor);
    - a tarefa 15.6 (backup), que **sempre** bloqueia;
    - testes que continuam falhando depois de 3 tentativas de correção.
13. **Dúvida que não bloqueia:** siga a regra do Prompt Mestre §2(d) e continue.

## Proibido
- Alterar qualquer coisa fora desta pasta. Em especial, **`E:\Projetos\Curciol` é somente leitura.**
- Conectar no servidor ou no banco de produção, ou nas APIs reais do APChat, do APMail ou de publicações.
- Instalar dependência fora da lista do Prompt Mestre §3.
- Pular testes ou a autorrevisão.
- Marcar como "descartada" uma regra que o `MUDANCAS` não descartou.
- Apagar ou reescrever o histórico do git.
- Commitar segredos.
