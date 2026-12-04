import {
  classificacoes,
  classificacoesCliente,
  pessoa,
  pessoaEndereco,
  pessoaEspecialidade,
  pessoaGrupo,
  pessoaPapelTipo,
  pessoaRepresentantesLegais,
  especialidade,
  tipoProfissional,
  usuario,
  usuarioEscritorio,
} from "@curciol/db/schema";
import { and, asc, eq } from "drizzle-orm";
import { expect, it } from "vitest";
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

async function contexto(codigo = "papeis-a"): Promise<Contexto> {
  const unidade = await criarEscritorio(dbTeste, { codigo });
  await garantirUsuarioTeste(dbTeste, 1);
  await dbTeste
    .insert(usuarioEscritorio)
    .values({ usuarioId: 1n, escritorioId: unidade.id });
  return {
    db: dbTeste,
    escritorioId: Number(unidade.id),
    requestId: "teste-papeis",
    agora: new Date("2026-11-20T09:00:00Z"),
    usuario: { id: 1, isAdmin: true, isSocio: false, nome: "Teste" },
    permissoes: new Set(),
  };
}

const ana = { nome: "Ana", rgIe: "11.111.111" };
const bia = { nome: "Bia", rgIe: "22.222.222" };

function papeis(ctx: Contexto, id: bigint) {
  return dbTeste
    .select({ codigo: pessoaPapelTipo.codigo, cor: pessoaGrupo.cor })
    .from(pessoaGrupo)
    .innerJoin(
      pessoaPapelTipo,
      and(
        eq(pessoaPapelTipo.id, pessoaGrupo.grupoId),
        eq(pessoaPapelTipo.escritorioId, pessoaGrupo.escritorioId),
      ),
    )
    .where(
      and(
        eq(pessoaGrupo.escritorioId, BigInt(ctx.escritorioId)),
        eq(pessoaGrupo.pessoaId, id),
      ),
    )
    .orderBy(asc(pessoaPapelTipo.codigo));
}

it("01/RN-PES-010 e 01/RN-PES-011: novo cliente e adição explícita de parceiro implicam os papéis corretos", async () => {
  const ctx = await contexto();
  const outra = await contexto("papeis-b");
  const { pessoaId } = await salvarPessoa(ctx, { ...ana, papel: "cliente" });
  await salvarPessoa(ctx, { ...ana, id: pessoaId, papel: "contraparte" });
  expect(await papeis(ctx, pessoaId)).toEqual([
    { codigo: "cliente", cor: "#ffffff" },
  ]);
  await Promise.all([
    adicionarPapelPessoa(ctx, pessoaId, "parceiro"),
    adicionarPapelPessoa(ctx, pessoaId, "parceiro"),
  ]);
  expect((await papeis(ctx, pessoaId)).map((p) => p.codigo)).toEqual([
    "cliente",
    "fornecedor",
    "parceiro",
  ]);
  await expect(
    adicionarPapelPessoa(outra, pessoaId, "fornecedor"),
  ).rejects.toMatchObject({ status: 404 });
});

it("01/RN-PES-012, 01/RN-PES-060 e 01/RN-PES-061: representante PF recebe papel e a grade exige exatamente um principal", async () => {
  const ctx = await contexto();
  const rep = await salvarPessoa(ctx, { ...ana, telefone: "19998765432" });
  const pj = await salvarPessoa(ctx, {
    nome: "Pessoa Jurídica",
    cpfCnpj: "11.222.333/0001-81",
  });
  const vinculo = {
    representanteId: rep.pessoaId,
    descricao: "Mãe",
    principal: true,
  };
  await expect(
    salvarPessoa(ctx, {
      ...bia,
      papel: "cliente",
      representantes: [{ ...vinculo, principal: false }],
    }),
  ).rejects.toMatchObject({ codigo: "representante_principal_invalido" });
  await expect(
    salvarPessoa(ctx, {
      ...bia,
      papel: "cliente",
      representantes: [{ ...vinculo, representanteId: pj.pessoaId }],
    }),
  ).rejects.toMatchObject({ codigo: "representante_pessoa_fisica" });
  const { pessoaId } = await salvarPessoa(ctx, {
    ...bia,
    papel: "cliente",
    representantes: [vinculo],
  });
  expect(await papeis(ctx, rep.pessoaId)).toMatchObject([
    { codigo: "representante_legal" },
  ]);
  expect(
    await dbTeste
      .select()
      .from(pessoaRepresentantesLegais)
      .where(eq(pessoaRepresentantesLegais.pessoaJuridicaId, pessoaId)),
  ).toMatchObject([vinculo]);
});

