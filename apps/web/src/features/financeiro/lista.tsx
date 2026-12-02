"use client";

import {
  catalogoFinanceiro,
  type RecursoFinanceiro,
} from "@curciol/shared/financeiro";
import {
  Button,
  Checkbox,
  ConfigurableTable,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Label,
  NoPermissionState,
  PageContainer,
  PageHeader,
  SearchInput,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  StatusBadge,
  Input,
  type ColunaDef,
  type TableQuery,
} from "@curciol/ui";
import { Eye, Filter, Plus, Undo2 } from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type MouseEvent,
} from "react";
import { ContaDetalhes, ContaFormulario, moeda, type Acoes } from "./contas";
import {
  classesSelect,
  decimal,
  eraNegado,
  EstadoFinanceiro,
  texto,
  useFinanceiro,
  type OpcoesFinanceiras,
  type Registro,
} from "./formularios";
import { OperacaoGeral, tituloAcao, type AcaoLista } from "./operacoes";

type Dados = {
  itens: Registro[];
  total: number;
  page: number;
  pageSize: number;
  acoes: Acoes;
};
type Filtros = Record<string, string | string[]>;
const inicial: TableQuery = { page: 1, pageSize: 10 };
const rotulosStatus: Record<string, string> = {
  aberta: "Em aberto",
  vencida: "Vencidas",
  a_vencer: "A vencer",
  quitada: "Quitadas",
  cancelada: "Canceladas",
  compensado: "Compensado",
  pendente: "Pendente",
  estornado: "Estornado",
};
const datas = {
  compensacao: "Compensação",
  lancamento: "Lançamento",
  previsao: "Previsão",
};
function representarData(dado: unknown) {
  return typeof dado === "string" && dado
    ? dado.split("T")[0].split("-").reverse().join("/")
    : "—";
}

function parametros(consulta: TableQuery, busca: string, filtros: Filtros) {
  const q = new URLSearchParams({
    page: String(consulta.page),
    pageSize: String(consulta.pageSize),
  });
  if (busca) q.set("q", busca);
  if (consulta.sort) q.set("sort", consulta.sort);
  if (consulta.dir) q.set("dir", consulta.dir);
  for (const [chave, valor] of Object.entries(filtros)) {
    for (const item of Array.isArray(valor) ? valor : [valor])
      if (item) q.append(chave, item);
  }
  return q.toString();
}

