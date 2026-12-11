"use client";

import {
  catalogosProcessuais,
  schemasCatalogosProcessuais,
  type CatalogoProcessual,
} from "@curciol/shared/processos";
import {
  Button,
  ConfirmDialog,
  PageContainer,
  PageHeader,
  type ColunaDef,
} from "@curciol/ui";
import { Eye, Pencil, Plus } from "lucide-react";
import { useState } from "react";
import {
  api,
  Campo,
  Dados,
  enviar,
  EstadoConsulta,
  Formulario,
  Painel,
  TabelaProcessual,
  usarAcao,
  usarConsulta,
  usarDados,
  usarVersao,
  type Acoes,
} from "./comum";

type Item = { id: string; nome: string };
type PainelAtivo = { acao: "criar" } | { acao: "editar" | "ver"; id: string };
const flagsEtapa = [
  ["judicial", "Judicial"],
  ["extrajudicial", "Extrajudicial"],
  ["ocultaCliente", "Ocultar para o cliente"],
  ["aberturaJudicial", "Abertura judicial"],
  ["aberturaExtrajudicial", "Abertura extrajudicial"],
  ["padrao", "Etapa padrão"],
  ["padraoPreProcesso", "Padrão de pré-processo"],
];
const tiposPrazo = [
  { id: "UTIL", nome: "Dias úteis" },
  { id: "CORRIDO", nome: "Dias corridos" },
];
const status = [
  ["CADASTRADO", "Cadastrado"],
  ["RASCUNHO", "Rascunho"],
  ["DEPOSITADO", "Depositado"],
  ["QUITADO", "Quitado"],
].map(([id, nome]) => ({ id, nome }));

export function CadastroProcessual({
  catalogo,
  acoes,
  classificar,
  excluirClassificacao,
}: {
  catalogo: CatalogoProcessual;
  acoes: Acoes;
  classificar: boolean;
  excluirClassificacao: boolean;
}) {
  const titulo = catalogosProcessuais[catalogo][0];
  const base = "catalogos/" + catalogo;
  const [painel, mudarPainel] = useState<PainelAtivo>();
  const [versao, atualizar] = usarVersao();
  const fonte = usarConsulta(base, {}, false, { nome: "nome" });
  const lista = usarDados<{ itens: Item[]; total: number }>(
    fonte.endereco,
    versao,
    true,
  );
  const detalhe = usarDados<Record<string, unknown>>(
    painel && "id" in painel ? api + base + "/" + painel.id : undefined,
    versao,
  );
  const mutacao = usarAcao();
  const esquema = schemasCatalogosProcessuais[catalogo];
  const colunas: ColunaDef<Item>[] = [
    {
      id: "acoes",
      rotulo: "Ações",
      enableSorting: false,
      cell: ({ row }) => (
        <div className="flex gap-1">
          <Button
            size="icon"
            variant="ghost"
            aria-label="Visualizar cadastro"
            onClick={() => mudarPainel({ acao: "ver", id: row.original.id })}
          >
            <Eye aria-hidden="true" />
          </Button>
          {acoes.editar && (
            <Button
              size="icon"
              variant="ghost"
              aria-label="Editar cadastro"
              onClick={() =>
                mudarPainel({ acao: "editar", id: row.original.id })
              }
            >
              <Pencil aria-hidden="true" />
            </Button>
          )}
        </div>
      ),
    },
    {
      id: "nome",
      rotulo: "Nome",
      identificadora: true,
      accessorKey: "nome",
      filtro: { tipo: "texto" },
    },
  ];
  const fechar = () => mudarPainel(undefined);
  function formulario(item?: Record<string, unknown>) {
    const inicial = Object.fromEntries(
      Object.keys(esquema.shape).map((chave) => [chave, item?.[chave]]),
    );
    for (const [chave] of flagsEtapa)
      if (chave in inicial) inicial[chave] ??= false;
    if ("gatilhos" in inicial) inicial.gatilhos ??= [];
    return (
      <Formulario
        key={String(item?.id ?? catalogo)}
        esquema={esquema}
        inicial={inicial}
        salvar={async (dados) => {
          const destino = item ? base + "/" + String(item.id) : base;
          const resultado = await enviar<{ padroesSubstituidos: string[] }>(
            destino,
            dados,
          );
          fechar();
          atualizar();
          const substituidos = resultado.padroesSubstituidos;
          await mutacao.executar(
            async () => {},
            substituidos.length
              ? "Padrões substituídos: " + substituidos.join(", ")
              : "Cadastro salvo.",
          );
        }}
      >
        <Campos catalogo={catalogo} />
      </Formulario>
    );
  }
  return (
    <PageContainer>
      <PageHeader
        title={titulo}
        actions={
          <>
            {classificar && (
              <Button
                variant="outline"
                disabled={mutacao.ocupado}
                onClick={() =>
                  void mutacao.executar(async () => {
                    await enviar(base + "/classificar");
                    atualizar();
                  }, "Classificação concluída.")
                }
              >
                Classificar publicações
              </Button>
            )}
            {excluirClassificacao && (
              <ConfirmDialog
                destructive
                title="Excluir classificação"
                description="Confirme a exclusão da classificação automática."
                trigger={
                  <Button variant="outline">Excluir classificação</Button>
                }
                onConfirm={async () => {
                  await enviar(base + "/excluir-classificacao");
                  atualizar();
                }}
              />
            )}
            {acoes.criar && (
              <Button onClick={() => mudarPainel({ acao: "criar" })}>
                <Plus aria-hidden="true" />
                Novo cadastro
              </Button>
            )}
          </>
        }
      />
      {mutacao.feedback}
      <TabelaProcessual
        nome={titulo}
        colunas={colunas}
        fonte={fonte}
        consulta={lista}
        versao={atualizar}
      />
      <Painel
        aberto={Boolean(painel)}
        fechar={fechar}
        titulo={
          painel?.acao === "criar"
            ? "Novo cadastro"
            : painel?.acao === "editar"
              ? "Editar cadastro"
              : "Detalhe do cadastro"
        }
        descricao={titulo}
      >
        {painel?.acao === "criar"
          ? formulario()
          : painel && (
              <EstadoConsulta consulta={detalhe} carregar={atualizar}>
                {(item) =>
                  painel.acao === "editar" ? (
                    formulario(item)
                  ) : (
                    <div className="grid gap-4">
                      <Dados
                        campos={[
                          ["Nome", String(item.nome ?? "—")],
                          ...Object.entries({
                            codigo: "Código",
                            descricao: "Descrição",
                            ordemPrioridade: "Prioridade",
                            cor: "Cor",
                            prazo: "Quantidade de dias",
                            addDias: "Deslocamento em dias",
                            palavras: "Palavras-chave",
                            gatilhos: "Gatilhos de busca",
                          })
                            .filter(([chave]) => item[chave] != null)
                            .map(([chave, rotulo]): [string, string] => [
                              rotulo,
                              Array.isArray(item[chave])
                                ? item[chave].join(", ")
                                : String(item[chave]),
                            ]),
                          ...flagsEtapa
                            .filter(
                              ([chave]) => typeof item[chave] === "boolean",
                            )
                            .map(([chave, rotulo]): [string, string] => [
                              rotulo,
                              item[chave] ? "Sim" : "Não",
                            ]),
                        ]}
                      />
                      <div className="flex flex-wrap gap-2">
                        {acoes.editar && "id" in painel && (
                          <Button
                            variant="outline"
                            onClick={() =>
                              mudarPainel({ acao: "editar", id: painel.id })
                            }
                          >
                            Editar cadastro
                          </Button>
                        )}
                        {acoes.excluir && (
                          <ConfirmDialog
                            destructive
                            title="Inativar cadastro"
                            description="O sistema verificará se o cadastro está em uso."
                            trigger={
                              <Button variant="outline">
                                Inativar cadastro
                              </Button>
                            }
                            onConfirm={async () => {
                              await enviar(
                                base + "/" + String(item.id) + "/inativar",
                              );
                              fonte.alterar({ ...fonte.consulta, page: 1 });
                              fechar();
                              atualizar();
                            }}
                          />
                        )}
                      </div>
                    </div>
                  )
                }
              </EstadoConsulta>
            )}
      </Painel>
    </PageContainer>
  );
}

