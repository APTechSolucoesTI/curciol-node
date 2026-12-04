import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import {
  agenda,
  agendamento,
  emailEnvio,
  estadoAgenda,
  escritorio,
  mensagemSaida,
  mensagemAgendada,
  pessoa,
  templateEscritorio,
  usuarioEscritorio,
} from "@curciol/db/schema";
import { SmtpFake } from "@curciol/integrations/smtp";
import { asc, eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  criarEscritorio,
  criarPessoa,
  garantirUsuarioTeste,
} from "../../db/test/fixtures.ts";
import { dbTeste } from "../../db/test/setup.ts";
import {
  criarAdaptadorEmail,
  enfileirarTesteSmtp,
  enfileirarEmailAgendamento,
  montarEmail,
  salvarAssinaturaEmail,
  salvarAnexoEmail,
  salvarConfiguracaoSmtp,
  validarLimitesAnexos,
} from "../src/mensageria/email.service.ts";
import { despacharMensagens } from "../src/mensageria/outbox.ts";
import { processarLembretesWhatsapp } from "../src/mensageria/lembrete.service.ts";
import { lerZipAssinatura } from "../src/mensageria/email-zip.ts";

beforeEach(() => {
  vi.stubEnv("APP_ENCRYPTION_KEY", randomBytes(32).toString("hex"));
  vi.stubEnv("APP_ENV", "homologacao");
  vi.stubEnv("DESTINOS_TESTE", "caixa@example.test");
});
let pastaAnexos: string | undefined;
afterEach(async () => {
  vi.unstubAllEnvs();
  if (pastaAnexos && dirname(resolve(pastaAnexos)) === resolve(tmpdir()))
    await rm(pastaAnexos, { recursive: true, force: true });
  pastaAnexos = undefined;
});

function zipSemCompressao(entradas: Record<string, Uint8Array>) {
  const dados: Buffer[] = [];
  const centrais: Buffer[] = [];
  let posicao = 0;
  for (const [nome, conteudo] of Object.entries(entradas)) {
    const nomeBytes = Buffer.from(nome);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(0x800, 6);
    local.writeUInt32LE(conteudo.length, 18);
    local.writeUInt32LE(conteudo.length, 22);
    local.writeUInt16LE(nomeBytes.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50);
    central.writeUInt16LE(0x800, 8);
    central.writeUInt32LE(conteudo.length, 20);
    central.writeUInt32LE(conteudo.length, 24);
    central.writeUInt16LE(nomeBytes.length, 28);
    central.writeUInt32LE(posicao, 42);
    centrais.push(central, nomeBytes);
    dados.push(local, nomeBytes, Buffer.from(conteudo));
    posicao += local.length + nomeBytes.length + conteudo.length;
  }
  const diretorio = Buffer.concat(centrais);
  const fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50);
  fim.writeUInt16LE(centrais.length / 2, 8);
  fim.writeUInt16LE(centrais.length / 2, 10);
  fim.writeUInt32LE(diretorio.length, 12);
  fim.writeUInt32LE(posicao, 16);
  return Buffer.concat([...dados, diretorio, fim]);
}

it("09/RN-EML-019: lê ZIP em memória e ignora caminhos fora da pasta da assinatura", () => {
  const html = Buffer.from('<img src="imagens/logo.png">');
  const imagem = Buffer.from("imagem-ficticia");
  const entradas = lerZipAssinatura(
    zipSemCompressao({
      "../outro.html": Buffer.from("ignorado"),
      "assinatura/index.html": html,
      "assinatura/imagens/logo.png": imagem,
    }),
  );
  expect([...entradas.keys()]).toEqual([
    "assinatura/index.html",
    "assinatura/imagens/logo.png",
  ]);
  expect(entradas.get("assinatura/index.html")).toEqual(html);
  expect(entradas.get("assinatura/imagens/logo.png")).toEqual(imagem);
  expect(() => lerZipAssinatura(Buffer.from("inválido"))).toThrow(
    "Não foi possível abrir",
  );
});

it("09/RN-EML-012 09/RN-EML-013: agrupa os botões no ponto marcado e usa o contraste YIQ", () => {
  const botoes = {
    confirmar: {
      url: "https://curciol.example.test/confirmar",
      cor: "#2e7d32",
    },
    cancelar: {
      url: "https://curciol.example.test/cancelar",
      cor: "#ffeb3b",
      texto: "Cancelar <agora>",
    },
  };
  const corpo = montarEmail({
    assunto: "Consulta",
    corpo: "<p>Olá</p><p>{{botoes}}</p>",
    botoes,
  }).html;
  expect(corpo.match(/role="presentation"/gu)).toHaveLength(1);
  expect(corpo).toContain('bgcolor="#2e7d32"');
  expect(corpo).toContain('bgcolor="#ffeb3b"');
  expect(corpo).toContain("color:#ffffff");
  expect(corpo).toContain("color:#000000");
  expect(corpo).toContain("Cancelar &lt;agora&gt;");
  expect(
    montarEmail({ assunto: "Consulta", corpo: "<p>Olá</p>", botoes }).html,
  ).toBe("<p>Olá</p>");
  expect(
    montarEmail({ assunto: "Consulta", corpo: "<p>Olá {{botoes}}</p>" }).html,
  ).not.toContain("<table");
});

