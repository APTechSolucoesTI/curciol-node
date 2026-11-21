"use client";

import {
  dataISOEmSP,
  diaDaSemanaEmSP,
  formatarBR,
  horaEmSP,
  inicioDoDiaSP,
  somarDiasEmSP,
} from "@curciol/shared/datas";
import { EmptyState, cn } from "@curciol/ui";
import { CircleAlert, LockKeyhole } from "lucide-react";
import type { CSSProperties } from "react";
import { tituloPeriodo, type Calendario, type TipoPeriodo } from "../dados";
import type { Visao } from "./dias";
type Evento = {
  id: string;
  agendaId: string;
  inicio: string;
  fim: string;
  titulo: string;
  estado?: string;
  tipo: "agendamento" | TipoPeriodo;
  cor?: string;
  online?: boolean;
  cadastroIncompleto?: boolean;
};
type Faixa = { inicio: number; fim: number };

function eventosDosDados(dados: Calendario): Evento[] {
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
      online: r.online,
      cadastroIncompleto: item.cadastroIncompleto,
    };
    const convidados = dados.convidados
      .filter((v) => v.id === r.id)
      .map(({ agendaId }) => ({
        ...evento,
        agendaId,
        titulo: item.cliente + " · Convidado por " + item.profissional,
      }));
    return [evento, ...convidados];
  });
  return [
    ...agendamentos,
    ...dados.compromissos.map(({ registro: r, tipo }): Evento => ({
      id: r.id,
      agendaId: r.agendaId,
      inicio: r.dtInicio,
      fim: r.dtFinal,
      tipo: "compromisso",
      titulo: tipo,
      estado: r.observacao ?? undefined,
    })),
    ...dados.bloqueios.map((r): Evento => ({
      id: r.id,
      agendaId: r.agendaId,
      inicio: r.dtInicio,
      fim: r.dtFinal,
      tipo: "bloqueio",
      titulo: "Bloqueio",
      estado: r.observacao ?? undefined,
    })),
    ...dados.excecoes.map((r): Evento => ({
      id: r.id,
      agendaId: r.agendaId,
      inicio: r.dtInicio,
      fim: r.dtFinal,
      tipo: "excecao",
      titulo: "Exceção",
      estado: r.observacao ?? undefined,
    })),
  ];
}

const estiloEvento = {
  agendamento: "border-border bg-card text-card-foreground",
  compromisso: "border-dashed border-primary bg-card text-card-foreground",
  bloqueio: "border-border bg-muted text-muted-foreground",
  excecao: "border-dotted border-success bg-success/10 text-foreground",
};

function Cartao({
  evento,
  abrir,
}: {
  evento: Evento;
  abrir: (id: string, tipo: Evento["tipo"]) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => abrir(evento.id, evento.tipo)}
      title={[
        evento.cadastroIncompleto ? "Cadastro incompleto" : null,
        evento.titulo,
        horaEmSP(evento.inicio) + "–" + horaEmSP(evento.fim),
        evento.estado,
      ]
        .filter(Boolean)
        .join(" · ")}
      className={cn(
        "w-full rounded border p-1 text-left text-xs leading-tight focus-visible:outline-2 focus-visible:outline-ring",
        estiloEvento[evento.tipo],
        evento.cadastroIncompleto && "border-destructive",
      )}
    >
      <span className="block break-words font-semibold">
        {evento.cor && /^#[0-9a-f]{6}$/i.test(evento.cor) && (
          <span
            className="mr-1 inline-block size-2 rounded-full"
            aria-hidden
            style={{ backgroundColor: evento.cor }}
          />
        )}
        {evento.titulo}
        {evento.cadastroIncompleto && (
          <>
            <CircleAlert
              className="ml-1 inline size-3 text-destructive"
              aria-hidden
            />
            <span className="sr-only"> · Cadastro incompleto</span>
          </>
        )}
      </span>
      <span className="block font-mono tabular-nums">
        {horaEmSP(evento.inicio)}–{horaEmSP(evento.fim)}
      </span>
      {evento.estado && (
        <span className="block break-words">
          {evento.estado}
          {evento.online ? " · Online" : ""}
        </span>
      )}
    </button>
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

