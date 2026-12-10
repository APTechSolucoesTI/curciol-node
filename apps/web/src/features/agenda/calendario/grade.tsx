"use client";

import {
  dataISOEmSP,
  diaDaSemanaEmSP,
  formatarBR,
  horaEmSP,
  inicioDoDiaSP,
  somarDiasEmSP,
} from "@curciol/shared/datas";
import {
  EmptyState,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  cn,
} from "@curciol/ui";
import { CircleAlert, LockKeyhole } from "lucide-react";
import type { CSSProperties } from "react";
import { tituloPeriodo, type Calendario, type TipoPeriodo } from "../dados";
import type { Visao } from "./dias";
import { corValida, textoSobreCor } from "./cor-da-agenda";
import { guiasDeHora, posicionarFaixa } from "./horarios-grade";
import { BloqueiosDoDia, horarioDoResumo, LinhaResumo } from "./resumo-evento";
import estilos from "./cartoes.module.css";

type Evento = {
  id: string;
  agendaId: string;
  inicio: string;
  fim: string;
  titulo: string;
  estado?: string;
  tipo: "agendamento" | TipoPeriodo;
  cor?: string;
  corAgenda?: string | null;
  procedimentos?: string[];
  online?: boolean;
  cadastroIncompleto?: boolean;
  agenda?: string;
  cliente?: string;
  profissional?: string;
  observacao?: string | null;
};
type Faixa = { inicio: number; fim: number };

function eventosDosDados(dados: Calendario): Evento[] {
  const agendas = new Map(
    dados.agendas.map(({ agenda }) => [agenda.id, agenda]),
  );
  const agendamentos = dados.itens.flatMap((item) => {
    const r = item.registro;
    const evento: Evento = {
      id: r.id,
      agendaId: r.agendaId,
      inicio: r.dtInicial,
      fim: r.dtFinal,
      tipo: "agendamento",
      titulo: item.cliente,
      estado: item.situacao,
      cor: item.cor,
      corAgenda: item.corAgenda,
      procedimentos: item.procedimentosCalendario,
      online: r.online,
      cliente: item.cliente,
      profissional: item.profissional,
      cadastroIncompleto: item.cadastroIncompleto,
    };
    const convidados = dados.convidados
      .filter((v) => v.id === r.id)
      .map(({ agendaId }) => ({
        ...evento,
        agendaId,
        corAgenda: agendas.get(agendaId)?.cor ?? evento.corAgenda,
        titulo: item.cliente + " · Convidado por " + item.profissional,
      }));
    return [evento, ...convidados];
  });
  return [
    ...agendamentos,
    ...dados.compromissos.flatMap(({ registro: r, tipo, convidados }) =>
      [r.agendaId, ...convidados].map((agendaId): Evento => ({
        id: r.id,
        agendaId,
        inicio: r.dtInicio,
        fim: r.dtFinal,
        tipo: "compromisso",
        titulo: agendaId === r.agendaId ? tipo : `${tipo} · Agenda convidada`,
        corAgenda: agendas.get(agendaId)?.cor,
        observacao: r.observacao,
      })),
    ),
    ...dados.bloqueios.map((r): Evento => ({
      id: r.id,
      agendaId: r.agendaId,
      inicio: r.dtInicio,
      fim: r.dtFinal,
      tipo: "bloqueio",
      titulo: "Bloqueio",
      agenda: agendas.get(r.agendaId)?.nome,
      corAgenda: agendas.get(r.agendaId)?.cor,
      observacao: r.observacao,
    })),
    ...dados.excecoes.map((r): Evento => ({
      id: r.id,
      agendaId: r.agendaId,
      inicio: r.dtInicio,
      fim: r.dtFinal,
      tipo: "excecao",
      titulo: "Exceção",
      corAgenda: agendas.get(r.agendaId)?.cor,
      observacao: r.observacao,
    })),
  ];
}

const estiloEvento = {
  agendamento: estilos.evento,
  compromisso: cn(estilos.evento, estilos.compromisso),
  bloqueio: cn(estilos.evento, estilos.bloqueio),
  excecao: cn(estilos.evento, estilos.excecao),
  indisponivel: estilos.indisponivel,
  incompleto: estilos.incompleto,
};

