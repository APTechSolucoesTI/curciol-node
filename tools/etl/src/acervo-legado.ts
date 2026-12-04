import { createHash, randomUUID } from "node:crypto";
import { link, mkdir, open, readdir, realpath, stat, unlink } from "node:fs/promises";
import {
  basename,
  dirname,
  extname,
  isAbsolute,
  relative,
  resolve,
  sep,
} from "node:path";
import { fileURLToPath } from "node:url";
import {
  detectarFormato,
  MAX_ARQUIVO,
  TIPOS_DOCUMENTO,
} from "@curciol/core/arquivos";
import { ErroEtl } from "./erro.ts";

type Acervo = { legado: string; destino: string };
type Entrada = {
  escritorio: string;
  caminho: string;
  nomeOriginal?: string | null;
  destino?: "docx" | "pdf" | "imagem";
};

const formatos = new Set<string>([...TIPOS_DOCUMENTO, "gif", "csv", "zip"]);
const imagens = new Set(["jpg", "png", "gif"]);
const raizProjeto = fileURLToPath(new URL("../../../", import.meta.url));
const extNormalizada = (nome: string) =>
  extname(nome)
    .slice(1)
    .toLowerCase()
    .replace(/^jpeg$/, "jpg");

function estaDentro(raiz: string, caminho: string) {
  const local = relative(raiz, caminho);
  return !isAbsolute(local) && local !== ".." && !local.startsWith(".." + sep);
}

function ausente(erro: unknown) {
  return ["ENOENT", "ENOTDIR"].includes(
    (erro as NodeJS.ErrnoException).code ?? "",
  );
}

async function criarPastaPrivada(
  caminho: string,
  legado: string,
): Promise<string> {
  const pasta = resolve(caminho);
  if (estaDentro(legado, pasta))
    throw new ErroEtl(
      "O acervo legado e o destino precisam ocupar diretórios independentes.",
    );
  try {
    const canonico = await realpath(pasta);
    if (canonico !== pasta || !(await stat(canonico)).isDirectory())
      throw new ErroEtl(
        "O destino de arquivos precisa apontar para um diretório regular.",
      );
    return canonico;
  } catch (erro) {
    if (!ausente(erro)) throw erro;
    await criarPastaPrivada(dirname(pasta), legado);
    await mkdir(pasta).catch((falha: NodeJS.ErrnoException) => {
      if (falha.code !== "EEXIST") throw falha;
    });
    if ((await realpath(pasta)) !== pasta)
      throw new ErroEtl("O diretório dos arquivos foi redirecionado.");
    return pasta;
  }
}

export async function abrirAcervo(
  legado: string,
  destino: string,
): Promise<Acervo> {
  const origem = await realpath(legado).catch((erro: unknown) => {
    if (!ausente(erro)) throw erro;
    throw new ErroEtl("LEGADO_FILES_DIR precisa apontar para o acervo local.");
  });
  if (!(await stat(origem)).isDirectory())
    throw new ErroEtl("LEGADO_FILES_DIR precisa apontar para um diretório.");
  const raizDestino = resolve(destino);
  if (estaDentro(raizDestino, origem))
    throw new ErroEtl(
      "O acervo legado e o destino precisam ocupar diretórios independentes.",
    );
  if (
    ["public", "apps/web/public"].some((pasta) =>
      estaDentro(resolve(raizProjeto, pasta), raizDestino),
    )
  )
    throw new ErroEtl("FILES_DIR precisa ficar fora da área pública.");
  return {
    legado: origem,
    destino: await criarPastaPrivada(raizDestino, origem),
  };
}

function caminhoRelativo(referencia: string) {
  const partes = referencia.trim().replaceAll("\\", "/").split("/");
  if (
    partes.some(
      (parte) =>
        !parte ||
        parte === ".." ||
        parte === "." ||
        [...parte].some(
          (caractere) => caractere === ":" || caractere.charCodeAt(0) < 32,
        ),
    )
  )
    return null;
  if (partes[0] !== "files" && partes[0] !== "assinaturas")
    partes.unshift("files");
  return partes;
}

export function caminhosDocumentoLegado(caminho: string) {
  const base = caminho.replace(/\.(docx|pdf)$/i, "");
  return {
    docx: /\.docx$/i.test(caminho) ? caminho : `${base}.docx`,
    pdf: /\.pdf$/i.test(caminho) ? caminho : `${base}.pdf`,
  };
}

async function localizarOrigem(legado: string, partes: string[]) {
  const exato = resolve(legado, ...partes);
  try {
    return (await realpath(exato)) === exato ? exato : null;
  } catch (erro) {
    if (!ausente(erro)) throw erro;
  }

  let pasta = legado;
  for (const parte of partes) {
    const entradas = await readdir(pasta);
    const iguais = entradas.filter((nome) => nome.normalize("NFC") === parte.normalize("NFC"));
    const nome = entradas.includes(parte) ? parte : iguais.length === 1 ? iguais[0] : null;
    if (!nome) return null;
    const local = resolve(pasta, nome);
    if (local !== await realpath(local)) return null;
    pasta = local;
  }
  return pasta;
}

