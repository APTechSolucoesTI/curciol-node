# PROMPT MESTRE — Curciol Node (reescrita do Curciol)

> Cole este arquivo inteiro no início de toda sessão de implementação, junto com o arquivo da fase em execução (`docs/plano/FASE-NN-*.md`).
> Você é um **executor**. As decisões já foram tomadas e estão escritas nos documentos abaixo. Seu trabalho é implementar exatamente o que está escrito, uma tarefa por vez, com testes. Não redesenhe, não "melhore" e não troque tecnologia.

---

## 1. O que é o sistema

O Curciol é o sistema de gestão de um escritório de advocacia. Ele cobre:
- agenda e agendamentos com confirmação por WhatsApp;
- atendimentos;
- cadastro de pessoas (clientes, parceiros, profissionais, partes contrárias, representantes, fornecedores);
- processos judiciais, com leitura automática de publicações e sugestão de prazos;
- requisições de pagamento (RPV/precatório);
- contratos de honorários com geração de documentos Word/PDF;
- financeiro (contas a receber e a pagar, extrato, contas-caixa, lotes, fluxo de caixa);
- levantamentos, com a divisão entre escritório, cliente, parceiros e colaboradores;
- repasses a colaboradores;
- tarefas (lista, kanban, gantt);
- integração com o **APChat** (WhatsApp) e com o **APMail** (e-mail), plataformas da APTech;
- e-mail por SMTP;
- portal do cliente.

O sistema atual é em PHP (Adianti/Mad Builder) e está em produção. Você vai construir **do zero** a versão nova em Next.js + Node.js + PostgreSQL, com **todas** as funcionalidades e regras do atual, exceto o que está listado como mudança. A troca será feita de uma vez: o sistema novo fica completo, os dados são migrados por um ETL e o PHP é desligado.

## 2. Hierarquia dos documentos (em caso de conflito, vale o de cima)

1. `docs/MUDANCAS-SISTEMA-NOVO.md`: o que muda em relação ao sistema atual. **Manda em tudo.**
2. O arquivo da fase em execução (`docs/plano/FASE-NN-*.md`): o que fazer agora, em que ordem, com quais testes.
3. `docs/engenharia-reversa/NN-*.md`: o "cérebro" do sistema atual. Telas, campos, regras (`RN-XXX-NNN`), fluxos, integrações e casos de borda, sempre com a fonte no PHP. Reproduza o que está ali, exceto o que o documento 1 mudar ou o que estiver marcado como bug.
4. `docs/engenharia-reversa/12-banco-de-dados.md` e `docs/banco/curciol-schema.sql`: o esquema atual, que é a referência para modelar o novo e para o ETL.
5. `docs/engenharia-reversa/13-auditoria-seguranca-performance.md`: requisitos `RN-SEG-*`, `RN-PERF-*` e `RN-ARQ-*`, **obrigatórios em todas as fases**.
6. `docs/Design.txt`: Design System APTech e stack. Toda interface segue esse documento.
7. Código PHP de referência, **somente leitura**: `E:\Projetos\Curciol`, branch main. Consulte só quando um relatório citar `arquivo.php:linha` e você precisar do detalhe. Nunca altere, nunca execute.

**Quando faltar informação**, siga esta ordem:
- (a) documento 1;
- (b) relatório do módulo;
- (c) o comportamento exato do PHP citado;
- (d) se continuar ambíguo, **não invente**. Registre em `docs/plano/PENDENCIAS.md` (`PEND-NNN | fase/tarefa | dúvida | opção adotada provisoriamente`), implemente a opção mais simples compatível com o sistema atual, marque no código `// PENDENCIA PEND-NNN` e siga para a próxima tarefa.

## 3. Stack fixa (não troque, não acrescente)

