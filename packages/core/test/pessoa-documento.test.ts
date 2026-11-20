import { describe, expect, it } from "vitest";
import { validarDocumentoPessoa } from "../src/pessoas/documento.rules.ts";

describe("documento de pessoa", () => {
  it("01/RN-PES-001: normaliza antes de guardar o CPF e devolve a máscara correta", () => {
    expect(validarDocumentoPessoa({ cpfCnpj: "111.444.777-35" })).toMatchObject(
      {
        cpfCnpj: "11144477735",
        documentoFormatado: "111.444.777-35",
      },
    );
  });

  it("01/RN-PES-002: deduz PF e PJ a partir dos dígitos", () => {
    expect(validarDocumentoPessoa({ cpfCnpj: "11144477735" }).tipo).toBe("PF");
    expect(validarDocumentoPessoa({ cpfCnpj: "11.222.333/0001-81" }).tipo).toBe(
      "PJ",
    );
  });

  it("01/RN-PES-003: rejeita tamanhos, dígitos verificadores, repetições e incompatibilidade com o tipo", () => {
    expect(() => validarDocumentoPessoa({ cpfCnpj: "123" })).toThrow(
      "11 dígitos",
    );
    expect(() => validarDocumentoPessoa({ cpfCnpj: "11144477736" })).toThrow(
      "CPF inválido",
    );
    expect(() => validarDocumentoPessoa({ cpfCnpj: "11222333000182" })).toThrow(
      "CNPJ inválido",
    );
    expect(() => validarDocumentoPessoa({ cpfCnpj: "11111111111" })).toThrow(
      "CPF inválido",
    );
    expect(() =>
      validarDocumentoPessoa({ cpfCnpj: "11144477735", tipo: "PJ" }),
    ).toThrow("CNPJ");
  });

  it("01/RN-PES-004: exige a identificação mínima apenas no cadastro novo", () => {
    expect(() => validarDocumentoPessoa({ tipo: "PF", novo: true })).toThrow(
      "Informe o CPF ou o RG/CIN",
    );
    expect(() => validarDocumentoPessoa({ tipo: "PJ", novo: true })).toThrow(
      "Informe o CNPJ",
    );
    expect(validarDocumentoPessoa({ tipo: "PF" }).cpfCnpj).toBeNull();
    expect(
      validarDocumentoPessoa({ tipo: "PF", novo: true, rgIe: "12.345.678-X" })
        .rgIe,
    ).toBe("12345678X");
  });

  it("01/RN-PES-005: valida RG/CIN e mantém Inscrição Estadual livre", () => {
    for (const rgIe of ["12.345.678-X", "MG-12.345.678", "123.456.789-09"])
      expect(validarDocumentoPessoa({ tipo: "PF", rgIe }).rgIe).toBe(
        rgIe.replace(/[.\s/-]/g, ""),
      );
    for (const rgIe of [
      "abc",
      "SSP123456",
      "1234",
      "00.000.000-0",
      "12345A678",
    ])
      expect(() => validarDocumentoPessoa({ tipo: "PF", rgIe })).toThrow(
        "RG/CIN inválido",
      );
    expect(validarDocumentoPessoa({ tipo: "PJ", rgIe: "ISENTO" }).rgIe).toBe(
      "ISENTO",
    );
  });
});
