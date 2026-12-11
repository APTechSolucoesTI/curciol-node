"use client";

import { useEstadoListagem } from "@curciol/ui";
import {
  Button,
  ConfigurableTable,
  EmptyState,
  Input,
  Label,
  NoPermissionState,
  SearchInput,
  type ColunaDef,
  type TableQuery,
} from "@curciol/ui";
import { Columns3, Eye, Plus, Printer, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { ErroApi } from "../../lib/api-cliente";
import { dataVisivel, usarDados, usarVersao } from "../processos/comum";
import {
  apiTarefas,
  SeletorTarefa,
  SelosSubtarefas,
  StatusDaTarefa,
  type ItemTarefa,
  type ListaTarefas,
  type OpcoesTarefa,
} from "./comum";

export type FiltrosTarefas = Record<string, string | undefined>;
export function parametrosTarefas(filtros: FiltrosTarefas) {
  const query = new URLSearchParams();
  for (const [chave, valor] of Object.entries(filtros))
    if (valor) {
      if (chave === "statusIds" || chave === "destinatarios")
        for (const id of valor.split(",")) query.append(chave, id);
      else query.set(chave, valor);
    }
  return query;
}

const periodos = [
  ["prazoDe", "Prazo de entrega de"],
  ["prazoAte", "Prazo de entrega até"],
  ["inicioDe", "Disponibilização de"],
  ["inicioAte", "Disponibilização até"],
  ["entregaDe", "Data de entrega de"],
  ["entregaAte", "Data de entrega até"],
  ["validacaoDe", "Prazo de validação de"],
  ["validacaoAte", "Prazo de validação até"],
];

export function FiltrosTarefa({
  filtros,
  alterar,
  opcoes,
  status = true,
}: {
  filtros: FiltrosTarefas;
  alterar: (chave: string, valor?: string) => void;
  opcoes?: OpcoesTarefa;
  status?: boolean;
}) {
  const chave = useId();
  return (
    <details className="rounded-md border border-border bg-card px-3 py-2">
      <summary className="cursor-pointer text-sm font-medium">Filtros</summary>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="grid gap-1">
          <Label htmlFor={chave + "destino"}>Destinatário</Label>
          <SeletorTarefa
            id={chave + "destino"}
            value={filtros.destinatarios ?? ""}
            onChange={(e) => alterar("destinatarios", e.target.value)}
          >
            <option value="">Todos</option>
            {opcoes?.destinatarios.map(({ id, nome }) => (
              <option key={id} value={id}>
                {nome}
              </option>
            ))}
          </SeletorTarefa>
        </div>
        <div className="grid gap-1">
          <Label htmlFor={chave + "arquivo"}>Ver tarefas</Label>
          <SeletorTarefa
            id={chave + "arquivo"}
            value={filtros.arquivadas ?? "ocultar"}
            onChange={(e) => alterar("arquivadas", e.target.value)}
          >
            <option value="ocultar">Não arquivadas</option>
            <option value="somente">Arquivadas</option>
            <option value="todas">Todas</option>
          </SeletorTarefa>
        </div>
        {status && (
          <div className="grid gap-1">
            <Label htmlFor={chave + "status"}>Status</Label>
            <SeletorTarefa
              id={chave + "status"}
              value={filtros.statusIds ?? ""}
              onChange={(e) => {
                const escolhido = opcoes?.colunas.find(
                  ({ id }) => id === e.target.value,
                );
                alterar("statusIds", e.target.value);
                if (escolhido?.fim) alterar("arquivadas", "todas");
              }}
            >
              <option value="">Todos</option>
              {opcoes?.colunas.map(({ id, nome }) => (
                <option key={id} value={id}>
                  {nome}
                </option>
              ))}
            </SeletorTarefa>
          </div>
        )}
        <div className="grid gap-1">
          <Label htmlFor={chave + "processual"}>Prazo processual</Label>
          <SeletorTarefa
            id={chave + "processual"}
            value={filtros.prazoProcessual ?? ""}
            onChange={(e) => alterar("prazoProcessual", e.target.value)}
          >
            <option value="">Todos</option>
            <option value="sim">Sim</option>
            <option value="nao">Não</option>
          </SeletorTarefa>
        </div>
        {(
          [
            ["processoBusca", "Número do processo"],
            ["clienteBusca", "Nome do cliente"],
          ] as const
        ).map(([nome, rotulo]) => (
          <div className="grid gap-1" key={nome}>
            <Label htmlFor={chave + nome}>{rotulo}</Label>
            <Input
              id={chave + nome}
              value={filtros[nome] ?? ""}
              onChange={(e) => alterar(nome, e.target.value)}
            />
          </div>
        ))}
        {periodos
          .filter(
            ([nome]) => opcoes?.temDtvalidacao || !nome.startsWith("validacao"),
          )
          .map(([nome, titulo]) => (
            <div className="grid gap-1" key={nome}>
              <Label htmlFor={chave + nome}>{titulo}</Label>
              <Input
                id={chave + nome}
                type="date"
                value={filtros[nome] ?? ""}
                onChange={(e) => alterar(nome, e.target.value)}
              />
            </div>
          ))}
      </div>
    </details>
  );
}

const atalhos = [
  ["expirados", "Prazos expirados"],
  ["aExpirar", "Prazo a expirar"],
  ["pendentes", "Pendentes"],
] as const;

export function TarefasLista({
  usuario,
  criar,
  imprimir,
  kanban,
  vinculo,
}: {
  usuario: string;
  criar?: boolean;
  imprimir?: boolean;
  kanban?: boolean;
  vinculo?: FiltrosTarefas;
}) {
  const padrao = vinculo ?? { destinatarios: usuario };
  const grupo = vinculo ? ":tarefas:" + JSON.stringify(vinculo) : "";
  const [filtros, filtrar] = useEstadoListagem<FiltrosTarefas>(
    "campos",
    padrao,
    true,
    grupo,
  );
  const [busca, buscar] = useEstadoListagem("busca", "", true, grupo);
  const [consulta, mudar] = useEstadoListagem<TableQuery>(
    "consulta",
    { page: 1, pageSize: 20 },
    false,
    grupo,
  );
  const [selecionados, selecionar] = useState<string[]>([]);
  const [versao, atualizar] = usarVersao();
  const filtrosColunas: FiltrosTarefas = {};
  const colunasTexto = {
    titulo: "titulo",
    destinatario: "destinatarios",
    prazoProcessual: "prazoProcessual",
    processo: "processoBusca",
    cliente: "clienteBusca",
    status: "statusIds",
  };
  for (const [coluna, filtro] of Object.entries(colunasTexto)) {
    const valor = consulta.filters?.[coluna];
    if (valor) filtrosColunas[filtro] = valor;
  }
  const colunasPeriodo = {
    prazoEntrega: "prazo",
    dataEntrega: "entrega",
    dataDisponibilizacao: "inicio",
    prazoValidacao: "validacao",
  };
  for (const [coluna, chave] of Object.entries(colunasPeriodo)) {
    const valor = consulta.filters?.[coluna];
    if (valor) {
      const [de, ate] = valor.split(",");
      filtrosColunas[chave + "De"] = de;
      filtrosColunas[chave + "Ate"] = ate;
    }
  }
  const opcoes = usarDados<OpcoesTarefa>(apiTarefas + "opcoes", versao);
  const statusFinalSelecionado = opcoes.dados?.colunas.some(
    ({ id, fim }) => fim && filtrosColunas.statusIds?.split(",").includes(id),
  );
  const filtrosAtivos: FiltrosTarefas = {
    ...filtros,
    ...filtrosColunas,
    q: busca,
  };
  if (statusFinalSelecionado && !filtros.arquivadas)
    filtrosAtivos.arquivadas = "todas";
  const parametros = parametrosTarefas(filtrosAtivos);
  const endereco =
    apiTarefas +
    "?" +
    parametrosTarefas({
      ...filtrosAtivos,
      page: String(consulta.page),
      pageSize: String(consulta.pageSize),
      sort: consulta.sort,
      dir: consulta.dir,
    });
  const resultado = usarDados<ListaTarefas>(endereco, versao, true);
  const { dados, erro, carregando } = resultado;
  const registros = dados?.itens ?? [];
  const ultima = Math.max(
    1,
    Math.ceil((dados?.total ?? 0) / consulta.pageSize),
  );
  useEffect(() => {
    if (!carregando && !erro && consulta.page > ultima)
      mudar((anterior) => ({ ...anterior, page: ultima }));
  }, [carregando, consulta.page, erro, ultima]);
  function alterar(nome: string, valor?: string) {
    filtrar((anterior) => ({ ...anterior, [nome]: valor }));
    mudar((anterior) => ({ ...anterior, page: 1 }));
    selecionar([]);
  }
  const idsPagina = registros.map(({ id }) => id);
  const todosSelecionados = Boolean(
    idsPagina.length && idsPagina.every((id) => selecionados.includes(id)),
  );
  const colunas: ColunaDef<ItemTarefa>[] = [
    ...(imprimir
      ? [
          {
            id: "selecao",
            rotulo: "Seleção",
            enableSorting: false,
            header: () => (
              <input
                aria-label="Selecionar tarefas da página"
                type="checkbox"
                checked={todosSelecionados}
                ref={(el) => {
                  if (el)
                    el.indeterminate =
                      !todosSelecionados &&
                      idsPagina.some((id) => selecionados.includes(id));
                }}
                onChange={() => selecionar(todosSelecionados ? [] : idsPagina)}
              />
            ),
            cell: ({ row }: { row: { original: ItemTarefa } }) => (
              <input
                aria-label={"Selecionar tarefa " + row.original.titulo}
                type="checkbox"
                checked={selecionados.includes(row.original.id)}
                onChange={() => {
                  const { id } = row.original;
                  selecionar((atuais) =>
                    atuais.includes(id)
                      ? atuais.filter((valor) => valor !== id)
                      : [...atuais, id],
                  );
                }}
              />
            ),
          } satisfies ColunaDef<ItemTarefa>,
        ]
      : []),
    {
      id: "acoes",
      header: "Ações",
      enableSorting: false,
      cell: ({ row }) => (
        <Button asChild size="icon" variant="ghost">
          <Link
            aria-label={"Visualizar " + row.original.titulo}
            href={"/tarefas/" + row.original.id}
          >
            <Eye aria-hidden />
          </Link>
        </Button>
      ),
    },
    {
      id: "titulo",
      header: "Título",
      filtro: { tipo: "texto" },
      accessorKey: "titulo",
      identificadora: true,
      cell: ({ row }) => (
        <div className="grid max-w-80 gap-1 whitespace-normal">
          <Link
            href={"/tarefas/" + row.original.id}
            className="font-medium text-primary-action underline-offset-2 hover:underline"
          >
            {row.original.titulo}
          </Link>
          <SelosSubtarefas item={row.original} />
        </div>
      ),
    },
    {
      id: "destinatario",
      header: "Destinatário",
      accessorKey: "destinatario",
      filtro: {
        tipo: "opcoes",
        opcoes: (opcoes.dados?.destinatarios ?? []).map(({ id, nome }) => ({
          valor: id,
          rotulo: nome,
        })),
      },
    },
    {
      id: "prazoEntrega",
      header: "Prazo",
      accessorKey: "prazoEntrega",
      filtro: { tipo: "periodo" },
      cell: ({ row }) => dataVisivel(row.original.prazoEntrega),
    },
    {
      id: "prazoProcessual",
      header: "Prazo processual",
      accessorKey: "prazoProcessual",
      enableSorting: true,
      filtro: {
        tipo: "opcoes",
        opcoes: [
          { valor: "sim", rotulo: "Sim" },
          { valor: "nao", rotulo: "Não" },
        ],
      },
      cell: ({ row }) => (row.original.prazoProcessual ? "Sim" : "Não"),
    },
    {
      id: "processo",
      header: "Processo",
      accessorKey: "numeroProcesso",
      filtro: { tipo: "texto" },
    },
    {
      id: "cliente",
      header: "Cliente",
      accessorKey: "cliente",
      filtro: { tipo: "texto" },
    },
    {
      id: "dataEntrega",
      header: "Entrega",
      accessorKey: "dataEntrega",
      filtro: { tipo: "periodo" },
      cell: ({ row }) => dataVisivel(row.original.dataEntrega),
    },
    {
      id: "status",
      header: "Status",
      accessorFn: (linha) => linha.status.nome,
      enableSorting: true,
      filtro: {
        tipo: "opcoes",
        opcoes: (opcoes.dados?.colunas ?? []).map(({ id, nome, cor }) => ({
          valor: id,
          rotulo: nome,
          cor,
        })),
      },
      cell: ({ row }) => (
        <StatusDaTarefa
          status={row.original.status}
          alerta={row.original.alertaPrazo}
        />
      ),
    },
    {
      id: "dataDisponibilizacao",
      header: "Disponibilização",
      accessorKey: "dataDisponibilizacao",
      filtro: { tipo: "periodo" },
      cell: ({ row }) => dataVisivel(row.original.dataDisponibilizacao),
    },
    ...(opcoes.dados?.temDtvalidacao
      ? [
          {
            id: "prazoValidacao",
            header: "Prazo de validação",
            accessorKey: "prazoValidacao",
            filtro: { tipo: "periodo" },
            cell: ({ row }) => dataVisivel(row.original.prazoValidacao),
          } satisfies ColunaDef<ItemTarefa>,
        ]
      : []),
  ];
  if (erro instanceof ErroApi && erro.status === 403)
    return <NoPermissionState />;
  const pdf = selecionados.length
    ? new URLSearchParams(selecionados.map((id) => ["ids", id]))
    : parametros;
  return (
    <div className="grid gap-3">
      <ConfigurableTable
        grupoFiltros={grupo}
        consultaInicial={consulta}
        listKey={
          vinculo
            ? "tarefas-vinculadas-" + Object.keys(vinculo).join("-")
            : "tarefas-lista"
        }
        columns={colunas}
        getRowId={({ id }) => id}
        data={{
          itens: registros,
          total: dados?.total ?? 0,
          page: consulta.page,
          pageSize: consulta.pageSize,
        }}
        loading={carregando}
        error={erro}
        onChange={(proxima) => {
          mudar(proxima);
          selecionar([]);
        }}
        onRetry={atualizar}
        empty={
          <EmptyState
            title={
              busca || filtros.rapido || Object.keys(filtrosColunas).length
                ? "Nenhum resultado para os filtros"
                : "Nenhuma tarefa encontrada"
            }
          />
        }
        toolbar={
          <>
            {!vinculo && (
              <div className="flex flex-wrap gap-2">
                {atalhos.map(([chave, rotulo]) => (
                  <Button
                    key={chave}
                    size="sm"
                    variant={filtros.rapido === chave ? "default" : "outline"}
                    aria-pressed={filtros.rapido === chave}
                    onClick={() =>
                      alterar(
                        "rapido",
                        filtros.rapido === chave ? undefined : chave,
                      )
                    }
                  >
                    {rotulo} ({dados?.contadores[chave] ?? 0})
                  </Button>
                ))}
              </div>
            )}

            <SearchInput
              defaultValue={busca}
              label="Buscar tarefas"
              placeholder="Buscar nº ou título…"
              onSearch={(valor) => {
                buscar(valor);
                mudar((atual) => ({ ...atual, page: 1 }));
                selecionar([]);
              }}
            />
            {!vinculo && (
              <Label className="flex items-center gap-2">
                Ver tarefas
                <SeletorTarefa
                  value={
                    filtros.arquivadas ??
                    (statusFinalSelecionado ? "todas" : "ocultar")
                  }
                  onChange={(e) => alterar("arquivadas", e.target.value)}
                >
                  <option value="ocultar">Não arquivadas</option>
                  <option value="somente">Arquivadas</option>
                  <option value="todas">Todas</option>
                </SeletorTarefa>
              </Label>
            )}
            {criar && (
              <Button asChild>
                <Link href="/tarefas/nova">
                  <Plus aria-hidden /> Cadastrar
                </Link>
              </Button>
            )}
            {kanban && (
              <Button variant="outline" asChild>
                <Link href="/tarefas/kanban">
                  <Columns3 aria-hidden /> Kanban
                </Link>
              </Button>
            )}
            {imprimir && (
              <Button variant="outline" asChild>
                <a href={apiTarefas + "imprimir?" + pdf}>
                  <Printer aria-hidden />
                  {selecionados.length
                    ? "Imprimir " + selecionados.length + " selecionadas"
                    : "Imprimir"}
                </a>
              </Button>
            )}
            <Button variant="outline" onClick={atualizar}>
              <RefreshCw aria-hidden /> Atualizar
            </Button>
          </>
        }
      />
    </div>
  );
}
