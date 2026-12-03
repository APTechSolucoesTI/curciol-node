"use client";

import {
  Button,
  ConfigurableTable,
  EmptyState,
  ErrorState,
  Input,
  Label,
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
import { Download, Eye, Play, Plus, RefreshCw } from "lucide-react";
import { useCallback, useMemo, useRef, useState, type FormEvent } from "react";
import { ErroApi } from "../../lib/api-cliente";
import {
  apiAtendimento,
  BadgeAtendimento,
  classeSelect,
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
  type Modo,
  type Opcao,
  type Opcoes,
} from "./dados";
import { FichasLegadas, PainelFicha } from "./ficha";
import { FormularioAnotacao } from "./formularios";
import { apiApmail, ConversaApmail } from "../email/apmail";

type Painel =
  | { tipo: "ficha"; id: string }
  | { tipo: "cliente"; id: string }
  | { tipo: "anotacao"; ficha?: Ficha; clienteId?: string };
const consultaInicial: TableQuery = { page: 1, pageSize: 10 };
const modos = {
  todos: "Todos os atendimentos",
  proximos: "Próximos atendimentos",
};
type Filtros = Record<string, string>;

const colunasBase: ColunaDef<ItemLista>[] = [
  {
    id: "id",
    header: "Agendamento",
    identificadora: true,
    numerica: true,
    accessorFn: (i) => i.registro.id,
  },
  {
    id: "atendimento",
    header: "Atendimento",
    numerica: true,
    enableSorting: false,
    accessorFn: (i) => i.atendimentoId ?? "—",
  },
  { id: "cliente", header: "Cliente", accessorKey: "cliente" },
  {
    id: "especialidade",
    header: "Especialidade",
    enableSorting: false,
    accessorFn: (i) => i.especialidade ?? "—",
  },
  {
    id: "agenda",
    header: "Agenda",
    enableSorting: false,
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
      />
    ),
  },
];

function FiltroSelect({
  nome,
  rotulo,
  itens,
  valor,
}: {
  nome: string;
  rotulo: string;
  itens: Opcao[];
  valor?: string;
}) {
  return (
    <div className="grid gap-1">
      <Label htmlFor={"atd-filtro-" + nome}>{rotulo}</Label>
      <select
        id={"atd-filtro-" + nome}
        className={classeSelect}
        name={nome}
        defaultValue={valor}
      >
        <option value="">Todos</option>
        {itens.map((item) => (
          <option key={item.id} value={item.id}>
            {item.nome}
          </option>
        ))}
      </select>
    </div>
  );
}

function FiltrosAtendimento({
  opcoes,
  filtros,
  aplicar,
}: {
  opcoes?: Opcoes;
  filtros: Filtros;
  aplicar: (filtros: Filtros) => void;
}) {
  function atualizar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    aplicar(
      Object.fromEntries(
        [...new FormData(e.currentTarget).entries()].flatMap(
          ([nome, valor]) => {
            const texto = String(valor).trim();
            return texto ? [[nome, texto]] : [];
          },
        ),
      ),
    );
  }
  return (
    <details className="rounded-md border border-border bg-card p-3">
      <summary className="cursor-pointer text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring">
        Filtros avançados
        {Object.keys(filtros).length
          ? " (" + Object.keys(filtros).length + ")"
          : ""}
      </summary>
      <form
        key={JSON.stringify(filtros)}
        onSubmit={atualizar}
        className="mt-3 space-y-3"
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["agendamentoId", "Nº do agendamento", "text"],
            ["atendimentoId", "Nº do atendimento", "text"],
            ["inicio", "Data inicial", "date"],
            ["fim", "Data final", "date"],
          ].map(([nome, rotulo, tipo]) => (
            <div key={nome} className="grid gap-1">
              <Label htmlFor={"atd-filtro-" + nome}>{rotulo}</Label>
              <Input
                id={"atd-filtro-" + nome}
                name={nome}
                type={tipo}
                defaultValue={filtros[nome]}
                inputMode={tipo === "text" ? "numeric" : undefined}
                pattern={tipo === "text" ? "[1-9][0-9]{0,18}" : undefined}
              />
            </div>
          ))}
          <FiltroSelect
            nome="agendas"
            rotulo="Agenda"
            itens={opcoes?.agendas ?? []}
            valor={filtros.agendas}
          />
          <FiltroSelect
            nome="estadoId"
            rotulo="Estado"
            itens={opcoes?.estados ?? []}
            valor={filtros.estadoId}
          />
          <FiltroSelect
            nome="especialidadeId"
            rotulo="Especialidade"
            itens={opcoes?.especialidades ?? []}
            valor={filtros.especialidadeId}
          />
          <FiltroSelect
            nome="profissionalId"
            rotulo="Profissional"
            itens={opcoes?.profissionais ?? []}
            valor={filtros.profissionalId}
          />
        </div>
        <Button type="submit" size="sm">Aplicar filtros</Button>
      </form>
    </details>
  );
}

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
            {email ? "APMail" : item.tipo === "AVULSO" ? "Anotação" : "Atendimento"}{" "}
            <span className="font-mono">#{item.id}</span>
          </p>
          {email && <p className="text-sm">{item.assunto || "(sem assunto)"} · {item.emails} e-mail(s)</p>}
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
          <Button size="sm" variant="outline" onClick={() => email ? setConversa(item.id) : abrir(item.id)}>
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
      <Sheet open={Boolean(conversa)} onOpenChange={(aberto) => { if (!aberto) setConversa(undefined); }}>
        <SheetContent className="w-full overflow-y-auto sm:w-[70vw] sm:max-w-4xl">
          <SheetHeader>
            <SheetTitle>Conversa de e-mail</SheetTitle>
            <SheetDescription>Histórico APMail do cliente</SheetDescription>
          </SheetHeader>
          {conversa && <ConversaApmail url={apiApmail(escritorioId, "historico/" + id + "/" + conversa)} />}
        </SheetContent>
      </Sheet>
    </div>
  );
}

