import { isIP } from "node:net";
import type { Banco } from "@curciol/db";
import { loginTentativa, usuario } from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { eq, sql } from "drizzle-orm";
import { limiteAtingido } from "./limite-login.ts";
import {
  autorizarConfiguracaoTotp,
  verificarCodigoTotp,
} from "./totp.service.ts";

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
  configurar2fa?: true;
  configuracaoTotpToken?: string;
};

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
      if (perfis?.has("admin") || perfis?.has("financeiro")) {
        const configuracaoTotpToken = await autorizarConfiguracaoTotp(
          tx,
          conta.id,
          agora,
        );
        return {
          exige2fa: true,
          configurar2fa: true,
          configuracaoTotpToken,
          escritorios: [],
        };
      }
      if (conta.totpAtivo) {
        if (!entrada.totp) return { exige2fa: true, escritorios: [] };
        const verificado = await verificarCodigoTotp(
          conta,
          entrada.totp,
          agora,
        );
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
