import { pessoaContato, pessoaRepresentantesLegais } from "@curciol/db/schema";
import { and, eq } from "drizzle-orm";
import { expect, it } from "vitest";
import {
  criarEscritorio,
  garantirUsuarioTeste,
} from "../../db/test/fixtures.ts";
import { dbTeste } from "../../db/test/setup.ts";
import type { Contexto } from "../src/contexto.ts";
import {
  analisarTelefonePessoa,
  buscarPessoasPorTelefone,
} from "../src/pessoas/contato.service.ts";
import { salvarPessoa } from "../src/pessoas/pessoa.service.ts";
import {
  exigirTelefonePessoa,
  formatarTelefonePessoa,
} from "../src/pessoas/telefone.rules.ts";

async function contexto(codigo = "contatos-a"): Promise<Contexto> {
  const unidade = await criarEscritorio(dbTeste, { codigo });
  await garantirUsuarioTeste(dbTeste, 1);
  return {
    db: dbTeste,
    escritorioId: Number(unidade.id),
    requestId: "teste-contatos",
    agora: new Date("2026-11-20T09:00:00Z"),
    usuario: { id: 1, isAdmin: true, isSocio: false, nome: "Teste" },
    permissoes: new Set(),
  };
}

const ana = { nome: "Ana", rgIe: "11.111.111" };
const bia = { nome: "Bia", rgIe: "22.222.222" };
const celular = "19998765432";
const outro = "1932345678";

function linhas(ctx: Contexto, id: bigint) {
  return dbTeste
    .select()
    .from(pessoaContato)
    .where(
      and(
        eq(pessoaContato.escritorioId, BigInt(ctx.escritorioId)),
        eq(pessoaContato.pessoaId, id),
      ),
    );
}

it("01/RN-PES-021: aceita os exemplos exatos e formata DDD e número", () => {
  expect(exigirTelefonePessoa("(19) 99876-5432")).toBe(celular);
  expect(exigirTelefonePessoa("000+55 19 3234-5678")).toBe(outro);
  expect(() => exigirTelefonePessoa("19 8876-54321")).toThrow(
    "Telefone inválido",
  );
  expect(() => exigirTelefonePessoa("123")).toThrow("Telefone inválido");
  expect(formatarTelefonePessoa(celular)).toBe("(19) 99876-5432");
  expect(formatarTelefonePessoa(outro)).toBe("(19) 3234-5678");
});

it("01/RN-PES-020 e 01/RN-PES-026: inclui o contato digitado no salvamento e espelha o principal", async () => {
  const ctx = await contexto();
  const { pessoaId } = await salvarPessoa(ctx, {
    ...ana,
    contatoDigitado: {
      telefone: celular,
      email: " ANA@EXAMPLE.TEST ",
      principal: true,
    },
  });
  expect(await linhas(ctx, pessoaId)).toMatchObject([
    {
      principal: true,
      nome: "ANA",
      telefone: celular,
      email: "ana@example.test",
    },
  ]);
  const lista = await buscarPessoasPorTelefone(ctx, celular);
  expect(lista.itens[0]).toMatchObject({
    id: pessoaId,
    telefone: celular,
    email: "ana@example.test",
  });
});

it("01/RN-PES-022: contato exige telefone ou e-mail e principal duplicado é recusado", async () => {
  const ctx = await contexto();
  await salvarPessoa(ctx, { ...ana, telefone: celular });
  await expect(
    salvarPessoa(ctx, { ...bia, contatos: [{}] }),
  ).rejects.toMatchObject({ codigo: "contato_vazio" });
  await expect(
    salvarPessoa(ctx, { ...bia, contatos: [{ email: "invalido" }] }),
  ).rejects.toMatchObject({ codigo: "email_invalido" });
  await expect(
    salvarPessoa(ctx, {
      ...bia,
      contatos: [{ telefone: celular, principal: true }],
    }),
  ).rejects.toMatchObject({ codigo: "contato_principal_duplicado" });
});