export function PaginaAtendimento({
  modoInicial,
  escritorioId,
  fichaInicial,
  clienteInicial,
  acoes,
}: {
  modoInicial: Modo;
  escritorioId: number;
  fichaInicial?: string;
  clienteInicial?: string;
  acoes: Acoes;
}) {
  const [modo, setModo] = useState(modoInicial);
  const [consulta, setConsulta] = useState(consultaInicial);
  const [filtros, setFiltros] = useState<Filtros>({});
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
  const abas = useRef<HTMLDivElement>(null);
  const opcoes = usarAtendimento<Opcoes>("opcoes");
  const param = new URLSearchParams({
    ...filtros,
    modo,
    page: String(consulta.page),
    pageSize: String(consulta.pageSize),
  });
  if (busca) param.set("q", busca);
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
    setFiltros({});
    setConsulta((q) => ({ ...q, page: 1 }));
  }
  function mudarModo(valor: Modo) {
    setModo(valor);
    setConsulta(consultaInicial);
    const url = new URL(window.location.href);
    url.searchParams.set("modo", valor);
    window.history.replaceState(null, "", url);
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
      ...colunasBase,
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
                (modo === "proximos" || item.atendimentoIniciado) && (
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
              {modo === "proximos" &&
                acoes.editar &&
                item.podeManipularAtendimento &&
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
    [abrir, acoes.editar, iniciar, modo, pendente],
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
      listKey={"atendimento." + modo}
      columns={colunas}
      ariaLabel={modos[modo]}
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
            busca || Object.keys(filtros).length
              ? "Nenhum atendimento para os filtros"
              : "Nenhum atendimento encontrado"
          }
          action={
            busca || Object.keys(filtros).length ? (
              <Button variant="outline" onClick={limpar}>
                Limpar filtros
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
      <Tabs value={modo} onValueChange={(valor) => mudarModo(valor as Modo)}>
        <TabsList
          ref={abas}
          className="flex h-auto flex-wrap justify-start gap-1 sm:w-fit"
          aria-label="Listas de atendimento"
        >
          <TabsTrigger value="todos">{modos.todos}</TabsTrigger>
          <TabsTrigger value="proximos">{modos.proximos}</TabsTrigger>
        </TabsList>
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
            {(busca || Object.keys(filtros).length > 0) && (
              <Button variant="outline" onClick={limpar}>
                Limpar filtros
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
          <FiltrosAtendimento
            opcoes={opcoes.dados}
            filtros={filtros}
            aplicar={(novos) => {
              setFiltros(novos);
              setConsulta((q) => ({ ...q, page: 1 }));
            }}
          />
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
        <TabsContent value={modo}>
          {semPermissao ? <NoPermissionState /> : corpoTabela}
        </TabsContent>
      </Tabs>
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
              : abas.current?.querySelector<HTMLElement>(
                  '[aria-selected="true"]',
                );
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
