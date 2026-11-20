import {
  classificacoesContraparteDados,
  pessoa,
  pessoaContato,
  pessoaRepresentantesLegais,
  tokenUsoUnico,
} from "@curciol/db/schema";
import { eq } from "drizzle-orm";
import { expect, it, vi } from "vitest";
import {
  criarEscritorio,
  garantirUsuarioTeste,
} from "../../db/test/fixtures.ts";
import { dbTeste } from "../../db/test/setup.ts";
import type { Contexto } from "../src/contexto.ts";
import {
  adicionarPapelPessoa,
  salvarPessoa,
} from "../src/pessoas/pessoa.service.ts";
import {
  inativarClassificacaoContraparte,
  inativarPessoa,
} from "../src/pessoas/inativacao.service.ts";

async function contexto(codigo = "inativacao"): Promise<Contexto> {
  const unidade = await criarEscritorio(dbTeste, { codigo });
  await garantirUsuarioTeste(dbTeste, 1);
  return {
    db: dbTeste,
    escritorioId: Number(unidade.id),
    usuario: { id: 1, nome: "Teste", isAdmin: true, isSocio: false },
    permissoes: new Set(),
    agora: new Date("2026-11-20T12:00:00Z"),
    requestId: "pessoa-inativacao",
  };
}

const ana = {
  nome: "ANA",
  cpfCnpj: "111.444.777-35",
  papel: "cliente" as const,
  telefone: "19998765432",
};

it("01/RN-PES-070: inativa após o último papel, informa vínculos e libera documento e telefone", async () => {
  const ctx = await contexto();
  const outro = await contexto("outro");
  const { pessoaId } = await salvarPessoa(ctx, ana);
  const rep = await salvarPessoa(ctx, { nome: "BIA", rgIe: "12345678" });
  const escritorioId = BigInt(ctx.escritorioId);
  await dbTeste.insert(pessoaRepresentantesLegais).values({
    escritorioId,
    pessoaJuridicaId: pessoaId,
    representanteId: rep.pessoaId,
    descricao: "Mãe",
    principal: true,
  });
  await expect(
    inativarPessoa(outro, pessoaId, "cliente"),
  ).rejects.toMatchObject({ status: 404 });
  await adicionarPapelPessoa(ctx, pessoaId, "fornecedor");
  await expect(
    inativarPessoa(ctx, pessoaId, "fornecedor"),
  ).resolves.toMatchObject({ inativada: false });
  const resultado = await inativarPessoa(ctx, pessoaId, "cliente");
  expect(resultado).toMatchObject({
    inativada: true,
    usos: ["representantes legais"],
  });
  expect(await inativarPessoa(ctx, pessoaId, "cliente")).toEqual(resultado);
  expect(
    await dbTeste.select().from(pessoa).where(eq(pessoa.id, pessoaId)),
  ).toMatchObject([{ excluidoEm: ctx.agora, email: null, telefone: null }]);
  expect(
    await dbTeste
      .select()
      .from(pessoaContato)
      .where(eq(pessoaContato.pessoaId, pessoaId)),
  ).toMatchObject([{ telefone: ana.telefone, principal: false }]);
  await expect(salvarPessoa(ctx, ana)).resolves.not.toHaveProperty("conflito");
});

it("01/RN-PES-072: protege a classificação de parte contrária em uso e inativa a classificação livre", async () => {
  const ctx = await contexto();
  const escritorioId = BigInt(ctx.escritorioId);
  const [emUso, livre] = await dbTeste
    .insert(classificacoesContraparteDados)
    .values([
      { escritorioId, nome: "Em uso" },
      { escritorioId, nome: "Livre" },
    ])
    .returning();
  await salvarPessoa(ctx, {
    ...ana,
    papel: "contraparte",
    classificacoesIds: [emUso.id],
  });
  await expect(
    inativarClassificacaoContraparte(ctx, emUso.id),
  ).rejects.toMatchObject({ status: 409 });
  await inativarClassificacaoContraparte(ctx, livre.id);
  await expect(
    salvarPessoa(ctx, {
      nome: "BIA",
      rgIe: "12345678",
      papel: "contraparte",
      classificacoesIds: [livre.id],
    }),
  ).rejects.toMatchObject({ status: 404 });
});

it("01/RN-PES-080 e 01/RN-PES-081: somente o cadastro do cliente confirma a retirada com lembretes pendentes", async () => {
  const ctx = await contexto();
  const { pessoaId } = await salvarPessoa(ctx, {
    ...ana,
    aceitaReceberMensagensWhatsapp: true,
  });
  const lembretes = {
    contarPendentes: vi.fn(async () => 2),
    cancelarPendentes: vi.fn(async () => {}),
  };
  const dados = { ...ana, id: pessoaId, aceitaReceberMensagensWhatsapp: false };
  await expect(
    salvarPessoa(
      ctx,
      { ...dados, papel: "contraparte", confirmarRetiradaConsentimento: true },
      lembretes,
    ),
  ).rejects.toMatchObject({ codigo: "retirar_consentimento_no_cliente" });
  await expect(salvarPessoa(ctx, dados, lembretes)).rejects.toMatchObject({
    codigo: "confirmar_retirada_consentimento",
    quantidade: 2,
  });
  expect(lembretes.cancelarPendentes).not.toHaveBeenCalled();
  expect(
    await dbTeste.select().from(pessoa).where(eq(pessoa.id, pessoaId)),
  ).toMatchObject([{ aceitaReceberMensagensWhatsapp: true }]);
  await salvarPessoa(
    ctx,
    { ...dados, confirmarRetiradaConsentimento: true },
    lembretes,
  );
  expect(lembretes.cancelarPendentes).toHaveBeenCalledTimes(1);
  expect(lembretes.cancelarPendentes).toHaveBeenCalledWith(
    expect.anything(),
    BigInt(ctx.escritorioId),
    pessoaId,
    expect.stringContaining("autorização"),
  );
  expect(
    await dbTeste.select().from(pessoa).where(eq(pessoa.id, pessoaId)),
  ).toMatchObject([{ aceitaReceberMensagensWhatsapp: false }]);
});

it("01/RN-PES-006: cadastros de parte contrária e representante não emitem credenciais do portal", async () => {
  const ctx = await contexto();
  await salvarPessoa(ctx, { ...ana, papel: "contraparte" });
  await salvarPessoa(ctx, {
    nome: "Representante",
    rgIe: "12345678",
    papel: "representante_legal",
  });
  expect(await dbTeste.select().from(tokenUsoUnico)).toEqual([]);
});