it("01/RN-PES-023 e 01/RN-PES-024: sugere o dono e confirma nome diferente dentro do escritório", async () => {
  const ctx = await contexto();
  const segundaUnidade = await contexto("contatos-b");
  const a = await salvarPessoa(ctx, { ...ana, telefone: celular });
  await expect(analisarTelefonePessoa(ctx, celular)).resolves.toMatchObject({
    dono: { id: a.pessoaId, nome: "ANA" },
  });
  await expect(
    analisarTelefonePessoa(segundaUnidade, celular),
  ).resolves.toMatchObject({ dono: null });
  await expect(analisarTelefonePessoa(ctx, "123")).resolves.toMatchObject({
    invalido: true,
  });
  await expect(
    salvarPessoa(ctx, {
      ...bia,
      contatos: [{ telefone: celular, nome: "Outro nome" }],
    }),
  ).rejects.toMatchObject({ codigo: "confirmar_nome_contato" });
  const b = await salvarPessoa(ctx, {
    ...bia,
    contatos: [
      { telefone: celular, nome: "Outro nome", confirmarNome: "usar_dono" },
    ],
  });
  expect(await linhas(ctx, b.pessoaId)).toMatchObject([
    { nome: "ANA", principal: false },
  ]);
});

it("01/RN-PES-025: confirma a troca de e-mail ao mudar o principal", async () => {
  const ctx = await contexto();
  const { pessoaId } = await salvarPessoa(ctx, {
    ...ana,
    contatos: [
      { telefone: celular, email: "antigo@example.test", principal: true },
      { telefone: outro, email: "novo@example.test" },
    ],
  });
  const contatos = (await linhas(ctx, pessoaId)).map((c) => ({
    ...c,
    principal: c.telefone === outro,
  }));
  await expect(
    salvarPessoa(ctx, { ...ana, id: pessoaId, contatos }),
  ).rejects.toMatchObject({ codigo: "confirmar_email_principal" });
  await salvarPessoa(ctx, {
    ...ana,
    id: pessoaId,
    contatos,
    escolhaEmailPrincipal: "levar",
  });
  expect(await linhas(ctx, pessoaId)).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        telefone: celular,
        email: "novo@example.test",
        principal: false,
        nome: null,
      }),
      expect.objectContaining({
        telefone: outro,
        email: "antigo@example.test",
        principal: true,
        nome: "ANA",
      }),
    ]),
  );
});

it("01/RN-PES-027: telefone de outra pessoa fica como não principal e o e-mail continua espelhado", async () => {
  const ctx = await contexto();
  await salvarPessoa(ctx, { ...ana, telefone: celular });
  const b = await salvarPessoa(ctx, {
    ...bia,
    telefone: celular,
    email: "bia@example.test",
  });
  expect(b).toHaveProperty("avisosContato", [expect.stringContaining("ANA")]);
  expect(await linhas(ctx, b.pessoaId)).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        telefone: celular,
        principal: false,
        nome: "ANA",
      }),
      expect.objectContaining({
        telefone: null,
        principal: true,
        email: "bia@example.test",
      }),
    ]),
  );
  await salvarPessoa(ctx, { ...bia, id: b.pessoaId, email: null });
  expect((await linhas(ctx, b.pessoaId)).every((c) => !c.principal)).toBe(true);
});

it("01/RN-PES-027: rejeita mais de um principal e limpa os dados ao desmarcar o principal na grade", async () => {
  const ctx = await contexto();
  await expect(
    salvarPessoa(ctx, {
      ...ana,
      contatos: [
        { telefone: celular, principal: true },
        { telefone: outro, principal: true },
      ],
    }),
  ).rejects.toMatchObject({ codigo: "mais_de_um_contato_principal" });
  const a = await salvarPessoa(ctx, { ...ana, telefone: celular });
  const contatos = (await linhas(ctx, a.pessoaId)).map((c) => ({
    ...c,
    principal: false,
  }));
  await salvarPessoa(ctx, { ...ana, id: a.pessoaId, contatos });
  expect((await buscarPessoasPorTelefone(ctx, celular)).itens[0]).toMatchObject(
    { telefone: null },
  );
});

it("01/RN-PES-028: busca em todos os contatos, aceita DDI e prioriza o número principal", async () => {
  const ctx = await contexto();
  const b = await salvarPessoa(ctx, {
    ...bia,
    contatos: [{ telefone: celular }],
  });
  const a = await salvarPessoa(ctx, { ...ana, telefone: celular });
  const filtro = await buscarPessoasPorTelefone(ctx, "+55 19 99876-5432");
  expect(filtro.itens.map((c) => c.id)).toEqual([a.pessoaId, b.pessoaId]);
  expect(filtro.itens[1].telefone).toBeNull();
});

