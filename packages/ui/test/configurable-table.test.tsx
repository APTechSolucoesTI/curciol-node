import { PreferenciasTabelaProvider } from "../src/components/data-table/preferencias-tabela";
import {
  limparSessaoListagens,
  SessaoListagens,
  useEstadoListagem,
} from "../src/components/data-table/sessao-listagens";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "../src/components/ui/sheet";
import { page } from "@vitest/browser/context";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { SearchInput } from "../src/components/search-input";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  ConfigurableTable,
  type ColunaDef,
  type TableQuery,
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

function ListagemDaSessao() {
  const [situacao, filtrar] = useEstadoListagem("situacao", "Ativos", true);
  const [busca, buscar] = useEstadoListagem("busca", "", true);
  const [consulta, mudar] = useEstadoListagem<TableQuery>("consulta", {
    page: 1,
    pageSize: 20,
  });
  return (
    <ConfigurableTable
      listKey="sessao"
      columns={columns}
      consultaInicial={consulta}
      data={{ ...consulta, itens: [], total: 75 }}
      onChange={mudar}
      toolbar={
        <>
          <SearchInput
            label="Buscar clientes"
            defaultValue={busca}
            onSearch={buscar}
            delay={30_000}
          />
          <button type="button" onClick={() => filtrar("Arquivados")}>
            Situação: {situacao}
          </button>
        </>
      }
    />
  );
}

it("conta filtros rápidos, restaura a tela na mesma sessão e limpa no logout", async () => {
  function abrir(pagina: string, escopo = "teste-um") {
    return act(() =>
      root.render(
        <SessaoListagens escopo={escopo} pagina={pagina}>
          <ListagemDaSessao key={pagina} />
        </SessaoListagens>,
      ),
    );
  }
  const limpar = page.getByRole("button", { name: /Limpar filtros/ });
  await abrir("/clientes");
  await expect.element(limpar).not.toBeInTheDocument();
  await page.getByRole("button", { name: "Situação: Ativos" }).click();
  await expect.element(limpar).toHaveTextContent("Limpar filtros (1)");
  await page.getByRole("button", { name: "Ordenar por Nome" }).click();
  await expect.element(limpar).toHaveTextContent("Limpar filtros (2)");

  await abrir("/fornecedores");
  await expect.element(limpar).not.toBeInTheDocument();
  await abrir("/clientes");
  await expect.element(limpar).toHaveTextContent("Limpar filtros (2)");
  const busca = page.getByRole("searchbox", { name: "Buscar clientes" });
  await busca.fill("Busca ainda em digitação");
  await limpar.click();
  await expect.element(busca).toHaveValue("");
  await expect
    .element(page.getByRole("button", { name: "Situação: Ativos" }))
    .toBeVisible();
  await expect.element(limpar).not.toBeInTheDocument();
  await page.getByRole("button", { name: "Situação: Ativos" }).click();

  limparSessaoListagens("equipe");
  await abrir("/clientes", "teste-dois");
  await expect
    .element(page.getByRole("button", { name: "Situação: Ativos" }))
    .toBeVisible();
  await expect.element(limpar).not.toBeInTheDocument();
});

it("sincroniza as barras horizontais nos dois sentidos", async () => {
  host.style.width = "210px";
  const estilos = document.createElement("style");
  estilos.textContent = `
    [data-list-key="rolagem"] table { width: 450px; }
    [data-list-key="rolagem"] .overflow-x-scroll,
    [data-list-key="rolagem"] .overflow-x-auto { width: 210px; overflow-x: auto; }
    [data-list-key="rolagem"] .overflow-x-scroll > div { height: 8px; }
  `;
  host.append(estilos);
  await act(() =>
    root.render(
      <ConfigurableTable
        listKey="rolagem"
        ariaLabel="Registros"
        columns={columns}
        data={{ itens: [], total: 0, page: 1, pageSize: 20 }}
        onChange={onChange}
      />,
    ),
  );
  const superior = page.getByRole("region", {
    name: "Registros — rolagem horizontal superior",
  });
  const inferior = page.getByRole("region", {
    name: "Registros — rolagem horizontal",
    exact: true,
  });
  await expect.element(superior).toBeInTheDocument();
  await expect.element(inferior).toBeInTheDocument();
  const barraSuperior = superior.element();
  const barraInferior = inferior.element();
  expect(barraSuperior.scrollWidth).toBeGreaterThan(barraSuperior.clientWidth);
  expect(barraInferior.scrollWidth).toBeGreaterThan(barraInferior.clientWidth);
  barraSuperior.scrollLeft = 20;
  barraSuperior.dispatchEvent(new Event("scroll"));
  await expect.poll(() => inferior.element().scrollLeft).toBe(20);
  barraInferior.scrollLeft = 5;
  barraInferior.dispatchEvent(new Event("scroll"));
  await expect.poll(() => superior.element().scrollLeft).toBe(5);
});

