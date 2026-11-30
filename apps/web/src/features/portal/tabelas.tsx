"use client";

import type {
  listarAgendamentosPortal,
  listarDocumentosPortal,
  listarProcessosPortal,
} from "@curciol/core/portal";
import { formatarBR, horaEmSP } from "@curciol/shared/datas";
import { preferenciaListaSchema } from "@curciol/shared/preferencias";
import {
  Button,
  ConfigurableTable,
  EmptyState,
  Input,
  Label,
  PreferenciasTabelaProvider,
  StatusBadge,
  type ColunaDef,
  type TableQuery,
} from "@curciol/ui";
import { ChevronLeft, ChevronRight, Download, Search } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useTransition, type ReactNode } from "react";

type Consulta<T> = {
  itens: T[];
  total: number;
  page: number;
  pageSize: number;
};
type Processo = Awaited<
  ReturnType<typeof listarProcessosPortal>
>["itens"][number];
type Agendamento = Awaited<
  ReturnType<typeof listarAgendamentosPortal>
>["itens"][number];
type Documento = Awaited<
  ReturnType<typeof listarDocumentosPortal>
>["itens"][number];

export function PreferenciasPortal({
  escopo,
  children,
}: {
  escopo: string;
  children: ReactNode;
}) {
  const value = useMemo(
    () => ({
      async ler(lista: string) {
        const valor = localStorage.getItem(
          "curciol:portal:" + escopo + ":" + lista,
        );
        if (!valor) return null;
        return preferenciaListaSchema.safeParse(JSON.parse(valor)).data ?? null;
      },
      async salvar(lista: string, preferencia: unknown) {
        const dados = preferenciaListaSchema.parse(preferencia);
        localStorage.setItem(
          "curciol:portal:" + escopo + ":" + lista,
          JSON.stringify(dados),
        );
      },
    }),
    [escopo],
  );
  return (
    <PreferenciasTabelaProvider value={value}>
      {children}
    </PreferenciasTabelaProvider>
  );
}

function TabelaPortal<T extends { id: bigint }>({
  data,
  columns,
  nome,
  listKey,
  mobile,
  vazio,
}: {
  data: Consulta<T>;
  columns: ColunaDef<T>[];
  nome: string;
  listKey: string;
  mobile: (linha: T) => ReactNode;
  vazio: ReactNode;
}) {
  const router = useRouter();
  const path = usePathname();
  const atual = useSearchParams();
  const [atualizando, atualizar] = useTransition();

  function mudar(query: TableQuery) {
    const params = new URLSearchParams(atual.toString());
    for (const chave of ["page", "pageSize", "sort", "dir"] as const) {
      const valor = query[chave];
      if (valor === undefined) params.delete(chave);
      else params.set(chave, String(valor));
    }
    atualizar(() => router.replace(path + "?" + params, { scroll: false }));
  }

  return (
    <section aria-label={nome} aria-busy={atualizando} className="min-w-0">
      {atualizando && (
        <p role="status" className="text-sm text-muted-foreground">
          Atualizando…
        </p>
      )}
      <div className="md:hidden">
        <PaginacaoPortal
          data={data}
          mudar={(page) =>
            mudar({
              page,
              pageSize: data.pageSize,
              sort: atual.get("sort") ?? undefined,
              dir: atual.get("dir") === "desc" ? "desc" : undefined,
            })
          }
        />
        {data.itens.length ? (
          <ul className="my-3 grid gap-3">
            {data.itens.map((registro) => (
              <li
                key={String(registro.id)}
                className="grid gap-2 rounded-lg border border-border bg-card p-4 text-sm shadow-card"
              >
                {mobile(registro)}
              </li>
            ))}
          </ul>
        ) : (
          vazio
        )}
      </div>
      <div className="hidden md:block">
        <ConfigurableTable
          listKey={listKey}
          columns={columns}
          data={data}
          getRowId={({ id }) => String(id)}
          ariaLabel={nome}
          onChange={mudar}
          empty={vazio}
        />
      </div>
    </section>
  );
}