function FiltroFinanceiro({
  extrato,
  valores,
  opcoes,
  aoAplicar,
  aoFechar,
}: {
  extrato: boolean;
  valores: Filtros;
  opcoes: OpcoesFinanceiras;
  aoAplicar: (f: Filtros) => void;
  aoFechar: () => void;
}) {
  const [filtros, setFiltros] = useState(valores);
  const campos = extrato
    ? [
        {
          chave: "porData",
          label: "Tipo de data",
          opcoes: Object.entries(datas).map(([id, nome]) => ({ id, nome })),
        },
        {
          chave: "caixaId",
          label: "Contas-caixa",
          opcoes: opcoes.caixas,
          multiplo: true,
        },
        {
          chave: "tipoId",
          label: "Tipos de movimento",
          opcoes: opcoes.tiposExtrato,
          multiplo: true,
        },
        { chave: "entrada", label: "Valor da entrada" },
        { chave: "saida", label: "Valor da saída" },
      ]
    : [
        { chave: "categoriaId", label: "Categoria", opcoes: opcoes.categorias },
        { chave: "caixaId", label: "Conta-caixa", opcoes: opcoes.caixas },
        { chave: "requisicaoId", label: "Número da requisição" },
      ];
  const lista: {
    chave: string;
    label: string;
    opcoes?: { id: string; nome: string }[];
    multiplo?: boolean;
    tipo?: string;
  }[] = [
    ...campos,
    { chave: "pessoaId", label: "Pessoa", opcoes: opcoes.pessoas },
    { chave: "processoId", label: "Código do processo" },
    { chave: "inicio", label: "Data inicial", tipo: "date" },
    { chave: "fim", label: "Data final", tipo: "date" },
  ];
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        const finais = Object.fromEntries(
          Object.entries(filtros).map(([k, v]) => [
            k,
            (k === "entrada" || k === "saida") && typeof v === "string"
              ? decimal(v)
              : v,
          ]),
        );
        aoAplicar(finais);
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {lista.map(({ chave, label, opcoes, tipo, multiplo }) => {
          const atual = filtros[chave];
          if (opcoes && multiplo)
            return (
              <fieldset key={chave} className="rounded-md border p-2">
                <legend className="px-1 text-sm font-medium">{label}</legend>
                <div className="max-h-32 space-y-1 overflow-y-auto">
                  {opcoes.map((o) => (
                    <label
                      key={o.id}
                      className="flex min-h-8 items-center gap-2 text-sm"
                    >
                      <input
                        type="checkbox"
                        checked={(Array.isArray(atual)
                          ? atual
                          : atual
                            ? [atual]
                            : []
                        ).includes(o.id)}
                        onChange={(e) => {
                          const base = Array.isArray(atual)
                            ? atual
                            : atual
                              ? [atual]
                              : [];
                          setFiltros({
                            ...filtros,
                            [chave]: e.target.checked
                              ? [...base, o.id]
                              : base.filter((id) => id !== o.id),
                          });
                        }}
                      />
                      {o.nome}
                    </label>
                  ))}
                  {!opcoes.length && (
                    <p className="text-xs text-muted-foreground">
                      Nenhuma opção disponível.
                    </p>
                  )}
                </div>
              </fieldset>
            );
          return (
            <Label key={chave} className="grid gap-1">
              <span>{label}</span>
              {opcoes ? (
                <select
                  value={typeof atual === "string" ? atual : ""}
                  className={classesSelect}
                  onChange={(e) =>
                    setFiltros({ ...filtros, [chave]: e.target.value })
                  }
                >
                  <option value="">
                    {chave === "porData" ? "Compensação" : "Todas"}
                  </option>
                  {opcoes.map((o) => (
                    <option value={o.id} key={o.id}>
                      {o.nome}
                    </option>
                  ))}
                </select>
              ) : (
                <Input
                  type={tipo ?? "text"}
                  value={typeof atual === "string" ? atual : ""}
                  className="min-h-11 lg:min-h-8"
                  onChange={(e) =>
                    setFiltros({ ...filtros, [chave]: e.target.value })
                  }
                />
              )}
            </Label>
          );
        })}
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={aoFechar}>
          Cancelar
        </Button>
        <Button type="submit">Aplicar filtros</Button>
      </div>
    </form>
  );
}

function acaoParaRegistro(row: Registro): AcaoLista {
  return row.loteId
    ? { nome: "lote", id: texto(row.loteId) }
    : { nome: "detalhe", id: row.id };
}

