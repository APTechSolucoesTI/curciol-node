"use client";

import type {
  detalharPublicacao,
  listarPublicacoes,
} from "@curciol/core/processos/leitura";
import type { listarSugestoesPrazo } from "@curciol/core/publicacoes/prazos";
import { useEstadoListagem } from "@curciol/ui";
import {
  complementoSchema,
  dataPrazoSchema,
  referenciaProcessualSchema,
  vinculoPublicacaoSchema,
} from "@curciol/shared/processos";
import {
  Badge,
  StatusBadge,
  Button,
  EmptyState,
  Input,
  type ColunaDef,
} from "@curciol/ui";
import { Eye } from "lucide-react";
import Link from "next/link";
import { Fragment, useState } from "react";
import { SincronizacaoPublicacoes } from "../publicacoes/sincronizacao";
import { FormularioTarefa } from "../tarefas/formulario";
import { TarefasLista } from "../tarefas/lista";
import {
  api,
  Campo,
  Dados,
  dataVisivel,
  enviar,
  EstadoConsulta,
  Formulario,
  Painel,
  TabelaProcessual,
  usarAcao,
  usarConsulta,
  usarDados,
  usarVersao,
  type Opcao,
  type Json,
} from "./comum";
import { FormularioProcesso } from "./registro";

type Lista = Json<Awaited<ReturnType<typeof listarPublicacoes>>>;
type Ficha = Json<Awaited<ReturnType<typeof detalharPublicacao>>>;
type Sugestoes = Json<Awaited<ReturnType<typeof listarSugestoesPrazo>>>;
type Permissoes = {
  editar: boolean;
  tarefa: boolean;
  verTarefa: boolean;
  criarProcesso: boolean;
  editarProcesso: boolean;
  verProcesso: boolean;
};
type Acao =
  | "sugestoes"
  | "prazo"
  | "entrega"
  | "etapa"
  | "complemento"
  | "vincular"
  | "converter"
  | "remover-prazo"
  | "criar-processo"
  | "propagar-prazo";
const opcoesPublicacao = api + "opcoes/publicacao/";
const tratamentos = [
  { id: "nao-tratado", nome: "Não tratado" },
  { id: "adicionar", nome: "Adicionar tarefa" },
  { id: "andamento", nome: "Em andamento" },
  { id: "expirados", nome: "Prazo expirado" },
  { id: "a-expirar", nome: "Prazo a expirar" },
];
const situacoesPublicacao = [
  { valor: "concluida", rotulo: "Tarefa concluída" },
  { valor: "andamento", rotulo: "Em andamento" },
  { valor: "sem-prazo", rotulo: "Sem prazo" },
  { valor: "nao-tratado", rotulo: "Não tratado" },
  { valor: "adicionar", rotulo: "Adicionar tarefa" },
];
const filtrosColunas = {
  numero: "numero",
  titulo: "titulo",
  etapa: "etapas",
  jornal: "jornais",
  responsavel: "responsavel",
  status: "situacoes",
  data: (valor: string) => {
    const [de, ate] = valor.split(",");
    return { de, ate };
  },
  prazo: (valor: string) => {
    const [prazoDe, prazoAte] = valor.split(",");
    return { prazoDe, prazoAte };
  },
};
const niveis = [
  { id: "PROCESSO", nome: "Processo" },
  { id: "PRINCIPAL", nome: "Processo principal" },
];
const rotulos: Record<Acao, string> = {
  sugestoes: "Sugestão de prazo",
  prazo: "Definir prazo",
  entrega: "Registrar entrega",
  etapa: "Alterar etapa",
  complemento: "Editar complemento",
  vincular: "Vincular processo",
  converter: "Converter pré-processo",
  "remover-prazo": "Remover prazo",
  "criar-processo": "Criar processo",
  "propagar-prazo": "Atualizar prazo das tarefas vinculadas",
};