it("01/RN-PES-029: incorpora e remove contato não principal de representante legal", async () => {
  const ctx = await contexto();
  const a = await salvarPessoa(ctx, {
    ...ana,
    telefone: celular,
    email: "ana@example.test",
  });
  const b = await salvarPessoa(ctx, bia);
  const [vinculo] = await dbTeste
    .insert(pessoaRepresentantesLegais)
    .values({
      escritorioId: BigInt(ctx.escritorioId),
      pessoaJuridicaId: b.pessoaId,
      representanteId: a.pessoaId,
      descricao: "Mãe",
      principal: true,
    })
    .returning();
  await salvarPessoa(ctx, { ...bia, id: b.pessoaId });
  expect(await linhas(ctx, b.pessoaId)).toMatchObject([
    {
      telefone: celular,
      representanteId: a.pessoaId,
      principal: false,
      descricao: "Mãe",
    },
  ]);
  await dbTeste
    .delete(pessoaRepresentantesLegais)
    .where(eq(pessoaRepresentantesLegais.id, vinculo.id));
  await salvarPessoa(ctx, { ...bia, id: b.pessoaId });
  expect(await linhas(ctx, b.pessoaId)).toEqual([]);
});

it("01/RN-PES-030: exige confirmação para trocar número real e propaga às cópias", async () => {
  const ctx = await contexto();
  const a = await salvarPessoa(ctx, { ...ana, telefone: celular });
  const b = await salvarPessoa(ctx, {
    ...bia,
    contatos: [{ telefone: celular }],
  });
  const [principal] = await linhas(ctx, a.pessoaId);
  const [copia] = await linhas(ctx, b.pessoaId);
  await dbTeste
    .update(pessoaContato)
    .set({ idapchat: 17n })
    .where(eq(pessoaContato.id, copia.id));
  const entrada = {
    ...ana,
    id: a.pessoaId,
    contatos: [{ ...principal, telefone: outro }],
  };
  await expect(salvarPessoa(ctx, entrada)).rejects.toMatchObject({
    codigo: "confirmar_troca_telefone",
  });
  expect((await linhas(ctx, a.pessoaId))[0].telefone).toBe(celular);
  const troca = await salvarPessoa(ctx, {
    ...entrada,
    confirmarTrocaTelefone: true,
  });
  expect(troca).toHaveProperty("trocasTelefone", [
    { anterior: celular, novo: outro },
  ]);
  expect((await linhas(ctx, b.pessoaId))[0]).toMatchObject({
    telefone: outro,
    idapchat: null,
    nome: "ANA",
  });
  await expect(
    salvarPessoa(ctx, {
      ...ana,
      id: a.pessoaId,
      contatos: [{ ...principal, telefone: "19932345678" }],
    }),
  ).resolves.not.toHaveProperty("trocasTelefone");
});

it("01/RN-PES-026: salva a edição ainda aberta sem duplicar a linha", async () => {
  const ctx = await contexto();
  const { pessoaId } = await salvarPessoa(ctx, { ...ana, telefone: celular });
  const [contato] = await linhas(ctx, pessoaId);
  await salvarPessoa(ctx, {
    ...ana,
    id: pessoaId,
    contatoDigitado: { ...contato, descricao: "Celular" },
  });
  expect(await linhas(ctx, pessoaId)).toMatchObject([
    {
      id: contato.id,
      telefone: celular,
      descricao: "Celular",
      principal: true,
    },
  ]);
});

it("01/RN-PES-023: preservar o nome escolhido após uma alteração sem troca do principal", async () => {
  const ctx = await contexto();
  const a = await salvarPessoa(ctx, { ...ana, telefone: celular });
  const b = await salvarPessoa(ctx, {
    ...bia,
    contatos: [{ telefone: celular, nome: "Mãe", confirmarNome: "manter" }],
  });
  await salvarPessoa(ctx, { ...ana, id: a.pessoaId });
  expect(await linhas(ctx, b.pessoaId)).toMatchObject([{ nome: "MÃE" }]);
});