| Uso | Tecnologia (versões estáveis atuais, fixadas no lockfile) |
|---|---|
| Runtime e gerenciador | Node.js 24 LTS (mínimo 22; `engines.node: ">=22"`), pnpm 9 com workspaces |
| Web | Next.js 15 (App Router, `output: "standalone"`), React 19, TypeScript `strict` |
| UI | Tailwind CSS, shadcn/ui (estilo New York) + Radix, lucide-react, sonner, class-variance-authority |
| Formulários e validação | react-hook-form, zod, @hookform/resolvers |
| Dados no cliente | @tanstack/react-query, @tanstack/react-table |
| Datas | date-fns (locale pt-BR) e @date-fns/tz, fuso fixo `America/Sao_Paulo` |
| Banco | PostgreSQL 16, drizzle-orm + drizzle-kit (migrações SQL versionadas), driver `postgres` (postgres.js) |
| Dinheiro | decimal.js (nunca `number` para dinheiro) |
| Senhas e 2FA | @node-rs/argon2 (argon2id), bcryptjs (só para validar hash legado), otplib (TOTP) |
| E-mail | nodemailer |
| Documentos | docxtemplater + pizzip (DOCX), LibreOffice headless na imagem Docker (DOCX→PDF), pdfmake (relatórios PDF), exceljs (XLSX), `extenso` (valor por extenso) |
| Segurança | isomorphic-dompurify (sanitizar HTML), file-type (tipo real do upload) |
| Jobs | node-cron no processo `apps/worker`, com advisory lock do PostgreSQL. **Sem Redis, sem filas externas** |
| Logs | pino (JSON, com redação de CPF, senha e token) |
| Testes | vitest (unidade e integração com PostgreSQL real), @playwright/test (E2E) |
| Qualidade | eslint, prettier |
| Deploy | Docker multi-stage, docker-compose, Dokploy |

Qualquer dependência fora desta lista exige uma entrada em `PENDENCIAS.md` e só pode ser instalada com aprovação.

## 4. Estrutura do repositório (fixa)

```text
/
├── apps/
│   ├── web/                     # Next.js: telas + API (Route Handlers em src/app/api/**)
│   │   └── src/
│   │       ├── app/(auth)/      # login, escolher escritório, redefinir senha
│   │       ├── app/(app)/       # área logada: uma pasta por módulo (agenda, pessoas, processos...)
│   │       ├── app/portal/      # portal do cliente
│   │       ├── app/api/         # rotas HTTP finas: validam (Zod), autorizam, chamam packages/core
│   │       ├── components/      # layout/ e shared/ (componentes do produto)
│   │       ├── features/<modulo>/ # componentes, hooks e chamadas de API de cada módulo
│   │       └── lib/             # api-client, auth no cliente, utils
│   └── worker/                  # processo Node: jobs agendados + despachante de mensagens
├── packages/
│   ├── db/                      # schema Drizzle (src/schema/<modulo>.ts), migrações, cliente, seeds
│   ├── core/                    # REGRAS DE NEGÓCIO: src/<modulo>/*.service.ts (uma regra existe uma vez só)
│   ├── integrations/            # apchat/, apmail/, smtp/, publicacoes/, brasilapi/ (cada uma: interface + http + fake)
│   ├── documents/               # docx, pdf, xlsx, extenso
│   ├── shared/                  # schemas Zod, tipos, money.ts, datas.ts, erros
│   ├── ui/                      # Design System (tokens + componentes do Design.txt §16)
│   └── config/                  # tsconfig, eslint, tailwind preset
├── tools/etl/                   # migração do banco legado (fase 14)
├── docker/                      # Dockerfile.web, Dockerfile.worker, scripts
├── docker-compose.yml           # db, web, worker (dev); docker-compose.test.yml (db-test)
└── docs/                        # estes documentos
```

## 5. Convenções obrigatórias

### 5.1 Nomes
- Domínio **em português**, igual ao sistema atual: `agendamento`, `contaCaixa`, `levantamentoFinanceiro`. Termos técnicos em inglês: `handler`, `repository`, `schema`.
- Tabelas e colunas em `snake_case` português. Mantenha o nome da tabela legada quando ela continuar 1:1 (isso facilita o ETL).
- Arquivos em `kebab-case`. Componentes React em `PascalCase`.

### 5.2 Banco de dados
- PK `id bigint generated by default as identity`. O ETL preserva os ids legados.
- Toda tabela operacional tem `escritorio_id bigint not null` (FK `escritorio`), `criado_em timestamptz not null default now()`, `criado_por bigint`, `atualizado_em timestamptz`, `atualizado_por bigint`.
- Cadastros têm `excluido_em timestamptz` (exclusão lógica). As listas filtram `excluido_em is null`.
- **Globais (sem `escritorio_id`):** estado, cidade, cep_cache, banco, tribunal, foro, comarca, vara, orgao, nacionalidade, sexo, estado_civil, e as tabelas de plataforma (usuario, grupo, programa, sessao).
- Dinheiro: `numeric(14,2)`. Percentual: `numeric(12,8)`. Datas sem hora: `date`. Data e hora: `timestamptz`. Flags: `boolean` (nunca `char(1)`).
- Valores fixos como `text` com `CHECK` ou enum do Postgres. **Proibido depender de id fixo** no código: onde o legado usa id fixo, use um atributo ou um `codigo` estável (`12-banco-de-dados.md` §5).
- Índice em toda FK e em toda coluna usada em filtro ou ordenação de lista (RN-PERF-003).
- Migrações geradas com `pnpm db:generate`, revisadas e commitadas. **Nunca** editar uma migração já commitada; crie outra.

