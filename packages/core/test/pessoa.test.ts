import { pessoa } from "@curciol/db/schema";
import { and, eq } from "drizzle-orm";
import { expect, it, vi } from "vitest";
import {
  criarEscritorio,
  criarPessoa,
  garantirUsuarioTeste,
} from "../../db/test/fixtures.ts";
import { dbTeste } from "../../db/test/setup.ts";
import type { Contexto } from "../src/contexto.ts";
import * as contatosApchat from "../src/mensageria/apchat-contatos.service.ts";
import { salvarPessoa } from "../src/pessoas/pessoa.service.ts";

async function contexto(codigo = "pessoas-a"): Promise<Contexto> {
  const unidade = await criarEscritorio(dbTeste, { codigo });
  await garantirUsuarioTeste(dbTeste, 1);
  return {
    db: dbTeste,
    escritorioId: Number(unidade.id),
    requestId: "teste-pessoas",
    agora: new Date("2026-11-20T09:00:00Z"),
    usuario: { id: 1, isAdmin: true, isSocio: false, nome: "Teste" },
    permissoes: new Set(),
  };
}

it("01/RN-PES-007: devolve o cadastro existente somente no escritório, inclusive sob concorrência", async () => {
  const a = await contexto();
  const b = await contexto("pessoas-b");
  const entrada = { nome: "Nome A", cpfCnpj: "111.444.777-35" };
  const respostas = await Promise.all([
    salvarPessoa(a, entrada),
    salvarPessoa(a, entrada),
  ]);
  expect(respostas.filter((r) => "conflito" in r)).toEqual([
    { conflito: "cpf", pessoaId: respostas[0].pessoaId },
  ]);
  await expect(salvarPessoa(b, entrada)).resolves.not.toHaveProperty(
    "conflito",
  );
  const linhas = await dbTeste
    .select()
    .from(pessoa)
    .where(eq(pessoa.cpfCnpj, "11144477735"));
  expect(linhas).toHaveLength(2);
});

it("01/RN-PES-008: RG repetido avisa e grava o cadastro", async () => {
  const ctx = await contexto();
  const primeira = await salvarPessoa(ctx, { nome: "A", rgIe: "12.345.678-X" });
  const segunda = await salvarPessoa(ctx, { nome: "B", rgIe: "12345678X" });
  expect(segunda).toMatchObject({ aviso: "rg_duplicado" });
  expect(segunda.pessoaId).not.toBe(primeira.pessoaId);
});

it("01/RN-PES-009: o órgão faz parte da unicidade do registro profissional", async () => {
  const ctx = await contexto();
  const dados = {
    nome: "A",
    rgIe: "12.345.678-X",
    registroProfissional: "123",
    orgaoRegistroProfissional: "OAB/SP",
  };
  const primeira = await salvarPessoa(ctx, dados);
  await expect(
    salvarPessoa(ctx, { ...dados, rgIe: "12.345.679-X" }),
  ).resolves.toEqual({
    conflito: "registro",
    pessoaId: primeira.pessoaId,
  });
  await expect(
    salvarPessoa(ctx, {
      ...dados,
      rgIe: "12.345.679-X",
      orgaoRegistroProfissional: "OAB/PR",
    }),
  ).resolves.not.toHaveProperty("conflito");
});

it("01/RN-PES-042: homônimo exato é mostrado sem impedir a gravação e nome de busca é normalizado", async () => {
  const ctx = await contexto();
  const primeira = await salvarPessoa(ctx, {
    nome: "Álvaro da Silva",
    rgIe: "11111122",
  });
  const segunda = await salvarPessoa(ctx, {
    nome: "  Álvaro   da  Silva ",
    rgIe: "11111123",
  });
  expect(segunda).toHaveProperty("homonimoId", primeira.pessoaId);
  const [linha] = await dbTeste
    .select()
    .from(pessoa)
    .where(
      and(
        eq(pessoa.id, segunda.pessoaId),
        eq(pessoa.escritorioId, BigInt(ctx.escritorioId)),
      ),
    );
  expect(linha.nomeBusca).toBe("ALVARO DA SILVA");
});

it("valida nome obrigatório e permite editar um cadastro antigo sem documento no próprio escritório", async () => {
  const a = await contexto();
  const b = await contexto("pessoas-b");
  const antigo = await criarPessoa(dbTeste, BigInt(a.escritorioId));
  await expect(
    salvarPessoa(b, { id: antigo.id, nome: "Edição" }),
  ).rejects.toMatchObject({ status: 404 });
  await expect(
    salvarPessoa(a, { id: antigo.id, nome: "Edição" }),
  ).resolves.toHaveProperty("pessoaId", antigo.id);
  await expect(
    salvarPessoa(a, { nome: " ", rgIe: "MG1234567890123A" }),
  ).rejects.toMatchObject({ status: 400 });
  await expect(
    salvarPessoa(a, { nome: "Pessoa com RG longo", rgIe: "MG1234567890123A" }),
  ).resolves.not.toHaveProperty("conflito");
});

it("01/RN-PES-092: sincroniza o contato após o commit e avisa quando há falha", async () => {
  const ctx = await contexto();
  const escritorioId = BigInt(ctx.escritorioId);
  const telefone = "19998765432";
  const cadastrosVisiveis: {
    telefone: string | null;
    aceitaMensagens: boolean;
  }[] = [];
  const sincronizar = vi
    .spyOn(contatosApchat, "sincronizarPessoaApchat")
    .mockImplementation(async (_banco, escritorio, pessoaId) => {
      const encontrados = await dbTeste
        .select({
          telefone: pessoa.telefone,
          aceitaMensagens: pessoa.aceitaReceberMensagensWhatsapp,
        })
        .from(pessoa)
        .where(and(eq(pessoa.escritorioId, escritorio), eq(pessoa.id, pessoaId)));
      cadastrosVisiveis.push(...encontrados);
      throw new Error("Provedor fictício indisponível");
    });
  try {
    const resultado = await salvarPessoa(ctx, {
      nome: "Pessoa com telefone",
      rgIe: "11.111.111",
      telefone,
      aceitaReceberMensagensWhatsapp: false,
    });
    expect(sincronizar).toHaveBeenCalledExactlyOnceWith(
      dbTeste,
      escritorioId,
      resultado.pessoaId,
      { agora: ctx.agora, usuarioId: BigInt(ctx.usuario.id) },
    );
    expect(cadastrosVisiveis).toEqual([{ telefone, aceitaMensagens: false }]);
    expect(resultado).toMatchObject({
      avisosContato: ["O cadastro foi salvo. Não foi possível atualizar os contatos no APChat."],
    });
  } finally {
    sincronizar.mockRestore();
  }
});