it("01/RN-PES-013: substitui apenas as classificações da pessoa e do escritório", async () => {
  const ctx = await contexto();
  const outra = await contexto("papeis-b");
  const [local] = await dbTeste
    .insert(classificacoes)
    .values({
      escritorioId: BigInt(ctx.escritorioId),
      nome: "Servidor público",
    })
    .returning();
  const [externa] = await dbTeste
    .insert(classificacoes)
    .values({ escritorioId: BigInt(outra.escritorioId), nome: "Externa" })
    .returning();
  await expect(
    salvarPessoa(ctx, {
      ...ana,
      papel: "cliente",
      classificacoesIds: [externa.id],
    }),
  ).rejects.toMatchObject({ status: 404 });
  const { pessoaId } = await salvarPessoa(ctx, {
    ...ana,
    papel: "cliente",
    classificacoesIds: [local.id, local.id],
  });
  expect(
    await dbTeste
      .select()
      .from(classificacoesCliente)
      .where(eq(classificacoesCliente.pessoaId, pessoaId)),
  ).toMatchObject([{ classificacoesId: local.id }]);
  await salvarPessoa(ctx, {
    ...ana,
    id: pessoaId,
    papel: "cliente",
    classificacoesIds: [],
  });
  expect(
    await dbTeste
      .select()
      .from(classificacoesCliente)
      .where(eq(classificacoesCliente.pessoaId, pessoaId)),
  ).toEqual([]);
});

it("01/RN-PES-031, 01/RN-PES-032, 01/RN-PES-033 e 01/RN-PES-034: profissional exige tipo, registro quando configurado e usuário exclusivo", async () => {
  const ctx = await contexto();
  const escritorioId = BigInt(ctx.escritorioId);
  const [tipo] = await dbTeste
    .insert(tipoProfissional)
    .values({ escritorioId, nome: "Atua com registro", exigeRegistro: true })
    .returning();
  const [especial] = await dbTeste
    .insert(especialidade)
    .values({ escritorioId, descricao: "Direito Civil" })
    .returning();
  const profissional = {
    ...ana,
    papel: "profissional" as const,
    tipoProfissionalId: tipo.id,
    usuarioId: 1n,
  };
  await expect(salvarPessoa(ctx, profissional)).rejects.toMatchObject({
    codigo: "registro_profissional_obrigatorio",
  });
  const dados = {
    ...profissional,
    registroProfissional: "123",
    orgaoRegistroProfissional: "OAB/SP",
    especialidadesIds: [especial.id],
    corProfissional: "#257795",
  };
  const { pessoaId } = await salvarPessoa(ctx, dados);
  expect(await papeis(ctx, pessoaId)).toEqual([
    { codigo: "fornecedor", cor: "#ffffff" },
    { codigo: "parceiro", cor: "#ffffff" },
    { codigo: "profissional", cor: "#257795" },
  ]);
  expect(
    await dbTeste.select().from(usuario).where(eq(usuario.id, 1n)),
  ).toMatchObject([{ pessoaId }]);
  expect(
    await dbTeste
      .select()
      .from(pessoaEspecialidade)
      .where(eq(pessoaEspecialidade.pessoaId, pessoaId)),
  ).toMatchObject([{ especialidadeId: especial.id }]);
  await expect(
    salvarPessoa(ctx, { ...dados, ...bia, registroProfissional: "456" }),
  ).rejects.toMatchObject({ codigo: "usuario_profissional_em_uso" });
  await salvarPessoa(ctx, {
    ...ana,
    id: pessoaId,
    papel: "profissional",
    especialidadesIds: [],
  });
  expect(
    await dbTeste
      .select()
      .from(pessoaEspecialidade)
      .where(eq(pessoaEspecialidade.pessoaId, pessoaId)),
  ).toEqual([]);
});

