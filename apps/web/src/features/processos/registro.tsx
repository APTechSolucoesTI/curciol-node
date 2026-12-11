"use client";

import type {
  detalharProcesso,
  listarProcessos,
} from "@curciol/core/processos/leitura";
import type { listarEtapasDaTrilha } from "@curciol/core/processos/pre-processo";
import type { salvarProcesso } from "@curciol/core/processos";
import { dataISOEmSP } from "@curciol/shared/datas";
import { Money } from "@curciol/shared/money";
import {
  andamentoSchema,
  processoSchema,
  vinculoSchema,
} from "@curciol/shared/processos";
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  Input,
  PageContainer,
  PageHeader,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  type ColunaDef,
} from "@curciol/ui";
import { Eye, Pencil, Plus, Unlink } from "lucide-react";
import Link from "next/link";
import { TarefasLista } from "../tarefas/lista";
import { useEffect, useId, useState } from "react";
import { Controller, useFormContext, useWatch } from "react-hook-form";
import {
  BuscaPessoa,
  Campo as CampoContrato,
  base as apiContratos,
  type Registro as Contrato,
} from "../contratos/comum";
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

type Lista = Json<Awaited<ReturnType<typeof listarProcessos>>>;
type ContratoVinculado = Pick<Contrato, "id" | "numero" | "objeto">;
type Ficha = Json<Awaited<ReturnType<typeof detalharProcesso>>> & {
  contratos?: ContratoVinculado[];
};
type ProcessoSalvo = Json<Awaited<ReturnType<typeof salvarProcesso>>>;
type Etapas = Json<Awaited<ReturnType<typeof listarEtapasDaTrilha>>>;
type PainelAtivo = { tipo: "ficha"; id: string } | { tipo: "novo" };
type AcoesProcesso = Acoes & {
  publicacoes: boolean;
  requisicoes: boolean;
  contratos: boolean;
  editarContratos: boolean;
  verTarefas: boolean;
  criarTarefa: boolean;
};
const opcoesProcesso = api + "opcoes/processo/";
const situacoes = [
  { id: "pre", nome: "Pré-processo" },
  { id: "definitivo", nome: "Processo" },
];
const papeis = [
  { id: "principal", nome: "Principal deste processo" },
  { id: "incidente", nome: "Incidente deste processo" },
];
const filtrosProcessuais = {
  tipo: "tipos",
  numero: "numero",
  clientes: "clientes",
  contrapartes: "partesContrarias",
  area: "areas",
  assunto: "assuntos",
  responsavel: "responsaveis",
  status: "statusIds",
  situacao: "situacao",
};

function usarFiltroProcessual(grupo: string, versao: number) {
  const { dados } = usarDados<Opcao[]>(opcoesProcesso + grupo, versao, true);
  return {
    tipo: "opcoes" as const,
    opcoes: (dados ?? []).map(({ id, nome }) => ({ valor: id, rotulo: nome })),
  };
}

