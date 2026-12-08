"use client";

import type {
  dashboardBaixas,
  dashboardCaixas,
  dashboardContas,
} from "@curciol/core/financeiro/fluxo";
import {
  adicionarMeses,
  dataISOEmSP,
  formatarBR,
  hojeSP,
  somarDiasEmSP,
} from "@curciol/shared/datas";
import {
  periodoFinanceiro,
  type RecursoFinanceiro,
} from "@curciol/shared/financeiro";
import { Money } from "@curciol/shared/money";
import {
  Badge,
  Button,
  Calendar,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Label,
  PageContainer,
  PageHeader,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@curciol/ui";
import { SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import {
  AlternanciaDashboard,
  CargaDashboard,
  DashboardSemDados,
  DestaqueDashboard,
  GraficoDashboard,
  IndicadorApoio,
  gradeAnalitica,
  SeletorDashboard,
} from "../../components/shared/dashboard";
import { moeda } from "./contas";
import { EstadoFinanceiro } from "./formularios";
import { usarDados } from "../processos/comum";

type Caixa = Awaited<ReturnType<typeof dashboardCaixas>>;
type Contas = Awaited<ReturnType<typeof dashboardContas>>;
type Baixas = Awaited<ReturnType<typeof dashboardBaixas>>;
type Periodo = { inicio: string; fim: string };

const atalhos = [
  { id: "atual", nome: "Mês atual", meses: 0 },
  { id: "seguinte", nome: "Mês seguinte", meses: 1 },
  { id: "passado", nome: "Mês passado", meses: -1 },
  { id: "ano", nome: "Ano atual", meses: 0 },
  { id: "todos", nome: "Todo o período", meses: 0 },
  { id: "personalizado", nome: "Personalizado", meses: 0 },
];
type Atalho = (typeof atalhos)[number];

function periodoDoAtalho(hoje: string, atalho: Atalho): Periodo {
  if (atalho.id === "ano")
    return {
      inicio: hoje.slice(0, 4) + "-01-01",
      fim: hoje.slice(0, 4) + "-12-31",
    };
  const inicio = adicionarMeses(hoje.slice(0, 8) + "01", atalho.meses);
  return {
    inicio,
    fim: dataISOEmSP(somarDiasEmSP(adicionarMeses(inicio, 1), -1)),
  };
}

function periodoVisivel(periodo: Periodo | null) {
  return periodo
    ? `${formatarBR(periodo.inicio)} a ${formatarBR(periodo.fim)}`
    : "Todo o período";
}

function mesVisivel(mes: string) {
  return mes.split("-").reverse().join("/");
}

function PainelCaixas({ dados }: { dados: Caixa }) {
  const bancos = dados.porTipo.find(({ tipo }) => tipo === "banco");
  const dinheiro = dados.porTipo.find(({ tipo }) => tipo === "dinheiro");
  const pontos = (campo: "saldo" | "saldoNaoCompensado") =>
    dados.porTipo.map((item) => ({
      chave: item.tipo,
      nome: item.tipo === "banco" ? "Banco" : "Dinheiro",
      valor: item[campo],
    }));
  return (
    <div className="grid gap-4">
      <DestaqueDashboard
        rotulo="Saldo instantâneo total"
        valor={moeda(dados.saldo)}
        apoio={
          <>
            <IndicadorApoio rotulo="Banco" valor={moeda(bancos?.saldo)} />
            <IndicadorApoio rotulo="Dinheiro" valor={moeda(dinheiro?.saldo)} />
          </>
        }
      />
      <div className={gradeAnalitica}>
        <GraficoDashboard
          titulo="Onde está o saldo instantâneo"
          pontos={pontos("saldo")}
        />
        <GraficoDashboard
          titulo="Saldo não compensado"
          descricao={
            "Total da movimentação pendente: " + moeda(dados.saldoNaoCompensado)
          }
          pontos={pontos("saldoNaoCompensado")}
        />
      </div>
    </div>
  );
}

function categorias(pontos: Contas["porCategoria"]) {
  return [...pontos]
    .sort((a, b) => Money.of(b.valor).compare(a.valor))
    .map(({ id, nome, valor }) => ({
      chave: id ?? "sem-categoria",
      nome,
      valor,
    }));
}

function Vencimentos({ itens }: { itens: Contas["porMes"] }) {
  const maior = itens.reduce(
    (maximo, item) =>
      Money.of(item.valor).compare(maximo) > 0 ? Money.of(item.valor) : maximo,
    Money.of("0"),
  );
  const largura = (valor: string) =>
    maior.isZero()
      ? "0%"
      : Money.of(valor).div(maior).times("100").toString(4) + "%";
  return (
    <Card>
      <CardHeader>
        <CardTitle>Saldo em aberto por vencimento</CardTitle>
        <div className="mt-1 flex flex-wrap gap-4 text-xs text-muted-foreground">
          <span>
            <i
              className="mr-1 inline-block size-2 rounded-sm bg-warning"
              aria-hidden="true"
            />{" "}
            Vencidas
          </span>
          <span>
            <i
              className="mr-1 inline-block size-2 rounded-sm bg-primary-action"
              aria-hidden="true"
            />{" "}
            A vencer
          </span>
        </div>
      </CardHeader>
      <CardContent>
        <ul
          className="grid max-h-72 gap-3 overflow-y-auto"
          aria-label="Valores por mês de vencimento"
          tabIndex={0}
        >
          {itens.map(({ mes, vencidas, aVencer, valor }) => (
            <li key={mes} className="grid gap-1.5 text-sm">
              <div className="flex justify-between gap-2">
                <span>{mesVisivel(mes)}</span>
                <strong className="tabular-nums">{moeda(valor)}</strong>
              </div>
              <div
                aria-hidden="true"
                className="flex h-2.5 overflow-hidden rounded-sm bg-muted"
              >
                <span
                  className="bg-warning"
                  style={{ width: largura(vencidas) }}
                />
                <span
                  className="bg-primary-action"
                  style={{ width: largura(aVencer) }}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                Vencidas {moeda(vencidas)} · A vencer {moeda(aVencer)}
              </p>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

type ContextoVisual = { periodo: string; ajustar: () => void };

function PainelContas({
  dados,
  receber,
  periodo,
  ajustar,
}: ContextoVisual & { dados: Contas; receber: boolean }) {
  return (
    <div className="grid gap-4">
      <DestaqueDashboard
        rotulo={receber ? "Total a receber" : "Total a pagar"}
        valor={moeda(dados.total)}
        apoio={
          <>
            <IndicadorApoio
              rotulo="Vencidas no período"
              valor={moeda(dados.vencidas)}
              atencao={!Money.of(dados.vencidas).isZero()}
            />
            <IndicadorApoio rotulo="A vencer" valor={moeda(dados.aVencer)} />
          </>
        }
      />
      {dados.porMes.length === 0 ? (
        <DashboardSemDados periodo={periodo} acao={ajustar} />
      ) : (
        <div className={gradeAnalitica}>
          <Vencimentos itens={dados.porMes} />
          <GraficoDashboard
            titulo="Maior saldo em aberto por categoria"
            pontos={categorias(dados.porCategoria)}
            limite={5}
          />
        </div>
      )}
    </div>
  );
}

function PainelBaixas({
  dados,
  recebidas,
  porCompensacao,
  mensal,
  periodo,
  ajustar,
}: ContextoVisual & {
  dados: Baixas;
  recebidas: boolean;
  porCompensacao: boolean;
  mensal: boolean;
}) {
  const [granularidade, alternar] = useState(mensal ? "dia" : "mes");
  const series = dados.seriesCompensadas;
  const pontos =
    granularidade === "dia"
      ? series.porDia.map(({ dia, valor }) => ({
          chave: dia,
          data: dia,
          nome: formatarBR(dia),
          valor,
        }))
      : series.porMes.map(({ mes, valor }) => ({
          chave: mes,
          data: mes + "-01",
          nome: mesVisivel(mes),
          valor,
        }));
  return (
    <div className="grid gap-4">
      <DestaqueDashboard
        rotulo={recebidas ? "Total de entradas" : "Total de saídas"}
        valor={moeda(dados.total)}
        apoio={
          <>
            <IndicadorApoio
              rotulo="Compensado"
              valor={moeda(dados.compensado)}
            />
            {!porCompensacao && (
              <IndicadorApoio
                rotulo="A compensar"
                valor={moeda(dados.pendente)}
              />
            )}
          </>
        }
      />
      {dados.porMes.length === 0 ? (
        <DashboardSemDados periodo={periodo} acao={ajustar} />
      ) : (
        <div className={gradeAnalitica}>
          <GraficoDashboard
            titulo={
              recebidas
                ? "Evolução das entradas compensadas"
                : "Evolução das saídas compensadas"
            }
            tipo="linha"
            pontos={pontos}
            descricao={
              porCompensacao
                ? "Por data de compensação"
                : "Por data de lançamento"
            }
            acao={
              <AlternanciaDashboard
                rotulo="Granularidade"
                valor={granularidade}
                alterar={alternar}
                opcoes={[
                  { id: "dia", nome: "Dia" },
                  { id: "mes", nome: "Mês" },
                ]}
              />
            }
          />
          <GraficoDashboard
            titulo="Compensado por categoria"
            pontos={categorias(series.porCategoria)}
            limite={5}
          />
        </div>
      )}
    </div>
  );
}

export function DashboardFinanceiro({
  recurso,
  titulo,
}: {
  recurso: RecursoFinanceiro;
  titulo: string;
}) {
  const hoje = hojeSP();
  const [rascunho, alterar] = useState(() => periodoDoAtalho(hoje, atalhos[0]));
  const [atalho, marcar] = useState("atual");
  const [base, trocarBase] = useState("lancamento");
  const [aplicados, aplicar] = useState<{
    periodo: Periodo | null;
    base: string;
  }>({ periodo: rascunho, base });
  const [erroPeriodo, setErroPeriodo] = useState("");
  const [aberto, abrir] = useState(false);
  const [versao, atualizar] = useState(0);
  const caixa = recurso === "dashboard-contas-caixa";
  const baixas =
    recurso === "dashboard-contas-recebidas" ||
    recurso === "dashboard-contas-pagas";
  const query = new URLSearchParams({
    ...(aplicados.periodo ?? { periodo: "todos" }),
    ...(baixas ? { porData: aplicados.base } : {}),
  });
  const consulta = usarDados<Caixa | Contas | Baixas>(
    "/api/financeiro/" + recurso + (caixa ? "" : "?" + query.toString()),
    versao,
  );
  const dados = consulta.dados;
  const periodo = periodoVisivel(aplicados.periodo);

  function editar(campo: keyof Periodo, valor: string) {
    alterar((atual) => ({ ...atual, [campo]: valor }));
    setErroPeriodo("");
  }

  return (
    <PageContainer>
      <PageHeader title={titulo} />
      {!caixa && (
        <Card aria-label="Filtros do dashboard">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div
              className="flex flex-wrap items-center gap-2"
              role="status"
              aria-label="Período aplicado"
            >
              <Badge variant="active">{periodo}</Badge>
              <span className="text-sm text-muted-foreground">
                {!baixas
                  ? "Por vencimento"
                  : aplicados.base === "compensacao"
                    ? "Por compensação"
                    : "Por lançamento"}
              </span>
            </div>
            <Popover open={aberto} onOpenChange={abrir}>
              <PopoverTrigger asChild>
                <Button variant="outline" type="button">
                  <SlidersHorizontal size={16} aria-hidden="true" /> Filtros
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-80">
                <form
                  className="grid gap-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (
                      atalho !== "todos" &&
                      (!periodoFinanceiro.safeParse(rascunho).success ||
                        rascunho.inicio > rascunho.fim)
                    ) {
                      setErroPeriodo(
                        "Informe um período válido com a data inicial anterior ou igual à final.",
                      );
                      return;
                    }
                    setErroPeriodo("");
                    aplicar({
                      periodo: atalho === "todos" ? null : rascunho,
                      base,
                    });
                    atualizar((v) => v + 1);
                    abrir(false);
                  }}
                >
                  <SeletorDashboard
                    rotulo={
                      baixas ? "Período do extrato" : "Período de vencimento"
                    }
                    valor={atalho}
                    opcoes={atalhos}
                    alterar={(valor) => {
                      const selecionado = atalhos.find(
                        ({ id }) => id === valor,
                      );
                      if (!selecionado) return;
                      marcar(valor);
                      if (valor !== "personalizado" && valor !== "todos")
                        alterar(periodoDoAtalho(hoje, selecionado));
                      setErroPeriodo("");
                    }}
                  />
                  {atalho === "personalizado" && (
                    <div className="grid gap-2">
                      <Label className="grid gap-1">
                        Data inicial
                        <Calendar
                          value={rascunho.inicio}
                          onChange={(e) => editar("inicio", e.target.value)}
                        />
                      </Label>
                      <Label className="grid gap-1">
                        Data final
                        <Calendar
                          value={rascunho.fim}
                          onChange={(e) => editar("fim", e.target.value)}
                        />
                      </Label>
                    </div>
                  )}
                  {baixas && (
                    <SeletorDashboard
                      rotulo="Base de data"
                      valor={base}
                      alterar={trocarBase}
                      opcoes={[
                        { id: "lancamento", nome: "Lançamento" },
                        { id: "compensacao", nome: "Compensação" },
                      ]}
                    />
                  )}
                  {base === "compensacao" && (
                    <p className="text-xs text-muted-foreground">
                      O recorte por compensação considera movimentos com data de
                      compensação.
                    </p>
                  )}
                  {erroPeriodo && (
                    <p role="alert" className="text-sm text-destructive">
                      {erroPeriodo}
                    </p>
                  )}
                  <Button type="submit" disabled={consulta.carregando}>
                    Buscar
                  </Button>
                </form>
              </PopoverContent>
            </Popover>
          </CardContent>
        </Card>
      )}
      {consulta.carregando && !dados ? (
        <CargaDashboard />
      ) : (
        <EstadoFinanceiro
          erro={consulta.erro}
          tentar={() => atualizar((v) => v + 1)}
        >
          {consulta.carregando && (
            <p role="status" className="text-xs text-muted-foreground">
              Atualizando dashboard…
            </p>
          )}
          {dados &&
            ("porTipo" in dados ? (
              <PainelCaixas dados={dados} />
            ) : "seriesCompensadas" in dados ? (
              <PainelBaixas
                key={aplicados.base + ":" + periodo}
                dados={dados}
                periodo={periodo}
                ajustar={() => abrir(true)}
                porCompensacao={aplicados.base === "compensacao"}
                mensal={Boolean(
                  aplicados.periodo &&
                  aplicados.periodo.inicio.slice(0, 7) ===
                    aplicados.periodo.fim.slice(0, 7),
                )}
                recebidas={recurso === "dashboard-contas-recebidas"}
              />
            ) : (
              <PainelContas
                dados={dados}
                periodo={periodo}
                ajustar={() => abrir(true)}
                receber={recurso === "dashboard-contas-a-receber"}
              />
            ))}
        </EstadoFinanceiro>
      )}
    </PageContainer>
  );
}
