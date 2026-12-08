"use client";

import {
  adicionarMeses,
  dataISOEmSP,
  formatarBR,
  horaEmSP,
  somarDiasEmSP,
} from "@curciol/shared/datas";
import {
  Button,
  ConfigurableTable,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EmptyState,
  Input,
  Label,
  PageContainer,
  PageHeader,
  SearchInput,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  StatusBadge,
  type ColunaDef,
  type TableQuery,
} from "@curciol/ui";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Eye,
  List,
  Plus,
  RefreshCw,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  diasDaGrade,
  moverGrade,
  periodoDaGrade,
  type Visao,
} from "./calendario/dias";
import { CampoDataAgenda } from "./calendario/campo-data";
import { CorDaAgenda, GradeAgenda, LegendaAgenda } from "./calendario/grade";
import { FiltroSelecao } from "./filtro-selecao";
import {
  classeSelect,
  dataHoraBR,
  EstadoAgenda,
  postAgenda,
  tituloPeriodo,
  useAgenda,
  type Calendario,
  type Detalhe,
  type Item,
  type Opcoes,
  type Opcao,
  type Restricao,
  type TipoPeriodo,
} from "./dados";
import { DetalheAgendamento, type AcoesAgenda } from "./detalhe";
import { FormAgendamento } from "./form-agendamento";
import { FormPeriodo, type ResultadoPeriodo } from "./form-periodo";
import { ConteudoPessoa } from "../pessoas/lista";

type Painel =
  | { tipo: "novo" }
  | { tipo: "detalhe"; id: string }
  | { tipo: "editar"; id: string; financeiroGerado: boolean }
  | { tipo: TipoPeriodo; id?: string }
  | { tipo: "cliente"; id?: string; retorno?: string };
type Lista = { itens: Item[]; total: number; page: number; pageSize: number };
type Filtros = {
  inicio?: string;
  fim?: string;
  horaInicio?: string;
  horaFim?: string;
  estadoId?: string;
  profissionalId?: string;
};
const visoes: Record<Visao, string> = {
  dia: "Dia",
  semana: "Semana",
  mes: "Mês",
  agenda: "Agenda",
};
const hoje = () => dataISOEmSP(new Date());
const tabelaInicial: TableQuery = { page: 1, pageSize: 10 };
const filtrosColunas = {
  cliente: "clienteBusca",
  agenda: "agendaBuscaId",
  data: "data",
  inicio: "inicioExato",
  fim: "fimExato",
  especialidade: "especialidadeId",
  estado: "estadoId",
  online: "online",
};

function filtroPorOpcoes(opcoes: Opcao[]) {
  return {
    tipo: "opcoes" as const,
    opcoes: opcoes.map(({ id, nome }) => ({ valor: id, rotulo: nome })),
  };
}

function horarioOriginal(valor: string) {
  if (!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(valor)) return valor;
  return `${formatarBR(valor.slice(0, 10))} ${valor.slice(11, 16)}`;
}