export function ListaFinanceira({
  recurso,
  titulo,
  caixaInicial,
  contaInicial,
}: {
  recurso: RecursoFinanceiro;
  titulo: string;
  caixaInicial?: string;
  contaInicial?: string;
}) {
  const url = "/api/financeiro/" + recurso;
  const tipo =
    recurso === "contas-a-pagar"
      ? "pagar"
      : recurso === "contas-a-receber"
        ? "receber"
        : undefined;
  const extrato = recurso === "extrato";
  const caixa = recurso === "contas-caixa";
  const [consulta, setConsulta] = useState(inicial);
  const [buscaAtiva, setBuscaAtiva] = useState("");
  const [filtros, setFiltros] = useState<Filtros>(
    caixaInicial ? { caixaId: caixaInicial } : {},
  );
  const [filtroAberto, setFiltroAberto] = useState(false);
  const [acao, setAcao] = useState<AcaoLista | undefined>(contaInicial ? { nome: "detalhe", id: contaInicial } : undefined);
  const [selecionados, setSelecionados] = useState<string[]>([]);
  const [versao, setVersao] = useState(0);
  const [mensagem, setMensagem] = useState("");
  const [agora, setAgora] = useState(() => Date.now());
  const gatilho = useRef<HTMLElement | null>(null);
  const prefixoFoco = useId();
  const buscar = (texto: string) => {
    setBuscaAtiva(texto);
    setConsulta((anterior) => ({ ...anterior, page: 1 }));
    setSelecionados([]);
  };
  const query = parametros(consulta, buscaAtiva, filtros);
  const { dados, erro, carregando, tentarNovamente } = useFinanceiro<Dados>(
    url + "?" + query,
    versao,
  );
  const opcoes = useFinanceiro<OpcoesFinanceiras>(
    acao || filtroAberto ? url + "/opcoes" : undefined,
    versao,
  );
  const ultimo = useFinanceiro<{
    lote: { id: string; criadoEm: string; acao: "quitar" | "compensar" };
    minutosRestantes: number;
  } | null>(tipo ? url + "/ultimo-lote" : undefined, versao);
  useEffect(() => {
    if (!ultimo.dados) return;
    const id = setInterval(() => setAgora(Date.now()), 15_000);
    return () => clearInterval(id);
  }, [ultimo.dados]);
  const acoes = dados?.acoes ?? {};
  const itens = dados?.itens ?? [];
  const habilitados = itens
    .filter((row) =>
      extrato
        ? !row.loteId && row.situacao !== "Estornado"
        : !row.historica && !row.cancelada,
    )
    .map((row) => row.id);
  const selecaoAtiva = Boolean(
    (tipo && (acoes.quitar || acoes.compensar)) ||
    (extrato && (acoes.compensar || acoes.descompensar)),
  );
  const abrir = useCallback((evento: MouseEvent<HTMLElement>, nova: AcaoLista) => {
    gatilho.current = evento.currentTarget;
    setAcao(nova);
  }, []);
  function restaurarFoco() {
    const anterior = gatilho.current;
    if (!anterior) return;
    requestAnimationFrame(() => {
      const atual = anterior.id
        ? document.getElementById(anterior.id)
        : anterior;
      atual?.focus();
    });
  }
  const fechar = () => {
    setAcao(undefined);
    restaurarFoco();
  };
  const atualizar = () => setVersao((v) => v + 1);
  const salvo = () => {
    fechar();
    atualizar();
    setSelecionados([]);
    setMensagem("Alteração salva.");
  };
  const trocarFiltros = (novos: Filtros) => {
    setFiltros(novos);
    setFiltroAberto(false);
    setConsulta((atual) => ({ ...atual, page: 1 }));
    setSelecionados([]);
  };
  const celulaRegistro = useCallback(
    ({ row, getValue }: { row: { original: Registro }; getValue: () => unknown }) => {
      const valor = getValue();
      return (
        <button
          type="button"
          id={prefixoFoco + "-registro-" + row.original.id}
          onClick={(e) => abrir(e, acaoParaRegistro(row.original))}
          className="min-h-11 text-left font-semibold hover:underline focus-visible:outline-2 focus-visible:outline-ring lg:min-h-8"
        >
          {typeof valor === "string" && valor
            ? valor
            : extrato && "Movimento " + row.original.id}
        </button>
      );
    },
    [abrir, extrato, prefixoFoco],
  );
  const celulaAcoes = useCallback(
    ({ row }: { row: { original: Registro } }) => (
      <Button
        id={prefixoFoco + "-acao-" + row.original.id}
        variant="ghost"
        size="icon"
        onClick={(e) => abrir(e, acaoParaRegistro(row.original))}
        aria-label={
          row.original.loteId
            ? "Ver lote " + row.original.loteId
            : "Visualizar registro " + row.original.id
        }
      >
        <Eye aria-hidden="true" />
      </Button>
    ),
    [abrir, prefixoFoco],
  );
  const colunas: ColunaDef<Registro>[] = [];
  if (selecaoAtiva)
    colunas.push({
      id: "selecao",
      rotulo: "Seleção",
      enableSorting: false,
      header: () => (
        <Checkbox
          aria-label="Selecionar página"
          disabled={!habilitados.length}
          checked={
            habilitados.length > 0 &&
            habilitados.every((id) => selecionados.includes(id))
              ? true
              : habilitados.some((id) => selecionados.includes(id))
                ? "indeterminate"
                : false
          }
          onCheckedChange={(checado) =>
            setSelecionados((atual) =>
              checado
                ? [...new Set([...atual, ...habilitados])]
                : atual.filter((id) => !habilitados.includes(id)),
            )
          }
        />
      ),
      cell: ({ row }) => (
        <Checkbox
          aria-label={"Selecionar registro " + row.original.id}
          disabled={!habilitados.includes(row.original.id)}
          checked={selecionados.includes(row.original.id)}
          onCheckedChange={(checado) =>
            setSelecionados((atual) =>
              checado
                ? [...new Set([...atual, row.original.id])]
                : atual.filter((id) => id !== row.original.id),
            )
          }
        />
      ),
    });
  if (tipo)
    colunas.push(
      { id: "id", accessorKey: "id", header: "Código" },
      {
        id: "descricao",
        accessorKey: "descricao",
        header: "Descrição",
        identificadora: true,
        cell: celulaRegistro,
      },
      { id: "pessoa", accessorKey: "pessoa", header: "Pessoa" },
      {
        id: "vencimento",
        accessorKey: "vencimento",
        header: "Vencimento",
        cell: ({ getValue }) => representarData(getValue()),
      },
      {
        id: "totalConta",
        accessorKey: "totalConta",
        header: "Total",
        numerica: true,
        cell: ({ getValue }) => moeda(getValue()),
      },
      {
        id: "situacao",
        header: "Situação",
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex flex-col items-start gap-1">
            <StatusBadge
              status={
                row.original.cancelada
                  ? "default"
                  : row.original.quitada
                    ? "success"
                    : "info"
              }
              label={
                row.original.cancelada
                  ? "Cancelada"
                  : row.original.quitada
                    ? "Quitada"
                    : "Em aberto"
              }
            />
            {row.original.historica === true && (
              <StatusBadge status="info" label="Histórica" />
            )}
          </div>
        ),
      },
    );
  else if (extrato)
    colunas.push(
      {
        id: "data",
        accessorKey: "data",
        header: "Data",
        cell: ({ getValue }) => representarData(getValue()),
      },
      {
        id: "descricao",
        accessorKey: "historico",
        header: "Histórico",
        identificadora: true,
        cell: celulaRegistro,
      },
      { id: "pessoa", accessorKey: "pessoa", header: "Pessoa" },
      {
        id: "caixa",
        accessorKey: "caixa",
        header: "Conta-caixa",
        enableSorting: false,
      },
      {
        id: "entrada",
        accessorKey: "entrada",
        header: "Entrada",
        numerica: true,
        enableSorting: false,
        cell: ({ getValue }) => moeda(getValue()),
      },
      {
        id: "saida",
        accessorKey: "saida",
        header: "Saída",
        numerica: true,
        enableSorting: false,
        cell: ({ getValue }) => moeda(getValue()),
      },
      {
        id: "situacao",
        accessorKey: "situacao",
        header: "Situação",
        enableSorting: false,
        cell: ({ row }) => (
          <StatusBadge
            status={
              row.original.situacao === "Compensado"
                ? "success"
                : row.original.situacao === "Estornado"
                  ? "default"
                  : "warning"
            }
            label={texto(row.original.situacao)}
          />
        ),
      },
    );
  else {
    colunas.push({
      id: "nome",
      accessorKey: "nome",
      header: "Nome",
      identificadora: true,
      cell: celulaRegistro,
    });
    if (caixa)
      colunas.push(
        {
          id: "saldo",
          accessorKey: "saldo",
          header: "Saldo compensado",
          numerica: true,
          cell: ({ getValue }) => moeda(getValue()),
        },
        {
          id: "saldoNaoCompensado",
          accessorKey: "saldoNaoCompensado",
          header: "Pendente",
          numerica: true,
          enableSorting: false,
          cell: ({ getValue }) => moeda(getValue()),
        },
        {
          id: "ativo",
          header: "Situação",
          enableSorting: false,
          cell: ({ row }) => (
            <StatusBadge
              label={row.original.ativo ? "Ativa" : "Inativa"}
              status={row.original.ativo ? "success" : "default"}
            />
          ),
        },
      );
    else if (catalogoFinanceiro(recurso))
      colunas.push({
        id: "codigo",
        accessorKey: "codigo",
        header: "Código",
        enableSorting: false,
      });
  }
  colunas.push({
    id: "acoes",
    header: "Ações",
    enableSorting: false,
    cell: celulaAcoes,
  });
  const tituloNovo = tituloAcao(recurso, "novo");
  const novo = extrato ? (
    <>
      <Button onClick={(e) => abrir(e, { nome: "entrada" })}>
        <Plus aria-hidden="true" /> Entrada
      </Button>
      <Button variant="outline" onClick={(e) => abrir(e, { nome: "saida" })}>
        Saída
      </Button>
      <Button
        variant="outline"
        onClick={(e) => abrir(e, { nome: "transferencia" })}
      >
        Transferência
      </Button>
    </>
  ) : (
    <Button onClick={(e) => abrir(e, { nome: "novo" })}>
      <Plus aria-hidden="true" /> {tituloNovo}
    </Button>
  );
  const quantidadeFiltros = Object.values(filtros).filter((v) =>
    Array.isArray(v) ? v.length : v,
  ).length;
  const ultimoLote = ultimo.dados?.lote;
  const minutos = ultimoLote
    ? Math.ceil((Date.parse(ultimoLote.criadoEm) + 1_800_000 - agora) / 60_000)
    : 0;
  const podeDesfazer =
    ultimoLote &&
    minutos > 0 &&
    (ultimoLote.acao === "quitar" ? acoes.desquitar : acoes.descompensar);
  return (
    <PageContainer>
      <PageHeader
        title={titulo}
        actions={
          acoes.criar ? (
            <div className="flex flex-wrap gap-2">{novo}</div>
          ) : undefined
        }
      />
      <p
        role="status"
        className={mensagem ? "text-sm text-muted-foreground" : "sr-only"}
      >
        {mensagem}
      </p>
      {eraNegado(erro) ? (
        <NoPermissionState />
      ) : (
        <ConfigurableTable
          listKey={"financeiro." + recurso}
          columns={colunas}
          data={
            dados ?? {
              itens: [],
              total: 0,
              page: consulta.page,
              pageSize: consulta.pageSize,
            }
          }
          onChange={setConsulta}
          loading={carregando}
          error={erro}
          onRetry={tentarNovamente}
          ariaLabel={titulo}
          getRowId={(row) => row.id}
          empty={
            <EmptyState
              title={
                buscaAtiva || quantidadeFiltros
                  ? "Nenhum resultado para os filtros"
                  : "Nenhum registro"
              }
            />
          }
          toolbar={
            <div className="flex flex-wrap items-center gap-2">
              <SearchInput
                onSearch={buscar}
                placeholder={
                  extrato
                    ? "Buscar no histórico…"
                    : tipo
                      ? "Nº, descrição ou pessoa…"
                      : "Buscar por nome…"
                }
              />
              {(tipo || extrato) && (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setFiltroAberto(true)}
                  >
                    <Filter aria-hidden="true" /> Filtros
                    {quantidadeFiltros ? " (" + quantidadeFiltros + ")" : ""}
                  </Button>
                  {Object.entries(rotulosStatus)
                    .filter(([k]) =>
                      extrato
                        ? ["compensado", "pendente", "estornado"].includes(k)
                        : [
                            "aberta",
                            "vencida",
                            "a_vencer",
                            "quitada",
                            "cancelada",
                          ].includes(k),
                    )
                    .map(([id, rotulo]) => {
                      const chave = extrato ? "situacao" : "status";
                      return (
                        <Button
                          key={id}
                          size="sm"
                          variant="outline"
                          aria-pressed={filtros[chave] === id}
                          onClick={() =>
                            trocarFiltros({
                              ...filtros,
                              [chave]: filtros[chave] === id ? "" : id,
                            })
                          }
                        >
                          {rotulo}
                        </Button>
                      );
                    })}
                  {quantidadeFiltros > 0 && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => trocarFiltros({})}
                    >
                      Limpar filtros ({quantidadeFiltros})
                    </Button>
                  )}
                </>
              )}
              {extrato && acoes.exportar && (
                <>
                  <Button size="sm" variant="outline" asChild>
                    <a href={url + "/relatorio/pdf?" + query}>Relatório PDF</a>
                  </Button>
                  <Button size="sm" variant="outline" asChild>
                    <a href={url + "/relatorio/xlsx?" + query}>
                      Relatório Excel
                    </a>
                  </Button>
                </>
              )}
              {selecionados.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 rounded-md border px-2">
                  <span className="text-sm">
                    {selecionados.length} selecionado(s)
                  </span>
                  {tipo && acoes.quitar && (
                    <Button
                      size="sm"
                      onClick={(e) =>
                        abrir(e, { nome: "quitar-lote", ids: selecionados })
                      }
                    >
                      Quitar selecionadas
                    </Button>
                  )}
                  {acoes.compensar && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={(e) =>
                        abrir(e, {
                          nome: tipo ? "compensar-lote" : "compensar",
                          ids: selecionados,
                        })
                      }
                    >
                      Compensar selecionadas
                    </Button>
                  )}
                  {extrato && acoes.descompensar && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={(e) =>
                        abrir(e, { nome: "descompensar", ids: selecionados })
                      }
                    >
                      Descompensar selecionadas
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setSelecionados([])}
                  >
                    Limpar seleção
                  </Button>
                </div>
              )}
              {podeDesfazer && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={(e) =>
                    abrir(e, { nome: "desfazer-lote", id: ultimoLote.id })
                  }
                >
                  <Undo2 aria-hidden="true" /> Desfazer último lote ({minutos}{" "}
                  min)
                </Button>
              )}
            </div>
          }
        />
      )}
      <Dialog open={filtroAberto} onOpenChange={setFiltroAberto}>
        {filtroAberto && (
          <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle>Filtros</DialogTitle>
              <DialogDescription>{titulo}</DialogDescription>
            </DialogHeader>
            <EstadoFinanceiro
              erro={opcoes.erro}
              carregar={!opcoes.dados && !opcoes.erro}
              tentar={opcoes.tentarNovamente}
            >
              {opcoes.dados && (
                <FiltroFinanceiro
                  extrato={extrato}
                  valores={filtros}
                  opcoes={opcoes.dados}
                  aoAplicar={trocarFiltros}
                  aoFechar={() => setFiltroAberto(false)}
                />
              )}
            </EstadoFinanceiro>
          </DialogContent>
        )}
      </Dialog>
      <Sheet
        open={Boolean(acao)}
        onOpenChange={(aberto) => {
          if (!aberto) fechar();
        }}
      >
        {acao && (
          <SheetContent
            className="w-full sm:w-[min(96vw,42rem)]"
            onCloseAutoFocus={(e) => {
              e.preventDefault();
              restaurarFoco();
            }}
          >
            <SheetHeader>
              <SheetTitle>{tituloAcao(recurso, acao.nome)}</SheetTitle>
              <SheetDescription>{titulo}</SheetDescription>
            </SheetHeader>
            <div className="pt-4">
              <EstadoFinanceiro
                erro={opcoes.erro}
                carregar={!opcoes.dados && !opcoes.erro}
                tentar={opcoes.tentarNovamente}
              >
                {opcoes.dados &&
                  (tipo && acao.nome === "novo" ? (
                    <ContaFormulario
                      tipo={tipo}
                      url={url}
                      opcoes={opcoes.dados}
                      aoSalvar={salvo}
                    />
                  ) : tipo && acao.nome === "detalhe" ? (
                    <ContaDetalhes
                      key={acao.id}
                      tipo={tipo}
                      url={url + "/" + acao.id}
                      opcoes={opcoes.dados}
                      acoes={acoes}
                      aoAtualizar={atualizar}
                    />
                  ) : (
                    <OperacaoGeral
                      key={acao.nome + (acao.id ?? "")}
                      recurso={recurso}
                      acao={acao}
                      url={url}
                      opcoes={opcoes.dados}
                      acoes={acoes}
                      aoSalvar={salvo}
                      aoAtualizar={atualizar}
                      mudar={setAcao}
                    />
                  ))}
              </EstadoFinanceiro>
            </div>
          </SheetContent>
        )}
      </Sheet>
    </PageContainer>
  );
}
