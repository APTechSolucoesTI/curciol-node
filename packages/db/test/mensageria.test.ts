import { sql } from "drizzle-orm";
import { expect, it } from "vitest";
import {
  apchatFila,
  apchatWebhookEvento,
  mensagem,
  templateEscritorio,
} from "../src/schema/index.ts";
import { criarEscritorio } from "./fixtures.ts";
import { dbTeste } from "./setup.ts";

it("cria as tabelas de mensageria com escritório obrigatório e sem credenciais em texto", async () => {
  const tabelas = [
    "whatsapp_config",
    "template_escritorio",
    "template_escritorio_anexo",
    "template_acao",
    "mensagem",
    "mensagem_acao",
    "mensagem_anexo",
    "mensagem_agendada",
    "mensagem_agendada_anexo",
    "apchat_usuario",
    "apchat_contato_log",
    "apchat_contato_ignorado",
    "apchat_fila",
    "apchat_webhook_evento",
  ];
  const campos = await dbTeste.execute<{
    tabela: string;
    campo: string;
    aceitaNulo: string;
  }>(sql`
    select table_name as tabela, column_name as campo, is_nullable as "aceitaNulo"
    from information_schema.columns where table_schema = 'public'
  `);
  expect(
    campos
      .filter(
        ({ campo, aceitaNulo }) =>
          campo === "escritorio_id" && aceitaNulo === "NO",
      )
      .map(({ tabela }) => tabela),
  ).toEqual(expect.arrayContaining(tabelas));
  for (const tabela of tabelas) {
    const auditoria = campos.filter((coluna) => coluna.tabela === tabela);
    expect(auditoria).toContainEqual({
      tabela,
      campo: "criado_em",
      aceitaNulo: "NO",
    });
    for (const campo of ["criado_por", "atualizado_em", "atualizado_por"])
      expect(auditoria).toContainEqual(
        expect.objectContaining({ tabela, campo }),
      );
  }
  for (const campo of ["api_token", "api_key"])
    expect(campos).not.toContainEqual(
      expect.objectContaining({ tabela: "whatsapp_config", campo }),
    );
  for (const campo of ["payload", "texto", "token", "contato"])
    expect(campos).not.toContainEqual(
      expect.objectContaining({ tabela: "apchat_webhook_evento", campo }),
    );
});

it("preserva os códigos de categoria e impede vincular mensagens a templates de outro escritório", async () => {
  const { id: escritorioId } = await criarEscritorio(dbTeste, {
    codigo: "mensagens-a",
  });
  const { id: outro } = await criarEscritorio(dbTeste, {
    codigo: "mensagens-b",
  });
  const categorias = [
    "CONFIRMACAO",
    "CONFIRMADO",
    "CANCELAMENTO",
    "LEMBRETE",
    "OUTROS",
  ] as const;
  const templates = await dbTeste
    .insert(templateEscritorio)
    .values(
      categorias.map((categoria) => ({
        escritorioId,
        chave: categoria,
        descricao: categoria,
        categoria,
        tipoTemplate: "WHATSAPP" as const,
      })),
    )
    .returning();
  expect(templates.map(({ categoria }) => categoria)).toEqual(categorias);
  const envio = {
    tipoMensagem: "WHATSAPP" as const,
    destino: "5500000000000",
    templateEscritorioId: templates[0].id,
  };
  await expect(
    dbTeste.insert(mensagem).values({ escritorioId: outro, ...envio }),
  ).rejects.toMatchObject({ cause: { code: "23503" } });
  const [registro] = await dbTeste
    .insert(mensagem)
    .values({ escritorioId, ...envio })
    .returning();
  expect(registro.enviadoEm).toBeInstanceOf(Date);
  await expect(
    dbTeste.insert(templateEscritorio).values({
      escritorioId,
      chave: "INVÁLIDA",
      descricao: "Inválida",
      tipoTemplate: "WHATSAPP",
      categoria: "INVALIDA" as never,
    }),
  ).rejects.toMatchObject({ cause: { code: "23514" } });
});

it("mantém 24 tentativas na fila e recebe um evento por identificador e escritório", async () => {
  const { id: escritorioId } = await criarEscritorio(dbTeste, {
    codigo: "webhook-a",
  });
  const { id: outro } = await criarEscritorio(dbTeste, { codigo: "webhook-b" });
  const dados = { motivo: "ENVIO" as const, numero: "5500000000000" };
  const [fila] = await dbTeste
    .insert(apchatFila)
    .values({ escritorioId, ...dados })
    .returning();
  expect(fila).toMatchObject({ tentativas: 0, maxTentativas: 24 });
  expect(fila.proximaTentativa).toBeInstanceOf(Date);
  await expect(
    dbTeste.insert(apchatFila).values({ escritorioId, ...dados }),
  ).rejects.toMatchObject({ cause: { code: "23505" } });
  await expect(
    dbTeste.insert(apchatFila).values({ escritorioId: outro, ...dados }),
  ).resolves.toBeDefined();
  await expect(
    dbTeste.insert(apchatFila).values({
      escritorioId,
      ...dados,
      numero: "5500000000001",
      tentativas: 25,
    }),
  ).rejects.toMatchObject({ cause: { code: "23514" } });
  const evento = { eventoId: "evento-ficticio", metodo: "test.event" };
  await dbTeste.insert(apchatWebhookEvento).values({ escritorioId, ...evento });
  await expect(
    dbTeste.insert(apchatWebhookEvento).values({ escritorioId, ...evento }),
  ).rejects.toMatchObject({ cause: { code: "23505" } });
  await expect(
    dbTeste
      .insert(apchatWebhookEvento)
      .values({ escritorioId: outro, ...evento }),
  ).resolves.toBeDefined();
});