export function RegistroProcessual({
  acoes,
  inicial,
}: {
  acoes: AcoesProcesso;
  inicial?: string;
}) {
  const [painel, mudarPainel] = useState<PainelAtivo | undefined>(
    inicial ? { tipo: "ficha", id: inicial } : undefined,
  );
  const [aviso, mostrarAviso] = useState<string | null>(null);
  const [versao, atualizar] = usarVersao();
  const fonte = usarConsulta("registro", {}, false, filtrosProcessuais);
  const registros = usarDados<Lista>(fonte.endereco, versao, true);
  const detalhe = usarDados<Ficha>(
    painel?.tipo === "ficha" ? api + "registro/" + painel.id : undefined,
    versao,
  );
  const abrir = (id: string) => mudarPainel({ tipo: "ficha", id });
  const filtroTipo = usarFiltroProcessual("tipos-de-processo", versao);
  const filtroArea = usarFiltroProcessual("areas-de-processo", versao);
  const filtroAssunto = usarFiltroProcessual("assuntos-do-processo", versao);
  const filtroStatus = usarFiltroProcessual("status-processuais", versao);
  const filtroResponsavel = usarFiltroProcessual("profissionais", versao);
  const filtroContrapartes = usarFiltroProcessual("contrapartes", versao);
  const colunas: ColunaDef<Lista["itens"][number]>[] = [
    {
      id: "acoes",
      rotulo: "Ações",
      enableSorting: false,
      cell: ({ row }) => (
        <Button
          size="icon"
          variant="ghost"
          aria-label="Visualizar processo"
          onClick={() => abrir(row.original.id)}
        >
          <Eye aria-hidden="true" />
        </Button>
      ),
    },
    {
      id: "tipo",
      rotulo: "Tipo de processo",
      accessorKey: "tipo",
      filtro: filtroTipo,
    },
    {
      id: "numero",
      rotulo: "Número",
      identificadora: true,
      accessorKey: "numero",
      filtro: { tipo: "texto" },
      cell: ({ row }) => (
        <span className="font-mono">
          {row.original.numero ??
            row.original.numeroOutro ??
            row.original.descricaoPreProcesso ??
            "#" + row.original.id}
        </span>
      ),
    },
    {
      id: "clientes",
      rotulo: "Clientes",
      accessorKey: "clientes",
      filtro: { tipo: "texto" },
    },
    {
      id: "contrapartes",
      rotulo: "Partes contrárias",
      accessorKey: "contrapartes",
      filtro: filtroContrapartes,
    },
    { id: "area", rotulo: "Área", accessorKey: "area", filtro: filtroArea },
    {
      id: "assunto",
      rotulo: "Assunto",
      accessorKey: "assunto",
      filtro: filtroAssunto,
    },
    {
      id: "responsavel",
      rotulo: "Responsável",
      accessorKey: "responsavel",
      filtro: filtroResponsavel,
    },
    {
      id: "status",
      rotulo: "Status processual",
      accessorKey: "status",
      filtro: filtroStatus,
    },
    {
      id: "situacao",
      rotulo: "Situação",
      accessorKey: "situacao",
      filtro: {
        tipo: "opcoes",
        opcoes: situacoes.map(({ id, nome }) => ({ valor: id, rotulo: nome })),
      },
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-1">
          <Badge variant={row.original.preProcesso ? "progress" : "default"}>
            {row.original.situacao}
          </Badge>
          {!row.original.principal && <Badge>Incidente</Badge>}
          {row.original.temIncidentes && <Badge>Possui incidentes</Badge>}
        </div>
      ),
    },
  ];
  return (
    <PageContainer>
      <PageHeader
        title="Processos"
        actions={
          acoes.criar && (
            <Button
              onClick={() => {
                mostrarAviso(null);
                mudarPainel({ tipo: "novo" });
              }}
            >
              <Plus aria-hidden="true" />
              Novo processo
            </Button>
          )
        }
      />
      <TabelaProcessual
        nome="Processos"
        colunas={colunas}
        fonte={fonte}
        consulta={registros}
        versao={atualizar}
      />
      <Painel
        aberto={Boolean(painel)}
        fechar={() => {
          mostrarAviso(null);
          mudarPainel(undefined);
        }}
        titulo={painel?.tipo === "novo" ? "Novo processo" : "Ficha do processo"}
        descricao="Dados processuais e registros do escritório"
      >
        {painel?.tipo === "novo" && (
          <FormularioProcesso
            podeContratos={acoes.editarContratos}
            salvar={async (dados) => {
              const salvo = await enviar<ProcessoSalvo>("registro", dados);
              mostrarAviso(salvo.aviso);
              abrir(salvo.processo.id);
              atualizar();
            }}
          />
        )}
        {painel?.tipo === "ficha" && aviso && (
          <p role="status" className="mb-4 text-sm text-muted-foreground">
            {aviso}
          </p>
        )}
        {painel?.tipo === "ficha" && (
          <EstadoConsulta consulta={detalhe} carregar={atualizar}>
            {(ficha) => (
              <Detalhe
                key={ficha.registro.id}
                ficha={ficha}
                acoes={acoes}
                atualizar={atualizar}
                abrir={abrir}
                fechar={() => mudarPainel(undefined)}
              />
            )}
          </EstadoConsulta>
        )}
      </Painel>
    </PageContainer>
  );
}

