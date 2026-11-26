import { asc, eq, sql } from "drizzle-orm";
import { expect, it } from "vitest";
import {
  apmailConversa,
  apmailConversaEmail,
  apmailMensagem,
  apmailSincronizacao,
  apmailUsuario,
  arquivo,
  emailAnexo,
  emailAssinatura,
  emailAssinaturaVersao,
  emailEnvio,
  escritorioIntegracao,
  mensagem as registroMensagem,
  mensagemSaida,
  templateEscritorio,
  usuarioEscritorio,
} from "../src/schema/index.ts";
import { criarEscritorio, garantirUsuarioTeste } from "./fixtures.ts";
import { dbTeste } from "./setup.ts";

async function escritorios() {
  const { id } = await criarEscritorio(dbTeste, { codigo: "email-a" });
  const { id: outro } = await criarEscritorio(dbTeste, { codigo: "email-b" });
  return { id, outro };
}

it("mantém SMTP na configuração cifrada por escritório e as tabelas novas têm escritório obrigatório", async () => {
  const colunas = await dbTeste.execute<{
    tabela: string;
    coluna: string;
    nulavel: string;
  }>(sql`
    select table_name as tabela, column_name as coluna, is_nullable as nulavel
    from information_schema.columns
    where table_schema = 'public'
  `);
  for (const tabela of [
    "email_assinatura",
    "email_assinatura_versao",
    "email_anexo",
    "email_envio",
    "apmail_usuario",
    "apmail_conversa",
    "apmail_conversa_email",
    "apmail_mensagem",
    "apmail_sincronizacao",
  ]) {
    const campos = colunas.filter((campo) => campo.tabela === tabela);
    expect(campos).toContainEqual({
      tabela,
      coluna: "escritorio_id",
      nulavel: "NO",
    });
    expect(campos).toContainEqual({
      tabela,
      coluna: "criado_em",
      nulavel: "NO",
    });
    for (const coluna of ["criado_por", "atualizado_em", "atualizado_por"])
      expect(campos).toContainEqual({ tabela, coluna, nulavel: "YES" });
  }
  const { id, outro } = await escritorios();
  const dados = {
    tipo: "smtp" as const,
    segredoCifrado: Buffer.from([0, 1, 2]),
  };
  await dbTeste.insert(escritorioIntegracao).values([
    { escritorioId: id, ...dados },
    { escritorioId: outro, ...dados },
  ]);
  await expect(
    dbTeste.insert(escritorioIntegracao).values({
      escritorioId: id,
      ...dados,
    }),
  ).rejects.toMatchObject({ cause: { code: "23505" } });
  const [legado] = await dbTeste.execute<{ tabela: string | null }>(sql`
    select to_regclass('public.email_config') as tabela
  `);
  expect(legado.tabela).toBeNull();
});

it("mantém uma assinatura por remetente e preserva suas versões no escritório conforme a mudança 6.8", async () => {
  const { id, outro } = await escritorios();
  const emailRemetente = "remetente@example.test";
  const [assinatura] = await dbTeste
    .insert(emailAssinatura)
    .values({
      escritorioId: id,
      emailRemetente,
    })
    .returning();
  await expect(
    dbTeste.insert(emailAssinatura).values({
      escritorioId: id,
      emailRemetente,
    }),
  ).rejects.toMatchObject({ cause: { code: "23505" } });
  await dbTeste
    .insert(emailAssinatura)
    .values({ escritorioId: outro, emailRemetente });
  const versao = {
    assinaturaId: assinatura.id,
    nomeOriginal: "assinatura.html",
    tipo: "HTML" as const,
    html: "<p>Primeira assinatura</p>",
  };
  await expect(
    dbTeste.insert(emailAssinaturaVersao).values({
      escritorioId: outro,
      ...versao,
    }),
  ).rejects.toMatchObject({ cause: { code: "23503" } });
  const [primeira] = await dbTeste
    .insert(emailAssinaturaVersao)
    .values([
      { escritorioId: id, ...versao },
      { escritorioId: id, ...versao, html: "<p>Segunda assinatura</p>" },
    ])
    .returning();
  expect(
    (
      await dbTeste
        .select()
        .from(emailAssinaturaVersao)
        .where(eq(emailAssinaturaVersao.escritorioId, id))
        .orderBy(asc(emailAssinaturaVersao.id))
    ).map(({ html }) => html),
  ).toEqual(["<p>Primeira assinatura</p>", "<p>Segunda assinatura</p>"]);
  const template = {
    chave: "TEMPLATE_TESTE",
    descricao: "Template de teste",
    tipoTemplate: "EMAIL" as const,
    assinaturaId: assinatura.id,
  };
  await expect(
    dbTeste.insert(templateEscritorio).values({
      escritorioId: outro,
      ...template,
    }),
  ).rejects.toMatchObject({ cause: { code: "23503" } });
  const [modelo] = await dbTeste
    .insert(templateEscritorio)
    .values({
      escritorioId: id,
      ...template,
    })
    .returning();
  expect(modelo).toMatchObject({
    assinaturaModo: "PADRAO",
    botaoConfirmarTexto: "Confirmar presença",
    botaoConfirmarCor: "#2e7d32",
    botaoCancelarTexto: "Cancelar agendamento",
    botaoCancelarCor: "#c62828",
  });
  const envio = {
    tipoMensagem: "EMAIL" as const,
    destino: "destino@example.test",
    assinaturaId: primeira.id,
  };
  await expect(
    dbTeste.insert(registroMensagem).values({
      escritorioId: outro,
      ...envio,
    }),
  ).rejects.toMatchObject({ cause: { code: "23503" } });
  await dbTeste.insert(registroMensagem).values({ escritorioId: id, ...envio });
});

