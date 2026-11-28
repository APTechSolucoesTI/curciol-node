import { isNull } from "drizzle-orm";
import type { Banco } from "@curciol/db";
import { escritorio } from "@curciol/db/schema";
import { semearAcesso } from "@curciol/db/seed/acesso";
import { semearAgenda } from "@curciol/db/seed/agenda";
import { semearFinanceiro } from "@curciol/db/seed/financeiro";
import { semearTemplatesPadrao } from "@curciol/db/seed/templates";
import { menuPorHref } from "../components/layout/menu.ts";

const anteriores: Partial<Record<string, string>> = {
  "financeiro.contas_receber": "contas-receber",
  "financeiro.contas_pagar": "contas-pagar",
  "financeiro.extrato": "extrato",
  "financeiro.fluxo": "fluxo-caixa",
  "financeiro.contas_caixa": "configuracoes-financeiro-contas-caixa",
  "financeiro.bancos": "configuracoes-financeiro-bancos",
  "financeiro.categorias": "configuracoes-financeiro-categorias-de-conta",
  "financeiro.tipos_pagamento": "configuracoes-financeiro-tipos-de-pagamento",
  "financeiro.documentos": "configuracoes-financeiro-documentos-financeiros",
  "financeiro.beneficiarios":
    "configuracoes-financeiro-beneficiarios-do-credito",
  "financeiro.configuracao": "configuracoes-financeiro-configuracao",
  "parcerias-levantamento": "configuracoes-financeiro-parcerias-de-levantamento",
  "dashboard.contas_caixa": "dashboard-contas-caixa",
  "dashboard.contas_receber": "dashboard-contas-a-receber",
  "dashboard.contas_pagar": "dashboard-contas-a-pagar",
  "dashboard.contas_recebidas": "dashboard-contas-recebidas",
  "dashboard.contas_pagas": "dashboard-contas-pagas",
};

export async function semearAcessoDoMenu(db: Banco): Promise<void> {
  const programas = [...menuPorHref.values()].map(
    ({ programa, rotulo, href }) => {
      const prefixo = href.split("/")[1];
      const basicas = ["ver", "criar", "editar", "excluir"];
      const acoes =
        programa === "pessoas.clientes"
          ? [...basicas, "enviar-acesso-portal"]
          : programa === "atendimento"
          ? [...basicas, "reabrir", "exportar"]
          : programa === "publicacoes"
          ? [...basicas, "sincronizar"]
          : programa === "agendamentos"
          ? [...basicas, "exportar"]
          : programa === "tarefas" || programa === "configuracoes-tarefas-status-de-tarefas"
          ? [...basicas, "exportar"]
          : programa === "configuracoes-tarefas-configuracao"
          ? [...basicas, "gerenciar-masters"]
          : programa === "contratos"
          ? [...basicas, "ver-todos", "alterar-status", "gerar-financeiro", "ver-repasses", "exportar"]
          : programa === "financeiro.extrato"
          ? [...basicas, "compensar", "exportar"]
          : programa === "repasses"
          ? ["ver", "ver_todos", "exportar"]
          : programa === "parcerias-levantamento" ||
              programa === "configuracoes-apchat-contatos-sem-vinculo" ||
              programa === "configuracoes-apchat-integracao-contatos"
          ? [...basicas, "exportar"]
          : programa === "financeiro.contas_receber" ||
              programa === "financeiro.contas_pagar"
            ? [...basicas, "quitar", "compensar"]
            : undefined;
      return {
        codigo: programa,
        nome: rotulo,
        modulo: prefixo === "admin" ? "administracao" : prefixo,
        codigoAnterior: anteriores[programa],
        acoes,
      };
    },
  );
  programas.push({
    codigo: "levantamentos",
    nome: "Financeiro dos levantamentos",
    modulo: "financeiro",
    codigoAnterior: undefined,
    acoes: ["ver", "gerar"],
  });
  programas.push({
    codigo: "financeiro",
    nome: "Estornos e exclusões financeiras",
    modulo: "financeiro",
    codigoAnterior: undefined,
    acoes: ["desquitar", "descompensar", "excluir"],
  });
  programas.push({
    codigo: "agendamentos-financeiro",
    nome: "Financeiro do agendamento",
    modulo: "agendamentos",
    codigoAnterior: undefined,
    acoes: ["ver", "criar", "excluir"],
  });
  await semearAcesso(db, programas);
  const oficinas = await db
    .select({ id: escritorio.id })
    .from(escritorio)
    .where(isNull(escritorio.excluidoEm));
  for (const { id } of oficinas)
    await db.transaction(async (tx) => {
      await semearFinanceiro(tx, id);
      await semearAgenda(tx, id);
      await semearTemplatesPadrao(tx, id);
    });
}
