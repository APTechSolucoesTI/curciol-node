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
  Button,
} from "@curciol/ui";
import { ChevronDown, Inbox } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

const gradeGraficos = "grid min-w-0 gap-4 xl:grid-cols-2";
export const gradeAnalitica =
  "grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]";
const inteiro = new Intl.NumberFormat("pt-BR");
const zero = Money.of("0");

type Ponto = {
  chave?: string;
  nome: string;
  valor: string;
  data?: string;
  cor?: string | null;
};

export function corAgenda(cor: string | null | undefined) {
  return cor && /^#[\da-f]{6}$/i.test(cor) ? cor : undefined;
}

export function DestaqueDashboard({
  rotulo,
  valor,
  apoio,
}: {
  rotulo: string;
  valor: string;
  apoio?: ReactNode;
}) {
  return (
    <Card className="relative overflow-hidden bg-sidebar">
      <div
        className="absolute inset-y-0 left-0 w-1 bg-primary-action"
        aria-hidden="true"
      />
      <CardContent className="grid gap-4 px-5 py-5 sm:flex sm:items-center sm:justify-between sm:px-6">
        <dl className="min-w-0 space-y-1">
          <dt className="text-sm font-medium text-muted-foreground">
            {rotulo}
          </dt>
          <dd className="break-words text-3xl font-bold tracking-tight tabular-nums sm:text-4xl">
            {valor}
          </dd>
        </dl>
        {apoio && (
          <div className="flex min-w-0 flex-wrap gap-x-7 gap-y-3 border-t border-border pt-3 sm:border-t-0 sm:border-l sm:pl-6 sm:pt-0">
            {apoio}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function IndicadorApoio({
  rotulo,
  valor,
  atencao,
}: {
  rotulo: string;
  valor: string;
  atencao?: boolean;
}) {
  return (
    <dl>
      <dt className="text-xs text-muted-foreground">{rotulo}</dt>
      <dd
        className={`text-lg font-semibold tabular-nums ${atencao ? "text-destructive" : ""}`}
      >
        {valor}
      </dd>
    </dl>
  );
}

export function DashboardSemDados({
  periodo,
  acao,
}: {
  periodo: string;
  acao: () => void;
}) {
  return (
    <Card>
      <CardContent className="flex items-start gap-3">
        <Inbox
          aria-hidden="true"
          className="mt-1 size-5 shrink-0 text-muted-foreground"
        />
        <div className="grid gap-1">
          <h2 className="font-semibold">Nenhum dado no período</h2>
          <p className="text-sm text-muted-foreground">{periodo}</p>
          <Button
            variant="outline"
            size="sm"
            className="mt-2 w-fit"
            onClick={acao}
          >
            Ajustar filtros
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export function AlternanciaDashboard({
  rotulo,
  valor,
  opcoes,
  alterar,
}: {
  rotulo: string;
  valor: string;
  opcoes: { id: string; nome: string }[];
  alterar: (id: string) => void;
}) {
  return (
    <div
      role="group"
      aria-label={rotulo}
      className="inline-flex w-fit flex-wrap gap-1 rounded-md border border-border bg-muted p-1"
    >
      {opcoes.map(({ id, nome }) => (
        <Button
          key={id}
          type="button"
          variant={valor === id ? "outline" : "ghost"}
          size="sm"
          aria-pressed={valor === id}
          onClick={() => alterar(id)}
        >
          {nome}
        </Button>
      ))}
    </div>
  );
}

export function GraficoDashboard({
  titulo,
  pontos,
  tipo = "barras",
  unidade = "moeda",
  descricao,
  acao,
  limite,
}: {
  titulo: string;
  pontos: Ponto[];
  tipo?: "barras" | "linha";
  unidade?: "moeda" | "quantidade";
  descricao?: string;
  acao?: ReactNode;
  limite?: number;
}) {
  const id = useId();
  const [expandido, expandir] = useState(false);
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
  const eixo = amplitude.isZero()
    ? zero
    : zero.minus(minimo).div(amplitude).times("100");
  const percentual = (v: Money) =>
    amplitude.isZero() ? zero : v.minus(minimo).div(amplitude).times("100");
  const coordenadas =
    tipo === "linha"
      ? valores.map((v, i) => ({
          x: posicaoHorizontal(pontos, i),
          y: Money.of("104").minus(percentual(v).times("0.96")).toString(4),
        }))
      : [];
  const formatar = (p: Ponto, v: Money) =>
    unidade === "moeda" ? v.toFormatoBR() : inteiro.format(BigInt(p.valor));
  const rotuloEscala = (v: Money) =>
    unidade === "moeda"
      ? v.toFormatoBR()
      : inteiro.format(BigInt(v.toString(0)));
  const yZero = Money.of("104").minus(eixo.times("0.96")).toString(4);
  const linha = coordenadas.map(({ x, y }) => `${x},${y}`).join(" ");
  const detalhe = tipo === "linha";
  const visiveis = limite && !expandido ? pontos.slice(0, limite) : pontos;

  return (
    <Card aria-labelledby={id}>
      <CardHeader>
        <CardTitle id={id}>{titulo}</CardTitle>
        {descricao && (
          <p className="text-xs text-muted-foreground">{descricao}</p>
        )}
        {acao && <div className="mt-1">{acao}</div>}
      </CardHeader>
      <CardContent>
        {!pontos.length ? (
          <EmptyState title="Nenhum dado no período" />
        ) : (
          <div className="grid gap-3">
            {tipo === "linha" && (
              <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-1">
                <div
                  aria-hidden="true"
                  className="flex h-36 flex-col justify-between pb-2 pt-2 text-right text-[11px] leading-none text-muted-foreground tabular-nums sm:h-48"
                >
                  <span>{rotuloEscala(maximo)}</span>
                  {!amplitude.isZero() && <span>{rotuloEscala(minimo)}</span>}
                </div>
                <div className="min-w-0">
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 300 112"
                    className="h-36 w-full text-primary-action sm:h-48"
                    preserveAspectRatio="none"
                  >
                    <line
                      x1="8"
                      x2="292"
                      y1={yZero}
                      y2={yZero}
                      className="stroke-border"
                    />
                    {[30, 55, 80].map((y) => (
                      <line
                        key={y}
                        x1="8"
                        x2="292"
                        y1={y}
                        y2={y}
                        strokeDasharray="3 4"
                        className="stroke-border"
                      />
                    ))}
                    {coordenadas.length > 1 && (
                      <polygon
                        points={`${coordenadas[0].x},${yZero} ${linha} ${coordenadas.at(-1)!.x},${yZero}`}
                        fill="currentColor"
                        className="opacity-15"
                      />
                    )}
                    <polyline
                      points={linha}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      vectorEffect="non-scaling-stroke"
                    />
                    {coordenadas.length <= 24 &&
                      coordenadas.map(({ x, y }, i) => (
                        <circle
                          key={pontos[i].chave ?? pontos[i].nome}
                          cx={x}
                          cy={y}
                          r="2"
                          fill="currentColor"
                        />
                      ))}
                  </svg>
                  <div
                    aria-hidden="true"
                    className="flex justify-between gap-3 px-1 text-xs text-muted-foreground"
                  >
                    <span>{pontos[0].nome}</span>
                    {pontos.length > 1 && <span>{pontos.at(-1)?.nome}</span>}
                  </div>
                </div>
              </div>
            )}
            <div>
              {detalhe && (
                <Button
                  variant="ghost"
                  size="sm"
                  type="button"
                  aria-expanded={expandido}
                  aria-controls={expandido ? id + "-dados" : undefined}
                  onClick={() => expandir(!expandido)}
                >
                  {expandido ? "Ocultar dados" : "Ver dados"}{" "}
                  <ChevronDown aria-hidden="true" size={16} />
                </Button>
              )}
              {(!detalhe || expandido) && (
                <dl
                  id={id + "-dados"}
                  className="max-h-72 min-w-0 overflow-y-auto divide-y divide-border"
                  tabIndex={0}
                  aria-label={`Dados de ${titulo}`}
                >
                  {visiveis.map((p, i) => {
                    const valor = valores[i];
                    const posicao = percentual(valor);
                    const negativo = valor.compare(zero) < 0;
                    return (
                      <div
                        key={p.chave ?? p.nome}
                        className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-1 py-2 text-sm"
                      >
                        <dt className="wrap-anywhere">
                          {corAgenda(p.cor) && (
                            <span
                              aria-hidden="true"
                              className="mr-2 inline-block size-2 rounded-full border border-border"
                              style={{ backgroundColor: corAgenda(p.cor) }}
                            />
                          )}
                          {p.nome}
                        </dt>
                        <dd className="text-right font-medium tabular-nums">
                          {formatar(p, valor)}
                        </dd>
                        {tipo !== "linha" && (
                          <dd
                            aria-hidden="true"
                            className="relative col-span-2 h-2 rounded-sm bg-muted"
                          >
                            <span
                              className={`absolute h-full rounded-sm ${negativo ? "bg-destructive" : "bg-primary-action"}`}
                              style={{
                                backgroundColor: corAgenda(p.cor),
                                left: `${(negativo ? posicao : eixo).toString(4)}%`,
                                width: `${(negativo ? eixo.minus(posicao) : posicao.minus(eixo)).toString(4)}%`,
                              }}
                            />
                            {minimo.compare(zero) < 0 &&
                              maximo.compare(zero) > 0 && (
                                <span
                                  className="absolute -top-0.5 h-3 w-px bg-muted-foreground"
                                  style={{ left: eixo.toString(4) + "%" }}
                                />
                              )}
                          </dd>
                        )}
                      </div>
                    );
                  })}
                </dl>
              )}
              {!detalhe && limite && pontos.length > limite && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-expanded={expandido}
                  onClick={() => expandir(!expandido)}
                >
                  {expandido
                    ? "Mostrar resumo"
                    : `Ver todas (${pontos.length})`}
                </Button>
              )}
            </div>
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
  opcoes: { id: string; nome: string; cor?: string | null }[];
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
              {corAgenda(opcao.cor) && (
                <span
                  aria-hidden="true"
                  className="mr-2 inline-block size-2.5 rounded-full border border-border"
                  style={{ backgroundColor: corAgenda(opcao.cor) }}
                />
              )}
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