function Campos({ catalogo }: { catalogo: CatalogoProcessual }) {
  const opcoes = api + "opcoes/" + catalogo + "/";
  return (
    <>
      <Campo nome="nome" rotulo="Nome" obrigatorio />
      {(catalogo === "envolvimentos" || catalogo === "status-processuais") && (
        <Campo
          nome="tipoProcessoId"
          rotulo="Tipo de processo"
          url={opcoes + "tipos-de-processo"}
          obrigatorio
        />
      )}
      {catalogo === "assuntos-do-processo" && (
        <>
          <Campo
            nome="areaId"
            rotulo="Área"
            url={opcoes + "areas-de-processo"}
            obrigatorio
          />
          <Campo nome="descricao" tipo="multilinha" rotulo="Descrição" />
        </>
      )}
      {catalogo === "status-da-requisicao" && (
        <>
          <Campo nome="codigo" rotulo="Código do fluxo" opcoes={status} />
          <Campo nome="cor" tipo="cor" rotulo="Cor" />
        </>
      )}
      {catalogo === "etapas-de-andamentos" && (
        <>
          <Campo
            nome="ordemPrioridade"
            rotulo="Ordem de prioridade"
            tipo="inteiro"
            obrigatorio
          />
          <Campo nome="cor" rotulo="Cor hexadecimal" tipo="cor" obrigatorio />
          <Campo
            nome="descricao"
            rotulo="Descrição"
            tipo="multilinha"
            obrigatorio
          />
          <Campo nome="detalhamento" rotulo="Detalhamento" tipo="multilinha" />
          <Campo
            nome="palavras"
            rotulo="Palavras-chave (uma por linha)"
            tipo="linhas"
            obrigatorio
          />
          {flagsEtapa.map(([chave, rotulo]) => (
            <Campo key={chave} nome={chave} rotulo={rotulo} tipo="marcacao" />
          ))}
        </>
      )}
      {catalogo === "tipos-de-prazo" && (
        <Campo
          nome="codigo"
          rotulo="Contagem em dias"
          opcoes={tiposPrazo}
          obrigatorio
        />
      )}
      {catalogo === "contagem-de-prazo" && (
        <Campo
          nome="addDias"
          rotulo="Dias a adicionar a partir da disponibilização"
          tipo="inteiro"
          obrigatorio
        />
      )}
      {catalogo === "prazos-padroes" && (
        <>
          <Campo
            nome="prazo"
            rotulo="Dias de prazo"
            tipo="inteiro"
            obrigatorio
          />
          <Campo
            nome="tipoPrazoId"
            rotulo="Tipo de prazo"
            url={opcoes + "tipos-de-prazo"}
            obrigatorio
          />
          <Campo
            nome="configBuscaAPartirId"
            rotulo="A partir de"
            url={opcoes + "contagem-de-prazo"}
            obrigatorio
          />
          <Campo
            nome="gatilhos"
            rotulo="Gatilhos de busca (um por linha)"
            tipo="linhas"
          />
        </>
      )}
    </>
  );
}
