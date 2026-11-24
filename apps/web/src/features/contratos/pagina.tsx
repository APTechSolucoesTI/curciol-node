"use client";

import {
  Button,
  ConfigurableTable,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Input,
  PageContainer,
  PageHeader,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  type ColunaDef,
  type TableQuery,
} from "@curciol/ui";
import { Eye, Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Dados,
  EstadoConsulta,
  dataVisivel,
  usarAcao,
  usarDados,
  usarVersao,
} from "../processos/comum";
import {
  base,
  BuscaPessoa,
  Campo,
  Cartao,
  enviar,
  Modelos,
  rotulosStatus,
  Selecao,
  type Acoes,
  type Detalhe,
  type Documento,
  type Opcao,
  type Opcoes,
  type Pagamento,
  type Registro,
} from "./comum";
import { FormContrato } from "./formulario";
import { FinanceiroContrato } from "./financeiro";

const visibilidadeStatus = (registro: Registro) =>
  registro.statusNome ||
  (registro.status && rotulosStatus[registro.status]) ||
  "Sem status";
const simbolo = (valor?: string | null) =>
  valor ? "R$ " + valor.replace(".", ",") : "—";

function TextoColuna({ texto }: { texto?: string | null }) {
  return (
    <span className="block max-w-48 truncate" title={texto || undefined}>
      {texto || "—"}
    </span>
  );
}

