import { hash, verify } from "@node-rs/argon2";
import { compare } from "bcryptjs";
import { usuario } from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { eq } from "drizzle-orm";
import type { Contexto } from "../contexto.ts";
import { revogarSessoesUsuario } from "./sessao.service.ts";
import { revogarTokens, type TransacaoAcesso } from "./token.service.ts";

type Credenciais = Pick<
  typeof usuario.$inferSelect,
  "senhaHash" | "senhaAlgoritmo" | "precisaRedefinir"
>;

export function hashSenha(senha: string): Promise<string> {
  return hash(senha, {
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
}

export async function verificarSenha(
  credenciais: Credenciais,
  senha: string,
): Promise<{ ok: boolean; rehash?: string }> {
  const { senhaAlgoritmo, senhaHash, precisaRedefinir } = credenciais;
  if (precisaRedefinir || senhaAlgoritmo === "md5_legado") return { ok: false };
  if (senhaAlgoritmo === "bcrypt_legado") {
    const ok = await compare(senha, senhaHash.replace(/^\$2y\$/, "$2b$")).catch(
      () => false,
    );
    return ok ? { ok, rehash: await hashSenha(senha) } : { ok };
  }
  return {
    ok:
      senhaHash.startsWith("$argon2id$") &&
      (await verify(senhaHash, senha).catch(() => false)),
  };
}

const senhasComuns = new Set([
  "123456789012",
  "1234567890123",
  "12345678901234",
  "1234567890123456",
  "senha12345678",
  "password1234",
  "password12345",
  "password123456",
  "qwerty123456",
  "qwertyuiop123",
  "admin12345678",
  "administrator",
  "iloveyou1234",
]);

export function validarNovaSenha(senha: string): void {
  if (senha.length > 1024)
    throw new ErroNegocio(
      "senha_longa",
      "Use até 1024 caracteres na nova senha",
      422,
    );
  if ([...senha].length < 12)
    throw new ErroNegocio(
      "senha_curta",
      "Use pelo menos 12 caracteres na nova senha",
      422,
    );
  if (senhasComuns.has(senha.trim().toLowerCase()) || /^(.)\1+$/su.test(senha))
    throw new ErroNegocio("senha_comum", "Escolha uma senha menos comum", 422);
}

export async function definirNovaSenha(
  tx: TransacaoAcesso,
  id: bigint,
  nova: string,
  agora: Date,
) {
  await tx
    .update(usuario)
    .set({
      senhaHash: await hashSenha(nova),
      senhaAlgoritmo: "argon2id",
      precisaRedefinir: false,
      atualizadoEm: agora,
      atualizadoPor: id,
    })
    .where(eq(usuario.id, id));
  await revogarTokens(tx, id, agora);
  await revogarSessoesUsuario(tx, id, agora);
}

export async function trocarSenha(
  ctx: Contexto,
  entrada: { atual: string; nova: string },
): Promise<void> {
  validarNovaSenha(entrada.nova);
  const id = BigInt(ctx.usuario.id);
  await ctx.db.transaction(async (tx) => {
    const [conta] = await tx
      .select()
      .from(usuario)
      .where(eq(usuario.id, id))
      .for("update");
    if (!conta?.ativo || !(await verificarSenha(conta, entrada.atual)).ok)
      throw new ErroNegocio("senha_invalida", "Senha atual inválida", 401);
    await definirNovaSenha(tx, id, entrada.nova, ctx.agora);
  });
}
