import type { Banco } from "../src/client.ts";
import { escritorio } from "../src/schema/plataforma.ts";
import { usuario } from "../src/schema/usuario.ts";

type Entrada = typeof escritorio.$inferInsert;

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
