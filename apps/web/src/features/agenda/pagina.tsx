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
  Checkbox,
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
import { diasDaGrade, moverGrade, type Visao } from "./calendario/dias";
import { GradeAgenda } from "./calendario/grade";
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
  especialidadeId?: string;
  online?: string;
};
const visoes: Record<Visao, string> = {
  dia: "Dia",
  semana: "Semana",
  mes: "Mês",
};
const hoje = () => dataISOEmSP(new Date());
const tabelaInicial: TableQuery = { page: 1, pageSize: 10 };

function horarioOriginal(valor: string) {
  if (!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(valor)) return valor;
  return `${formatarBR(valor.slice(0, 10))} ${valor.slice(11, 16)}`;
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
  const filtroAgendas =
    agendas ??
    (opcoes.dados?.agendas[0] ? [opcoes.dados.agendas[0].agenda.id] : []);
  let dias = diasDaGrade(data, visao);
  if (
    !listagem &&
    filtros.inicio &&
    filtros.fim &&
    filtros.inicio <= filtros.fim
  ) {
    const relativos: string[] = [];
    for (
      let d = filtros.inicio;
      d <= filtros.fim && relativos.length < 42;
      d = dataISOEmSP(somarDiasEmSP(d, 1))
    )
      relativos.push(d);
    if (relativos.length) dias = relativos;
  }
  const parametros = new URLSearchParams();
  for (const id of filtroAgendas) parametros.append("agendas", id);
  if (busca) parametros.set("q", busca);
  for (const [campo, valor] of Object.entries(filtros))
    if (valor) parametros.set(campo, valor);
  if (listagem) {
    parametros.set("origem", "listagem");
    parametros.set("page", String(consulta.page));
    parametros.set("pageSize", String(consulta.pageSize));
    if (consulta.sort) parametros.set("sort", consulta.sort);
    if (consulta.dir) parametros.set("dir", consulta.dir);
  } else {
    parametros.set("inicio", dias[0]);
    parametros.set("fim", dias.at(-1)!);
  }
  const consultaLista = useAgenda<Lista>(
    listagem && opcoes.dados ? "agendamentos?" + parametros : undefined,
    versao,
  );
  const calendario = useAgenda<Calendario>(
    !listagem && opcoes.dados ? "calendario?" + parametros : undefined,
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
    setData(moverGrade(filtros.inicio ?? data, visao, sentido));
    setFiltros((atual) => ({ ...atual, inicio: undefined, fim: undefined }));
  }
  function mudarPeriodo(modo: Visao) {
    if (!listagem) {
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
    },
    {
      id: "inicio",
      header: "Data e início",
      accessorFn: (i) => dataHoraBR(i.registro.dtInicial),
    },
    {
      id: "fim",
      header: "Fim",
      accessorFn: (i) => horaEmSP(i.registro.dtFinal),
    },
    {
      id: "agenda",
      header: "Agenda",
      accessorKey: "agenda",
      enableSorting: false,
    },
    {
      id: "especialidade",
      header: "Especialidade",
      accessorKey: "especialidade",
      enableSorting: false,
    },
    {
      id: "online",
      header: "Online",
      accessorFn: (i) => (i.registro.online ? "Sim" : "Não"),
      enableSorting: false,
    },
    {
      id: "estado",
      header: "Estado",
      accessorKey: "situacao",
      cell: ({ row }) => (
        <StatusBadge
          status={row.original.estado === "confirmado" ? "success" : "default"}
          label={row.original.situacao}
        />
      ),
    },
    { id: "acoes", header: "Ações", enableSorting: false, cell: abrirLinha },
  ];
  const titulo = listagem ? "Listagem" : "Agenda";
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
                <a href={"/api/agenda/agendamentos/relatorio?" + parametros}>
                  Exportar PDF
                </a>
              </Button>
            )}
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
            <div
              className="flex flex-wrap items-end gap-2"
              aria-label="Controles da agenda"
            >
              {(["dia", "semana", "mes"] as const).map((modo) => (
                <Button
                  key={modo}
                  variant={!listagem && modo === visao ? "default" : "outline"}
                  aria-pressed={!listagem && modo === visao}
                  onClick={() => mudarPeriodo(modo)}
                >
                  {visoes[modo]}
                </Button>
              ))}
              {!listagem && (
                <>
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
                      setFiltros({});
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
                </>
              )}
              <Button variant="outline" onClick={recarregar}>
                <RefreshCw aria-hidden /> Atualizar
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setAgendas([]);
                  setBusca("");
                  setBuscaVersao((n) => n + 1);
                  setFiltros({});
                  setConsulta(tabelaInicial);
                }}
              >
                Limpar filtros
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
            </div>
            <div className="grid gap-3 rounded-md border border-border p-3 sm:grid-cols-2 xl:grid-cols-4">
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
              <Label className="grid gap-1">
                Data inicial
                <Input
                  type="date"
                  value={filtros.inicio ?? ""}
                  onChange={(e) => atualizarFiltro("inicio", e.target.value)}
                />
              </Label>
              <Label className="grid gap-1">
                Data final
                <Input
                  type="date"
                  value={filtros.fim ?? ""}
                  onChange={(e) => atualizarFiltro("fim", e.target.value)}
                />
              </Label>
              <Label className="grid gap-1">
                Estado
                <select
                  className={classeSelect}
                  value={filtros.estadoId ?? ""}
                  onChange={(e) => atualizarFiltro("estadoId", e.target.value)}
                >
                  <option value="">Todos</option>
                  {opcoesAtuais.estados.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.nome}
                    </option>
                  ))}
                </select>
              </Label>
              {listagem && (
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
                    Especialidade
                    <select
                      className={classeSelect}
                      value={filtros.especialidadeId ?? ""}
                      onChange={(e) =>
                        atualizarFiltro("especialidadeId", e.target.value)
                      }
                    >
                      <option value="">Todas</option>
                      {[
                        ...new Map(
                          opcoesAtuais.especialidades.map((e) => [e.id, e]),
                        ).values(),
                      ].map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.nome}
                        </option>
                      ))}
                    </select>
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
                  <Label className="grid gap-1">
                    Online
                    <select
                      className={classeSelect}
                      value={filtros.online ?? ""}
                      onChange={(e) =>
                        atualizarFiltro("online", e.target.value)
                      }
                    >
                      <option value="">Todos</option>
                      <option value="true">Sim</option>
                      <option value="false">Não</option>
                    </select>
                  </Label>
                </>
              )}
              <fieldset className="flex flex-wrap gap-3 sm:col-span-2">
                <legend className="mb-1 text-sm font-semibold">Agendas</legend>
                {opcoesAtuais.agendas.map(({ agenda }) => (
                  <Label key={agenda.id} className="flex gap-2">
                    <Checkbox
                      checked={filtroAgendas.includes(agenda.id)}
                      onCheckedChange={(marcado) => {
                        setAgendas(
                          marcado
                            ? [...filtroAgendas, agenda.id]
                            : filtroAgendas.filter((id) => id !== agenda.id),
                        );
                        setConsulta((q) => ({ ...q, page: 1 }));
                      }}
                    />
                    {agenda.nome}
                  </Label>
                ))}
              </fieldset>
            </div>
            {listagem ? (
              <EstadoAgenda consulta={consultaLista}>
                {(d) => (
                  <ConfigurableTable
                    listKey="agenda.agendamentos"
                    ariaLabel="Agendamentos"
                    columns={colunas}
                    data={d}
                    getRowId={(item) => item.registro.id}
                    onChange={setConsulta}
                    loading={consultaLista.carregando}
                    empty={
                      <EmptyState
                        title={
                          busca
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
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold">
                    {formatarBR(dias[0])}–{formatarBR(dias.at(-1)!)}
                  </p>
                  <Button
                    variant="ghost"
                    aria-expanded={legenda}
                    onClick={() => {
                      setLegenda(!legenda);
                      localStorage.setItem(
                        "curciol_agenda_legenda",
                        String(!legenda),
                      );
                    }}
                  >
                    Legenda
                  </Button>
                </div>
                {legenda && (
                  <p className="text-sm text-muted-foreground">
                    Agendamento · Compromisso · Bloqueio · Exceção · Intervalo ·
                    Não atende
                  </p>
                )}
                <EstadoAgenda consulta={calendario}>
                  {(d) => (
                    <>
                      <GradeAgenda
                        dados={d}
                        dias={dias}
                        visao={dias.length === 1 ? "dia" : visao}
                        abrir={(id, tipo) =>
                          abrir(
                            tipo === "agendamento"
                              ? { tipo: "detalhe", id }
                              : { tipo, id },
                          )
                        }
                      />
                      {d.compromissosHistoricos.length > 0 && (
                        <details className="rounded-lg border border-border bg-card p-3">
                          <summary className="cursor-pointer rounded font-medium focus-visible:outline-2 focus-visible:outline-ring">
                            Compromissos históricos do período
                          </summary>
                          <ul className="mt-2 divide-y divide-border text-sm">
                            {d.compromissosHistoricos.map((item) => (
                              <li key={item.id} className="grid gap-1 py-2">
                                <p className="font-medium">{item.tipo} #{item.id} · {item.agenda}</p>
                                <p className="text-muted-foreground">
                                  Início {horarioOriginal(item.dtInicio)} · Fim {horarioOriginal(item.dtFinal)}
                                </p>
                                {item.observacao && <p className="whitespace-pre-wrap">{item.observacao}</p>}
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}
                      {d.reservasHistoricas.length > 0 && (
                        <details className="rounded-lg border border-border bg-card p-3">
                          <summary className="min-h-11 cursor-pointer rounded-md py-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring lg:min-h-8 lg:py-1">
                            Reservas históricas do período
                          </summary>
                          <ul className="mt-2 divide-y divide-border text-sm">
                            {d.reservasHistoricas.map((item) => (
                              <li key={item.id} className="grid gap-1 py-2">
                                <p className="font-medium">#{item.id} · {item.cliente}</p>
                                <p>{item.agenda} · {item.estado}</p>
                                <p className="text-muted-foreground">
                                  Início {horarioOriginal(item.dtInicio)} · Fim {horarioOriginal(item.dtFinal)}
                                </p>
                                {item.observacao && <p className="whitespace-pre-wrap">{item.observacao}</p>}
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}
                    </>
                  )}
                </EstadoAgenda>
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
