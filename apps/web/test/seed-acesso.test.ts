import { grupo, grupoPrograma, programa, templateEscritorio } from "@curciol/db/schema";
import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { dbTeste } from "../../../packages/db/test/setup";
import { criarEscritorio } from "../../../packages/db/test/fixtures";
import { menuPorHref } from "../src/components/layout/menu";
import { semearAcessoDoMenu } from "../src/lib/seed-acesso";

it("01/RN-PES-090: o seed de acesso inicializa também os templates padrão dos escritórios", async () => {
  const { id } = await criarEscritorio(dbTeste);
  await semearAcessoDoMenu(dbTeste);
  await semearAcessoDoMenu(dbTeste);
  const templates = await dbTeste.select().from(templateEscritorio)
    .where(eq(templateEscritorio.escritorioId, id));
  expect(templates).toHaveLength(6);
  expect(templates.every(({ readonly, habilitado }) => readonly && habilitado)).toBe(true);
});

it("semeia cada programa do menu e os grupos sem duplicar nem apagar ações especiais", async () => {
  await semearAcessoDoMenu(dbTeste);
  const originais = await dbTeste.select().from(programa);
  expect(originais.map(({ codigo }) => codigo).sort()).toEqual(
    ["financeiro", "agendamentos-financeiro", "levantamentos", ...[...menuPorHref.values()].map(({ programa }) => programa)].sort(),
  );
  const basicas = ["ver", "criar", "editar", "excluir"];
  const acoesEspeciais: Record<string, string[]> = {
    financeiro: ["desquitar", "descompensar", "excluir"],
    "agendamentos-financeiro": ["ver", "criar", "excluir"],
    levantamentos: ["ver", "gerar"],
    repasses: ["ver", "ver_todos", "exportar"],
    "parcerias-levantamento": [...basicas, "exportar"],
    "configuracoes-apchat-contatos-sem-vinculo": [...basicas, "exportar"],
    "configuracoes-apchat-integracao-contatos": [...basicas, "exportar"],
    agendamentos: [...basicas, "exportar"],
    tarefas: [...basicas, "exportar"],
    "configuracoes-tarefas-status-de-tarefas": [...basicas, "exportar"],
    "configuracoes-tarefas-configuracao": [...basicas, "gerenciar-masters"],
    "pessoas.clientes": [...basicas, "enviar-acesso-portal"],
    atendimento: [...basicas, "reabrir", "exportar"],
    contratos: [...basicas, "ver-todos", "alterar-status", "gerar-financeiro", "ver-repasses", "exportar"],
    publicacoes: [...basicas, "sincronizar"],
    "financeiro.extrato": [...basicas, "compensar", "exportar"],
    "financeiro.contas_receber": [...basicas, "quitar", "compensar"],
    "financeiro.contas_pagar": [...basicas, "quitar", "compensar"],
  };
  for (const { codigo, acoes } of originais) {
    expect(acoes, codigo).toEqual(acoesEspeciais[codigo] ?? basicas);
  }
  const financeiroDaAgenda = await dbTeste
    .select({ codigo: grupo.codigo, acoes: grupoPrograma.acoes }).from(grupoPrograma)
    .innerJoin(grupo, eq(grupo.id, grupoPrograma.grupoId))
    .innerJoin(programa, eq(programa.id, grupoPrograma.programaId))
    .where(eq(programa.codigo, "agendamentos-financeiro")).orderBy(grupo.codigo);
  expect(financeiroDaAgenda).toEqual([
    { codigo: "financeiro", acoes: acoesEspeciais["agendamentos-financeiro"] },
    { codigo: "financeiro-agendamento", acoes: acoesEspeciais["agendamentos-financeiro"] },
  ]);
  await dbTeste
    .update(programa)
    .set({ acoes: ["ver", "acao_especial"] })
    .where(eq(programa.codigo, "escritorios"));
  await dbTeste
    .update(programa)
    .set({ acoes: [...basicas, "acao_especial"] })
    .where(eq(programa.codigo, "pessoas.clientes"));
  await dbTeste
    .update(programa)
    .set({ codigo: "extrato", acoes: [...basicas, "acao_especial"] })
    .where(eq(programa.codigo, "financeiro.extrato"));
  await semearAcessoDoMenu(dbTeste);
  const programas = await dbTeste.select().from(programa);
  expect(programas).toHaveLength(originais.length);
  expect(
    programas.find(({ codigo }) => codigo === "escritorios")?.acoes,
  ).toEqual(["ver", "acao_especial"]);
  expect(programas.find(({ codigo }) => codigo === "pessoas.clientes")?.acoes)
    .toEqual([...basicas, "acao_especial", "enviar-acesso-portal"]);
  expect(programas.find(({ codigo }) => codigo === "financeiro.extrato")).toMatchObject({
    id: originais.find(({ codigo }) => codigo === "financeiro.extrato")?.id,
    acoes: [...basicas, "acao_especial", "compensar", "exportar"],
  });
  const grupos = await dbTeste.select().from(grupo);
  expect(grupos).toHaveLength(14);
  expect(new Set(grupos.map(({ codigo }) => codigo)).size).toBe(grupos.length);
  expect(grupos.map(({ nome }) => nome)).toEqual(
    expect.arrayContaining([
      "Admin",
      "Agendamentos",
      "Atendimento",
      "Pessoas",
      "Processos",
      "Contratos",
      "Documentos",
      "Financeiro",
      "Financeiro do agendamento",
      "Tarefas",
      "Dashboard",
      "Configurações",
      "Básico",
      "Sócio",
    ]),
  );
});
