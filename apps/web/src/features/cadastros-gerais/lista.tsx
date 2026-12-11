"use client";

import { useEstadoListagem } from "@curciol/ui";
import {
  cadastrosGerais,
  programaCadastro,
  type SecaoCadastro,
} from "@curciol/shared/cadastros-gerais";
import { formatarCepPessoa } from "@curciol/shared/pessoas";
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
  type ColunaDef,
  type TableQuery,
} from "@curciol/ui";
import { Eye, Pencil, Plus } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ErroApi, requisitar } from "../../lib/api-cliente";
import { usarDados } from "../processos/comum";
import { campos, rotulos, urlCadastro, type Linha } from "./dados";
import { FormularioCadastro } from "./formulario";

type Dados = {
  itens: Linha[];
  total: number;
  page: number;
  pageSize: number;
  acoes: { criar: boolean; editar: boolean; excluir: boolean };
};
const inicial: TableQuery = { page: 1, pageSize: 20 };
const negado = (erro: unknown) =>
  erro instanceof ErroApi && (erro.status === 401 || erro.status === 403);

export function ListaCadastrosGerais({ secao }: { secao: SecaoCadastro }) {
  const config = cadastrosGerais[secao];
  const url = urlCadastro(secao);
  const [dados, setDados] = useState<Dados>();
  const [erro, setErro] = useState<unknown>();
  const [carregando, setCarregando] = useState(true);
  const [busca, setBusca] = useEstadoListagem("busca", "", true);
  const [consulta, setConsulta] = useEstadoListagem("consulta", inicial);
  const [tentativa, setTentativa] = useState(0);
  const [selecionado, setSelecionado] = useState<string>();
  const [mensagem, setMensagem] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const gatilho = useRef<HTMLElement | null>(null);
  const estados = usarDados<{ id: string; nome: string }[]>(
    secao === "cidades" ? url + "/opcoes" : undefined,
  );

  const abrir = useCallback((id: string, elemento: HTMLElement) => {
    gatilho.current = elemento;
    setMensagem("");
    setSelecionado(id);
  }, []);

  useEffect(() => {
    const ctrl = new AbortController();
    const query = new URLSearchParams({
      page: String(consulta.page),
      pageSize: String(consulta.pageSize),
    });
    if (busca) query.set("q", busca);
    if (consulta.sort) query.set("sort", consulta.sort);
    if (consulta.dir) query.set("dir", consulta.dir);
    for (const [chave, valor] of Object.entries(consulta.filters ?? {}))
      query.set(chave, valor);
    setCarregando(true);
    setErro(undefined);
    requisitar<Dados>(url + "?" + query, { signal: ctrl.signal })
      .then((dados) => {
        if (!ctrl.signal.aborted) setDados(dados);
      })
      .catch((erro: unknown) => {
        if (!ctrl.signal.aborted) setErro(erro);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setCarregando(false);
      });
    return () => ctrl.abort();
  }, [url, busca, consulta, tentativa]);

  const podeEditar = Boolean(dados?.acoes.editar);
  const colunas = useMemo<ColunaDef<Linha>[]>(
    () => [
      {
        id: "id",
        accessorKey: "id",
        header: "Código",
        filtro: { tipo: "identificador" },
      },
      ...campos[secao].map<ColunaDef<Linha>>((campo) => ({
        id: campo,
        accessorKey: campo,
        header: rotulos[campo],
        identificadora: campo === config.coluna,
        filtro:
          campo === "estadoId"
            ? {
                tipo: "opcoes",
                opcoes: (estados.dados ?? []).map(({ id, nome }) => ({
                  valor: id,
                  rotulo: nome,
                })),
              }
            : campo === "exigeRegistro"
              ? {
                  tipo: "opcoes",
                  opcoes: [
                    { valor: "true", rotulo: "Sim" },
                    { valor: "false", rotulo: "Não" },
                  ],
                }
              : { tipo: campo === "pessoaId" ? "identificador" : "texto" },
        cell: ({ row }) => {
          const registro = row.original;
          const valor = registro[campo];
          if (campo === config.coluna)
            return (
              <button
                type="button"
                onClick={(e) => abrir(registro.id, e.currentTarget)}
                className="min-h-11 text-left font-semibold hover:underline focus-visible:outline-2 focus-visible:outline-ring lg:min-h-8"
              >
                {campo === "cep"
                  ? formatarCepPessoa(String(valor))
                  : String(valor)}
              </button>
            );
          if (typeof valor === "boolean") return valor ? "Sim" : "Não";
          if (campo === "cidadeId") return registro.cidade ?? valor ?? "—";
          if (campo === "estadoId")
            return (
              estados.dados?.find(({ id }) => id === valor)?.nome ??
              valor ??
              "—"
            );
          if (campo === "percentual")
            return valor ? String(valor).replace(".", ",") + "%" : "—";
          return valor ?? "—";
        },
      })),
      {
        id: "acoes",
        header: "Ações",
        enableSorting: false,
        cell: ({ row }) => (
          <Button
            size="icon"
            variant="ghost"
            aria-label={
              (podeEditar ? "Editar " : "Visualizar ") +
              row.original[config.coluna]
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
    [abrir, config.coluna, estados.dados, podeEditar, secao],
  );
  return (
    <PageContainer>
      <PageHeader
        title={config.titulo}
        actions={
          dados?.acoes.criar && (
            <Button onClick={(e) => abrir("novo", e.currentTarget)}>
              <Plus aria-hidden="true" />
              {config.novo}
            </Button>
          )
        }
      />
      {mensagem && (
        <p role="status" className="text-sm font-medium">
          {mensagem}
        </p>
      )}
      {negado(erro) ? (
        <NoPermissionState />
      ) : (
        <ConfigurableTable
          consultaInicial={consulta}
          listKey={programaCadastro(secao)}
          columns={colunas}
          data={dados ?? { itens: [], total: 0, ...inicial }}
          ariaLabel={config.titulo}
          getRowId={(row) => row.id}
          loading={carregando}
          error={erro}
          onChange={setConsulta}
          onRetry={() => setTentativa((v) => v + 1)}
          empty={
            <EmptyState
              title={
                busca
                  ? "Nenhum resultado para a busca"
                  : "Nenhum cadastro encontrado"
              }
            />
          }
          toolbar={
            <SearchInput
              defaultValue={busca}
              label={"Buscar em " + config.titulo}
              placeholder={"Buscar " + config.singular}
              loading={carregando}
              onSearch={(texto) => {
                setBusca(texto.trim());
                setConsulta((v) => ({ ...v, page: 1 }));
              }}
            />
          }
        />
      )}
      <Sheet
        open={Boolean(selecionado)}
        onOpenChange={(aberto) => {
          if (!aberto && !ocupado) setSelecionado(undefined);
        }}
      >
        <SheetContent
          side="right"
          className="w-full overflow-y-auto sm:w-[70vw] sm:max-w-2xl"
          onCloseAutoFocus={(e) => {
            if (gatilho.current?.isConnected) {
              e.preventDefault();
              gatilho.current.focus();
            }
          }}
        >
          <SheetHeader>
            <SheetTitle>
              {selecionado === "novo"
                ? config.novo
                : (podeEditar ? "Editar " : "Visualizar ") + config.singular}
            </SheetTitle>
            <SheetDescription>{config.titulo}</SheetDescription>
          </SheetHeader>
          {selecionado && (
            <Detalhe
              key={selecionado}
              secao={secao}
              id={selecionado}
              podeEditar={
                selecionado === "novo"
                  ? Boolean(dados?.acoes.criar)
                  : podeEditar
              }
              podeExcluir={Boolean(dados?.acoes.excluir)}
              onMutacao={setOcupado}
              onSalvo={(texto) => {
                setMensagem(texto);
                setSelecionado(undefined);
                setTentativa((v) => v + 1);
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
}: Omit<Parameters<typeof FormularioCadastro>[0], "registro"> & {
  id: string;
}) {
  const [registro, setRegistro] = useState<Linha>();
  const [erro, setErro] = useState<unknown>();
  const [tentativa, setTentativa] = useState(0);
  const { secao } = props;
  useEffect(() => {
    if (id === "novo") return;
    const ctrl = new AbortController();
    setErro(undefined);
    requisitar<Linha>(urlCadastro(secao) + "/" + id, { signal: ctrl.signal })
      .then((linha) => {
        if (!ctrl.signal.aborted) setRegistro(linha);
      })
      .catch((falha: unknown) => {
        if (!ctrl.signal.aborted) setErro(falha);
      });
    return () => ctrl.abort();
  }, [id, secao, tentativa]);
  if (negado(erro)) return <NoPermissionState />;
  if (erro)
    return (
      <ErrorState
        description={erro instanceof Error ? erro.message : undefined}
        onRetry={() => setTentativa((v) => v + 1)}
      />
    );
  if (!registro && id !== "novo") return <LoadingState />;
  return <FormularioCadastro {...props} registro={registro} />;
}
