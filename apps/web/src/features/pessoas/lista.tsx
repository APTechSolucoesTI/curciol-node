"use client";

import {
  formatarDocumentoPessoa,
  papeisPessoa,
  type SecaoPessoa,
} from "@curciol/shared/pessoas";
import { formatarTelefonePessoa } from "@curciol/shared/telefone";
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
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  Input,
  Label,
  FormSection,
  type ColunaDef,
  type TableQuery,
} from "@curciol/ui";
import { Eye, Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ErroApi, requisitar } from "../../lib/api-cliente";
import {
  apiPessoas,
  abaInicial,
  type PessoaDetalhe,
  type PessoaLinha,
  type PessoaListagem,
  type OpcoesPessoa,
} from "./dados";
import { FormularioPessoa } from "./formulario";

type Filtros = {
  nome?: string;
  cpfCnpj?: string;
  telefone?: string;
  email?: string;
  tipo?: string;
};
const camposFiltro = {
  nome: "Nome",
  cpfCnpj: "CPF/CNPJ",
  telefone: "Telefone",
  email: "E-mail",
} as const;
const paginaInicial: TableQuery = { page: 1, pageSize: 10 };
const semPermissao = (erro: unknown) =>
  erro instanceof ErroApi && [401, 403].includes(erro.status);

