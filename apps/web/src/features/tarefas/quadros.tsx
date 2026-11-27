"use client";

import {
  dataISOEmSP,
  formatarBR,
  somarDiasEmSP,
  adicionarMeses,
} from "@curciol/shared/datas";
import { Button, EmptyState, Input, Label, LoadingState } from "@curciol/ui";
import Link from "next/link";
import { useId, useState } from "react";
import {
  dataVisivel,
  EstadoConsulta,
  usarAcao,
  usarDados,
  usarVersao,
} from "../processos/comum";
import {
  apiTarefas,
  enviarTarefa,
  SeletorTarefa,
  SelosSubtarefas,
  StatusDaTarefa,
  usarMudancaStatus,
  type ItemTarefa,
  type ListaTarefas,
  type OpcoesTarefa,
  type StatusTarefa,
} from "./comum";
import { FiltrosTarefa, parametrosTarefas, type FiltrosTarefas } from "./lista";

export function TarefasKanban({
  usuario,
  podeMover,
  lista,
}: {
  usuario: string;
  podeMover: boolean;
  lista: boolean;
}) {
  const [versao, atualizar] = usarVersao();
  const [filtros, mudarFiltros] = useState<FiltrosTarefas>({
    destinatarios: usuario,
  });
  const opcoes = usarDados<OpcoesTarefa>(apiTarefas + "opcoes", versao);
  const acao = usarAcao();
  const statusTarefa = usarMudancaStatus(atualizar);
  const [arrastado, arrastar] = useState<string>();
  async function mover(id: string, statusId: string) {
    if (!podeMover) return;
    await statusTarefa.mover(id, statusId);
  }
  return (
    <EstadoConsulta consulta={opcoes} carregar={atualizar}>
      {(dados) => (
        <div className="grid gap-3">
          <FiltrosTarefa
            filtros={filtros}
            alterar={(chave, valor) =>
              mudarFiltros((anterior) => ({ ...anterior, [chave]: valor }))
            }
            opcoes={dados}
            status={false}
          />
          <div className="flex flex-wrap gap-2">
            {lista && (
              <Button variant="outline" asChild>
                <Link href="/tarefas/lista">Lista</Link>
              </Button>
            )}
            <Button
              variant="outline"
              onClick={() => mudarFiltros({ destinatarios: usuario })}
            >
              Limpar filtros
            </Button>
            <Button variant="outline" onClick={atualizar}>
              Atualizar
            </Button>
          </div>
          {acao.feedback}
          {dados.colunas.length ? (
            <div
              role="region"
              aria-label="Quadro de tarefas"
              tabIndex={0}
              className="grid gap-3 pb-3 sm:flex sm:items-start sm:overflow-x-auto focus-visible:outline-ring"
            >
              {dados.colunas.map((coluna) => (
                <ColunaKanban
                  key={
                    coluna.id + "/" + versao + "/" + parametrosTarefas(filtros)
                  }
                  coluna={coluna}
                  todas={dados.colunas}
                  filtros={filtros}
                  podeMover={podeMover}
                  ocupado={acao.ocupado}
                  arrastado={arrastado}
                  arrastar={arrastar}
                  mover={(id, destino) =>
                    void acao.executar(() => mover(id, destino))
                  }
                  arquivo={(id, arquivar) =>
                    void acao.executar(async () => {
                      await enviarTarefa(id + "/arquivo", { arquivar });
                      atualizar();
                    })
                  }
                />
              ))}
            </div>
          ) : (
            <EmptyState title="Nenhum status cadastrado" />
          )}
          {statusTarefa.confirmacao}
        </div>
      )}
    </EstadoConsulta>
  );
}