### 5.3 Regras de negócio (packages/core)
- Toda regra vive **uma vez** num service (RN-ARQ-001). Rotas e telas só chamam o service.
- Assinatura padrão: `async function nomeDaAcao(ctx: Contexto, entrada: EntradaValidada): Promise<Saida>`. O `Contexto` é `{ db, usuario, escritorioId, permissoes, agora, requestId }`.
- Erro de negócio: `throw new ErroNegocio(codigo, mensagemParaUsuario, status)`, com 400/404/409/422 conforme o caso. Nunca exponha mensagem de banco ou de exceção (RN-SEG-019).
- Operações que gravam mais de uma linha usam `db.transaction`. No financeiro: `SELECT ... FOR UPDATE` no registro pai (conta, lote, conta-caixa) (RN-ARQ-002).
- Máquinas de estado no servidor. Transição inválida → `ErroNegocio(..., 409)` (RN-ARQ-003).
- Dinheiro com `Money` de `packages/shared/money.ts` (decimal.js, `ROUND_HALF_UP`, 2 casas), igual ao `round()` do PHP. Toda fórmula dos relatórios é implementada **na ordem descrita** e testada com os exemplos numéricos do relatório.
- Toda consulta filtra por `ctx.escritorioId`, exceto nas tabelas globais. Registro de outro escritório responde **404**.

### 5.4 API (apps/web/src/app/api)
- Rotas finas: `export const POST = rota({ permissao: 'conta:quitar', entrada: schemaZod }, async (ctx, entrada) => service(ctx, entrada))`.
- Toda entrada é validada com Zod `.strict()`. Datas chegam em ISO, dinheiro como string decimal (`"1234.56"`).
- Permissão verificada **no servidor** em toda rota (RN-SEG-001). Mudança de estado nunca por GET (RN-SEG-006).
- Listas: `GET` com `page`, `pageSize` (10, 20, 30, 50 ou 100; padrão 10), `sort` e `dir` de uma **lista fechada** (RN-SEG-003), `q` e filtros nomeados. A resposta é `{ itens, total, page, pageSize }`. Tabelas grandes usam keyset (RN-PERF-001), e uma lista faz no máximo 5 consultas (RN-PERF-002).

### 5.5 Telas (apps/web)
- Seguem o `docs/Design.txt` inteiro: tokens, tipografia, tabelas compactas, estados de carregamento, vazio, erro e sem permissão, light/dark e responsividade.
- Cada lista usa o `ConfigurableTable` com um `listKey` próprio, e as preferências ficam salvas por usuário.
- Formulários com react-hook-form + o **mesmo** schema Zod da API (em `packages/shared`).
- Campos, abas, máscaras, valores padrão, combos dependentes e mensagens seguem a seção 3 do relatório do módulo. "Cortina lateral" do PHP vira `Sheet`; "janela" vira `Dialog`; fluxo longo vira página própria.
- Botão sem permissão não aparece, mas a API recusa mesmo assim.
- Máscaras padrão: CPF `000.000.000-00`, CNPJ `00.000.000/0000-00`, telefone `(00) 00000-0000`, CEP `00000-000`, moeda `R$ 1.234,56`, data `dd/MM/yyyy`. No banco, CPF, CNPJ e CEP ficam só com números.

### 5.6 Testes (TDD obrigatório)
- Para cada regra `RN-XXX-NNN` implementada há **pelo menos um teste** com o nome `NN/RN-XXX-NNN: <descrição curta>`, em que `NN` é o número do relatório. O prefixo é obrigatório porque `RN-FIN` existe nos relatórios 05 e 06, e `RN-PUB` nos relatórios 04 e 11. Quando o relatório traz exemplo numérico ou tabela de casos, **cada linha vira um caso** do teste.
- Os testes de service rodam contra um PostgreSQL real (`docker-compose.test.yml`, banco `curciol_test`, migrado a cada execução), com fixtures criadas por funções de `packages/db/test/fixtures.ts`.
- Toda rota tem um teste de autorização com três casos: sem sessão → 401, sem permissão → 403, registro de outro escritório → 404 (RN-SEG-001).
- Integrações externas usam o adaptador **fake** nos testes. Nenhum teste chama a internet.
- Ciclo de cada tarefa: escrever o teste → ver falhar → implementar → ver passar → `pnpm lint && pnpm typecheck && pnpm test` → commit.

