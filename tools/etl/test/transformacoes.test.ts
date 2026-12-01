import { describe, expect, it } from "vitest";
import { classificarSenhaEquipe } from "../src/transformacoes.ts";

describe("transformações do legado", () => {
  it("13/RN-SEG-007: preserva o bcrypt e exige redefinição para MD5", () => {
    const bcrypt = "$2y$10$" + "A".repeat(53);
    expect(classificarSenhaEquipe(bcrypt)).toEqual({
      senha_hash: bcrypt,
      senha_algoritmo: "bcrypt_legado",
      precisa_redefinir: false,
    });
    expect(classificarSenhaEquipe("d41d8cd98f00b204e9800998ecf8427e")).toEqual({
      senha_hash: "d41d8cd98f00b204e9800998ecf8427e",
      senha_algoritmo: "md5_legado",
      precisa_redefinir: true,
    });
    expect(classificarSenhaEquipe("texto sem hash")).toBeNull();
  });
});
