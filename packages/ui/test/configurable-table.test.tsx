import { PreferenciasTabelaProvider } from "../src/components/data-table/preferencias-tabela";
import { page } from "@vitest/browser/context";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  ConfigurableTable,
  type ColunaDef,
} from "../src/components/data-table/configurable-table";

const columns: ColunaDef<{ nome: string; cidade: string }>[] = [
  { id: "nome", accessorKey: "nome", header: "Nome", identificadora: true },
  {
    id: "cidade",
    accessorKey: "cidade",
    header: "Cidade",
    filtro: { tipo: "texto" },
  },
  { id: "acoes", header: "Ações", enableSorting: false, cell: () => "Ver" },
];

let host: HTMLElement;
let root: Root;
let onChange: ReturnType<typeof vi.fn>;

beforeEach(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  onChange = vi.fn();

  await act(() => {
    root.render(
      <ConfigurableTable
        listKey="teste"
        columns={columns}
        data={{
          itens: [{ nome: "Ana", cidade: "Campinas" }],
          total: 75,
          page: 2,
          pageSize: 10,
        }}
        onChange={onChange}
      />,
    );
  });

  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: false });
});

afterEach(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  await act(() => root.unmount());
  host.remove();
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: false });
});

it("oculta uma coluna e mantém a identificadora", async () => {
  await page.getByRole("button", { name: "Colunas" }).click();
  await expect
    .element(page.getByRole("checkbox", { name: "Nome" }))
    .toBeDisabled();
  await page.getByRole("checkbox", { name: "Cidade" }).click();
  await page.getByRole("button", { name: "Aplicar" }).click();
  await expect
    .element(page.getByRole("columnheader", { name: "Nome" }))
    .toBeInTheDocument();
  await expect
    .element(page.getByRole("columnheader", { name: "Cidade" }))
    .not.toBeInTheDocument();
});

it("ordena no servidor e retorna à primeira página", async () => {
  await page.getByRole("button", { name: "Ordenar por Cidade" }).click();
  expect(onChange).toHaveBeenCalledWith({
    page: 1,
    pageSize: 10,
    sort: "cidade",
    dir: "asc",
  });
});

it("altera a quantidade para 50 e retorna à primeira página", async () => {
  await page.getByRole("button", { name: "Colunas" }).click();
  await page.getByLabelText("Registros por página").selectOptions("50");
  await page.getByRole("button", { name: "Aplicar" }).click();
  expect(onChange).toHaveBeenCalledWith({ page: 1, pageSize: 50 });
});

it("aplica o funil na consulta, mantendo a ordenação e voltando à primeira página", async () => {
  await page.getByRole("button", { name: "Ordenar por Cidade" }).click();
  await page.getByRole("button", { name: "Filtrar por Cidade" }).click();
  await page
    .getByRole("textbox", { name: "Filtrar por Cidade" })
    .fill(" Campinas ");
  await page.getByRole("button", { name: "Aplicar filtro" }).click();
  expect(onChange).toHaveBeenLastCalledWith({
    page: 1,
    pageSize: 10,
    sort: "cidade",
    dir: "asc",
    filters: { cidade: "Campinas" },
  });
  await page.getByRole("button", { name: "Limpar filtros (1)" }).click();
  expect(onChange).toHaveBeenLastCalledWith({
    page: 1,
    pageSize: 10,
    sort: "cidade",
    dir: "asc",
  });
});

it("carrega preferências e salva apenas ao aplicar", async () => {
  const ler = vi.fn(async () => ({
    order: ["nome", "cidade", "acoes"],
    visibility: { cidade: false, acoes: false },
    pageSize: 10,
  }));
  const salvar = vi.fn(async () => undefined);
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  await act(async () => {
    root.render(
      <PreferenciasTabelaProvider value={{ ler, salvar }}>
        <ConfigurableTable
          listKey="clientes"
          columns={columns}
          data={{
            itens: [{ nome: "Ana", cidade: "Campinas" }],
            total: 1,
            page: 1,
            pageSize: 10,
          }}
          onChange={onChange}
        />
      </PreferenciasTabelaProvider>,
    );
  });
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: false });
  expect(ler).toHaveBeenCalledWith("clientes", expect.any(AbortSignal));
  await expect
    .element(page.getByRole("columnheader").first())
    .toHaveTextContent("Ações");
  await expect
    .element(page.getByRole("columnheader", { name: "Cidade" }))
    .not.toBeInTheDocument();
  await page.getByRole("button", { name: "Colunas" }).click();
  await page.getByRole("checkbox", { name: "Cidade" }).click();
  expect(salvar).not.toHaveBeenCalled();
  await page.getByRole("button", { name: "Aplicar" }).click();
  await expect.poll(() => salvar.mock.calls.length).toBe(1);
  expect(salvar).toHaveBeenCalledWith(
    "clientes",
    expect.objectContaining({ visibility: { nome: true, cidade: true } }),
  );
});
