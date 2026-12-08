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
  Filter,
} from "lucide-react";
import { useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ContextoPreferenciasTabela } from "./preferencias-tabela";
import { cn } from "../../lib/utils";
import { EmptyState, ErrorState, LoadingState } from "../data-state";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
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
    | { tipo: "texto" | "data" | "hora" }
    | {
        tipo: "opcoes";
        opcoes: readonly { valor: string; rotulo: string }[];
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
};

function Pagination({
  page,
  pageSize,
  total,
  onPage,
  quantidade,
  temProxima,
}: Omit<TableData<unknown>, "itens"> & {
  onPage: (page: number) => void;
  quantidade: number;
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
        {temProxima === undefined
          ? `${first}–${last} de ${total}`
          : quantidade
            ? `${(page - 1) * pageSize + 1}–${(page - 1) * pageSize + quantidade}`
            : "0 registros"}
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
          Página {page} {temProxima === undefined && `de ${totalPages}`}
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
}: ConfigurableTableProps<T>) {
  const [settings, setSettings] = useState<
    Pick<ColumnSettings, "order" | "visibility">
  >({ order: [], visibility: {} });
  const [sorting, setSorting] = useState<SortingState>([]);
  const [columnFilters, setColumnFilters] = useState<Record<string, string>>(
    {},
  );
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
      quantidade={data.itens.length}
      temProxima={temProxima}
      onPage={(page) => goTo(page, data.pageSize, sorting)}
    />
  );

  return (
    <section
      aria-label={ariaLabel}
      aria-busy={loading || undefined}
      data-list-key={listKey}
      className="grid min-w-0 gap-2 rounded-xl border border-border bg-card p-3 shadow-card"
    >
      <div className="flex flex-wrap items-center gap-2">
        {pagination}
        <div className="flex flex-1 flex-wrap items-center gap-2">
          {toolbar && (
            <div className="mr-auto flex min-w-0 flex-wrap items-center gap-2">
              {toolbar}
            </div>
          )}
          {Object.keys(columnFilters).length > 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => applyFilters({})}
            >
              Limpar filtros ({Object.keys(columnFilters).length})
            </Button>
          )}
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
      <div
        role="region"
        aria-label={ariaLabel + " — área com rolagem"}
        tabIndex={0}
        className="max-h-[calc(100dvh-16rem)] overflow-auto rounded-md border border-border bg-card"
      >
        <Table aria-label={ariaLabel} className="min-w-max">
          <TableHeader className="sticky top-0 z-20">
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
                  const content = flexRender(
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
                        "whitespace-nowrap bg-muted text-primary-action-hover",
                        isAction(header.column.id) && "sticky left-0 z-10 w-20",
                        column?.numerica && "text-right",
                        !actions &&
                          column?.id === primary &&
                          "sticky left-0 z-10 lg:static",
                      )}
                    >
                      <div
                        className={cn(
                          "flex items-center gap-1",
                          column?.numerica && "justify-end",
                        )}
                      >
                        {sortable ? (
                          <button
                            type="button"
                            aria-label={"Ordenar por " + label}
                            onClick={header.column.getToggleSortingHandler()}
                            className="inline-flex min-h-11 items-center gap-1 rounded-sm text-left hover:text-foreground hover:underline lg:min-h-8"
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
                        column?.numerica && "text-right tabular-nums",
                        "border-b border-border px-2 py-1.5 text-xs",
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
  return (
    <Popover open={open} onOpenChange={setOpen}>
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
              String(
                new FormData(event.currentTarget).get("valor") ?? "",
              ).trim(),
            );
            setOpen(false);
          }}
        >
          <label className="grid gap-1 text-sm">
            {name}
            {definition.tipo === "opcoes" ? (
              <select
                name="valor"
                defaultValue={value}
                className="min-h-11 rounded-md border border-input bg-card px-2 lg:min-h-8"
              >
                <option value="">Todos</option>
                {definition.opcoes.map((opcao) => (
                  <option key={opcao.valor} value={opcao.valor}>
                    {opcao.rotulo}
                  </option>
                ))}
              </select>
            ) : (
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
                maxLength={120}
              />
            )}
          </label>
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
