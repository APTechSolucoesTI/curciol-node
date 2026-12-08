"use client";

import { Money } from "@curciol/shared/money";
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  EmptyState,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
} from "@curciol/ui";
import { useId } from "react";

export const gradeGraficos = "grid min-w-0 gap-4 xl:grid-cols-2";
const cores = [
  "var(--primary-action)",
  "var(--brand-medium)",
  "var(--success)",
  "var(--warning)",
  "var(--info)",
];
const inteiro = new Intl.NumberFormat("pt-BR");
const zero = Money.of("0");

type Ponto = { chave?: string; nome: string; valor: string; data?: string };

export function GraficoDashboard({
  titulo,
  pontos,
  tipo = "barras",
  unidade = "moeda",
  descricao,
}: {
  titulo: string;
  pontos: Ponto[];
  tipo?: "barras" | "rosca" | "linha";
  unidade?: "moeda" | "quantidade";
  descricao?: string;
}) {
  const id = useId();
  const valores = pontos.map(({ valor }) => Money.of(valor));
  const minimo = valores.reduce(
    (menor, v) => (v.compare(menor) < 0 ? v : menor),
    zero,
  );
  const maximo = valores.reduce(
    (maior, v) => (v.compare(maior) > 0 ? v : maior),
    zero,
  );
  const amplitude = maximo.minus(minimo);
  const total = valores.reduce((soma, v) => soma.plus(v), zero);
  const rosca = tipo === "rosca" && minimo.isZero() && !total.isZero();
  const eixo = amplitude.isZero()
    ? zero
    : zero.minus(minimo).div(amplitude).times("100");
  const percentual = (v: Money) =>
    amplitude.isZero() ? zero : v.minus(minimo).div(amplitude).times("100");
  let acumulado = zero;
  const fatias = rosca
    ? valores.map((v, i) => {
        const inicio = acumulado;
        acumulado = acumulado.plus(v);
        return `${cores[i % cores.length]} ${inicio.div(total).times("100").toString(5)}% ${acumulado.div(total).times("100").toString(5)}%`;
      })
    : [];
  const coordenadas =
    tipo === "linha"
      ? valores.map((v, i) => ({
          x: posicaoHorizontal(pontos, i),
          y: Money.of("104").minus(percentual(v).times("0.96")).toString(4),
        }))
      : [];
  const formatar = (p: Ponto, v: Money) =>
    unidade === "moeda" ? v.toFormatoBR() : inteiro.format(BigInt(p.valor));

  return (
    <Card aria-labelledby={id}>
      <CardHeader>
        <CardTitle id={id}>{titulo}</CardTitle>
        {descricao && (
          <p className="text-xs text-muted-foreground">{descricao}</p>
        )}
      </CardHeader>
      <CardContent>
        {!pontos.length ? (
          <EmptyState title="Nenhum dado no período" />
        ) : (
          <div
            className={
              rosca
                ? "grid items-start gap-4 sm:grid-cols-[8rem_minmax(0,1fr)]"
                : "grid gap-3"
            }
          >
            {rosca && (
              <div
                aria-hidden="true"
                className="relative mx-auto size-32 rounded-full"
                style={{ background: `conic-gradient(${fatias.join(",")})` }}
              >
                <div className="absolute inset-8 rounded-full bg-card" />
              </div>
            )}
            {tipo === "linha" && (
              <svg
                aria-hidden="true"
                viewBox="0 0 300 112"
                className="h-32 w-full text-primary-action"
                preserveAspectRatio="none"
              >
                <line
                  x1="8"
                  x2="292"
                  y1={Money.of("104").minus(eixo.times("0.96")).toString(4)}
                  y2={Money.of("104").minus(eixo.times("0.96")).toString(4)}
                  className="stroke-border"
                />
                <polyline
                  points={coordenadas.map(({ x, y }) => `${x},${y}`).join(" ")}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  vectorEffect="non-scaling-stroke"
                />
                {coordenadas.map(({ x, y }, i) => (
                  <circle
                    key={pontos[i].chave ?? pontos[i].nome}
                    cx={x}
                    cy={y}
                    r="2"
                    fill="currentColor"
                  />
                ))}
              </svg>
            )}
            <dl
              className="max-h-72 min-w-0 overflow-y-auto divide-y divide-border"
              tabIndex={0}
              aria-label={`Dados de ${titulo}`}
            >
              {pontos.map((p, i) => {
                const valor = valores[i];
                const posicao = percentual(valor);
                const negativo = valor.compare(zero) < 0;
                return (
                  <div
                    key={p.chave ?? p.nome}
                    className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-1 py-2 text-sm"
                  >
                    <dt className="wrap-anywhere">
                      {rosca && (
                        <span
                          aria-hidden="true"
                          className="mr-2 inline-block size-2 rounded-full"
                          style={{ backgroundColor: cores[i % cores.length] }}
                        />
                      )}
                      {p.nome}
                    </dt>
                    <dd className="text-right font-medium tabular-nums">
                      {formatar(p, valor)}
                      {rosca && (
                        <span className="block text-xs text-muted-foreground">
                          {valor
                            .div(total)
                            .times("100")
                            .toString()
                            .replace(".", ",")}
                          %
                        </span>
                      )}
                    </dd>
                    {!rosca && tipo !== "linha" && (
                      <dd
                        aria-hidden="true"
                        className="relative col-span-2 h-2 rounded-sm bg-muted"
                      >
                        <span
                          className={`absolute h-full rounded-sm ${negativo ? "bg-destructive" : "bg-primary-action"}`}
                          style={{
                            left: `${(negativo ? posicao : eixo).toString(4)}%`,
                            width: `${(negativo ? eixo.minus(posicao) : posicao.minus(eixo)).toString(4)}%`,
                          }}
                        />
                      </dd>
                    )}
                  </div>
                );
              })}
            </dl>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function posicaoHorizontal(pontos: Ponto[], indice: number) {
  if (pontos.length === 1) return 150;
  const inicio = Date.parse(pontos[0].data ?? "");
  const fim = Date.parse(pontos[pontos.length - 1].data ?? "");
  const atual = Date.parse(pontos[indice].data ?? "");
  const proporcao =
    fim > inicio && Number.isFinite(atual)
      ? (atual - inicio) / (fim - inicio)
      : indice / (pontos.length - 1);
  return 8 + 284 * proporcao;
}

export function SeletorDashboard({
  rotulo,
  valor,
  alterar,
  opcoes,
  desabilitado,
}: {
  rotulo: string;
  valor: string;
  alterar: (valor: string) => void;
  opcoes: { id: string; nome: string }[];
  desabilitado?: boolean;
}) {
  const id = useId();
  return (
    <div className="grid min-w-0 gap-1">
      <Label htmlFor={id}>{rotulo}</Label>
      <Select value={valor} onValueChange={alterar} disabled={desabilitado}>
        <SelectTrigger id={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {opcoes.map((opcao) => (
            <SelectItem key={opcao.id} value={opcao.id}>
              {opcao.nome}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function CargaDashboard() {
  return (
    <div role="status" aria-label="Carregando dashboard" className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
      </div>
      <div className={gradeGraficos}>
        <Skeleton className="h-48" />
        <Skeleton className="h-48" />
      </div>
    </div>
  );
}
