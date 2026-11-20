import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { eq } from "drizzle-orm";
import { criarDb } from "../packages/db/src/client.ts";
import {
  escritorio,
  grupo,
  usuario,
  usuarioEscritorio,
  usuarioGrupo,
} from "../packages/db/src/schema/index.ts";
import { hashSenha } from "../packages/core/src/acesso/senha.service.ts";
import {
  criarSessaoEquipe,
  csrfDaSessao,
} from "../packages/core/src/acesso/sessao.service.ts";
import { urlBancoE2e } from "./ambiente";

export async function prepararConta(page?: Page, duasUnidades = false) {
  const db = criarDb(urlBancoE2e());
  const suffix = randomUUID().slice(0, 8);
  const login = "fixture-" + suffix;
  const senha = "senha segura de fixture " + suffix;
  try {
    const resultado = await db.transaction(async (tx) => {
      const dados = {
        codigo: login,
        nome: "Unidade " + suffix,
        cidadeId: 1n,
        cnpj: "11222333000181",
        telefone: "19988887777",
        email: login + "@example.test",
        endereco: "Rua de teste",
        bairro: "Centro",
        cep: "13000000",
      };
      const [unidade] = await tx.insert(escritorio).values(dados).returning();
      const outras = duasUnidades
        ? await tx
            .insert(escritorio)
            .values({
              ...dados,
              codigo: login + "-outra",
              nome: "Unidade secundária " + suffix,
            })
            .returning()
        : [];
      const [conta] = await tx
        .insert(usuario)
        .values({
          nome: login,
          login,
          senhaHash: await hashSenha(senha),
          email: dados.email,
        })
        .returning();
      await tx.insert(usuarioEscritorio).values(
        [unidade, ...outras].map(({ id }) => ({
          usuarioId: conta.id,
          escritorioId: id,
        })),
      );
      let token: string | undefined;
      if (page) {
        const [admin] = await tx
          .select()
          .from(grupo)
          .where(eq(grupo.codigo, "admin"));
        await tx
          .insert(usuarioGrupo)
          .values({ usuarioId: conta.id, grupoId: admin.id });
        await tx
          .update(usuario)
          .set({ totpAtivo: true })
          .where(eq(usuario.id, conta.id));
        token = await criarSessaoEquipe(
          tx,
          {
            usuarioId: conta.id,
            escritorioId: unidade.id,
            ip: "127.0.0.1",
            userAgent: "Fixture de navegador",
          },
          new Date(),
        );
      }
      return { login, senha, token, unidade, conta, outras };
    });
    if (page && resultado.token) {
      await page.context().addCookies([
        {
          name: "sid",
          value: resultado.token,
          url: "http://127.0.0.1:3102",
          httpOnly: true,
          secure: true,
          sameSite: "Lax",
        },
        {
          name: "curciol_csrf",
          value: csrfDaSessao(resultado.token),
          url: "http://127.0.0.1:3102",
          secure: true,
          sameSite: "Lax",
        },
      ]);
    }
    return resultado;
  } finally {
    await db.$client.end({ timeout: 2 });
  }
}