export function HistoricoDocumento({
  itens,
  caminho,
  invalidar,
}: {
  itens: Documento[];
  caminho: string;
  invalidar?: (id: string) => void;
}) {
  if (!itens.length) return <EmptyState title="Nenhum documento gerado" />;
  return (
    <ul className="grid gap-2">
      {itens.map((item) => (
        <li
          key={item.id}
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3"
        >
          <div>
            <p className="text-sm font-semibold">
              {item.nome ?? "Documento gerado"}
            </p>
            <p className="text-sm text-muted-foreground">
              {dataVisivel(item.dtPreenchimento)}
              {item.invalidadoEm ? " · Invalidado" : ""}
            </p>
          </div>
          {!item.invalidadoEm && (
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline">
                <a href={base + caminho + "/" + item.id + "/docx"}>
                  Baixar Word
                </a>
              </Button>
              {item.arquivoPdfId && (
                <Button asChild variant="outline">
                  <a href={base + caminho + "/" + item.id + "/pdf"}>
                    Baixar PDF
                  </a>
                </Button>
              )}
              {invalidar && (
                <Button
                  variant="ghost"
                  className="text-destructive"
                  onClick={() => invalidar(item.id)}
                >
                  Invalidar
                </Button>
              )}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

function ModalDocumentos({
  registro,
  fechar,
  carregar,
}: {
  registro: Detalhe;
  fechar: () => void;
  carregar: () => void;
}) {
  const [modelos, setModelos] = useState<string[]>([]);
  const [representantes, setRepresentantes] = useState<string[]>([]);
  const acao = usarAcao();
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) fechar();
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Adicionar documentos</DialogTitle>
          <DialogDescription>Contrato {registro.numero}</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void acao.executar(async () => {
              await enviar("registro/" + registro.id + "/documentos", {
                modelosIds: modelos.length ? modelos : undefined,
                usarRepresentantesIds: representantes,
              });
              carregar();
              fechar();
            }, "Documentos gerados.");
          }}
        >
          <Modelos
            origem="modelos-contrato"
            selecao={modelos}
            selecionar={setModelos}
          />
          {new Set(registro.clientes.map(({ tipo }) => tipo)).size === 1 &&
            registro.clientes
              .filter((item) => item.representantePrincipal)
              .map((item) => (
                <label
                  key={item.clienteId}
                  className="flex items-center gap-2 text-sm"
                >
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    checked={representantes.includes(item.clienteId)}
                    onChange={(e) =>
                      setRepresentantes(
                        e.target.checked
                          ? [...representantes, item.clienteId]
                          : representantes.filter(
                              (id) => id !== item.clienteId,
                            ),
                      )
                    }
                  />
                  Usar {item.representantePrincipal} como representante de{" "}
                  {item.nome}
                </label>
              ))}
          {acao.feedback}
          <Button type="submit" disabled={acao.ocupado}>
            Gerar documentos
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ModalVinculo({
  registro,
  fechar,
  carregar,
}: {
  registro: Detalhe;
  fechar: () => void;
  carregar: () => void;
}) {
  const [busca, setBusca] = useState("");
  const [termo, setTermo] = useState("");
  const [versao, recarregar] = usarVersao();
  const consulta = usarDados<
    { id: string; numero: string | null; descricao: string | null }[]
  >(base + "opcoes/processos?busca=" + encodeURIComponent(termo), versao);
  const acao = usarAcao();
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) fechar();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Vincular processo</DialogTitle>
          <DialogDescription>
            Busque pelo número ou pela descrição.
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setTermo(busca);
            recarregar();
          }}
        >
          <Campo nome="Buscar processo">
            <Input value={busca} onChange={(e) => setBusca(e.target.value)} />
          </Campo>
          <Button type="submit">Buscar</Button>
        </form>
        <EstadoConsulta consulta={consulta} carregar={recarregar}>
          {(itens) =>
            itens.length ? (
              <ul className="max-h-56 overflow-auto">
                {itens.map((item) => (
                  <li key={item.id}>
                    <Button
                      variant="ghost"
                      className="w-full justify-start"
                      disabled={acao.ocupado}
                      onClick={() =>
                        void acao.executar(async () => {
                          await enviar(
                            "registro/" + registro.id + "/vincular",
                            { processoId: item.id },
                          );
                          carregar();
                          fechar();
                        })
                      }
                    >
                      {item.numero || item.descricao || "Processo " + item.id}
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="Nenhum processo encontrado" />
            )
          }
        </EstadoConsulta>
        {acao.feedback}
      </DialogContent>
    </Dialog>
  );
}

function ModalAcao({
  titulo,
  texto,
  acao,
  fechar,
  confirmar,
  destrutiva,
}: {
  titulo: string;
  texto: string;
  acao?: string;
  fechar: () => void;
  confirmar: () => Promise<void>;
  destrutiva?: boolean;
}) {
  const estado = usarAcao();
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !estado.ocupado) fechar();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
          <DialogDescription>{texto}</DialogDescription>
        </DialogHeader>
        {estado.feedback}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={estado.ocupado} onClick={fechar}>
            Cancelar
          </Button>
          <Button
            variant={destrutiva ? "destructive" : "default"}
            disabled={estado.ocupado}
            onClick={() =>
              void estado.executar(async () => {
                await confirmar();
                fechar();
              })
            }
          >
            {acao ?? "Confirmar"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ModalStatus({
  registro,
  fechar,
  carregar,
}: {
  registro: Detalhe;
  fechar: () => void;
  carregar: () => void;
}) {
  const [status, setStatus] = useState(registro.status ?? "gerado");
  const acao = usarAcao();
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) fechar();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Alterar status</DialogTitle>
          <DialogDescription>Contrato {registro.numero}</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void acao.executar(async () => {
              await enviar("registro/" + registro.id + "/status", { status });
              carregar();
              fechar();
            });
          }}
        >
          <Campo nome="Status do contrato">
            <Selecao
              value={status}
              onChange={(e) => setStatus(e.target.value as typeof status)}
            >
              {Object.entries(rotulosStatus).map(([id, nome]) => (
                <option key={id} value={id}>
                  {nome}
                </option>
              ))}
            </Selecao>
          </Campo>
          {acao.feedback}
          <Button type="submit" disabled={acao.ocupado}>
            Salvar status
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function FichaContrato({
  registro,
  acoes,
  recarregar,
  remover,
}: {
  registro: Detalhe;
  acoes: Acoes;
  recarregar: () => void;
  remover: () => void;
}) {
  const [modal, setModal] = useState<
    "status" | "excluir" | "documentos" | "vincular" | "pre-processo" | null
  >(null);
  const [invalidar, setInvalidar] = useState<string>();
  const [desvincular, setDesvincular] = useState<string>();
  const [financeiro, setFinanceiro] = useState<{
    item: Pagamento;
    tipo: "gerar" | "desfazer";
  }>();
  const [editar, setEditar] = useState(false);
  const opcoes = usarDados<Opcoes>(editar ? base + "opcoes" : undefined);
  const caminho = "registro/" + registro.id;
  if (editar)
    return (
      <div className="grid gap-4">
        <div>
          <Button variant="outline" onClick={() => setEditar(false)}>
            Voltar à ficha
          </Button>
        </div>
        <EstadoConsulta consulta={opcoes} carregar={recarregar}>
          {(dados) => (
            <FormContrato
              opcoes={dados}
              inicial={registro}
              podeStatus={acoes.status}
              podeRepasses={acoes.repasses}
              aoSalvar={() => {
                setEditar(false);
                recarregar();
              }}
            />
          )}
        </EstadoConsulta>
      </div>
    );
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-2">
        {acoes.editar && (
          <Button variant="outline" onClick={() => setEditar(true)}>
            <Pencil size={16} /> Editar contrato
          </Button>
        )}
        {acoes.status && (
          <Button variant="outline" onClick={() => setModal("status")}>
            Alterar status
          </Button>
        )}
        {acoes.excluir && (
          <Button
            variant="ghost"
            className="text-destructive"
            onClick={() => setModal("excluir")}
          >
            <Trash2 size={16} /> Excluir contrato
          </Button>
        )}
      </div>
      <Tabs defaultValue="dados">
        <TabsList className="flex h-auto w-fit max-w-full flex-wrap justify-start">
          <TabsTrigger value="dados">Dados</TabsTrigger>
          <TabsTrigger value="pagamentos">Pagamentos</TabsTrigger>
          <TabsTrigger value="documentos">Documentos</TabsTrigger>
          <TabsTrigger value="processos">Processos</TabsTrigger>
        </TabsList>
        <TabsContent value="dados" className="grid gap-4">
          <Dados
            campos={[
              ["Número", <span className="font-mono">{registro.numero}</span>],
              ["Status", visibilidadeStatus(registro)],
              [
                "Objeto do contrato",
                <span className="whitespace-pre-wrap">{registro.objeto}</span>,
              ],
              ["Cadastro", dataVisivel(registro.criadoEm)],
            ]}
          />
          <section className="grid gap-2">
            <h3 className="text-base font-semibold">Clientes</h3>
            {registro.clientes.length ? (
              <ul className="grid gap-2">
                {registro.clientes.map((item, i) => (
                  <li
                    key={item.clienteId + "-" + i}
                    className="flex justify-between gap-3 rounded-md border border-border p-3 text-sm"
                  >
                    <span>{item.nome}</span>
                    <span>
                      {item.percentual
                        ? Number(item.percentual).toLocaleString("pt-BR") + "%"
                        : "—"}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="Nenhum cliente vinculado" />
            )}
          </section>
          {registro.repasses.length > 0 && (
            <section className="grid gap-2">
              <h3 className="text-base font-semibold">Repasse</h3>
              <Dados
                campos={registro.repasses.map((r) => [
                  r.nome,
                  r.percentual
                    ? Number(r.percentual).toLocaleString("pt-BR") + "%"
                    : "—",
                ])}
              />
            </section>
          )}
        </TabsContent>
        <TabsContent value="pagamentos">
          {registro.pagamentos.length ? (
            <ul className="grid gap-3">
              {registro.pagamentos.map((item) => (
                <li
                  key={item.id}
                  className="grid gap-2 rounded-lg border border-border bg-card p-4"
                >
                  <p className="text-sm font-semibold">
                    {simbolo(item.valor)} · {item.numeroParcelas ?? 1}{" "}
                    parcela(s)
                  </p>
                  <p className="whitespace-pre-wrap text-sm">
                    {item.descritivo || "Pagamento sem descritivo"}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    Saldo {simbolo(item.saldo)}
                  </p>
                  {(item.status === "gerado" ||
                    item.status === "gerado_com_saldo") && (
                    <div className="text-sm font-medium">
                      {registro.contaReceberId ? (
                        <Link
                          className="text-primary underline underline-offset-4"
                          href={`/financeiro/contas-a-receber?contaId=${registro.contaReceberId}`}
                        >
                          {item.status === "gerado"
                            ? "Gerado · Abrir conta a receber"
                            : "Gerado com saldo · Abrir conta a receber"}
                        </Link>
                      ) : item.status === "gerado" ? (
                        "Gerado"
                      ) : (
                        "Gerado com saldo"
                      )}
                    </div>
                  )}
                  {acoes.financeiro && (
                    <div className="flex flex-wrap gap-2">
                      {registro.status !== "cancelado" &&
                        item.status !== "gerado" &&
                        item.valor && (
                          <Button
                            variant="outline"
                            onClick={() =>
                              setFinanceiro({ item, tipo: "gerar" })
                            }
                          >
                            Gerar financeiro
                          </Button>
                        )}
                      {(item.status === "gerado" ||
                        item.status === "gerado_com_saldo") && (
                        <Button
                          variant="outline"
                          onClick={() =>
                            setFinanceiro({ item, tipo: "desfazer" })
                          }
                        >
                          Desfazer financeiro
                        </Button>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="Nenhum pagamento cadastrado" />
          )}
        </TabsContent>
        <TabsContent value="documentos" className="grid gap-4">
          {acoes.editar && (
            <div>
              <Button variant="outline" onClick={() => setModal("documentos")}>
                <Plus size={16} /> Adicionar documentos
              </Button>
            </div>
          )}
          <HistoricoDocumento
            itens={registro.documentos}
            caminho={caminho + "/documentos"}
            invalidar={acoes.invalidar ? setInvalidar : undefined}
          />
        </TabsContent>
        <TabsContent value="processos" className="grid gap-3">
          {acoes.editar && acoes.processos && (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setModal("vincular")}>
                Vincular processo
              </Button>
              <Button
                variant="outline"
                onClick={() => setModal("pre-processo")}
              >
                Criar pré-processo
              </Button>
            </div>
          )}
          {registro.processos.length ? (
            <ul className="grid gap-2">
              {registro.processos.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3"
                >
                  <span className="text-sm">
                    {item.numero || item.descricao || "Processo " + item.id}
                  </span>
                  {acoes.editar && acoes.processos && (
                    <Button
                      variant="ghost"
                      onClick={() => setDesvincular(item.id)}
                    >
                      Desvincular
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="Nenhum processo vinculado" />
          )}
        </TabsContent>
      </Tabs>
      {modal === "status" && (
        <ModalStatus
          registro={registro}
          fechar={() => setModal(null)}
          carregar={recarregar}
        />
      )}
      {modal === "documentos" && (
        <ModalDocumentos
          registro={registro}
          fechar={() => setModal(null)}
          carregar={recarregar}
        />
      )}
      {modal === "vincular" && (
        <ModalVinculo
          registro={registro}
          fechar={() => setModal(null)}
          carregar={recarregar}
        />
      )}
      {modal === "excluir" && (
        <ModalAcao
          titulo="Excluir contrato"
          texto="Contratos com documentos ou financeiro são cancelados e permanecem no histórico."
          destrutiva
          fechar={() => setModal(null)}
          confirmar={async () => {
            const resultado = await enviar(caminho + "/excluir", {
              confirmado: true,
            });
            if (resultado) recarregar();
            else remover();
          }}
        />
      )}
      {modal === "pre-processo" && (
        <ModalAcao
          titulo="Criar pré-processo"
          texto="Os clientes e a classificação do contrato serão vinculados ao pré-processo."
          fechar={() => setModal(null)}
          confirmar={async () => {
            await enviar(caminho + "/pre-processo");
            recarregar();
          }}
        />
      )}
      {invalidar && (
        <ModalAcao
          titulo="Invalidar documento"
          texto="A invalidação registra autoria e data e encerra o acesso aos arquivos."
          destrutiva
          fechar={() => setInvalidar(undefined)}
          confirmar={async () => {
            await enviar(caminho + "/documentos/" + invalidar + "/invalidar");
            recarregar();
          }}
        />
      )}
      {desvincular && (
        <ModalAcao
          titulo="Desvincular processo"
          texto="A operação remove o vínculo do processo com este contrato."
          fechar={() => setDesvincular(undefined)}
          confirmar={async () => {
            await enviar(caminho + "/desvincular/" + desvincular, {
              confirmado: true,
            });
            recarregar();
          }}
        />
      )}
      {financeiro && (
        <FinanceiroContrato
          registro={registro}
          pagamento={financeiro.item}
          tipo={financeiro.tipo}
          acoes={acoes}
          carregar={recarregar}
          fechar={() => setFinanceiro(undefined)}
        />
      )}
    </div>
  );
}

export function PaginaContratos({
  acoes,
  inicial,
}: {
  acoes: Acoes;
  inicial?: string;
}) {
  const [versao, recarregar] = usarVersao();
  const [busca, setBusca] = useState("");
  const [termo, setTermo] = useState("");
  const [situacao, setSituacao] = useState("");
  const [parceiro, setParceiro] = useState("");
  const [termoParceiro, setTermoParceiro] = useState("");
  const [area, setArea] = useState("");
  const [assunto, setAssunto] = useState("");
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const [pagina, setPagina] = useState<TableQuery>({ page: 1, pageSize: 10 });
  const [contratoId, setContratoId] = useState(inicial);
  const [novo, setNovo] = useState(false);
  const router = useRouter();
  useEffect(() => {
    const handle = setTimeout(() => {
      setTermo(busca.trim());
      setTermoParceiro(parceiro.trim());
      setPagina((p) => ({ ...p, page: 1 }));
    }, 300);
    return () => clearTimeout(handle);
  }, [busca, parceiro]);
  const params = new URLSearchParams({
    busca: termo,
    pagina: String(pagina.page),
    porPagina: String(pagina.pageSize),
  });
  if (situacao) params.set("status", situacao);
  if (termoParceiro) params.set("buscaParceiro", termoParceiro);
  if (area) params.set("areaId", area);
  if (assunto) params.set("assuntoId", assunto);
  if (pagina.sort) params.set("ordenacao", pagina.sort);
  if (pagina.dir) params.set("direcao", pagina.dir);
  const paramsExportacao = new URLSearchParams(params);
  paramsExportacao.delete("pagina");
  paramsExportacao.delete("porPagina");
  const lista = usarDados<{ items: Registro[]; total: number }>(
    base + "registro?" + params,
    versao,
    true,
  );
  const ficha = usarDados<Detalhe>(
    contratoId ? base + "registro/" + contratoId : undefined,
    versao,
  );
  const opcoes = usarDados<Opcoes>(
    novo || filtrosAbertos ? base + "opcoes" : undefined,
    versao,
  );
  const filtrosAtivos = [busca, situacao, parceiro, area, assunto].filter(
    Boolean,
  ).length;
  const abrir = (id: string) => {
    setContratoId(id);
    router.replace("/contratos?contrato=" + id, { scroll: false });
  };
  const fechar = () => {
    setContratoId(undefined);
    router.replace("/contratos", { scroll: false });
  };
  const colunas: ColunaDef<Registro>[] = [
    {
      id: "acoes",
      header: "Ações",
      enableSorting: false,
      cell: ({ row }) => (
        <Button
          size="icon"
          variant="ghost"
          aria-label={"Visualizar contrato " + row.original.numero}
          onClick={() => abrir(row.original.id)}
        >
          <Eye size={16} />
        </Button>
      ),
    },
    {
      id: "numero",
      accessorKey: "numero",
      header: "Número",
      identificadora: true,
      enableSorting: true,
      cell: ({ row }) => (
        <button
          type="button"
          className="font-mono font-semibold text-primary hover:underline"
          onClick={() => abrir(row.original.id)}
        >
          {row.original.numero}
        </button>
      ),
    },
    {
      id: "objeto",
      accessorKey: "objeto",
      header: "Objeto",
      enableSorting: true,
      cell: ({ row }) => (
        <span className="block max-w-80 truncate" title={row.original.objeto}>
          {row.original.objeto}
        </span>
      ),
    },
    {
      id: "clientes",
      header: "Clientes",
      enableSorting: false,
      cell: ({ row }) => (
        <TextoColuna texto={row.original.clientesNomes?.join(", ")} />
      ),
    },
    {
      id: "assunto",
      header: "Assunto",
      enableSorting: false,
      cell: ({ row }) => <TextoColuna texto={row.original.assuntoNome} />,
    },
    {
      id: "status",
      accessorKey: "status",
      header: "Status",
      enableSorting: true,
      cell: ({ row }) => visibilidadeStatus(row.original),
    },
    {
      id: "criado",
      accessorKey: "criadoEm",
      header: "Cadastro",
      enableSorting: true,
      cell: ({ row }) => dataVisivel(row.original.criadoEm),
    },
  ];
  if (acoes.repasses)
    colunas.push({
      id: "parceiros",
      header: "Parceiros",
      enableSorting: false,
      cell: ({ row }) => (
        <TextoColuna texto={row.original.parceirosNomes?.join(", ")} />
      ),
    });
  return (
    <PageContainer>
      <PageHeader
        title="Contratos"
        actions={
          <div className="flex flex-wrap gap-2">
            {acoes.exportar && (
              <details className="relative rounded-md border border-border px-3 py-2 text-sm">
                <summary className="cursor-pointer font-medium">
                  Exportar
                </summary>
                <div className="mt-2 flex flex-wrap gap-2">
                  {(["csv", "xlsx", "pdf", "xml"] as const).map((formato) => (
                    <Button key={formato} asChild variant="outline" size="sm">
                      <a
                        href={
                          base +
                          "exportacao?" +
                          paramsExportacao +
                          "&formato=" +
                          formato
                        }
                      >
                        {formato.toUpperCase()}
                      </a>
                    </Button>
                  ))}
                </div>
              </details>
            )}
            {acoes.criar && (
              <Button variant="outline" onClick={() => setNovo(true)}>
                <Plus size={16} /> Cadastrar contrato
              </Button>
            )}
            {acoes.gerar && (
              <Button asChild>
                <Link href="/contratos/gerar">Gerar contrato</Link>
              </Button>
            )}
          </div>
        }
      />
      <ConfigurableTable
        listKey="contratos-registro"
        columns={colunas}
        onChange={setPagina}
        data={{
          itens: lista.dados?.items ?? [],
          total: lista.dados?.total ?? 0,
          page: pagina.page,
          pageSize: pagina.pageSize,
        }}
        loading={lista.carregando}
        error={lista.erro}
        ariaLabel="Contratos"
        onRetry={recarregar}
        empty={
          <EmptyState
            title={
              filtrosAtivos
                ? "Nenhum contrato encontrado"
                : "Nenhum contrato cadastrado"
            }
          />
        }
        toolbar={
          <div className="flex w-full flex-wrap items-end gap-2">
            <Campo nome="Buscar contratos">
              <Input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar nº, objeto ou cliente…"
              />
            </Campo>
            <Campo nome="Status">
              <Selecao
                value={situacao}
                onChange={(e) => {
                  setSituacao(e.target.value);
                  setPagina({ ...pagina, page: 1 });
                }}
              >
                <option value="">Todos</option>
                {Object.entries(rotulosStatus).map(([id, nome]) => (
                  <option key={id} value={id}>
                    {nome}
                  </option>
                ))}
              </Selecao>
            </Campo>
            <details
              className="rounded-md border border-border p-2"
              onToggle={(e) => setFiltrosAbertos(e.currentTarget.open)}
            >
              <summary className="cursor-pointer text-sm font-medium">
                Mais filtros
              </summary>
              <div className="mt-2 grid gap-2">
                {acoes.repasses && (
                  <Campo nome="Buscar parceiro">
                    <Input
                      value={parceiro}
                      onChange={(e) => setParceiro(e.target.value)}
                    />
                  </Campo>
                )}
                <EstadoConsulta consulta={opcoes} carregar={recarregar}>
                  {(dados) => (
                    <>
                      <Campo nome="Área">
                        <Selecao
                          value={area}
                          onChange={(e) => {
                            setArea(e.target.value);
                            setAssunto("");
                            setPagina({ ...pagina, page: 1 });
                          }}
                        >
                          <option value="">Todas</option>
                          {dados.areas.map(({ id, nome }) => (
                            <option key={id} value={id}>
                              {nome}
                            </option>
                          ))}
                        </Selecao>
                      </Campo>
                      <Campo nome="Assunto">
                        <Selecao
                          value={assunto}
                          onChange={(e) => {
                            setAssunto(e.target.value);
                            setPagina({ ...pagina, page: 1 });
                          }}
                        >
                          <option value="">Todos</option>
                          {dados.assuntos
                            .filter(({ areaId }) => !area || areaId === area)
                            .map(({ id, nome }) => (
                              <option key={id} value={id}>
                                {nome}
                              </option>
                            ))}
                        </Selecao>
                      </Campo>
                    </>
                  )}
                </EstadoConsulta>
              </div>
            </details>
            {filtrosAtivos > 0 && (
              <Button
                variant="outline"
                onClick={() => {
                  setBusca("");
                  setSituacao("");
                  setParceiro("");
                  setArea("");
                  setAssunto("");
                  setPagina({ ...pagina, page: 1 });
                }}
              >
                Limpar filtros ({filtrosAtivos})
              </Button>
            )}
          </div>
        }
      />
      {contratoId && (
        <Sheet
          open
          onOpenChange={(v) => {
            if (!v) fechar();
          }}
        >
          <SheetContent className="w-full overflow-y-auto p-4 sm:max-w-4xl sm:p-6">
            <SheetHeader className="mb-4 px-0">
              <SheetTitle>{ficha.dados?.numero ?? "Contrato"}</SheetTitle>
              <SheetDescription>Ficha do contrato</SheetDescription>
            </SheetHeader>
            <EstadoConsulta consulta={ficha} carregar={recarregar}>
              {(registro) => (
                <FichaContrato
                  registro={registro}
                  acoes={acoes}
                  recarregar={recarregar}
                  remover={() => {
                    fechar();
                    recarregar();
                  }}
                />
              )}
            </EstadoConsulta>
          </SheetContent>
        </Sheet>
      )}
      {novo && (
        <Dialog open onOpenChange={setNovo}>
          <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
            <DialogHeader>
              <DialogTitle>Cadastrar contrato</DialogTitle>
              <DialogDescription>
                Informe os dados e selecione os clientes.
              </DialogDescription>
            </DialogHeader>
            <EstadoConsulta consulta={opcoes} carregar={recarregar}>
              {(dados) => (
                <FormContrato
                  opcoes={dados}
                  podeStatus={acoes.status}
                  podeRepasses={acoes.repasses}
                  aoSalvar={({ id }) => {
                    setNovo(false);
                    recarregar();
                    abrir(id);
                  }}
                />
              )}
            </EstadoConsulta>
          </DialogContent>
        </Dialog>
      )}
    </PageContainer>
  );
}

export function PaginaAvulsos({ criar }: { criar: boolean }) {
  const [versao, recarregar] = usarVersao();
  const [clientes, setClientes] = useState<{ id: string; nome: string }[]>([]);
  const [modelos, setModelos] = useState<string[]>([]);
  const [objeto, setObjeto] = useState("");
  const [validade, setValidade] = useState("");
  const consulta = usarDados<Documento[]>(base + "avulsos", versao);
  const acao = usarAcao();
  return (
    <PageContainer>
      <PageHeader title="Documentos avulsos" />
      {criar && (
        <Cartao>
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void acao.executar(async () => {
                await enviar("avulsos", {
                  modelosIds: modelos,
                  clienteIds: clientes.map(({ id }) => id),
                  objeto,
                  dataValidade: validade || null,
                });
                recarregar();
              }, "Documentos gerados.");
            }}
          >
            <Modelos
              origem="avulsos"
              selecao={modelos}
              selecionar={setModelos}
            />
            <SelecionarClienteAvulso
              clientes={clientes}
              setClientes={setClientes}
            />
            <Campo nome="Objeto">
              <Input
                value={objeto}
                onChange={(e) => setObjeto(e.target.value)}
              />
            </Campo>
            <Campo nome="Data de validade">
              <Input
                type="date"
                value={validade}
                onChange={(e) => setValidade(e.target.value)}
              />
            </Campo>
            {acao.feedback}
            <Button
              className="justify-self-start"
              type="submit"
              disabled={acao.ocupado || !clientes.length || !modelos.length}
            >
              Gerar documentos
            </Button>
          </form>
        </Cartao>
      )}
      <section className="grid gap-3">
        <h2 className="text-lg font-semibold">Histórico</h2>
        <EstadoConsulta consulta={consulta} carregar={recarregar}>
          {(itens) => <HistoricoDocumento itens={itens} caminho="avulsos" />}
        </EstadoConsulta>
      </section>
    </PageContainer>
  );
}

function SelecionarClienteAvulso({
  clientes,
  setClientes,
}: {
  clientes: Opcao[];
  setClientes: (itens: Opcao[]) => void;
}) {
  return (
    <div className="grid gap-2">
      <BuscaPessoa
        adicionar={(item) => setClientes([...clientes, item])}
        excluidos={clientes.map(({ id }) => id)}
      />
      {clientes.map((item) => (
        <Button
          key={item.id}
          variant="outline"
          type="button"
          className="justify-self-start"
          onClick={() =>
            setClientes(clientes.filter(({ id }) => id !== item.id))
          }
        >
          Remover {item.nome}
        </Button>
      ))}
    </div>
  );
}
