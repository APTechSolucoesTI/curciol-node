import type { Banco } from "../src/client.ts";
import { sql } from "drizzle-orm";
import { cidade, estado } from "../src/schema/geografia.ts";
import { contrato } from "../src/schema/contratos.ts";
import {
  pessoa,
  pessoaGrupo,
  pessoaPapelTipo,
  tipoPessoa,
  tipoProfissional,
} from "../src/schema/pessoas.ts";
import { escritorio } from "../src/schema/plataforma.ts";
import { usuario } from "../src/schema/usuario.ts";

type Entrada = typeof escritorio.$inferInsert;

export async function criarContratoTeste(
  db: Banco,
  escritorioId: bigint,
  dados: Partial<typeof contrato.$inferInsert> = {},
) {
  const [registro] = await db
    .insert(contrato)
    .values({
      numero: "0000001/2026",
      objeto: "Contrato de teste",
      ...dados,
      escritorioId,
    })
    .returning();
  return registro;
}

export async function garantirUsuarioTeste(
  db: Banco,
  id: number,
): Promise<void> {
  await db
    .insert(usuario)
    .values({
      id: BigInt(id),
      nome: "Usuário de teste",
      login: "fixture-" + id,
      senhaHash: "hash-de-fixture",
    })
    .onConflictDoNothing({ target: usuario.id });
}

export async function criarEscritorio(
  db: Banco,
  sobrescrever: Partial<Entrada> = {},
) {
  if (sobrescrever.cidadeId === undefined) await garantirCidadeTeste(db);
  const [registro] = await db
    .insert(escritorio)
    .values({
      codigo: "escritorio-teste",
      nome: "Escritório de Teste",
      cidadeId: 1n,
      cnpj: "00000000000000",
      telefone: "11900000000",
      email: "escritorio@example.test",
      endereco: "Rua de Teste",
      bairro: "Bairro de Teste",
      cep: "00000000",
      ...sobrescrever,
    })
    .returning();

  return registro;
}

export async function garantirCidadeTeste(db: Banco): Promise<void> {
  await db
    .insert(estado)
    .values({ id: 1n, nome: "São Paulo", sigla: "SP", codigoIbge: "35" })
    .onConflictDoNothing();
  await db
    .insert(cidade)
    .values({ id: 1n, estadoId: 1n, nome: "Campinas", codigoIbge: "3509502" })
    .onConflictDoNothing();
  await db.execute(sql`
    select setval(pg_get_serial_sequence('estado', 'id'),
      greatest((select max(id) from estado), (select last_value from estado_id_seq)), true),
      setval(pg_get_serial_sequence('cidade', 'id'),
      greatest((select max(id) from cidade), (select last_value from cidade_id_seq)), true)
  `);
}

type DadosPessoa = Partial<Omit<typeof pessoa.$inferInsert, "escritorioId">>;

export async function criarPessoa(
  db: Banco,
  escritorioId: bigint,
  dados: DadosPessoa = {},
) {
  const [tipo] = await db
    .insert(tipoPessoa)
    .values({ escritorioId, nome: "Física", sigla: "PF" })
    .onConflictDoUpdate({
      target: [tipoPessoa.escritorioId, tipoPessoa.sigla],
      set: { nome: "Física" },
    })
    .returning({ id: tipoPessoa.id });
  const [registro] = await db
    .insert(pessoa)
    .values({
      escritorioId,
      tipoPessoaId: tipo.id,
      nome: "Pessoa de Teste",
      ...dados,
    })
    .returning();
  return registro;
}

async function vincularPapel(
  db: Banco,
  registro: typeof pessoa.$inferSelect,
  codigo: string,
  nome: string,
) {
  const { escritorioId, id: pessoaId } = registro;
  const [papel] = await db
    .insert(pessoaPapelTipo)
    .values({ escritorioId, codigo, nome })
    .onConflictDoUpdate({
      target: [pessoaPapelTipo.escritorioId, pessoaPapelTipo.codigo],
      set: { nome },
    })
    .returning({ id: pessoaPapelTipo.id });
  await db
    .insert(pessoaGrupo)
    .values({ escritorioId, pessoaId, grupoId: papel.id });
}

export async function criarCliente(
  db: Banco,
  escritorioId: bigint,
  dados: DadosPessoa = {},
) {
  const registro = await criarPessoa(db, escritorioId, dados);
  await vincularPapel(db, registro, "cliente", "Cliente");
  return registro;
}

export async function criarProfissional(
  db: Banco,
  escritorioId: bigint,
  dados: DadosPessoa = {},
) {
  const [tipo] = await db
    .insert(tipoProfissional)
    .values({ escritorioId, nome: "Advogado", exigeRegistro: true })
    .onConflictDoUpdate({
      target: [tipoProfissional.escritorioId, tipoProfissional.nome],
      set: { exigeRegistro: true },
    })
    .returning({ id: tipoProfissional.id });
  const registro = await criarPessoa(db, escritorioId, {
    tipoProfissionalId: tipo.id,
    orgaoRegistroProfissional: "OAB/SP",
    registroProfissional: "123456",
    ...dados,
  });
  await vincularPapel(db, registro, "profissional", "Profissional");
  return registro;
}
