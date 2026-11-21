"use client";

import { hojeSP } from "@curciol/shared/datas";
import { Money } from "@curciol/shared/money";
import { type RecursoFinanceiro } from "@curciol/shared/financeiro";
import {
  Button,
  EmptyState,
  Input,
  Label,
  PageContainer,
  PageHeader,
  StatCard,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@curciol/ui";
import { useState } from "react";
import { moeda, type Acoes } from "./contas";
import {
  EstadoFinanceiro,
  classesSelect,
  useFinanceiro,
  type OpcoesFinanceiras,
  type Registro,
} from "./formularios";
import { ConfiguracaoFinanceiro } from "./operacoes";

type Fluxo = {
  saldoCaixas: string;
  saldoInicial: string;
  saldoFinal: string;
  atrasados: { entradaValor: string; saidaValor: string; saldo: string };
  linhas: {
    id: string | null;
    dia: string | null;
    tipo: string;
    historico: string | null;
    referencia: string | null;
    entradaValor: string;
    saidaValor: string;
    saldo: string;
  }[];
};
type Indicadores = {
  saldo?: string;
  saldoNaoCompensado?: string;
  vencidas?: string;
  aVencer?: string;
  total?: string;
  compensado?: string;
  pendente?: string;
  porCategoria?: { id: string | null; nome: string; valor: string }[];
  porMes?: { mes: string; valor: string }[];
  porTipo?: { tipo: string; saldo: string; saldoNaoCompensado: string }[];
};

function mostrarData(dia: string) {
  return dia.split("-").reverse().join("/");
}

function VisualFluxo({
  dados,
  analitico,
}: {
  dados: Fluxo;
  analitico: boolean;
}) {
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard
          label="Saldo atual das contas-caixa"
          value={moeda(dados.saldoCaixas)}
        />
        <StatCard
          label="Saldo de abertura da projeção"
          value={moeda(dados.saldoInicial)}
        />
        <StatCard label="Saldo projetado" value={moeda(dados.saldoFinal)} />
      </div>
      <div className="overflow-x-auto rounded-lg border border-border">
        <Table
          aria-label={
            analitico ? "Fluxo de caixa analítico" : "Fluxo de caixa sintético"
          }
        >
          <TableHeader>
            <TableRow>
              <TableHead>Data</TableHead>
              {analitico && <TableHead>Referência</TableHead>}
              <TableHead>Histórico</TableHead>
              <TableHead className="text-right">Entrada</TableHead>
              <TableHead className="text-right">Saída</TableHead>
              <TableHead className="text-right">Saldo</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {dados.linhas.map((p, i) => (
              <TableRow key={p.tipo + (p.id ?? p.dia ?? i)}>
                <TableCell>{p.dia ? mostrarData(p.dia) : "—"}</TableCell>
                {analitico && <TableCell>{p.referencia ?? "—"}</TableCell>}
                <TableCell className={!p.dia ? "font-semibold" : undefined}>
                  {p.historico ?? "—"}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {moeda(p.entradaValor)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {moeda(p.saidaValor)}
                </TableCell>
                <TableCell className="text-right font-semibold tabular-nums">
                  {moeda(p.saldo)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {dados.linhas.length <= 1 && (
        <EmptyState title="Nenhuma previsão futura no período" />
      )}
    </div>
  );
}

function GrupoIndicador({
  titulo,
  linhas,
}: {
  titulo: string;
  linhas: { chave: string; rotulo: string; valor: string }[];
}) {
  const maior = linhas.reduce((total, linha) => {
    const valor = Money.of(linha.valor);
    return valor.compare(total) > 0 ? valor : total;
  }, Money.of("0"));
  return (
    <section className="rounded-lg border border-border p-4">
      <h2 className="mb-2 text-lg font-semibold">{titulo}</h2>
      {!linhas.length ? (
        <EmptyState title="Nenhum valor no período" />
      ) : (
        <dl className="divide-y">
          {linhas.map((l) => (
            <div
              key={l.chave}
              className="grid grid-cols-[1fr_auto] items-center gap-x-2 gap-y-1 py-2 text-sm"
            >
              <dt>{l.rotulo}</dt>
              <dd className="text-right font-medium tabular-nums">
                {moeda(l.valor)}
              </dd>
              <dd
                aria-hidden="true"
                className="col-span-2 mt-1 h-1.5 overflow-hidden rounded-full bg-muted"
              >
                <div
                  className="h-full rounded-full bg-primary-action"
                  style={{
                    width: maior.isZero()
                      ? "0%"
                      : Money.of(l.valor).div(maior).times("100").toString() +
                        "%",
                  }}
                />
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

function VisualDashboard({
  recurso,
  dados,
}: {
  recurso: RecursoFinanceiro;
  dados: Indicadores;
}) {
  const caixa = recurso === "dashboard-contas-caixa";
  const abertas =
    recurso === "dashboard-contas-a-receber" ||
    recurso === "dashboard-contas-a-pagar";
  const cards = caixa
    ? [
        ["Saldo compensado", dados.saldo],
        ["Saldo pendente", dados.saldoNaoCompensado],
      ]
    : abertas
      ? [
          ["Vencidas", dados.vencidas],
          ["A vencer", dados.aVencer],
          ["Total", dados.total],
        ]
      : [
          ["Compensado", dados.compensado],
          ["Pendente", dados.pendente],
          ["Total", dados.total],
        ];
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        {cards.map(([label, valor]) => (
          <StatCard key={label} label={label ?? ""} value={moeda(valor)} />
        ))}
      </div>
      {caixa ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {dados.porTipo?.map((t) => (
            <section key={t.tipo} className="space-y-3 rounded-lg border p-4">
              <h2 className="text-lg font-semibold">
                {t.tipo === "banco" ? "Banco" : "Dinheiro"}
              </h2>
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <dt>Saldo compensado</dt>
                  <dd>{moeda(t.saldo)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>Saldo pendente</dt>
                  <dd>{moeda(t.saldoNaoCompensado)}</dd>
                </div>
              </dl>
            </section>
          ))}
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <GrupoIndicador
            titulo="Por categoria"
            linhas={(dados.porCategoria ?? []).map((g) => ({
              chave: g.id ?? g.nome,
              rotulo: g.nome,
              valor: g.valor,
            }))}
          />
          <GrupoIndicador
            titulo="Movimentação por mês"
            linhas={(dados.porMes ?? []).map((g) => ({
              chave: g.mes,
              rotulo: g.mes.split("-").reverse().join("/"),
              valor: g.valor,
            }))}
          />
        </div>
      )}
    </div>
  );
}

export function VisaoFinanceira({
  recurso,
  titulo,
}: {
  recurso: RecursoFinanceiro;
  titulo: string;
}) {
  const hoje = hojeSP();
  const [periodo, setPeriodo] = useState({
    inicio: hoje.slice(0, 8) + "01",
    fim: hoje.slice(0, 4) + "-12-31",
  });
  const [modo, setModo] = useState<"sintetico" | "analitico">("sintetico");
  const [porData, setPorData] = useState("lancamento");
  const caixa = recurso === "dashboard-contas-caixa";
  const fluxo = recurso === "fluxo-de-caixa";
  const baixadas =
    recurso === "dashboard-contas-pagas" ||
    recurso === "dashboard-contas-recebidas";
  const query = new URLSearchParams({
    ...periodo,
    ...(fluxo ? { modo } : {}),
    ...(baixadas ? { porData } : {}),
  });
  const resultado = useFinanceiro<Fluxo | Indicadores>(
    "/api/financeiro/" + recurso + (caixa ? "" : "?" + query.toString()),
  );
  return (
    <PageContainer>
      <PageHeader title={titulo} />
      {!caixa && (
        <div className="flex flex-wrap items-end gap-3">
          <Label className="grid gap-1">
            Data inicial
            <Input
              type="date"
              value={periodo.inicio}
              onChange={(e) => {
                if (e.target.value)
                  setPeriodo({ ...periodo, inicio: e.target.value });
              }}
            />
          </Label>
          <Label className="grid gap-1">
            Data final
            <Input
              type="date"
              value={periodo.fim}
              onChange={(e) => {
                if (e.target.value)
                  setPeriodo({ ...periodo, fim: e.target.value });
              }}
            />
          </Label>
          {baixadas && (
            <Label className="grid gap-1">
              Tipo de data
              <select
                className={classesSelect}
                value={porData}
                onChange={(e) => setPorData(e.target.value)}
              >
                <option value="lancamento">Lançamento</option>
                <option value="compensacao">Compensação</option>
              </select>
            </Label>
          )}
          {fluxo && (
            <div aria-label="Modo de visualização" className="flex gap-2">
              <Button
                aria-pressed={modo === "sintetico"}
                variant={modo === "sintetico" ? "default" : "outline"}
                onClick={() => setModo("sintetico")}
              >
                Sintético
              </Button>
              <Button
                aria-pressed={modo === "analitico"}
                variant={modo === "analitico" ? "default" : "outline"}
                onClick={() => setModo("analitico")}
              >
                Analítico
              </Button>
            </div>
          )}
        </div>
      )}
      <EstadoFinanceiro
        erro={resultado.erro}
        carregar={resultado.carregando && !resultado.dados}
        tentar={resultado.tentarNovamente}
      >
        {resultado.dados &&
          ("linhas" in resultado.dados ? (
            <VisualFluxo
              dados={resultado.dados}
              analitico={modo === "analitico"}
            />
          ) : (
            <VisualDashboard recurso={recurso} dados={resultado.dados} />
          ))}
      </EstadoFinanceiro>
    </PageContainer>
  );
}

export function PaginaConfiguracaoFinanceira({ titulo }: { titulo: string }) {
  const url = "/api/financeiro/configuracao";
  const [versao, setVersao] = useState(0);
  const dados = useFinanceiro<Registro & { acoes: Acoes }>(url, versao);
  const opcoes = useFinanceiro<OpcoesFinanceiras>(url + "/opcoes");
  return (
    <PageContainer>
      <PageHeader title={titulo} />
      {versao > 0 && (
        <p role="status" className="text-sm text-muted-foreground">
          Configuração atualizada.
        </p>
      )}
      <EstadoFinanceiro
        erro={dados.erro ?? opcoes.erro}
        carregar={
          (!dados.dados || !opcoes.dados) && !dados.erro && !opcoes.erro
        }
        tentar={() => {
          dados.tentarNovamente();
          opcoes.tentarNovamente();
        }}
      >
        {dados.dados && opcoes.dados && (
          <section className="max-w-2xl rounded-lg border bg-card p-4">
            <ConfiguracaoFinanceiro
              key={versao}
              dados={dados.dados}
              acoes={dados.dados.acoes}
              opcoes={opcoes.dados}
              url={url}
              aoSalvar={() => setVersao((n) => n + 1)}
            />
          </section>
        )}
      </EstadoFinanceiro>
    </PageContainer>
  );
}
