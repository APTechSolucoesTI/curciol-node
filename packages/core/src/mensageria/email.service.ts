import { randomUUID } from "node:crypto";
import { extname, posix } from "node:path";
import type { Banco } from "@curciol/db";
import {
  agenda,
  agendamento,
  arquivo,
  emailAnexo,
  emailAssinatura,
  emailAssinaturaVersao,
  emailEnvio,
  escritorio,
  escritorioIntegracao,
  estadoAgenda,
  mensagem,
  mensagemAgendada,
  mensagemAgendadaAnexo,
  mensagemAnexo,
  mensagemSaida,
  pessoa,
  pessoaContato,
  templateEscritorio,
  templateEscritorioAnexo,
  usuario,
  usuarioEscritorio,
} from "@curciol/db/schema";
import {
  configuracaoSmtp,
  EmailRejeitado,
  SmtpNodemailer,
  type ConfiguracaoSmtp,
  type MensagemSmtp,
  type Smtp,
} from "@curciol/integrations/smtp";
import { ErroNegocio } from "@curciol/shared/erros";
import type { extrasEmail } from "@curciol/shared/email";
import { and, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { fileTypeFromBuffer } from "file-type";
import DOMPurify from "isomorphic-dompurify";
import { z } from "zod";
import { abrirArquivo, salvarArquivo } from "../arquivos/arquivo.service.ts";
import { MAX_ARQUIVO, MAX_ENVIO } from "../arquivos/limites.ts";
import type { Contexto } from "../contexto.ts";
import { cifrar, decifrar } from "../cripto.ts";
import { podeEnviar } from "./ambiente.ts";
import { inserirBotoesEmail, type BotoesEmail } from "./email-botoes.ts";
import { lerZipAssinatura, MAX_ZIP_ASSINATURA } from "./email-zip.ts";
import { enfileirarMensagem, type AdaptadorSaida } from "./outbox.ts";
import {
  normalizarVariaveis,
  type VariaveisTemplate,
} from "./variaveis-template.ts";

type Transacao = Parameters<Parameters<Banco["transaction"]>[0]>[0];
const integracao = escritorioIntegracao;
const erro = (codigo: string, mensagem: string) =>
  new ErroNegocio(codigo, mensagem, 422);
const semSmtp = () =>
  erro("smtp_nao_configurado", "Configure o e-mail do escritório");
const formatoEmail = z.email();
const configuracaoPublica = configuracaoSmtp.omit({ senha: true });
const dataConsulta = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  dateStyle: "short",
  timeStyle: "short",
});
const tiposAnexo = /\.(pdf|docx?|xlsx?|jpe?g|png|gif|txt|zip)$/iu;
const tiposAnexosPermitidos = [
  "pdf",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "jpg",
  "png",
  "gif",
  "txt",
  "zip",
];
const tiposImagem = ["png", "jpg", "jpeg", "gif"];
const maxAssinatura = 2 * 1024 * 1024;
const cidAssinatura = "assinatura-curciol";
const imagemEmDados =
  /^data:image\/(png|jpeg|gif);base64,([\da-z+/]+={0,2})$/iu;

export async function salvarConfiguracaoSmtp(
  db: Banco | Transacao,
  escritorioId: bigint,
  entrada: ConfiguracaoSmtp,
) {
  const dados = configuracaoSmtp.safeParse(entrada);
  if (!dados.success) throw semSmtp();
  const { senha, ...config } = dados.data;
  const valores = { config, segredoCifrado: cifrar(JSON.stringify({ senha })) };
  await db
    .insert(integracao)
    .values({ escritorioId, tipo: "smtp", ...valores })
    .onConflictDoUpdate({
      target: [integracao.escritorioId, integracao.tipo],
      set: valores,
    });
}

export async function carregarConfiguracaoSmtp(
  db: Banco | Transacao,
  escritorioId: bigint,
) {
  const [registro] = await db
    .select({ config: integracao.config, segredo: integracao.segredoCifrado })
    .from(integracao)
    .where(
      and(
        eq(integracao.escritorioId, escritorioId),
        eq(integracao.tipo, "smtp"),
      ),
    );
  if (!registro) throw semSmtp();
  try {
    return configuracaoSmtp.parse({
      ...configuracaoPublica.parse(registro.config),
      ...JSON.parse(decifrar(registro.segredo)),
    });
  } catch {
    throw semSmtp();
  }
}

export async function consultarAssinaturaSmtp(ctx: Contexto, remetente: string) {
  const escritorioId = BigInt(ctx.escritorioId);
  const [versao] = await ctx.db.select({
    html: emailAssinaturaVersao.html,
    arquivoId: emailAssinaturaVersao.arquivoId,
    nome: emailAssinaturaVersao.nomeOriginal,
  }).from(emailAssinatura)
    .innerJoin(emailAssinaturaVersao, and(
      eq(emailAssinaturaVersao.escritorioId, escritorioId),
      eq(emailAssinaturaVersao.assinaturaId, emailAssinatura.id),
    ))
    .where(and(
      eq(emailAssinatura.escritorioId, escritorioId),
      eq(emailAssinatura.emailRemetente, remetente),
      eq(emailAssinatura.ativa, true),
      eq(emailAssinaturaVersao.padrao, true),
    )).orderBy(desc(emailAssinaturaVersao.id)).limit(1);
  if (!versao) return null;
  return renderizarAssinaturaPrevia(ctx, versao);
}

async function renderizarAssinaturaPrevia(
  ctx: { db: Banco; escritorioId: bigint | number },
  versao: { html: string; arquivoId: string | null; nome: string },
) {
  let html = versao.html;
  if (versao.arquivoId) {
    const imagem = await abrirArquivo(ctx, versao.arquivoId, async () => true);
    html = html.replace("cid:" + cidAssinatura, "data:" + imagem.headers.get("content-type") + ";base64," +
      Buffer.from(await imagem.arrayBuffer()).toString("base64"));
  }
  return { nome: versao.nome, html: sanitizarPrevia(html) };
}

export async function removerAssinaturaSmtp(ctx: Contexto, remetente: string) {
  if (!ctx.usuario.isAdmin)
    throw new ErroNegocio("email_assinatura_permissao", "Somente o administrador pode alterar a assinatura.", 403);
  await ctx.db.update(emailAssinatura).set({ ativa: false, atualizadoEm: ctx.agora, atualizadoPor: BigInt(ctx.usuario.id) })
    .where(and(eq(emailAssinatura.escritorioId, BigInt(ctx.escritorioId)), eq(emailAssinatura.emailRemetente, remetente)));
}

