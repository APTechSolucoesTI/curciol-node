import { expect, it } from "vitest";
import { tipoOfficeLegado } from "../src/arquivos/tipo-legado";

function compostoComStream(nome: string): Buffer {
  const tamanhoSetor = 512;
  const dados = Buffer.alloc(3 * tamanhoSetor);
  Buffer.from("d0cf11e0a1b11ae1", "hex").copy(dados);
  dados.writeUInt16LE(3, 26);
  dados.writeUInt16LE(0xfffe, 28);
  dados.writeUInt16LE(9, 30);
  dados.writeUInt32LE(1, 44);
  dados.writeUInt32LE(0, 48);
  dados.writeUInt32LE(1, 76);

  const raiz = tamanhoSetor;
  dados[raiz + 66] = 5;
  dados.writeUInt32LE(1, raiz + 76);

  const stream = raiz + 128;
  const nomeBinario = Buffer.from(nome + "\u0000", "utf16le");
  nomeBinario.copy(dados, stream);
  dados.writeUInt16LE(nomeBinario.length, stream + 64);
  dados[stream + 66] = 2;
  dados.writeUInt32LE(0xffffffff, stream + 68);
  dados.writeUInt32LE(0xffffffff, stream + 72);

  const fat = 2 * tamanhoSetor;
  dados.writeUInt32LE(0xfffffffe, fat);
  dados.writeUInt32LE(0xfffffffd, fat + 4);
  return dados;
}

it.each([
  ["WordDocument", "doc"],
  ["Workbook", "xls"],
  ["OutraEntrada", undefined],
])("classifica o stream de raiz %s pelo formato correspondente", (nome, tipo) =>
  expect(tipoOfficeLegado(compostoComStream(nome))).toBe(tipo),
);

it("recusa referência circular no diretório", () => {
  const dados = compostoComStream("Workbook");
  dados.writeUInt32LE(1, 512 + 128 + 68);
  expect(tipoOfficeLegado(dados)).toBeUndefined();
});