export function FormularioProcesso({
  ficha,
  incidente = false,
  numeroDaPublicacao,
  podeContratos = false,
  salvar,
}: {
  ficha?: Ficha;
  incidente?: boolean;
  numeroDaPublicacao?: string;
  podeContratos?: boolean;
  salvar: (dados: Record<string, unknown>) => Promise<void>;
}) {
  const registro = ficha?.registro;
  const inicial = registro
    ? {
        tipoProcessoId: registro.tipoProcessoId,
        numeroCnjNumero: incidente ? "" : registro.numeroCnjNumero,
        numeroOutro: incidente ? "" : registro.numeroOutro,
        preProcesso: !incidente && registro.preProcesso,
        descricaoPreProcesso: registro.descricaoPreProcesso,
        tribunalId: registro.tribunalId,
        foroId: registro.foroId,
        comarcaId: registro.comarcaId,
        varaId: registro.varaId,
        orgaoId: registro.orgaoId,
        areaId: registro.areaId,
        assuntoId: registro.assuntoId,
        responsavelId: registro.responsavelId,
        envolvimentoId: registro.envolvimentoId,
        statusProcessualId: registro.statusProcessualId,
        valorCausa: registro.valorCausa,
        dataDistribuicaoProtocolo: registro.dataDistribuicaoProtocolo,
        observacao: registro.observacao,
        gratuidadeProcessual: registro.gratuidadeProcessual,
        exibirCliente: registro.exibirCliente,
        contrapartesIds: ficha.contrapartes.map(({ id }) => id),
      }
    : {
        numeroCnjNumero: numeroDaPublicacao,
        preProcesso: false,
        contrapartesIds: [],
      };
  return (
    <Formulario
      esquema={processoSchema}
      inicial={inicial}
      salvar={(dados) =>
        salvar(incidente ? { ...dados, principalId: registro?.id } : dados)
      }
    >
      <CamposProcesso
        ficha={ficha}
        numeroFixo={Boolean(numeroDaPublicacao)}
        podeContratos={podeContratos && !incidente}
      />
    </Formulario>
  );
}

function SelecionarContratos({
  anteriores,
}: {
  anteriores: ContratoVinculado[];
}) {
  const { control } = useFormContext();
  const [aberto, abrir] = useState(false);
  const [busca, mudarBusca] = useState("");
  const [termo, mudarTermo] = useState("");
  const [cliente, mudarCliente] = useState<Opcao>();
  const [assunto, mudarAssunto] = useState("");
  const [vinculados, mudarVinculados] = useState(anteriores);
  const [versao, recarregar] = usarVersao();
  useEffect(() => {
    const timer = setTimeout(() => mudarTermo(busca.trim()), 350);
    return () => clearTimeout(timer);
  }, [busca]);
  const filtros = new URLSearchParams({ busca: termo, porPagina: "20" });
  if (cliente) filtros.set("clienteId", cliente.id);
  if (assunto) filtros.set("assuntoId", assunto);
  const consulta = usarDados<{ items: ContratoVinculado[] }>(
    aberto ? apiContratos + "registro?" + filtros : undefined,
    versao,
  );
  return (
    <Controller
      control={control}
      name="contratosIds"
      defaultValue={anteriores.map(({ id }) => id)}
      render={({ field }) => {
        function atualizar(itens: ContratoVinculado[]) {
          mudarVinculados(itens);
          field.onChange(itens.map(({ id }) => id));
        }
        return (
          <fieldset className="grid gap-2 rounded-lg border border-border p-3 sm:col-span-2">
            <legend className="px-1 text-sm font-semibold">
              Contratos vinculados
            </legend>
            {vinculados.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 text-sm"
              >
                <span>
                  {item.numero} · {item.objeto}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() =>
                    atualizar(vinculados.filter(({ id }) => id !== item.id))
                  }
                >
                  Remover {item.numero}
                </Button>
              </div>
            ))}
            <details onToggle={(e) => abrir(e.currentTarget.open)}>
              <summary className="cursor-pointer text-sm font-medium">
                Buscar contratos
              </summary>
              <div className="mt-2 grid gap-3">
                <CampoContrato nome="Número, objeto ou cliente">
                  <Input
                    value={busca}
                    onChange={(e) => mudarBusca(e.target.value)}
                  />
                </CampoContrato>
                <Filtro
                  rotulo="Assunto do contrato"
                  valor={assunto}
                  mudar={mudarAssunto}
                  url={opcoesProcesso + "assuntos-do-processo"}
                />
                <details>
                  <summary className="cursor-pointer text-sm font-medium">
                    Filtrar por cliente
                  </summary>
                  {aberto && (
                    <BuscaPessoa
                      adicionar={mudarCliente}
                      excluidos={cliente ? [cliente.id] : []}
                    />
                  )}
                  {cliente && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => mudarCliente(undefined)}
                    >
                      Limpar {cliente.nome}
                    </Button>
                  )}
                </details>
                <EstadoConsulta consulta={consulta} carregar={recarregar}>
                  {({ items }) => {
                    const opcoes = items.filter(
                      (item) => !vinculados.some(({ id }) => id === item.id),
                    );
                    return opcoes.length ? (
                      <ul className="max-h-48 overflow-auto">
                        {opcoes.map((item) => (
                          <li key={item.id}>
                            <Button
                              type="button"
                              variant="ghost"
                              className="h-auto justify-start whitespace-normal text-left"
                              onClick={() => atualizar([...vinculados, item])}
                            >
                              {item.numero} · {item.objeto}
                            </Button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <EmptyState title="Nenhum contrato disponível" />
                    );
                  }}
                </EstadoConsulta>
              </div>
            </details>
          </fieldset>
        );
      }}
    />
  );
}

