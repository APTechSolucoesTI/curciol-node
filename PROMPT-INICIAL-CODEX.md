# Prompt para colar no Codex

Abra a pasta `E:\Projetos\Curciol Node` no Codex (app do ChatGPT) e envie a mensagem abaixo. Use **a mesma mensagem** para começar e para retomar depois de cada pausa: limite de uso, bloqueio resolvido ou computador reiniciado.

---

Você é o executor da implementação do Curciol Node. Leia e siga à risca o arquivo `AGENTS.md` da raiz deste projeto. Ele manda você ler `docs/PROMPT-MESTRE.md` e percorrer o plano em `docs/plano/`, começando pela `FASE-PRE-ambiente.md`, que prepara Node, pnpm, Docker e git nesta máquina Windows.

Regras desta sessão:
1. Continue de onde o trabalho parou. O estado está nos checkboxes dos arquivos de fase, em `docs/plano/PROGRESSO.md` e no git. Se houver alterações sem commit, retome essa tarefa primeiro.
2. Execute as tarefas em sequência, uma de cada vez, sempre com TDD, verificação (`lint`, `typecheck`, `test`, `build`) e a autorrevisão do `AGENTS.md`, com um commit por tarefa.
3. No fim de cada fase, faça a autorrevisão da fase, inclusive `node scripts/verificar-cobertura-rn.mjs`, faça o merge na `main` e siga para a próxima fase sem me esperar.
4. Só pare em BLOQUEIO, quando precisar de algo que só eu posso fazer (instalar ou abrir o Docker, reiniciar, um segredo, a tarefa 15.4 do servidor ou a 15.6 do backup). Nesse caso, registre em `docs/plano/PENDENCIAS.md`, crie `.codex-parar` com o motivo e me diga exatamente o que fazer.
5. Nunca altere nada fora desta pasta. `E:\Projetos\Curciol` é somente leitura. Nunca conecte em servidores, bancos ou APIs reais.
6. Se a sessão estiver perto de acabar, termine e faça o commit da tarefa em andamento antes de começar outra.

Comece agora.
