import type { Banco } from "@curciol/db";
import { usuario } from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, desc, eq, or, sql } from "drizzle-orm";
import { enfileirarMensagem } from "../mensageria/outbox.ts";
import { definirNovaSenha, validarNovaSenha } from "./senha.service.ts";
import { listarEscritoriosDoUsuario } from "./sessao.service.ts";
import { consumirToken, emitirToken, usuarioDoToken } from "./token.service.ts";

const linkInvalido = () =>
  new ErroNegocio("link_expirado", "Este link expirou ou já foi usado", 410);

export async function solicitarRedefinicao(
  db: Banco,
  loginOuEmail: string,
  agora = new Date(),
): Promise<void> {
  const busca = loginOuEmail.trim().toLowerCase();
  const email = sql`lower(${usuario.email})`;
  await db.transaction(async (tx) => {
    const [conta] = await tx
      .select({ id: usuario.id, email: usuario.email })
      .from(usuario)
      .where(
        and(
          eq(usuario.ativo, true),
          or(eq(email, busca), sql`lower(${usuario.login}) = ${busca}`),
        ),
      )
      .orderBy(desc(sql`coalesce(${email} = ${busca}, false)`))
      .limit(1)
      .for("update");
    if (!conta?.email) return;
    // PENDENCIA PEND-017: a recuperação usa o escritório padrão ativo ou o primeiro disponível.
    const [escritorio] = await listarEscritoriosDoUsuario(tx, conta.id);
    if (!escritorio) return;

    const token = await emitirToken(
      tx,
      conta.id,
      "redefinir_senha",
      new Date(agora.getTime() + 3600000),
    );
    const link = new URL("/redefinir-senha/" + token, process.env.APP_URL);
    if (
      !["https:", "http:"].includes(link.protocol) ||
      link.username ||
      link.password
    )
      throw new Error("APP_URL inválida para recuperação de senha.");
    await enfileirarMensagem(tx, {
      escritorioId: Number(escritorio.id),
      canal: "email",
      destino: conta.email,
      protegerPayload: true,
      origem: { tipo: "redefinicao_senha", id: conta.id },
      payload: {
        assunto: "Redefinição de senha do Curciol",
        texto:
          "Acesse o link para redefinir sua senha. O link expira em uma hora.\n" +
          link.href,
        link: link.href,
      },
    });
  });
}

export async function redefinirSenha(
  db: Banco,
  token: string,
  novaSenha: string,
  agora = new Date(),
): Promise<void> {
  const id = await usuarioDoToken(db, token, "redefinir_senha", agora);
  if (id === null) throw linkInvalido();
  await db.transaction(async (tx) => {
    const [conta] = await tx
      .select({ ativo: usuario.ativo })
      .from(usuario)
      .where(eq(usuario.id, id))
      .for("update");
    if (
      !conta?.ativo ||
      !(await consumirToken(tx, id, token, "redefinir_senha", agora))
    )
      throw linkInvalido();
    validarNovaSenha(novaSenha);
    await definirNovaSenha(tx, id, novaSenha, agora);
  });
}