function ColunaKanban({
  coluna,
  todas,
  filtros,
  podeMover,
  ocupado,
  arrastado,
  arrastar,
  mover,
  arquivo,
}: {
  coluna: StatusTarefa;
  todas: StatusTarefa[];
  filtros: FiltrosTarefas;
  podeMover: boolean;
  ocupado: boolean;
  arrastado?: string;
  arrastar: (id?: string) => void;
  mover: (id: string, statusId: string) => void;
  arquivo: (id: string, arquivar: boolean) => void;
}) {
  const [versao, atualizar] = usarVersao();
  const [page, paginar] = useState(1);
  const [anteriores, guardar] = useState<ItemTarefa[]>([]);
  const consulta = usarDados<ListaTarefas>(
    apiTarefas +
      "kanban?" +
      parametrosTarefas({
        ...filtros,
        statusIds: coluna.id,
        page: String(page),
        pageSize: "20",
      }),
    versao,
  );
  return (
    <section
      aria-label={coluna.nome}
      className="min-w-0 rounded-lg border border-border bg-muted/40 p-3 sm:w-72 sm:shrink-0"
      onDragOver={(e) => {
        if (arrastado && !ocupado) e.preventDefault();
      }}
      onDrop={(e) => {
        e.preventDefault();
        if (arrastado && !ocupado) mover(arrastado, coluna.id);
        arrastar();
      }}
    >
      <h2 className="mb-3 flex items-center gap-2 text-base font-semibold">
        <span
          aria-hidden
          className="size-2 rounded-full"
          style={{ backgroundColor: coluna.cor }}
        />
        {coluna.nome}
      </h2>
      <div className="grid gap-2">
        {anteriores.map((item) => (
          <CartaoKanban
            key={item.id}
            {...{ item, todas, podeMover, ocupado, arrastar, mover, arquivo }}
          />
        ))}
      </div>
      <EstadoConsulta consulta={consulta} carregar={atualizar}>
        {(dados) => (
          <div className="mt-2 grid gap-2">
            {!anteriores.length && !dados.itens.length && (
              <p className="text-sm text-muted-foreground">Nenhuma tarefa</p>
            )}
            {dados.itens.map((item) => (
              <CartaoKanban
                key={item.id}
                {...{
                  item,
                  todas,
                  podeMover,
                  ocupado,
                  arrastar,
                  mover,
                  arquivo,
                }}
              />
            ))}
            {anteriores.length + dados.itens.length < dados.total && (
              <Button
                variant="outline"
                onClick={() => {
                  guardar([...anteriores, ...dados.itens]);
                  paginar(page + 1);
                }}
              >
                Carregar mais
              </Button>
            )}
          </div>
        )}
      </EstadoConsulta>
    </section>
  );
}

function CartaoKanban({
  item,
  todas,
  podeMover,
  ocupado,
  arrastar,
  mover,
  arquivo,
}: {
  item: ItemTarefa;
  todas: StatusTarefa[];
  podeMover: boolean;
  ocupado: boolean;
  arrastar: (id?: string) => void;
  mover: (id: string, destino: string) => void;
  arquivo: (id: string, arquivar: boolean) => void;
}) {
  const movel =
    podeMover && item.podeEditar && !item.arquivado && !item.status.cancelado;
  return (
    <article
      className="grid gap-2 rounded-md border border-border border-l-4 bg-card p-3 text-sm"
      style={{ borderLeftColor: item.status.cor }}
      draggable={movel && !ocupado}
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", item.id);
        e.dataTransfer.effectAllowed = "move";
        arrastar(item.id);
      }}
      onDragEnd={() => arrastar()}
    >
      <Link
        href={"/tarefas/" + item.id}
        className="wrap-anywhere font-semibold text-primary-action underline-offset-2 hover:underline"
      >
        {item.titulo}
      </Link>
      <SelosSubtarefas item={item} />
      <StatusDaTarefa status={item.status} alerta={item.alertaPrazo} />
      <p>Prazo de entrega {dataVisivel(item.prazoEntrega)}</p>
      {item.numeroProcesso && (
        <p className="wrap-anywhere font-mono text-xs">{item.numeroProcesso}</p>
      )}
      {item.observacao && (
        <p className="wrap-anywhere text-muted-foreground">
          {item.observacao.slice(0, 300)}
        </p>
      )}
      {movel && (
        <SeletorTarefa
          aria-label={"Mover " + item.titulo}
          value=""
          disabled={ocupado}
          onChange={(e) => mover(item.id, e.target.value)}
        >
          <option value="" disabled>
            Mover para…
          </option>
          {todas
            .filter(({ id }) => id !== item.status.id)
            .map(({ id, nome }) => (
              <option key={id} value={id}>
                {nome}
              </option>
            ))}
        </SeletorTarefa>
      )}
      {podeMover &&
        item.podeEditar &&
        !item.status.cancelado &&
        (item.arquivado || item.status.fim) && (
          <Button
            variant="outline"
            size="sm"
            disabled={ocupado}
            onClick={() => arquivo(item.id, !item.arquivado)}
          >
            {item.arquivado ? "Desarquivar" : "Arquivar"}
          </Button>
        )}
    </article>
  );
}

export function TarefasGantt({ inicio }: { inicio: string }) {
  const [mes, escolherMes] = useState(inicio.slice(0, 7));
  const [zoom, mudarZoom] = useState(false);
  const chave = useId();
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end gap-2">
        <div className="grid gap-1">
          <Label htmlFor={chave}>Mês</Label>
          <Input
            id={chave}
            type="month"
            lang="pt-BR"
            value={mes}
            onChange={(e) => {
              if (e.target.value) escolherMes(e.target.value);
            }}
          />
        </div>
        <Button
          variant="outline"
          aria-pressed={zoom}
          onClick={() => mudarZoom(!zoom)}
        >
          {zoom ? "Reduzir escala" : "Ampliar escala"}
        </Button>
      </div>
      <JanelaGantt key={mes} inicio={mes + "-01"} zoom={zoom} />
    </div>
  );
}

