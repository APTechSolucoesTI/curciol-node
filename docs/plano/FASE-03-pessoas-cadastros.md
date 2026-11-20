# Fase 03 — Pessoas e cadastros gerais

> Leia `docs/PROMPT-MESTRE.md` (receita do §6). Branch: `fase-03-pessoas`.
> **Fonte principal:** `docs/engenharia-reversa/01-pessoas-cadastros.md` (regras listadas na revisão da fase).
> **Mudanças:** `MUDANCAS` §3 e §4/01, e as decisões 01-2, 01-4, 01-5 e 01-6.

## Tarefa 03.1 — Schema
**Tabelas:**
- Globais: `estado`, `cidade`, `cep_cache`, `nacionalidade`, `sexo`, `estado_civil`.
- Por escritório: `pessoa`, `pessoa_contato`, `pessoa_endereco`, `pessoa_grupo`, `pessoa_especialidade`, `pessoa_representantes_legais`, `grupo` (o grupo da pessoa; não confundir com o grupo de acesso: nomeie a tabela **`pessoa_papel_tipo`**), `tipo_pessoa`, `especialidade`, `tipo_profissional` (com a coluna nova `exige_registro boolean`), `situacao_profissional`, `classificacoes`, `classificacoes_cliente`, `classificacoes_contraparte`, `classificacoes_contraparte_dados`, `contraparte`, `parceiro`, `escritorio_parceiro`, `conta_profissional`.

**Regras de modelagem:**
- `pessoa.excluido_em`.
- CPF/CNPJ só com dígitos e `unique (escritorio_id, cpf_cnpj) where excluido_em is null`.
- Os índices únicos do contato principal (RN-PES-027): no máximo 1 principal por pessoa e cada telefone principal em uma pessoa só.
- `idapchat` em `pessoa` e em `pessoa_contato`.
- A senha do portal **não** fica em `pessoa`: vai para a tabela `portal_acesso`, da fase 13.

- [x] Esquema e fixtures (`criarPessoa`, `criarCliente`, `criarProfissional`) → commit `feat(db): schema de pessoas e cadastros gerais`.

Os testes de banco em `packages/db/test/pessoas.test.ts` verificam o armazenamento de CPF/CNPJ (RN-PES-001) e os índices de contato principal (RN-PES-027). A normalização e a sincronização são verificadas na 03.2.

## Tarefa 03.2 — Services de pessoa
Arquivos em `packages/core/src/pessoas/`: `pessoa.service.ts`, `contato.service.ts`, `documento.rules.ts`, `telefone.rules.ts`.

Implementar todas as RN-PES da seção 4 do relatório, com estes destaques:
- telefone válido segundo a regra do APChat (RN-PES-021);
- sincronização do contato principal nos dois sentidos (RN-PES-027);
- duplicidade de CPF/CNPJ, RG e registro, com a resposta "editar o existente / adicionar ao grupo" (RN-PES-007 a 009): o service devolve `{ conflito: 'cpf' | 'rg' | 'registro', pessoaId }`;
- grupos implícitos (RN-PES-010);
- exclusão (RN-PES-070, trocada por inativação, `MUDANCAS` §3.2).

**Mudanças aplicadas:**
- RG duplicado só avisa: `{ aviso: 'rg_duplicado' }`, sem bloquear.
- O registro profissional é obrigatório quando `tipo_profissional.exige_registro`.
- Nome obrigatório em todos os papéis.
- Parte contrária e representante **não** recebem acesso ao portal.

**Testes:** um por RN, com o prefixo `01/RN-PES-NNN`. Os casos de borda da seção 9 viram testes.

- [x] Commit por grupo de regras: documento, contatos, grupos, exclusão.
  - [x] Documentos, identificação e duplicidade → commit `feat(pessoas): validar documentos e duplicidades`.
  - [x] Contatos e sincronização do principal → commit `feat(pessoas): sincronizar contatos e telefone principal`.
  - [x] Papéis, vínculos e regras do profissional → commit `feat(pessoas): aplicar papéis e vínculos do cadastro`.
  - [x] Inativação e dependências → commit `feat(pessoas): inativar cadastros e aplicar consentimento`.

