import { Writable } from "node:stream";
import { expect, it } from "vitest";
import { criarLog } from "../src/log";

it("13/RN-SEG-014: redige dados pessoais e segredos em logs estruturados", () => {
  let linha = "";
  const destino = new Writable({
    write(chunk, _, callback) {
      linha += chunk.toString();
      callback();
    },
  });
  criarLog(destino).info(
    {
      cpf: "12345678900",
      requisicao: {
        authorization: "Authorization de teste",
        segredoApchat: "valor oculto",
      },
      antes: [{ token: "token fictício", senha: "senha fictícia", id: 1 }],
    },
    "Registro",
  );
  expect(JSON.parse(linha)).toMatchObject({
    cpf: "[Redacted]",
    requisicao: { authorization: "[Redacted]", segredoApchat: "[Redacted]" },
    antes: [{ token: "[Redacted]", senha: "[Redacted]", id: 1 }],
  });
});