export function Publicacoes({
  permissoes,
  periodo,
  inicial,
}: {
  permissoes: Permissoes;
  periodo?: { de: string; ate: string };
  inicial?: string;
}) {
  const [selecionada, selecionar] = useState(inicial);
  const [filtros, filtrar] = useEstadoListagem<Record<string, string>>(
    "botoes",
    {},
    true,
  );
  const [versao, atualizar] = usarVersao();
  const fonte = usarConsulta("publicacoes", filtros, true, filtrosColunas);
  const lista = usarDados<Lista>(fonte.endereco, versao, true);
  const detalhe = usarDados<Ficha>(
    selecionada ? api + "publicacoes/" + selecionada : undefined,
    versao,
  );
  const etapas = usarDados<(Opcao & { cor?: string | null })[]>(
    opcoesPublicacao + "etapas-de-andamentos",
    versao,
  );
  const jornais = usarDados<Opcao[]>(opcoesPublicacao + "jornais", versao);
  const colunas: ColunaDef<Lista["itens"][number]>[] = [
    {
      id: "acoes",
      rotulo: "Ações",
      enableSorting: false,
      cell: ({ row }) => (
        <Button
          variant="ghost"
          size="icon"
          aria-label="Visualizar publicação"
          onClick={() => selecionar(row.original.id)}
        >
          <Eye aria-hidden="true" />
        </Button>
      ),
    },
    {
      id: "numero",
      rotulo: "Processo",
      identificadora: true,
      accessorKey: "numero",
      filtro: { tipo: "texto" },
      cell: ({ row }) => (
        <span className="whitespace-nowrap font-mono">
          {row.original.numero ?? "—"}
        </span>
      ),
    },
    {
      id: "titulo",
      rotulo: "Publicação",
      accessorKey: "titulo",
      filtro: { tipo: "texto" },
    },
    {
      id: "data",
      rotulo: "Disponibilização",
      accessorKey: "data",
      filtro: { tipo: "periodo" },
      cell: ({ row }) => dataVisivel(row.original.data),
    },
    {
      id: "prazo",
      rotulo: "Prazo",
      accessorKey: "prazo",
      filtro: { tipo: "periodo" },
      cell: ({ row }) => dataVisivel(row.original.prazo),
    },
    {
      id: "etapa",
      rotulo: "Etapa",
      accessorKey: "etapa",
      filtro: {
        tipo: "opcoes",
        opcoes: (etapas.dados ?? []).map(({ id, nome, cor }) => ({
          valor: id,
          rotulo: nome,
          cor,
        })),
      },
      cell: ({ row }) =>
        row.original.etapa ? (
          <StatusBadge label={row.original.etapa} cor={row.original.etapaCor} />
        ) : (
          "—"
        ),
    },
    {
      id: "jornal",
      rotulo: "Jornal",
      accessorKey: "jornal",
      filtro: {
        tipo: "opcoes",
        opcoes: (jornais.dados ?? []).map(({ id, nome }) => ({
          valor: id,
          rotulo: nome,
        })),
      },
    },
    {
      id: "responsavel",
      rotulo: "Responsável",
      accessorKey: "responsavel",
      filtro: { tipo: "texto" },
    },
    {
      id: "status",
      rotulo: "Situação",
      accessorKey: "status",
      filtro: { tipo: "opcoes", opcoes: situacoesPublicacao },
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-1">
          <Badge>{row.original.status}</Badge>
          {row.original.alerta && (
            <Badge
              variant={
                row.original.alerta === "Prazo expirado"
                  ? "destructive"
                  : "warning"
              }
            >
              {row.original.alerta}
            </Badge>
          )}
          {row.original.etapaVerificada && (
            <Badge variant="success">Etapa verificada</Badge>
          )}
        </div>
      ),
    },
  ];
  function filtro(chave: string) {
    return {
      valor: filtros[chave] ?? "",
      mudar: (valor: string) =>
        filtrar((atual) => ({ ...atual, [chave]: valor })),
    };
  }
  const contadores = lista.dados?.contadores;
  return (
    <div className="grid min-w-0 gap-5">
      {periodo && (
        <SincronizacaoPublicacoes valores={periodo} aoSincronizar={atualizar} />
      )}
      <TabelaProcessual
        nome="Publicações"
        colunas={colunas}
        fonte={fonte}
        consulta={lista}
        versao={atualizar}
        cursor
        ferramentas={
          contadores && (
            <div className="flex flex-wrap gap-2" aria-label="Resumo de prazos">
              {(
                [
                  ["nao-tratado", contadores.naoTratado],
                  ["expirados", contadores.expirados],
                  ["a-expirar", contadores.aExpirar],
                ] as const
              ).map(([id, total]) => (
                <Button
                  key={id}
                  variant={filtros.tratamento === id ? "default" : "outline"}
                  aria-pressed={filtros.tratamento === id}
                  onClick={() =>
                    filtro("tratamento").mudar(
                      filtros.tratamento === id ? "" : id,
                    )
                  }
                >
                  {tratamentos.find((item) => item.id === id)?.nome} ({total})
                </Button>
              ))}
            </div>
          )
        }
        limpar={
          Object.values(filtros).some(Boolean) ? () => filtrar({}) : undefined
        }
      />
      <Painel
        aberto={Boolean(selecionada)}
        fechar={() => selecionar(undefined)}
        titulo="Publicação"
        descricao="Inteiro teor, vínculo processual e tratamento do prazo"
      >
        {selecionada &&
          lista.dados?.itens.some(({ id }) => id === selecionada) && (
            <Navegacao
              itens={lista.dados.itens}
              atual={selecionada}
              selecionar={selecionar}
            />
          )}
        <EstadoConsulta consulta={detalhe} carregar={atualizar}>
          {(ficha) => (
            <Detalhe
              key={ficha.registro.id}
              ficha={ficha}
              permissoes={permissoes}
              atualizar={atualizar}
            />
          )}
        </EstadoConsulta>
      </Painel>
    </div>
  );
}

