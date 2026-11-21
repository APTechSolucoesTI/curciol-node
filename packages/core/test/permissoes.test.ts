import {
  escritorio,
  grupo,
  grupoPrograma,
  programa,
  usuario,
  usuarioEscritorio,
  usuarioGrupo,
  usuarioPrograma,
} from "@curciol/db/schema";
import { expect, it } from "vitest";
import { criarEscritorio } from "../../db/test/fixtures.ts";
import { dbTeste } from "../../db/test/setup.ts";
import { login } from "../src/acesso/login.service.ts";
import { hashSenha } from "../src/acesso/senha.service.ts";
import { resolverSessaoEquipe } from "../src/acesso/sessao.service.ts";
import {
  alterarGruposUsuario,
  alterarPermissoesGrupo,
  carregarPermissoes,
  exigirAlteracaoUsuario,
} from "../src/acesso/permissoes.service.ts";
import type { Contexto } from "../src/contexto.ts";

const senha = "senha longa para fixture";

async function criarUsuario(
  login: string,
  office: typeof escritorio.$inferSelect,
) {
  const [conta] = await dbTeste
    .insert(usuario)
    .values({ nome: login, login, senhaHash: await hashSenha(senha) })
    .returning();
  await dbTeste
    .insert(usuarioEscritorio)
    .values({ usuarioId: conta.id, escritorioId: office.id });
  return conta;
}

function contexto(
  office: typeof escritorio.$inferSelect,
  conta: typeof usuario.$inferSelect,
  papéis: { isAdmin?: boolean; isSocio?: boolean },
): Contexto {
  return {
    db: dbTeste,
    escritorioId: Number(office.id),
    agora: new Date(),
    requestId: "fixture-acl",
    usuario: {
      id: Number(conta.id),
      nome: conta.nome,
      isAdmin: false,
      isSocio: false,
      ...papéis,
    },
    permissoes: new Set(),
  };
}

it("11/RN-ACE-025 e 11/RN-ACE-026: une ações dos grupos e permissões diretas no escritório ativo", async () => {
  const office = await criarEscritorio(dbTeste);
  const outro = await criarEscritorio(dbTeste, { codigo: "outro" });
  const conta = await criarUsuario("operador", office);
  const [a, b] = await dbTeste
    .insert(grupo)
    .values([{ nome: "A" }, { nome: "B" }])
    .returning();
  const [tela] = await dbTeste
    .insert(programa)
    .values({
      nome: "Contas",
      codigo: "contas",
      modulo: "financeiro",
      acoes: ["ver", "editar", "criar"],
    })
    .returning();
  await dbTeste
    .insert(usuarioGrupo)
    .values([a, b].map(({ id }) => ({ usuarioId: conta.id, grupoId: id })));
  await dbTeste.insert(grupoPrograma).values([
    {
      grupoId: a.id,
      programaId: tela.id,
      acoes: ["ver", "editar", "inexistente"],
    },
    { grupoId: b.id, programaId: tela.id, acoes: ["ver", "criar"] },
  ]);
  const [outraTela] = await dbTeste
    .insert(programa)
    .values({
      nome: "Clientes",
      codigo: "clientes",
      modulo: "pessoas",
      acoes: ["ver"],
    })
    .returning();
  await dbTeste
    .insert(usuarioPrograma)
    .values({ usuarioId: conta.id, programaId: outraTela.id, acoes: ["ver"] });
  expect(await carregarPermissoes(dbTeste, conta.id, office.id)).toEqual(
    new Set(["contas:ver", "contas:editar", "contas:criar", "clientes:ver"]),
  );
  expect(await carregarPermissoes(dbTeste, conta.id, outro.id)).toEqual(
    new Set(),
  );
});

it("11/RN-ACE-020 06/RN-FIN-120: Sócio não altera Admin e usuário de outro escritório dá 404", async () => {
  const office = await criarEscritorio(dbTeste);
  const outro = await criarEscritorio(dbTeste, { codigo: "outro" });
  const administrador = await criarUsuario("admin-fixture", office);
  const socio = await criarUsuario("socio-fixture", office);
  const externo = await criarUsuario("externo", outro);
  const [admin] = await dbTeste
    .insert(grupo)
    .values({ nome: "Admin", codigo: "admin" })
    .returning();
  await dbTeste
    .insert(usuarioGrupo)
    .values({ usuarioId: administrador.id, grupoId: admin.id });
  await expect(
    exigirAlteracaoUsuario(
      contexto(office, socio, { isSocio: true }),
      administrador.id,
    ),
  ).rejects.toMatchObject({ status: 403 });
  const delegado = contexto(office, socio, {});
  delegado.permissoes.add("admin-usuarios:editar");
  await expect(
    exigirAlteracaoUsuario(delegado, administrador.id),
  ).rejects.toMatchObject({ status: 403, codigo: "conta_admin" });
  await expect(
    exigirAlteracaoUsuario(
      contexto(office, administrador, { isAdmin: true }),
      externo.id,
    ),
  ).rejects.toMatchObject({ status: 404 });
});

it("11/RN-ACE-007: lê permissões na próxima requisição e revoga sessão ao mudar grupos", async () => {
  const office = await criarEscritorio(dbTeste);
  const conta = await criarUsuario("operador", office);
  const admin = await criarUsuario("admin-fixture", office);
  const [a, b] = await dbTeste
    .insert(grupo)
    .values([{ nome: "A" }, { nome: "B" }])
    .returning();
  const [tela] = await dbTeste
    .insert(programa)
    .values({
      nome: "Contas",
      codigo: "contas",
      modulo: "financeiro",
      acoes: ["ver", "editar"],
    })
    .returning();
  await dbTeste
    .insert(usuarioGrupo)
    .values({ usuarioId: conta.id, grupoId: a.id });
  const dados = { login: conta.login, senha, ip: "127.0.0.1", ua: "Fixture" };
  const sessao = (await login(dbTeste, dados)).sessaoToken!;
  expect((await resolverSessaoEquipe(dbTeste, sessao))?.permissoes).toEqual(
    new Set(),
  );
  const ctx = contexto(office, admin, { isAdmin: true });
  await alterarPermissoesGrupo(ctx, a.id, [
    { programaId: tela.id, acoes: ["ver"] },
  ]);
  expect((await resolverSessaoEquipe(dbTeste, sessao))?.permissoes).toEqual(
    new Set(["contas:ver"]),
  );
  await alterarPermissoesGrupo(ctx, b.id, [
    { programaId: tela.id, acoes: ["editar"] },
  ]);
  await alterarGruposUsuario(ctx, conta.id, [b.id]);
  expect(await resolverSessaoEquipe(dbTeste, sessao)).toBeNull();
  const nova = (await login(dbTeste, dados)).sessaoToken!;
  expect((await resolverSessaoEquipe(dbTeste, nova))?.permissoes).toEqual(
    new Set(["contas:editar"]),
  );
});
