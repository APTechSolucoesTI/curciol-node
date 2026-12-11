"use client";

import {
  Button,
  ConfigurableTable,
  EmptyState,
  ErrorState,
  NoPermissionState,
  PageContainer,
  PageHeader,
  SearchInput,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  type ColunaDef,
  type TableQuery,
} from "@curciol/ui";
import { Download, Eraser, Eye, Play, Plus, RefreshCw } from "lucide-react";
import { dataISOEmSP } from "@curciol/shared/datas";
import { useCallback, useMemo, useRef, useState } from "react";
import { ErroApi } from "../../lib/api-cliente";
import {
  apiAtendimento,
  BadgeAtendimento,
  dataHora,
  enviarAtendimento,
  EstadoAtendimento,
  mensagem,
  usarAtendimento,
  type Acoes,
  type Ficha,
  type ItemCliente,
  type ItemLista,
  type Lista,
  type Opcoes,
} from "./dados";
import { FichasLegadas, PainelFicha } from "./ficha";
import { FormularioAnotacao } from "./formularios";
import { apiApmail, ConversaApmail } from "../email/apmail";

type Painel =
  | { tipo: "ficha"; id: string }
  | { tipo: "cliente"; id: string }
  | { tipo: "anotacao"; ficha?: Ficha; clienteId?: string };
const consultaInicial: TableQuery = { page: 1, pageSize: 20 };
const colunasBase: ColunaDef<ItemLista>[] = [
  {
    id: "id",
    header: "Código do agendamento",
    identificadora: true,
    numerica: true,
    accessorFn: (i) => i.registro.id,
  },
  {
    id: "atendimento",
    header: "Código do atendimento",
    numerica: true,
    accessorFn: (i) => i.atendimentoId ?? "—",
  },
  { id: "cliente", header: "Cliente", accessorKey: "cliente" },
  {
    id: "especialidade",
    header: "Especialidade",
    accessorFn: (i) => i.especialidade ?? "—",
  },
  {
    id: "agenda",
    header: "Agenda",
    accessorKey: "agenda",
  },
  {
    id: "inicio",
    header: "Início",
    accessorFn: (i) => dataHora(i.registro.dtInicial),
    cell: ({ row }) => (
      <time
        className="whitespace-nowrap font-mono tabular-nums"
        dateTime={row.original.registro.dtInicial}
      >
        {dataHora(row.original.registro.dtInicial)}
      </time>
    ),
  },
  {
    id: "fim",
    header: "Fim",
    accessorFn: (i) => dataHora(i.registro.dtFinal),
    cell: ({ row }) => (
      <time
        className="whitespace-nowrap font-mono tabular-nums"
        dateTime={row.original.registro.dtFinal}
      >
        {dataHora(row.original.registro.dtFinal)}
      </time>
    ),
  },
  {
    id: "estado",
    header: "Estado",
    accessorKey: "situacao",
    cell: ({ row }) => (
      <BadgeAtendimento
        estado={row.original.estado}
        rotulo={row.original.situacao}
        cor={row.original.cor}
      />
    ),
  },
];

