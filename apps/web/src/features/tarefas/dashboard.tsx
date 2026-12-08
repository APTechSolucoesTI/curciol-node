"use client";

import type { consultarDashboardAgenda } from "@curciol/core/dashboards/agendamento";
import type { consultarDashboardAtendimento } from "@curciol/core/dashboards/atendimento";
import { Money } from "@curciol/shared/money";
import { Button, Card, CardContent, StatCard } from "@curciol/ui";
import { CalendarDays, ClipboardList, Wallet } from "lucide-react";
import { useState } from "react";
import {
  CargaDashboard,
  GraficoDashboard,
  SeletorDashboard,
  gradeGraficos,
} from "../../components/shared/dashboard";
import {
  EstadoConsulta,
  usarDados,
  usarVersao,
  type Opcao,
} from "../processos/comum";
import { apiTarefas } from "./comum";
import { parametrosTarefas } from "./lista";

type Painel =
  | Awaited<ReturnType<typeof consultarDashboardAgenda>>
  | Awaited<ReturnType<typeof consultarDashboardAtendimento>>;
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
export function DashboardTarefas({
  painel,
  hoje,
}: {
  painel: "agendamento" | "atendimento";
  hoje: string;
}) {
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
      <Card aria-label="Filtros do dashboard">
        <CardContent>
          <form
            className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_2fr_auto]"
            onSubmit={(e) => {
              e.preventDefault();
              aplicar(filtros);
              atualizar();
            }}
          >
            <SeletorDashboard
              rotulo="Mês"
              valor={filtros.mes || "todos"}
              alterar={(mes) =>
                filtrar({ ...filtros, mes: mes === "todos" ? "" : mes })
              }
              opcoes={[
                { id: "todos", nome: "Todos" },
                ...Array.from({ length: 12 }, (_, i) => ({
                  id: String(i + 1).padStart(2, "0"),
                  nome: meses.format(new Date(Date.UTC(2000, i, 1))),
                })),
              ]}
            />
            <SeletorDashboard
              rotulo="Ano"
              valor={filtros.ano}
              alterar={(ano) => filtrar({ ...filtros, ano })}
              opcoes={Array.from({ length: 6 }, (_, i) =>
                String(Number(anoInicial) - i),
              ).map((ano) => ({ id: ano, nome: ano }))}
            />
            <SeletorDashboard
              rotulo="Agenda"
              valor={filtros.agendaId || "todas"}
              alterar={(agendaId) =>
                filtrar({
                  ...filtros,
                  agendaId: agendaId === "todas" ? "" : agendaId,
                })
              }
              desabilitado={agendas.carregando}
              opcoes={[
                { id: "todas", nome: "Todas" },
                ...(agendas.dados ?? []),
              ]}
            />
            <Button type="submit" disabled={dados.carregando}>
              Buscar
            </Button>
            {Boolean(agendas.erro) && (
              <p role="alert" className="w-full text-sm text-destructive">
                Não foi possível listar as agendas.
              </p>
            )}
          </form>
        </CardContent>
      </Card>
      {dados.carregando && !dados.dados ? (
        <CargaDashboard />
      ) : (
        <EstadoConsulta consulta={dados} carregar={atualizar}>
          {(resultado) => (
            <div className="grid gap-4">
              {dados.carregando && (
                <p role="status" className="text-xs text-muted-foreground">
                  Atualizando dashboard…
                </p>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <StatCard
                  label={nome}
                  icon={
                    painel === "agendamento" ? (
                      <CalendarDays size={18} />
                    ) : (
                      <ClipboardList size={18} />
                    )
                  }
                  value={numero.format(resultado.quantidade)}
                />
                <StatCard
                  label="Total bruto"
                  icon={<Wallet size={18} />}
                  value={Money.of(resultado.totalBruto).toFormatoBR()}
                />
              </div>
              <div className={gradeGraficos}>
                <GraficoDashboard
                  titulo="Total bruto por agenda"
                  pontos={resultado.porAgenda}
                />
                <GraficoDashboard
                  titulo="Total por procedimento"
                  pontos={resultado.porProcedimento}
                  tipo="rosca"
                />
                <GraficoDashboard
                  titulo={nome + " por mês"}
                  tipo="linha"
                  unidade="quantidade"
                  pontos={resultado.porMes.map(({ mes, quantidade }) => ({
                    chave: mes,
                    data: mes + "-01",
                    nome: mensal.format(new Date(mes + "-01T00:00:00Z")),
                    valor: String(quantidade),
                  }))}
                />
                {"porParceiro" in resultado && (
                  <GraficoDashboard
                    titulo="Total por parceiro"
                    pontos={resultado.porParceiro}
                    tipo="rosca"
                  />
                )}
              </div>
            </div>
          )}
        </EstadoConsulta>
      )}
    </div>
  );
}
