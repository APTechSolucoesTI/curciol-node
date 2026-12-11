"use client";

import type {
  listarAgendamentosPortal,
  listarDocumentosPortal,
  listarProcessosPortal,
} from "@curciol/core/portal";
import { formatarBR, horaEmSP } from "@curciol/shared/datas";
import {
  Button,
  ConfigurableTable,
  EmptyState,
  CabecalhoListagemProvider,
  SessaoListagens,
  useEstadoListagem,
  SearchInput,
  StatusBadge,
  type ColunaDef,
  type TableQuery,
} from "@curciol/ui";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  FolderOpen,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useTransition, type ReactNode } from "react";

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

const iconesPortal: Record<string, LucideIcon> = {
  "/portal/processos": FolderOpen,
  "/portal/agendamentos": CalendarDays,
  "/portal/documentos": FileText,
};
export function PreferenciasPortal({
  escopo,
  children,
}: {
  escopo: string;
  children: ReactNode;
}) {
  const pagina = usePathname();
  const Icon = iconesPortal[pagina];
  return (
    <SessaoListagens tipo="portal" escopo={escopo} pagina={pagina}>
      <CabecalhoListagemProvider icone={Icon && <Icon aria-hidden />}>
        {children}
      </CabecalhoListagemProvider>
    </SessaoListagens>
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
  const [salvo, salvar] = useEstadoListagem("parametros", "");
  useEffect(() => {
    if (!atual.size && salvo)
      router.replace(path + "?" + salvo, { scroll: false });
  }, [atual, path, router, salvo]);
  const consultaInicial: TableQuery = {
    page: data.page,
    pageSize: data.pageSize,
    sort: atual.get("sort") ?? undefined,
    dir: atual.get("dir") === "desc" ? "desc" : "asc",
    filters: Object.fromEntries(
      [...atual.entries()]
        .filter(([chave]) => chave.startsWith("f_"))
        .map(([chave, valor]) => [chave.slice(2), valor]),
    ),
  };

  function mudar(
    query: TableQuery,
    busca = atual.get("q") ?? "",
    limpar = false,
  ) {
    const params = new URLSearchParams(atual.toString());
    if (limpar) {
      params.delete("tipo");
      params.delete("assunto");
    }
    if (busca) params.set("q", busca);
    else params.delete("q");
    for (const chave of [...params.keys()])
      if (chave.startsWith("f_")) params.delete(chave);
    for (const [chave, valor] of Object.entries(query.filters ?? {}))
      params.set("f_" + chave, valor);
    for (const chave of ["page", "pageSize", "sort", "dir"] as const) {
      const valor = query[chave];
      if (valor === undefined) params.delete(chave);
      else params.set(chave, String(valor));
    }
    salvar(params.toString());
    atualizar(() => router.replace(path + "?" + params, { scroll: false }));
  }
  const paginacao = (
    <PaginacaoPortal
      data={data}
      mudar={(page) => mudar({ ...consultaInicial, page })}
    />
  );

  return (
    <section aria-label={nome} aria-busy={atualizando} className="min-w-0">
      {atualizando && (
        <p role="status" className="text-sm text-muted-foreground">
          Atualizando…
        </p>
      )}
      <div className="md:hidden">
        {paginacao}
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
        {data.pageSize >= 50 && paginacao}
      </div>
      <div className="hidden md:block">
        <ConfigurableTable
          consultaInicial={consultaInicial}
          listKey={listKey}
          columns={columns}
          data={data}
          getRowId={({ id }) => String(id)}
          ariaLabel={nome}
          onChange={mudar}
          filtrosExternos={
            Number(Boolean(atual.get("q"))) +
            Number(Boolean(atual.get("tipo"))) +
            Number(Boolean(atual.get("assunto")))
          }
          aoLimparFiltros={(query) => mudar(query, "", true)}
          toolbar={
            <SearchInput
              label={"Buscar em " + nome.toLocaleLowerCase("pt-BR")}
              defaultValue={atual.get("q") ?? ""}
              onSearch={(busca) =>
                mudar({ ...consultaInicial, page: 1 }, busca)
              }
            />
          }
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

function filtroCatalogo(
  opcoes: readonly {
    id: bigint | null;
    nome: string | null;
    cor?: string | null;
  }[],
) {
  return {
    tipo: "opcoes" as const,
    opcoes: opcoes.flatMap(({ id, nome, cor }) =>
      id != null && nome ? [{ valor: String(id), rotulo: nome, cor }] : [],
    ),
  };
}

export function ProcessosPortal({
  data,
}: {
  data: Awaited<ReturnType<typeof listarProcessosPortal>>;
}) {
  const params = useSearchParams();
  const filtrado = Boolean(
    params.get("q") ||
    params.get("tipo") ||
    [...params.keys()].some((chave) => chave.startsWith("f_")),
  );
  const colunas: ColunaDef<Processo>[] = [
    {
      id: "numero",
      header: "Número",
      accessorKey: "numero",
      identificadora: true,
      filtro: { tipo: "texto" },
      cell: ({ row }) => processoLink(row.original),
    },
    {
      id: "tipo",
      header: "Tipo",
      accessorKey: "tipo",
      filtro: filtroCatalogo(data.tipos),
    },
    {
      id: "assunto",
      header: "Assunto",
      accessorKey: "assunto",
      filtro: filtroCatalogo(data.assuntos),
    },
    {
      id: "etapa",
      header: "Etapa atual",
      accessorFn: (registro) => registro.etapaAtual?.nome,
      filtro: { tipo: "texto" },
      cell: ({ row }) => row.original.etapaAtual?.nome ?? "—",
    },
  ];
  return (
    <TabelaPortal
      nome="Processos"
      listKey="portal-processos"
      data={data}
      columns={colunas}
      vazio={
        <EmptyState
          title={
            filtrado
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

export function AgendamentosPortal({
  data,
}: {
  data: Awaited<ReturnType<typeof listarAgendamentosPortal>>;
}) {
  const colunas: ColunaDef<Agendamento>[] = [
    {
      id: "agenda",
      header: "Agenda",
      accessorKey: "agenda",
      identificadora: true,
      filtro: filtroCatalogo(data.agendas),
    },
    {
      id: "inicio",
      header: "Data e horário",
      accessorKey: "inicio",
      filtro: { tipo: "periodo" },
      cell: ({ row }) => horario(row.original),
    },
    {
      id: "profissional",
      header: "Profissional",
      accessorKey: "profissional",
      filtro: { tipo: "texto" },
    },
    {
      id: "modalidade",
      header: "Modalidade",
      accessorKey: "online",
      filtro: {
        tipo: "opcoes",
        opcoes: [
          { valor: "online", rotulo: "On-line" },
          { valor: "presencial", rotulo: "Presencial" },
        ],
      },
      cell: ({ row }) => (row.original.online ? "On-line" : "Presencial"),
    },
    {
      id: "estado",
      header: "Situação",
      accessorKey: "estado",
      filtro: filtroCatalogo(data.estados),
      cell: ({ row }) => (
        <StatusBadge label={row.original.estado} cor={row.original.corEstado} />
      ),
    },
  ];
  return (
    <TabelaPortal
      nome="Agendamentos"
      listKey="portal-agendamentos"
      data={data}
      columns={colunas}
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
            <StatusBadge label={registro.estado} cor={registro.corEstado} />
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
    accessorFn: (registro) => registro.modelo ?? registro.nome,
    filtro: { tipo: "texto" },
    cell: ({ row }) => row.original.modelo ?? row.original.nome,
  },
  {
    id: "emitido",
    header: "Emissão",
    accessorKey: "emitidoEm",
    filtro: { tipo: "periodo" },
    cell: ({ row }) => formatarBR(row.original.emitidoEm),
  },
  {
    id: "validade",
    header: "Validade",
    accessorKey: "validade",
    filtro: { tipo: "periodo" },
    cell: ({ row }) =>
      row.original.validade ? formatarBR(row.original.validade) : "—",
  },
  {
    id: "acoes",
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