export function PaginacaoPortal({
  data,
  mudar,
}: {
  data: Pick<Consulta<unknown>, "page" | "pageSize" | "total">;
  mudar: (page: number) => void;
}) {
  const paginas = Math.max(1, Math.ceil(data.total / data.pageSize));
  if (!data.total) return null;
  return (
    <nav
      className="flex flex-wrap items-center justify-between gap-2 text-sm"
      aria-label="Paginação da listagem"
    >
      <span className="tabular-nums text-muted-foreground">
        {Math.min(data.total, (data.page - 1) * data.pageSize + 1)}–
        {Math.min(data.total, data.page * data.pageSize)} de {data.total}
      </span>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="icon"
          className="size-11"
          aria-label="Anterior"
          disabled={data.page <= 1}
          onClick={() => mudar(data.page - 1)}
        >
          <ChevronLeft aria-hidden="true" />
        </Button>
        <span>
          Página <strong aria-current="page">{data.page}</strong> de {paginas}
        </span>
        <Button
          variant="outline"
          size="icon"
          className="size-11"
          aria-label="Próxima"
          disabled={data.page >= paginas}
          onClick={() => mudar(data.page + 1)}
        >
          <ChevronRight aria-hidden="true" />
        </Button>
      </div>
    </nav>
  );
}

function processoLink(registro: Processo) {
  return (
    <Link
      className="inline-flex min-h-11 items-center rounded underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring md:min-h-8"
      href={"/portal/processos/" + registro.id}
    >
      {registro.numero ??
        (registro.preProcesso
          ? registro.descricao || "Pré-processo"
          : "Processo sem número")}
    </Link>
  );
}

const colunasProcessos: ColunaDef<Processo>[] = [
  {
    id: "numero",
    header: "Número",
    accessorKey: "numero",
    identificadora: true,
    cell: ({ row }) => processoLink(row.original),
  },
  { id: "tipo", header: "Tipo", accessorKey: "tipo" },
  { id: "assunto", header: "Assunto", accessorKey: "assunto" },
  {
    id: "etapa",
    header: "Etapa atual",
    enableSorting: false,
    cell: ({ row }) => row.original.etapaAtual?.nome ?? "—",
  },
];

export function ProcessosPortal({ data }: { data: Consulta<Processo> }) {
  const params = useSearchParams();
  const q = params.get("q") ?? "";
  const tipo = params.get("tipo") ?? "";
  return (
    <div key={q + ":" + tipo} className="grid gap-4">
      <form
        action="/portal/processos"
        className="flex flex-wrap items-end gap-3"
      >
        <div className="grid flex-1 gap-2">
          <Label htmlFor="busca-processo-portal">Buscar processos</Label>
          <Input
            id="busca-processo-portal"
            className="min-h-11"
            type="search"
            name="q"
            defaultValue={q}
            placeholder="Número, assunto ou descrição"
            maxLength={150}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="tipo-processo-portal">Tipo</Label>
          <select
            id="tipo-processo-portal"
            name="tipo"
            defaultValue={tipo}
            className="min-h-11 rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring"
          >
            <option value="">Todos</option>
            <option value="JUDICIAL">Judicial</option>
            <option value="EXTRAJUDICIAL">Extrajudicial</option>
          </select>
        </div>
        <Button type="submit" variant="outline" className="min-h-11">
          <Search aria-hidden="true" /> Buscar
        </Button>
        {(q || tipo) && (
          <Button asChild variant="ghost" className="min-h-11">
            <Link href="/portal/processos">
              Limpar filtros ({Number(Boolean(q)) + Number(Boolean(tipo))})
            </Link>
          </Button>
        )}
      </form>
      <TabelaPortal
        nome="Processos"
        listKey="portal-processos"
        data={data}
        columns={colunasProcessos}
        vazio={
          <EmptyState
            title={
              q || tipo
                ? "Nenhum processo atende aos filtros"
                : "Nenhum processo disponível"
            }
          />
        }
        mobile={(registro) => (
          <>
            <div className="min-w-0 break-words font-semibold">
              {processoLink(registro)}
            </div>
            <p className="text-muted-foreground">
              {[registro.tipo, registro.assunto].filter(Boolean).join(" · ")}
            </p>
            {registro.etapaAtual && (
              <div>
                <StatusBadge status="info" label={registro.etapaAtual.nome} />
              </div>
            )}
          </>
        )}
      />
    </div>
  );
}

