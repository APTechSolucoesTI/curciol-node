"use client";

import {
  Button,
  Badge,
  ConfigurableTable,
  EmptyState,
  NoPermissionState,
  PageContainer,
  PageHeader,
  type ColunaDef,
} from "@curciol/ui";
import { Download, ExternalLink } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ErroApi } from "../../lib/api-cliente";
import { dataVisivel } from "../processos/comum";
import {
  apiLevantamentos,
  CampoLev,
  dinheiro,
  SeletorLev,
  usarLevantamentos,
  usarListaLevantamentos,
  type Opcao,
} from "./comum";

type Repasse = {
  id: string;
  pessoaId: string;
  pessoaNome: string;
  origem: string;
  recebimento: string;
  vencimento: string | null;
  pagamento: string | null;
  compensado: boolean | null;
  valor: string;
  contaReceberId: string;
  contaPagarId: string;
};
const situacoes = [
  { id: "a_pagar", nome: "A pagar" },
  { id: "pago", nome: "Pago" },
];
const periodos = [
  { id: "recebimento", nome: "Recebimento" },
  { id: "vencimento", nome: "Vencimento" },
  { id: "pagamento", nome: "Pagamento" },
];

function FiltroRepasse({
  tipo,
  rotulo,
  valor,
  filtrar,
}: {
  tipo: "pessoas" | "processos" | "contratos";
  rotulo: string;
  valor: string;
  filtrar: (valor: string) => void;
}) {
  const [busca, mudarBusca] = useState("");
  const [termo, mudarTermo] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => mudarTermo(busca.trim()), 350);
    return () => clearTimeout(timer);
  }, [busca]);
  const consulta = usarLevantamentos<Opcao[]>(
    "repasses/opcoes/" + tipo + "?q=" + encodeURIComponent(termo),
  );
  const opcoes = consulta.dados ?? [];
  const selecionada =
    valor && !opcoes.some((opcao) => opcao.id === valor)
      ? [{ id: valor, nome: "#" + valor }, ...opcoes]
      : opcoes;
  return (
    <div className="grid min-w-0 gap-2">
      <CampoLev
        rotulo={"Buscar " + rotulo.toLocaleLowerCase("pt-BR")}
        type="search"
        value={busca}
        onChange={(evento) => mudarBusca(evento.target.value)}
      />
      <SeletorLev
        rotulo={rotulo}
        opcoes={selecionada}
        value={valor}
        onChange={(evento) => filtrar(evento.target.value)}
      />
      {consulta.erro ? (
        <p role="status" className="text-xs text-destructive">
          Não foi possível carregar as opções.
        </p>
      ) : null}
    </div>
  );
}