const tiposDaLegenda = [
  ["agendamento", "Agendamento · cor da agenda"],
  ["compromisso", "Compromisso · contorno tracejado"],
  ["bloqueio", "Bloqueio · listras na cor da agenda"],
  ["indisponivel", "Intervalo ou fora do expediente · listras cinza"],
  ["excecao", "Exceção · contorno verde pontilhado"],
  ["incompleto", "Cadastro incompleto · contorno vermelho"],
] as const;

function corDoCartao(cor?: string | null): CSSProperties {
  return { "--agenda-cor": corValida(cor) } as CSSProperties;
}
function CorDoEstado({ cor }: { cor?: string }) {
  return (
    <span
      aria-hidden
      className="inline-block size-2 shrink-0 rounded-full border border-foreground/40 bg-muted-foreground"
      style={{ backgroundColor: corValida(cor) }}
    />
  );
}

export function LegendaAgenda({
  estados,
  corAgenda,
}: {
  corAgenda?: string | null;
  estados: { id: string; nome: string; cor?: string; codigo?: string }[];
}) {
  return (
    <div className="mt-2 grid gap-3 border-t border-border px-2 pt-3 text-xs lg:grid-cols-2">
      <div>
        <h3 className="mb-2 font-semibold">Estados do agendamento</h3>
        <ul className="flex flex-wrap gap-x-3 gap-y-2">
          {estados
            .filter(({ codigo }) => codigo !== "aguardando_validacao")
            .map(({ id, nome, cor }) => (
              <li className="flex items-center gap-1" key={id}>
                <CorDoEstado cor={cor} />
                {nome}
              </li>
            ))}
        </ul>
      </div>
      <div>
        <h3 className="mb-2 font-semibold">Eventos e disponibilidade</h3>
        <ul className="flex flex-wrap gap-x-3 gap-y-2">
          {tiposDaLegenda.map(([tipo, descricao]) => (
            <li className="flex items-center gap-1.5" key={tipo}>
              <span
                aria-hidden
                className={cn(
                  "h-3 w-5 shrink-0 rounded-sm border bg-card",
                  estiloEvento[tipo],
                )}
                style={corDoCartao(corAgenda)}
              />
              {descricao}
            </li>
          ))}
          <li className="flex items-center gap-1">
            <LockKeyhole size={14} aria-hidden /> Bloqueio do dia sem filtro de
            agenda
          </li>
        </ul>
      </div>
    </div>
  );
}