export function ListaPessoas({
  secao,
  idInicial,
  podeCriarRepresentante,
  podeVerAtendimentos,
  podeVerTarefas,
  podeEnviarAcessoPortal,
}: {
  secao: SecaoPessoa;
  idInicial?: string;
  podeCriarRepresentante: boolean;
  podeVerAtendimentos?: boolean;
  podeVerTarefas?: boolean;
  podeEnviarAcessoPortal?: boolean;
}) {
  const papel = papeisPessoa[secao];
  const url = apiPessoas(secao);
  const [dados, setDados] = useState<PessoaListagem>();
  const [erro, setErro] = useState<unknown>();
  const [carregando, setCarregando] = useState(true);
  const [consulta, setConsulta] = useState(paginaInicial);
  const [busca, setBusca] = useState("");
  const [filtros, setFiltros] = useState<Filtros>({});
  const [versao, setVersao] = useState(0);
  const [selecao, setSelecao] = useState(idInicial);
  const [aba, setAba] = useState(abaInicial);
  const [mensagem, setMensagem] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const gatilho = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const abortar = new AbortController();
    const params = new URLSearchParams({
      page: String(consulta.page),
      pageSize: String(consulta.pageSize),
    });
    if (busca) params.set("q", busca);
    if (consulta.sort) params.set("sort", consulta.sort);
    if (consulta.dir) params.set("dir", consulta.dir);
    for (const [nome, valor] of Object.entries(filtros))
      if (valor?.trim()) params.set(nome, valor.trim());
    setCarregando(true);
    setErro(undefined);
    requisitar<PessoaListagem>(url + "?" + params, { signal: abortar.signal })
      .then((dados) => {
        if (!abortar.signal.aborted) setDados(dados);
      })
      .catch((falha: unknown) => {
        if (!abortar.signal.aborted) setErro(falha);
      })
      .finally(() => {
        if (!abortar.signal.aborted) setCarregando(false);
      });
    return () => abortar.abort();
  }, [busca, consulta, filtros, url, versao]);

  const abrir = useCallback((id: string, elemento?: HTMLElement) => {
    gatilho.current = elemento ?? null;
    setAba(abaInicial);
    setMensagem("");
    setSelecao(id);
  }, []);

  const podeEditar = Boolean(dados?.acoes.editar);
  const colunas = useMemo<ColunaDef<PessoaLinha>[]>(
    () => [
      {
        id: "id",
        accessorKey: "id",
        header: "Código",
        cell: ({ row }) => <span className="font-mono">{row.original.id}</span>,
      },
      {
        id: "nome",
        accessorKey: "nome",
        header: "Nome",
        identificadora: true,
        cell: ({ row }) => (
          <button
            type="button"
            className="min-h-11 text-left font-semibold underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring lg:min-h-8"
            onClick={(e) => abrir(row.original.id, e.currentTarget)}
          >
            {row.original.nome}
          </button>
        ),
      },
      {
        id: "cpfCnpj",
        accessorKey: "cpfCnpj",
        header: "CPF/CNPJ",
        cell: ({ row }) => (
          <span className="whitespace-nowrap font-mono">
            {formatarDocumentoPessoa(row.original.cpfCnpj ?? "") || "—"}
          </span>
        ),
      },
      {
        id: "telefone",
        accessorKey: "telefone",
        header: "Telefone",
        cell: ({ row }) => (
          <span className="whitespace-nowrap">
            {formatarTelefonePessoa(row.original.telefone ?? "") || "—"}
          </span>
        ),
      },
      { id: "email", accessorKey: "email", header: "E-mail" },
      {
        id: "tipo",
        accessorKey: "tipo",
        header: "Tipo",
        cell: ({ row }) => (row.original.tipo === "PJ" ? "Jurídica" : "Física"),
      },
      {
        id: "acoes",
        header: "Ações",
        enableSorting: false,
        cell: ({ row }) => (
          <Button
            variant="ghost"
            size="icon"
            aria-label={
              (podeEditar ? "Editar " : "Visualizar ") + row.original.nome
            }
            onClick={(e) => abrir(row.original.id, e.currentTarget)}
          >
            {podeEditar ? (
              <Pencil aria-hidden="true" />
            ) : (
              <Eye aria-hidden="true" />
            )}
          </Button>
        ),
      },
    ],
    [abrir, podeEditar],
  );

  function atualizarFiltros(proximos: Filtros) {
    setFiltros(proximos);
    setConsulta((atual) => ({ ...atual, page: 1 }));
  }

  const filtroAtivo = Boolean(
    busca || Object.values(filtros).some((v) => v?.trim()),
  );
  const titulo = "Cadastro de " + papel.singular;
  return (
    <PageContainer>
      <PageHeader
        title={papel.plural}
        actions={
          dados?.acoes.criar && (
            <Button onClick={(e) => abrir("novo", e.currentTarget)}>
              <Plus aria-hidden="true" /> Novo {papel.singular}
            </Button>
          )
        }
      />
      <div
        role="status"
        className={mensagem ? "text-sm font-medium" : "sr-only"}
      >
        {mensagem}
      </div>
      {semPermissao(erro) ? (
        <NoPermissionState />
      ) : (
        <ConfigurableTable
          listKey={papel.programa}
          ariaLabel={papel.plural}
          columns={colunas}
          getRowId={(linha) => linha.id}
          data={dados ?? { itens: [], total: 0, ...paginaInicial }}
          loading={carregando}
          error={erro}
          onChange={setConsulta}
          onRetry={() => setVersao((v) => v + 1)}
          empty={
            <EmptyState
              title={
                filtroAtivo
                  ? "Nenhum resultado para os filtros"
                  : "Nenhum cadastro encontrado"
              }
            />
          }
          toolbar={
            <div className="flex flex-wrap items-start gap-2">
              <SearchInput
                label="Buscar pessoas"
                placeholder="Nome, CPF/CNPJ, telefone, e-mail"
                loading={carregando}
                onSearch={(valor) => {
                  setBusca(valor.trim());
                  setConsulta((v) => ({ ...v, page: 1 }));
                }}
              />
              <details className="rounded-md border bg-card p-2 text-sm">
                <summary className="cursor-pointer">
                  Filtros
                  {Object.values(filtros).filter(Boolean).length > 0
                    ? " (" + Object.values(filtros).filter(Boolean).length + ")"
                    : ""}
                </summary>
                <form
                  key={JSON.stringify(filtros)}
                  className="mt-2 space-y-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    atualizarFiltros(
                      Object.fromEntries(
                        new FormData(e.currentTarget),
                      ) as Filtros,
                    );
                  }}
                >
                  <FormSection title="Filtrar cadastros">
                    {Object.entries(camposFiltro).map(([chave, rotulo]) => (
                      <div key={chave}>
                        <Label htmlFor={"filtro-" + chave}>{rotulo}</Label>
                        <Input
                          id={"filtro-" + chave}
                          name={chave}
                          defaultValue={filtros[chave as keyof Filtros]}
                        />
                      </div>
                    ))}
                    <div>
                      <Label htmlFor="filtro-tipo">Tipo de pessoa</Label>
                      <select
                        id="filtro-tipo"
                        name="tipo"
                        defaultValue={filtros.tipo ?? ""}
                        className="h-9 w-full rounded-md border border-input bg-card px-2"
                      >
                        <option value="">Todos</option>
                        <option value="PF">Física</option>
                        <option value="PJ">Jurídica</option>
                      </select>
                    </div>
                  </FormSection>
                  <div className="flex gap-2">
                    <Button type="submit" size="sm">
                      Aplicar
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => atualizarFiltros({})}
                    >
                      Limpar filtros
                    </Button>
                  </div>
                </form>
              </details>
            </div>
          }
        />
      )}
      <Sheet
        open={selecao !== undefined}
        onOpenChange={(aberto) => !aberto && !ocupado && setSelecao(undefined)}
      >
        <SheetContent
          side="right"
          className="w-full overflow-y-auto sm:w-[75vw] sm:max-w-5xl"
          onCloseAutoFocus={(e) => {
            if (gatilho.current?.isConnected) {
              e.preventDefault();
              gatilho.current.focus();
            }
          }}
        >
          <SheetHeader>
            <SheetTitle>{titulo}</SheetTitle>
            <SheetDescription>Dados e vínculos do cadastro</SheetDescription>
          </SheetHeader>
          {podeVerAtendimentos && secao === "clientes" && selecao && selecao !== "novo" && (
            <div className="px-4 pb-3">
              <Button variant="outline" asChild><Link href={"/atendimento?clienteId=" + selecao}>Histórico de atendimentos</Link></Button>
            </div>
          )}
          {mensagem && (
            <p role="status" className="px-4 text-sm font-medium">
              {mensagem}
            </p>
          )}
          {selecao && (
            <ConteudoPessoa
              key={selecao + "-" + versao}
              secao={secao}
              selecao={selecao}
              aba={aba}
              podeEditar={
                selecao === "novo" ? Boolean(dados?.acoes.criar) : podeEditar
              }
              podeExcluir={Boolean(dados?.acoes.excluir)}
              podeCriar={Boolean(dados?.acoes.criar)}
              onMutacao={setOcupado}
              podeCriarRepresentante={podeCriarRepresentante}
              podeEnviarArquivo={podeEditar}
              podeVerTarefas={podeVerTarefas}
              podeEnviarAcessoPortal={podeEnviarAcessoPortal}
              onAbrir={abrir}
              onSalvo={(id, tab, aviso) => {
                setSelecao(id);
                setAba(tab);
                setMensagem(aviso ?? "Cadastro salvo.");
                setVersao((v) => v + 1);
              }}
              onInativado={(texto) => {
                setSelecao(undefined);
                setMensagem(texto);
                setVersao((v) => v + 1);
              }}
            />
          )}
        </SheetContent>
      </Sheet>
    </PageContainer>
  );
}