it("09/RN-EML-005 09/RN-EML-007 09/RN-EML-011 09/RN-EML-014 09/RN-EML-018 13/RN-SEG-005: escapa variáveis e sanitiza mensagem e assinatura", () => {
  const resultado = montarEmail({
    assunto: "Aviso a {{cliente}}",
    corpo: "<p>Olá {$cliente}</p><script>alert(1)</script>",
    assinatura: '<p onclick="alert(1)">Escritório</p>',
    variaveis: { cliente: "Ana <Silva>" },
  });
  expect(resultado.assunto).toBe("Aviso a Ana <Silva>");
  expect(resultado.html).toContain("Olá Ana &lt;Silva&gt;");
  expect(resultado.html).toContain("Escritório");
  expect(resultado.html).not.toMatch(/script|onclick/);
  expect(resultado.texto).toContain("Olá Ana <Silva>");
  expect(() =>
    montarEmail({ assunto: "Aviso", corpo: "<script>alert(1)</script>" }),
  ).toThrow("Escreva a mensagem.");
});

it("09/RN-EML-024: aplica os limites exatos por arquivo e por envio", () => {
  const limite = 10 * 1024 * 1024;
  const anexo = { nomeOriginal: "arquivo.pdf", tamanho: limite };
  expect(() => validarLimitesAnexos([anexo, anexo])).not.toThrow();
  expect(() =>
    validarLimitesAnexos([{ ...anexo, tamanho: limite + 1 }]),
  ).toThrow("10 MB");
  expect(() =>
    validarLimitesAnexos([anexo, anexo, { ...anexo, tamanho: 1 }]),
  ).toThrow("20 MB");
});

