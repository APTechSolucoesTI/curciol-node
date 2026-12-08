"use client";

import type { consultarDashboardAgenda } from "@curciol/core/dashboards/agendamento";
import type { consultarDashboardAtendimento } from "@curciol/core/dashboards/atendimento";
import { formatarBR } from "@curciol/shared/datas";
import { Money } from "@curciol/shared/money";
import {
  Badge,
  Button,
  Card,
  CardContent,
  Input,
  Label,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@curciol/ui";
import { SlidersHorizontal } from "lucide-react";
import { useId, useState } from "react";
import {
  CargaDashboard,
  DashboardSemDados,
  DestaqueDashboard,
  GraficoDashboard,
  IndicadorApoio,
  SeletorDashboard,
  gradeAnalitica,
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
const opcoesMes = Array.from({ length: 12 }, (_, i) => ({
  id: String(i + 1).padStart(2, "0"),
  nome: meses.format(new Date(Date.UTC(2000, i, 1))),
}));

export function DashboardTarefas({
  painel,
  hoje,
}: {
  painel: "agendamento" | "atendimento";
  hoje: string;
}) {
  const [anoInicial, mesInicial] = hoje.split("-");
  const padrao = {
    ano: anoInicial,
    mes: mesInicial,
    agendaId: "",
    periodo: "",
  };
  const [filtros, filtrar] = useState(padrao);
  const [aplicados, aplicar] = useState(padrao);
  const [aberto, abrir] = useState(false);
  const [versao, atualizar] = usarVersao();
  const id = useId();
  const rota = apiTarefas + "dashboard/" + painel;
  const dados = usarDados<Painel>(
    rota +
      "?" +
      parametrosTarefas(
        aplicados.periodo === "todos"
          ? { periodo: "todos", agendaId: aplicados.agendaId }
          : {
              mes: aplicados.mes,
              ano: aplicados.ano,
              agendaId: aplicados.agendaId,
            },
      ),
    versao,
  );
  const agendas = usarDados<(Opcao & { cor?: string | null })[]>(
    rota + "/agendas",
    versao,
  );
  const agenda = painel === "agendamento";
  const nome = agenda ? "Agendamentos" : "Atendimentos";
  const recorte =
    aplicados.periodo === "todos"
      ? "Todo o período"
      : aplicados.mes
        ? (opcoesMes.find(({ id }) => id === aplicados.mes)?.nome ??
            aplicados.mes) +
          " de " +
          aplicados.ano
        : aplicados.ano;
  const nomeAgenda = agendas.dados?.find(
    ({ id }) => id === aplicados.agendaId,
  )?.nome;

  return (
    <div className="grid gap-4">
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div
            className="flex flex-wrap items-center gap-2 text-sm"
            role="status"
            aria-label="Período aplicado"
          >
            <Badge variant="active">{recorte}</Badge>
            <span className="text-muted-foreground">
              {nomeAgenda ??
                (aplicados.agendaId
                  ? "Agenda selecionada"
                  : "Todas as agendas")}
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
                  aplicar(filtros);
                  atualizar();
                  abrir(false);
                }}
              >
                <SeletorDashboard
                  rotulo="Período"
                  valor={filtros.periodo || "recorte"}
                  alterar={(periodo) =>
                    filtrar({
                      ...filtros,
                      periodo: periodo === "todos" ? "todos" : "",
                    })
                  }
                  opcoes={[
                    { id: "recorte", nome: "Mês ou ano" },
                    { id: "todos", nome: "Todo o período" },
                  ]}
                />
                {filtros.periodo !== "todos" && (
                  <div className="grid grid-cols-2 gap-2">
                    <SeletorDashboard
                      rotulo="Mês"
                      valor={filtros.mes || "todos"}
                      alterar={(mes) =>
                        filtrar({ ...filtros, mes: mes === "todos" ? "" : mes })
                      }
                      opcoes={[{ id: "todos", nome: "Todos" }, ...opcoesMes]}
                    />
                    <div className="grid gap-1">
                      <Label htmlFor={id}>Ano</Label>
                      <Input
                        id={id}
                        inputMode="numeric"
                        pattern="(?!0000)[0-9]{4}"
                        value={filtros.ano}
                        required
                        onChange={(e) =>
                          filtrar({ ...filtros, ano: e.target.value })
                        }
                      />
                    </div>
                  </div>
                )}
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
                {Boolean(agendas.erro) && (
                  <p role="alert" className="text-sm text-destructive">
                    Não foi possível listar as agendas.
                  </p>
                )}
                <Button type="submit" disabled={dados.carregando}>
                  Buscar
                </Button>
              </form>
            </PopoverContent>
          </Popover>
        </CardContent>
      </Card>
      {dados.carregando && !dados.dados ? (
        <CargaDashboard />
      ) : (
        <EstadoConsulta consulta={dados} carregar={atualizar}>
          {(resultado) => {
            const diaria = Boolean(resultado.filtro.mes);
            const volume = diaria
              ? resultado.porDia.map(({ dia, quantidade }) => ({
                  chave: dia,
                  data: dia,
                  nome: formatarBR(dia),
                  valor: String(quantidade),
                }))
              : resultado.porMes.map(({ mes, quantidade }) => ({
                  chave: mes,
                  data: mes + "-01",
                  nome: mensal.format(new Date(mes + "-01T00:00:00Z")),
                  valor: String(quantidade),
                }));
            const ranking = [...resultado.porAgenda]
              .sort((a, b) => Money.of(b.valor).compare(a.valor))
              .map((item) => ({ ...item, chave: item.id }));
            const evolucao = (
              <GraficoDashboard
                titulo={nome + (diaria ? " por dia" : " por mês")}
                tipo="linha"
                unidade="quantidade"
                pontos={volume}
                descricao="Quantidade de registros no período"
              />
            );
            const procedimentos = (
              <GraficoDashboard
                titulo="Valor por procedimento"
                pontos={resultado.porProcedimento}
                limite={5}
              />
            );
            const porAgenda = (
              <GraficoDashboard
                titulo="Valor por agenda"
                pontos={ranking}
                limite={5}
                descricao="Valor bruto no período selecionado"
              />
            );
            return (
              <div className="grid gap-4">
                {dados.carregando && (
                  <p role="status" className="text-xs text-muted-foreground">
                    Atualizando dashboard…
                  </p>
                )}
                <DestaqueDashboard
                  rotulo={nome + " no período"}
                  valor={numero.format(resultado.quantidade)}
                  apoio={
                    <IndicadorApoio
                      rotulo={
                        agenda
                          ? "Valor bruto agendado"
                          : "Valor bruto dos atendimentos"
                      }
                      valor={Money.of(resultado.totalBruto).toFormatoBR()}
                    />
                  }
                />
                {resultado.quantidade === 0 ? (
                  <DashboardSemDados
                    periodo={recorte}
                    acao={() => abrir(true)}
                  />
                ) : (
                  <>
                    <div className={gradeAnalitica}>
                      {agenda ? evolucao : procedimentos}
                      {agenda ? porAgenda : evolucao}
                    </div>
                    {agenda && "porParceiro" in resultado ? (
                      <Tabs defaultValue="procedimentos" className="grid gap-2">
                        <TabsList aria-label="Composição do valor agendado">
                          <TabsTrigger value="procedimentos">
                            Procedimentos
                          </TabsTrigger>
                          <TabsTrigger value="parceiros">Parceiros</TabsTrigger>
                        </TabsList>
                        <TabsContent value="procedimentos">
                          {procedimentos}
                        </TabsContent>
                        <TabsContent value="parceiros">
                          <GraficoDashboard
                            titulo="Valor por parceiro"
                            pontos={resultado.porParceiro}
                            limite={5}
                          />
                        </TabsContent>
                      </Tabs>
                    ) : (
                      porAgenda
                    )}
                  </>
                )}
              </div>
            );
          }}
        </EstadoConsulta>
      )}
    </div>
  );
}
