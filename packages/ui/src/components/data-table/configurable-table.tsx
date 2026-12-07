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
} from "lucide-react";
import { useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ContextoPreferenciasTabela } from "./preferencias-tabela";
import { cn } from "../../lib/utils";
import { EmptyState, ErrorState, LoadingState } from "../data-state";
import { Button } from "../ui/button";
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
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs tabular-nums"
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
        <span>
          Página{" "}
          <span
            aria-current="page"
            className="rounded-sm bg-primary-action px-2 py-1 font-semibold text-primary-foreground"
          >
            {page}
          </span>{" "}
          {temProxima === undefined && `de ${totalPages}`}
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
  const [columnFilters, setColumnFilters] = useState<Record<string, string>>({});
  const preferencias = useContext(ContextoPreferenciasTabela);
  const alterada = useRef(false);
  const gravacoes = useRef(Promise.resolve());
  const primary =
    columns.find((column) => column.identificadora)?.id ?? columns[0]?.id;
  const options = columns.map((column) => ({
    id: column.id,
    label:
      column.rotulo ??
      (typeof column.header === "string" ? column.header : column.id),
    required: column.id === primary || Boolean(column.identificadora),
  }));
  const order = [
    ...settings.order.filter((id) =>
      columns.some((column) => column.id === id),
    ),
    ...columns
      .filter((column) => !settings.order.includes(column.id))
      .map((column) => column.id),
  ];
  const visibility = Object.fromEntries(
    options.map(({ id, required }) => [
      id,
      required || settings.visibility[id] !== false,
    ]),
  );

  function goTo(page: number, pageSize: number, currentSort: SortingState, filters = columnFilters) {
    const active = currentSort[0];
    onChange(
      active
        ? {
            page,
            pageSize,
            sort: active.id,
            dir: active.desc ? "desc" : "asc",
            filters,
          }
        : { page, pageSize, filters },
    );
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
      className="grid min-w-0 gap-3"
    >
      <div className="flex flex-wrap items-center justify-end gap-2">
        {toolbar && (
          <div className="mr-auto flex min-w-0 flex-wrap items-center gap-2">
            {toolbar}
          </div>
        )}
        <ColumnSettingsDialog
          columns={options}
          settings={{ order, visibility, pageSize: data.pageSize }}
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
      {pagination}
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
                        "h-9 whitespace-nowrap bg-muted px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground",
                        column?.numerica && "text-right",
                        column?.id === primary &&
                          "sticky left-0 z-10 lg:static",
                      )}
                    >
                      <div className="flex min-w-[7rem] flex-col gap-1">
                        {sortable ? (
                          <button
                            type="button"
                            aria-label={"Ordenar por " + label}
                            onClick={header.column.getToggleSortingHandler()}
                            className="inline-flex min-h-7 items-center gap-1 rounded-sm text-left hover:text-foreground hover:underline"
                          >
                            {content}
                            <Icon aria-hidden="true" size={12} />
                          </button>
                        ) : (
                          <span className="inline-flex min-h-7 items-center">
                            {content}
                          </span>
                        )}
                        {column?.id !== primary && (
                          <input
                            aria-label={`Filtrar por ${label}`}
                            value={columnFilters[header.column.id] ?? ""}
                            onChange={(event) => {
                              const filters = {
                                ...columnFilters,
                                [header.column.id]: event.target.value,
                              };
                              if (!event.target.value)
                                delete filters[header.column.id];
                              setColumnFilters(filters);
                              goTo(1, data.pageSize, sorting, filters);
                            }}
                            placeholder="Filtrar…"
                            className="h-6 w-full rounded border border-input bg-card px-1.5 text-[11px] font-normal normal-case tracking-normal text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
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
      {data.total > data.pageSize && pagination}
    </section>
  );
}
