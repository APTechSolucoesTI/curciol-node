import {
  grupo,
  usuario,
  usuarioEscritorio,
  usuarioGrupo,
} from "@curciol/db/schema";
import { hashSenha } from "@curciol/core/acesso";
import { afterEach, expect, it, vi } from "vitest";
import { criarEscritorio } from "../../../packages/db/test/fixtures.ts";
import { dbTeste } from "../../../packages/db/test/setup.ts";
import { criarAcessoApi } from "../src/lib/api/acesso";
import { criarApiEscritorios } from "../src/lib/api/escritorios";
import { criarResolvedorSessao } from "../src/lib/api/sessao";

afterEach(() => vi.unstubAllEnvs());

it("13/RN-SEG-006: autentica com cookies seguros e protege seleção, troca e logout", async () => {
  const origem = "http://localhost";
  vi.stubEnv("APP_URL", origem);
  const api = criarAcessoApi(() => dbTeste);
  const resolver = criarResolvedorSessao(() => dbTeste);
  const unidade = await criarEscritorio(dbTeste);
  const segunda = await criarEscritorio(dbTeste, { codigo: "segunda" });
  const externo = await criarEscritorio(dbTeste, { codigo: "externo" });
  const senha = "senha longa de teste";
  const [conta] = await dbTeste
    .insert(usuario)
    .values({
      nome: "Equipe",
      login: "equipe",
      senhaHash: await hashSenha(senha),
    })
    .returning();
  await dbTeste.insert(usuarioEscritorio).values(
    [unidade, segunda].map(({ id }) => ({
      escritorioId: id,
      usuarioId: conta.id,
    })),
  );

  function requisicao(
    dados: unknown,
    cookies?: { sid: string; csrf: string },
    origemEnviada = origem,
    enviarCsrf = true,
  ) {
    return new Request(origem + "/api/acesso", {
      method: "POST",
      headers: {
        origin: origemEnviada,
        "content-type": "application/json",
        ...(cookies
          ? {
              cookie: cookies.sid + "; " + cookies.csrf,
              ...(enviarCsrf
                ? { "x-csrf-token": cookies.csrf.split("=")[1] }
                : {}),
            }
          : {}),
      },
      body: JSON.stringify(dados),
    });
  }

  function cookies(resposta: Response) {
    const [sid, csrf] = resposta.headers.getSetCookie();
    expect(sid).toMatch(/HttpOnly/);
    expect(sid).toMatch(/Secure/);
    expect(sid).toMatch(/SameSite=Lax/);
    return { sid: sid.split(";")[0], csrf: csrf.split(";")[0] };
  }

  expect(
    (
      await api.entrar(
        requisicao(
          { login: "equipe", senha },
          undefined,
          "https://outro.example.test",
        ),
      )
    ).status,
  ).toBe(403);
  expect(
    (await api.escritorio(requisicao({ id: Number(unidade.id) }))).status,
  ).toBe(401);
  expect((await api.sair(requisicao({}))).status).toBe(401);
  const entrada = await api.entrar(requisicao({ login: "equipe", senha }));
  expect(entrada.status).toBe(200);
  expect(await entrada.json()).not.toHaveProperty("sessaoToken");
  const inicial = cookies(entrada);
  expect(await resolver(requisicao({}, inicial))).toBeNull();
  expect(
    (
      await api.escritorio(
        requisicao({ id: Number(unidade.id) }, inicial, origem, false),
      )
    ).status,
  ).toBe(403);
  expect(
    (await api.escritorio(requisicao({ id: Number(externo.id) }, inicial)))
      .status,
  ).toBe(403);

  const selecao = await api.escritorio(
    requisicao({ id: Number(unidade.id) }, inicial),
  );
  expect(selecao.status).toBe(200);
  const atual = cookies(selecao);
  expect(atual.sid).not.toBe(inicial.sid);
  expect(await resolver(requisicao({}, atual))).toMatchObject({
    escritorioId: Number(unidade.id),
  });
  expect(await resolver(requisicao({}, inicial))).toBeNull();
  const troca = await api.escritorio(
    requisicao({ id: Number(segunda.id) }, atual),
  );
  expect(troca.status).toBe(200);
  const trocada = cookies(troca);
  expect(await resolver(requisicao({}, trocada))).toMatchObject({
    escritorioId: Number(segunda.id),
  });
  expect(await resolver(requisicao({}, atual))).toBeNull();
  const ler = criarApiEscritorios(resolver).ler;
  function lerEscritorio(id: bigint, sessao?: { sid: string; csrf: string }) {
    return ler(
      new Request(origem + "/api/escritorios/" + id, {
        headers: sessao ? { cookie: sessao.sid } : undefined,
      }),
      { params: Promise.resolve({ id: String(id) }) },
    );
  }
  expect((await lerEscritorio(segunda.id)).status).toBe(401);
  expect((await lerEscritorio(segunda.id, trocada)).status).toBe(403);
  const [socio] = await dbTeste
    .insert(grupo)
    .values({ codigo: "socio", nome: "Sócio" })
    .returning();
  await dbTeste
    .insert(usuarioGrupo)
    .values({ usuarioId: conta.id, grupoId: socio.id });
  expect((await lerEscritorio(segunda.id, trocada)).status).toBe(200);
  expect((await lerEscritorio(unidade.id, trocada)).status).toBe(404);
  expect((await api.sair(requisicao({}, trocada, origem, false))).status).toBe(
    403,
  );
  expect((await api.sair(requisicao({}, trocada))).status).toBe(204);
  expect((await api.sair(requisicao({}, trocada))).status).toBe(401);
  expect(await resolver(requisicao({}, trocada))).toBeNull();
});
