"use client";

import {
  configuracaoTarefasSchema,
  preferenciaSistemaSchema,
  statusTarefaSchema,
} from "@curciol/shared/tarefas";
import {
  Button,
  ConfigurableTable,
  EmptyState,
  SearchInput,
  type ColunaDef,
  type TableQuery,
} from "@curciol/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  Campo,
  EstadoConsulta,
  Formulario,
  Painel,
  usarDados,
  usarVersao,
} from "../processos/comum";
import {
  apiTarefas,
  enviarTarefa,
  StatusDaTarefa,
  type OpcoesTarefa,
  type StatusTarefa,
} from "./comum";

export function ConfiguracaoTarefas({
  editar,
  masters,
}: {
  editar: boolean;
  masters: boolean;
}) {
  const [versao, atualizar] = usarVersao();
  const consulta = usarDados<OpcoesTarefa & { masterIds: string[] }>(
    apiTarefas + "configuracao",
    versao,
  );
  return (
    <EstadoConsulta consulta={consulta} carregar={atualizar}>
      {(opcoes) => (
        <div className="grid gap-4">
          <section className="grid gap-2 rounded-lg border border-border bg-card p-4">
            <h2 className="text-xl font-semibold">Status do fluxo</h2>
            {opcoes.colunas.length ? (
              <ul className="grid gap-2 text-sm sm:grid-cols-3">
                <li>
                  Inicial{" "}
                  <strong>
                    {opcoes.colunas.find(({ inicial }) => inicial)?.nome ??
                      "A configurar"}
                  </strong>
                </li>
                <li>
                  Conclusão{" "}
                  <strong>
                    {opcoes.colunas
                      .filter(({ fim, cancelado }) => fim && !cancelado)
                      .map(({ nome }) => nome)
                      .join(", ") || "A configurar"}
                  </strong>
                </li>
                <li>
                  Cancelamento{" "}
                  <strong>
                    {opcoes.colunas.find(({ cancelado }) => cancelado)?.nome ??
                      "A configurar"}
                  </strong>
                </li>
              </ul>
            ) : (
              <EmptyState title="Cadastre os status de tarefas para começar" />
            )}
          </section>
          <section className="rounded-lg border border-border bg-card p-4">
            <Formulario
              esquema={configuracaoTarefasSchema}
              inicial={{
                temDtvalidacao: opcoes.temDtvalidacao,
                dtvalidacaoObrigatoria: opcoes.dtvalidacaoObrigatoria,
                ...(masters ? { masterIds: opcoes.masterIds } : {}),
              }}
              salvar={async (dados) => {
                await enviarTarefa("configuracao", dados);
                atualizar();
              }}
              somenteLeitura={!editar}
            >
              <Campo
                nome="temDtvalidacao"
                rotulo="Habilitar prazo de validação"
                tipo="marcacao"
              />
              <Campo
                nome="dtvalidacaoObrigatoria"
                rotulo="Prazo de validação obrigatório"
                tipo="marcacao"
              />
              {masters && (
                <Campo
                  nome="masterIds"
                  rotulo="Usuários líderes de tarefas"
                  opcoes={opcoes.destinatarios}
                  multiplas
                />
              )}
              {!masters && opcoes.masterIds.length > 0 && (
                <div className="text-sm">
                  <p className="font-medium">Usuários líderes de tarefas</p>
                  <p>
                    {opcoes.destinatarios
                      .filter(({ id }) => opcoes.masterIds.includes(id))
                      .map(({ nome }) => nome)
                      .join(", ")}
                  </p>
                </div>
              )}
            </Formulario>
          </section>
        </div>
      )}
    </EstadoConsulta>
  );
}