it("aplica várias opções fixas e limpa pelo seletor Todos", async () => {
  await act(() =>
    root.render(
      <ConfigurableTable
        listKey="com-opcoes"
        columns={columns.map((coluna) =>
          coluna.id === "cidade"
            ? {
                ...coluna,
                filtro: {
                  tipo: "opcoes",
                  opcoes: [
                    { valor: "1", rotulo: "Campinas" },
                    { valor: "2", rotulo: "Valinhos" },
                    { valor: "3", rotulo: "Vinhedo" },
                  ],
                },
              }
            : coluna,
        )}
        data={{
          itens: [{ nome: "Ana", cidade: "Campinas" }],
          total: 75,
          page: 1,
          pageSize: 20,
        }}
        onChange={onChange}
      />,
    ),
  );
  const abrir = page.getByRole("button", { name: "Filtrar por Cidade" });
  await abrir.click();
  await page.getByRole("checkbox", { name: "Campinas" }).click();
  await page.getByRole("checkbox", { name: "Valinhos" }).click();
  await page.getByRole("button", { name: "Aplicar filtro" }).click();
  expect(onChange).toHaveBeenLastCalledWith({
    page: 1,
    pageSize: 20,
    filters: { cidade: "1,2" },
  });
  await abrir.click();
  await page.getByRole("checkbox", { name: "Todos" }).click();
  await page.getByRole("button", { name: "Aplicar filtro" }).click();
  expect(onChange).toHaveBeenLastCalledWith({ page: 1, pageSize: 20 });
});

let host: HTMLElement;
let root: Root;
let onChange: ReturnType<typeof vi.fn>;

it("minimiza, maximiza e restaura a janela preservando o formulário", async () => {
  await act(() =>
    root.render(
      <Sheet defaultOpen>
        <SheetContent>
          <SheetTitle>Editar cadastro</SheetTitle>
          <SheetDescription>Dados do cadastro</SheetDescription>
          <label>
            Nome
            <input defaultValue="Ana" />
          </label>
        </SheetContent>
      </Sheet>,
    ),
  );
  const dialogo = page.getByRole("dialog");
  const nome = dialogo.getByRole("textbox", { name: "Nome" });
  await nome.fill("Novo nome");
  await dialogo.getByRole("button", { name: "Minimizar janela" }).click();
  await expect.element(dialogo).toHaveAttribute("data-modo", "minimizada");
  await dialogo.getByRole("button", { name: "Restaurar janela" }).click();
  await expect.element(nome).toHaveValue("Novo nome");
  await dialogo.getByRole("button", { name: "Maximizar janela" }).click();
  await expect.element(dialogo).toHaveAttribute("data-modo", "maximizada");
  await dialogo
    .getByRole("button", { name: "Restaurar tamanho da janela" })
    .click();
  await expect.element(dialogo).toHaveAttribute("data-modo", "normal");
});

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
  await page.getByRole("button", { name: "Limpar filtros (2)" }).click();
  expect(onChange).toHaveBeenLastCalledWith({
    page: 1,
    pageSize: 10,
  });
});

it("repete apenas a paginação no rodapé a partir de 50 registros", async () => {
  await act(() =>
    root.render(
      <ConfigurableTable
        listKey="paginacao"
        columns={columns}
        data={{
          itens: [{ nome: "Ana", cidade: "Campinas" }],
          total: 1900,
          page: 1,
          pageSize: 50,
        }}
        onChange={onChange}
      />,
    ),
  );
  const paginas = page.getByRole("navigation", {
    name: "Paginação da listagem",
  });
  await expect.element(paginas.first()).toHaveTextContent("1–50 de 1900");
  await expect.element(paginas.last()).toHaveTextContent("Página 1 de 38");
  await expect
    .poll(
      () =>
        document.querySelectorAll('nav[aria-label="Paginação da listagem"]')
          .length,
    )
    .toBe(2);
  await paginas.last().getByRole("button", { name: "Próxima" }).click();
  expect(onChange).toHaveBeenLastCalledWith({ page: 2, pageSize: 50 });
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
