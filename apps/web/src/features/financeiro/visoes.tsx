"use client";

import { hojeSP } from "@curciol/shared/datas";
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
  useFinanceiro,
  type OpcoesFinanceiras,
  type Registro,
} from "./formularios";
import { DashboardFinanceiro } from "./dashboard";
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

export function VisaoFinanceira({
  recurso,
  titulo,
}: {
  recurso: RecursoFinanceiro;
  titulo: string;
}) {
  return recurso === "fluxo-de-caixa" ? (
    <PaginaFluxo titulo={titulo} />
  ) : (
    <DashboardFinanceiro key={recurso} recurso={recurso} titulo={titulo} />
  );
}

function PaginaFluxo({ titulo }: { titulo: string }) {
  const hoje = hojeSP();
  const [periodo, setPeriodo] = useState({
    inicio: hoje.slice(0, 8) + "01",
    fim: hoje.slice(0, 4) + "-12-31",
  });
  const [modo, setModo] = useState<"sintetico" | "analitico">("sintetico");
  const query = new URLSearchParams({ ...periodo, modo });
  const resultado = useFinanceiro<Fluxo>(
    "/api/financeiro/fluxo-de-caixa?" + query.toString(),
  );
  return (
    <PageContainer>
      <PageHeader title={titulo} />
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
      </div>
      <EstadoFinanceiro
        erro={resultado.erro}
        carregar={resultado.carregando && !resultado.dados}
        tentar={resultado.tentarNovamente}
      >
        {resultado.dados && (
          <VisualFluxo
            dados={resultado.dados}
            analitico={modo === "analitico"}
          />
        )}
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