const novoStatus = {
  nome: "",
  cor: "#1686A7",
  kanban: 1,
  inicial: false,
  fim: false,
  cancelado: false,
};
export function ListaStatusTarefa({
  criar,
  editar,
  exportar,
}: {
  criar: boolean;
  editar: boolean;
  exportar: boolean;
}) {
  const [versao, atualizar] = usarVersao();
  const consulta = usarDados<OpcoesTarefa>(apiTarefas + "opcoes", versao);
  const [painel, abrir] = useState<StatusTarefa | "novo">();
  const [busca, buscar] = useState("");
  const [query, mudar] = useState<TableQuery>({ page: 1, pageSize: 10 });
  const colunas: ColunaDef<StatusTarefa>[] = [
    {
      id: "nome",
      header: "Nome",
      accessorKey: "nome",
      identificadora: true,
      cell: ({ row }) => <StatusDaTarefa status={row.original} />,
    },
    { id: "kanban", header: "Kanban", accessorKey: "kanban", numerica: true },
    ...(["inicial", "fim", "cancelado"] as const).map((id) => ({
      id,
      header: { inicial: "Inicial", fim: "Final", cancelado: "Cancelado" }[id],
      enableSorting: false,
      cell: ({ row }: { row: { original: StatusTarefa } }) =>
        row.original[id] ? "Sim" : "Não",
    })),
    {
      id: "acoes",
      header: "Ações",
      enableSorting: false,
      cell: ({ row }) =>
        editar && (
          <Button variant="ghost" onClick={() => abrir(row.original)}>
            Editar
          </Button>
        ),
    },
  ];
  return (
    <EstadoConsulta consulta={consulta} carregar={atualizar}>
      {({ colunas: status }) => {
        const termo = busca.toLocaleLowerCase("pt-BR");
        const itens = status
          .filter(
            ({ nome, kanban }) =>
              nome.toLocaleLowerCase("pt-BR").includes(termo) ||
              String(kanban) === busca,
          )
          .sort(
            (a, b) =>
              (query.dir === "desc" ? -1 : 1) *
              (query.sort === "kanban"
                ? a.kanban - b.kanban
                : a.nome.localeCompare(b.nome, "pt-BR")),
          );
        const page = Math.min(
          query.page,
          Math.max(1, Math.ceil(itens.length / query.pageSize)),
        );
        function inicial() {
          if (!painel || painel === "novo") return novoStatus;
          const { nome, cor, kanban, inicial, fim, cancelado } = painel;
          return { nome, cor, kanban, inicial, fim, cancelado };
        }
        return (
          <>
            <ConfigurableTable
              listKey="tarefas-status"
              columns={colunas}
              getRowId={({ id }) => id}
              onChange={mudar}
              data={{
                ...query,
                page,
                total: itens.length,
                itens: itens.slice(
                  (page - 1) * query.pageSize,
                  page * query.pageSize,
                ),
              }}
              empty={
                <EmptyState
                  title={
                    busca
                      ? "Nenhum status corresponde à busca"
                      : "Nenhum status cadastrado"
                  }
                />
              }
              toolbar={
                <>
                  <SearchInput
                    label="Buscar status"
                    placeholder="Buscar nome ou posição…"
                    onSearch={(valor) => {
                      buscar(valor);
                      mudar((atual) => ({ ...atual, page: 1 }));
                    }}
                  />
                  {criar && (
                    <Button onClick={() => abrir("novo")}>Cadastrar</Button>
                  )}
                  {exportar &&
                    (["csv", "xlsx", "pdf", "xml"] as const).map((formato) => (
                      <Button key={formato} variant="outline" asChild>
                        <a
                          href={
                            apiTarefas +
                            "status/exportar?formato=" +
                            formato +
                            "&q=" +
                            encodeURIComponent(busca)
                          }
                        >
                          Baixar {formato.toUpperCase()}
                        </a>
                      </Button>
                    ))}
                </>
              }
            />
            {painel && (
              <Painel
                aberto
                fechar={() => abrir(undefined)}
                titulo={
                  painel === "novo" ? "Cadastrar status" : "Editar status"
                }
                descricao="Defina a posição, a cor e o papel da coluna."
              >
                <Formulario
                  esquema={statusTarefaSchema}
                  inicial={inicial()}
                  salvar={async (dados) => {
                    await enviarTarefa(
                      painel === "novo" ? "status" : "status/" + painel.id,
                      dados,
                    );
                    abrir(undefined);
                    atualizar();
                  }}
                >
                  <Campo nome="nome" rotulo="Nome" obrigatorio />
                  <Campo
                    nome="kanban"
                    rotulo="Posição no kanban"
                    tipo="inteiro"
                    obrigatorio
                  />
                  <Campo nome="cor" rotulo="Cor" tipo="cor" obrigatorio />
                  <Campo nome="inicial" rotulo="Inicial" tipo="marcacao" />
                  <Campo nome="fim" rotulo="Final" tipo="marcacao" />
                  <Campo nome="cancelado" rotulo="Cancelado" tipo="marcacao" />
                </Formulario>
              </Painel>
            )}
          </>
        );
      }}
    </EstadoConsulta>
  );
}

export function PreferenciasSistema() {
  const router = useRouter();
  const [versao, atualizar] = usarVersao();
  const consulta = usarDados<{ zoom: number; menuFixado: boolean }>(
    apiTarefas + "preferencias",
    versao,
  );
  return (
    <EstadoConsulta consulta={consulta} carregar={atualizar}>
      {(dados) => (
        <section className="rounded-lg border border-border bg-card p-4">
          <Formulario
            esquema={preferenciaSistemaSchema}
            inicial={dados}
            salvar={async (valores) => {
              await enviarTarefa("preferencias", valores);
              router.refresh();
            }}
          >
            <Campo
              nome="zoom"
              rotulo="Zoom da tela (%)"
              tipo="inteiro"
              obrigatorio
            />
            <Campo nome="menuFixado" rotulo="Menu fixado" tipo="marcacao" />
          </Formulario>
        </section>
      )}
    </EstadoConsulta>
  );
}
