"use client";

import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Eraser,
  Filter,
} from "lucide-react";
import {
  Fragment,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { ContextoPreferenciasTabela } from "./preferencias-tabela";
import { useFiltrosDaListagem } from "./sessao-listagens";
import { useCabecalhoListagem } from "../cabecalho-listagem";
import { cn } from "../../lib/utils";
import { EmptyState, ErrorState, LoadingState } from "../data-state";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Checkbox } from "../ui/checkbox";
import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverTrigger,
} from "../ui/popover";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../ui/table";
import {
  ColumnSettingsDialog,
  type ColumnSettings,
} from "./column-settings-dialog";

export type ColunaDef<T> = ColumnDef<T, unknown> & {
  id: string;
  rotulo?: string;
  identificadora?: boolean;
  numerica?: boolean;
  filtro?:
    | {
        tipo:
          | "texto"
          | "data"
          | "hora"
          | "identificador"
          | "periodo"
          | "monetario"
          | "inteiro";
      }
    | {
        tipo: "opcoes";
        opcoes: readonly {
          valor: string;
          rotulo: string;
          cor?: string | null;
        }[];
      };
};

export type TableQuery = {
  page: number;
  pageSize: number;
  sort?: string;
  dir?: "asc" | "desc";
  filters?: Record<string, string>;
};
type TableData<T> = {
  itens: T[];
  total: number;
  page: number;
  pageSize: number;
};

type ConfigurableTableProps<T> = {
  consultaInicial?: TableQuery;
  listKey: string;
  columns: ColunaDef<T>[];
  data: TableData<T>;
  onChange: (query: TableQuery) => void;
  loading?: boolean;
  error?: unknown;
  toolbar?: ReactNode;
  empty?: ReactNode;
  onRetry?: () => void;
  getRowId?: (row: T) => string;
  ariaLabel?: string;
  temProxima?: boolean;
  grupoFiltros?: string;
  filtrosExternos?: number;
  aoLimparFiltros?: (query: TableQuery) => void;
};

function Pagination({
  page,
  pageSize,
  total,
  onPage,
  temProxima,
}: Omit<TableData<unknown>, "itens"> & {
  onPage: (page: number) => void;
  temProxima?: boolean;
}) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const first = total && Math.min(total, (page - 1) * pageSize + 1);
  const last = Math.min(total, page * pageSize);

  return (
    <nav
      aria-label="Paginação da listagem"
      className="flex flex-wrap items-center gap-x-2 gap-y-2 text-xs tabular-nums"
    >
      <span className="text-muted-foreground">
        {first}–{last} de {total}
      </span>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="icon"
          aria-label="Anterior"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
        >
          <ChevronLeft aria-hidden="true" />
        </Button>
        <span
          aria-current="page"
          className="rounded-md bg-primary-action px-3 py-2 font-semibold text-primary-foreground shadow-sm"
        >
          Página {page} de {totalPages}
        </span>
        <Button
          variant="outline"
          size="icon"
          aria-label="Próxima"
          disabled={temProxima === undefined ? page >= totalPages : !temProxima}
          onClick={() => onPage(page + 1)}
        >
          <ChevronRight aria-hidden="true" />
        </Button>
      </div>
    </nav>
  );
}

export function ConfigurableTable<T>(props: ConfigurableTableProps<T>) {
  return <TableContent key={props.listKey} {...props} />;
}