export function RepassesLevantamento({ exportar }: { exportar: boolean }) {
  const [busca, mudarBusca] = useState("");
  const [filtros, mudarFiltros] = useState<Record<string, string>>({});
  const [filtrosAbertos, mudarFiltrosAbertos] = useState(false);
  const [versao, mudarVersao] = useState(0);
  const lista = usarListaLevantamentos<Repasse>(
    "repasses",
    filtros,
    busca,
    versao,
  );
  const dados = lista.consulta.dados;
  const atualizar = () => mudarVersao((n) => n + 1);
  const filtrar = (campo: string, valor: string) =>
    mudarFiltros((v) => ({ ...v, [campo]: valor }));
  const ativos =
    Object.values(filtros).filter(Boolean).length + (busca.trim() ? 1 : 0);
  const url = (formato: string) =>
    apiLevantamentos +
    "repasses/relatorio/" +
    formato +
    "?" +
    lista.parametros.toString();
  const colunas: ColunaDef<Repasse>[] = [
    {
      id: "acoes",
      header: "Ações",
      enableSorting: false,
      cell: ({ row }) => (
        <Button asChild size="icon" variant="ghost">
          <Link
            href={
              "/financeiro/contas-a-pagar?contaId=" + row.original.contaPagarId
            }
            aria-label={"Abrir conta de repasse de " + row.original.pessoaNome}
          >
            <ExternalLink />
          </Link>
        </Button>
      ),
    },
    {
      id: "pessoaNome",
      accessorKey: "pessoaNome",
      header: "Colaborador",
      identificadora: true,
    },
    {
      id: "origem",
      accessorKey: "origem",
      header: "Origem",
      enableSorting: false,
      cell: ({ row }) => (
        <Link
          className="underline-offset-4 hover:underline"
          href={
            "/financeiro/contas-a-receber?contaId=" +
            row.original.contaReceberId
          }
        >
          {row.original.origem}
        </Link>
      ),
    },
    {
      id: "recebimento",
      accessorKey: "recebimento",
      header: "Recebido em",
      cell: ({ row }) => dataVisivel(row.original.recebimento),
    },
    {
      id: "vencimento",
      accessorKey: "vencimento",
      header: "Vencimento",
      cell: ({ row }) => dataVisivel(row.original.vencimento),
    },
    {
      id: "valor",
      accessorKey: "valor",
      header: "Valor",
      numerica: true,
      cell: ({ row }) => dinheiro(row.original.valor),
    },
    {
      id: "pagamento",
      accessorKey: "pagamento",
      header: "Situação",
      cell: ({ row }) => (
        <Badge variant={row.original.pagamento ? "success" : "warning"}>
          {row.original.pagamento
            ? "Pago em " +
              dataVisivel(row.original.pagamento) +
              (row.original.compensado ? " · compensado" : "")
            : "A pagar"}
        </Badge>
      ),
    },
  ];
  const semPermissao =
    lista.consulta.erro instanceof ErroApi &&
    [401, 403].includes(lista.consulta.erro.status);
  const resumo = dados?.resumo;
  return (
    <PageContainer>
      <PageHeader
        title="Repasses a colaboradores"
        actions={
          exportar && (
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline">
                <a href={url("pdf")}>
                  <Download /> Relatório PDF
                </a>
              </Button>
              <Button asChild variant="outline">
                <a href={url("xlsx")}>
                  <Download /> Relatório Excel
                </a>
              </Button>
            </div>
          )
        }
      />
      {semPermissao ? (
        <NoPermissionState />
      ) : (
        <>
          {resumo && (
            <dl className="grid gap-2 sm:grid-cols-3">
              {[
                ["A pagar", dinheiro(resumo.aPagar)],
                ["Pago", dinheiro(resumo.pago)],
                ["Repasses", dados?.total.toString()],
              ].map(([nome, valor]) => (
                <div
                  key={nome}
                  className="rounded-lg border border-border bg-card p-3"
                >
                  <dt className="text-sm text-muted-foreground">{nome}</dt>
                  <dd className="text-lg font-semibold tabular-nums">
                    {valor}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          <ConfigurableTable
            listKey="repasses-colaboradores"
            columns={colunas}
            data={dados ?? { itens: [], total: 0, ...lista.query }}
            onChange={lista.mudar}
            loading={lista.consulta.carregando}
            error={lista.consulta.erro}
            onRetry={atualizar}
            empty={
              <EmptyState
                title={
                  ativos
                    ? "Nenhum repasse para os filtros"
                    : "Nenhum repasse registrado"
                }
              />
            }
            toolbar={
              <div className="grid gap-2">
                <div className="flex flex-wrap items-end gap-2">
                  <CampoLev
                    rotulo="Buscar repasse"
                    type="search"
                    value={busca}
                    onChange={(e) => mudarBusca(e.target.value)}
                    placeholder="Buscar colaborador ou origem"
                  />
                  <SeletorLev
                    rotulo="Situação"
                    opcoes={situacoes}
                    value={filtros.situacao ?? ""}
                    onChange={(e) => filtrar("situacao", e.target.value)}
                  />
                  <Button variant="outline" onClick={atualizar}>
                    Atualizar
                  </Button>
                  {ativos > 0 && (
                    <Button
                      variant="ghost"
                      onClick={() => {
                        mudarBusca("");
                        mudarFiltros({});
                      }}
                    >
                      Limpar filtros ({ativos})
                    </Button>
                  )}
                </div>
                <details
                  className="rounded-lg border border-border p-2"
                  onToggle={(evento) =>
                    mudarFiltrosAbertos(evento.currentTarget.open)
                  }
                >
                  <summary className="cursor-pointer text-sm font-medium">
                    Mais filtros
                  </summary>
                  {filtrosAbertos && (
                    <div className="mt-2 grid gap-2 sm:grid-cols-3">
                      <FiltroRepasse
                        tipo="pessoas"
                        rotulo="Colaborador"
                        valor={filtros.pessoaId ?? ""}
                        filtrar={(valor) => filtrar("pessoaId", valor)}
                      />
                      <FiltroRepasse
                        tipo="processos"
                        rotulo="Processo e incidentes"
                        valor={filtros.processoId ?? ""}
                        filtrar={(valor) => filtrar("processoId", valor)}
                      />
                      <FiltroRepasse
                        tipo="contratos"
                        rotulo="Contrato"
                        valor={filtros.contratoId ?? ""}
                        filtrar={(valor) => filtrar("contratoId", valor)}
                      />
                      <SeletorLev
                        rotulo="Período por"
                        opcoes={periodos}
                        value={filtros.periodo ?? "recebimento"}
                        onChange={(e) => filtrar("periodo", e.target.value)}
                      />
                      <CampoLev
                        rotulo="De"
                        type="date"
                        value={filtros.de ?? ""}
                        onChange={(e) => filtrar("de", e.target.value)}
                      />
                      <CampoLev
                        rotulo="Até"
                        type="date"
                        value={filtros.ate ?? ""}
                        onChange={(e) => filtrar("ate", e.target.value)}
                      />
                      <CampoLev
                        rotulo="Valor exato"
                        inputMode="decimal"
                        value={filtros.valor ?? ""}
                        onChange={(e) => filtrar("valor", e.target.value)}
                      />
                    </div>
                  )}
                </details>
              </div>
            }
          />
          {!!dados?.porPessoa?.length && (
            <section className="grid gap-2">
              <h2 className="text-lg font-semibold">Resumo por colaborador</h2>
              <div className="flex flex-wrap gap-2">
                {dados.porPessoa.map((p) => (
                  <Button
                    key={p.pessoaId}
                    variant="outline"
                    aria-pressed={filtros.pessoaId === p.pessoaId}
                    onClick={() =>
                      filtrar(
                        "pessoaId",
                        filtros.pessoaId === p.pessoaId ? "" : p.pessoaId,
                      )
                    }
                  >
                    <span>{p.nome}</span>
                    <span className="text-muted-foreground">
                      A pagar {dinheiro(p.aPagar)} · Pago {dinheiro(p.pago)}
                    </span>
                  </Button>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </PageContainer>
  );
}
