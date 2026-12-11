"use client";

import type {
  detalharRequisicao,
  listarRequisicoes,
} from "@curciol/core/processos/leitura";
import { useEstadoListagem } from "@curciol/ui";
import { dataISOEmSP } from "@curciol/shared/datas";
import { Money, normalizarMoedaTexto } from "@curciol/shared/money";
import {
  editarCredorSchema,
  requisicaoSchema,
} from "@curciol/shared/processos";
import {
  Badge,
  StatusBadge,
  Button,
  ConfirmDialog,
  EmptyState,
  PageContainer,
  PageHeader,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  type ColunaDef,
} from "@curciol/ui";
import { Eye, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import {
  api,
  Campo,
  Dados,
  dataVisivel,
  enviar,
  EstadoConsulta,
  Filtro,
  Formulario,
  Painel,
  TabelaProcessual,
  usarConsulta,
  usarDados,
  usarVersao,
  type Acoes,
  type Json,
  type Opcao,
} from "./comum";

type Lista = Json<Awaited<ReturnType<typeof listarRequisicoes>>>;
type Ficha = Json<Awaited<ReturnType<typeof detalharRequisicao>>>;
type Pagamento = NonNullable<Ficha["pagamentos"]>[number];
type Selecao = { requisicao: string; credor?: string };
type DadosIniciais = { processoId: string; tipoId: string };
const opcoesRequisicao = api + "opcoes/requisicao/";
const esquemaInicial = requisicaoSchema.pick({
  processoId: true,
  tipoId: true,
});
const esquemaClientes = requisicaoSchema.pick({ clientes: true });
const esquemaExpedicao = editarCredorSchema.shape.expedicao.unwrap();
const esquemaPagamento = editarCredorSchema.shape.pagamento.unwrap();
const esquemaCredor = editarCredorSchema.omit({
  expedicao: true,
  pagamento: true,
  statusId: true,
});
const esquemaStatus = editarCredorSchema.pick({ statusId: true }).required();
const filtrosColunas = {
  numero: "numero",
  cliente: "cliente",
  devedor: "devedor",
  tipo: "tipos",
  status: "estados",
  data: (valor: string) => {
    const [dataDe, dataAte] = valor.split(",");
    return { dataDe, dataAte };
  },
  valor: (valor: string) => ({ valor: normalizarMoedaTexto(valor) ?? valor }),
};

function moeda(valor?: string | null) {
  return valor == null ? "—" : Money.of(valor).toFormatoBR();
}

export function Requisicoes({
  acoes,
  processoInicial,
  verProcessos,
  verLevantamentos = false,
  gerarLevantamentos = false,
}: {
  acoes: Acoes;
  processoInicial?: string;
  verProcessos: boolean;
  verLevantamentos?: boolean;
  gerarLevantamentos?: boolean;
}) {
  const [painel, abrir] = useState<"nova" | Selecao>();
  const [filtros, filtrar] = useEstadoListagem<Record<string, string>>(
    "campos",
    {
      processoId: processoInicial ?? "",
    },
  );
  const [versao, atualizar] = usarVersao();
  const fonte = usarConsulta("requisicoes", filtros, false, filtrosColunas);
  const lista = usarDados<Lista>(fonte.endereco, versao, true);
  const selecao = painel === "nova" ? undefined : painel;
  const base = selecao ? "requisicoes/" + selecao.requisicao : undefined;
  const ficha = usarDados<Ficha>(base ? api + base : undefined, versao);
  const caminhoCredor =
    base && selecao?.credor ? base + "/cliente/" + selecao.credor : undefined;
  const credor = usarDados<Ficha>(
    caminhoCredor ? api + caminhoCredor : undefined,
    versao,
  );
  const tipos = usarDados<Opcao[]>(
    opcoesRequisicao + "tipos-de-requisicao",
    versao,
  );
  const estados = usarDados<(Opcao & { cor?: string | null })[]>(
    opcoesRequisicao + "status-da-requisicao",
    versao,
  );
  const colunas: ColunaDef<Lista["itens"][number]>[] = [
    {
      id: "acoes",
      rotulo: "Ações",
      enableSorting: false,
      cell: ({ row }) => (
        <Button
          variant="ghost"
          size="icon"
          aria-label="Visualizar requisição"
          onClick={() =>
            abrir({
              requisicao: row.original.requisicaoId,
              credor: row.original.id,
            })
          }
        >
          <Eye aria-hidden="true" />
        </Button>
      ),
    },
    {
      id: "numero",
      rotulo: "Processo",
      accessorKey: "numero",
      identificadora: true,
      filtro: { tipo: "texto" },
    },
    {
      id: "cliente",
      rotulo: "Cliente",
      accessorKey: "cliente",
      identificadora: true,
      filtro: { tipo: "texto" },
    },
    {
      id: "devedor",
      rotulo: "Entidade devedora",
      accessorKey: "devedor",
      filtro: { tipo: "texto" },
    },
    {
      id: "tipo",
      rotulo: "Tipo",
      accessorKey: "tipo",
      filtro: {
        tipo: "opcoes",
        opcoes: (tipos.dados ?? []).map(({ id, nome }) => ({
          valor: id,
          rotulo: nome,
        })),
      },
    },
    {
      id: "status",
      rotulo: "Status",
      accessorKey: "status",
      filtro: {
        tipo: "opcoes",
        opcoes: (estados.dados ?? []).map(({ id, nome, cor }) => ({
          valor: id,
          rotulo: nome,
          cor,
        })),
      },
      cell: ({ row }) => (
        <div className="flex flex-col items-start gap-1">
          <StatusBadge
            label={row.original.status}
            cor={row.original.statusCor}
          />
          {row.original.historica && <Badge variant="info">Histórica</Badge>}
        </div>
      ),
    },
    {
      id: "data",
      rotulo: "Data-base",
      accessorKey: "dataBase",
      filtro: { tipo: "periodo" },
      cell: ({ row }) => dataVisivel(row.original.dataBase),
    },
    {
      id: "valor",
      rotulo: "Valor",
      numerica: true,
      accessorKey: "valor",
      filtro: { tipo: "monetario" },
      cell: ({ row }) => moeda(row.original.valor),
    },
  ];
  function filtro(chave: string) {
    return {
      valor: filtros[chave] ?? "",
      mudar: (valor: string) =>
        filtrar((atual) => ({ ...atual, [chave]: valor })),
    };
  }
  return (
    <PageContainer>
      <PageHeader
        title="Requisições de pagamento"
        actions={
          acoes.criar && (
            <Button onClick={() => abrir("nova")}>
              <Plus aria-hidden="true" />
              Nova requisição
            </Button>
          )
        }
      />
      <TabelaProcessual
        nome="Requisições de pagamento"
        listKey="requisicoes-pagamento"
        colunas={colunas}
        fonte={fonte}
        consulta={lista}
        versao={atualizar}
        limpar={
          Object.values(filtros).some(Boolean) ? () => filtrar({}) : undefined
        }
        ferramentas={
          <>
            <Filtro
              rotulo="Processo"
              url={opcoesRequisicao + "processos"}
              {...filtro("processoId")}
            />
          </>
        }
      />
      <Painel
        aberto={Boolean(painel)}
        fechar={() => abrir(undefined)}
        titulo={
          painel === "nova" ? "Nova requisição" : "Requisição de pagamento"
        }
        descricao="Cadastro por cliente, expedição e ciclos de pagamento"
      >
        {painel === "nova" && (
          <Assistente
            processo={filtros.processoId}
            salvar={async (dados) => {
              const salvo = await enviar<{
                requisicao: { id: string };
                clientes: { id: string }[];
              }>("requisicoes", dados);
              abrir({
                requisicao: salvo.requisicao.id,
                credor: salvo.clientes[0]?.id,
              });
              atualizar();
            }}
          />
        )}
        {selecao && (
          <EstadoConsulta consulta={ficha} carregar={atualizar}>
            {(dados) => (
              <div className="grid gap-4">
                {dados.requisicao.historica && (
                  <p className="text-sm text-muted-foreground">
                    Requisição importada do legado.
                  </p>
                )}
                <Dados
                  campos={[
                    [
                      "Tipo",
                      dados.tipo === "PRECATORIO" ? "Precatório" : dados.tipo,
                    ],
                    ["Requisição", "#" + dados.requisicao.id],
                    [
                      "Processo",
                      verProcessos ? (
                        <Link
                          className="underline"
                          href={
                            "/processos?processo=" + dados.requisicao.processoId
                          }
                        >
                          Ver processo
                        </Link>
                      ) : (
                        "#" + dados.requisicao.processoId
                      ),
                    ],
                  ]}
                />
                {dados.clientes.length ? (
                  <Filtro
                    rotulo="Cliente da requisição"
                    valor={selecao.credor ?? ""}
                    opcoes={dados.clientes.map(({ credor, nome }) => ({
                      id: credor.id,
                      nome,
                    }))}
                    mudar={(id) => abrir({ ...selecao, credor: id })}
                    opcaoVazia="Selecione um cliente"
                  />
                ) : (
                  <EmptyState title="Nenhum cliente na requisição" />
                )}
                {caminhoCredor && (
                  <EstadoConsulta consulta={credor} carregar={atualizar}>
                    {(dadosCredor) => (
                      <DetalheCredor
                        key={caminhoCredor}
                        ficha={dadosCredor}
                        caminho={caminhoCredor}
                        acoes={acoes}
                        verLevantamentos={verLevantamentos}
                        gerarLevantamentos={gerarLevantamentos}
                        atualizar={atualizar}
                      />
                    )}
                  </EstadoConsulta>
                )}
              </div>
            )}
          </EstadoConsulta>
        )}
      </Painel>
    </PageContainer>
  );
}

function Assistente({
  processo,
  salvar,
}: {
  processo: string;
  salvar: (dados: Record<string, unknown>) => Promise<void>;
}) {
  const [etapa, mudarEtapa] = useState(1);
  const [origem, mudarOrigem] = useState<DadosIniciais>({
    processoId: processo,
    tipoId: "",
  });
  const [selecao, selecionar] = useState<Opcao[]>([]);
  const [versao, atualizar] = usarVersao();
  const candidatos = usarDados<Opcao[]>(
    etapa > 1
      ? api + "requisicoes/" + origem.processoId + "/candidatos"
      : undefined,
    versao,
  );
  return (
    <div className="grid gap-4">
      <p role="status" className="text-sm font-medium">
        Etapa {etapa} de 3 ·{" "}
        {
          ["Dados iniciais", "Seleção de clientes", "Dados por cliente"][
            etapa - 1
          ]
        }
      </p>
      {etapa === 1 && (
        <Formulario
          esquema={esquemaInicial}
          inicial={origem}
          rotulo="Selecionar clientes"
          salvar={async (dados) => {
            if (origem.processoId !== dados.processoId) selecionar([]);
            mudarOrigem(esquemaInicial.parse(dados));
            mudarEtapa(2);
          }}
        >
          <Campo
            nome="processoId"
            rotulo="Processo"
            url={opcoesRequisicao + "processos"}
            obrigatorio
            buscar
          />
          <Campo
            nome="tipoId"
            rotulo="Tipo de requisição"
            url={opcoesRequisicao + "tipos-de-requisicao"}
            obrigatorio
          />
        </Formulario>
      )}
      {etapa === 2 && (
        <EstadoConsulta consulta={candidatos} carregar={atualizar}>
          {(clientes) =>
            clientes.length ? (
              <fieldset className="grid gap-2">
                <legend className="mb-2 font-semibold">
                  Clientes dos contratos do processo
                </legend>
                {clientes.map((pessoa) => (
                  <label
                    key={pessoa.id}
                    className="flex min-h-11 items-center gap-2 rounded-md border border-border px-3"
                  >
                    <input
                      type="checkbox"
                      checked={selecao.some(({ id }) => id === pessoa.id)}
                      onChange={(e) =>
                        selecionar(
                          e.target.checked
                            ? [...selecao, pessoa]
                            : selecao.filter(({ id }) => id !== pessoa.id),
                        )
                      }
                    />
                    {pessoa.nome}
                  </label>
                ))}
                <div>
                  <Button
                    disabled={!selecao.length}
                    onClick={() => mudarEtapa(3)}
                  >
                    Preencher dados dos clientes
                  </Button>
                </div>
              </fieldset>
            ) : (
              <EmptyState
                title="Nenhum cliente elegível"
                description="A requisição exige clientes vinculados aos contratos do processo."
              />
            )
          }
        </EstadoConsulta>
      )}
      {etapa === 3 && (
        <Formulario
          esquema={esquemaClientes}
          inicial={{ clientes: selecao.map(({ id }) => ({ pessoaId: id })) }}
          rotulo="Cadastrar requisição"
          salvar={(dados) => salvar({ ...origem, ...dados })}
        >
          {selecao.map(({ id, nome }, indice) => (
            <section
              key={id}
              aria-label={nome}
              className="grid gap-3 rounded-md border border-border p-3 sm:col-span-2 sm:grid-cols-2"
            >
              <h3 className="font-semibold sm:col-span-2">{nome}</h3>
              <Campo nome={"clientes." + indice + ".pessoaId"} oculto />
              <CamposCredor prefixo={"clientes." + indice + "."} />
            </section>
          ))}
        </Formulario>
      )}
      {etapa > 1 && (
        <div>
          <Button variant="outline" onClick={() => mudarEtapa(etapa - 1)}>
            Voltar
          </Button>
        </div>
      )}
    </div>
  );
}

function CamposCredor({ prefixo = "" }: { prefixo?: string }) {
  return (
    <>
      <Campo
        nome={prefixo + "entidadeDevedoraId"}
        rotulo="Entidade devedora"
        url={opcoesRequisicao + "contrapartes"}
        obrigatorio
        buscar
      />
      <Campo
        nome={prefixo + "contaIndicadaMle"}
        rotulo="Conta indicada para MLE"
        obrigatorio
      />
      <Campo
        nome={prefixo + "dataBase"}
        rotulo="Data-base"
        tipo="data"
        obrigatorio
      />
      <Campo
        nome={prefixo + "dataRequerimento"}
        rotulo="Data do requerimento"
        tipo="data"
        obrigatorio
      />
      <Campo
        nome={prefixo + "valor"}
        rotulo="Valor do requerimento"
        tipo="moeda"
        obrigatorio
      />
      <Campo nome={prefixo + "obs"} rotulo="Observação" tipo="multilinha" />
    </>
  );
}

function DetalheCredor({
  ficha,
  caminho,
  acoes,
  atualizar,
  verLevantamentos,
  gerarLevantamentos,
}: {
  ficha: Ficha;
  caminho: string;
  acoes: Acoes;
  atualizar: () => void;
  verLevantamentos: boolean;
  gerarLevantamentos: boolean;
}) {
  const item = ficha.clientes[0];
  const [edicao, editar] = useState<
    "dados" | "expedicao" | "status" | "novo" | Pagamento
  >();
  const expedicao = ficha.expedicao;
  const pagamentos = ficha.pagamentos ?? [];
  const status = usarDados<Opcao[]>(
    api + "opcoes/requisicao/status-da-requisicao",
  );
  if (!item) return <EmptyState title="Cliente indisponível" />;
  const { credor, nome } = item;
  const mle = ficha.tipo === "MLE";
  async function gravar(dados: object) {
    await enviar(caminho, dados);
    atualizar();
    editar(undefined);
  }
  function alternar(acao: typeof edicao) {
    editar(edicao === acao ? undefined : acao);
  }
  return (
    <Tabs
      key={credor.id}
      defaultValue="cadastro"
      onValueChange={() => editar(undefined)}
    >
      <h3 className="mb-2 font-semibold">{nome}</h3>
      <TabsList className="h-auto flex-wrap justify-start">
        <TabsTrigger value="cadastro">Cadastro</TabsTrigger>
        {!mle && <TabsTrigger value="expedicao">Expedição</TabsTrigger>}
        <TabsTrigger value="pagamentos">Pagamentos e MLE</TabsTrigger>
      </TabsList>
      <TabsContent value="cadastro" className="grid gap-4">
        <Dados
          campos={[
            ["Conta indicada para MLE", credor.contaIndicadaMle],
            ["Valor do requerimento", moeda(credor.valor)],
            ["Data-base", dataVisivel(credor.dataBase)],
            ["Data do requerimento", dataVisivel(credor.dataRequerimento)],
            ["Nascimento ou abertura", dataVisivel(item.nascimentoAbertura)],
            [
              "Status",
              status.dados?.find(
                ({ id }) => id === credor.statusRequisicaoPagamentoId,
              )?.nome,
            ],
            ["Observação", credor.obs],
          ]}
        />
        {ficha.motivoQuitacao && (
          <p className="text-sm text-muted-foreground">
            {ficha.motivoQuitacao}
          </p>
        )}
        {acoes.editar && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => alternar("dados")}>
              Editar cadastro do cliente
            </Button>
            <Button variant="outline" onClick={() => alternar("status")}>
              Alterar status
            </Button>
          </div>
        )}
        {edicao === "dados" && (
          <Formulario
            esquema={esquemaCredor}
            inicial={{
              entidadeDevedoraId: credor.entidadeDevedoraId,
              contaIndicadaMle: credor.contaIndicadaMle,
              dataBase: credor.dataBase,
              dataRequerimento:
                credor.dataRequerimento &&
                dataISOEmSP(new Date(credor.dataRequerimento)),
              valor: credor.valor,
              obs: credor.obs,
              nascimentoAbertura: item.nascimentoAbertura,
            }}
            salvar={gravar}
          >
            <CamposCredor />
            <Campo
              nome="nascimentoAbertura"
              rotulo="Nascimento ou abertura"
              tipo="data"
            />
          </Formulario>
        )}
        {edicao === "status" && (
          <Formulario
            esquema={esquemaStatus}
            inicial={{ statusId: credor.statusRequisicaoPagamentoId }}
            salvar={gravar}
          >
            <Campo
              nome="statusId"
              rotulo="Status da requisição"
              opcoes={
                status.dados?.filter(
                  ({ id, codigo }) =>
                    codigo !== "QUITADO" ||
                    !ficha.motivoQuitacao ||
                    id === credor.statusRequisicaoPagamentoId,
                ) ?? []
              }
              obrigatorio
            />
          </Formulario>
        )}
      </TabsContent>
      {!mle && (
        <TabsContent value="expedicao" className="grid gap-4">
          {expedicao ? (
            <Dados
              campos={[
                ["Processo filho", "#" + expedicao.processoFilhoId],
                [
                  "Data do deferimento",
                  dataVisivel(expedicao.dataDeferimentoExpedicaoRequisitorio),
                ],
                ["Número de protocolo DEPRE", expedicao.protocoloDepreNumero],
                [
                  "Data de protocolo DEPRE",
                  dataVisivel(expedicao.protocoloDepreData),
                ],
                ["Número de ordem", expedicao.numeroOrdem],
              ]}
            />
          ) : (
            <EmptyState title="Expedição ainda não registrada" />
          )}
          {acoes.editar && (
            <div>
              <Button variant="outline" onClick={() => alternar("expedicao")}>
                Registrar expedição
              </Button>
            </div>
          )}
          {edicao === "expedicao" && (
            <Formulario
              esquema={esquemaExpedicao}
              inicial={{
                processoFilhoId: expedicao?.processoFilhoId,
                dataDeferimentoExpedicaoRequisitorio:
                  expedicao?.dataDeferimentoExpedicaoRequisitorio,
                protocoloDepreNumero: expedicao?.protocoloDepreNumero,
                protocoloDepreData: expedicao?.protocoloDepreData,
                numeroOrdem: expedicao?.numeroOrdem,
              }}
              salvar={(dados) => gravar({ expedicao: dados })}
            >
              <Campo
                nome="processoFilhoId"
                rotulo="Processo filho"
                url={opcoesRequisicao + "processos"}
                obrigatorio
                buscar
              />
              <Campo
                nome="dataDeferimentoExpedicaoRequisitorio"
                rotulo="Data do deferimento"
                tipo="data"
              />
              <Campo
                nome="protocoloDepreNumero"
                rotulo="Número de protocolo DEPRE"
              />
              <Campo
                nome="protocoloDepreData"
                rotulo="Data de protocolo DEPRE"
                tipo="data"
              />
              <Campo nome="numeroOrdem" rotulo="Número de ordem" />
            </Formulario>
          )}
        </TabsContent>
      )}
      <TabsContent value="pagamentos" className="grid gap-4">
        {pagamentos.length ? (
          <ul className="grid gap-3">
            {pagamentos.map((pagamento) => (
              <li key={pagamento.id} className="grid gap-2">
                <h4 className="font-semibold">
                  Ciclo {pagamento.numeroCiclo ?? "em preparação"}
                </h4>
                <Dados
                  campos={[
                    ["Depósito", dataVisivel(pagamento.dataDeposito)],
                    [
                      "Valor bruto depositado",
                      moeda(pagamento.valorBrutoDepositado),
                    ],
                    ["Valor do MLE", moeda(pagamento.valorMle)],
                    [
                      "Saldo remanescente",
                      pagamento.possuiSaldo
                        ? moeda(pagamento.saldoBruto)
                        : "Sem saldo",
                    ],
                    ["Pedido de MLE", dataVisivel(pagamento.dataPedidoMle)],
                    [
                      "Deferimento de MLE",
                      dataVisivel(pagamento.dataDeferimentoMle),
                    ],
                  ]}
                />
                <div className="flex flex-wrap gap-2">
                  {verLevantamentos &&
                    (pagamento.financeiroGerado ||
                      (pagamento.elegivel && gerarLevantamentos)) && (
                      <Button asChild variant="outline">
                        <Link
                          href={"/financeiro/levantamentos/" + pagamento.id}
                        >
                          {pagamento.financeiroGerado
                            ? "Ver financeiro"
                            : "Gerar financeiro"}
                        </Link>
                      </Button>
                    )}
                  {acoes.editar && (
                    <Button
                      variant="outline"
                      onClick={() => alternar(pagamento)}
                    >
                      Editar pagamento
                    </Button>
                  )}
                  {acoes.excluir && (
                    <ConfirmDialog
                      destructive
                      title="Excluir pagamento"
                      description="Os vínculos financeiros e os ciclos seguintes serão verificados."
                      trigger={
                        <Button variant="outline">Excluir pagamento</Button>
                      }
                      onConfirm={async () => {
                        await enviar(caminho + "/" + pagamento.id);
                        atualizar();
                        editar(undefined);
                      }}
                    />
                  )}
                </div>
                {typeof edicao === "object" && edicao.id === pagamento.id && (
                  <FormularioPagamento
                    key={pagamento.id}
                    pagamento={pagamento}
                    salvar={gravar}
                  />
                )}
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="Nenhum pagamento registrado" />
        )}
        {acoes.editar && (!mle || !pagamentos.length) && (
          <div>
            <Button onClick={() => alternar("novo")}>Novo pagamento</Button>
          </div>
        )}
        {edicao === "novo" && <FormularioPagamento salvar={gravar} />}
      </TabsContent>
    </Tabs>
  );
}

const datasPagamento = [
  ["dataDeposito", "Data do depósito"],
  ["dataPedidoMle", "Data do pedido de MLE"],
  ["dataDeferimentoMle", "Data do deferimento de MLE"],
  ["dataBaseSaldo", "Data-base do saldo"],
] as const;
const valoresPagamento = [
  ["valorBrutoDepositado", "Valor bruto depositado"],
  ["valorMle", "Valor do MLE"],
  ["descontoPrevidenciario", "Desconto previdenciário"],
  ["descontoAssistencial", "Desconto assistencial"],
  ["descontoIrrf", "Desconto de IRRF"],
  ["saldoBruto", "Saldo bruto"],
] as const;

function FormularioPagamento({
  pagamento,
  salvar,
}: {
  pagamento?: Pagamento;
  salvar: (dados: object) => Promise<void>;
}) {
  const inicial = {
    processoFilhoId: pagamento?.processoFilhoId,
    contaIndicadaMle: pagamento?.contaIndicadaMle,
    possuiSaldo: pagamento?.possuiSaldo ?? false,
    ...Object.fromEntries(
      [...datasPagamento, ...valoresPagamento].map(([chave]) => [
        chave,
        pagamento?.[chave],
      ]),
    ),
  };
  return (
    <Formulario
      esquema={esquemaPagamento}
      inicial={inicial}
      salvar={(dados) =>
        salvar({
          pagamento: {
            ...dados,
            ...(pagamento ? { id: pagamento.id } : { novo: true }),
          },
        })
      }
    >
      <Campo
        nome="processoFilhoId"
        rotulo="Processo do pagamento"
        url={opcoesRequisicao + "processos"}
        buscar
      />
      <Campo nome="contaIndicadaMle" rotulo="Conta indicada para MLE" />
      {datasPagamento.map(([chave, rotulo]) => (
        <Campo key={chave} nome={chave} rotulo={rotulo} tipo="data" />
      ))}
      {valoresPagamento.map(([chave, rotulo]) => (
        <Campo key={chave} nome={chave} rotulo={rotulo} tipo="moeda" />
      ))}
      <Campo
        nome="possuiSaldo"
        rotulo="Possui saldo remanescente"
        tipo="marcacao"
      />
    </Formulario>
  );
}
