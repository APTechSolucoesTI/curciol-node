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
import {
  Button,
  Calendar,
  Card,
  CardContent,
  Label,
  PageContainer,
  PageHeader,
  Popover,
  PopoverContent,
  PopoverTrigger,
  RadioGroup,
  RadioGroupItem,
  StatCard,
} from "@curciol/ui";
import { CalendarDays, Landmark, Wallet } from "lucide-react";
import { useId, useState } from "react";
import {
  CargaDashboard,
  GraficoDashboard,
  gradeGraficos,
  SeletorDashboard,
} from "../../components/shared/dashboard";
import { moeda } from "./contas";
import { EstadoFinanceiro, useFinanceiro } from "./formularios";

type Caixa = Awaited<ReturnType<typeof dashboardCaixas>>;
type Contas = Awaited<ReturnType<typeof dashboardContas>>;
type Baixas = Awaited<ReturnType<typeof dashboardBaixas>>;
type Periodo = { inicio: string; fim: string };

const atalhos = [
  { id: "atual", rotulo: "Mês atual", meses: 0 },
  { id: "seguinte", rotulo: "Mês seguinte", meses: 1 },
  { id: "passado", rotulo: "Mês passado", meses: -1 },
  { id: "ano", rotulo: "Ano atual", meses: 0 },
] as const;
type Atalho = (typeof atalhos)[number];

function periodoDoAtalho(hoje: string, atalho: Atalho): Periodo {
  if (atalho.id === "ano") {
    return {
      inicio: hoje.slice(0, 4) + "-01-01",
      fim: hoje.slice(0, 4) + "-12-31",
    };
  }
  const inicio = adicionarMeses(hoje.slice(0, 8) + "01", atalho.meses);
  const fim = dataISOEmSP(somarDiasEmSP(adicionarMeses(inicio, 1), -1));
  return { inicio, fim };
}

function textoPeriodo({ inicio, fim }: Periodo) {
  const resultado = periodoFinanceiro.safeParse({ inicio, fim });
  return resultado.success
    ? `${formatarBR(inicio)} a ${formatarBR(fim)}`
    : "Selecionar período";
}