function horario(registro: Agendamento) {
  return (
    formatarBR(registro.inicio) +
    " · " +
    horaEmSP(registro.inicio) +
    "–" +
    horaEmSP(registro.fim)
  );
}

const colunasAgendamentos: ColunaDef<Agendamento>[] = [
  {
    id: "agenda",
    header: "Agenda",
    accessorKey: "agenda",
    identificadora: true,
    enableSorting: false,
  },
  {
    id: "inicio",
    header: "Data e horário",
    enableSorting: false,
    cell: ({ row }) => horario(row.original),
  },
  {
    id: "profissional",
    header: "Profissional",
    accessorKey: "profissional",
    enableSorting: false,
  },
  {
    id: "modalidade",
    header: "Modalidade",
    enableSorting: false,
    cell: ({ row }) => (row.original.online ? "On-line" : "Presencial"),
  },
  {
    id: "estado",
    header: "Situação",
    enableSorting: false,
    cell: ({ row }) => <StatusBadge label={row.original.estado} />,
  },
];

export function AgendamentosPortal({ data }: { data: Consulta<Agendamento> }) {
  return (
    <TabelaPortal
      nome="Agendamentos"
      listKey="portal-agendamentos"
      data={data}
      columns={colunasAgendamentos}
      vazio={<EmptyState title="Nenhum agendamento disponível" />}
      mobile={(registro) => (
        <>
          <p className="font-semibold">{registro.agenda}</p>
          <p>
            {horario(registro)} · {registro.online ? "On-line" : "Presencial"}
          </p>
          <p className="text-muted-foreground">
            {[registro.profissional, registro.especialidade]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <div>
            <StatusBadge label={registro.estado} />
          </div>
        </>
      )}
    />
  );
}

function baixarPDF(registro: Documento) {
  return (
    <Button asChild variant="outline" className="min-h-11 md:min-h-8">
      <a
        href={"/api/portal/documentos/" + registro.id + "/download"}
        aria-label={"Baixar PDF de " + (registro.modelo ?? registro.nome)}
      >
        <Download aria-hidden="true" /> Baixar PDF
      </a>
    </Button>
  );
}

const colunasDocumentos: ColunaDef<Documento>[] = [
  {
    id: "nome",
    header: "Documento",
    identificadora: true,
    enableSorting: false,
    cell: ({ row }) => row.original.modelo ?? row.original.nome,
  },
  {
    id: "emitido",
    header: "Emissão",
    enableSorting: false,
    cell: ({ row }) => formatarBR(row.original.emitidoEm),
  },
  {
    id: "validade",
    header: "Validade",
    enableSorting: false,
    cell: ({ row }) =>
      row.original.validade ? formatarBR(row.original.validade) : "—",
  },
  {
    id: "baixar",
    header: "Ações",
    enableSorting: false,
    cell: ({ row }) => baixarPDF(row.original),
  },
];

export function DocumentosPortal({ data }: { data: Consulta<Documento> }) {
  return (
    <TabelaPortal
      nome="Documentos"
      listKey="portal-documentos"
      data={data}
      columns={colunasDocumentos}
      vazio={<EmptyState title="Nenhum documento disponível" />}
      mobile={(registro) => (
        <>
          <p className="break-words font-semibold">
            {registro.modelo ?? registro.nome}
          </p>
          <p className="text-muted-foreground">
            Emissão em {formatarBR(registro.emitidoEm)}
          </p>
          {registro.validade && (
            <p className="text-muted-foreground">
              Validade até {formatarBR(registro.validade)}
            </p>
          )}
          <div>{baixarPDF(registro)}</div>
        </>
      )}
    />
  );
}