function CamposProcesso({
  ficha,
  numeroFixo,
  podeContratos,
}: {
  ficha?: Ficha;
  numeroFixo: boolean;
  podeContratos: boolean;
}) {
  const { control } = useFormContext();
  const tipo = useWatch({ control, name: "tipoProcessoId" });
  const pre = useWatch({ control, name: "preProcesso" }) === true;
  const tipos = usarDados<Opcao[]>(opcoesProcesso + "tipos-de-processo");
  const codigo =
    tipos.dados?.find(({ id }) => id === tipo)?.codigo ?? ficha?.tipo?.codigo;
  return (
    <>
      <Campo
        nome="tipoProcessoId"
        rotulo="Tipo de processo"
        url={opcoesProcesso + "tipos-de-processo"}
        obrigatorio
      />
      {!ficha && !numeroFixo && podeContratos && (
        <Campo nome="preProcesso" tipo="marcacao" rotulo="Pré-processo" />
      )}
      {pre ? (
        <Campo
          nome="descricaoPreProcesso"
          rotulo="Descrição do pré-processo"
          obrigatorio
        />
      ) : (
        <>
          <Campo
            nome="numeroCnjNumero"
            rotulo={
              codigo === "EXTRAJUDICIAL" ? "Número do processo" : "Número CNJ"
            }
            obrigatorio
            bloqueado={numeroFixo}
          />
          {codigo !== "EXTRAJUDICIAL" && (
            <Campo nome="numeroOutro" rotulo="Outro número" />
          )}
        </>
      )}
      {podeContratos && (
        <SelecionarContratos anteriores={ficha?.contratos ?? []} />
      )}
      {codigo === "JUDICIAL" && (
        <>
          <Campo
            nome="tribunalId"
            rotulo="Tribunal"
            url={opcoesProcesso + "tribunais"}
          />
          <Campo nome="foroId" rotulo="Foro" url={opcoesProcesso + "foros"} />
          <Campo
            nome="comarcaId"
            rotulo="Comarca"
            url={opcoesProcesso + "comarcas"}
          />
          <Campo nome="varaId" rotulo="Vara" url={opcoesProcesso + "varas"} />
          <Campo nome="valorCausa" tipo="moeda" rotulo="Valor da causa" />
          <Campo
            nome="gratuidadeProcessual"
            tipo="marcacao"
            rotulo="Gratuidade processual"
          />
        </>
      )}
      {codigo === "EXTRAJUDICIAL" && (
        <Campo nome="orgaoId" rotulo="Órgão" url={opcoesProcesso + "orgaos"} />
      )}
      <Campo
        nome="areaId"
        rotulo="Área"
        url={opcoesProcesso + "areas-de-processo"}
      />
      <Campo
        nome="assuntoId"
        rotulo="Assunto"
        url={opcoesProcesso + "assuntos-do-processo"}
        dependeDe="areaId"
        ocultarSemPai
      />
      <Campo
        nome="envolvimentoId"
        rotulo="Envolvimento"
        url={opcoesProcesso + "envolvimentos"}
        dependeDe="tipoProcessoId"
        ocultarSemPai
      />
      <Campo
        nome="statusProcessualId"
        rotulo="Status processual"
        url={opcoesProcesso + "status-processuais"}
        dependeDe="tipoProcessoId"
        ocultarSemPai
      />
      <Campo
        nome="responsavelId"
        rotulo="Responsável"
        url={opcoesProcesso + "profissionais"}
        buscar
      />
      <Campo
        nome="contrapartesIds"
        rotulo="Contrapartes"
        url={opcoesProcesso + "contrapartes"}
        buscar
        multiplas
      />
      <Campo
        nome="dataDistribuicaoProtocolo"
        rotulo="Data de distribuição ou protocolo"
        tipo="data"
      />
      <Campo
        nome="exibirCliente"
        rotulo="Exibir para o cliente"
        tipo="marcacao"
      />
      <Campo nome="observacao" rotulo="Observação" tipo="multilinha" />
    </>
  );
}

