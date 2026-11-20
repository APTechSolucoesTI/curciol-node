import { isIP } from "node:net";
import type { Banco } from "@curciol/db";
import { loginTentativa, usuario } from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, eq, gt, sql } from "drizzle-orm";
import { verify } from "otplib";
import { decifrar } from "../cripto.ts";
import { hashSenha, verificarSenha } from "./senha.service.ts";
import {
  codigosDeGrupo,
  criarSessaoEquipe,
  listarEscritoriosDoUsuario,
} from "./sessao.service.ts";

type Entrada = {
  login: string;
  senha: string;
  totp?: string;
  ip: string;
  ua: string;
};
type ResultadoLogin = {
  sessaoToken?: string;
  escritorios: { id: number; nome: string }[];
  exige2fa?: true;
};
type Tx = Parameters<Parameters<Banco["transaction"]>[0]>[0];

async function limiteAtingido(
  tx: Tx,
  identificador: string,
  ip: string,
  agora: Date,
) {
  // Primeiro IP, depois login para serializar incrementos em ambos os limites.
  await tx.execute(
    sql`select pg_advisory_xact_lock(40201, hashtext(host(${ip}::inet)))`,
  );
  await tx.execute(
    sql`select pg_advisory_xact_lock(40202, hashtext(${identificador}))`,
  );
  const recentes = and(
    eq(loginTentativa.sucesso, false),
    gt(loginTentativa.criadoEm, new Date(agora.getTime() - 15 * 60000)),
  );
  const [falhasLogin] = await tx
    .select({ total: sql<number>`count(*)`.mapWith(Number) })
    .from(loginTentativa)
    .where(and(recentes, eq(loginTentativa.identificador, identificador)));
  if (falhasLogin.total >= 10) return true;
  const [falhasIp] = await tx
    .select({ total: sql<number>`count(*)`.mapWith(Number) })
    .from(loginTentativa)
    .where(and(recentes, eq(loginTentativa.ip, ip)));
  return falhasIp.total >= 100;
}

async function verificarSegundoFator(
  conta: typeof usuario.$inferSelect,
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

export async function login(
  db: Banco,
  entrada: Entrada,
  agora = new Date(),
): Promise<ResultadoLogin> {
  const identificador = entrada.login.trim().toLowerCase();
  const ip = isIP(entrada.ip) ? entrada.ip : "0.0.0.0";
  const autenticado = await db.transaction(
    async (tx): Promise<ResultadoLogin | null> => {
      if (await limiteAtingido(tx, identificador, ip, agora)) return null;

      const registrar = async (sucesso: boolean) => {
        await tx
          .insert(loginTentativa)
          .values({ identificador, ip, sucesso, criadoEm: agora });
      };
      const [conta] = await tx
        .select()
        .from(usuario)
        .where(sql`lower(${usuario.login}) = ${identificador}`)
        .for("update");
      const valida =
        conta?.ativo && (await verificarSenha(conta, entrada.senha));
      if (!valida || !valida.ok) {
        if (
          !conta?.ativo ||
          conta.precisaRedefinir ||
          conta.senhaAlgoritmo === "md5_legado"
        )
          await hashSenha(entrada.senha);
        if (conta?.senhaAlgoritmo === "md5_legado" && !conta.precisaRedefinir)
          await tx
            .update(usuario)
            .set({ precisaRedefinir: true })
            .where(eq(usuario.id, conta.id));
        await registrar(false);
        return null;
      }

      let passo: number | undefined;
      const perfis = conta.totpAtivo
        ? undefined
        : await codigosDeGrupo(tx, conta.id);
      if (
        conta.totpAtivo ||
        perfis?.has("admin") ||
        perfis?.has("financeiro")
      ) {
        // PENDENCIA PEND-015: a tarefa 02.3 completa o primeiro cadastro do TOTP.
        if (!entrada.totp) return { exige2fa: true, escritorios: [] };
        const verificado = conta.totpAtivo
          ? await verificarSegundoFator(conta, entrada.totp, agora)
          : null;
        if (verificado === null) {
          await registrar(false);
          return null;
        }
        passo = verificado;
      }

      const escritorios = await listarEscritoriosDoUsuario(tx, conta.id);
      if (!escritorios.length) {
        await registrar(false);
        return null;
      }
      await tx
        .update(usuario)
        .set({
          ultimoAcessoEm: agora,
          totpUltimoPasso: passo,
          ...(valida.rehash
            ? { senhaHash: valida.rehash, senhaAlgoritmo: "argon2id" }
            : {}),
        })
        .where(eq(usuario.id, conta.id));

      const sessaoToken = await criarSessaoEquipe(
        tx,
        {
          usuarioId: conta.id,
          escritorioId: escritorios.length === 1 ? escritorios[0].id : null,
          ip,
          userAgent: entrada.ua.slice(0, 512),
        },
        agora,
      );
      await registrar(true);
      return {
        sessaoToken,
        escritorios: escritorios.map(({ id, nome }) => ({
          id: Number(id),
          nome,
        })),
      };
    },
  );
  if (!autenticado)
    throw new ErroNegocio(
      "credenciais_invalidas",
      "Usuário ou senha inválidos",
      401,
    );
  return autenticado;
}