function Cartao({
  evento,
  abrir,
  altura,
}: {
  evento: Evento;
  abrir: (id: string, tipo: Evento["tipo"]) => void;
  altura?: number;
}) {
  const { tipo } = evento;
  const agendamento = tipo === "agendamento";
  const horario = horaEmSP(evento.inicio) + "–" + horaEmSP(evento.fim);
  const atendimento = evento.online ? "Online" : "Presencial";
  const procedimentos = evento.procedimentos?.join(", ");
  const cor = corValida(evento.corAgenda);
  const emGrade = altura !== undefined;
  const linhaCompacta = emGrade && altura < 45;
  const exibirDetalhes = !emGrade || altura >= 58;
  const estado = evento.estado && (
    <span className="inline-flex min-w-0 items-center gap-1 align-middle">
      <CorDoEstado cor={evento.cor} />
      <span className="truncate">{evento.estado}</span>
    </span>
  );
  const resumo = [
    evento.titulo,
    horario,
    evento.estado,
    agendamento ? atendimento : null,
    procedimentos,
    evento.cadastroIncompleto ? "Cadastro incompleto" : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={() => abrir(evento.id, evento.tipo)}
          aria-label={resumo}
          className={cn(
            "flex w-full flex-col items-stretch overflow-hidden rounded border px-1 text-left text-xs leading-[13px] focus-visible:outline-2 focus-visible:outline-ring",
            estiloEvento[tipo],
            evento.cadastroIncompleto && estilos.incompleto,
            emGrade && "h-full min-h-0 outline-offset-[-2px]",
            linhaCompacta ? (altura < 30 ? "py-0" : "py-px") : "py-0.5",
          )}
          style={corDoCartao(cor)}
        >
          <span className="flex min-w-0 shrink-0 items-center gap-1 font-semibold">
            {evento.cadastroIncompleto && (
              <CircleAlert
                className="size-3 shrink-0 text-destructive"
                aria-hidden
              />
            )}
            <span className="truncate">{evento.titulo}</span>
          </span>
          <span
            className={cn(
              "flex min-w-0 shrink-0 gap-1",
              linhaCompacta ? "items-center" : "flex-col gap-0",
            )}
          >
            <span className="shrink-0 whitespace-nowrap font-mono text-[11px] tabular-nums">
              {horario}
            </span>
            {estado}
          </span>
          {exibirDetalhes && (procedimentos || evento.online) && (
            <span className="block truncate text-[11px]">
              {[procedimentos, evento.online ? atendimento : null]
                .filter(Boolean)
                .join(" · ")}
            </span>
          )}
        </button>
      </TooltipTrigger>
      <TooltipContent
        side="right"
        className={cn(
          "w-72 max-w-[calc(100vw-2rem)] overflow-hidden border-border",
          estilos.painel,
        )}
      >
        <p
          className="border-b border-border bg-muted px-3 py-2 font-semibold"
          style={
            cor
              ? { backgroundColor: cor, color: textoSobreCor(cor) }
              : undefined
          }
        >
          {agendamento ? "Agendamento" : tituloPeriodo(tipo)}
        </p>
        <dl className="max-h-[min(60dvh,24rem)] space-y-1.5 overflow-auto px-3 py-2">
          <LinhaResumo
            titulo="Horário"
            valor={horarioDoResumo(evento.inicio, evento.fim)}
          />
          {agendamento ? (
            <>
              <LinhaResumo titulo="Estado do agendamento" valor={estado} />
              <LinhaResumo titulo="Atendimento" valor={atendimento} />
              <LinhaResumo titulo="Profissional" valor={evento.profissional} />
              <LinhaResumo titulo="Cliente" valor={evento.cliente} />
              <LinhaResumo titulo="Procedimento" valor={procedimentos} />
            </>
          ) : (
            <>
              <LinhaResumo titulo="Tipo" valor={evento.titulo} />
              <LinhaResumo titulo="Observação" valor={evento.observacao} />
            </>
          )}
        </dl>
      </TooltipContent>
    </Tooltip>
  );
}
function minutos(hora: string) {
  const [h, m] = hora.split(":").map(Number);
  return h * 60 + m;
}

function rotuloMinutos(valor: number) {
  return (
    String(Math.floor(valor / 60)).padStart(2, "0") +
    ":" +
    String(valor % 60).padStart(2, "0")
  );
}

function faixaDoEvento(evento: Evento, dia: Date, fim: Date) {
  const comeco = new Date(evento.inicio);
  const termino = new Date(evento.fim);
  return {
    inicio: comeco <= dia ? 0 : minutos(horaEmSP(evento.inicio)),
    fim: termino >= fim ? 1440 : minutos(horaEmSP(evento.fim)),
  };
}

function eventosDoDia(eventos: Evento[], dia: string) {
  const inicio = inicioDoDiaSP(dia);
  const fim = somarDiasEmSP(inicio, 1);
  return eventos
    .filter(
      (evento) =>
        new Date(evento.inicio) < fim && new Date(evento.fim) > inicio,
    )
    .sort(
      (a, b) =>
        new Date(a.inicio).getTime() - new Date(b.inicio).getTime() ||
        a.titulo.localeCompare(b.titulo, "pt-BR"),
    );
}

function colunasSimultaneas<T extends Faixa>(itens: T[]) {
  const trilhas: number[] = [];
  let grupo: { item: T; coluna: number; total: number }[] = [];
  const posicoes: typeof grupo = [];
  for (const item of itens) {
    if (trilhas.every((fim) => fim <= item.inicio)) {
      trilhas.length = 0;
      grupo = [];
    }
    const vaga = trilhas.findIndex((fim) => fim <= item.inicio);
    const coluna = vaga < 0 ? trilhas.length : vaga;
    trilhas[coluna] = item.fim;
    const posicao = { item, coluna, total: trilhas.length };
    grupo.push(posicao);
    for (const membro of grupo) membro.total = trilhas.length;
    posicoes.push(posicao);
  }
  return posicoes;
}