function TableContent<T>({
  consultaInicial,
  listKey,
  columns,
  data,
  onChange,
  loading,
  error,
  toolbar,
  empty,
  onRetry,
  getRowId,
  ariaLabel = "Resultados",
  temProxima,
  grupoFiltros,
  filtrosExternos = 0,
  aoLimparFiltros,
}: ConfigurableTableProps<T>) {
  const [settings, setSettings] = useState<
    Pick<ColumnSettings, "order" | "visibility">
  >({ order: [], visibility: {} });
  const [ordenacaoLocal, setSorting] = useState<SortingState>([]);
  const [filtrosLocais, setColumnFilters] = useState<Record<string, string>>(
    {},
  );
  const sorting: SortingState = consultaInicial
    ? consultaInicial.sort
      ? [{ id: consultaInicial.sort, desc: consultaInicial.dir === "desc" }]
      : []
    : ordenacaoLocal;
  const columnFilters = consultaInicial
    ? (consultaInicial.filters ?? {})
    : filtrosLocais;
  const [largura, setLargura] = useState(0);
  const rolagemHorizontal = largura > 0;
  const regiao = useRef<HTMLDivElement>(null);
  const rolagemSuperior = useRef<HTMLDivElement>(null);
  const cabecalhoTabela = useRef<HTMLTableSectionElement>(null);
  const cabecalhoDaPagina = useCabecalhoListagem();
  const cabecalho = grupoFiltros ? null : cabecalhoDaPagina;
  const registrar = cabecalho?.registrarListagem;
  useEffect(() => registrar?.(), [registrar]);
  const filtrosDaTela = useFiltrosDaListagem(grupoFiltros);
  const [versaoBusca, reiniciarBusca] = useState(0);
  const totalFiltros =
    filtrosExternos +
    filtrosDaTela.ativos +
    Object.keys(columnFilters).length +
    Number(sorting.length > 0);
  useEffect(() => {
    const elemento = regiao.current;
    const tabela = elemento?.querySelector("table");
    if (!elemento || !tabela || typeof ResizeObserver === "undefined") return;
    const observar = new ResizeObserver(() =>
      setLargura(
        tabela.offsetWidth > elemento.clientWidth ? tabela.offsetWidth : 0,
      ),
    );
    observar.observe(elemento);
    observar.observe(tabela);
    return () => observar.disconnect();
  }, []);
  useEffect(() => {
    const elemento = regiao.current;
    const cabecalho = cabecalhoTabela.current;
    if (!rolagemHorizontal || !elemento || !cabecalho) return;

    const acompanharRolagem = () => {
      const { top, height } = elemento.getBoundingClientRect();
      const escala =
        height && elemento.offsetHeight ? height / elemento.offsetHeight : 1;
      const limite = Math.max(
        0,
        elemento.clientHeight - cabecalho.offsetHeight,
      );
      // O contêiner horizontal impede que o sticky acompanhe a rolagem da página.
      cabecalho.style.translate = `0 clamp(0px, calc(var(--listagem-topo, 0px) - ${top / escala}px), ${limite}px)`;
    };
    acompanharRolagem();
    const observar = new ResizeObserver(acompanharRolagem);
    observar.observe(elemento);
    observar.observe(cabecalho);
    window.addEventListener("scroll", acompanharRolagem, { passive: true });
    return () => {
      observar.disconnect();
      window.removeEventListener("scroll", acompanharRolagem);
      cabecalho.style.removeProperty("translate");
    };
  }, [rolagemHorizontal]);
  const preferencias = useContext(ContextoPreferenciasTabela);
  const alterada = useRef(false);
  const gravacoes = useRef(Promise.resolve());
  const isAction = (id: string) => id === "acoes";
  const actions = columns.find(({ id }) => isAction(id));
  const primary =
    columns.find((column) => column.identificadora)?.id ??
    columns.find(({ id }) => !isAction(id))?.id;
  const options = columns
    .filter(({ id }) => !isAction(id))
    .map((column) => ({
      id: column.id,
      label:
        column.rotulo ??
        (typeof column.header === "string" ? column.header : column.id),
      required: column.id === primary || Boolean(column.identificadora),
    }));
  const order = [
    ...(actions ? [actions.id] : []),
    ...settings.order.filter((id) =>
      options.some((column) => column.id === id),
    ),
    ...columns
      .filter(
        (column) => !isAction(column.id) && !settings.order.includes(column.id),
      )
      .map((column) => column.id),
  ];
  const visibility = Object.fromEntries(
    options.map(({ id, required }) => [
      id,
      required || settings.visibility[id] !== false,
    ]),
  );

  function goTo(
    page: number,
    pageSize: number,
    currentSort: SortingState,
    filters = columnFilters,
  ) {
    const active = currentSort[0];
    onChange({
      page,
      pageSize,
      ...(active ? { sort: active.id, dir: active.desc ? "desc" : "asc" } : {}),
      ...(Object.keys(filters).length ? { filters } : {}),
    });
  }

  function applyFilters(filters: Record<string, string>) {
    setColumnFilters(filters);
    goTo(1, data.pageSize, sorting, filters);
  }

  const aplicarPreferencia =
    useRef<(config: ColumnSettings) => void>(undefined);
  useEffect(() => {
    aplicarPreferencia.current = (config) => {
      setSettings({ order: config.order, visibility: config.visibility });
      if (config.pageSize !== data.pageSize) goTo(1, config.pageSize, sorting);
    };
  });

  useEffect(() => {
    if (!preferencias) return;
    const controller = new AbortController();
    preferencias
      .ler(listKey, controller.signal)
      .then((config) => {
        if (config && !controller.signal.aborted && !alterada.current)
          aplicarPreferencia.current?.(config);
      })
      .catch(() => {
        if (!controller.signal.aborted && !alterada.current)
          toast.error("Não foi possível carregar as colunas.");
      });
    return () => controller.abort();
  }, [listKey, preferencias]);

  const table = useReactTable({
    data: data.itens,
    columns,
    state: { columnOrder: order, columnVisibility: visibility, sorting },
    getCoreRowModel: getCoreRowModel(),
    getRowId,
    manualSorting: true,
    manualPagination: true,
    sortDescFirst: false,
    enableMultiSort: false,
    onSortingChange(update) {
      const next = typeof update === "function" ? update(sorting) : update;
      setSorting(next);
      goTo(1, data.pageSize, next);
    },
  });

  const pagination = (
    <Pagination
      page={data.page}
      pageSize={data.pageSize}
      total={data.total}
      temProxima={temProxima}
      onPage={(page) => goTo(page, data.pageSize, sorting)}
    />
  );
  const ferramentas = (
    <>
      <Fragment key={versaoBusca}>{toolbar}</Fragment>
      {totalFiltros > 0 && (
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            reiniciarBusca((atual) => atual + 1);
            filtrosDaTela.limpar();
            setSorting([]);
            setColumnFilters({});
            if (aoLimparFiltros)
              aoLimparFiltros({ page: 1, pageSize: data.pageSize });
            else goTo(1, data.pageSize, [], {});
          }}
        >
          <Eraser aria-hidden /> Limpar filtros ({totalFiltros})
        </Button>
      )}
    </>
  );
  function sincronizar(origem: HTMLDivElement, destino: HTMLDivElement | null) {
    if (destino && destino.scrollLeft !== origem.scrollLeft)
      destino.scrollLeft = origem.scrollLeft;
  }

  return (
    <section
      aria-label={ariaLabel}
      aria-busy={loading || undefined}
      data-list-key={listKey}
      className="grid min-w-0 gap-2 rounded-xl border border-border bg-card p-3 shadow-card"
    >
      {cabecalho?.barra ? createPortal(ferramentas, cabecalho.barra) : null}
      <div className="flex flex-wrap items-center gap-2">
        {pagination}
        <div className="flex flex-1 flex-wrap items-center gap-2">
          {!cabecalho?.barra && ferramentas}
        </div>
        <ColumnSettingsDialog
          columns={options}
          settings={{
            order: order.filter((id) => !isAction(id)),
            visibility,
            pageSize: data.pageSize,
          }}
          onApply={(next) => {
            alterada.current = true;
            if (preferencias) {
              gravacoes.current = gravacoes.current
                .then(() => preferencias.salvar(listKey, next))
                .catch(() => {
                  toast.error("Não foi possível salvar as colunas.");
                });
            }
            setSettings({ order: next.order, visibility: next.visibility });
            if (next.pageSize !== data.pageSize)
              goTo(1, next.pageSize, sorting);
          }}
        />
      </div>
      {loading && data.itens.length > 0 && (
        <span role="status" className="text-xs text-muted-foreground">
          Atualizando resultados…
        </span>
      )}
      {Boolean(error) && <ErrorState onRetry={onRetry} />}
      {rolagemHorizontal && (
        <div
          ref={rolagemSuperior}
          role="region"
          aria-label={ariaLabel + " — rolagem horizontal superior"}
          tabIndex={0}
          className="min-w-0 overflow-x-scroll overflow-y-hidden rounded-sm border border-border bg-muted"
          onScroll={(evento) =>
            sincronizar(evento.currentTarget, regiao.current)
          }
        >
          <div aria-hidden className="h-2" style={{ width: largura }} />
        </div>
      )}
      <div
        ref={regiao}
        role={rolagemHorizontal ? "region" : undefined}
        aria-label={
          rolagemHorizontal ? ariaLabel + " — rolagem horizontal" : undefined
        }
        tabIndex={rolagemHorizontal ? 0 : undefined}
        onScroll={(evento) =>
          sincronizar(evento.currentTarget, rolagemSuperior.current)
        }
        className={cn(
          "min-w-0 max-w-full rounded-md border border-border bg-card [contain:inline-size]",
          rolagemHorizontal ? "overflow-x-auto" : "overflow-x-clip",
        )}
      >
        <Table aria-label={ariaLabel} className="min-w-full">
          <TableHeader
            ref={cabecalhoTabela}
            className={cn(
              "sticky z-20",
              rolagemHorizontal ? "top-0" : "top-[var(--listagem-topo,0px)]",
            )}
          >
            {table.getHeaderGroups().map((group) => (
              <TableRow key={group.id}>
                {group.headers.map((header) => {
                  const sorted = header.column.getIsSorted();
                  const sortable = header.column.getCanSort();
                  const Icon =
                    sorted === "asc"
                      ? ArrowUp
                      : sorted === "desc"
                        ? ArrowDown
                        : ArrowUpDown;
                  const label =
                    options.find(({ id }) => id === header.column.id)?.label ??
                    header.id;
                  const column = columns.find(
                    ({ id }) => id === header.column.id,
                  );
                  const content =
                    column?.rotulo ??
                    flexRender(
                      header.column.columnDef.header,
                      header.getContext(),
                    );
                  return (
                    <TableHead
                      key={header.id}
                      colSpan={header.colSpan}
                      aria-sort={
                        sortable
                          ? sorted === "asc"
                            ? "ascending"
                            : sorted === "desc"
                              ? "descending"
                              : "none"
                          : undefined
                      }
                      className={cn(
                        "min-w-24 break-normal whitespace-normal bg-muted text-center text-primary-action-hover",
                        isAction(header.column.id) &&
                          "sticky left-0 z-10 w-20 min-w-20",
                        !actions &&
                          column?.id === primary &&
                          "sticky left-0 z-10 lg:static",
                      )}
                    >
                      <div
                        className={cn("flex items-center justify-center gap-1")}
                      >
                        {sortable ? (
                          <button
                            type="button"
                            aria-label={"Ordenar por " + label}
                            onClick={header.column.getToggleSortingHandler()}
                            className="inline-flex min-h-11 items-center gap-1 rounded-sm text-center hover:text-foreground hover:underline lg:min-h-8 [&_svg]:shrink-0"
                          >
                            {content}
                            <Icon aria-hidden="true" size={12} />
                          </button>
                        ) : (
                          <span className="inline-flex min-h-7 items-center">
                            {content}
                          </span>
                        )}
                        {column?.filtro && (
                          <ColumnFilter
                            label={label}
                            definition={column.filtro}
                            value={columnFilters[column.id] ?? ""}
                            onApply={(value) => {
                              const filters = { ...columnFilters };
                              if (value) filters[column.id] = value;
                              else delete filters[column.id];
                              applyFilters(filters);
                            }}
                          />
                        )}
                      </div>
                    </TableHead>
                  );
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.map((row) => (
              <TableRow key={row.id}>
                {row.getVisibleCells().map((cell) => {
                  const column = columns.find(
                    ({ id }) => id === cell.column.id,
                  );
                  return (
                    <TableCell
                      key={cell.id}
                      className={cn(
                        column?.numerica && "tabular-nums",
                        "border-b border-border px-2 py-1.5 text-center text-xs whitespace-normal [overflow-wrap:anywhere]",
                        isAction(cell.column.id) &&
                          "sticky left-0 z-10 bg-card",
                        !actions &&
                          column?.id === primary &&
                          "sticky left-0 bg-card lg:static",
                      )}
                    >
                      {flexRender(
                        cell.column.columnDef.cell,
                        cell.getContext(),
                      )}
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {!data.itens.length &&
          (loading ? <LoadingState /> : !error && (empty ?? <EmptyState />))}
      </div>
      {data.pageSize >= 50 && pagination}
    </section>
  );
}

function ColumnFilter({
  label,
  definition,
  value,
  onApply,
}: {
  label: string;
  definition: NonNullable<ColunaDef<unknown>["filtro"]>;
  value: string;
  onApply: (value: string) => void;
}) {
  const name = `Filtrar por ${label}`;
  const [open, setOpen] = useState(false);
  const [opcoes, setOpcoes] = useState<string[]>([]);
  const [busca, setBusca] = useState("");
  const [inicio, setInicio] = useState("");
  const [fim, setFim] = useState("");
  const valores =
    definition.tipo === "opcoes"
      ? definition.opcoes.map(({ valor }) => valor)
      : [];
  const todas =
    opcoes.length === 0 ||
    (valores.length > 0 && valores.every((item) => opcoes.includes(item)));
  return (
    <Popover
      open={open}
      onOpenChange={(aberto) => {
        if (aberto) {
          setOpcoes(value ? value.split(",") : []);
          setBusca("");
          const [de = "", ate = ""] = value.split(",");
          setInicio(de);
          setFim(ate);
        }
        setOpen(aberto);
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={name}
          className={cn(
            "inline-grid size-11 place-items-center rounded-md hover:bg-accent lg:size-6",
            value && "bg-accent text-accent-foreground",
          )}
        >
          <Filter
            size={14}
            aria-hidden="true"
            fill={value ? "currentColor" : "none"}
          />
        </button>
      </PopoverTrigger>
      <PopoverContent aria-label={name} className="w-56">
        <form
          className="grid gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            onApply(
              definition.tipo === "opcoes"
                ? todas
                  ? ""
                  : opcoes.join(",")
                : definition.tipo === "periodo"
                  ? inicio || fim
                    ? [inicio, fim].join(",")
                    : ""
                  : String(
                      new FormData(event.currentTarget).get("valor") ?? "",
                    ).trim(),
            );
            setOpen(false);
          }}
        >
          {definition.tipo === "opcoes" ? (
            <fieldset className="grid gap-1 text-sm">
              <legend className="mb-1 font-semibold">{name}</legend>
              {valores.length > 6 && (
                <Input
                  type="search"
                  aria-label={"Buscar opções de " + label}
                  placeholder="Buscar opções…"
                  value={busca}
                  onChange={(evento) => setBusca(evento.target.value)}
                />
              )}
              <label className="flex min-h-8 items-center gap-2 border-b border-border px-1 font-semibold">
                <Checkbox
                  checked={todas ? true : "indeterminate"}
                  onCheckedChange={() => setOpcoes([])}
                />
                Todos
              </label>
              <div className="max-h-56 overflow-y-auto">
                {definition.opcoes
                  .filter(({ rotulo }) =>
                    rotulo
                      .toLocaleLowerCase("pt-BR")
                      .includes(busca.toLocaleLowerCase("pt-BR")),
                  )
                  .map(({ valor, rotulo, cor }) => (
                    <label
                      key={valor}
                      className="flex min-h-8 items-center gap-2 rounded-md px-1 hover:bg-muted"
                    >
                      <Checkbox
                        checked={opcoes.includes(valor)}
                        disabled={
                          opcoes.length >= 100 && !opcoes.includes(valor)
                        }
                        onCheckedChange={(marcado) =>
                          setOpcoes((atuais) =>
                            marcado
                              ? [...atuais, valor]
                              : atuais.filter((item) => item !== valor),
                          )
                        }
                      />
                      {cor && /^#[0-9a-f]{6}$/i.test(cor) && (
                        <span
                          aria-hidden
                          className="size-2.5 shrink-0 rounded-full border border-foreground/40"
                          style={{ backgroundColor: cor }}
                        />
                      )}
                      {rotulo}
                    </label>
                  ))}
              </div>
            </fieldset>
          ) : definition.tipo === "periodo" ? (
            <fieldset className="grid gap-2 text-sm">
              <legend className="mb-1 font-semibold">{name}</legend>
              <label className="grid gap-1">
                Data inicial
                <Input
                  type="date"
                  value={inicio}
                  max={fim || undefined}
                  onChange={(e) => setInicio(e.target.value)}
                />
              </label>
              <label className="grid gap-1">
                Data final
                <Input
                  type="date"
                  value={fim}
                  min={inicio || undefined}
                  onChange={(e) => setFim(e.target.value)}
                />
              </label>
            </fieldset>
          ) : (
            <label className="grid gap-1 text-sm">
              {name}
              <Input
                name="valor"
                type={
                  definition.tipo === "data"
                    ? "date"
                    : definition.tipo === "hora"
                      ? "time"
                      : "text"
                }
                defaultValue={value}
                inputMode={
                  definition.tipo === "identificador" ||
                  definition.tipo === "inteiro"
                    ? "numeric"
                    : definition.tipo === "monetario"
                      ? "decimal"
                      : undefined
                }
                pattern={
                  definition.tipo === "identificador"
                    ? "[1-9][0-9]{0,18}"
                    : definition.tipo === "inteiro"
                      ? "[0-9]{1,9}"
                      : definition.tipo === "monetario"
                        ? "-?(?:[0-9]{1,12}(?:[.,][0-9]{1,2})?|[0-9]{1,3}(?:[.][0-9]{3}){1,3}(?:,[0-9]{1,2})?)"
                        : undefined
                }
                maxLength={120}
              />
            </label>
          )}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" type="submit">
              Aplicar filtro
            </Button>
            {value && (
              <PopoverClose asChild>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => onApply("")}
                >
                  Limpar
                </Button>
              </PopoverClose>
            )}
          </div>
        </form>
      </PopoverContent>
    </Popover>
  );
}