it("09/RN-EML-001 09/RN-EML-002 09/RN-EML-003 09/RN-EML-004 09/RN-EML-006 09/RN-EML-008 09/RN-EML-009 09/RN-EML-010 09/RN-EML-020 09/RN-EML-021 09/RN-EML-027: registra envios com a configuração, a assinatura e os anexos do escritório", async () => {
  const unidade = await criarEscritorio(dbTeste);
  const outra = await criarEscritorio(dbTeste, { codigo: "smtp-outro" });
  const cliente = await criarPessoa(dbTeste, unidade.id, {
    email: "cliente@example.test",
    aceitaReceberMensagensWhatsapp: true,
  });
  const [consulta] = await dbTeste
    .insert(agenda)
    .values({
      escritorioId: unidade.id,
      profissionalId: cliente.id,
      nome: "Agenda",
    })
    .returning();
  const [estado] = await dbTeste
    .insert(estadoAgenda)
    .values({
      escritorioId: unidade.id,
      codigo: "agendado",
      nome: "Agendado",
      cor: "azul",
    })
    .returning();
  const [reserva] = await dbTeste
    .insert(agendamento)
    .values({
      escritorioId: unidade.id,
      clienteId: cliente.id,
      agendaId: consulta.id,
      estadoAgendaId: estado.id,
      dtInicial: new Date("2035-04-25T15:00:00Z"),
      dtFinal: new Date("2035-04-25T16:00:00Z"),
    })
    .returning();
  const [template] = await dbTeste
    .insert(templateEscritorio)
    .values({
      escritorioId: unidade.id,
      chave: "EMAIL_TESTE",
      descricao: "E-mail teste",
      tipoTemplate: "EMAIL",
      categoria: "CONFIRMACAO",
      titulo: "Consulta",
      template: "<p>Consulta</p>",
    })
    .returning();
  const config = {
    host: "smtp.example.test",
    porta: 465,
    usuario: "usuario-fixture",
    senha: "senha-fixture",
    emailRemetente: "remetente@example.test",
    nomeRemetente: "Escritório",
  };
  await salvarConfiguracaoSmtp(dbTeste, outra.id, config);
  const enviar = (destino: string) =>
    enfileirarEmailAgendamento(dbTeste, unidade.id, {
      agendamentoId: reserva.id,
      templateId: template.id,
      destino,
    });
  await expect(enviar("caixa@example.test")).rejects.toMatchObject({
    status: 422,
    message: "Configure o e-mail do escritório",
  });
  await salvarConfiguracaoSmtp(dbTeste, unidade.id, config);
  await dbTeste
    .update(pessoa)
    .set({ aceitaReceberMensagensWhatsapp: false })
    .where(eq(pessoa.id, cliente.id));
  await expect(enviar("caixa@example.test")).rejects.toMatchObject({
    codigo: "email_sem_autorizacao",
  });
  await dbTeste
    .update(pessoa)
    .set({ aceitaReceberMensagensWhatsapp: true })
    .where(eq(pessoa.id, cliente.id));
  vi.stubEnv("APP_ENV", "producao");
  await expect(enviar("alheio@example.test")).rejects.toMatchObject({
    codigo: "email_destino_cliente",
  });
  vi.stubEnv("APP_ENV", "homologacao");
  await expect(enviar("cliente@example.test")).rejects.toMatchObject({
    status: 422,
  });
  const fake = new SmtpFake();
  fake.falhar = true;
  await enviar("caixa@example.test");
  await enviar("caixa@example.test");
  const email = criarAdaptadorEmail(dbTeste, fake);
  await despacharMensagens({ db: dbTeste, escritorioId: unidade.id, email });
  fake.falhar = false;
  await garantirUsuarioTeste(dbTeste, 1);
  pastaAnexos = await mkdtemp(join(tmpdir(), "smtp-anexos-fixture-"));
  vi.stubEnv("FILES_DIR", pastaAnexos);
  const ctxAnexo = {
    db: dbTeste,
    escritorioId: Number(unidade.id),
    usuario: { id: 1, nome: "Operador", isAdmin: true, isSocio: false },
    agora: new Date(),
    permissoes: new Set<string>(),
    requestId: "email-anexos",
  };
  const conteudo = Buffer.from("Conteúdo fictício.");
  await dbTeste
    .update(escritorio)
    .set({ urlSistema: "https://curciol.example.test" })
    .where(eq(escritorio.id, unidade.id));
  await salvarAssinaturaEmail(ctxAnexo, config.emailRemetente, {
    nome: "assinatura.html",
    bytes: Buffer.from("<p>Assinatura oficial</p>"),
  });
  const anexo = await salvarAnexoEmail(ctxAnexo, {
    nome: "arquivo.txt",
    bytes: conteudo,
  });
  const manual = (usuarioId: bigint) =>
    enfileirarEmailAgendamento(dbTeste, unidade.id, {
      agendamentoId: reserva.id,
      templateId: template.id,
      destino: "caixa@example.test",
      usuarioId,
      manual: {
        assunto: "Consulta",
        corpo: "<p>Consulta</p>",
        novosAnexos: [anexo.id, anexo.id],
      },
    });
  await expect(manual(2n)).rejects.toMatchObject({ status: 404 });
  await manual(1n);
  await despacharMensagens({ db: dbTeste, escritorioId: unidade.id, email });
  const status = await dbTeste
    .select()
    .from(emailEnvio)
    .where(eq(emailEnvio.escritorioId, unidade.id))
    .orderBy(asc(emailEnvio.id));
  expect(status.map(({ status }) => status)).toEqual([
    "falhou",
    "falhou",
    "enviado",
  ]);
  expect(fake.envios.at(-1)).toMatchObject({
    destino: "caixa@example.test",
    assunto: "Consulta",
    html: expect.stringContaining("Assinatura oficial"),
    anexos: [{ filename: "arquivo.txt", content: conteudo }],
  });
  await enfileirarEmailAgendamento(dbTeste, unidade.id, {
    agendamentoId: reserva.id,
    templateId: template.id,
    destino: "caixa@example.test",
    usuarioId: 1n,
    manual: {
      assunto: "Consulta",
      corpo: "<p>Consulta</p>",
      assinatura: "NENHUMA",
    },
  });
  await despacharMensagens({ db: dbTeste, escritorioId: unidade.id, email });
  expect(fake.envios.at(-1)?.html).not.toContain("Assinatura oficial");
  expect(
    (
      await dbTeste
        .select()
        .from(mensagemSaida)
        .where(eq(mensagemSaida.escritorioId, unidade.id))
    ).every(({ payloadCifrado }) => payloadCifrado),
  ).toBe(true);
  await dbTeste
    .update(estadoAgenda)
    .set({ codigo: "confirmado" })
    .where(eq(estadoAgenda.id, estado.id));
  await dbTeste
    .update(templateEscritorio)
    .set({ categoria: "LEMBRETE" })
    .where(eq(templateEscritorio.id, template.id));
  const horario = new Date("2035-04-25T14:00:00Z");
  await garantirUsuarioTeste(dbTeste, 1);
  await dbTeste
    .insert(usuarioEscritorio)
    .values({ escritorioId: unidade.id, usuarioId: 1n });
  await enfileirarEmailAgendamento(dbTeste, unidade.id, {
    agendamentoId: reserva.id,
    templateId: template.id,
    destino: "caixa@example.test",
    enviarEm: horario,
    usuarioId: 1n,
  });
  const antes = new Date(horario.getTime() - 60_000);
  expect(
    await despacharMensagens({
      db: dbTeste,
      escritorioId: unidade.id,
      email,
      agora: antes,
    }),
  ).toEqual({ enviadas: 0, bloqueadas: 0, falhas: 0 });
  fake.falhar = true;
  for (let minuto = 0; minuto < 5; minuto++) {
    const agora = new Date(horario.getTime() + minuto * 60_000);
    expect(
      await despacharMensagens({
        db: dbTeste,
        escritorioId: unidade.id,
        email,
        agora,
      }),
    ).toEqual({ enviadas: 0, bloqueadas: 0, falhas: 1 });
  }
  await processarLembretesWhatsapp({
    db: dbTeste,
    escritorioId: unidade.id,
    agora: new Date(horario.getTime() + 5 * 60_000),
    requestId: "email-teste",
  });
  const [lembrete] = await dbTeste
    .select()
    .from(mensagemAgendada)
    .where(eq(mensagemAgendada.escritorioId, unidade.id));
  expect(lembrete).toMatchObject({
    situacao: "FALHOU",
    tentativas: 5,
    enviarEm: horario,
  });
  const ctx = {
    db: dbTeste,
    escritorioId: Number(unidade.id),
    usuario: { id: 1, nome: "Operador", isAdmin: true, isSocio: false },
    agora: new Date(),
    permissoes: new Set<string>(),
    requestId: "email-teste",
  };
  await expect(
    enfileirarTesteSmtp(
      { ...ctx, usuario: { ...ctx.usuario, isAdmin: false } },
      "caixa@example.test",
    ),
  ).rejects.toMatchObject({ status: 403 });
  fake.falhar = false;
  await enfileirarTesteSmtp(ctx, "caixa@example.test");
  await despacharMensagens({ db: dbTeste, escritorioId: unidade.id, email });
  expect(fake.envios.at(-1)).toMatchObject({
    assunto: "Teste",
    texto: "Teste",
  });
});

