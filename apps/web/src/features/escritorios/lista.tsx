"use client";

import type {
  EscritorioDadosPublicos,
  EscritorioDetalhe,
} from "@curciol/core/escritorio";
import { useEstadoListagem } from "@curciol/ui";
import {
  Button,
  ConfigurableTable,
  EmptyState,
  ErrorState,
  LoadingState,
  NoPermissionState,
  PageContainer,
  PageHeader,
  SearchInput,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  type ColunaDef,
  type TableQuery,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@curciol/ui";
import { Eye, Pencil, Plus } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatarCnpj } from "@curciol/shared/escritorio";
import { api, ErroEscritorio, requisitar } from "./dados";
import { FormularioEscritorio } from "./formulario";

type Listagem = {
  itens: EscritorioDadosPublicos[];
  total: number;
  page: number;
  pageSize: number;
  acoes: { criar: boolean; editar: boolean; excluir: boolean };
};

function semAcesso(erro: unknown) {
  return (
    erro instanceof ErroEscritorio &&
    (erro.status === 401 || erro.status === 403)
  );
}

export function EscritoriosLista({
  podeConfigurarApchat = false,
}: {
  podeConfigurarApchat?: boolean;
}) {
  const [dados, setDados] = useState<Listagem>();
  const [erro, setErro] = useState<unknown>();
  const [carregando, setCarregando] = useState(true);
  const [consulta, setConsulta] = useEstadoListagem<TableQuery>("consulta", {
    page: 1,
    pageSize: 20,
  });
  const [busca, setBusca] = useEstadoListagem("busca", "", true);
  const [versao, setVersao] = useState(0);
  const [selecao, setSelecao] = useState<string>();
  const [mutacao, setMutacao] = useState(false);
  const [mensagem, setMensagem] = useState("");
  const gatilho = useRef<HTMLElement>(null);
  const voltarPara = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const abortar = new AbortController();
    const { page, pageSize, sort, dir } = consulta;
    const query = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
    });
    if (busca.trim()) query.set("q", busca.trim());
    for (const [chave, valor] of Object.entries(consulta.filters ?? {}))
      query.set(chave, valor);
    if (sort && dir) {
      query.set("sort", sort);
      query.set("dir", dir);
    }
    setCarregando(true);
    setErro(undefined);
    requisitar<Listagem>(api + "?" + query, { signal: abortar.signal })
      .then((resultado) => {
        if (!abortar.signal.aborted) setDados(resultado);
      })
      .catch((falha: unknown) => {
        if (abortar.signal.aborted) return;
        if (semAcesso(falha)) setDados(undefined);
        setErro(falha);
      })
      .finally(() => {
        if (!abortar.signal.aborted) setCarregando(false);
      });
    return () => abortar.abort();
  }, [consulta, busca, versao]);

  const selecionar = useCallback((registro: string, elemento: HTMLElement) => {
    gatilho.current = elemento;
    setMensagem("");
    setSelecao(registro);
  }, []);

  const podeEditar = Boolean(dados?.acoes.editar);
  const rotulo = podeEditar ? "Editar" : "Visualizar";
  const colunas = useMemo<ColunaDef<EscritorioDadosPublicos>[]>(
    () => [
      {
        id: "nome",
        header: "Nome",
        filtro: { tipo: "texto" },
        accessorKey: "nome",
        identificadora: true,
        cell: ({ row }) => (
          <button
            type="button"
            className="min-h-11 text-left font-semibold text-foreground underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring lg:min-h-8"
            onClick={(event) =>
              selecionar(row.original.id, event.currentTarget)
            }
          >
            {row.original.nome}
          </button>
        ),
      },
      {
        id: "cnpj",
        header: "CNPJ",
        filtro: { tipo: "texto" },
        accessorKey: "cnpj",
        cell: ({ row }) => (
          <span className="whitespace-nowrap font-mono">
            {formatarCnpj(row.original.cnpj)}
          </span>
        ),
      },
      {
        id: "codigo",
        header: "Código",
        accessorKey: "codigo",
        filtro: { tipo: "texto" },
      },
      {
        id: "email",
        header: "E-mail",
        accessorKey: "email",
        filtro: { tipo: "texto" },
      },
      {
        id: "acoes",
        header: "Ações",
        enableSorting: false,
        cell: ({ row }) => (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label={rotulo + " " + row.original.nome}
                onClick={(event) =>
                  selecionar(row.original.id, event.currentTarget)
                }
              >
                {podeEditar ? (
                  <Pencil aria-hidden="true" />
                ) : (
                  <Eye aria-hidden="true" />
                )}
              </Button>
            </TooltipTrigger>
            <TooltipContent>{rotulo}</TooltipContent>
          </Tooltip>
        ),
      },
    ],
    [podeEditar, rotulo, selecionar],
  );

  return (
    <PageContainer>
      <div ref={voltarPara} tabIndex={-1}>
        <PageHeader
          title="Escritórios"
          actions={
            dados?.acoes.criar && (
              <Button
                onClick={(event) => selecionar("novo", event.currentTarget)}
              >
                <Plus aria-hidden="true" /> Novo escritório
              </Button>
            )
          }
        />
      </div>
      <div
        role="status"
        className={mensagem ? "text-sm font-medium" : "sr-only"}
      >
        {mensagem}
      </div>
      {semAcesso(erro) ? (
        <NoPermissionState />
      ) : (
        <ConfigurableTable
          consultaInicial={consulta}
          listKey="escritorios"
          ariaLabel="Escritórios ativos"
          columns={colunas}
          data={
            dados ?? {
              itens: [],
              total: 0,
              page: 1,
              pageSize: consulta.pageSize,
            }
          }
          getRowId={(item) => item.id}
          loading={carregando}
          error={erro}
          onChange={setConsulta}
          onRetry={() => setVersao((valor) => valor + 1)}
          toolbar={
            <SearchInput
              defaultValue={busca}
              label="Buscar escritórios"
              placeholder="Nome, CNPJ, código, e-mail"
              loading={carregando}
              onSearch={(valor) => {
                setBusca(valor);
                setConsulta((atual) => ({ ...atual, page: 1 }));
              }}
            />
          }
          empty={
            <EmptyState
              title={
                busca.trim()
                  ? "Nenhum resultado para a busca"
                  : "Nenhum escritório ativo"
              }
            />
          }
        />
      )}
      <Sheet
        open={Boolean(selecao)}
        onOpenChange={(aberto) => {
          if (!aberto && !mutacao) setSelecao(undefined);
        }}
      >
        <SheetContent
          className="max-w-3xl"
          aria-busy={mutacao || undefined}
          onCloseAutoFocus={(evento) => {
            evento.preventDefault();
            (gatilho.current?.isConnected
              ? gatilho.current
              : voltarPara.current
            )?.focus();
          }}
        >
          <SheetHeader>
            <SheetTitle>
              {selecao === "novo"
                ? "Novo escritório"
                : podeEditar
                  ? "Editar escritório"
                  : "Visualizar escritório"}
            </SheetTitle>
            <SheetDescription>
              {selecao === "novo"
                ? "Preencha os dados do novo escritório."
                : "Dados cadastrais e integrações do escritório ativo."}
            </SheetDescription>
          </SheetHeader>
          {selecao && (
            <Detalhe
              key={selecao}
              id={selecao}
              podeEditar={selecao === "novo" || podeEditar}
              podeInativar={Boolean(dados?.acoes.excluir)}
              podeConfigurarApchat={podeConfigurarApchat}
              onFechar={() => setSelecao(undefined)}
              onMutacao={setMutacao}
              onSalvo={(feedback) => {
                setSelecao(undefined);
                setMensagem(feedback);
                setVersao((valor) => valor + 1);
              }}
            />
          )}
        </SheetContent>
      </Sheet>
    </PageContainer>
  );
}

function Detalhe({
  id,
  ...props
}: Omit<Parameters<typeof FormularioEscritorio>[0], "registro"> & {
  id: string;
}) {
  const [registro, setRegistro] = useState<EscritorioDetalhe>();
  const [erro, setErro] = useState<unknown>();
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    if (id === "novo") return;
    const abortar = new AbortController();
    setErro(undefined);
    requisitar<EscritorioDetalhe>(api + "/" + id, { signal: abortar.signal })
      .then((dados) => {
        if (!abortar.signal.aborted) setRegistro(dados);
      })
      .catch((falha: unknown) => {
        if (!abortar.signal.aborted) setErro(falha);
      });
    return () => abortar.abort();
  }, [id, tentativa]);

  if (semAcesso(erro)) return <NoPermissionState />;
  if (erro) {
    const inexistente = erro instanceof ErroEscritorio && erro.status === 404;
    return inexistente ? (
      <EmptyState title="Escritório indisponível" />
    ) : (
      <ErrorState onRetry={() => setTentativa((valor) => valor + 1)} />
    );
  }
  if (id !== "novo" && !registro)
    return <LoadingState label="Carregando escritório" />;
  return <FormularioEscritorio {...props} registro={registro} />;
}