function Navegacao({
  itens,
  atual,
  selecionar,
}: {
  itens: Lista["itens"];
  atual: string;
  selecionar: (id: string) => void;
}) {
  const posicao = itens.findIndex(({ id }) => id === atual);
  const anterior = itens[posicao - 1];
  const proxima = itens[posicao + 1];
  return (
    <nav
      className="mb-4 flex flex-wrap gap-2"
      aria-label="Publicações da página"
    >
      <Button
        variant="outline"
        disabled={!anterior}
        onClick={() => anterior && selecionar(anterior.id)}
      >
        Publicação anterior
      </Button>
      <Button
        variant="outline"
        disabled={!proxima}
        onClick={() => proxima && selecionar(proxima.id)}
      >
        Próxima publicação
      </Button>
    </nav>
  );
}

function Detalhe({
  ficha,
  permissoes,
  atualizar,
}: {
  ficha: Ficha;
  permissoes: Permissoes;
  atualizar: () => void;
}) {
  const { registro, evento, profissionais, principalId, movimentacoes } = ficha;
  const base = "publicacoes/" + registro.id + "/";
  const [acao, mudarAcao] = useState<Acao>();
  const [criandoTarefa, mudarCriandoTarefa] = useState(false);
  const [tarefaCriada, mudarTarefaCriada] = useState<string>();
  const [propagar, mudarPropagar] = useState(false);
  const [numeroCadastro, mudarNumeroCadastro] = useState<string>();
  const emAberto = !registro.dataEntrega;
  const semDefinicao = !registro.prazo && !registro.confirmaPrazo;
  const mutacao = usarAcao();
  const [versaoSugestoes, tentarSugestoes] = usarVersao();
  const sugestoes = usarDados<Sugestoes>(
    acao === "sugestoes" ? api + base + "sugestoes" : undefined,
    versaoSugestoes,
  );
  async function gravar(caminho: string, dados?: object) {
    await enviar(base + caminho, dados);
    mudarAcao(undefined);
    atualizar();
  }
  function comando(tipo: Acao) {
    return (
      <Button
        key={tipo}
        type="button"
        variant="outline"
        onClick={() => mudarAcao(tipo)}
        disabled={mutacao.ocupado}
      >
        {rotulos[tipo]}
      </Button>
    );
  }
  return (
    <div className="grid gap-5">
      <h2 className="text-xl font-semibold">
        {registro.titulo ?? "Publicação sem título"}
      </h2>
      <Dados
        campos={[
          ["Processo", registro.numeroProcesso],
          ["Número principal informado", registro.numeroProcessoPrincipal],
          ["Disponibilização", dataVisivel(registro.dataDisponibilizacao)],
          ["Prazo", dataVisivel(registro.prazo)],
          ["Entrega", dataVisivel(registro.dataEntrega)],
          ["Referência no diário", registro.termoRefData],
          ["Arquivo", registro.numeroArquivo],
          ["Número da publicação", registro.numeroPublicacao],
          [
            "Tratamento",
            registro.prazo
              ? "Prazo definido"
              : registro.confirmaPrazo
                ? "Sem prazo"
                : "Não tratado",
          ],
          ["Etapa", registro.etapaVerificada ? "Verificada" : "A verificar"],
        ]}
      />
      <div className="flex flex-wrap gap-2">
        {registro.processoId && permissoes.verProcesso && (
          <Button asChild variant="outline">
            <Link href={"/processos?processo=" + registro.processoId}>
              Ver processo
            </Link>
          </Button>
        )}
        {principalId && permissoes.verProcesso && (
          <Button asChild variant="outline">
            <Link href={"/processos?processo=" + principalId}>
              Ver processo principal
            </Link>
          </Button>
        )}
        {emAberto && semDefinicao && comando("sugestoes")}
        {permissoes.editar && (
          <>
            {(["entrega", "etapa", "vincular"] as const).map(comando)}
            {emAberto && (semDefinicao || registro.prazo) && comando("prazo")}
            {evento && comando("complemento")}
            {!registro.processoId &&
              permissoes.criarProcesso &&
              comando("criar-processo")}
            {!registro.processoId &&
              permissoes.editarProcesso &&
              comando("converter")}
            {emAberto && !semDefinicao && !ficha.possuiTarefa && comando("remover-prazo")}
            {emAberto && semDefinicao && (
              <Button
                variant="outline"
                disabled={mutacao.ocupado}
                onClick={() => void mutacao.executar(() => gravar("sem-prazo"))}
              >
                Confirmar sem prazo
              </Button>
            )}
            <Button
              variant="outline"
              disabled={mutacao.ocupado}
              onClick={() => void mutacao.executar(() => gravar("verificar"))}
            >
              {registro.etapaVerificada
                ? "Desmarcar etapa verificada"
                : "Marcar etapa verificada"}
            </Button>
          </>
        )}
        {permissoes.tarefa && permissoes.verTarefa && emAberto && (
          <Button
            disabled={mutacao.ocupado}
            onClick={() => mudarCriandoTarefa(true)}
          >
            Adicionar tarefa
          </Button>
        )}
      </div>
      {mutacao.feedback}
      {acao && (
        <section className="grid gap-4 rounded-lg border border-border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold">{rotulos[acao]}</h3>
            <Button variant="ghost" onClick={() => mudarAcao(undefined)}>
              Fechar ação
            </Button>
          </div>
          {acao === "sugestoes" && (
            <EstadoConsulta consulta={sugestoes} carregar={tentarSugestoes}>
              {({ itens, mensagem }) =>
                itens.length ? (
                  <div className="grid gap-3">
                    <p className="text-sm text-muted-foreground">
                      A contagem desconsidera feriados. Prazos em dias úteis
                      pulam sábados e domingos.
                    </p>
                    <ul className="grid gap-4">
                      {itens.map((item) => (
                        <li
                          key={item.id}
                          className="grid gap-2 rounded-md border border-border p-3"
                        >
                          <p className="font-semibold">{item.titulo}</p>
                          <p className="font-mono">{dataVisivel(item.data)}</p>
                          <p className="whitespace-pre-wrap text-sm">
                            {item.trechos.map((trecho, indice) => (
                              <Fragment key={indice}>
                                {trecho.destaque ? (
                                  <mark className="rounded bg-accent px-1 text-accent-foreground">
                                    {trecho.texto}
                                  </mark>
                                ) : (
                                  trecho.texto
                                )}
                              </Fragment>
                            ))}
                          </p>
                          {permissoes.editar && (
                            <div>
                              <Button
                                disabled={!item.data || mutacao.ocupado}
                                onClick={() =>
                                  void mutacao.executar(() =>
                                    gravar("confirmar-sugestao", {
                                      id: item.id,
                                    }),
                                  )
                                }
                              >
                                Confirmar prazo
                              </Button>
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <EmptyState title={mensagem ?? "Sem sugestões de prazo"} />
                )
              }
            </EstadoConsulta>
          )}
          {(acao === "prazo" || acao === "entrega") && (
            <Formulario
              key={acao}
              esquema={dataPrazoSchema}
              inicial={{
                data: acao === "prazo" ? registro.prazo : registro.dataEntrega,
              }}
              salvar={async (dados) => {
                const resultado = await enviar<{ tarefas: unknown[] }>(
                  base + "prazo",
                  { ...dados, tipo: acao },
                );
                mudarPropagar(
                  acao === "prazo" && Boolean(resultado.tarefas?.length),
                );
                mudarAcao(
                  acao === "prazo" && resultado.tarefas?.length
                    ? "propagar-prazo"
                    : undefined,
                );
                atualizar();
              }}
            >
              <Campo
                nome="data"
                tipo="data"
                rotulo={acao === "prazo" ? "Data do prazo" : "Data de entrega"}
                obrigatorio
              />
            </Formulario>
          )}
          {acao === "propagar-prazo" && propagar && registro.prazo && (
            <>
              <p className="text-sm">
                Aplicar a nova data às tarefas desta publicação?
              </p>
              <div>
                <Button
                  disabled={mutacao.ocupado}
                  onClick={() =>
                    void mutacao.executar(() =>
                      gravar("propagar-prazo", { data: registro.prazo }),
                    )
                  }
                >
                  Atualizar tarefas
                </Button>
              </div>
            </>
          )}
          {acao === "etapa" && (
            <Formulario
              esquema={referenciaProcessualSchema}
              inicial={{ id: registro.publicacaoEtapaId }}
              salvar={(dados) => gravar("etapa", dados)}
            >
              <Campo
                nome="id"
                rotulo="Etapa"
                url={opcoesPublicacao + "etapas-de-andamentos"}
                obrigatorio
              />
            </Formulario>
          )}
          {acao === "complemento" && (
            <Formulario
              esquema={complementoSchema}
              inicial={{ complemento: evento?.complemento ?? null }}
              salvar={(dados) => gravar("complemento", dados)}
            >
              <Campo
                nome="complemento"
                tipo="multilinha"
                rotulo="Complemento"
              />
            </Formulario>
          )}
          {(acao === "vincular" || acao === "converter") && (
            <Formulario
              key={acao}
              esquema={vinculoPublicacaoSchema}
              inicial={{ nivel: "PROCESSO" }}
              salvar={(dados) => gravar(acao, dados)}
            >
              <Campo
                nome="processoId"
                rotulo={acao === "vincular" ? "Processo" : "Pré-processo"}
                url={
                  opcoesPublicacao +
                  (acao === "vincular" ? "processos" : "pre-processos")
                }
                obrigatorio
                buscar
              />
              <Campo
                nome="nivel"
                rotulo="Papel do processo"
                opcoes={
                  permissoes.editarProcesso && registro.processoId
                    ? niveis
                    : niveis.slice(0, 1)
                }
                obrigatorio
              />
            </Formulario>
          )}
          {acao === "remover-prazo" && (
            <div>
              <Button
                variant="destructive"
                disabled={mutacao.ocupado}
                onClick={() => void mutacao.executar(() => gravar(acao))}
              >
                Confirmar remoção do prazo
              </Button>
            </div>
          )}
          {acao === "criar-processo" && numeroCadastro && (
            <FormularioProcesso
              numeroDaPublicacao={numeroCadastro}
              salvar={(dados) => gravar(acao, dados)}
            />
          )}
          {acao === "criar-processo" && !numeroCadastro && (
            <div>
              <Button
                disabled={mutacao.ocupado}
                onClick={() =>
                  void mutacao.executar(async () => {
                    const resposta = await enviar<{
                      requerCadastro?: boolean;
                      numeroCnjNumero?: string;
                    }>(base + acao);
                    if (resposta.requerCadastro && resposta.numeroCnjNumero) {
                      mudarNumeroCadastro(resposta.numeroCnjNumero);
                    } else {
                      mudarAcao(undefined);
                      atualizar();
                    }
                  }, "")
                }
              >
                Criar e vincular processo
              </Button>
            </div>
          )}
        </section>
      )}
      {criandoTarefa && <section className="grid gap-3 rounded-lg border border-border bg-card p-4" aria-label="Nova tarefa da publicação">
        <h3 className="font-semibold">Nova tarefa da publicação</h3>
        <FormularioTarefa origem={{ publicacaoId: registro.id, titulo: registro.numeroProcesso ?? "", prazoEntrega: registro.prazo ?? undefined }}
          salvo={(id) => { mudarTarefaCriada(id); mudarCriandoTarefa(false); atualizar(); }}
          fechar={() => mudarCriandoTarefa(false)} />
      </section>}
      {tarefaCriada && <p role="status" className="text-sm">Tarefa criada. <Link className="text-primary-action underline" href={"/tarefas/" + tarefaCriada}>Abrir tarefa</Link></p>}
      {permissoes.verTarefa && ficha.possuiTarefa && <details className="grid gap-3 rounded-lg border border-border bg-card p-3">
        <summary className="cursor-pointer text-sm font-semibold">Tarefas vinculadas</summary>
        <TarefasLista key={registro.id + "/" + String(tarefaCriada)} usuario="" vinculo={{ publicacaoId: registro.id, arquivadas: "todas" }} />
      </details>}
      <section className="grid gap-3">
        <h3 className="font-semibold">Inteiro teor</h3>
        {[
          registro.cabecalho,
          registro.texto,
          registro.rodape,
          evento?.complemento,
        ]
          .filter(Boolean)
          .map((parte, indice) => (
            <p key={indice} className="whitespace-pre-wrap break-words text-sm">
              {parte}
            </p>
          ))}
        {profissionais.length > 0 && (
          <p className="text-sm">
            Profissionais: {profissionais.map(({ nome }) => nome).join(", ")}
          </p>
        )}
      </section>
      <section className="grid gap-2">
        <h3 className="font-semibold">Movimentações</h3>
        {movimentacoes.length ? (
          <ul className="divide-y divide-border">
            {movimentacoes.map((item) => (
              <li key={item.id} className="py-2 text-sm">
                {dataVisivel(item.criadoEm)} · {item.descricao}
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="Nenhuma movimentação registrada" />
        )}
      </section>
    </div>
  );
}