it("registra cada tentativa do e-mail e impede associar a saída ou o anexo a outro escritório", async () => {
  const { id, outro } = await escritorios();
  const destino = "destino@example.test";
  const [saida] = await dbTeste
    .insert(mensagemSaida)
    .values({
      escritorioId: id,
      canal: "email",
      destino,
      payload: {},
    })
    .returning();
  const tentativa = {
    mensagemSaidaId: saida.id,
    destino,
    tentativa: 1,
    status: "falhou" as const,
  };
  await expect(
    dbTeste.insert(emailEnvio).values({
      ...tentativa,
      escritorioId: outro,
    }),
  ).rejects.toMatchObject({ cause: { code: "23503" } });
  await dbTeste.insert(emailEnvio).values([
    { ...tentativa, escritorioId: id, erro: "Falha fictícia" },
    { ...tentativa, escritorioId: id, tentativa: 2, status: "enviado" },
  ]);
  await expect(
    dbTeste.insert(emailEnvio).values({
      ...tentativa,
      escritorioId: id,
    }),
  ).rejects.toMatchObject({ cause: { code: "23505" } });
  await expect(
    dbTeste.insert(emailEnvio).values({
      ...tentativa,
      escritorioId: id,
      tentativa: 3,
      status: "pendente" as never,
    }),
  ).rejects.toMatchObject({ cause: { code: "23514" } });
  const tentativas = await dbTeste
    .select({ status: emailEnvio.status, tentativa: emailEnvio.tentativa })
    .from(emailEnvio)
    .where(eq(emailEnvio.escritorioId, id))
    .orderBy(asc(emailEnvio.tentativa));
  expect(tentativas).toEqual([
    { status: "falhou", tentativa: 1 },
    { status: "enviado", tentativa: 2 },
  ]);
  const [conteudo] = await dbTeste
    .insert(arquivo)
    .values({
      escritorioId: id,
      nomeOriginal: "arquivo.pdf",
      mime: "application/pdf",
      tamanho: 1024,
      sha256: "0".repeat(64),
      caminho: "teste/arquivo.pdf",
    })
    .returning();
  await expect(
    dbTeste.insert(emailAnexo).values({
      escritorioId: outro,
      arquivoId: conteudo.id,
    }),
  ).rejects.toMatchObject({ cause: { code: "23503" } });
  await dbTeste
    .insert(emailAnexo)
    .values({ escritorioId: id, arquivoId: conteudo.id });
});

it("separa as caixas, conversas, mensagens, participantes e cursores do APMail por escritório", async () => {
  const { id, outro } = await escritorios();
  await garantirUsuarioTeste(dbTeste, 1);
  await dbTeste
    .insert(usuarioEscritorio)
    .values({ escritorioId: id, usuarioId: 1n });
  await dbTeste
    .insert(apmailUsuario)
    .values({ escritorioId: id, usuarioId: 1n });
  await expect(
    dbTeste.insert(apmailUsuario).values({
      escritorioId: outro,
      usuarioId: 1n,
    }),
  ).rejects.toMatchObject({ cause: { code: "23503" } });
  const threadId = "d07b4a26-27e8-4f68-b54a-0c20925342c5";
  const [conversa, outraConversa] = await dbTeste
    .insert(apmailConversa)
    .values([
      { escritorioId: id, threadId },
      { escritorioId: outro, threadId },
    ])
    .returning();
  await expect(
    dbTeste.insert(apmailConversa).values({
      escritorioId: id,
      threadId,
    }),
  ).rejects.toMatchObject({ cause: { code: "23505" } });
  const email = { conversaId: conversa.id, email: "cliente@example.test" };
  await expect(
    dbTeste.insert(apmailConversaEmail).values({
      escritorioId: outro,
      ...email,
    }),
  ).rejects.toMatchObject({ cause: { code: "23503" } });
  await dbTeste
    .insert(apmailConversaEmail)
    .values({ escritorioId: id, ...email });
  const dados = {
    apmailId: "438f0968-fdba-43c4-a320-e33589ed9858",
    conversaId: conversa.id,
    direcao: "inbound" as const,
    mensagemEm: new Date("2026-11-26T14:00:00Z"),
  };
  await expect(
    dbTeste.insert(apmailMensagem).values({
      escritorioId: outro,
      ...dados,
    }),
  ).rejects.toMatchObject({ cause: { code: "23503" } });
  const [mensagem] = await dbTeste
    .insert(apmailMensagem)
    .values({
      escritorioId: id,
      ...dados,
    })
    .returning();
  expect(mensagem).toMatchObject({
    para: [],
    cc: [],
    mensagemEm: dados.mensagemEm,
  });
  await dbTeste.insert(apmailMensagem).values({
    ...dados,
    escritorioId: outro,
    conversaId: outraConversa.id,
  });
  const chave = "a".repeat(64);
  await dbTeste.insert(apmailSincronizacao).values([
    { escritorioId: id, chave, cursor: "primeiro" },
    { escritorioId: outro, chave, cursor: "segundo" },
  ]);
  expect(
    await dbTeste
      .select({ cursor: apmailSincronizacao.cursor })
      .from(apmailSincronizacao)
      .where(eq(apmailSincronizacao.escritorioId, id)),
  ).toEqual([{ cursor: "primeiro" }]);
});
