import { createHash, randomUUID } from "node:crypto";
import { mkdir, open, realpath, unlink } from "node:fs/promises";
import { extname, isAbsolute, relative, resolve, sep, win32 } from "node:path";
import { Readable } from "node:stream";
import {
  arquivo,
  contratoDocumento,
  documento,
  modeloDocumentoMisto,
  modeloDocumentoPf,
  modeloDocumentoPfrep,
  modeloDocumentoPj,
} from "@curciol/db/schema";
import { formatarBR } from "@curciol/shared/datas";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, eq, notExists, or } from "drizzle-orm";
import { fileTypeFromBuffer } from "file-type";
import type { Contexto } from "../contexto";
import { tipoOfficeLegado } from "./tipo-legado.ts";

export { MAX_ARQUIVO, MAX_ENVIO } from "./limites.ts";

export const TIPOS_DOCUMENTO = [
  "pdf",
  "docx",
  "doc",
  "xlsx",
  "xls",
  "jpg",
  "jpeg",
  "png",
  "txt",
  "odt",
] as const;

type Entrada = {
  nome: string;
  bytes: Uint8Array;
  permitidos: readonly string[];
  maxBytes: number;
};
type RegistroArquivo = typeof arquivo.$inferSelect;
type Transacao = Parameters<Parameters<Contexto["db"]["transaction"]>[0]>[0];

function arquivoNaoEncontrado(): ErroNegocio {
  return new ErroNegocio(
    "arquivo_nao_encontrado",
    "Arquivo não encontrado",
    404,
  );
}

function extensaoNormalizada(extensao: string) {
  const ext = extensao.toLowerCase();
  return ext === "jpeg" ? "jpg" : ext;
}

export async function detectarFormato(
  bytes: Uint8Array,
): Promise<{ ext: string; mime: string } | undefined> {
  try {
    const tipo = await fileTypeFromBuffer(bytes).catch(() => undefined);
    if (tipo?.ext === "cfb") {
      const ext = tipoOfficeLegado(bytes);
      if (ext === "doc") return { ext, mime: "application/msword" };
      if (ext === "xls") return { ext, mime: "application/vnd.ms-excel" };
      return;
    }
    if (tipo) return tipo;

    const texto = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    for (const caractere of texto) {
      const codigo = caractere.charCodeAt(0);
      if (
        (codigo < 32 && codigo !== 9 && codigo !== 10 && codigo !== 13) ||
        codigo === 127
      )
        return;
    }
    return { ext: "txt", mime: "text/plain; charset=utf-8" };
  } catch {
    return undefined;
  }
}

function pastaConfigurada() {
  return resolve(process.env.FILES_DIR || "./files");
}

function exigirForaDaAreaPublica(caminho: string) {
  const subpasta = relative(resolve("public"), caminho);
  if (
    !isAbsolute(subpasta) &&
    subpasta !== ".." &&
    !subpasta.startsWith(".." + sep)
  ) {
    throw new Error("FILES_DIR precisa ficar fora da área pública.");
  }
}

async function pastaRaiz(criar: boolean) {
  const configurada = pastaConfigurada();
  exigirForaDaAreaPublica(configurada);
  if (criar) await mkdir(configurada, { recursive: true });
  const raiz = await realpath(configurada);
  exigirForaDaAreaPublica(raiz);
  return raiz;
}

async function criarPastas(raiz: string, partes: string[]) {
  let pasta = raiz;
  for (const segmento of partes) {
    const atual = resolve(pasta, segmento);
    await mkdir(atual, { recursive: true });
    if ((await realpath(atual)) !== atual)
      throw new Error("Diretório de arquivo inválido.");
    pasta = atual;
  }
  return pasta;
}

async function prepararArquivo(
  ctx: Contexto,
  { nome, bytes, permitidos, maxBytes }: Entrada,
) {
  if (bytes.byteLength === 0 || bytes.byteLength > maxBytes) {
    throw new ErroNegocio(
      "tamanho_arquivo",
      "O tamanho do arquivo está fora do limite",
      422,
    );
  }
  const original = nome.trim();
  if (
    !original ||
    original.length > 255 ||
    win32.basename(original) !== original ||
    /^[.]{1,2}$/.test(original) ||
    [...original].some(
      (caractere) => caractere.charCodeAt(0) < 32 || caractere === ":",
    )
  ) {
    throw new ErroNegocio("nome_arquivo", "Nome de arquivo inválido", 422);
  }
  const ext = extensaoNormalizada(extname(original).slice(1));
  const tipo = await detectarFormato(bytes);
  if (
    !tipo ||
    tipo.ext !== ext ||
    !permitidos.some((permitido) => extensaoNormalizada(permitido) === ext)
  ) {
    throw new ErroNegocio("tipo_arquivo", "Tipo de arquivo não permitido", 422);
  }

  const id = randomUUID();
  const escritorioId = BigInt(ctx.escritorioId);
  const [, mes, ano] = formatarBR(ctx.agora).split("/");
  const partes = [escritorioId.toString(), ano, mes];
  const raiz = await pastaRaiz(true);
  const destino = resolve(await criarPastas(raiz, partes), id);
  const gravacao = await open(destino, "wx", 0o600);
  try {
    try {
      await gravacao.writeFile(bytes);
    } finally {
      await gravacao.close();
    }
    const registro = {
      id,
      escritorioId,
      nomeOriginal: original,
      mime: tipo.mime,
      tamanho: bytes.byteLength,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      caminho: [...partes, id].join("/"),
      criadoPor: BigInt(ctx.usuario.id),
      criadoEm: ctx.agora,
    };
    return { registro, destino };
  } catch (erro) {
    await unlink(destino).catch(() => undefined);
    throw erro;
  }
}