function PainelCaixas({ dados }: { dados: Caixa }) {
  return (
    <div className="grid gap-4">
      {(
        [
          {
            titulo: "Instantâneo",
            grafico: "Saldo instantâneo",
            campo: "saldo",
          },
          {
            titulo: "Não compensado",
            grafico: "Saldo não compensado",
            campo: "saldoNaoCompensado",
          },
        ] as const
      ).map(({ titulo, grafico, campo }) => (
        <Card key={campo} aria-label={titulo}>
          <CardContent className="grid gap-3">
            <h2 className="text-lg font-semibold">{titulo}</h2>
            <div className="grid gap-3 sm:grid-cols-3">
              {dados.porTipo.map((item) => (
                <StatCard
                  key={item.tipo}
                  label={
                    item.tipo === "banco"
                      ? "Saldo em banco"
                      : "Saldo em dinheiro"
                  }
                  value={moeda(item[campo])}
                  icon={
                    item.tipo === "banco" ? (
                      <Landmark size={16} />
                    ) : (
                      <Wallet size={16} />
                    )
                  }
                />
              ))}
              <StatCard label="Saldo total" value={moeda(dados[campo])} />
            </div>
            <GraficoDashboard
              titulo={grafico}
              pontos={dados.porTipo.map((item) => ({
                chave: item.tipo,
                nome: item.tipo === "banco" ? "Banco" : "Dinheiro",
                valor: item[campo],
              }))}
            />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function categorias(pontos: Contas["porCategoria"]) {
  return pontos.map(({ id, nome, valor }) => ({
    chave: id ?? "sem-categoria",
    nome,
    valor,
  }));
}

function PainelContas({ dados, receber }: { dados: Contas; receber: boolean }) {
  return (
    <div className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Vencidas" value={moeda(dados.vencidas)} />
        <StatCard label="A vencer" value={moeda(dados.aVencer)} />
        <StatCard
          label={receber ? "Total a receber" : "Total a pagar"}
          value={moeda(dados.total)}
        />
      </div>
      <div className={gradeGraficos}>
        <GraficoDashboard
          titulo="Total de contas por categoria"
          pontos={categorias(dados.porCategoria)}
        />
        <GraficoDashboard
          titulo="Saldo em aberto por mês de vencimento"
          tipo="linha"
          pontos={dados.porMes.map(({ mes, valor }) => ({
            chave: mes,
            data: mes + "-01",
            nome: mes.split("-").reverse().join("/"),
            valor,
          }))}
        />
      </div>
    </div>
  );
}

function PainelBaixas({
  dados,
  recebidas,
}: {
  dados: Baixas;
  recebidas: boolean;
}) {
  const series = dados.seriesCompensadas;
  return (
    <div className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Total compensado" value={moeda(dados.compensado)} />
        <StatCard label="Total a compensar" value={moeda(dados.pendente)} />
        <StatCard
          label="Total"
          value={moeda(dados.total)}
          detail={recebidas ? "Entradas do extrato" : "Saídas do extrato"}
        />
      </div>
      <div className={gradeGraficos}>
        <GraficoDashboard
          titulo="Movimentação compensada por categoria"
          pontos={categorias(series.porCategoria)}
        />
        <GraficoDashboard
          titulo="Movimentação compensada por mês"
          tipo="linha"
          pontos={series.porMes.map(({ mes, valor }) => ({
            chave: mes,
            data: mes + "-01",
            nome: mes.split("-").reverse().join("/"),
            valor,
          }))}
        />
        <GraficoDashboard
          titulo="Movimentação compensada por dia"
          tipo="linha"
          pontos={series.porDia.map(({ dia, valor }) => ({
            chave: dia,
            data: dia,
            nome: formatarBR(dia),
            valor,
          }))}
        />
      </div>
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
  const id = useId();
  const hoje = hojeSP();
  const [rascunho, alterar] = useState(() => periodoDoAtalho(hoje, atalhos[0]));
  const [atalho, marcar] = useState<string>("atual");
  const [base, trocarBase] = useState("lancamento");
  const [aplicados, aplicar] = useState({ periodo: rascunho, base });
  const [erroPeriodo, setErroPeriodo] = useState("");
  const [versao, atualizar] = useState(0);
  const caixa = recurso === "dashboard-contas-caixa";
  const baixas =
    recurso === "dashboard-contas-recebidas" ||
    recurso === "dashboard-contas-pagas";
  const query = new URLSearchParams({
    ...aplicados.periodo,
    ...(baixas ? { porData: aplicados.base } : {}),
  });
  const consulta = useFinanceiro<Caixa | Contas | Baixas>(
    "/api/financeiro/" + recurso + (caixa ? "" : "?" + query.toString()),
    versao,
  );
  const dados = consulta.dados;

  function editar(campo: keyof Periodo, valor: string) {
    alterar((atual) => ({ ...atual, [campo]: valor }));
    marcar("");
    setErroPeriodo("");
  }

  return (
    <PageContainer>
      <PageHeader title={titulo} />
      {!caixa && (
        <Card aria-label="Filtros do dashboard">
          <CardContent>
            <form
              className="grid gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (
                  !periodoFinanceiro.safeParse(rascunho).success ||
                  rascunho.inicio > rascunho.fim
                ) {
                  setErroPeriodo(
                    "Informe um período válido com a data inicial anterior ou igual à final.",
                  );
                  return;
                }
                setErroPeriodo("");
                aplicar({ periodo: rascunho, base });
                atualizar((v) => v + 1);
              }}
            >
              <RadioGroup
                aria-label="Atalhos de período"
                className="max-w-xl grid-cols-2 gap-x-3 gap-y-1 sm:grid-cols-4"
                value={atalho}
                onValueChange={(valor) => {
                  const selecionado = atalhos.find(({ id }) => id === valor);
                  if (!selecionado) return;
                  marcar(valor);
                  alterar(periodoDoAtalho(hoje, selecionado));
                  setErroPeriodo("");
                }}
              >
                {atalhos.map(({ id: chave, rotulo }) => (
                  <Label
                    key={chave}
                    className="flex min-h-11 cursor-pointer items-center gap-2 lg:min-h-8"
                  >
                    <RadioGroupItem value={chave} />
                    {rotulo}
                  </Label>
                ))}
              </RadioGroup>
              <div className="flex flex-wrap items-end gap-3">
                <div className="grid min-w-0 gap-1">
                  <Label htmlFor={id}>
                    Período {baixas ? "do extrato" : "de vencimento"}
                  </Label>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button id={id} variant="outline" type="button">
                        <CalendarDays aria-hidden="true" size={16} />{" "}
                        {textoPeriodo(rascunho)}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent>
                      <div className="grid gap-2 sm:grid-cols-2">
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
                    </PopoverContent>
                  </Popover>
                </div>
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
                <Button type="submit" disabled={consulta.carregando}>
                  Buscar
                </Button>
              </div>
              {erroPeriodo && (
                <p role="alert" className="text-sm text-destructive">
                  {erroPeriodo}
                </p>
              )}
              <p
                role="status"
                aria-label="Período aplicado"
                className="text-xs text-muted-foreground"
              >
                Período aplicado: {textoPeriodo(aplicados.periodo)}
                {baixas &&
                  (aplicados.base === "compensacao"
                    ? " · Data de compensação. Movimentos sem compensação ficam fora deste recorte."
                    : " · Data de lançamento. Inclui movimentos a compensar nos totais.")}
              </p>
            </form>
          </CardContent>
        </Card>
      )}
      {consulta.carregando && !dados ? (
        <CargaDashboard />
      ) : (
        <EstadoFinanceiro
          erro={consulta.erro}
          tentar={consulta.tentarNovamente}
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
                dados={dados}
                recebidas={recurso === "dashboard-contas-recebidas"}
              />
            ) : (
              <PainelContas
                dados={dados}
                receber={recurso === "dashboard-contas-a-receber"}
              />
            ))}
        </EstadoFinanceiro>
      )}
    </PageContainer>
  );
}
