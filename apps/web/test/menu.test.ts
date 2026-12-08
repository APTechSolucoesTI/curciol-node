import { expect, it } from "vitest";
import { menu, menuPorHref } from "../src/components/layout/menu";

it("reproduz a ordem e os submenus operacionais do menu legado", () => {
  expect(menu.map(({ rotulo }) => rotulo)).toEqual([
    "Agendamentos",
    "Pessoas",
    "Documentos",
    "Processos",
    "Contratos",
    "Financeiro",
    "Dashboard",
    "Configurações",
    "Administração",
    "Logs",
  ]);
  expect(menu[0].itens.map(({ href }) => href)).toEqual([
    "/agendamentos/agenda",
    "/agendamentos/listagem",
    "/atendimento",
  ]);
  expect(
    menu
      .find(({ rotulo }) => rotulo === "Processos")
      ?.grupos?.[0].itens.map(({ rotulo }) => rotulo),
  ).toEqual(["Lista", "Kanban", "Gantt"]);
  expect(
    menu
      .find(({ rotulo }) => rotulo === "Financeiro")
      ?.grupos?.[0].itens.map(({ rotulo }) => rotulo),
  ).toEqual(["Contas a receber", "Contas a pagar"]);
  expect(menu.at(-1)?.itens.map(({ programa }) => programa)).toEqual([
    "admin-logs-acesso",
    "admin-logs-alteracao",
    "admin-usuarios-online",
    "admin-tarefas-agendadas",
  ]);
});

it("mapeia os ícones Font Awesome por entrada e preserva os programas de acesso", () => {
  expect(menu[0].icone).toBe("far:calendar-alt");
  expect(menuPorHref.get("/atendimento")).toMatchObject({
    icone: "far:clipboard",
    programa: "atendimento",
  });
  expect(menuPorHref.get("/pessoas/clientes")).toMatchObject({
    icone: "fas:address-book",
    programa: "pessoas.clientes",
  });
  expect(menuPorHref.get("/administracao/logs-de-acesso")).toMatchObject({
    icone: "fas:key",
    programa: "admin-logs-acesso",
  });
});
