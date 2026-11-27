import { inflateRawSync } from "node:zlib";
import { ErroNegocio } from "@curciol/shared/erros";

export const MAX_ZIP_ASSINATURA = 5 * 1024 * 1024;
const maxExpandido = 20 * 1024 * 1024;
const maxEntradas = 128;
const invalido = () =>
  new ErroNegocio(
    "email_assinatura_zip",
    "Não foi possível abrir o ZIP da assinatura.",
    422,
  );

export function lerZipAssinatura(bytes: Uint8Array): Map<string, Buffer> {
  if (bytes.byteLength > MAX_ZIP_ASSINATURA)
    throw new ErroNegocio(
      "email_assinatura_zip_limite",
      "O ZIP da assinatura passa de 5 MB.",
      422,
    );
  const zip = Buffer.from(bytes);
  let fim = zip.length - 22;
  const inicioBusca = Math.max(0, fim - 65535);
  while (
    fim >= inicioBusca &&
    !(
      zip.readUInt32LE(fim) === 0x06054b50 &&
      fim + 22 + zip.readUInt16LE(fim + 20) === zip.length
    )
  )
    fim--;
  if (fim < inicioBusca || zip.readUInt32LE(fim + 4) !== 0) throw invalido();
  const total = zip.readUInt16LE(fim + 10);
  const inicioDiretorio = zip.readUInt32LE(fim + 16);
  const tamanho = zip.readUInt32LE(fim + 12);
  if (
    total > maxEntradas ||
    total !== zip.readUInt16LE(fim + 8) ||
    inicioDiretorio + tamanho !== fim
  )
    throw invalido();

  const arquivos = new Map<string, Buffer>();
  let posicao = inicioDiretorio;
  let expandido = 0;
  for (let indice = 0; indice < total; indice++) {
    if (posicao + 46 > fim || zip.readUInt32LE(posicao) !== 0x02014b50)
      throw invalido();
    const flags = zip.readUInt16LE(posicao + 8);
    const metodo = zip.readUInt16LE(posicao + 10);
    const compactado = zip.readUInt32LE(posicao + 20);
    const original = zip.readUInt32LE(posicao + 24);
    const tamanhoNome = zip.readUInt16LE(posicao + 28);
    const fimNome = posicao + 46 + tamanhoNome;
    const proxima =
      fimNome + zip.readUInt16LE(posicao + 30) + zip.readUInt16LE(posicao + 32);
    const modo = zip.readUInt32LE(posicao + 38) >>> 16;
    const local = zip.readUInt32LE(posicao + 42);
    if (proxima > fim) throw invalido();
    const nome = new TextDecoder(flags & 0x800 ? "utf-8" : "windows-1252")
      .decode(zip.subarray(posicao + 46, fimNome))
      .replace(/\\/gu, "/");
    posicao = proxima;
    if (
      !nome ||
      !original ||
      nome.startsWith("/") ||
      nome.endsWith("/") ||
      /[:\u0000-\u001f]/u.test(nome) ||
      nome.split("/").includes("..") ||
      nome.startsWith("__MACOSX/") ||
      (modo & 0xf000) === 0xa000
    )
      continue;
    if (
      expandido + original > maxExpandido ||
      flags & 1 ||
      (metodo !== 0 && metodo !== 8) ||
      local + 30 > inicioDiretorio ||
      zip.readUInt32LE(local) !== 0x04034b50
    )
      throw invalido();
    const inicio =
      local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    if (inicio + compactado > inicioDiretorio) throw invalido();
    const conteudo = zip.subarray(inicio, inicio + compactado);
    let arquivo: Buffer;
    try {
      arquivo =
        metodo === 0
          ? conteudo
          : inflateRawSync(conteudo, { maxOutputLength: original });
    } catch {
      throw invalido();
    }
    if (arquivo.length !== original) throw invalido();
    expandido += arquivo.length;
    if (!arquivos.has(nome)) arquivos.set(nome, arquivo);
  }
  if (posicao !== fim) throw invalido();
  return arquivos;
}
