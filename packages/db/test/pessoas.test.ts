import { eq, sql } from "drizzle-orm";
import { expect, it } from "vitest";
import {
  criarCliente,
  criarEscritorio,
  criarPessoa,
  criarProfissional,
} from "./fixtures.ts";
import { pessoa, pessoaContato } from "../src/schema/pessoas.ts";
import { dbTeste } from "./setup.ts";

it("instala os cadastros gerais, com identificação de escritório nas tabelas locais", async () => {
  const globais = [
    "estado",
    "cidade",
    "cep_cache",
    "nacionalidade",
    "sexo",
    "estado_civil",
  ];
  const locais = [
    "pessoa",
    "pessoa_contato",
    "pessoa_endereco",
    "pessoa_grupo",
    "pessoa_especialidade",
    "pessoa_representantes_legais",
    "pessoa_papel_tipo",
    "tipo_pessoa",
    "especialidade",
    "tipo_profissional",
    "situacao_profissional",
    "classificacoes",
    "classificacoes_cliente",
    "classificacoes_contraparte",
    "classificacoes_contraparte_dados",
    "contraparte",
    "parceiro",
    "escritorio_parceiro",
    "conta_profissional",
  ];
  const colunas = await dbTeste.execute<{ tabela: string; coluna: string }>(sql`
    select table_name tabela, column_name coluna from information_schema.columns
    where table_schema = 'public'
  `);
  const tem = (tabela: string, coluna: string) =>
    colunas.some(
      (registro) => registro.tabela === tabela && registro.coluna === coluna,
    );
  for (const tabela of globais) {
    expect(tem(tabela, "id"), tabela).toBe(true);
    expect(tem(tabela, "escritorio_id"), tabela).toBe(false);
  }
  for (const tabela of locais)
    expect(tem(tabela, "escritorio_id"), tabela).toBe(true);
  expect(tem("tipo_profissional", "exige_registro")).toBe(true);
  expect(tem("pessoa", "senha")).toBe(false);
  expect(tem("pessoa", "idapchat")).toBe(true);
  expect(tem("pessoa_contato", "idapchat")).toBe(true);
});

it("01/RN-PES-001: exige dígitos e reserva o documento apenas no escritório e entre pessoas ativas", async () => {
  const primeiro = await criarEscritorio(dbTeste);
  const segundo = await criarEscritorio(dbTeste, {
    codigo: "outro",
    cnpj: "00000000000001",
  });
  const documento = "11144477735";
  const dados = { cpfCnpj: documento };
  await expect(
    criarPessoa(dbTeste, primeiro.id, { cpfCnpj: "111.444.777-35" }),
  ).rejects.toMatchObject({ cause: { code: "23514" } });
  const uma = await criarPessoa(dbTeste, primeiro.id, dados);
  await expect(criarPessoa(dbTeste, primeiro.id, dados)).rejects.toMatchObject({
    cause: { code: "23505" },
  });
  await criarPessoa(dbTeste, segundo.id, dados);
  await dbTeste
    .update(pessoa)
    .set({ excluidoEm: new Date() })
    .where(eq(pessoa.id, uma.id));
  await expect(criarPessoa(dbTeste, primeiro.id, dados)).resolves.toMatchObject(
    dados,
  );
});

it("01/RN-PES-027: protege a unicidade do contato principal e do número em cada escritório", async () => {
  const a = await criarEscritorio(dbTeste);
  const b = await criarEscritorio(dbTeste, {
    codigo: "outro",
    cnpj: "00000000000001",
  });
  const primeira = await criarCliente(dbTeste, a.id);
  const segunda = await criarProfissional(dbTeste, a.id);
  const terceira = await criarPessoa(dbTeste, b.id);
  const contato = { principal: true, telefone: "11987654321" };
  const inserir = (escritorioId: bigint, pessoaId: bigint, dados = contato) =>
    dbTeste.insert(pessoaContato).values({ escritorioId, pessoaId, ...dados });
  await inserir(a.id, primeira.id);
  await expect(
    inserir(a.id, primeira.id, { ...contato, telefone: "11955554444" }),
  ).rejects.toMatchObject({ cause: { code: "23505" } });
  await expect(
    inserir(a.id, segunda.id, { ...contato, telefone: "(11) 98765-4321" }),
  ).rejects.toMatchObject({ cause: { code: "23505" } });
  await expect(inserir(b.id, segunda.id)).rejects.toMatchObject({
    cause: { code: "23503" },
  });
  await inserir(b.id, terceira.id);
  await inserir(a.id, segunda.id, { ...contato, principal: false });
});