Os testes do grupo de documentos cobrem RN-PES-001 a RN-PES-005, RN-PES-007 a RN-PES-009 e RN-PES-042. O RG/CIN fica normalizado e o aviso de duplicidade considera o valor normalizado no escritório. O tamanho de 16 caracteres permite todos os RGs que passam pela validação.

Os testes de contatos em `packages/core/test/pessoa-contato.test.ts` cobrem RN-PES-020 a RN-PES-030. A gravação e a propagação de contatos ficam na mesma transação da pessoa. O encaminhamento de trocas ao APChat consta em PEND-022.

Os testes em `packages/core/test/pessoa-papeis.test.ts` cobrem RN-PES-010 a RN-PES-013, RN-PES-031 a RN-PES-034, RN-PES-052, RN-PES-060 e RN-PES-061. A edição da parte contrária preserva classificações já vinculadas a processos. O vínculo do profissional com a conta usa `usuario.pessoa_id`, com unicidade nos dois sentidos.

Os testes de inativação e consentimento em `packages/core/test/pessoa-inativacao.test.ts` verificam RN-PES-006, RN-PES-070, RN-PES-072, RN-PES-080 e RN-PES-081. O CEP (RN-PES-050) entra na 03.3. A apresentação e o retorno aos formulários (RN-PES-040, RN-PES-062 e RN-PES-091) pertencem à 03.4. A integração de contatos, os templates padrão e o acesso de clientes ao portal pertencem às fases 08, 10 e 13, conforme PEND-022 e PEND-013.

## Tarefa 03.3 — Integrações de cadastro
- `packages/integrations/brasilapi/`: `consultarCep(cep)` e `consultarCnpj(cnpj)`, com fake.
- O CEP usa `cep_cache` antes da API (relatório 01, CEPCacheService).

**Testes:** cache acertado não chama a API; uma API fora do ar devolve `null` e não quebra o formulário.

- [x] Commit `feat(pessoas): consultar CEP e CNPJ com cache`.

RN-PES-050 é verificada em `packages/core/test/pessoa-cadastro-externo.test.ts`. O adaptador usa ViaCEP conforme o relatório e BrasilAPI para CNPJ conforme MUDANCAS. A consulta de CEP preenche o cache global e resolve estado e cidade pelo código IBGE. Os testes injetam o transporte e verificam indisponibilidade, CEP inexistente e consultas concorrentes.

## Tarefa 03.4 — API e telas de pessoas
**Telas** (relatório §3.1–3.10): os 6 formulários de pessoa (Cliente, Profissional, Fornecedor, Parceiro, Parte contrária, Representante legal) com as abas Dados cadastrais, Endereços e Contatos e as abas específicas de cada papel, mais as 6 listas com os filtros e as colunas do relatório.

- Monte **um** componente de formulário de pessoa com as variações por papel (`papel` como prop), sem 6 cópias.
- Programas: `pessoas.clientes`, `pessoas.parceiros`, `pessoas.representantes`, `pessoas.contraparte`, `pessoas.profissionais`, `pessoas.fornecedores`.

**Testes:** autorização (401/403/404) em todas as rotas; E2E "cadastrar cliente com contato principal e endereço por CEP".

- [x] Commit `feat(web): publicar os cadastros de pessoas`.

As seis listas usam as permissões canônicas e um formulário compartilhado. Os E2E verificam o cadastro com CEP e contato principal, a continuidade na aba ativa e a inclusão de representante sem sair do cadastro do cliente. Sublistas de módulos futuros e formatos de exportação constam em PEND-024.

## Tarefa 03.5 — Configurações do módulo
**Telas** (relatório §3.11): Especialidades, Tipos de profissional (com "Exige registro"), Classificação de clientes, Classificação de parte contrária, Parceiros (convênios **não**: `MUDANCAS` 6.3), Cidades, Estados e CEPs.

Todas usam uma lista e um formulário padrão (`ConfigurableTable` + `Sheet`).

- [x] Commit `feat(web): gerenciar os catálogos de pessoas`.

Os oito catálogos usam a mesma interface, com filtros e escopo do escritório nos registros locais. Tipos de profissional, especialidades, classificações, parceiros, estados e cidades têm inativação lógica. O CEP pode ser removido do cache. O catálogo de parceiros fica separado da lista de pessoas com papel Parceiro.