function JanelaGantt({ inicio, zoom }: { inicio: string; zoom: boolean }) {
  const fim = dataISOEmSP(somarDiasEmSP(adicionarMeses(inicio, 1), -1));
  const dias = Number(fim.slice(-2));
  const [versao, atualizar] = usarVersao();
  const [page, paginar] = useState(1);
  const [anteriores, guardar] = useState<ItemTarefa[]>([]);
  const consulta = usarDados<ListaTarefas>(
    apiTarefas +
      "gantt?" +
      parametrosTarefas({
        arquivadas: "todas",
        inicioAte: fim,
        prazoDe: inicio,
        page: String(page),
        pageSize: "100",
      }),
    versao,
  );
  const opcoes = usarDados<OpcoesTarefa>(apiTarefas + "opcoes", versao);
  if (consulta.carregando && anteriores.length) return <LoadingState />;
  return (
    <EstadoConsulta consulta={consulta} carregar={atualizar}>
      {(dados) => {
        const itens = [...anteriores, ...dados.itens];
        const colunas =
          opcoes.dados?.colunas ??
          [
            ...new Map(itens.map(({ status }) => [status.id, status])).values(),
          ].sort((a, b) => a.kanban - b.kanban);
        if (!itens.length)
          return <EmptyState title="Nenhuma tarefa no período" />;
        const grade = {
          gridTemplateColumns:
            "11rem repeat(" +
            dias +
            ", minmax(" +
            (zoom ? "3rem" : "1.5rem") +
            ", 1fr))",
        };
        return (
          <div className="grid gap-3">
            <div
              role="region"
              aria-label="Cronograma de tarefas"
              tabIndex={0}
              className="overflow-x-auto rounded-lg border border-border bg-card p-3 focus-visible:outline-ring"
            >
              <div className="grid min-w-max gap-1" style={grade}>
                <span className="sticky left-0 z-10 bg-card px-2 text-xs font-semibold text-muted-foreground">
                  Tarefa
                </span>
                {Array.from({ length: dias }, (_, i) => (
                  <span
                    key={i}
                    className="text-center font-mono text-xs text-muted-foreground"
                  >
                    {i + 1}
                  </span>
                ))}
              </div>
              {colunas.map((status) => (
                <section key={status.id} className="my-3 grid min-w-max gap-1">
                  <h2 className="sticky left-0 z-10 w-fit bg-card px-2 text-sm font-semibold">
                    {status.nome}
                  </h2>
                  {itens
                    .filter(
                      ({ tarefaStatusId }) => tarefaStatusId === status.id,
                    )
                    .map((item) => {
                      const origem = dataISOEmSP(
                        new Date(item.dataDisponibilizacao),
                      );
                      const primeiro =
                        origem < inicio ? 1 : Number(origem.slice(-2));
                      const ultimo =
                        item.prazoEntrega > fim
                          ? dias
                          : Number(item.prazoEntrega.slice(-2));
                      return (
                        <div
                          className="grid items-start gap-1 border-b border-border/60 pb-1"
                          style={grade}
                          key={item.id}
                        >
                          <details className="sticky left-0 z-10 min-w-0 rounded-md bg-card px-2 py-1">
                            <summary className="cursor-pointer text-xs font-medium">
                              <span className="wrap-anywhere">
                                {item.titulo}
                              </span>
                            </summary>
                            <div className="mt-1 grid gap-1 text-xs">
                              <p>Disponibilização {formatarBR(origem)}</p>
                              <p>Destinatário {item.destinatario}</p>
                              <p>
                                Validação {dataVisivel(item.prazoValidacao)}
                              </p>
                              <p>Prazo {dataVisivel(item.prazoEntrega)}</p>
                              <p>Entrega {dataVisivel(item.dataEntrega)}</p>
                            </div>
                          </details>
                          <span
                            aria-hidden
                            className="row-start-1 h-3 self-start mt-2 rounded-full border border-border"
                            style={{
                              gridColumn:
                                primeiro +
                                1 +
                                " / " +
                                (Math.max(primeiro, ultimo) + 2),
                              backgroundColor: status.cor,
                            }}
                          />
                        </div>
                      );
                    })}
                </section>
              ))}
            </div>
            {itens.length < dados.total && (
              <div>
                <Button
                  variant="outline"
                  onClick={() => {
                    guardar(itens);
                    paginar(page + 1);
                  }}
                >
                  Carregar mais
                </Button>
              </div>
            )}
          </div>
        );
      }}
    </EstadoConsulta>
  );
}