it("01/RN-PES-052: edita o cadastro preservando o CEP que já existia no legado", async () => {
  const ctx = await contexto();
  const { pessoaId } = await salvarPessoa(ctx, ana);
  const endereco = {
    cidadeId: 1n,
    cep: "1234567",
    rua: "Rua A",
    bairro: "Centro",
    numero: "10",
    principal: true,
  };
  const [anterior] = await dbTeste
    .insert(pessoaEndereco)
    .values({
      ...endereco,
      pessoaId,
      escritorioId: BigInt(ctx.escritorioId),
    })
    .returning();
  await expect(
    salvarPessoa(ctx, { ...ana, id: pessoaId, enderecos: [endereco] }),
  ).rejects.toMatchObject({ codigo: "endereco_invalido" });
  await expect(
    salvarPessoa(ctx, {
      ...ana,
      id: pessoaId,
      enderecos: [{ ...endereco, id: anterior.id, cep: "1" }],
    }),
  ).rejects.toMatchObject({ codigo: "endereco_invalido" });
  await salvarPessoa(ctx, {
    ...ana,
    id: pessoaId,
    enderecos: [{ ...endereco, id: anterior.id, numero: "11" }],
  });
  expect(
    await dbTeste
      .select()
      .from(pessoaEndereco)
      .where(eq(pessoaEndereco.pessoaId, pessoaId)),
  ).toMatchObject([{ cep: "1234567", numero: "11" }]);
});

it("01/RN-PES-052: grade com endereço exige exatamente um principal", async () => {
  const ctx = await contexto();
  const endereco = {
    cidadeId: 1n,
    cep: "13010-001",
    rua: "Rua A",
    bairro: "Centro",
    numero: "10",
    principal: true,
  };
  await expect(
    salvarPessoa(ctx, {
      ...ana,
      enderecos: [{ ...endereco, principal: false }],
    }),
  ).rejects.toMatchObject({ codigo: "endereco_principal_invalido" });
  await expect(
    salvarPessoa(ctx, {
      ...ana,
      enderecos: [endereco, { ...endereco, numero: "11" }],
    }),
  ).rejects.toMatchObject({ codigo: "endereco_principal_invalido" });
  const { pessoaId } = await salvarPessoa(ctx, {
    ...ana,
    enderecos: [endereco],
  });
  expect(
    await dbTeste
      .select()
      .from(pessoaEndereco)
      .where(eq(pessoaEndereco.pessoaId, pessoaId)),
  ).toMatchObject([{ cep: "13010001", principal: true }]);
  await salvarPessoa(ctx, { ...ana, id: pessoaId, enderecos: [] });
  expect(
    await dbTeste
      .select()
      .from(pessoaEndereco)
      .where(eq(pessoaEndereco.pessoaId, pessoaId)),
  ).toEqual([]);
  expect(
    await dbTeste.select().from(pessoa).where(eq(pessoa.id, pessoaId)),
  ).toHaveLength(1);
});

it("01/RN-PES-032: permite trocar o usuário vinculado e protege referências de outro escritório", async () => {
  const ctx = await contexto();
  const outro = await contexto("papeis-b");
  const escritorioId = BigInt(ctx.escritorioId);
  const [externo] = await dbTeste
    .insert(tipoProfissional)
    .values({
      escritorioId: BigInt(outro.escritorioId),
      nome: "Outro escritório",
    })
    .returning();
  const [tipo] = await dbTeste
    .insert(tipoProfissional)
    .values({
      escritorioId,
      nome: "Tipo sem registro",
    })
    .returning();
  await expect(
    salvarPessoa(ctx, {
      ...ana,
      papel: "profissional",
      tipoProfissionalId: externo.id,
      usuarioId: 1n,
    }),
  ).rejects.toMatchObject({ status: 404 });
  const { pessoaId } = await salvarPessoa(ctx, {
    ...ana,
    papel: "profissional",
    tipoProfissionalId: tipo.id,
    usuarioId: 1n,
  });
  await garantirUsuarioTeste(dbTeste, 2);
  await dbTeste
    .insert(usuarioEscritorio)
    .values({ escritorioId, usuarioId: 2n });
  await expect(
    dbTeste.update(usuario).set({ pessoaId }).where(eq(usuario.id, 2n)),
  ).rejects.toMatchObject({ cause: { code: "23505" } });
  await salvarPessoa(ctx, {
    ...ana,
    id: pessoaId,
    papel: "profissional",
    usuarioId: 2n,
  });
  expect(
    await dbTeste
      .select({ id: usuario.id, pessoaId: usuario.pessoaId })
      .from(usuario)
      .orderBy(asc(usuario.id)),
  ).toEqual([
    { id: 1n, pessoaId: null },
    { id: 2n, pessoaId },
  ]);
});