### 5.7 Segurança (vale para tudo, sem exceção)
Cumprir **todos** os itens P0 e P1 da seção 13 de `13-auditoria-seguranca-performance.md`. Em especial:
- sem SQL montado por concatenação;
- sem `dangerouslySetInnerHTML`, a não ser via sanitizador;
- sem `eval` e sem desserializar dados do navegador;
- segredos só em variáveis de ambiente;
- tokens de integração cifrados com AES-256-GCM (chave `APP_ENCRYPTION_KEY`);
- uploads checados por tipo real e tamanho, guardados fora da web;
- download por id, conferindo o dono;
- logs sem CPF, senha ou token.

### 5.8 Ambientes
- `APP_ENV` = `producao` | `homologacao` | `desenvolvimento`.
- Fora de `producao`, WhatsApp e e-mail só saem para os destinos da lista de teste (`DESTINOS_TESTE`), seguindo a regra do `AmbienteService` descrita no relatório 08. Sem essa lista, nada sai.

## 6. Receita padrão de um módulo (fases 03 a 13)

Cada fase de módulo segue estes passos, nesta ordem. O arquivo da fase lista as tarefas concretas.
1. **Schema:** `packages/db/src/schema/<modulo>.ts`, com as tabelas do módulo da seção 2 de `12-banco-de-dados.md`, as colunas de `docs/banco/curciol-schema.sql` e as correções das seções 5 e 6 do relatório 12 e de `MUDANCAS`. Depois, migração, fixtures e o teste de esquema.
2. **Services e regras:** em `packages/core/src/<modulo>/`. Cada RN da seção 4 do relatório vira um teste e depois o código. Fluxos e estados da seção 5. Casos de borda da seção 9.
3. **API:** rotas do módulo, com schemas Zod em `packages/shared/src/<modulo>/` e testes de autorização.
4. **Telas:** seção 3 do relatório, com o Design System e os estados obrigatórios.
5. **Integrações e jobs** do módulo (seção 6 do relatório), com adaptador fake e teste.
6. **E2E:** um teste Playwright do fluxo principal do módulo.
7. **Revisão:** marcar no arquivo da fase as RNs cobertas (`[x] RN-XXX-NNN → teste em <arquivo>`). RN sem teste = tarefa não concluída.

## 7. Definição de pronto (toda tarefa)
- [ ] Testes da tarefa escritos antes e passando.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` e `pnpm build` sem erro.
- [ ] Autorização e escopo por escritório testados nas rotas novas.
- [ ] A tela tem estados de carregamento, vazio, erro e sem permissão e funciona em light/dark e no mobile.
- [ ] Nenhuma regra do relatório foi pulada sem registro em `PENDENCIAS.md`.
- [ ] Commit com mensagem `tipo(modulo): descrição` em português (por exemplo `feat(financeiro): quitar parcela parcial`), terminando com a linha de coautoria configurada no ambiente, se houver.

## 8. Fluxo de trabalho com git
- Uma branch por fase: `fase-NN-<nome>`. Um commit por tarefa. Ao fim da fase, faça a **autorrevisão da fase** (`AGENTS.md`, passo 11) e o merge local na `main`, sem esperar revisão humana.
- Nunca faça `push --force` nem reescreva o histórico da `main`.

## 9. O que você **não** deve fazer
- Mudar a stack, a estrutura de pastas ou as convenções deste documento.
- Criar multi-tenancy diferente do descrito (é por `escritorio_id` com escopo no backend).
- Portar as ferramentas do Mad Builder (SQL livre, explorador de banco, phpinfo, construtor), a API REST, o portal "Meus atendimentos", materiais, estoque, convênio ou o construtor de formulários (ver `MUDANCAS`).
- Conectar no servidor, no banco de produção ou nas APIs reais do APChat/APMail durante o desenvolvimento.
- Copiar dados pessoais reais para fixtures, testes ou documentação.
- Configurar backup. Isso foi adiado por decisão do negócio e será tratado na fase 15.

## 10. Comandos
```bash
pnpm install
docker compose up -d db
pnpm db:migrate
pnpm dev
pnpm test
pnpm lint
pnpm typecheck
pnpm build
pnpm e2e
```
