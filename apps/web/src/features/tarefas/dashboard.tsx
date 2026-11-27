"use client";

import type { consultarDashboardAgenda } from "@curciol/core/dashboards/agendamento";
import type { consultarDashboardAtendimento } from "@curciol/core/dashboards/atendimento";
import { Money } from "@curciol/shared/money";
import { Button, EmptyState, Label, StatCard } from "@curciol/ui";
import { useId, useState } from "react";
import {
  EstadoConsulta,
  usarDados,
  usarVersao,
  type Opcao,
} from "../processos/comum";
import { apiTarefas, SeletorTarefa } from "./comum";
import { parametrosTarefas } from "./lista";

type Painel =
  | Awaited<ReturnType<typeof consultarDashboardAgenda>>
  | Awaited<ReturnType<typeof consultarDashboardAtendimento>>;
type Valor = { nome: string; valor: string };
const meses = new Intl.DateTimeFormat("pt-BR", {
  month: "long",
  timeZone: "UTC",
});
const mensal = new Intl.DateTimeFormat("pt-BR", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const numero = new Intl.NumberFormat("pt-BR");
const cores = [
  "var(--primary-action)",
  "var(--brand-medium)",
  "var(--progress-foreground)",
  "var(--success)",
  "var(--warning)",
  "var(--info)",
];

function Valores({
  titulo,
  itens,
  grafico = "barras",
}: {
  titulo: string;
  itens: Valor[];
  grafico?: "barras" | "pizza" | "rosca";
}) {
  const participacao = grafico !== "barras";
  const valores = itens.map(({ valor }) => Money.of(valor));
  const total = participacao
    ? valores.reduce((soma, valor) => soma.plus(valor), Money.of("0"))
    : valores.reduce(
        (max, valor) => (valor.compare(max) > 0 ? valor : max),
        Money.of("0"),
      );
  const percentuais = valores.map((valor) =>
    total.isZero() ? Money.of("0") : valor.div(total).times("100"),
  );
  let soma = Money.of("0");
  const faixas = percentuais.map((percentual, i) => {
    const inicio = soma.toString(5);
    soma = soma.plus(percentual);
    const fim = i === percentuais.length - 1 ? "100" : soma.toString(5);
    return cores[i % cores.length] + " " + inicio + "% " + fim + "%";
  });
  return (
    <section className="grid content-start gap-3 rounded-lg border border-border bg-card p-4">
      <h2 className="text-xl font-semibold">{titulo}</h2>
      {itens.length && participacao ? (
        <div className="grid items-start gap-4 sm:grid-cols-[9rem_minmax(0,1fr)]">
          <div
            aria-hidden
            className="relative mx-auto size-36 rounded-full"
            style={{
              background: total.isZero()
                ? "var(--muted)"
                : "conic-gradient(" + faixas.join(",") + ")",
            }}
          >
            {grafico === "rosca" && (
              <div className="absolute inset-8 rounded-full bg-card" />
            )}
          </div>
          <ul className="grid gap-3">
            {itens.map(({ nome }, i) => {
              return (
                <li key={nome} className="grid gap-1 text-sm">
                  <div className="flex flex-wrap justify-between gap-2">
                    <span className="wrap-anywhere inline-flex items-center gap-2">
                      <span
                        aria-hidden
                        className="size-2 shrink-0 rounded-full"
                        style={{ backgroundColor: cores[i % cores.length] }}
                      />
                      {nome}
                    </span>
                    <span className="shrink-0 tabular-nums font-medium">
                      {valores[i].toFormatoBR()}
                      {" · " +
                        percentuais[i].toString().replace(".", ",") +
                        "%"}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ) : itens.length ? (
        <ul className="flex gap-3 overflow-x-auto pb-2 text-center">
          {itens.map(({ nome }, i) => (
            <li
              key={nome}
              className="grid w-28 shrink-0 content-start gap-1 text-sm"
            >
              <span className="font-medium tabular-nums">
                {valores[i].toFormatoBR()}
              </span>
              <span
                aria-hidden
                className="flex h-24 items-end justify-center border-b border-border"
              >
                <span
                  className="w-10 rounded-t bg-primary-action"
                  style={{ height: percentuais[i].toString() + "%" }}
                />
              </span>
              <span className="wrap-anywhere">{nome}</span>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="Nenhum valor no período" />
      )}
    </section>
  );
}

function LinhaMensal({
  nome,
  itens,
}: {
  nome: string;
  itens: Painel["porMes"];
}) {
  const maximo = Math.max(1, ...itens.map(({ quantidade }) => quantidade));
  const pontos = itens.map(({ quantidade }, i) => ({
    x: itens.length === 1 ? 48 : 4 + (88 * i) / (itens.length - 1),
    y: 36 - (32 * quantidade) / maximo,
  }));
  return (
    <section className="grid content-start gap-3 rounded-lg border border-border bg-card p-4">
      <h2 className="text-xl font-semibold">{nome} por mês</h2>
      {itens.length ? (
        <>
          <svg
            viewBox="0 0 96 40"
            aria-hidden="true"
            className="h-28 w-full text-primary-action"
          >
            <path d="M 4 36 H 92" stroke="var(--border)" strokeWidth="1" />
            <polyline
              points={pontos.map(({ x, y }) => x + "," + y).join(" ")}
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            />
            {pontos.map(({ x, y }, i) => (
              <circle
                key={itens[i].mes}
                cx={x}
                cy={y}
                r="1.7"
                fill="currentColor"
              />
            ))}
          </svg>
          <ul className="grid gap-1">
            {itens.map(({ mes, quantidade }) => (
              <li className="flex justify-between gap-2 text-sm" key={mes}>
                <span>{mensal.format(new Date(mes + "-01T00:00:00Z"))}</span>
                <strong className="tabular-nums">
                  {numero.format(quantidade)}
                </strong>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <EmptyState title="Nenhum registro no período" />
      )}
    </section>
  );
}

export function DashboardTarefas({
  painel,
  hoje,
}: {
  painel: "agendamento" | "atendimento";
  hoje: string;
}) {
  const id = useId();
  const [anoInicial, mesInicial] = hoje.split("-");
  const padrao = { ano: anoInicial, mes: mesInicial, agendaId: "" };
  const [filtros, filtrar] = useState(padrao);
  const [aplicados, aplicar] = useState(padrao);
  const [versao, atualizar] = usarVersao();
  const rota = apiTarefas + "dashboard/" + painel;
  const dados = usarDados<Painel>(
    rota + "?" + parametrosTarefas(aplicados),
    versao,
    true,
  );
  const agendas = usarDados<Opcao[]>(rota + "/agendas", versao);
  const nome = painel === "agendamento" ? "Agendamentos" : "Atendimentos";
  return (
    <div className="grid gap-4">
      <form
        className="flex flex-wrap items-end gap-3 rounded-lg border border-border bg-card p-4"
        onSubmit={(e) => {
          e.preventDefault();
          aplicar(filtros);
          atualizar();
        }}
      >
        <div className="grid min-w-32 flex-1 gap-1">
          <Label htmlFor={id + "mes"}>Mês</Label>
          <SeletorTarefa
            id={id + "mes"}
            value={filtros.mes}
            onChange={(e) => filtrar({ ...filtros, mes: e.target.value })}
          >
            <option value="">Todos</option>
            {Array.from({ length: 12 }, (_, i) => (
              <option key={i} value={String(i + 1).padStart(2, "0")}>
                {meses.format(new Date(Date.UTC(2026, i, 1)))}
              </option>
            ))}
          </SeletorTarefa>
        </div>
        <div className="grid min-w-28 flex-1 gap-1">
          <Label htmlFor={id + "ano"}>Ano</Label>
          <SeletorTarefa
            id={id + "ano"}
            value={filtros.ano}
            onChange={(e) => filtrar({ ...filtros, ano: e.target.value })}
          >
            {Array.from({ length: 6 }, (_, i) => Number(anoInicial) - i).map(
              (ano) => (
                <option key={ano}>{ano}</option>
              ),
            )}
          </SeletorTarefa>
        </div>
        <div className="grid min-w-40 flex-2 gap-1">
          <Label htmlFor={id + "agenda"}>Agenda</Label>
          <SeletorTarefa
            id={id + "agenda"}
            value={filtros.agendaId}
            disabled={agendas.carregando}
            onChange={(e) => filtrar({ ...filtros, agendaId: e.target.value })}
          >
            <option value="">Todas</option>
            {agendas.dados?.map(({ id, nome }) => (
              <option key={id} value={id}>
                {nome}
              </option>
            ))}
          </SeletorTarefa>
        </div>
        <Button type="submit" disabled={dados.carregando}>
          Buscar
        </Button>
        {Boolean(agendas.erro) && (
          <p role="alert" className="w-full text-sm text-destructive">
            Não foi possível listar as agendas.
          </p>
        )}
      </form>
      <EstadoConsulta consulta={dados} carregar={atualizar}>
        {(resultado) => (
          <div className="grid gap-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <StatCard
                label={nome}
                value={numero.format(resultado.quantidade)}
              />
              <StatCard
                label="Total bruto"
                value={Money.of(resultado.totalBruto).toFormatoBR()}
              />
            </div>
            <div className="grid gap-3 lg:grid-cols-2">
              <Valores titulo="Total por agenda" itens={resultado.porAgenda} />
              <Valores
                titulo="Total por procedimento"
                itens={resultado.porProcedimento}
                grafico="pizza"
              />
              <LinhaMensal nome={nome} itens={resultado.porMes} />
              {"porParceiro" in resultado && (
                <Valores
                  titulo="Total por parceiro"
                  itens={resultado.porParceiro}
                  grafico="rosca"
                />
              )}
            </div>
          </div>
        )}
      </EstadoConsulta>
    </div>
  );
}
