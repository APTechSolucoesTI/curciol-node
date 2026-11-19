import { afterEach, expect, it, vi } from "vitest";
import { cifrar, decifrar } from "../src/cripto";

afterEach(() => vi.unstubAllEnvs());

it("13/RN-SEG-014: cifra e autentica credenciais com AES-256-GCM", () => {
  vi.stubEnv("APP_ENCRYPTION_KEY", "ab".repeat(32));
  const texto = "credencial simulada ⚿";
  const cifrado = cifrar(texto);
  expect(decifrar(cifrado)).toBe(texto);
  expect(cifrar(texto)).not.toEqual(cifrado);
  const adulterado = Buffer.from(cifrado);
  adulterado[adulterado.length - 1] ^= 1;
  expect(() => decifrar(adulterado)).toThrow();
  expect(() => decifrar(cifrado.subarray(0, 10))).toThrow();
});

it("recusa configuração ausente ou de tamanho inválido", () => {
  vi.stubEnv("APP_ENCRYPTION_KEY", "");
  expect(() => cifrar("teste")).toThrow(/APP_ENCRYPTION_KEY/);
  vi.stubEnv("APP_ENCRYPTION_KEY", "xx".repeat(32));
  expect(() => cifrar("teste")).toThrow(/APP_ENCRYPTION_KEY/);
});