const prioridade = { agendamento: 1, compromisso: 2, bloqueio: 3, excecao: 5 };
const alturaHorario = 56;

function LinhaDoDia({
  eventos,
  agendas,
  dia,
  inicio,
  fim,
  passo,
  abrir,
}: {
  eventos: Evento[];
  agendas: Calendario["agendas"];
  dia: string;
  inicio: number;
  fim: number;
  passo: number;
  abrir: (id: string, tipo: Evento["tipo"]) => void;
}) {
  const primeiro = inicioDoDiaSP(dia);
  const final = somarDiasEmSP(primeiro, 1);
  const altura = Math.ceil((fim - inicio) / passo) * alturaHorario;
  const encaixe = (faixa: Faixa) => {
    const topo = Math.max(inicio, faixa.inicio);
    const base = Math.min(fim, faixa.fim);
    if (base <= topo) return null;
    return {
      top: ((topo - inicio) / passo) * alturaHorario,
      height: ((base - topo) / passo) * alturaHorario,
    };
  };
  const guias = Array.from(
    { length: Math.ceil((fim - inicio) / passo) },
    (_, i) => inicio + i * passo,
  );
  const faixas = agendas.length ? agendas : [undefined];
  return (
    <div
      className="grid"
      style={{
        gridTemplateColumns: `3.2rem repeat(${faixas.length}, minmax(0, 1fr))`,
      }}
    >
      <div
        aria-hidden
        className="border-r border-border bg-muted/30 text-right text-[11px] tabular-nums text-muted-foreground"
      >
        {guias.map((valor) => (
          <div
            className="border-b border-border/60 pr-1"
            style={{ height: alturaHorario }}
            key={valor}
          >
            {rotuloMinutos(valor)}
          </div>
        ))}
      </div>
      {faixas.map((a) => {
        const config = a?.agenda;
        const itens = eventos
          .filter(
            (item) =>
              (!config || item.agendaId === config.id) &&
              !(item.tipo === "bloqueio" && !config),
          )
          .map((item) => ({
            ...item,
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
        const excecoes = itens.filter((item) => item.tipo === "excecao");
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
                  className="border-b border-border/50"
                  style={{ height: alturaHorario }}
                  key={valor}
                />
              ))}
            </div>
            {[...semAtendimento, ...pausa].flatMap((b) =>
              recortar(b, excecoes).map((faixa) => {
                const posicao = encaixe(faixa);
                if (!posicao) return null;
                return (
                  <div
                    className="absolute inset-x-0 z-[4] overflow-hidden border border-dashed border-border bg-muted px-1 text-[11px] text-muted-foreground"
                    style={posicao}
                    key={b.rotulo + faixa.inicio}
                  >
                    {b.rotulo}
                  </div>
                );
              }),
            )}
            {itens.flatMap((item) => {
              const cortes = itens.filter(
                (outro) =>
                  outro.agendaId === item.agendaId &&
                  prioridade[outro.tipo] > prioridade[item.tipo] &&
                  (outro.tipo !== "excecao" || item.tipo === "bloqueio"),
              );
              const fundos =
                item.tipo === "excecao"
                  ? []
                  : [...semAtendimento, ...pausa].flatMap((b) =>
                      recortar(b, excecoes),
                    );
              return recortar(item, [...cortes, ...fundos]).map((faixa) => {
                const posicao = encaixe(faixa);
                if (!posicao) return null;
                const original = eventos.find(
                  (e) =>
                    e.tipo === item.tipo &&
                    e.id === item.id &&
                    e.agendaId === item.agendaId,
                )!;
                return (
                  <div
                    key={
                      item.tipo +
                      "-" +
                      item.id +
                      "-" +
                      item.agendaId +
                      "-" +
                      faixa.inicio
                    }
                    className="absolute inset-x-0.5 min-h-6 overflow-hidden focus-within:z-10"
                    style={{ ...posicao, zIndex: prioridade[item.tipo] }}
                  >
                    <Cartao evento={original} abrir={abrir} />
                  </div>
                );
              });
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
}: {
  dados: Calendario;
  dias: string[];
  visao: Visao;
  abrir: (id: string, tipo: Evento["tipo"]) => void;
}) {
  if (!dados.agendas.length)
    return <EmptyState title="Nenhuma agenda disponível" />;
  const eventos = eventosDosDados(dados);
  const selecionadas = new Set(dados.selecionadas);
  const agendasFiltradas = dados.agendas.filter(({ agenda }) =>
    selecionadas.has(agenda.id),
  );
  const passo =
    agendasFiltradas.length === 1
      ? Math.min(30, Math.max(5, agendasFiltradas[0].agenda.duracao))
      : 30;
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
  for (const evento of eventos) {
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
  inicioVisivel = Math.floor(inicioVisivel / passo) * passo;
  fimVisivel = Math.min(1440, Math.ceil(fimVisivel / passo) * passo);
  const colunas = visao === "dia" ? 1 : Math.min(dias.length, 7);
  const largura =
    visao === "mes" ? 8 : 9 + 6 * Math.max(0, agendasFiltradas.length - 1);
  const grade = {
    "--dias": colunas,
    gridTemplateColumns: `repeat(var(--dias), minmax(${largura}rem, 1fr))`,
  } as CSSProperties;
  return (
    <div
      className="overflow-x-auto rounded-md border border-border bg-card"
      role="region"
      aria-label="Calendário da agenda"
      tabIndex={0}
    >
      <div className="grid divide-x divide-y divide-border" style={grade}>
        {dias.map((dia) => {
          const inicio = inicioDoDiaSP(dia);
          const fim = somarDiasEmSP(inicio, 1);
          const listados = eventos
            .filter((v) => new Date(v.inicio) < fim && new Date(v.fim) > inicio)
            .sort(
              (a, b) =>
                a.inicio.localeCompare(b.inicio) ||
                a.titulo.localeCompare(b.titulo, "pt-BR"),
            );
          const faixa = dados.agendas.filter(({ agenda }) =>
            selecionadas.has(agenda.id),
          );
          const numero = diaDaSemanaEmSP(dia).numero;
          const fundos = faixa.flatMap(({ agenda }) => {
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
            return agenda.horarioInicioIntervalo && agenda.horarioFimIntervalo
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
          });
          return (
            <section
              key={dia}
              aria-label={formatarBR(dia)}
              className={cn(
                "min-w-0",
                visao === "mes" ? "min-h-32" : "min-h-44",
              )}
            >
              <h2 className="sticky top-0 border-b border-border bg-muted px-2 py-2 text-xs font-semibold">
                <span className="capitalize">{diaDaSemanaEmSP(dia).nome}</span>{" "}
                <time dateTime={dia}>{formatarBR(dia).slice(0, 5)}</time>
              </h2>
              {visao !== "mes" && (
                <>
                  {!selecionadas.size &&
                    listados
                      .filter((evento) => evento.tipo === "bloqueio")
                      .map((evento) => (
                        <button
                          key={evento.id}
                          type="button"
                          onClick={() => abrir(evento.id, "bloqueio")}
                          aria-label={"Bloqueio " + horaEmSP(evento.inicio)}
                          className="p-2 focus-visible:outline-2 focus-visible:outline-ring"
                        >
                          <LockKeyhole size={16} aria-hidden />
                        </button>
                      ))}
                  <LinhaDoDia
                    eventos={listados}
                    agendas={agendasFiltradas}
                    dia={dia}
                    inicio={inicioVisivel}
                    fim={fimVisivel}
                    passo={passo}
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
                      className="rounded bg-muted p-1 text-xs text-muted-foreground"
                    >
                      {rotulo} · {horas}
                    </p>
                  ))}
                  {listados.map((evento) =>
                    evento.tipo === "bloqueio" && !selecionadas.size ? (
                      <button
                        type="button"
                        key={evento.tipo + evento.id}
                        onClick={() => abrir(evento.id, "bloqueio")}
                        aria-label={
                          tituloPeriodo("bloqueio") +
                          " " +
                          horaEmSP(evento.inicio)
                        }
                        className="min-h-8 justify-self-start rounded p-1 focus-visible:ring-ring"
                      >
                        <LockKeyhole size={16} aria-hidden />
                      </button>
                    ) : (
                      <Cartao
                        key={
                          evento.tipo + "-" + evento.id + "-" + evento.agendaId
                        }
                        evento={evento}
                        abrir={abrir}
                      />
                    ),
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
