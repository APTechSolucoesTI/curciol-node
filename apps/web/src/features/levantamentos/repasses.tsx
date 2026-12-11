"use client";

import { useEstadoListagem } from "@curciol/ui";
import {
  Button,
  Badge,
  ConfigurableTable,
  EmptyState,
  NoPermissionState,
  PageContainer,
  PageHeader,
  Popover,
  PopoverContent,
  PopoverTrigger,
  type ColunaDef,
} from "@curciol/ui";
import { Download, ExternalLink, ListFilter, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ErroApi } from "../../lib/api-cliente";
import { normalizarMoedaTexto } from "@curciol/shared/money";
import { dataVisivel } from "../processos/comum";
import {
  apiLevantamentos,
  CampoLev,
  dinheiro,
  usarListaLevantamentos,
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
  processoId: string | null;
  contratoId: string | null;
};
const situacoes = [
  { id: "a_pagar", nome: "A pagar" },
  { id: "pago", nome: "Pago" },
];
function filtrosPorColuna(filtros: Record<string, string>) {
  const {
    recebimento,
    vencimento,
    dataPagamento,
    valor,
    processo,
    contrato,
    ...outros
  } = filtros;
  const parametros: Record<string, string> = {
    ...outros,
    processoId: processo,
    contratoId: contrato,
  };
  for (const [chave, periodo] of Object.entries({
    recebimento,
    vencimento,
    pagamento: dataPagamento,
  })) {
    if (periodo) {
      const [de, ate] = periodo.split(",");
      parametros[chave + "De"] = de;
      parametros[chave + "Ate"] = ate;
    }
  }
  if (valor) parametros.valor = normalizarMoedaTexto(valor) ?? valor;
  return parametros;
}

export function RepassesLevantamento({ exportar }: { exportar: boolean }) {
  const [busca, mudarBusca] = useEstadoListagem("busca", "", true);
  const [filtros, mudarFiltros] = useEstadoListagem<Record<string, string>>(
    "atalhos",
    {},
    true,
  );
  const [versao, mudarVersao] = useState(0);
  const lista = usarListaLevantamentos<Repasse>(
    "repasses",
    filtros,
    busca,
    versao,
    filtrosPorColuna,
  );
  const dados = lista.consulta.dados;
  const atualizar = () => mudarVersao((n) => n + 1);
  const filtrar = (campo: string, valor: string) =>
    mudarFiltros((v) => ({ ...v, [campo]: valor }));
  const ativos =
    Object.values(filtros).filter(Boolean).length +
    Object.keys(lista.query.filters ?? {}).length +
    (busca.trim() ? 1 : 0);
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
      filtro: { tipo: "texto" },
    },
    {
      id: "origem",
      accessorKey: "origem",
      header: "Origem",
      filtro: { tipo: "texto" },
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
      filtro: { tipo: "periodo" },
      cell: ({ row }) => dataVisivel(row.original.recebimento),
    },
    {
      id: "vencimento",
      accessorKey: "vencimento",
      header: "Vencimento",
      filtro: { tipo: "periodo" },
      cell: ({ row }) => dataVisivel(row.original.vencimento),
    },
    {
      id: "valor",
      accessorKey: "valor",
      header: "Valor",
      numerica: true,
      filtro: { tipo: "monetario" },
      cell: ({ row }) => dinheiro(row.original.valor),
    },
    {
      id: "situacao",
      accessorKey: "pagamento",
      header: "Situação",
      filtro: {
        tipo: "opcoes",
        opcoes: situacoes.map(({ id, nome }) => ({ valor: id, rotulo: nome })),
      },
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
    {
      id: "dataPagamento",
      accessorKey: "pagamento",
      header: "Data de pagamento",
      filtro: { tipo: "periodo" },
      cell: ({ row }) => dataVisivel(row.original.pagamento),
    },
    {
      id: "processo",
      accessorKey: "processoId",
      header: "Processo e incidentes",
      filtro: { tipo: "identificador" },
    },
    {
      id: "contrato",
      accessorKey: "contratoId",
      header: "Contrato",
      filtro: { tipo: "identificador" },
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
            consultaInicial={lista.query}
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
                  <Button variant="outline" onClick={atualizar}>
                    <RefreshCw aria-hidden /> Atualizar
                  </Button>
                  {!!dados?.porPessoa?.length && (
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button
                          variant={filtros.pessoaId ? "default" : "outline"}
                        >
                          <ListFilter aria-hidden /> Resumo por colaborador
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent
                        align="end"
                        aria-label="Resumo por colaborador"
                        className="grid max-h-72 w-80 gap-1 overflow-y-auto"
                      >
                        {dados.porPessoa.map((p) => (
                          <Button
                            key={p.pessoaId}
                            variant="ghost"
                            className="h-auto flex-col items-start gap-1 whitespace-normal py-2 text-left"
                            aria-pressed={filtros.pessoaId === p.pessoaId}
                            onClick={() =>
                              filtrar(
                                "pessoaId",
                                filtros.pessoaId === p.pessoaId
                                  ? ""
                                  : p.pessoaId,
                              )
                            }
                          >
                            {p.nome}
                            <span className="text-xs text-muted-foreground">
                              A pagar {dinheiro(p.aPagar)} · Pago{" "}
                              {dinheiro(p.pago)}
                            </span>
                          </Button>
                        ))}
                      </PopoverContent>
                    </Popover>
                  )}
                </div>
              </div>
            }
          />
        </>
      )}
    </PageContainer>
  );
}
