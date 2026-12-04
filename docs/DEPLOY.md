# Implantação no Dokploy

## Preparação do servidor

1. Configure o firewall no servidor designado no relatório 13 §13, P0-9. Exponha os serviços HTTP e HTTPS pelo proxy. Restrinja SSH, Dokploy e os demais painéis à rede administrativa ou à VPN.
2. Confira que a configuração efetiva do PostgreSQL mantém o serviço na rede interna do Compose, sem porta publicada. Exija TLS para qualquer conexão de banco autorizada fora do host. Se o host já oferecer Redis para outro projeto, mantenha esse serviço privado e autenticado.
3. Crie o projeto Compose de homologação no Dokploy com `docker-compose.prod.yml`. Escolha a rede externa usada pelo proxy. Aponte o domínio de homologação para o serviço `web`, na porta interna 3000, e habilite HTTPS no proxy.
4. Cadastre as variáveis no Dokploy. Use as credenciais e chaves próprias do ambiente e configure `APP_ENV` para homologação. Mantenha `DESTINOS_TESTE` restrito aos destinatários de teste aprovados.

## Variáveis de ambiente

| Variável | Finalidade |
|---|---|
| `APP_ENV` | Ambiente que define a política de envio. |
| `APP_URL` | URL HTTPS do domínio configurado no Dokploy, usada no portal, nos links e nas verificações de origem. |
| `DATABASE_URL` | Conexão do aplicativo para o serviço interno `db`, com o banco e as credenciais deste ambiente. |
| `POSTGRES_DB` | Nome do banco inicial no volume persistente. |
| `POSTGRES_USER` | Usuário de inicialização do PostgreSQL. |
| `POSTGRES_PASSWORD` | Senha de inicialização do PostgreSQL. |
| `APP_ENCRYPTION_KEY` | Chave AES-256 em hexadecimal. Preserve a chave entre recriações para recuperar as integrações cifradas. |
| `SESSION_SECRET` | Segredo próprio para sessões. |
| `DOKPLOY_REDE_PROXY` | Nome da rede Docker existente do proxy reverso. |
| `FILES_DIR` | Caminho interno gerenciado pelo Compose, no mesmo volume dos dois serviços de aplicação. |
| `TRUST_PROXY` | Habilite após confirmar que o proxy sobrescreve `X-Real-IP` e que a aplicação recebe tráfego por esse proxy. |
| `DESTINOS_TESTE` | Lista dos telefones e e-mails autorizados fora de produção. |
| `PUBLICACOES_API_URL` e `PUBLICACOES_API_TOKEN` | Endpoint e credencial da integração de publicações, quando habilitada. |

Os segredos de APChat, APMail e SMTP são configurados por escritório no Curciol. Registre os valores no ambiente de execução ou na configuração cifrada do aplicativo. O volume `files` contém o acervo privado usado pelo web e pelo worker. Preserve `pgdata` e `files` nas atualizações.

## Primeira implantação de homologação

Execute estes passos no mesmo projeto Compose configurado no Dokploy, com as variáveis do ambiente já injetadas. Ao usar o CLI do host, use o nome efetivo do projeto no Dokploy em `COMPOSE_PROJECT_NAME` para manter a associação com os mesmos volumes e redes. Aplique as migrações versionadas antes de iniciar o web e o worker.

```bash
docker compose -f docker-compose.prod.yml config --format json | node scripts/verificar-rede-deploy.mjs
docker compose -f docker-compose.prod.yml build web worker
docker compose -f docker-compose.prod.yml up -d --wait db
docker compose -f docker-compose.prod.yml run --rm --no-deps worker node migrar.mjs
docker compose -f docker-compose.prod.yml up -d --wait web worker
docker compose -f docker-compose.prod.yml ps
```

O `db` usa `pg_isready`, o `web` consulta `/api/health` e o `worker` confirma uma consulta ao PostgreSQL. Verifique os três estados saudáveis no Dokploy. Abra `/api/health` no domínio de homologação e confira HTTPS e o status de disponibilidade. Confirme também a restrição dos painéis administrativos e a ausência de porta publicada do `db`.

Registre a URL de homologação e o resultado dessas verificações em `docs/plano/PENDENCIAS.md`. Continue com o ensaio e a validação da tarefa 15.5. A virada de produção depende da aprovação da política de backup na tarefa 15.6.
