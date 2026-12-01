# Fase 14 — ETL: migração do banco legado

> Leia `docs/PROMPT-MESTRE.md`. Branch: `fase-14-etl`.
> **Fonte principal:** `12-banco-de-dados.md` §5 (ids fixos), §6 (inconsistências) e **§7 (desenho do ETL, que deve ser seguido à risca)**.
> **Mudanças:** `MUDANCAS` §5 e §6.4.
> **Origem:** **nunca** a produção. Os dumps (`curciol`, `curciol_communication`, `curciol_log`) são restaurados num PostgreSQL de staging pelo operador humano, e o ETL lê de lá. A URL dessa base fica em `LEGADO_DATABASE_URL`.

## Tarefa 14.1 — Estrutura do ETL
`tools/etl/`:
- `src/index.ts`: CLI `pnpm etl run [--etapa X]`, `pnpm etl conferir`, `pnpm etl quarentena`;
- `src/etapas/NN-<dominio>.ts`, uma etapa por domínio, na ordem do relatório 12 §7.2: lookups → escritório e usuários → pessoas → processos e publicações → contratos → agenda e atendimento → financeiro → levantamentos → comunicação → tarefas → arquivos;
- `src/mapas/*.ts`: os de-para versionados dos ids fixos (relatório 12 §5). **Uma etapa falha se encontrar um id legado sem mapeamento.**

Schemas no destino: `legacy` (cópia bruta), `etl` (mapas, `etl.quarentena` e `etl.diferencas`) e `public`.

Cada etapa é idempotente: `TRUNCATE ... CASCADE` do domínio no destino, depois `INSERT ... SELECT` ou um lote em TypeScript, e por fim o `setval` das identities.

A CLI usa `ETL_DESTINO_DATABASE_URL` e lê a cópia bruta já restaurada no schema `legacy`. O executor trava o destino e confirma toda a seleção na mesma transação. Refazer uma etapa com tabelas em `public` pode esvaziar dependentes via `CASCADE`, por isso a recarga deve prosseguir com as etapas seguintes. O executor recusa uma seleção com etapas ainda sem importador antes de alterar o banco. A quarentena do domínio é refeita a cada recarga e a conferência completa entra em 14.4.

- [x] Commit.

## Tarefa 14.2 — Transformações padrão
Aplicar as do relatório 12 §7.5:
- float → `numeric`, com o registro em `etl.diferencas`;
- `char` S/N → boolean;
- `timestamptz` interpretado como SP;
- CPF/CNPJ só com dígitos;
- telefones normalizados;
- NFC nos nomes.

Mais as transformações específicas de `MUDANCAS`:
- senhas da equipe: bcrypt → `bcrypt_legado`, md5 → `md5_legado` com `precisa_redefinir`;
- portal: texto puro → hash argon2id em `portal_acesso`;
- `atendimento.valor_total` recalculado como Σ(valor × quantidade);
- `protocolo_depre` dividido em número e data;
- tokens das integrações cifrados em `escritorio_integracao`;
- grupos e vínculos de usuário migrados (sem `system_program`), com `programa` e `grupo_programa` montados pelo mapa programa-legado → programa-novo;
- `pessoa.idapchat` e `pessoa_contato.idapchat` preservados.

**Descartar:** `bkp_*`, `tmp_documento`, as tabelas de materiais e formulários, `system_sql_log`, `system_request_log` e as tabelas de documentos do Mad Builder. O log de alterações (`system_change_log`) migra para `auditoria` só nos últimos 5 anos; o log de acesso, só nos últimos 12 meses.

**Testes:** cada transformação com linhas fictícias, num banco legado de teste montado a partir de `docs/banco/curciol-schema.sql`, somente com dados fictícios.
O teste `13/RN-SEG-007` cobre a preservação dos hashes bcrypt e a sinalização dos hashes MD5.

As duas etapas com vínculos para dados já importados limpam o domínio em ordem de dependência, conforme PEND-093. Os controllers confirmados recebem o mapa de consulta em PEND-094. O complemento do indexador usa decimal canônico no campo textual atual, conforme PEND-095. As referências de arquivo e os metadados que dependem delas seguem na tarefa 14.3.

- [x] Commit.

## Tarefa 14.3 — Arquivos
A etapa de arquivos copia os arquivos de `files/` e `assinaturas/` do PHP (que o operador coloca num diretório local, em `LEGADO_FILES_DIR`) para `FILES_DIR`, cria as linhas em `arquivo` (com o sha256) e reescreve as referências. Arquivo inexistente vai para a quarentena.

Os caminhos relativos de configuração partem da raiz do repositório. A cópia verifica o tipo, segue o limite de arquivo do produto, e reaproveita o destino quando a mesma origem tem o mesmo hash. O PDF de um documento histórico é associado quando existir ao lado do DOCX, conforme PEND-048. As assinaturas antigas tornam-se versões do remetente do escritório.

- [x] Commit.

## Tarefa 14.4 — Conferência
`pnpm etl conferir` gera `etl-relatorio-<data>.md` com:
- a contagem por tabela (legado × novo, menos o descartado e o quarentenado);
- `sum` dos valores por tipo de conta, abertos e quitados;
- o saldo de cada conta-caixa recalculado e comparado;
- os totais dos levantamentos (`z`, `aa`, `ac`, `ad`) e a soma dos repasses por ficha;
- 100% por período nas parcerias;
- os processos por cliente no portal (amostra de 50).

O relatório falha (exit code ≠ 0) se houver qualquer diferença fora da tolerância (0,00 em dinheiro) ou quarentena não aceita.

A conferência é somente leitura e usa a mesma trava da carga. Os valores da origem são convertidos por registro antes da soma. A amostra do portal seleciona até 50 clientes em ordem de ID e compara os IDs visíveis com a regra de família. Uma tabela legada com dados e sem mapeamento também reprova a conferência.

- [x] Commit.

## Tarefa 14.5 — Ensaio cronometrado
Um script `tools/etl/ensaio.sh` que roda tudo do zero e mede o tempo. Documente em `docs/plano/ROTEIRO-VIRADA.md` o tempo medido e os passos.

O ensaio restaura um dump custom do schema `legacy` consolidado em staging, aplica as migrações, executa a carga e gera a conferência. O roteiro registra a aprovação do ensaio local com dados fictícios em 31 segundos.

- [x] Commit e merge.