function recortar(faixa: Faixa, cortes: Faixa[]) {
  return cortes.reduce(
    (trechos, corte) =>
      trechos.flatMap((trecho) =>
        corte.fim <= trecho.inicio || corte.inicio >= trecho.fim
          ? [trecho]
          : [
              ...(corte.inicio > trecho.inicio
                ? [{ inicio: trecho.inicio, fim: corte.inicio }]
                : []),
              ...(corte.fim < trecho.fim
                ? [{ inicio: corte.fim, fim: trecho.fim }]
                : []),
            ],
      ),
    [faixa],
  );
}

function LinhaDoDia({
  eventos,
  agendas,
  dia,
  inicio,
  fim,
  abrir,
}: {
  eventos: Evento[];
  agendas: Calendario["agendas"];
  dia: string;
  inicio: number;
  fim: number;
  abrir: (id: string, tipo: Evento["tipo"]) => void;
}) {
  const primeiro = inicioDoDiaSP(dia);
  const final = somarDiasEmSP(primeiro, 1);
  const altura = fim - inicio;
  const encaixe = (faixa: Faixa) => posicionarFaixa(faixa, inicio, fim);
  const guias = guiasDeHora(inicio, fim);
  const faixas = agendas.length ? agendas : [undefined];
  return (
    <div
      className="grid"
      style={{
        gridTemplateColumns: "repeat(" + faixas.length + ", minmax(0, 1fr))",
      }}
    >
      {faixas.map((a) => {
        const config = a?.agenda;
        const itens = eventos
          .filter((item) => !config || item.agendaId === config.id)
          .map((item) => ({
            evento: item,
            ...faixaDoEvento(item, primeiro, final),
          }));
        const diaSemana = diaDaSemanaEmSP(dia).numero;
        const semAtendimento =
          config && config.dias.length && !config.dias.includes(diaSemana)
            ? [
                {
                  inicio: minutos(config.horarioInicial),
                  fim: minutos(config.horarioFinal),
                  rotulo: "Não atende",
                },
              ]
            : [];
        const pausa =
          config &&
          !semAtendimento.length &&
          config.horarioInicioIntervalo &&
          config.horarioFimIntervalo
            ? [
                {
                  inicio: minutos(config.horarioInicioIntervalo),
                  fim: minutos(config.horarioFimIntervalo),
                  rotulo: "Intervalo",
                },
              ]
            : [];
        const excecoes = itens.filter(
          ({ evento }) => evento.tipo === "excecao",
        );
        return (
          <div
            className="relative min-w-0 border-r border-border/60"
            key={config?.id ?? "todos"}
            style={{ height: altura }}
            aria-label={config?.nome ?? "Todas as agendas"}
          >
            <div className="absolute inset-0" aria-hidden>
              {guias.map((valor) => (
                <div
                  className="relative h-[60px] border-b border-border/70"
                  key={valor}
                >
                  <div className="absolute inset-x-0 top-1/2 border-t border-dashed border-border/60" />
                </div>
              ))}
            </div>
            {[...semAtendimento, ...pausa].flatMap((b) =>
              recortar(b, excecoes).map((faixa) => {
                const posicao = encaixe(faixa);
                if (!posicao) return null;
                return (
                  <div
                    className={cn(
                      "absolute inset-x-0 overflow-hidden border px-1 text-xs",
                      estilos.indisponivel,
                    )}
                    style={posicao}
                    key={b.rotulo + faixa.inicio}
                  >
                    {b.rotulo}
                  </div>
                );
              }),
            )}
            {colunasSimultaneas(itens).map(({ item, coluna, total }) => {
              const posicao = encaixe(item);
              if (!posicao) return null;
              return (
                <div
                  key={
                    item.evento.tipo +
                    "-" +
                    item.evento.id +
                    "-" +
                    item.evento.agendaId
                  }
                  className="absolute z-[2] overflow-hidden px-0.5 focus-within:z-[3]"
                  style={{
                    ...posicao,
                    insetInlineStart: (coluna * 100) / total + "%",
                    width: 100 / total + "%",
                  }}
                >
                  <Cartao
                    evento={item.evento}
                    abrir={abrir}
                    altura={posicao.height}
                  />
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

export function GradeAgenda({
  dados,
  dias,
  visao,
  abrir,
  abrirDia,
}: {
  dados: Calendario;
  dias: string[];
  visao: Visao;
  abrir: (id: string, tipo: Evento["tipo"]) => void;
  abrirDia: (dia: string) => void;
}) {
  if (!dados.agendas.length)
    return <EmptyState title="Nenhuma agenda disponível" />;
  const eventos = eventosDosDados(dados);
  const selecionadas = new Set(dados.selecionadas);
  const hoje = dataISOEmSP(new Date());
  function eventosVisiveis(dia: string) {
    return eventosDoDia(eventos, dia).filter(
      (evento) => !selecionadas.size || selecionadas.has(evento.agendaId),
    );
  }
  function resumoBloqueios(listados: Evento[], dia: string) {
    const bloqueios = !selecionadas.size
      ? listados.filter(({ tipo }) => tipo === "bloqueio")
      : [];
    return bloqueios.length ? (
      <BloqueiosDoDia
        bloqueios={bloqueios}
        dia={dia}
        abrir={(id) => abrir(id, "bloqueio")}
      />
    ) : null;
  }
  const exibirCartao = ({ tipo }: Evento) =>
    tipo !== "bloqueio" || selecionadas.size > 0;
  if (visao === "agenda") {
    const grupos = dias
      .map((dia) => ({
        dia,
        eventos: eventosVisiveis(dia),
      }))
      .filter(({ eventos }) => eventos.length);
    return grupos.length ? (
      <div
        className="grid gap-3 rounded-lg border border-border bg-card p-3"
        role="region"
        aria-label="Agenda cronológica"
        tabIndex={0}
      >
        {grupos.map(({ dia, eventos }) => (
          <section key={dia} aria-label={formatarBR(dia)}>
            <h3 className="mb-2 flex items-center gap-2 border-b border-border pb-1 text-sm font-semibold capitalize">
              {diaDaSemanaEmSP(dia).nome} · {formatarBR(dia)}
              {resumoBloqueios(eventos, dia)}
            </h3>
            <ul className="grid gap-1">
              {eventos.filter(exibirCartao).map((evento) => (
                <li key={`${evento.tipo}-${evento.id}-${evento.agendaId}`}>
                  <Cartao evento={evento} abrir={abrir} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    ) : (
      <EmptyState title="Nenhum evento neste período" />
    );
  }
  const agendasFiltradas = dados.agendas.filter(({ agenda }) =>
    selecionadas.has(agenda.id),
  );
  let inicioVisivel = agendasFiltradas.length
    ? Math.min(
        ...agendasFiltradas.map(({ agenda }) => minutos(agenda.horarioInicial)),
      )
    : 480;
  let fimVisivel = agendasFiltradas.length
    ? Math.max(
        ...agendasFiltradas.map(({ agenda }) => minutos(agenda.horarioFinal)),
      )
    : 1380;
  for (const evento of eventos.filter(exibirCartao)) {
    inicioVisivel = Math.min(
      inicioVisivel,
      dataISOEmSP(evento.inicio) === dataISOEmSP(evento.fim)
        ? minutos(horaEmSP(evento.inicio))
        : 0,
    );
    fimVisivel = Math.max(
      fimVisivel,
      dataISOEmSP(evento.inicio) === dataISOEmSP(evento.fim)
        ? minutos(horaEmSP(evento.fim))
        : 1440,
    );
  }
  inicioVisivel = Math.floor(inicioVisivel / 60) * 60;
  fimVisivel = Math.min(1440, Math.ceil(fimVisivel / 60) * 60);
  const colunas = visao === "dia" ? 1 : Math.min(dias.length, 7);
  const largura =
    visao === "mes" ? 8 : 9 + 6 * Math.max(0, agendasFiltradas.length - 1);
  const grade = {
    "--dias": colunas,
    gridTemplateColumns:
      (visao === "mes" ? "" : "3.25rem ") +
      `repeat(var(--dias), minmax(${largura}rem, 1fr))`,
  } as CSSProperties;
  return (
    <div
      className="min-w-0 overflow-x-auto rounded-md border border-border bg-card"
      role="region"
      aria-label="Calendário da agenda"
      tabIndex={0}
    >
      <div className="grid" style={grade}>
        {visao !== "mes" && (
          <div
            className="sticky left-0 z-[7] border-r border-border bg-card"
            aria-label="Escala de horas"
          >
            <div
              className="h-11 border-b border-border bg-muted lg:h-9"
              aria-hidden
            />
            {guiasDeHora(inicioVisivel, fimVisivel).map((hora) => (
              <div
                key={hora}
                className="h-[60px] border-b border-border/70 pr-1 text-right text-xs tabular-nums text-muted-foreground"
              >
                {rotuloMinutos(hora)}
              </div>
            ))}
          </div>
        )}
        {dias.map((dia) => {
          const listados = eventosVisiveis(dia);
          const cartoes = listados.filter(exibirCartao);
          const { numero, nome } = diaDaSemanaEmSP(dia);
          const fundos =
            visao === "mes"
              ? agendasFiltradas.flatMap(({ agenda }) => {
                  if (agenda.dias.length && !agenda.dias.includes(numero))
                    return [
                      {
                        id: agenda.id,
                        rotulo: "Não atende",
                        horas:
                          agenda.horarioInicial.slice(0, 5) +
                          "–" +
                          agenda.horarioFinal.slice(0, 5),
                      },
                    ];
                  return agenda.horarioInicioIntervalo &&
                    agenda.horarioFimIntervalo
                    ? [
                        {
                          id: agenda.id,
                          rotulo: "Intervalo",
                          horas:
                            agenda.horarioInicioIntervalo.slice(0, 5) +
                            "–" +
                            agenda.horarioFimIntervalo.slice(0, 5),
                        },
                      ]
                    : [];
                })
              : [];
          return (
            <section
              key={dia}
              aria-label={formatarBR(dia)}
              className={cn(
                "min-w-0 border-r border-border",
                visao === "mes" ? "min-h-32" : "min-h-44",
              )}
            >
              <h3
                className={cn(
                  "flex h-11 items-center gap-1 border-b border-border bg-muted px-2 text-xs font-semibold lg:h-9",
                  dia === hoje && "bg-accent text-accent-foreground",
                )}
              >
                <span className="capitalize">
                  {visao === "dia" ? nome : `${nome.slice(0, 3)}.`}
                </span>{" "}
                <time
                  dateTime={dia}
                  aria-current={dia === hoje ? "date" : undefined}
                >
                  {formatarBR(dia).slice(0, 5)}
                </time>
                {resumoBloqueios(listados, dia)}
              </h3>
              {visao !== "mes" && (
                <>
                  <LinhaDoDia
                    eventos={cartoes}
                    agendas={agendasFiltradas}
                    dia={dia}
                    inicio={inicioVisivel}
                    fim={fimVisivel}
                    abrir={abrir}
                  />
                </>
              )}
              {visao === "mes" && (
                <div
                  className="grid content-start gap-1 p-1"
                  aria-label="Eventos do dia"
                >
                  {fundos.map(({ id, rotulo, horas }) => (
                    <p
                      key={id + rotulo}
                      className={cn(
                        "rounded border p-1 text-xs",
                        estilos.indisponivel,
                      )}
                    >
                      {rotulo} · {horas}
                    </p>
                  ))}
                  {cartoes.slice(0, 3).map((evento) => (
                    <Cartao
                      key={
                        evento.tipo + "-" + evento.id + "-" + evento.agendaId
                      }
                      evento={evento}
                      abrir={abrir}
                    />
                  ))}
                  {cartoes.length > 3 && (
                    <button
                      type="button"
                      onClick={() => abrirDia(dia)}
                      className="min-h-11 rounded px-1 text-left text-xs font-medium text-primary focus-visible:outline-2 focus-visible:outline-ring lg:min-h-8"
                      aria-label={`Ver mais ${cartoes.length - 3} eventos de ${formatarBR(dia)}`}
                    >
                      +{cartoes.length - 3} eventos
                    </button>
                  )}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