function escapar(texto: string) {
  return texto
    .replace(/&/gu, "&amp;")
    .replace(/</gu, "&lt;")
    .replace(/>/gu, "&gt;")
    .replace(/"/gu, "&quot;")
    .replace(/'/gu, "&#39;");
}

function substituir(
  texto: string,
  variaveis: VariaveisTemplate,
  naVariavel: (dado: string) => string,
  marcadores?: Readonly<Record<string, string>>,
) {
  return normalizarVariaveis(texto)
    .replace(/<a\b[^>]*\{\{link_detalhe\}\}[^>]*>[\s\S]*?<\/a\s*>/giu, "")
    .replace(/\{\{([a-z_][a-z_0-9]*)\}\}/giu, (trecho, nome: string) => {
      if (marcadores && Object.hasOwn(marcadores, nome))
        return marcadores[nome];
      const chave = ["usuario", "senha"].includes(nome)
        ? "link_primeiro_acesso"
        : nome;
      if (chave !== nome && !Object.hasOwn(variaveis, chave)) return "";
      if (["link_detalhe", "link_atendimento_online", "botoes"].includes(chave))
        return "";
      return Object.hasOwn(variaveis, chave)
        ? naVariavel(variaveis[chave] ?? "")
        : trecho;
    });
}

const opcoesHtml = {
  USE_PROFILES: { html: true },
  FORBID_TAGS: [
    "style",
    "iframe",
    "form",
    "input",
    "button",
    "audio",
    "video",
    "object",
    "embed",
  ],
  FORBID_ATTR: ["srcset", "style", "background"],
};

function sanitizarPrevia(html: string) {
  return DOMPurify.sanitize(html, {
    ...opcoesHtml,
    FORBID_ATTR: ["href", "target", "srcset", "background", "tabindex"],
  });
}

export function montarEmail({
  assunto,
  corpo,
  assinatura,
  variaveis = {},
  botoes,
}: {
  assunto: string;
  corpo: string;
  assinatura?: string;
  variaveis?: VariaveisTemplate;
  botoes?: BotoesEmail;
}) {
  const titulo = substituir(assunto, variaveis, (valor) => valor)
    .replace(/[\r\n]+/gu, " ")
    .trim();
  if (!titulo)
    throw erro("email_assunto", "Título é obrigatório para envio de e-mail.");
  const prefixo = "CURCIOL-" + randomUUID() + "-";
  const marcadores = botoes
    ? {
        botoes: prefixo + "0",
        link_confirmacao: prefixo + "1",
        link_cancelamento: prefixo + "2",
      }
    : undefined;
  const original = botoes
    ? normalizarVariaveis(corpo).replace(
        /<a\b[^>]*\bhref\s*=\s*(["'])\{\{(link_confirmacao|link_cancelamento)\}\}\1[^>]*>[\s\S]*?<\/a\s*>/giu,
        (_ancora, _aspas, chave) => "{{" + chave + "}}",
      )
    : corpo;
  const fragmento = DOMPurify.sanitize(
    substituir(original, variaveis, escapar, marcadores),
    {
      ...opcoesHtml,
      RETURN_DOM_FRAGMENT: true,
    },
  );
  const resultado = fragmento.ownerDocument.createElement("div");
  resultado.append(fragmento);
  if (botoes) inserirBotoesEmail(resultado, prefixo, botoes);
  if (!resultado.textContent?.trim() && !resultado.querySelector("img[src]"))
    throw erro("email_corpo", "Escreva a mensagem.");
  const html = resultado.innerHTML;
  const final =
    html +
    (assinatura ? "<br><br>" + DOMPurify.sanitize(assinatura, opcoesHtml) : "");
  const texto =
    DOMPurify.sanitize(
      final.replace(/<\/(?:p|div|tr|li)>|<br\s*\/?>/giu, "$&\n"),
      {
        ...opcoesHtml,
        RETURN_DOM_FRAGMENT: true,
      },
    ).textContent?.trim() ?? "";
  return { assunto: titulo, html: final, texto, corpo: html };
}

type MetadadosAnexo = { nomeOriginal: string; tamanho: number };
export function validarLimitesAnexos(anexos: readonly MetadadosAnexo[]) {
  let total = 0;
  for (const { nomeOriginal, tamanho } of anexos) {
    if (!tiposAnexo.test(nomeOriginal))
      throw erro("email_anexo_tipo", "Formato de anexo não aceito.");
    if (!Number.isSafeInteger(tamanho) || tamanho < 0 || tamanho > MAX_ARQUIVO)
      throw erro(
        "email_anexo_tamanho",
        "O anexo " + nomeOriginal + " passa de 10 MB.",
      );
    total += tamanho;
  }
  if (total > MAX_ENVIO)
    throw erro(
      "email_anexos_total",
      "Os anexos passam de 20 MB no total. Tire algum anexo.",
    );
}

function nomeSeguro(nome: string) {
  const base = nome.split(/[\\/]/u).at(-1) ?? "";
  return (
    [
      ...base
        .replace(/[^\p{L}\p{N}._ -]/gu, "_")
        .replace(/\.{2,}/gu, ".")
        .replace(/^[. ]+|[. ]+$/gu, ""),
    ]
      .slice(-120)
      .join("") || "anexo"
  );
}

type UploadEmail = { nome: string; bytes: Uint8Array };

export function salvarAnexoEmail(ctx: Contexto, entrada: UploadEmail) {
  validarLimitesAnexos([
    { nomeOriginal: entrada.nome, tamanho: entrada.bytes.byteLength },
  ]);
  return salvarArquivo(
    ctx,
    {
      ...entrada,
      nome: nomeSeguro(entrada.nome),
      permitidos: tiposAnexosPermitidos,
      maxBytes: MAX_ARQUIVO,
    },
    async (tx, arquivoId) => {
      await tx.insert(emailAnexo).values({
        escritorioId: BigInt(ctx.escritorioId),
        arquivoId,
        criadoPor: BigInt(ctx.usuario.id),
      });
    },
  );
}

export async function salvarAssinaturaEmail(
  ctx: Contexto,
  email: string,
  entrada: UploadEmail,
  modo: "padrao" | "avulsa" = "padrao",
  naGravacao?: (tx: Transacao) => Promise<void>,
) {
  if (modo === "padrao" && !ctx.usuario.isAdmin)
    throw new ErroNegocio(
      "email_assinatura_permissao",
      "Somente o administrador pode alterar a assinatura.",
      403,
    );
  const endereco = formatoEmail.safeParse(email.trim().toLowerCase());
  if (!endereco.success)
    throw erro("email_assinatura_remetente", "Informe o e-mail do remetente.");
  const ext = extname(entrada.nome).slice(1).toLowerCase();
  const zip = ext === "zip";
  if (
    !entrada.bytes.byteLength ||
    entrada.bytes.byteLength > (zip ? MAX_ZIP_ASSINATURA : maxAssinatura)
  )
    throw erro(
      "email_assinatura_tamanho",
      zip
        ? "O ZIP da assinatura passa de 5 MB ou está vazio."
        : "A assinatura passa de 2 MB ou está vazia.",
    );
  const imagem = tiposImagem.includes(ext);
  if (!imagem && !zip && !["html", "htm"].includes(ext))
    throw erro(
      "email_assinatura_tipo",
      "Use uma assinatura PNG, JPG, GIF, HTML ou ZIP do Outlook.",
    );

  const escritorioId = BigInt(ctx.escritorioId);
  const criadoPor = BigInt(ctx.usuario.id);
  const gravar = async (tx: Transacao, html: string, arquivoId?: string) => {
    if (naGravacao) await naGravacao(tx);
    const [assinatura] = await tx
      .insert(emailAssinatura)
      .values({
        escritorioId,
        emailRemetente: endereco.data,
        criadoPor,
      })
      .onConflictDoUpdate({
        target: [emailAssinatura.escritorioId, emailAssinatura.emailRemetente],
        set: { ...(modo === "padrao" ? { ativa: true } : {}), atualizadoEm: ctx.agora, atualizadoPor: criadoPor },
      })
      .returning({ id: emailAssinatura.id });
    const [versao] = await tx
      .insert(emailAssinaturaVersao)
      .values({
        escritorioId,
        assinaturaId: assinatura.id,
        arquivoId,
        nomeOriginal: nomeSeguro(entrada.nome),
        html,
        tipo: imagem ? "IMAGEM" : "HTML",
        padrao: modo === "padrao",
        criadoPor,
      })
      .returning();
    return versao;
  };
  if (imagem) {
    let versao: typeof emailAssinaturaVersao.$inferSelect | undefined;
    await salvarArquivo(
      ctx,
      {
        ...entrada,
        nome: nomeSeguro(entrada.nome),
        permitidos: tiposImagem,
        maxBytes: maxAssinatura,
      },
      async (tx, arquivoId) => {
        versao = await gravar(
          tx,
          '<img src="cid:' + cidAssinatura + '" alt="Assinatura">',
          arquivoId,
        );
      },
    );
    return versao!;
  }
  const arquivos = zip ? lerZipAssinatura(entrada.bytes) : undefined;
  const pagina =
    arquivos && [...arquivos.keys()].find((nome) => /\.html?$/iu.test(nome));
  if (zip && !pagina)
    throw erro(
      "email_assinatura_zip_html",
      "O ZIP da assinatura não tem um arquivo HTML.",
    );
  const bytesHtml = pagina ? arquivos!.get(pagina)! : entrada.bytes;
  if (bytesHtml.byteLength > maxAssinatura)
    throw erro(
      "email_assinatura_tamanho",
      "O HTML da assinatura passa de 2 MB.",
    );
  let bruto: string;
  try {
    bruto = new TextDecoder("utf-8", { fatal: true }).decode(bytesHtml);
  } catch {
    bruto = new TextDecoder("windows-1252").decode(bytesHtml);
  }
  const fragmento = DOMPurify.sanitize(bruto, {
    ...opcoesHtml,
    RETURN_DOM_FRAGMENT: true,
  });
  let totalImagens = 0;
  for (const img of fragmento.querySelectorAll("img")) {
    const fonte = img.getAttribute("src") ?? "";
    if (/^https?:\/\//iu.test(fonte)) continue;
    const dados = imagemEmDados.exec(fonte);
    let imagem: Buffer | undefined;
    if (dados) imagem = Buffer.from(dados[2], "base64");
    else if (pagina) {
      try {
        const relativo = decodeURIComponent(fonte.split(/[?#]/u, 1)[0]).replace(
          /\\/gu,
          "/",
        );
        if (!relativo.startsWith("/") && !relativo.includes(":"))
          imagem = arquivos!.get(
            posix.normalize(posix.join(posix.dirname(pagina), relativo)),
          );
      } catch {
        imagem = undefined;
      }
    }
    if (!imagem || imagem.length > maxAssinatura)
      throw erro(
        "email_assinatura_imagem",
        "A assinatura em HTML aponta para imagens que não vieram junto.",
      );
    const tipo = await fileTypeFromBuffer(imagem).catch(() => undefined);
    if (!tipo || !["image/png", "image/jpeg", "image/gif"].includes(tipo.mime))
      throw erro(
        "email_assinatura_imagem",
        "A assinatura contém uma imagem inválida.",
      );
    totalImagens += imagem.length;
    if (totalImagens > MAX_ARQUIVO)
      throw erro(
        "email_assinatura_imagens",
        "As imagens da assinatura passam de 10 MB.",
      );
    img.setAttribute(
      "src",
      "data:" + tipo.mime + ";base64," + imagem.toString("base64"),
    );
  }
  const conteudo = fragmento.ownerDocument.createElement("div");
  conteudo.append(fragmento);
  if (!conteudo.textContent?.trim() && !conteudo.querySelector("img[src]"))
    throw erro("email_assinatura_vazia", "A assinatura está vazia.");
  return ctx.db.transaction((tx) => gravar(tx, conteudo.innerHTML));
}

export async function salvarSmtpComAssinatura(
  ctx: Contexto,
  config: ConfiguracaoSmtp,
  assinatura?: UploadEmail,
) {
  const salvar = (tx: Transacao) => salvarConfiguracaoSmtp(tx, BigInt(ctx.escritorioId), config);
  if (assinatura) {
    await salvarAssinaturaEmail(ctx, config.emailRemetente, assinatura, "padrao", salvar);
  } else {
    await ctx.db.transaction(salvar);
  }
}

// PENDENCIA PEND-079: anexar imagens locais por CID, sem publicá-las na web.
function prepararImagensAssinatura(html: string, base: string) {
  const raiz = URL.parse(base);
  if (
    !raiz ||
    !["https:", "http:"].includes(raiz.protocol) ||
    raiz.username ||
    raiz.password
  )
    throw erro(
      "email_url_assinatura",
      "Informe uma URL válida no cadastro do escritório.",
    );
  const fragmento = DOMPurify.sanitize(html, {
    ...opcoesHtml,
    RETURN_DOM_FRAGMENT: true,
  });
  const imagens: { cid: string; mime: string; dados: string }[] = [];
  for (const img of fragmento.querySelectorAll("img[src]")) {
    const src = img.getAttribute("src")!;
    const partes = imagemEmDados.exec(src);
    if (partes) {
      const cid = cidAssinatura + "-" + imagens.length;
      imagens.push({
        cid,
        mime: "image/" + partes[1].toLowerCase(),
        dados: partes[2],
      });
      img.setAttribute("src", "cid:" + cid);
    } else if (/^assinaturas\/[a-f0-9]{40}\.(?:png|jpe?g|gif)$/iu.test(src)) {
      img.setAttribute(
        "src",
        new URL(src, raiz.href.replace(/\/?$/u, "/")).href,
      );
    }
  }
  const corpo = fragmento.ownerDocument.createElement("div");
  corpo.append(fragmento);
  return { html: corpo.innerHTML, imagens };
}

async function emailCadastrado(
  db: Banco | Transacao,
  escritorioId: bigint,
  destino: string,
) {
  const [principal, contato] = await Promise.all([
    db
      .select({ id: pessoa.id })
      .from(pessoa)
      .where(
        and(
          eq(pessoa.escritorioId, escritorioId),
          isNull(pessoa.excluidoEm),
          sql`lower(${pessoa.email}) = ${destino}`,
        ),
      )
      .limit(1),
    db
      .select({ id: pessoaContato.id })
      .from(pessoaContato)
      .where(
        and(
          eq(pessoaContato.escritorioId, escritorioId),
          sql`lower(${pessoaContato.email}) = ${destino}`,
        ),
      )
      .limit(1),
  ]);
  return Boolean(principal.length || contato.length);
}

async function lerAnexos(
  db: Banco | Transacao,
  escritorioId: bigint,
  ids: string[],
) {
  if (!ids.length) return [];
  const linhas = await db
    .select({
      id: arquivo.id,
      mime: arquivo.mime,
      tamanho: arquivo.tamanho,
      nomeOriginal: arquivo.nomeOriginal,
      criadoPor: emailAnexo.criadoPor,
    })
    .from(arquivo)
    .innerJoin(
      emailAnexo,
      and(
        eq(emailAnexo.escritorioId, escritorioId),
        eq(emailAnexo.arquivoId, arquivo.id),
      ),
    )
    .where(
      and(eq(arquivo.escritorioId, escritorioId), inArray(arquivo.id, ids)),
    );
  const porId = new Map(linhas.map((anexo) => [anexo.id, anexo]));
  const anexos = ids.map((id) => porId.get(id));
  if (anexos.some((anexo) => !anexo))
    throw new ErroNegocio(
      "email_anexo_nao_encontrado",
      "Arquivo do anexo não encontrado. Envie de novo.",
      404,
    );
  const validos = anexos.filter((anexo) => anexo !== undefined);
  validarLimitesAnexos(validos);
  return validos;
}

type ExtrasEmail = z.output<typeof extrasEmail>;
type TemplateEmail = typeof templateEscritorio.$inferSelect;

export function sanitizarTemplateEmail(html: string) {
  return DOMPurify.sanitize(
    normalizarVariaveis(html)
      .replace(/\{\{(?:usuario|senha)\}\}/giu, "{{link_primeiro_acesso}}")
      .replace(/<a\b[^>]*\bhref\s*=\s*(["'])\{\{(link_confirmacao|link_cancelamento)\}\}\1[^>]*>[\s\S]*?<\/a\s*>/giu,
        (_ancora, _aspas, chave) => "{{" + chave + "}}"),
    opcoesHtml,
  );
}

function anexosDoModelo(db: Banco | Transacao, escritorioId: bigint, templateId: bigint) {
  return db.select({ id: templateEscritorioAnexo.arquivoId }).from(templateEscritorioAnexo)
    .where(and(eq(templateEscritorioAnexo.escritorioId, escritorioId), eq(templateEscritorioAnexo.templateEscritorioId, templateId)))
    .orderBy(templateEscritorioAnexo.ordem, templateEscritorioAnexo.id);
}

export async function consultarExtrasTemplateEmail(ctx: Contexto, templateId: bigint) {
  const escritorioId = BigInt(ctx.escritorioId);
  const [modelo] = await ctx.db.select({
    id: templateEscritorio.id, assinatura: emailAssinaturaVersao.nomeOriginal,
    html: emailAssinaturaVersao.html, arquivoId: emailAssinaturaVersao.arquivoId,
  }).from(templateEscritorio).leftJoin(emailAssinaturaVersao, and(
    eq(emailAssinaturaVersao.escritorioId, escritorioId),
    eq(emailAssinaturaVersao.id, templateEscritorio.assinaturaVersaoId),
  )).where(and(
    eq(templateEscritorio.escritorioId, escritorioId), eq(templateEscritorio.id, templateId),
    eq(templateEscritorio.tipoTemplate, "EMAIL"), isNull(templateEscritorio.excluidoEm),
  ));
  if (!modelo) throw new ErroNegocio("email_template", "Template de e-mail não encontrado.", 404);
  const anexos = await anexosDoModelo(ctx.db, escritorioId, templateId);
  return {
    assinatura: modelo.assinatura,
    htmlAssinatura: modelo.html && modelo.assinatura
      ? (await renderizarAssinaturaPrevia(ctx, { html: modelo.html, arquivoId: modelo.arquivoId, nome: modelo.assinatura })).html
      : null,
    anexos: (await lerAnexos(ctx.db, escritorioId, anexos.map(({ id }) => id)))
      .map(({ id, nomeOriginal, tamanho }) => ({ id, nomeOriginal, tamanho })),
  };
}

export async function gravarExtrasTemplateEmail(
  tx: Transacao, modelo: TemplateEmail, origemEmail: boolean, extras?: ExtrasEmail, usuarioId?: bigint,
) {
  const { escritorioId, id } = modelo;
  if (modelo.tipoTemplate === "EMAIL" && !extras) return modelo;
  if (modelo.tipoTemplate !== "EMAIL" && !origemEmail) return modelo;
  const entrada = modelo.tipoTemplate === "EMAIL" ? extras : undefined;
  const modo = entrada?.assinaturaModo ?? "PADRAO";
  let versaoId = modelo.assinaturaVersaoId;
  if (modo === "OUTRA" && entrada?.assinaturaVersaoId) {
    const [versao] = await tx.select({ id: emailAssinaturaVersao.id }).from(emailAssinaturaVersao).where(and(
      eq(emailAssinaturaVersao.escritorioId, escritorioId),
      eq(emailAssinaturaVersao.id, BigInt(entrada.assinaturaVersaoId)),
      eq(emailAssinaturaVersao.padrao, false),
      usuarioId == null ? sql`false` : eq(emailAssinaturaVersao.criadoPor, usuarioId),
    ));
    if (!versao) throw new ErroNegocio("email_assinatura", "Arquivo da assinatura não encontrado.", 404);
    versaoId = versao.id;
  }
  if (modo === "OUTRA" && versaoId == null && modelo.assinaturaId == null)
    throw erro("email_assinatura", 'Escolha o arquivo da assinatura (opção "Outra").');
  const antigos = new Set((await anexosDoModelo(tx, escritorioId, id)).map(({ id }) => id));
  const novos = entrada?.novos ?? [];
  const manter = entrada ? [...antigos].filter((id) => !entrada.manter || entrada.manter.includes(id)) : [];
  const anexos = [...new Set([...manter, ...novos])];
  for (const anexo of await lerAnexos(tx, escritorioId, anexos)) {
    if (!antigos.has(anexo.id) && (usuarioId == null || anexo.criadoPor !== usuarioId))
      throw new ErroNegocio("email_anexo_nao_encontrado", "Arquivo do anexo não encontrado.", 404);
  }
  await tx.delete(templateEscritorioAnexo).where(and(
    eq(templateEscritorioAnexo.escritorioId, escritorioId), eq(templateEscritorioAnexo.templateEscritorioId, id),
  ));
  if (anexos.length) await tx.insert(templateEscritorioAnexo).values(anexos.map((arquivoId, ordem) => ({
    escritorioId, templateEscritorioId: id, arquivoId, ordem,
  })));
  const [resultado] = await tx.update(templateEscritorio).set({
    assinaturaModo: modo,
    assinaturaId: modo === "OUTRA" && versaoId == null ? modelo.assinaturaId : null,
    assinaturaVersaoId: modo === "OUTRA" ? versaoId : null,
    botaoConfirmarTexto: entrada?.botaoConfirmarTexto || null,
    botaoConfirmarCor: entrada?.botaoConfirmarCor ?? null,
    botaoCancelarTexto: entrada?.botaoCancelarTexto || null,
    botaoCancelarCor: entrada?.botaoCancelarCor ?? null,
  }).where(and(eq(templateEscritorio.escritorioId, escritorioId), eq(templateEscritorio.id, id))).returning();
  return resultado;
}

export async function preverTemplateEmail(
  ctx: Contexto,
  entrada: { titulo?: string | null; template?: string | null; categoria?: string | null; email?: ExtrasEmail },
  templateId?: bigint,
) {
  const modelo = templateId ? await consultarExtrasTemplateEmail(ctx, templateId) : null;
  const extras = entrada.email;
  const smtp = await carregarConfiguracaoSmtp(ctx.db, BigInt(ctx.escritorioId)).catch((falha: unknown) => {
    if (falha instanceof ErroNegocio && falha.codigo === "smtp_nao_configurado") return null;
    throw falha;
  });
  const modo = extras?.assinaturaModo ?? "PADRAO";
  const assinatura = smtp && modo === "PADRAO" ? await consultarAssinaturaSmtp(ctx, smtp.emailRemetente) : null;
  const texto = sanitizarTemplateEmail(entrada.template || "");
  const confirma = entrada.categoria === "CONFIRMACAO";
  const link = "https://previa.invalid/";
  const temBotoes = /\{\{(?:botoes|link_confirmacao|link_cancelamento)\}\}/u.test(texto);
  const pronto = montarEmail({
    assunto: entrada.titulo || "(sem assunto)", corpo: texto || "(sem mensagem)",
    assinatura: modo === "OUTRA" ? (modelo?.htmlAssinatura ?? undefined) : assinatura?.html,
    botoes: confirma ? {
      confirmar: { url: link + "confirmar", texto: extras?.botaoConfirmarTexto, cor: extras?.botaoConfirmarCor },
      cancelar: { url: link + "cancelar", texto: extras?.botaoCancelarTexto, cor: extras?.botaoCancelarCor },
    } : undefined,
  });
  const html = DOMPurify.sanitize(pronto.html, { ...opcoesHtml, RETURN_DOM_FRAGMENT: true });
  const documento = html.ownerDocument;
  const textoHtml = documento.createTreeWalker(html, 4);
  const nos: Node[] = [];
  for (let no = textoHtml.nextNode(); no; no = textoHtml.nextNode()) nos.push(no);
  for (const no of nos) {
    const partes = (no.textContent ?? "").split(/(\{\{[a-z_][a-z_0-9]*\}\})/giu);
    if (partes.length === 1) continue;
    const fragmento = documento.createDocumentFragment();
    partes.forEach((parte, indice) => {
      if (indice % 2 === 0) fragmento.append(parte);
      else {
        const destaque = documento.createElement("mark");
        destaque.textContent = parte;
        fragmento.append(destaque);
      }
    });
    no.parentNode?.replaceChild(fragmento, no);
  }
  const corpo = documento.createElement("div");
  corpo.append(html);
  for (const a of corpo.querySelectorAll("a")) a.setAttribute("href", "#");
  const avisos = [
    confirma && !temBotoes ? "Use {{botoes}} para que o cliente possa confirmar ou cancelar pelo e-mail." : "",
    modo === "PADRAO" && !assinatura ? "O escritório ainda não tem assinatura padrão." : "",
    modo === "OUTRA" && !modelo?.assinatura ? 'Escolha o arquivo da assinatura (opção "Outra").' : "",
  ].filter(Boolean);
  return { assunto: pronto.assunto, html: corpo.innerHTML, avisos, anexos: modelo?.anexos ?? [] };
}

type EntradaEmail = {
  agendamentoId: bigint;
  templateId?: bigint;
  destino?: string;
  usuarioId?: bigint;
  enviarEm?: Date;
  manual?: {
    assunto: string;
    corpo: string;
    usarAnexos?: string[];
    novosAnexos?: string[];
    assinatura?: "PADRAO" | "TEMPLATE" | "ARQUIVO" | "NENHUMA";
    assinaturaVersaoId?: bigint;
  };
};

async function dadosEmailAgendamento(
  tx: Banco | Transacao,
  escritorioId: bigint,
  agendamentoId: bigint,
  bloquear = false,
) {
    const consulta = tx
      .select({
        reserva: agendamento,
        cliente: pessoa,
        unidade: escritorio,
        agenda: agenda.nome,
        estado: estadoAgenda,
      })
      .from(agendamento)
      .innerJoin(
        pessoa,
        and(
          eq(pessoa.id, agendamento.clienteId),
          eq(pessoa.escritorioId, escritorioId),
          isNull(pessoa.excluidoEm),
        ),
      )
      .innerJoin(
        agenda,
        and(
          eq(agenda.id, agendamento.agendaId),
          eq(agenda.escritorioId, escritorioId),
          isNull(agenda.excluidoEm),
        ),
      )
      .innerJoin(
        estadoAgenda,
        and(
          eq(estadoAgenda.id, agendamento.estadoAgendaId),
          eq(estadoAgenda.escritorioId, escritorioId),
        ),
      )
      .innerJoin(
        escritorio,
        and(eq(escritorio.id, escritorioId), isNull(escritorio.excluidoEm)),
      )
      .where(
        and(
          eq(agendamento.escritorioId, escritorioId),
          eq(agendamento.id, agendamentoId),
          isNull(agendamento.excluidoEm),
        ),
      );
    const [dados] = await (bloquear ? consulta.for("share", { of: [agendamento, pessoa] }) : consulta);
    if (!dados)
      throw new ErroNegocio(
        "agendamento_nao_encontrado",
        "Agendamento não encontrado.",
        404,
      );
    return dados;
}

function categoriaEmail(estado: string) {
  if (estado === "agendado") return "CONFIRMACAO";
  if (estado === "confirmado") return "LEMBRETE";
  return null;
}

function modelosDoEstado(
  db: Banco | Transacao,
  escritorioId: bigint,
  categoria: "CONFIRMACAO" | "LEMBRETE",
  templateId?: bigint,
) {
  return db.select().from(templateEscritorio).where(and(
    eq(templateEscritorio.escritorioId, escritorioId),
    templateId === undefined ? undefined : eq(templateEscritorio.id, templateId),
    eq(templateEscritorio.tipoTemplate, "EMAIL"),
    ne(templateEscritorio.chave, "EMAIL_CREDENCIAIS"),
    eq(templateEscritorio.categoria, categoria),
    eq(templateEscritorio.habilitado, true),
    isNull(templateEscritorio.excluidoEm),
  )).orderBy(templateEscritorio.descricao, templateEscritorio.id);
}

export async function consultarEmailAgendamento(ctx: Contexto, agendamentoId: bigint) {
  const { db } = ctx;
  const escritorioId = BigInt(ctx.escritorioId);
  const dados = await dadosEmailAgendamento(db, escritorioId, agendamentoId);
  const categoria = categoriaEmail(dados.estado.codigo);
  const status = sql<string | null>`
    case when ${mensagemSaida.status} in ('falhou', 'bloqueado_ambiente') then coalesce((
      select ${emailEnvio.status} from ${emailEnvio}
      where ${emailEnvio.escritorioId} = ${escritorioId}
        and ${emailEnvio.mensagemSaidaId} = ${mensagemSaida.id}
      order by ${emailEnvio.criadoEm} desc, ${emailEnvio.id} desc limit 1
    ), ${mensagemSaida.status}) else ${mensagemSaida.status} end`;
  const [modelos, contatos, historico] = await Promise.all([
    categoria ? modelosDoEstado(db, escritorioId, categoria) : [],
    db.select({ email: pessoaContato.email, nome: pessoaContato.nome })
      .from(pessoaContato).where(and(
        eq(pessoaContato.escritorioId, escritorioId),
        eq(pessoaContato.pessoaId, dados.cliente.id),
      )).orderBy(desc(pessoaContato.principal), pessoaContato.id),
    db.select({
      id: mensagem.id, assunto: mensagem.titulo, destino: mensagem.destino,
      criadoEm: mensagem.criadoEm, status,
      erro: mensagemSaida.erro, tentativas: mensagemSaida.tentativas,
    }).from(mensagem)
      .leftJoin(mensagemSaida, and(
        eq(mensagemSaida.escritorioId, escritorioId),
        eq(mensagemSaida.origemId, mensagem.id),
        inArray(mensagemSaida.origemTipo, ["mensagem", "lembrete_email"]),
        eq(mensagemSaida.canal, "email"),
      )).where(and(
        eq(mensagem.escritorioId, escritorioId),
        eq(mensagem.agendamentoId, agendamentoId),
        eq(mensagem.tipoMensagem, "EMAIL"),
      )).orderBy(desc(mensagem.id)).limit(100),
  ]);
  const ids = historico.map(({ id }) => id);
  const anexos = ids.length ? await db.select({
    mensagemId: mensagemAnexo.mensagemId, id: arquivo.id,
    nome: arquivo.nomeOriginal, tamanho: arquivo.tamanho,
  }).from(mensagemAnexo).innerJoin(arquivo, and(
    eq(arquivo.id, mensagemAnexo.arquivoId), eq(arquivo.escritorioId, escritorioId),
  )).where(and(eq(mensagemAnexo.escritorioId, escritorioId), inArray(mensagemAnexo.mensagemId, ids))) : [];
  const porMensagem = new Map<bigint, typeof anexos>();
  for (const anexo of anexos) {
    const grupo = porMensagem.get(anexo.mensagemId) ?? [];
    grupo.push(anexo);
    porMensagem.set(anexo.mensagemId, grupo);
  }
  const emails = new Map<string, string>();
  for (const contato of [{ email: dados.cliente.email, nome: dados.cliente.nome }, ...contatos]) {
    const email = contato.email?.trim().toLowerCase();
    if (email && formatoEmail.safeParse(email).success && !emails.has(email))
      emails.set(email, contato.nome ?? email);
  }
  return {
    categoria,
    inicio: dados.reserva.dtInicial,
    aceitou: dados.cliente.aceitaReceberMensagensWhatsapp,
    teste: process.env.APP_ENV !== "producao",
    contatos: [...emails].map(([email, nome]) => ({ email, nome })),
    modelos: modelos.map(({ id, descricao, titulo, template, assinaturaModo }) => ({ id, nome: descricao, titulo, template, assinaturaModo })),
    historico: historico.map((item) => ({ ...item, anexos: porMensagem.get(item.id) ?? [] })),
  };
}

export async function baixarAnexoEmail(
  ctx: Contexto,
  agendamentoId: bigint,
  mensagemId: bigint,
  arquivoId: string,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  return abrirArquivo(ctx, arquivoId, async () => {
    const [anexo] = await ctx.db.select({ id: mensagemAnexo.arquivoId }).from(mensagemAnexo)
      .innerJoin(mensagem, and(eq(mensagem.id, mensagemAnexo.mensagemId), eq(mensagem.escritorioId, escritorioId)))
      .where(and(
        eq(mensagemAnexo.escritorioId, escritorioId),
        eq(mensagemAnexo.arquivoId, arquivoId),
        eq(mensagem.id, mensagemId),
        eq(mensagem.agendamentoId, agendamentoId),
        eq(mensagem.tipoMensagem, "EMAIL"),
      ));
    return Boolean(anexo);
  });
}

export async function consultarHistoricoEmail(ctx: Contexto, agendamentoId: bigint, mensagemId: bigint) {
  const escritorioId = BigInt(ctx.escritorioId);
  const { db } = ctx;
  const [registro] = await db.select({
    assunto: mensagem.titulo, html: mensagem.template, saidaId: mensagemSaida.id,
    assinatura: emailAssinaturaVersao.html, arquivoId: emailAssinaturaVersao.arquivoId,
    assinaturaNome: emailAssinaturaVersao.nomeOriginal,
  }).from(mensagem)
    .leftJoin(mensagemSaida, and(
      eq(mensagemSaida.escritorioId, escritorioId), eq(mensagemSaida.origemId, mensagem.id),
      inArray(mensagemSaida.origemTipo, ["mensagem", "lembrete_email"]), eq(mensagemSaida.canal, "email"),
    ))
    .leftJoin(emailAssinaturaVersao, and(eq(emailAssinaturaVersao.escritorioId, escritorioId),
      eq(emailAssinaturaVersao.id, mensagem.assinaturaId)))
    .where(and(
      eq(mensagem.escritorioId, escritorioId), eq(mensagem.agendamentoId, agendamentoId),
      eq(mensagem.id, mensagemId), eq(mensagem.tipoMensagem, "EMAIL"),
    ));
  if (!registro) throw new ErroNegocio("email_historico", "E-mail não encontrado.", 404);
  const assinatura = registro.assinatura && registro.assinaturaNome
    ? await renderizarAssinaturaPrevia(ctx, {
      html: registro.assinatura, arquivoId: registro.arquivoId, nome: registro.assinaturaNome,
    }) : null;
  const tentativas = registro.saidaId ? await db.select({
    tentativa: emailEnvio.tentativa, status: emailEnvio.status, erro: emailEnvio.erro, feitoEm: emailEnvio.criadoEm,
  }).from(emailEnvio).where(and(
    eq(emailEnvio.escritorioId, escritorioId), eq(emailEnvio.mensagemSaidaId, registro.saidaId),
  )).orderBy(emailEnvio.criadoEm, emailEnvio.id) : [];
  const html = sanitizarPrevia(registro.html ?? "");
  return { assunto: registro.assunto, html: html + (assinatura ? "<hr>" + assinatura.html : ""), tentativas };
}

export async function enfileirarEmailAgendamento(
  db: Banco,
  escritorioId: bigint,
  entrada: EntradaEmail,
  agora = new Date(),
) {
  const resultado = await prepararEmailAgendamento(db, escritorioId, entrada, agora, false);
  if (typeof resultado !== "bigint") throw new Error("O e-mail não foi colocado na fila.");
  return resultado;
}

export async function preverEmailAgendamento(ctx: Contexto, entrada: EntradaEmail) {
  return prepararEmailAgendamento(ctx.db, BigInt(ctx.escritorioId), entrada, ctx.agora, true);
}

async function prepararEmailAgendamento(
  db: Banco,
  escritorioId: bigint,
  entrada: EntradaEmail,
  agora: Date,
  previa: boolean,
) {
  return db.transaction(async (tx) => {
    const dados = await dadosEmailAgendamento(tx, escritorioId, entrada.agendamentoId, !previa);
    if (!previa && !dados.cliente.aceitaReceberMensagensWhatsapp)
      throw erro(
        "email_sem_autorizacao",
        "O cliente não autorizou receber mensagens.",
      );
    const smtp = await carregarConfiguracaoSmtp(tx, escritorioId);
    const categoria = categoriaEmail(dados.estado.codigo);
    if (!categoria)
      throw erro(
        "email_estado",
        "Só é possível enviar mensagem com o agendamento Agendado ou Confirmado.",
      );
    const [selecionado] = entrada.templateId === undefined ? [] :
      await modelosDoEstado(tx, escritorioId, categoria, entrada.templateId);
    if (!selecionado && (entrada.templateId !== undefined || !entrada.manual))
      throw new ErroNegocio(
        "email_template",
        "Template de e-mail não encontrado.",
        404,
      );
    const modelo = selecionado ?? {
      id: null, titulo: null, template: null, assinaturaModo: "PADRAO" as const,
      assinaturaId: null, assinaturaVersaoId: null, botaoConfirmarTexto: null,
      botaoConfirmarCor: null, botaoCancelarTexto: null, botaoCancelarCor: null,
    };
    const principal = dados.cliente.email?.trim().toLowerCase();
    const informado = entrada.destino?.trim().toLowerCase();
    const producao = process.env.APP_ENV === "producao";
    const destino = informado || (producao ? principal : undefined) || "";
    if (!previa && !formatoEmail.safeParse(destino).success)
      throw erro("email_destino", "Informe um endereço de e-mail válido.");
    if (!previa && producao && destino !== principal) {
      const [contato] = await tx
        .select({ id: pessoaContato.id })
        .from(pessoaContato)
        .where(
          and(
            eq(pessoaContato.escritorioId, escritorioId),
            eq(pessoaContato.pessoaId, dados.cliente.id),
            sql`lower(${pessoaContato.email}) = ${destino}`,
          ),
        );
      if (!contato)
        throw erro(
          "email_destino_cliente",
          "Escolha um contato deste cliente para receber a mensagem.",
        );
    }
    if (
      !previa && !producao &&
      (!podeEnviar(destino, "email") ||
        (await emailCadastrado(tx, escritorioId, destino)))
    )
      throw erro(
        "email_destino_teste",
        "Use um endereço autorizado para teste que não esteja cadastrado como contato.",
      );

    const manual = entrada.manual?.assinatura;
    const modoAssinatura = manual === "TEMPLATE" ? "OUTRA" : manual ?? modelo.assinaturaModo;
    const versaoEscolhida = modoAssinatura === "ARQUIVO" ? entrada.manual?.assinaturaVersaoId : modelo.assinaturaVersaoId;
    const [assinatura] =
      modoAssinatura === "NENHUMA" ||
      (modoAssinatura === "ARQUIVO" && (previa || versaoEscolhida == null)) ||
      (modoAssinatura === "OUTRA" && modelo.assinaturaId == null && versaoEscolhida == null)
        ? []
        : await tx
            .select({
              id: emailAssinaturaVersao.id,
              nome: emailAssinaturaVersao.nomeOriginal,
              html: emailAssinaturaVersao.html,
              tipo: emailAssinaturaVersao.tipo,
              arquivoId: emailAssinaturaVersao.arquivoId,
            })
            .from(emailAssinaturaVersao)
            .innerJoin(
              emailAssinatura,
              and(
                eq(emailAssinatura.escritorioId, escritorioId),
                eq(emailAssinatura.id, emailAssinaturaVersao.assinaturaId),
              ),
            )
            .where(
              and(
                eq(emailAssinaturaVersao.escritorioId, escritorioId),
                eq(emailAssinatura.emailRemetente, smtp.emailRemetente),
                modoAssinatura === "PADRAO" ? eq(emailAssinatura.ativa, true) : undefined,
                versaoEscolhida != null && modoAssinatura !== "PADRAO"
                  ? eq(emailAssinaturaVersao.id, versaoEscolhida)
                  : eq(emailAssinaturaVersao.padrao, true),
                modoAssinatura === "OUTRA" && modelo.assinaturaId != null && versaoEscolhida == null
                  ? eq(emailAssinatura.id, modelo.assinaturaId) : undefined,
                modoAssinatura === "ARQUIVO" && entrada.usuarioId != null
                  ? eq(emailAssinaturaVersao.criadoPor, entrada.usuarioId) : undefined,
              ),
            )
            .orderBy(desc(emailAssinaturaVersao.id))
            .limit(1);
    if (!previa && modoAssinatura === "ARQUIVO" && (!assinatura || entrada.usuarioId == null))
      throw erro("email_assinatura_avulsa", "Escolha um arquivo para a assinatura deste envio.");
    const { unidade, reserva } = dados;
    if (
      entrada.enviarEm &&
      (categoria !== "LEMBRETE" ||
        entrada.usuarioId == null ||
        !Number.isFinite(entrada.enviarEm.getTime()) ||
        entrada.enviarEm <= agora ||
        entrada.enviarEm >= reserva.dtInicial)
    )
      throw erro(
        "email_lembrete_horario",
        "Agende o lembrete antes do horário da consulta.",
      );
    if (!previa && assinatura && !unidade.urlSistema)
      throw erro(
        "email_url_assinatura",
        "Informe a URL do sistema no cadastro do escritório (Configurações) para enviar a assinatura.",
      );
    const assinaturaPronta = assinatura && !previa
      ? prepararImagensAssinatura(assinatura.html, unidade.urlSistema!)
      : undefined;
    const corpo = entrada.manual?.corpo ?? modelo.template ?? "";
    const marcacoes = normalizarVariaveis(corpo);
    const link = async (acao: "confirmar" | "cancelar") => {
      if (
        categoria !== "CONFIRMACAO" ||
        (!marcacoes.includes("{{botoes}}") &&
          !marcacoes.includes(
            acao === "confirmar"
              ? "{{link_confirmacao}}"
              : "{{link_cancelamento}}",
          ))
      )
        return "";
      if (previa) return "https://previa.invalid/" + acao;
      const { emitirLinkAgendamento } =
        await import("../agenda/link-agendamento.service.ts");
      const token = await emitirLinkAgendamento(
        tx,
        escritorioId,
        reserva.id,
        acao,
        agora,
      );
      const base = URL.parse(unidade.urlSistema ?? process.env.APP_URL ?? "");
      if (
        !base ||
        !["https:", "http:"].includes(base.protocol) ||
        base.username ||
        base.password
      )
        throw erro(
          "email_url",
          "Informe a URL do sistema no cadastro do escritório.",
        );
      return new URL("/agendamento/" + acao + "/" + token, base).href;
    };
    const [profissional] = await tx
      .select({ nome: pessoa.nome })
      .from(agenda)
      .innerJoin(
        pessoa,
        and(
          eq(pessoa.id, agenda.profissionalId),
          eq(pessoa.escritorioId, escritorioId),
        ),
      )
      .where(
        and(
          eq(agenda.escritorioId, escritorioId),
          eq(agenda.id, reserva.agendaId),
        ),
      );
    const data = dataConsulta.format(reserva.dtInicial).replace(", ", " ");
    const confirmar = await link("confirmar");
    const cancelar = await link("cancelar");
    const pronto = montarEmail({
      assunto: entrada.manual?.assunto ?? modelo.titulo ?? "",
      corpo,
      assinatura: previa && assinatura
        ? (await renderizarAssinaturaPrevia({ db, escritorioId }, assinatura)).html
        : assinaturaPronta?.html,
      botoes:
        categoria === "CONFIRMACAO"
          ? {
              confirmar: confirmar
                ? {
                    url: confirmar,
                    texto: modelo.botaoConfirmarTexto,
                    cor: modelo.botaoConfirmarCor,
                  }
                : undefined,
              cancelar: cancelar
                ? {
                    url: cancelar,
                    texto: modelo.botaoCancelarTexto,
                    cor: modelo.botaoCancelarCor,
                  }
                : undefined,
            }
          : undefined,
      variaveis: {
        cliente: dados.cliente.nome,
        data_inicial: data,
        data_consulta: data,
        agenda_nome: dados.agenda,
        profissional: profissional?.nome,
        estado: dados.estado.nome,
        id: String(reserva.id),
        observacao: reserva.observacao,
        escritorio: unidade.nome,
        endereco_escritorio: [unidade.endereco, unidade.numero, unidade.bairro]
          .filter(Boolean)
          .join(", "),
        telefone_escritorio: unidade.telefone,
        email_escritorio: unidade.email,
        link_confirmacao: confirmar,
        link_cancelamento: cancelar,
      },
    });
    const anexosPadrao = modelo.id == null ? [] : await anexosDoModelo(tx, escritorioId, modelo.id);
    const ids = [
      ...new Set([
        ...anexosPadrao
          .filter(
            ({ id }) =>
              !entrada.manual?.usarAnexos ||
              entrada.manual.usarAnexos.includes(id),
          )
          .map(({ id }) => id),
        ...(entrada.manual?.novosAnexos ?? []),
      ]),
    ];
    const anexos = await lerAnexos(tx, escritorioId, ids);
    for (const anexo of anexos) {
      if (
        !anexosPadrao.some(({ id }) => id === anexo.id) &&
        (entrada.usuarioId == null || anexo.criadoPor !== entrada.usuarioId)
      )
        throw new ErroNegocio(
          "email_anexo_nao_encontrado",
          "Arquivo do anexo não encontrado. Envie de novo.",
          404,
        );
      if (previa) continue;
      const leitura = await abrirArquivo(
        { db, escritorioId },
        anexo.id,
        async () => true,
      );
      await leitura.body?.cancel();
    }
    if (previa) return {
      assunto: pronto.assunto, html: sanitizarPrevia(pronto.html),
      anexos: anexos.map(({ id, nomeOriginal, tamanho }) => ({ id, nomeOriginal, tamanho })),
    };
    const [registro] = await tx
      .insert(mensagem)
      .values({
        escritorioId,
        agendamentoId: reserva.id,
        templateEscritorioId: modelo.id,
        usuarioId: entrada.usuarioId,
        tipoMensagem: "EMAIL",
        destino,
        titulo: pronto.assunto,
        template: pronto.corpo,
        assinaturaId: assinatura?.id,
      })
      .returning({ id: mensagem.id });
    if (ids.length)
      await tx.insert(mensagemAnexo).values(
        ids.map((arquivoId) => ({
          escritorioId,
          mensagemId: registro.id,
          arquivoId,
        })),
      );
    const [lembrete] = entrada.enviarEm
      ? await tx
          .insert(mensagemAgendada)
          .values({
            escritorioId,
            agendamentoId: reserva.id,
            templateEscritorioId: modelo.id,
            mensagemId: registro.id,
            usuarioId: entrada.usuarioId,
            tipoMensagem: "EMAIL",
            destino,
            titulo: pronto.assunto,
            texto: pronto.corpo,
            enviarEm: entrada.enviarEm,
            assinaturaId: assinatura?.id,
          })
          .returning({ id: mensagemAgendada.id })
      : [];
    if (lembrete && ids.length)
      await tx.insert(mensagemAgendadaAnexo).values(
        ids.map((arquivoId) => ({
          escritorioId,
          mensagemAgendadaId: lembrete.id,
          arquivoId,
        })),
      );
    return enfileirarMensagem(tx, {
      escritorioId,
      canal: "email",
      destino,
      protegerPayload: true,
      enviarEm: entrada.enviarEm,
      origem: {
        tipo: lembrete ? "lembrete_email" : "mensagem",
        id: registro.id,
      },
      payload: {
        assunto: pronto.assunto,
        texto: pronto.texto,
        html: pronto.html,
        anexos: ids,
        clienteId: String(reserva.clienteId),
        agendamentoId: String(reserva.id),
        remetente: smtp.emailRemetente,
        imagensAssinatura: assinaturaPronta?.imagens,
        lembreteId: lembrete ? String(lembrete.id) : undefined,
        imagemAssinatura:
          assinatura?.tipo === "IMAGEM"
            ? (assinatura.arquivoId ?? undefined)
            : undefined,
      },
    });
  });
}

const payloadEmail = z.object({
  assunto: z.string().min(1),
  texto: z.string(),
  html: z.string().optional(),
  anexos: z.array(z.uuid()).default([]),
  clienteId: z.string().regex(/^\d+$/u).optional(),
  agendamentoId: z.string().regex(/^\d+$/u).optional(),
  lembreteId: z.string().regex(/^\d+$/u).optional(),
  imagemAssinatura: z.uuid().optional(),
  remetente: z.email().optional(),
  imagensAssinatura: z
    .array(
      z.object({
        cid: z.string().regex(/^assinatura-curciol-\d+$/u),
        mime: z.enum(["image/png", "image/jpeg", "image/gif"]),
        dados: z
          .string()
          .max(Math.ceil(maxAssinatura / 3) * 4)
          .regex(/^[\da-z+/]+={0,2}$/iu),
      }),
    )
    .default([]),
});

export async function enfileirarTesteSmtp(
  ctx: Contexto,
  destinatario?: string,
) {
  if (!ctx.usuario.isAdmin)
    throw new ErroNegocio(
      "smtp_permissao",
      "Somente o administrador pode testar o SMTP.",
      403,
    );
  const escritorioId = BigInt(ctx.escritorioId);
  const configuracao = await carregarConfiguracaoSmtp(ctx.db, escritorioId);
  const destino = formatoEmail.safeParse(
    destinatario?.trim().toLowerCase() || configuracao.emailRemetente,
  );
  if (
    !destino.success ||
    !podeEnviar(destino.data, "email") ||
    (process.env.APP_ENV !== "producao" &&
      (await emailCadastrado(ctx.db, escritorioId, destino.data)))
  )
    throw erro(
      "email_destino_teste",
      "Informe um destino de teste autorizado.",
    );
  return ctx.db.transaction((tx) =>
    enfileirarMensagem(tx, {
      escritorioId,
      canal: "email",
      destino: destino.data,
      protegerPayload: true,
      origem: { tipo: "teste_smtp", id: ctx.usuario.id },
      payload: { assunto: "Teste", texto: "Teste" },
    }),
  );
}

export function criarAdaptadorEmail(
  db: Banco,
  smtp: Smtp = new SmtpNodemailer(),
): AdaptadorSaida {
  return async ({
    escritorioId,
    destino,
    payload,
    idempotencyKey,
    agora = new Date(),
  }) => {
    let config: ConfiguracaoSmtp;
    try {
      config = await carregarConfiguracaoSmtp(db, escritorioId);
    } catch {
      throw new EmailRejeitado("Configure o e-mail do escritório");
    }
    const entrada = payloadEmail.safeParse(payload);
    if (!entrada.success || !formatoEmail.safeParse(destino).success)
      throw new EmailRejeitado("Mensagem de e-mail inválida.");
    if (
      process.env.APP_ENV !== "producao" &&
      (await emailCadastrado(db, escritorioId, destino.toLowerCase()))
    )
      throw new EmailRejeitado("O e-mail informado pertence a um cadastro.");
    const {
      clienteId,
      agendamentoId,
      lembreteId,
      remetente,
      imagensAssinatura,
      imagemAssinatura,
      anexos: ids,
      ...conteudo
    } = entrada.data;
    if (remetente && remetente !== config.emailRemetente)
      throw new EmailRejeitado(
        "O remetente do escritório mudou enquanto a mensagem aguardava o envio.",
      );
    if (agendamentoId && clienteId) {
      const [reserva] = await db
        .select({
          clienteId: agendamento.clienteId,
          data: agendamento.dtInicial,
          estado: estadoAgenda.codigo,
        })
        .from(agendamento)
        .innerJoin(
          estadoAgenda,
          and(
            eq(estadoAgenda.id, agendamento.estadoAgendaId),
            eq(estadoAgenda.escritorioId, escritorioId),
          ),
        )
        .where(
          and(
            eq(agendamento.escritorioId, escritorioId),
            eq(agendamento.id, BigInt(agendamentoId)),
            isNull(agendamento.excluidoEm),
          ),
        );
      if (!reserva || String(reserva.clienteId) !== clienteId)
        throw new EmailRejeitado(
          "O agendamento mudou após a preparação do envio.",
        );
      if (
        lembreteId &&
        (reserva.estado !== "confirmado" || reserva.data <= agora)
      )
        throw new EmailRejeitado(
          "O agendamento não está mais confirmado ou o horário já passou.",
        );
    }
    if (lembreteId) {
      const [ativo] = await db
        .select({ id: mensagemAgendada.id })
        .from(mensagemAgendada)
        .innerJoin(
          usuarioEscritorio,
          and(
            eq(usuarioEscritorio.escritorioId, escritorioId),
            eq(usuarioEscritorio.usuarioId, mensagemAgendada.usuarioId),
          ),
        )
        .innerJoin(
          usuario,
          and(
            eq(usuario.id, usuarioEscritorio.usuarioId),
            eq(usuario.ativo, true),
          ),
        )
        .where(
          and(
            eq(mensagemAgendada.escritorioId, escritorioId),
            eq(mensagemAgendada.id, BigInt(lembreteId)),
            eq(mensagemAgendada.tipoMensagem, "EMAIL"),
            eq(mensagemAgendada.situacao, "PENDENTE"),
          ),
        );
      if (!ativo)
        throw new EmailRejeitado(
          "O lembrete ou o usuário que o agendou está indisponível.",
        );
    }
    if (clienteId) {
      const [cliente] = await db
        .select({
          aceita: pessoa.aceitaReceberMensagensWhatsapp,
          email: pessoa.email,
        })
        .from(pessoa)
        .where(
          and(
            eq(pessoa.escritorioId, escritorioId),
            eq(pessoa.id, BigInt(clienteId)),
            isNull(pessoa.excluidoEm),
          ),
        );
      if (!cliente?.aceita)
        throw new EmailRejeitado("O envio perdeu a autorização do cliente.");
      if (
        process.env.APP_ENV === "producao" &&
        cliente.email?.trim().toLowerCase() !== destino
      ) {
        const [contato] = await db
          .select({ id: pessoaContato.id })
          .from(pessoaContato)
          .where(
            and(
              eq(pessoaContato.escritorioId, escritorioId),
              eq(pessoaContato.pessoaId, BigInt(clienteId)),
              sql`lower(${pessoaContato.email}) = ${destino}`,
            ),
          );
        if (!contato)
          throw new EmailRejeitado("O destino não pertence mais ao cliente.");
      }
    }
    const anexos: NonNullable<MensagemSmtp["anexos"]> = [];
    for (const anexo of await lerAnexos(db, escritorioId, ids)) {
      const resposta = await abrirArquivo(
        { db, escritorioId },
        anexo.id,
        async () => true,
      );
      const content = Buffer.from(await resposta.arrayBuffer());
      if (content.length !== anexo.tamanho)
        throw new EmailRejeitado(
          "O arquivo do anexo mudou depois do envio para a fila.",
        );
      anexos.push({
        filename: nomeSeguro(anexo.nomeOriginal),
        content,
        contentType: anexo.mime,
      });
    }
    if (imagemAssinatura) {
      const imagens = ["image/jpeg", "image/png", "image/gif"];
      const resposta = await abrirArquivo(
        { db, escritorioId },
        imagemAssinatura,
        async ({ mime, tamanho }) =>
          imagens.includes(mime) && tamanho <= maxAssinatura,
      );
      const content = Buffer.from(await resposta.arrayBuffer());
      if (content.length > maxAssinatura)
        throw new EmailRejeitado("A imagem da assinatura passa de 2 MB.");
      anexos.push({
        filename: "assinatura",
        content,
        contentType: resposta.headers.get("content-type")!,
        cid: cidAssinatura,
      });
    }
    let totalImagens = 0;
    for (const { cid, mime, dados } of imagensAssinatura) {
      const content = Buffer.from(dados, "base64");
      totalImagens += content.length;
      if (totalImagens > MAX_ARQUIVO)
        throw new EmailRejeitado("As imagens da assinatura passam de 10 MB.");
      anexos.push({ cid, filename: cid, content, contentType: mime });
    }
    await smtp.enviar(config, {
      ...conteudo,
      anexos,
      destino,
      chave: idempotencyKey,
    });
  };
}