function HistoricoCliente({
  id,
  escritorioId,
  versao,
  abrir,
  criar,
}: {
  id: string;
  escritorioId: number;
  versao: number;
  abrir: (id: string) => void;
  criar?: () => void;
}) {
  const [pagina, setPagina] = useState(1);
  const [aba, setAba] = useState("lista");
  const [conversa, setConversa] = useState<string>();
  const consulta = usarAtendimento<{
    itens: ItemCliente[];
    fichasLegadas: Ficha["fichasLegadas"];
    total: number;
    page: number;
    pageSize: number;
  }>("clientes/" + id + "?page=" + pagina, versao);
  function entrada(item: ItemCliente, linhaDoTempo: boolean) {
    const email = item.tipo === "APMAIL";
    return (
      <li
        key={item.tipo + "-" + item.id}
        className="flex flex-wrap items-start justify-between gap-3 p-3"
      >
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-sm font-semibold">
            {email
              ? "APMail"
              : item.tipo === "AVULSO"
                ? "Anotação"
                : "Atendimento"}{" "}
            <span className="font-mono">#{item.id}</span>
          </p>
          {email && (
            <p className="text-sm">
              {item.assunto || "(sem assunto)"} · {item.emails} e-mail(s)
            </p>
          )}
          <p className="text-sm">
            {item.profissional} {item.agenda && "· " + item.agenda}
          </p>
          <p className="text-xs text-muted-foreground">
            {dataHora(item.inicio)} {item.fim && "até " + dataHora(item.fim)}
          </p>
          {item.especialidade && (
            <p className="text-xs">{item.especialidade}</p>
          )}
          {linhaDoTempo && item.estado && (
            <p className="text-xs">{item.estado}</p>
          )}
          {item.primeiroHistorico && (
            <details className="text-sm">
              <summary className="cursor-pointer font-medium">
                Ver primeira entrada
              </summary>
              <p className="mt-1 whitespace-pre-wrap break-words">
                {item.primeiroHistorico}
              </p>
            </details>
          )}
        </div>
        {item.podeAbrir && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => (email ? setConversa(item.id) : abrir(item.id))}
          >
            {email ? "Ver conversa" : "Acessar atendimento"}
          </Button>
        )}
      </li>
    );
  }
  return (
    <div className="mt-4 space-y-3">
      {criar && (
        <Button onClick={criar}>
          <Plus aria-hidden /> Nova anotação
        </Button>
      )}
      <EstadoAtendimento consulta={consulta}>
        {({ itens, total, pageSize, fichasLegadas }) => (
          <>
            {itens.length ? (
              <Tabs value={aba} onValueChange={setAba}>
                <TabsList aria-label="Histórico do cliente">
                  <TabsTrigger value="lista">Atendimentos</TabsTrigger>
                  <TabsTrigger value="tempo">Linha do tempo</TabsTrigger>
                </TabsList>
                <TabsContent value="lista">
                  <ul className="divide-y divide-border rounded-md border border-border">
                    {itens.map((item) => entrada(item, false))}
                  </ul>
                </TabsContent>
                <TabsContent value="tempo">
                  <ol className="divide-y divide-border rounded-md border border-border">
                    {itens.map((item) => entrada(item, true))}
                  </ol>
                </TabsContent>
                <nav
                  aria-label="Paginação do histórico"
                  className="mt-3 flex flex-wrap items-center justify-between gap-2"
                >
                  <span className="text-xs text-muted-foreground">
                    {(pagina - 1) * pageSize + 1}–
                    {Math.min(pagina * pageSize, total)} de {total}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={pagina === 1}
                      onClick={() => setPagina((p) => p - 1)}
                    >
                      Anterior
                    </Button>
                    <span className="text-xs">
                      Página {pagina} de {Math.ceil(total / pageSize)}
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={pagina * pageSize >= total}
                      onClick={() => setPagina((p) => p + 1)}
                    >
                      Próxima
                    </Button>
                  </div>
                </nav>
              </Tabs>
            ) : fichasLegadas.length === 0 ? (
              <EmptyState title="Nenhum atendimento para este cliente" />
            ) : null}
            <FichasLegadas fichas={fichasLegadas} />
          </>
        )}
      </EstadoAtendimento>
      <Sheet
        open={Boolean(conversa)}
        onOpenChange={(aberto) => {
          if (!aberto) setConversa(undefined);
        }}
      >
        <SheetContent className="w-full overflow-y-auto sm:w-[70vw] sm:max-w-4xl">
          <SheetHeader>
            <SheetTitle>Conversa de e-mail</SheetTitle>
            <SheetDescription>Histórico APMail do cliente</SheetDescription>
          </SheetHeader>
          {conversa && (
            <ConversaApmail
              url={apiApmail(escritorioId, "historico/" + id + "/" + conversa)}
            />
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

export function PaginaAtendimento({
  escritorioId,
  fichaInicial,
  clienteInicial,
  acoes,
}: {
  escritorioId: number;
  fichaInicial?: string;
  clienteInicial?: string;
  acoes: Acoes;
}) {
  const [consulta, setConsulta] = useState(consultaInicial);
  const [busca, setBusca] = useState("");
  const [buscaVersao, setBuscaVersao] = useState(0);
  const [versao, setVersao] = useState(0);
  const [pendente, setPendente] = useState<string>();
  const [erroAcao, setErroAcao] = useState("");
  const [painel, setPainel] = useState<Painel | undefined>(
    fichaInicial
      ? { tipo: "ficha", id: fichaInicial }
      : clienteInicial
        ? { tipo: "cliente", id: clienteInicial }
        : undefined,
  );
  const gatilho = useRef<HTMLElement | null>(null);
  const opcoes = usarAtendimento<Opcoes>("opcoes");
  const param = new URLSearchParams({
    page: String(consulta.page),
    pageSize: String(consulta.pageSize),
  });
  if (busca) param.set("q", busca);
  for (const [id, campo] of Object.entries({
    id: "agendamentoId",
    atendimento: "atendimentoId",
    cliente: "clienteBusca",
    especialidade: "especialidadeIds",
    agenda: "agendaBuscaIds",
    inicio: "data",
    fim: "dataFim",
    estado: "estadoIds",
  })) {
    const valor = consulta.filters?.[id];
    if (valor) param.set(campo, valor);
  }
  if (consulta.sort) param.set("sort", consulta.sort);
  if (consulta.dir) param.set("dir", consulta.dir);
  const lista = usarAtendimento<Lista>("lista?" + param, versao);
  const ficha = usarAtendimento<Ficha>(
    painel?.tipo === "ficha" ? "fichas/" + painel.id : undefined,
    versao,
  );

  const abrir = useCallback((atual: Painel) => {
    if (!gatilho.current && document.activeElement instanceof HTMLElement)
      gatilho.current = document.activeElement;
    setPainel(atual);
  }, []);
  function atualizar() {
    setVersao((n) => n + 1);
  }
  function limpar() {
    setBusca("");
    setBuscaVersao((n) => n + 1);
    setConsulta((q) => ({ ...q, filters: undefined, page: 1 }));
  }
  const iniciar = useCallback(
    async (item: ItemLista) => {
      if (pendente) return;
      if (document.activeElement instanceof HTMLElement)
        gatilho.current = document.activeElement;
      setPendente(item.registro.id);
      setErroAcao("");
      try {
        const resultado = await enviarAtendimento<{ atendimentoId: string }>(
          "agendamentos/" + item.registro.id + "/iniciar",
        );
        setPainel({ tipo: "ficha", id: resultado.atendimentoId });
        setVersao((n) => n + 1);
      } catch (falha) {
        gatilho.current = null;
        setErroAcao(mensagem(falha));
      } finally {
        setPendente(undefined);
      }
    },
    [pendente],
  );
  const colunas = useMemo<ColunaDef<ItemLista>[]>(
    () => [
      ...colunasBase.map((coluna): ColunaDef<ItemLista> => {
        const valores =
          coluna.id === "agenda"
            ? opcoes.dados?.agendas
            : coluna.id === "especialidade"
              ? opcoes.dados?.especialidades
              : coluna.id === "estado"
                ? opcoes.dados?.estados
                : undefined;
        if (["agenda", "especialidade", "estado"].includes(coluna.id))
          return {
            ...coluna,
            filtro: {
              tipo: "opcoes",
              opcoes: (valores ?? []).map(({ id, nome, cor }) => ({
                valor: id,
                rotulo: nome,
                cor,
              })),
            },
          };
        return {
          ...coluna,
          filtro: {
            tipo: ["inicio", "fim"].includes(coluna.id)
              ? "data"
              : ["id", "atendimento"].includes(coluna.id)
                ? "identificador"
                : "texto",
          },
        };
      }),
      {
        id: "acoes",
        header: "Ações",
        enableSorting: false,
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div className="flex min-w-16 gap-1">
              {item.podeManipularAtendimento &&
                item.atendimentoId &&
                item.atendimentoIniciado && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={"Entrar no atendimento de " + item.cliente}
                    title="Entrar no atendimento"
                    onClick={() =>
                      abrir({ tipo: "ficha", id: item.atendimentoId! })
                    }
                  >
                    <Eye aria-hidden />
                  </Button>
                )}
              {!item.atendimentoIniciado &&
                acoes.editar &&
                item.podeManipularAtendimento &&
                dataISOEmSP(item.registro.dtInicial) ===
                  dataISOEmSP(new Date()) &&
                item.estado === "confirmado" && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={"Iniciar atendimento de " + item.cliente}
                    title="Iniciar atendimento"
                    disabled={Boolean(pendente)}
                    onClick={() => void iniciar(item)}
                  >
                    <Play aria-hidden />
                  </Button>
                )}
            </div>
          );
        },
      },
    ],
    [abrir, acoes.editar, iniciar, opcoes.dados, pendente],
  );

  const semPermissao =
    lista.erro instanceof ErroApi && [401, 403].includes(lista.erro.status);
  const tituloPainel =
    painel?.tipo === "ficha"
      ? "Atendimento " + painel.id
      : painel?.tipo === "cliente"
        ? "Histórico do cliente"
        : painel?.ficha
          ? "Editar anotação"
          : "Nova anotação";
  const corpoTabela = (
    <ConfigurableTable
      key={buscaVersao}
      listKey="atendimento.todos"
      columns={colunas}
      ariaLabel="Todos os atendimentos"
      getRowId={(item) => item.registro.id}
      data={
        lista.dados ?? {
          itens: [],
          total: 0,
          page: consulta.page,
          pageSize: consulta.pageSize,
        }
      }
      loading={lista.carregando}
      error={lista.erro}
      onRetry={lista.tentar}
      onChange={setConsulta}
      empty={
        <EmptyState
          title={
            busca || Object.keys(consulta.filters ?? {}).length
              ? "Nenhum atendimento para os filtros"
              : "Nenhum atendimento encontrado"
          }
          action={
            busca || Object.keys(consulta.filters ?? {}).length ? (
              <Button variant="outline" onClick={limpar}>
                <Eraser aria-hidden /> Limpar filtros
              </Button>
            ) : undefined
          }
        />
      }
    />
  );

  return (
    <PageContainer>
      <PageHeader
        title="Atendimento"
        actions={
          acoes.criar && (
            <Button onClick={() => abrir({ tipo: "anotacao" })}>
              <Plus aria-hidden /> Nova anotação
            </Button>
          )
        }
      />
      <div className="mb-2 mt-3 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <SearchInput
            key={buscaVersao}
            label="Buscar cliente"
            placeholder="Buscar cliente…"
            onSearch={(valor) => {
              setBusca(valor);
              setConsulta((q) => ({ ...q, page: 1 }));
            }}
            loading={Boolean(busca && lista.carregando)}
          />
          <Button variant="outline" onClick={atualizar}>
            <RefreshCw aria-hidden /> Atualizar
          </Button>
          {(busca || Object.keys(consulta.filters ?? {}).length > 0) && (
            <Button variant="outline" onClick={limpar}>
              <Eraser aria-hidden /> Limpar filtros
            </Button>
          )}
          {acoes.exportar && (
            <details className="relative">
              <summary className="flex min-h-9 cursor-pointer items-center gap-2 rounded-md border border-input bg-background px-3 text-sm font-medium">
                <Download size={16} aria-hidden /> Exportar
              </summary>
              <ul className="absolute left-0 z-20 mt-1 w-32 rounded-md border border-border bg-popover p-1 shadow-sm">
                {["csv", "pdf", "xlsx"].map((formato) => (
                  <li key={formato}>
                    <a
                      className="block rounded-sm p-2 text-sm hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                      href={
                        apiAtendimento +
                        "exportacao?" +
                        param +
                        "&formato=" +
                        formato
                      }
                    >
                      {formato.toUpperCase()}
                    </a>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
        {opcoes.erro !== undefined && (
          <ErrorState
            description="Não foi possível carregar os filtros."
            onRetry={opcoes.tentar}
          />
        )}
        {erroAcao && (
          <p role="alert" className="text-sm text-destructive">
            {erroAcao}
          </p>
        )}
        {pendente && (
          <p role="status" className="text-sm">
            Iniciando atendimento…
          </p>
        )}
      </div>
      {semPermissao ? <NoPermissionState /> : corpoTabela}
      <Sheet
        open={Boolean(painel)}
        onOpenChange={(aberto) => {
          if (!aberto) setPainel(undefined);
        }}
      >
        <SheetContent
          className="w-full max-w-5xl"
          onCloseAutoFocus={(evento) => {
            const elemento = gatilho.current?.isConnected
              ? gatilho.current
              : undefined;
            if (elemento) {
              evento.preventDefault();
              requestAnimationFrame(() => elemento.focus());
            }
            gatilho.current = null;
          }}
        >
          <SheetHeader className="pr-12">
            <SheetTitle>{tituloPainel}</SheetTitle>
            <SheetDescription>
              {painel?.tipo === "ficha"
                ? "Ficha e registros do atendimento"
                : "Atendimentos do escritório"}
            </SheetDescription>
          </SheetHeader>
          {painel?.tipo === "ficha" && (
            <EstadoAtendimento consulta={ficha}>
              {(dados) => (
                <PainelFicha
                  key={dados.registro.id}
                  ficha={dados}
                  acoes={acoes}
                  atualizar={atualizar}
                  verHistoricoCliente={(id) => abrir({ tipo: "cliente", id })}
                  editarAnotacao={(registro) =>
                    abrir({ tipo: "anotacao", ficha: registro })
                  }
                />
              )}
            </EstadoAtendimento>
          )}
          {painel?.tipo === "cliente" && (
            <HistoricoCliente
              id={painel.id}
              escritorioId={escritorioId}
              versao={versao}
              abrir={(id) => abrir({ tipo: "ficha", id })}
              criar={
                acoes.criar
                  ? () => abrir({ tipo: "anotacao", clienteId: painel.id })
                  : undefined
              }
            />
          )}
          {painel?.tipo === "anotacao" && (
            <div className="mt-4">
              <EstadoAtendimento consulta={opcoes}>
                {(dados) => (
                  <FormularioAnotacao
                    opcoes={dados}
                    ficha={painel.ficha}
                    clienteInicial={painel.clienteId}
                    sucesso={(id) => {
                      abrir({ tipo: "ficha", id });
                      atualizar();
                    }}
                  />
                )}
              </EstadoAtendimento>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </PageContainer>
  );
}