function PeriodosHistoricos({
  titulo,
  registros,
}: {
  titulo: string;
  registros: {
    id: string;
    descricao: string;
    contexto?: string;
    dtInicio: string;
    dtFinal: string;
    observacao: string | null;
  }[];
}) {
  if (registros.length === 0) return null;
  return (
    <details className="rounded-lg border border-border bg-card p-3">
      <summary className="min-h-11 cursor-pointer rounded-md py-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring lg:min-h-8 lg:py-1">
        {titulo}
      </summary>
      <ul className="mt-2 divide-y divide-border text-sm">
        {registros.map((item) => (
          <li key={item.id} className="grid gap-1 py-2">
            <p className="font-medium">{item.descricao}</p>
            {item.contexto && <p>{item.contexto}</p>}
            <p className="text-muted-foreground">
              Início {horarioOriginal(item.dtInicio)} · Fim{" "}
              {horarioOriginal(item.dtFinal)}
            </p>
            {item.observacao && (
              <p className="whitespace-pre-wrap">{item.observacao}</p>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}

export function PaginaAgenda({
  listagem,
  acoes,
}: {
  listagem: boolean;
  acoes: AcoesAgenda;
}) {
  const [data, setData] = useState(hoje);
  const [visao, setVisao] = useState<Visao>("semana");
  const [agendas, setAgendas] = useState<string[]>();
  const [clientes, setClientes] = useState<Opcao[]>([]);
  const [busca, setBusca] = useState("");
  const [buscaVersao, setBuscaVersao] = useState(0);
  const [filtros, setFiltros] = useState<Filtros>({});
  const [consulta, setConsulta] = useState(tabelaInicial);
  const [versao, setVersao] = useState(0);
  const [painel, setPainel] = useState<Painel>();
  const [legenda, setLegenda] = useState(false);
  const [mensagem, setMensagem] = useState("");
  const [pulados, setPulados] = useState<{ data: string; motivo: string }[]>(
    [],
  );
  const [confirmarExclusao, setConfirmarExclusao] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const [erroExclusao, setErroExclusao] = useState("");
  const gatilho = useRef<HTMLElement | null>(null);
  const opcoes = useAgenda<Opcoes>("opcoes", versao);
  const agendasVisiveis = opcoes.dados?.agendas ?? [];
  const propria = agendasVisiveis.find((a) => a.propria)?.agenda.id;
  const filtroAgendas = agendas ?? (!listagem && propria ? [propria] : []);
  const selecionadas = agendasVisiveis
    .map(({ agenda }) => agenda)
    .filter(({ id }) => filtroAgendas.includes(id));
  const {
    dias,
    visao: visaoEfetiva,
    erro: erroPeriodo,
  } = periodoDaGrade(data, visao, filtros);
  const parametros = new URLSearchParams();
  for (const id of filtroAgendas) parametros.append("agendas", id);
  for (const { id } of clientes) parametros.append("clientes", id);
  if (busca) parametros.set("q", busca);
  for (const [campo, valor] of Object.entries(filtros))
    if (valor) parametros.set(campo, valor);
  if (listagem) {
    parametros.set("origem", "listagem");
    parametros.set("page", String(consulta.page));
    parametros.set("pageSize", String(consulta.pageSize));
    if (consulta.sort) parametros.set("sort", consulta.sort);
    if (consulta.dir) parametros.set("dir", consulta.dir);
    for (const [id, campo] of Object.entries(filtrosColunas)) {
      const valor = consulta.filters?.[id];
      if (valor) parametros.set(campo, valor);
    }
  } else {
    parametros.set("inicio", dias[0]);
    parametros.set("fim", dias.at(-1)!);
  }
  const consultaLista = useAgenda<Lista>(
    listagem && opcoes.dados ? "agendamentos?" + parametros : undefined,
    versao,
    true,
  );
  const calendario = useAgenda<Calendario>(
    !listagem && opcoes.dados && !erroPeriodo
      ? "calendario?" + parametros
      : undefined,
    versao,
  );
  const idAtivo =
    painel?.tipo === "detalhe" || painel?.tipo === "editar"
      ? painel.id
      : undefined;
  const detalhe = useAgenda<Detalhe>(
    idAtivo ? "agendamentos/" + idAtivo : undefined,
    versao,
  );
  const urlPeriodo =
    painel &&
    painel.tipo !== "novo" &&
    painel.tipo !== "detalhe" &&
    painel.tipo !== "editar" &&
    painel.tipo !== "cliente"
      ? "periodos/" + painel.tipo + (painel.id ? "/" + painel.id : "")
      : undefined;
  const periodo = useAgenda<{ registro: Restricao; convidados: string[] }>(
    urlPeriodo && painel && "id" in painel && painel.id
      ? urlPeriodo
      : undefined,
    versao,
  );
  useEffect(
    () => setLegenda(localStorage.getItem("curciol_agenda_legenda") === "true"),
    [],
  );
  const abrir = useCallback((alvo: Painel) => {
    gatilho.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    setConfirmarExclusao(false);
    setErroExclusao("");
    setPainel(alvo);
  }, []);
  const recarregar = () => setVersao((n) => n + 1);

  function concluir(r: {
    pulados: { data: string; motivo: string }[];
    avisos?: string[];
  }) {
    setPainel(undefined);
    setMensagem(r.avisos?.join(" ") || "Registro salvo.");
    setPulados(r.pulados);
    recarregar();
  }
  function atualizarFiltro(chave: keyof Filtros, valor: string) {
    setFiltros((atual) => ({ ...atual, [chave]: valor || undefined }));
    setConsulta((q) => ({ ...q, page: 1 }));
  }
  function navegar(sentido: -1 | 1) {
    setData(moverGrade(filtros.inicio ?? data, visaoEfetiva, sentido));
    setVisao(visaoEfetiva);
    setFiltros((atual) => ({ ...atual, inicio: undefined, fim: undefined }));
  }
  function mudarPeriodo(modo: Visao) {
    if (!listagem) {
      if (filtros.inicio) setData(filtros.inicio);
      setVisao(modo);
      atualizarFiltro("inicio", "");
      atualizarFiltro("fim", "");
      return;
    }
    const atual = hoje();
    const intervalo =
      modo === "mes"
        ? [
            atual.slice(0, 7) + "-01",
            adicionarMeses(atual.slice(0, 7) + "-01", 1),
          ]
        : diasDaGrade(atual, modo);
    const fim =
      modo === "mes"
        ? dataISOEmSP(somarDiasEmSP(intervalo[1], -1))
        : intervalo.at(-1);
    setFiltros((f) => ({ ...f, inicio: intervalo[0], fim }));
    setConsulta((q) => ({ ...q, page: 1 }));
  }
  function limparFiltros() {
    setAgendas([]);
    setClientes([]);
    setBusca("");
    setBuscaVersao((n) => n + 1);
    setFiltros({});
    setConsulta(tabelaInicial);
  }
  const filtroAgenda = (
    <FiltroSelecao
      rotulo="Agendas"
      opcoes={agendasVisiveis.map(({ agenda }) => agenda)}
      selecionados={selecionadas}
      versao={versao}
      alterar={(novas) => {
        setAgendas(novas.map(({ id }) => id));
        setConsulta((q) => ({ ...q, page: 1 }));
      }}
    />
  );
  const abrirLinha = useCallback(
    ({ row }: { row: { original: Item } }) => {
      const item = row.original;
      return (
        <Button
          size="icon"
          variant="ghost"
          aria-label={"Visualizar agendamento de " + item.cliente}
          id={"agenda-detalhe-" + item.registro.id}
          onClick={() => abrir({ tipo: "detalhe", id: item.registro.id })}
        >
          <Eye aria-hidden />
        </Button>
      );
    },
    [abrir],
  );
  const colunas: ColunaDef<Item>[] = [
    {
      id: "cliente",
      header: "Cliente",
      accessorKey: "cliente",
      identificadora: true,
      filtro: { tipo: "texto" },
    },
    {
      id: "data",
      header: "Data",
      accessorFn: (i) => formatarBR(i.registro.dtInicial),
      filtro: { tipo: "data" },
    },
    {
      id: "inicio",
      header: "Início",
      accessorFn: (i) => horaEmSP(i.registro.dtInicial),
      filtro: { tipo: "hora" },
    },
    {
      id: "fim",
      header: "Fim",
      accessorFn: (i) => horaEmSP(i.registro.dtFinal),
      filtro: { tipo: "hora" },
    },
    {
      id: "agenda",
      header: "Agenda",
      accessorKey: "agenda",
      filtro: filtroPorOpcoes(agendasVisiveis.map(({ agenda }) => agenda)),
      cell: ({ row }) => (
        <span className="flex items-center gap-2">
          <CorDaAgenda cor={row.original.corAgenda} />
          {row.original.agenda}
        </span>
      ),
    },
    {
      id: "especialidade",
      header: "Especialidade",
      accessorKey: "especialidade",
      filtro: filtroPorOpcoes([
        ...new Map(opcoes.dados?.especialidades.map((e) => [e.id, e])).values(),
      ]),
    },
    {
      id: "online",
      header: "Online",
      accessorFn: (i) => (i.registro.online ? "Sim" : "Não"),
      filtro: filtroPorOpcoes([
        { id: "true", nome: "Sim" },
        { id: "false", nome: "Não" },
      ]),
    },
    {
      id: "estado",
      header: "Estado",
      accessorKey: "situacao",
      filtro: filtroPorOpcoes(opcoes.dados?.estados ?? []),
      cell: ({ row }) => (
        <StatusBadge
          status={row.original.estado === "confirmado" ? "success" : "default"}
          label={row.original.situacao}
        />
      ),
    },
    { id: "acoes", header: "Ações", enableSorting: false, cell: abrirLinha },
  ];
  const titulo = listagem ? "Listagem" : "Agendamentos";
  const tituloPainel =
    painel?.tipo === "novo"
      ? "Novo agendamento"
      : painel?.tipo === "detalhe"
        ? "Detalhes do agendamento"
        : painel?.tipo === "editar"
          ? "Editar agendamento"
          : painel?.tipo === "cliente"
            ? painel.id
              ? "Cliente"
              : "Novo cliente"
            : painel
              ? tituloPeriodo(painel.tipo)
              : "";
  return (
    <PageContainer>
      <PageHeader
        title={titulo}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <a
                href={
                  listagem ? "/agendamentos/agenda" : "/agendamentos/listagem"
                }
              >
                {listagem ? <CalendarDays aria-hidden /> : <List aria-hidden />}
                {listagem ? "Abrir agenda" : "Visualizar como listagem"}
              </a>
            </Button>
            {!listagem && acoes.criar && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline">Adicionar</Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  {(["compromisso", "bloqueio", "excecao"] as const).map(
                    (tipo) => (
                      <DropdownMenuItem
                        key={tipo}
                        onSelect={() => abrir({ tipo })}
                      >
                        {tituloPeriodo(tipo)}
                      </DropdownMenuItem>
                    ),
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {acoes.criar && (
              <Button
                disabled={!opcoes.dados?.agendas.length}
                onClick={() => abrir({ tipo: "novo" })}
              >
                <Plus aria-hidden /> Novo agendamento
              </Button>
            )}
            {!listagem && acoes.criarCliente && (
              <Button
                variant="outline"
                onClick={() => abrir({ tipo: "cliente" })}
              >
                Cliente
              </Button>
            )}
            {listagem && acoes.exportar && (
              <Button variant="outline" asChild>
                <a
                  href={
                    "/api/agenda/agendamentos/relatorio?imprimir=true&" +
                    parametros
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Imprimir
                </a>
              </Button>
            )}
            <Button variant="outline" onClick={limparFiltros}>
              Limpar filtros
            </Button>
            <Button variant="outline" onClick={recarregar}>
              <RefreshCw aria-hidden /> Atualizar
            </Button>
          </div>
        }
      />
      {mensagem && (
        <p role="status" className="text-sm text-muted-foreground">
          {mensagem}
        </p>
      )}
      {pulados.length > 0 && (
        <section
          className="rounded border border-border p-3"
          aria-label="Datas puladas"
        >
          <h2 className="text-sm font-semibold">Datas puladas</h2>
          <ul className="text-sm">
            {pulados.map((p, i) => (
              <li key={p.data + i}>
                {formatarBR(p.data)} · {p.motivo}
              </li>
            ))}
          </ul>
        </section>
      )}
      <EstadoAgenda consulta={opcoes}>
        {(opcoesAtuais) => (
          <>
            <div className="grid items-start gap-3 rounded-lg border border-border bg-card p-3 sm:grid-cols-2 xl:grid-cols-4">
              {listagem ? (
                <div className="grid content-end gap-1">
                  <span className="text-sm font-semibold">Cliente</span>
                  <SearchInput
                    key={buscaVersao}
                    label="Cliente"
                    placeholder="Buscar pelo nome…"
                    className="max-w-full sm:w-full"
                    onSearch={(q) => {
                      setBusca(q);
                      setConsulta((c) => ({ ...c, page: 1 }));
                    }}
                  />
                </div>
              ) : (
                <>
                  <FiltroSelecao
                    rotulo="Clientes"
                    selecionados={clientes}
                    alterar={setClientes}
                    versao={versao}
                  />
                  {filtroAgenda}
                </>
              )}
              <fieldset
                key={buscaVersao}
                className="grid min-w-0 grid-cols-2 gap-2 sm:col-span-2"
              >
                <legend className="mb-1 text-xs font-semibold">Período</legend>
                <CampoDataAgenda
                  rotulo="Data inicial"
                  valor={filtros.inicio}
                  alterar={(valor) => atualizarFiltro("inicio", valor)}
                />
                <CampoDataAgenda
                  rotulo="Data final"
                  valor={filtros.fim}
                  alterar={(valor) => atualizarFiltro("fim", valor)}
                />
              </fieldset>
              {listagem && filtroAgenda}
              <details className="sm:col-span-2 xl:col-span-4">
                <summary className="min-h-11 w-fit cursor-pointer rounded-md px-2 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring lg:min-h-8 lg:py-1">
                  Filtros avançados
                </summary>
                <div className="mt-2 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {!listagem ? (
                    <Label className="grid gap-1">
                      Estado
                      <select
                        className={classeSelect}
                        value={filtros.estadoId ?? ""}
                        onChange={(e) =>
                          atualizarFiltro("estadoId", e.target.value)
                        }
                      >
                        <option value="">Todos</option>
                        {opcoesAtuais.estados.map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.nome}
                          </option>
                        ))}
                      </select>
                    </Label>
                  ) : (
                    <>
                      <Label className="grid gap-1">
                        Hora inicial
                        <Input
                          type="time"
                          value={filtros.horaInicio ?? ""}
                          onChange={(e) =>
                            atualizarFiltro("horaInicio", e.target.value)
                          }
                        />
                      </Label>
                      <Label className="grid gap-1">
                        Hora final
                        <Input
                          type="time"
                          value={filtros.horaFim ?? ""}
                          onChange={(e) =>
                            atualizarFiltro("horaFim", e.target.value)
                          }
                        />
                      </Label>

                      <Label className="grid gap-1">
                        Profissional
                        <select
                          className={classeSelect}
                          value={filtros.profissionalId ?? ""}
                          onChange={(e) =>
                            atualizarFiltro("profissionalId", e.target.value)
                          }
                        >
                          <option value="">Todos</option>
                          {[
                            ...new Map(
                              opcoesAtuais.agendas.map((a) => [
                                a.agenda.profissionalId,
                                a.profissional,
                              ]),
                            ).entries(),
                          ].map(([id, nome]) => (
                            <option key={id} value={id}>
                              {nome}
                            </option>
                          ))}
                        </select>
                      </Label>
                    </>
                  )}
                </div>
              </details>
            </div>
            {listagem ? (
              <EstadoAgenda consulta={consultaLista}>
                {(d) => (
                  <ConfigurableTable
                    key={buscaVersao}
                    listKey="agenda.agendamentos"
                    ariaLabel="Agendamentos"
                    columns={colunas}
                    data={d}
                    getRowId={(item) => item.registro.id}
                    onChange={setConsulta}
                    loading={consultaLista.carregando}
                    toolbar={
                      <div className="flex flex-wrap gap-2">
                        {(["dia", "semana", "mes"] as const).map((modo) => (
                          <Button
                            key={modo}
                            variant="outline"
                            size="sm"
                            onClick={() => mudarPeriodo(modo)}
                          >
                            {visoes[modo]}
                          </Button>
                        ))}
                      </div>
                    }
                    empty={
                      <EmptyState
                        title={
                          busca ||
                          filtroAgendas.length ||
                          Object.values(filtros).some(Boolean) ||
                          Object.values(consulta.filters ?? {}).some(Boolean)
                            ? "Nenhum agendamento para os filtros"
                            : "Nenhum agendamento cadastrado"
                        }
                      />
                    }
                  />
                )}
              </EstadoAgenda>
            ) : (
              <>
                <div>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-expanded={legenda}
                    aria-controls="agenda-legenda"
                    onClick={() => {
                      setLegenda(!legenda);
                      localStorage.setItem(
                        "curciol_agenda_legenda",
                        String(!legenda),
                      );
                    }}
                  >
                    {legenda ? "Recolher legenda" : "Expandir legenda"}
                  </Button>
                  <div id="agenda-legenda" hidden={!legenda}>
                    <LegendaAgenda estados={opcoesAtuais.estados} />
                  </div>
                </div>
                <nav
                  className="grid items-center gap-2 rounded-lg border border-border bg-card p-2 xl:grid-cols-[1fr_auto_1fr]"
                  aria-label="Controles do calendário"
                >
                  <div className="flex gap-1">
                    <Button
                      variant="outline"
                      size="icon"
                      aria-label="Período anterior"
                      onClick={() => navegar(-1)}
                    >
                      <ChevronLeft aria-hidden />
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => {
                        setData(hoje());
                        setVisao(visaoEfetiva);
                        setFiltros((atual) => ({
                          ...atual,
                          inicio: undefined,
                          fim: undefined,
                        }));
                      }}
                    >
                      Hoje
                    </Button>
                    <Button
                      variant="outline"
                      size="icon"
                      aria-label="Próximo período"
                      onClick={() => navegar(1)}
                    >
                      <ChevronRight aria-hidden />
                    </Button>
                  </div>
                  <h2 className="text-sm font-semibold" aria-live="polite">
                    {formatarBR(dias[0])}
                    {dias.length > 1 && ` – ${formatarBR(dias.at(-1)!)}`}
                  </h2>
                  <div
                    className="flex flex-wrap gap-1 xl:justify-end"
                    role="group"
                    aria-label="Visões do calendário"
                  >
                    {(["dia", "semana", "mes", "agenda"] as const).map(
                      (modo) => (
                        <Button
                          key={modo}
                          variant={
                            modo === visaoEfetiva ? "default" : "outline"
                          }
                          aria-pressed={modo === visaoEfetiva}
                          onClick={() => mudarPeriodo(modo)}
                        >
                          {visoes[modo]}
                        </Button>
                      ),
                    )}
                  </div>
                </nav>
                {erroPeriodo ? (
                  <p role="alert" className="text-sm text-destructive">
                    {erroPeriodo}
                  </p>
                ) : (
                  <EstadoAgenda consulta={calendario}>
                    {(d) => (
                      <>
                        <GradeAgenda
                          dados={d}
                          dias={dias}
                          visao={visaoEfetiva}
                          abrirDia={(dia) => {
                            setData(dia);
                            setVisao("dia");
                            setFiltros({});
                          }}
                          abrir={(id, tipo) =>
                            abrir(
                              tipo === "agendamento"
                                ? { tipo: "detalhe", id }
                                : { tipo, id },
                            )
                          }
                        />
                        <PeriodosHistoricos
                          titulo="Compromissos históricos do período"
                          registros={d.compromissosHistoricos.map((item) => ({
                            ...item,
                            descricao: `${item.tipo} #${item.id} · ${item.agenda}`,
                          }))}
                        />
                        <PeriodosHistoricos
                          titulo="Reservas históricas do período"
                          registros={d.reservasHistoricas.map((item) => ({
                            ...item,
                            descricao: `#${item.id} · ${item.cliente}`,
                            contexto: `${item.agenda} · ${item.estado}`,
                          }))}
                        />
                        <PeriodosHistoricos
                          titulo="Bloqueios históricos do período"
                          registros={d.bloqueiosHistoricos.map((item) => ({
                            ...item,
                            descricao: `Bloqueio #${item.id} · ${item.agenda}`,
                          }))}
                        />
                      </>
                    )}
                  </EstadoAgenda>
                )}
              </>
            )}
            <Sheet
              open={Boolean(painel)}
              onOpenChange={(aberto) => {
                if (!aberto) setPainel(undefined);
              }}
            >
              {painel && (
                <SheetContent
                  className="w-full sm:w-[min(96vw,47rem)]"
                  onCloseAutoFocus={(e) => {
                    const anterior = gatilho.current;
                    if (!anterior) return;
                    e.preventDefault();
                    requestAnimationFrame(() =>
                      (anterior.isConnected
                        ? anterior
                        : document.getElementById(anterior.id)
                      )?.focus(),
                    );
                  }}
                >
                  <SheetHeader>
                    <SheetTitle>{tituloPainel}</SheetTitle>
                    <SheetDescription>
                      {listagem
                        ? "Listagem de agendamentos"
                        : "Agenda do escritório"}
                    </SheetDescription>
                  </SheetHeader>
                  {painel.tipo === "novo" && (
                    <FormAgendamento
                      opcoes={opcoesAtuais}
                      agendaInicial={filtroAgendas[0]}
                      salvar={concluir}
                    />
                  )}
                  {painel.tipo === "detalhe" && (
                    <EstadoAgenda consulta={detalhe}>
                      {(d) => (
                        <DetalheAgendamento
                          dado={d}
                          acoes={acoes}
                          versao={versao}
                          atualizar={recarregar}
                          editar={(financeiroGerado) =>
                            setPainel({
                              tipo: "editar",
                              id: d.registro.id,
                              financeiroGerado,
                            })
                          }
                          abrirCliente={(id) =>
                            setPainel({
                              tipo: "cliente",
                              id,
                              retorno: d.registro.id,
                            })
                          }
                        />
                      )}
                    </EstadoAgenda>
                  )}
                  {painel.tipo === "editar" && (
                    <EstadoAgenda consulta={detalhe}>
                      {(d) => (
                        <>
                          <FormAgendamento
                            key={d.registro.id}
                            opcoes={opcoesAtuais}
                            detalhe={d}
                            financeiroGerado={painel.financeiroGerado}
                            salvar={concluir}
                          />
                          {acoes.excluir && (
                            <Button
                              className="mt-3"
                              variant="outline"
                              disabled={excluindo}
                              onClick={async () => {
                                if (!confirmarExclusao) {
                                  setConfirmarExclusao(true);
                                  return;
                                }
                                setExcluindo(true);
                                setErroExclusao("");
                                try {
                                  await postAgenda(
                                    "agendamentos/" +
                                      d.registro.id +
                                      "/excluir",
                                    {},
                                  );
                                  concluir({ pulados: [] });
                                } catch (erro) {
                                  setErroExclusao(
                                    erro instanceof Error
                                      ? erro.message
                                      : "Não foi possível excluir.",
                                  );
                                } finally {
                                  setExcluindo(false);
                                }
                              }}
                            >
                              {confirmarExclusao
                                ? "Confirmar exclusão"
                                : "Excluir agendamento"}
                            </Button>
                          )}
                          {erroExclusao && (
                            <p role="alert" className="text-destructive">
                              {erroExclusao}
                            </p>
                          )}
                        </>
                      )}
                    </EstadoAgenda>
                  )}
                  {painel.tipo === "cliente" && (
                    <>
                      {painel.retorno && (
                        <Button
                          variant="outline"
                          className="mt-3"
                          onClick={() => {
                            if (painel.retorno)
                              setPainel({
                                tipo: "detalhe",
                                id: painel.retorno,
                              });
                          }}
                        >
                          Voltar ao agendamento
                        </Button>
                      )}
                      <ConteudoPessoa
                        secao="clientes"
                        aba="dados"
                        selecao={painel.id ?? "novo"}
                        podeCriar={acoes.criarCliente}
                        podeEditar={acoes.editarCliente}
                        podeExcluir={false}
                        onMutacao={() => {}}
                        onAbrir={() => {}}
                        onInativado={() => {}}
                        onSalvo={() => {
                          recarregar();
                          if (painel.retorno)
                            setPainel({ tipo: "detalhe", id: painel.retorno });
                          else setPainel(undefined);
                        }}
                      />
                    </>
                  )}
                  {painel.tipo !== "novo" &&
                    painel.tipo !== "detalhe" &&
                    painel.tipo !== "editar" &&
                    painel.tipo !== "cliente" &&
                    (painel.id ? (
                      <EstadoAgenda consulta={periodo}>
                        {(d) =>
                          acoes.editar ? (
                            <FormPeriodo
                              key={d.registro.id}
                              tipo={painel.tipo}
                              dia={data}
                              opcoes={opcoesAtuais}
                              existente={d}
                              podeExcluir={acoes.excluir}
                              salvar={(r: ResultadoPeriodo) => concluir(r)}
                            />
                          ) : (
                            <div className="space-y-2 pt-4">
                              <p>
                                {dataHoraBR(d.registro.dtInicio)} até{" "}
                                {dataHoraBR(d.registro.dtFinal)}
                              </p>
                              <p>{d.registro.observacao}</p>
                            </div>
                          )
                        }
                      </EstadoAgenda>
                    ) : (
                      <FormPeriodo
                        tipo={painel.tipo}
                        dia={data}
                        opcoes={opcoesAtuais}
                        podeExcluir={false}
                        salvar={concluir}
                      />
                    ))}
                </SheetContent>
              )}
            </Sheet>
          </>
        )}
      </EstadoAgenda>
    </PageContainer>
  );
}