export async function salvarArquivo(
  ctx: Contexto,
  entrada: Entrada,
  vincular?: (tx: Transacao, id: string) => Promise<void>,
): Promise<{ id: string }> {
  const { registro, destino } = await prepararArquivo(ctx, entrada);
  try {
    if (vincular) {
      await ctx.db.transaction(async (tx) => {
        await tx.insert(arquivo).values(registro);
        await vincular(tx, registro.id);
      });
    } else {
      await ctx.db.insert(arquivo).values(registro);
    }
  } catch (erro) {
    await unlink(destino).catch(() => undefined);
    throw erro;
  }
  return { id: registro.id };
}

export async function salvarArquivosVinculados<T>(
  ctx: Contexto,
  entradas: readonly Entrada[],
  vincular: (tx: Transacao, ids: string[]) => Promise<T>,
): Promise<T> {
  const arquivos: Awaited<ReturnType<typeof prepararArquivo>>[] = [];
  try {
    for (const entrada of entradas)
      arquivos.push(await prepararArquivo(ctx, entrada));
    return await ctx.db.transaction(async (tx) => {
      if (arquivos.length)
        await tx
          .insert(arquivo)
          .values(arquivos.map(({ registro }) => registro));
      return vincular(
        tx,
        arquivos.map(({ registro }) => registro.id),
      );
    });
  } catch (erro) {
    await Promise.allSettled(arquivos.map(({ destino }) => unlink(destino)));
    throw erro;
  }
}

function nomeDoAnexo(nome: string): string {
  const base = win32.basename(nome).replace(/["\\]/g, "_");
  const ascii = [...base]
    .map((caractere) => {
      const codigo = caractere.charCodeAt(0);
      return codigo >= 32 && codigo <= 126 ? caractere : "_";
    })
    .join("");
  const utf8 = encodeURIComponent(base).replace(
    /['()*]/g,
    (caractere) => "%" + caractere.charCodeAt(0).toString(16),
  );
  return 'attachment; filename="' + ascii + "\"; filename*=UTF-8''" + utf8;
}

export async function podeBaixarArquivoGenerico(
  ctx: Contexto,
  registro: RegistroArquivo,
) {
  if (registro.escritorioId !== BigInt(ctx.escritorioId)) return false;
  if (!ctx.usuario.isAdmin && registro.criadoPor !== BigInt(ctx.usuario.id))
    return false;
  const db = ctx.db;
  const gerados = [contratoDocumento, documento].map((tabela) =>
    notExists(
      db
        .select({ id: tabela.id })
        .from(tabela)
        .where(
          and(
            eq(tabela.escritorioId, registro.escritorioId),
            or(
              eq(tabela.arquivoDocxId, registro.id),
              eq(tabela.arquivoPdfId, registro.id),
            ),
          ),
        ),
    ),
  );
  const modelos = [
    modeloDocumentoPf,
    modeloDocumentoPj,
    modeloDocumentoPfrep,
    modeloDocumentoMisto,
  ].map((tabela) =>
    notExists(
      db
        .select({ id: tabela.id })
        .from(tabela)
        .where(
          and(
            eq(tabela.escritorioId, registro.escritorioId),
            eq(tabela.arquivoDocxId, registro.id),
          ),
        ),
    ),
  );
  const [item] = await db
    .select({ id: arquivo.id })
    .from(arquivo)
    .where(
      and(
        eq(arquivo.escritorioId, registro.escritorioId),
        eq(arquivo.id, registro.id),
        ...gerados,
        ...modelos,
      ),
    );
  return Boolean(item);
}

export async function abrirArquivo(
  ctx: { db: Contexto["db"]; escritorioId: number | bigint },
  id: string,
  autorizar: (registro: RegistroArquivo) => Promise<boolean>,
): Promise<Response> {
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id))
    throw arquivoNaoEncontrado();
  const escritorioId = BigInt(ctx.escritorioId);
  const [registro] = await ctx.db
    .select()
    .from(arquivo)
    .where(and(eq(arquivo.id, id), eq(arquivo.escritorioId, escritorioId)))
    .limit(1);
  if (!registro || !(await autorizar(registro))) throw arquivoNaoEncontrado();

  const partes = registro.caminho.split("/");
  const [escritorio, ano, mes, arquivoId] = partes;
  if (
    partes.length !== 4 ||
    escritorio !== escritorioId.toString() ||
    !/^\d{4}$/.test(ano) ||
    !/^(0[1-9]|1[0-2])$/.test(mes) ||
    arquivoId !== registro.id
  )
    throw arquivoNaoEncontrado();

  const caminho = await (async () => {
    try {
      const raiz = await pastaRaiz(false);
      const esperado = resolve(raiz, ...partes);
      if ((await realpath(esperado)) === esperado) return esperado;
    } catch {
      return undefined;
    }
  })();
  if (!caminho) throw arquivoNaoEncontrado();

  const leitura = await open(caminho, "r").catch(() => {
    throw arquivoNaoEncontrado();
  });
  try {
    if (!(await leitura.stat()).isFile()) throw arquivoNaoEncontrado();
    const headers = {
      "Content-Disposition": nomeDoAnexo(registro.nomeOriginal),
      "Content-Type": registro.mime,
      "X-Content-Type-Options": "nosniff",
    };
    return new Response(
      Readable.toWeb(leitura.createReadStream()) as ReadableStream<Uint8Array>,
      { headers },
    );
  } catch (erro) {
    await leitura.close();
    throw erro;
  }
}