type Props = Omit<
  Parameters<typeof FormularioPessoa>[0],
  "registro" | "opcoes"
> & { selecao: string };

export function ConteudoPessoa({ selecao, ...props }: Props) {
  const [dados, setDados] = useState<{
    registro?: PessoaDetalhe;
    opcoes: OpcoesPessoa;
  }>();
  const [erro, setErro] = useState<unknown>();
  const [tentativa, setTentativa] = useState(0);
  const url = apiPessoas(props.secao);
  useEffect(() => {
    const ctrl = new AbortController();
    setErro(undefined);
    Promise.all([
      selecao === "novo"
        ? undefined
        : requisitar<PessoaDetalhe>(url + "/" + selecao, {
            signal: ctrl.signal,
          }),
      requisitar<OpcoesPessoa>(url + "/opcoes", { signal: ctrl.signal }),
    ])
      .then(([registro, opcoes]) => setDados({ registro, opcoes }))
      .catch((falha: unknown) => {
        if (!ctrl.signal.aborted) setErro(falha);
      });
    return () => ctrl.abort();
  }, [selecao, url, tentativa]);
  if (semPermissao(erro)) return <NoPermissionState />;
  if (erro)
    return (
      <ErrorState
        description={erro instanceof Error ? erro.message : undefined}
        onRetry={() => setTentativa((v) => v + 1)}
      />
    );
  if (!dados) return <LoadingState />;
  return <FormularioPessoa {...props} {...dados} />;
}