function Detalhe({
  ficha,
  acoes,
  atualizar,
  abrir,
  fechar,
}: {
  ficha: Ficha;
  acoes: AcoesProcesso;
  atualizar: () => void;
  abrir: (id: string) => void;
  fechar: () => void;
}) {
  const { registro, vinculos, contrapartes } = ficha;
  const base = "registro/" + registro.id;
  const [edicao, mudarEdicao] = useState(false);
  const [vincular, mudarVincular] = useState(false);
  const [incidente, mudarIncidente] = useState(false);
  return (
    <div className="grid gap-4">
      <h2 className="text-xl font-semibold">
        {registro.numeroCnjNumero ??
          registro.descricaoPreProcesso ??
          "Processo #" + registro.id}
      </h2>
      <div className="flex flex-wrap gap-2">
        {acoes.editar && (
          <Button variant="outline" onClick={() => mudarEdicao(!edicao)}>
            <Pencil aria-hidden="true" />
            {edicao ? "Voltar à ficha" : "Editar processo"}
          </Button>
        )}
        {acoes.requisicoes && (
          <Button variant="outline" asChild>
            <Link
              href={
                "/processos/requisicoes-de-pagamento?processo=" + registro.id
              }
            >
              Requisições de pagamento
            </Link>
          </Button>
        )}
        {acoes.excluir && (
          <ConfirmDialog
            destructive
            title="Excluir processo"
            description="Confirme a exclusão deste processo. Os vínculos existentes serão verificados."
            confirmLabel="Excluir processo"
            trigger={<Button variant="outline">Excluir processo</Button>}
            onConfirm={async () => {
              await enviar(base + "/excluir");
              fechar();
              atualizar();
            }}
          />
        )}
      </div>
      {edicao ? (
        <FormularioProcesso
          ficha={ficha}
          podeContratos={acoes.editarContratos}
          salvar={async (dados) => {
            await enviar(base, dados);
            mudarEdicao(false);
            atualizar();
          }}
        />
      ) : (
        <Tabs defaultValue="dados">
          <TabsList className="h-auto flex-wrap justify-start">
            <TabsTrigger value="dados">Dados</TabsTrigger>
            <TabsTrigger value="vinculos">Vínculos</TabsTrigger>
            <TabsTrigger value="andamentos">Andamentos</TabsTrigger>
            {acoes.publicacoes && (
              <TabsTrigger value="publicacoes">Publicações</TabsTrigger>
            )}
            {acoes.verTarefas && (
              <TabsTrigger value="tarefas">Tarefas</TabsTrigger>
            )}
          </TabsList>
          <TabsContent value="dados" className="grid gap-4">
            <Dados
              campos={[
                ["Tipo", ficha.tipo?.nome],
                ["Outro número", registro.numeroOutro],
                ["Área", ficha.classificacao.area],
                ["Assunto", ficha.classificacao.assunto],
                ["Status processual", ficha.classificacao.status],
                ["Envolvimento", ficha.classificacao.envolvimento],
                ["Responsável", ficha.classificacao.responsavel],
                ...(ficha.tipo?.codigo === "JUDICIAL"
                  ? ([
                      ["Tribunal", ficha.local.tribunal],
                      ["Foro", ficha.local.foro],
                      ["Comarca", ficha.local.comarca],
                      ["Vara", ficha.local.vara],
                    ] satisfies [string, string | null][])
                  : ([["Órgão", ficha.local.orgao]] satisfies [
                      string,
                      string | null,
                    ][])),
                [
                  "Distribuição ou protocolo",
                  dataVisivel(registro.dataDistribuicaoProtocolo),
                ],
                ["Conversão", dataVisivel(registro.dataConversao)],
                [
                  "Valor da causa",
                  registro.valorCausa == null
                    ? null
                    : Money.of(registro.valorCausa).toFormatoBR(),
                ],
                [
                  "Gratuidade processual",
                  registro.gratuidadeProcessual ? "Sim" : "Não",
                ],
                [
                  "Visibilidade para o cliente",
                  ficha.visibilidade.liberada ? "Visível" : "Oculto",
                ],
                [
                  "Contrapartes",
                  contrapartes.map(({ nome }) => nome).join(", ") || null,
                ],
              ]}
            />
            {ficha.visibilidade.primeiroOculto && (
              <p className="text-sm text-muted-foreground">
                Visibilidade bloqueada pelo processo principal{" "}
                {ficha.visibilidade.primeiroOculto.numeroCnjNumero ??
                  "#" + ficha.visibilidade.primeiroOculto.id}
                .
              </p>
            )}
            {registro.observacao && (
              <p className="whitespace-pre-wrap break-words text-sm">
                {registro.observacao}
              </p>
            )}
          </TabsContent>
          <TabsContent value="vinculos" className="grid gap-4">
            {acoes.contratos && (
              <section className="grid gap-2">
                <h3 className="text-base font-semibold">
                  Contratos vinculados
                </h3>
                {ficha.contratos?.length ? (
                  <ul className="grid gap-2">
                    {ficha.contratos.map(({ id, numero, objeto }) => (
                      <li key={id}>
                        <Link
                          className="text-sm text-primary underline underline-offset-4"
                          href={`/contratos?contrato=${id}`}
                        >
                          {numero} · {objeto}
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Nenhum contrato vinculado.
                  </p>
                )}
              </section>
            )}
            <div className="flex flex-wrap gap-2">
              {acoes.editar && (
                <Button
                  onClick={() => {
                    mudarVincular(!vincular);
                    mudarIncidente(false);
                  }}
                >
                  {vincular ? "Cancelar vínculo" : "Vincular processo"}
                </Button>
              )}
              {acoes.criar && !registro.preProcesso && (
                <Button
                  variant="outline"
                  onClick={() => {
                    mudarIncidente(!incidente);
                    mudarVincular(false);
                  }}
                >
                  {incidente ? "Cancelar incidente" : "Criar incidente"}
                </Button>
              )}
            </div>
            {incidente && (
              <FormularioProcesso
                ficha={ficha}
                incidente
                salvar={async (dados) => {
                  await enviar("registro", dados);
                  mudarIncidente(false);
                  atualizar();
                }}
              />
            )}
            {vincular && (
              <Formulario
                esquema={vinculoSchema}
                inicial={{ papel: "incidente" }}
                salvar={async (dados) => {
                  await enviar(base + "/vincular", dados);
                  mudarVincular(false);
                  atualizar();
                }}
              >
                <Campo
                  nome="papel"
                  rotulo="Papel do outro processo"
                  opcoes={
                    vinculos.some(
                      ({ incidenteId, historico }) =>
                        !historico && incidenteId === registro.id,
                    )
                      ? papeis.slice(1)
                      : papeis
                  }
                  obrigatorio
                />
                <Campo
                  nome="outroId"
                  rotulo="Processo a vincular"
                  url={opcoesProcesso + "processos"}
                  obrigatorio
                  buscar
                />
              </Formulario>
            )}
            {vinculos.length ? (
              <ul className="divide-y divide-border rounded-lg border border-border bg-card px-4">
                {vinculos.map((item) => {
                  const principal = item.incidenteId === registro.id;
                  const id = principal ? item.principalId : item.incidenteId;
                  return (
                    <li
                      key={`${item.historico}-${item.id}`}
                      className="flex flex-wrap items-center gap-2 py-2"
                    >
                      <Badge>{principal ? "Principal" : "Incidente"}</Badge>
                      {item.historico && <Badge>Histórico</Badge>}
                      <Button variant="link" onClick={() => abrir(id)}>
                        {(principal ? item.principal : item.incidente) ??
                          "#" + id}
                      </Button>
                      {acoes.editar && !item.historico && (
                        <ConfirmDialog
                          destructive
                          title="Desvincular processo"
                          description="Confirme a remoção do vínculo entre os processos."
                          trigger={
                            <Button
                              size="icon"
                              variant="ghost"
                              aria-label="Desvincular processo"
                            >
                              <Unlink aria-hidden="true" />
                            </Button>
                          }
                          onConfirm={async () => {
                            await enviar(base + "/desvincular/" + item.id);
                            atualizar();
                          }}
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState title="Nenhum processo vinculado" />
            )}
          </TabsContent>
          <TabsContent value="andamentos">
            <Andamentos
              ficha={ficha}
              editar={acoes.editar}
              criarTarefa={acoes.criarTarefa}
              atualizar={atualizar}
            />
            <EventosHistoricos
              eventos={ficha.eventosHistoricos.filter(
                (item) => item.andamentoId,
              )}
            />
          </TabsContent>
          {acoes.verTarefas && (
            <TabsContent value="tarefas">
              <TarefasLista
                usuario=""
                vinculo={{ processoId: registro.id, arquivadas: "todas" }}
              />
            </TabsContent>
          )}
          {acoes.publicacoes && (
            <TabsContent value="publicacoes">
              {ficha.publicacoes.length ? (
                <ul className="grid gap-2">
                  {ficha.publicacoes.map((item) => (
                    <li
                      key={item.id}
                      className="rounded-md border border-border bg-card p-3"
                    >
                      <Link
                        className="font-medium underline"
                        href={"/processos/publicacoes?publicacao=" + item.id}
                      >
                        {item.titulo ?? "Publicação #" + item.id}
                      </Link>
                      <p className="text-sm text-muted-foreground">
                        {dataVisivel(item.data)} · Prazo{" "}
                        {dataVisivel(item.prazo)}
                      </p>
                      {item.complemento && (
                        <p className="whitespace-pre-wrap text-sm">
                          {item.complemento}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState title="Nenhuma publicação vinculada" />
              )}
              <EventosHistoricos
                eventos={ficha.eventosHistoricos.filter(
                  (item) => item.publicacaoId,
                )}
              />
            </TabsContent>
          )}
        </Tabs>
      )}
    </div>
  );
}

const dataHoraHistorica = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  dateStyle: "short",
  timeStyle: "short",
});

function EventosHistoricos({
  eventos,
}: {
  eventos: Ficha["eventosHistoricos"];
}) {
  const titulo = useId();
  if (!eventos.length) return null;
  return (
    <section aria-labelledby={titulo} className="mt-4 grid gap-2">
      <h3 id={titulo} className="font-semibold">
        Histórico do legado
      </h3>
      <ul className="divide-y divide-border rounded-lg border border-border bg-card px-4">
        {eventos.map((item) => (
          <li key={item.id} className="grid gap-1 py-2">
            <p className="font-medium">
              {item.titulo ??
                (item.publicacaoId
                  ? "Publicação #" + item.publicacaoId
                  : "Andamento #" + item.andamentoId)}
            </p>
            <p className="text-sm text-muted-foreground">
              {item.data && (
                <>{dataHoraHistorica.format(new Date(item.data))} · </>
              )}
              {item.etapa}
            </p>
            {item.complemento && (
              <p className="whitespace-pre-wrap text-sm">{item.complemento}</p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Andamentos({
  ficha,
  editar,
  criarTarefa,
  atualizar,
}: {
  ficha: Ficha;
  editar: boolean;
  criarTarefa: boolean;
  atualizar: () => void;
}) {
  const [selecao, selecionar] = useState<string>();
  const etapas = usarDados<Etapas>(
    selecao ? api + "registro/" + ficha.registro.id + "/etapas" : undefined,
  );
  const item = ficha.andamentos.find(({ id }) => id === selecao);
  return (
    <div className="grid gap-4">
      {editar && (
        <div>
          <Button onClick={() => selecionar(selecao ? undefined : "novo")}>
            {selecao ? "Cancelar edição" : "Novo andamento"}
          </Button>
        </div>
      )}
      {selecao && (
        <Formulario
          key={selecao}
          esquema={andamentoSchema}
          inicial={
            item
              ? {
                  data: item.data
                    ? dataISOEmSP(new Date(item.data))
                    : undefined,
                  titulo: item.titulo,
                  texto: item.texto,
                  tipoAndamentoId: item.tipoAndamentoId,
                  publicacaoEtapaId: item.publicacaoEtapaId,
                  etapaVerificada: item.etapaVerificada,
                }
              : { data: dataISOEmSP(new Date()), etapaVerificada: false }
          }
          salvar={async (dados) => {
            await enviar(
              "registro/" +
                ficha.registro.id +
                "/andamento" +
                (item ? "/" + item.id : ""),
              dados,
            );
            selecionar(undefined);
            atualizar();
          }}
        >
          <Campo nome="titulo" rotulo="Título" obrigatorio />
          <Campo
            nome="data"
            rotulo="Data do andamento"
            tipo="data"
            obrigatorio
          />
          <Campo
            nome="tipoAndamentoId"
            rotulo="Tipo de andamento"
            url={opcoesProcesso + "tipos-de-andamento"}
            obrigatorio
          />
          <Campo
            nome="publicacaoEtapaId"
            rotulo="Etapa"
            opcoes={
              etapas.dados?.map(({ id, etapaNome }) => ({
                id,
                nome: etapaNome,
              })) ?? []
            }
          />
          <Campo
            nome="etapaVerificada"
            rotulo="Etapa verificada"
            tipo="marcacao"
          />
          <Campo nome="texto" rotulo="Texto do andamento" tipo="multilinha" />
        </Formulario>
      )}
      {ficha.andamentos.length ? (
        <ul className="grid gap-2">
          {ficha.andamentos.map((andamento) => (
            <li
              key={andamento.id}
              className="rounded-lg border border-border bg-card p-3"
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-semibold">{andamento.titulo}</h3>
                {editar && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Editar andamento"
                    onClick={() => selecionar(andamento.id)}
                  >
                    <Pencil aria-hidden="true" />
                  </Button>
                )}
              </div>
              <p className="text-sm text-muted-foreground">
                {dataVisivel(andamento.data)} · {andamento.tipo}
                {andamento.etapaVerificada && " · Etapa verificada"}
              </p>
              {criarTarefa && (
                <Button className="mt-2" asChild variant="outline" size="sm">
                  <Link href={"/tarefas/nova?andamento=" + andamento.id}>
                    Adicionar tarefa
                  </Link>
                </Button>
              )}
              {andamento.texto && (
                <p className="mt-2 whitespace-pre-wrap break-words text-sm">
                  {andamento.texto}
                </p>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="Nenhum andamento registrado" />
      )}
    </div>
  );
}