function idEstavel(
  escritorio: string,
  arquivo: string,
  sha256: string,
  periodo: string,
) {
  const hash = createHash("sha256")
    .update(JSON.stringify([escritorio, arquivo, sha256, periodo]))
    .digest();
  hash[6] = (hash[6] & 0x0f) | 0x80;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = hash.subarray(0, 16).toString("hex");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-");
}

async function verificarCopia(local: string, tamanho: number, sha256: string) {
  try {
    if ((await realpath(local)) !== local)
      throw new ErroEtl("O arquivo de destino foi redirecionado.");
  } catch (erro) {
    if (ausente(erro)) return false;
    throw erro;
  }
  const arquivo = await open(local, "r");
  try {
    const dados = await arquivo.stat();
    if (
      !dados.isFile() ||
      dados.size !== tamanho ||
      createHash("sha256")
        .update(await arquivo.readFile())
        .digest("hex") !== sha256
    )
      throw new ErroEtl(
        "O arquivo de destino já existe com conteúdo diferente.",
      );
    return true;
  } finally {
    await arquivo.close();
  }
}

export async function copiarArquivoLegado(
  acervo: Acervo,
  entrada: Entrada,
  registrarCriado: (arquivo: string) => void,
) {
  if (!/^[1-9]\d{0,18}$/.test(entrada.escritorio))
    throw new ErroEtl("Escritório inválido para o acervo.");
  const partes = caminhoRelativo(entrada.caminho);
  if (!partes) return null;
  let origem: string | null;
  try {
    origem = await localizarOrigem(acervo.legado, partes);
    if (!origem || !(await stat(origem)).isFile()) return null;
  } catch (erro) {
    if (ausente(erro)) return null;
    throw erro;
  }
  const handle = await open(origem, "r");
  let bytes: Buffer;
  let data: Date;
  try {
    const arquivo = await handle.stat();
    if (!arquivo.isFile() || !arquivo.size || arquivo.size > MAX_ARQUIVO)
      return null;
    const buffer = Buffer.alloc(arquivo.size + 1);
    let total = 0;
    while (total < buffer.length) {
      const { bytesRead } = await handle.read(
        buffer,
        total,
        buffer.length - total,
        total,
      );
      if (!bytesRead) break;
      total += bytesRead;
    }
    if (total !== arquivo.size) return null;
    bytes = buffer.subarray(0, total);
    data = arquivo.mtime;
  } finally {
    await handle.close();
  }
  const detectado = await detectarFormato(bytes);
  const nomeNaOrigem = basename(origem);
  const nome_original = entrada.nomeOriginal?.trim() || nomeNaOrigem;
  const extensao = extNormalizada(nomeNaOrigem);
  const formato =
    detectado?.ext === "txt" && extensao === "csv"
      ? { ext: "csv", mime: "text/csv; charset=utf-8" }
      : detectado;
  if (
    !formato ||
    nome_original.length > 255 ||
    /[\\/:]/.test(nome_original) ||
    [...nome_original].some((caractere) => caractere.charCodeAt(0) < 32) ||
    formato.ext !== extensao ||
    !formatos.has(formato.ext) ||
    (entrada.destino === "imagem"
      ? !imagens.has(formato.ext)
      : entrada.destino !== undefined && formato.ext !== entrada.destino)
  )
    return null;

  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const [ano, mes] = data.toISOString().split("-");
  const id = idEstavel(
    entrada.escritorio,
    partes.join("/") + "\u0000" + nome_original,
    sha256,
    ano + mes,
  );
  const caminho = [entrada.escritorio, ano, mes, id].join("/");
  const local = resolve(acervo.destino, caminho);
  await criarPastaPrivada(dirname(local), acervo.legado);
  if (!(await verificarCopia(local, bytes.length, sha256))) {
    const temporario = local + "." + randomUUID() + ".tmp";
    const gravacao = await open(temporario, "wx", 0o600);
    try {
      try {
        await gravacao.writeFile(bytes);
      } finally {
        await gravacao.close();
      }
      try {
        await link(temporario, local);
        registrarCriado(local);
      } catch (erro) {
        if (
          (erro as NodeJS.ErrnoException).code !== "EEXIST" ||
          !(await verificarCopia(local, bytes.length, sha256))
        )
          throw erro;
      }
    } finally {
      await unlink(temporario);
    }
  }
  return {
    id,
    escritorio_id: entrada.escritorio,
    nome_original,
    mime: formato.mime,
    tamanho: bytes.length,
    sha256,
    caminho,
  };
}