it("09/RN-EML-016 09/RN-EML-017 09/RN-EML-023 09/RN-EML-025 09/RN-EML-028: preserva a imagem e valida o tipo real dos uploads", async () => {
  const pasta = await mkdtemp(join(tmpdir(), "smtp-fixture-"));
  vi.stubEnv("FILES_DIR", pasta);
  try {
    const unidade = await criarEscritorio(dbTeste);
    const ctx = {
      db: dbTeste,
      escritorioId: Number(unidade.id),
      usuario: { id: 1, nome: "Operador", isAdmin: true, isSocio: false },
      agora: new Date("2026-11-25T15:00:00Z"),
      permissoes: new Set<string>(),
      requestId: "e-mail-teste",
    };
    const imagem = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l2UAAAAASUVORK5CYII=",
      "base64",
    );
    const assinatura = await salvarAssinaturaEmail(
      ctx,
      "remetente@example.test",
      { nome: "marca.png", bytes: imagem },
    );
    expect(assinatura).toMatchObject({
      tipo: "IMAGEM",
      arquivoId: expect.any(String),
    });
    expect(assinatura.html).toContain('src="cid:assinatura-curciol"');
    const versaoZip = await salvarAssinaturaEmail(
      ctx,
      "remetente@example.test",
      {
        nome: "outlook.zip",
        bytes: zipSemCompressao({
          "index.html": Buffer.from('<img src="marca.png" onerror="alert(1)">'),
          "marca.png": imagem,
        }),
      },
    );
    expect(versaoZip.assinaturaId).toBe(assinatura.assinaturaId);
    expect(versaoZip.html).toContain("data:image/png;base64,");
    expect(versaoZip.html).not.toContain("onerror");
    await expect(
      salvarAssinaturaEmail(ctx, "remetente@example.test", {
        nome: "falso.png",
        bytes: Buffer.from("falso"),
      }),
    ).rejects.toMatchObject({ status: 422 });
    await expect(
      salvarAnexoEmail(ctx, { nome: "falso.pdf", bytes: Buffer.from("falso") }),
    ).rejects.toMatchObject({ status: 422 });
    await expect(
      salvarAnexoEmail(ctx, {
        nome: "leia-me.txt",
        bytes: Buffer.from("Conteúdo fictício"),
      }),
    ).resolves.toMatchObject({ id: expect.any(String) });
  } finally {
    if (dirname(resolve(pasta)) === resolve(tmpdir()))
      await rm(pasta, { recursive: true, force: true });
  }
});
