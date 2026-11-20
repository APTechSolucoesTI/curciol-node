import type { Banco } from "@curciol/db";
import { usuario } from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { eq } from "drizzle-orm";
import { generateSecret, generateURI, verify } from "otplib";
import type { Contexto } from "../contexto.ts";
import { cifrar, decifrar } from "../cripto.ts";
import { revogarSessoesUsuario } from "./sessao.service.ts";
import {
  consumirToken,
  emitirToken,
  revogarTokens,
  usuarioDoToken,
  type TransacaoAcesso,
} from "./token.service.ts";

type Conta = typeof usuario.$inferSelect;
type Autorizacao = Contexto | { db: Banco; token: string; agora: Date };

export async function verificarCodigoTotp(
  conta: Conta,
  codigo: string,
  agora: Date,
) {
  if (!conta.totpSegredoCifrado || !/^\d{6}$/.test(codigo)) return null;
  const resultado = await verify({
    secret: decifrar(conta.totpSegredoCifrado),
    token: codigo,
    epoch: Math.floor(agora.getTime() / 1000),
    afterTimeStep: conta.totpUltimoPasso ?? undefined,
    epochTolerance: 30,
  });
  return resultado.valid && "timeStep" in resultado ? resultado.timeStep : null;
}

export async function autorizarConfiguracaoTotp(
  tx: TransacaoAcesso,
  id: bigint,
  agora: Date,
) {
  await revogarTokens(tx, id, agora, ["configurar_totp"]);
  await tx
    .update(usuario)
    .set({
      totpSegredoCifrado: cifrar(generateSecret()),
      totpUltimoPasso: null,
    })
    .where(eq(usuario.id, id));
  return emitirToken(
    tx,
    id,
    "configurar_totp",
    new Date(agora.getTime() + 10 * 60000),
  );
}

function sessaoNecessaria() {
  return new ErroNegocio("sem_sessao", "Sessão necessária", 401);
}

async function comConta<T>(
  autorizacao: Autorizacao,
  executar: (tx: TransacaoAcesso, conta: Conta) => Promise<T>,
) {
  const { db, agora } = autorizacao;
  const id =
    "token" in autorizacao
      ? await usuarioDoToken(db, autorizacao.token, "configurar_totp", agora)
      : BigInt(autorizacao.usuario.id);
  if (id === null) throw sessaoNecessaria();
  return db.transaction(async (tx) => {
    const [conta] = await tx
      .select()
      .from(usuario)
      .where(eq(usuario.id, id))
      .for("update");
    if (!conta?.ativo || conta.precisaRedefinir) throw sessaoNecessaria();
    if (
      "token" in autorizacao &&
      (await usuarioDoToken(
        tx,
        autorizacao.token,
        "configurar_totp",
        agora,
      )) !== id
    )
      throw sessaoNecessaria();
    if (conta.totpAtivo)
      throw new ErroNegocio(
        "totp_ja_configurado",
        "A autenticação em dois fatores já está ativa",
        409,
      );
    return executar(tx, conta);
  });
}

export function iniciarTotp(autorizacao: Autorizacao): Promise<string> {
  return comConta(autorizacao, async (tx, conta) => {
    const secret = conta.totpSegredoCifrado
      ? decifrar(conta.totpSegredoCifrado)
      : generateSecret();
    if (!conta.totpSegredoCifrado)
      await tx
        .update(usuario)
        .set({ totpSegredoCifrado: cifrar(secret) })
        .where(eq(usuario.id, conta.id));
    return generateURI({ issuer: "Curciol", label: conta.login, secret });
  });
}

export function confirmarTotp(
  autorizacao: Autorizacao,
  codigo: string,
): Promise<void> {
  return comConta(autorizacao, async (tx, conta) => {
    const { agora } = autorizacao;
    const passo = await verificarCodigoTotp(conta, codigo, agora);
    if (passo === null)
      throw new ErroNegocio(
        "totp_invalido",
        "Código de autenticação inválido",
        401,
      );
    if (
      "token" in autorizacao &&
      !(await consumirToken(
        tx,
        conta.id,
        autorizacao.token,
        "configurar_totp",
        agora,
      ))
    )
      throw sessaoNecessaria();
    await tx
      .update(usuario)
      .set({
        totpAtivo: true,
        totpUltimoPasso: passo,
        atualizadoEm: agora,
        atualizadoPor: conta.id,
      })
      .where(eq(usuario.id, conta.id));
    await revogarTokens(tx, conta.id, agora, ["configurar_totp"]);
    await revogarSessoesUsuario(tx, conta.id, agora);
  });
}