## Revisão da fase
- [x] A tabela RN-PES → teste está completa no fim deste arquivo; RN sem teste entra em `PENDENCIAS.md`.
- [ ] Merge.

## Cobertura das regras aplicáveis

| Regra | Testes |
|---|---|
| RN-PES-001 | `packages/core/test/pessoa-documento.test.ts`, `packages/db/test/pessoas.test.ts` |
| RN-PES-002 | `packages/core/test/pessoa-documento.test.ts` |
| RN-PES-003 | `packages/core/test/pessoa-documento.test.ts` |
| RN-PES-004 | `packages/core/test/pessoa-documento.test.ts` |
| RN-PES-005 | `packages/core/test/pessoa-documento.test.ts` |
| RN-PES-006 | `packages/core/test/pessoa-inativacao.test.ts` |
| RN-PES-007 | `apps/web/test/pessoas.test.ts`, `packages/core/test/pessoa.test.ts` |
| RN-PES-008 | `packages/core/test/pessoa.test.ts` |
| RN-PES-009 | `packages/core/test/pessoa.test.ts` |
| RN-PES-010 | `packages/core/test/pessoa-papeis.test.ts` |
| RN-PES-011 | `packages/core/test/pessoa-papeis.test.ts` |
| RN-PES-012 | `packages/core/test/pessoa-papeis.test.ts` |
| RN-PES-013 | `packages/core/test/pessoa-papeis.test.ts` |
| RN-PES-020 | `packages/core/test/pessoa-contato.test.ts` |
| RN-PES-021 | `packages/core/test/pessoa-contato.test.ts` |
| RN-PES-022 | `packages/core/test/pessoa-contato.test.ts` |
| RN-PES-023 | `packages/core/test/pessoa-contato.test.ts` |
| RN-PES-024 | `packages/core/test/pessoa-contato.test.ts` |
| RN-PES-025 | `packages/core/test/pessoa-contato.test.ts` |
| RN-PES-026 | `packages/core/test/pessoa-contato.test.ts` |
| RN-PES-027 | `packages/core/test/pessoa-contato.test.ts`, `packages/db/test/pessoas.test.ts` |
| RN-PES-028 | `apps/web/test/pessoas.test.ts`, `packages/core/test/pessoa-contato.test.ts` |
| RN-PES-029 | `packages/core/test/pessoa-contato.test.ts` |
| RN-PES-030 | `packages/core/test/pessoa-contato.test.ts` |
| RN-PES-031 | `packages/core/test/pessoa-papeis.test.ts` |
| RN-PES-032 | `packages/core/test/pessoa-papeis.test.ts` |
| RN-PES-033 | `packages/core/test/pessoa-papeis.test.ts` |
| RN-PES-034 | `packages/core/test/pessoa-papeis.test.ts` |
| RN-PES-040 | `e2e/pessoas.spec.ts` |
| RN-PES-042 | `packages/core/test/pessoa.test.ts` |
| RN-PES-050 | `e2e/pessoas.spec.ts`, `packages/core/test/pessoa-cadastro-externo.test.ts` |
| RN-PES-052 | `packages/core/test/pessoa-papeis.test.ts` |
| RN-PES-060 | `packages/core/test/pessoa-papeis.test.ts` |
| RN-PES-061 | `packages/core/test/pessoa-papeis.test.ts` |
| RN-PES-062 | `e2e/pessoas.spec.ts` |
| RN-PES-070 | `packages/core/test/pessoa-inativacao.test.ts` |
| RN-PES-072 | `packages/core/test/pessoa-inativacao.test.ts` |
| RN-PES-080 | `packages/core/test/pessoa-inativacao.test.ts` |
| RN-PES-081 | `packages/core/test/pessoa-inativacao.test.ts` |
| RN-PES-091 | `e2e/pessoas.spec.ts` |

Os requisitos transversais verificados são RN-SEG-001, RN-SEG-003, RN-SEG-004, RN-SEG-006, RN-SEG-011, RN-SEG-012, RN-SEG-019 e RN-PERF-003.
