import { expect, it } from "vitest";
import { ErroNegocio } from "../src/erros";

it("preserva código, mensagem ao usuário e status HTTP", () => {
  const error = new ErroNegocio(
    "TRANSICAO_INVALIDA",
    "A transição não é permitida.",
    409,
  );
  expect(error).toBeInstanceOf(Error);
  expect(error.name).toBe("ErroNegocio");
  expect(error.codigo).toBe("TRANSICAO_INVALIDA");
  expect(error.message).toBe("A transição não é permitida.");
  expect(error.status).toBe(409);
});
