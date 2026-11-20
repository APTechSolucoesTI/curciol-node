import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const algoritmo = "aes-256-gcm";
const tamanhoNonce = 12;
const tamanhoTag = 16;
const tamanhoCabecalho = tamanhoNonce + tamanhoTag;

function obterChave(): Buffer {
  const chave = process.env.APP_ENCRYPTION_KEY;
  if (!chave || !/^[0-9a-f]{64}$/i.test(chave)) {
    throw new Error("APP_ENCRYPTION_KEY deve conter 32 bytes em hexadecimal.");
  }
  return Buffer.from(chave, "hex");
}

export function cifrar(texto: string): Buffer {
  const nonce = randomBytes(tamanhoNonce);
  const cifra = createCipheriv(algoritmo, obterChave(), nonce, {
    authTagLength: tamanhoTag,
  });
  const dados = Buffer.concat([cifra.update(texto, "utf8"), cifra.final()]);
  return Buffer.concat([nonce, cifra.getAuthTag(), dados]);
}

export function decifrar(buf: Buffer): string {
  if (buf.length < tamanhoCabecalho)
    throw new Error("Conteúdo cifrado inválido.");

  const decifra = createDecipheriv(
    algoritmo,
    obterChave(),
    buf.subarray(0, tamanhoNonce),
    { authTagLength: tamanhoTag },
  );
  decifra.setAuthTag(buf.subarray(tamanhoNonce, tamanhoCabecalho));
  return Buffer.concat([
    decifra.update(buf.subarray(tamanhoCabecalho)),
    decifra.final(),
  ]).toString("utf8");
}
