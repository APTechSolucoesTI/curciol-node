"use client";

import type { listarNotificacoes } from "@curciol/core/notificacoes";
import { useEstadoListagem } from "@curciol/ui";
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
import { ExternalLink, Mail, MailOpen } from "lucide-react";
import {
  dataVisivel,
  usarAcao,
  usarDados,
  usarVersao,
  type Json,
} from "../processos/comum";
import { apiTarefas, enviarTarefa } from "./comum";
import { parametrosTarefas } from "./lista";

type Resultado = Json<Awaited<ReturnType<typeof listarNotificacoes>>>;
type Item = Resultado["itens"][number];

export function Notificacoes() {
  const router = useRouter();
  const [versao, atualizar] = usarVersao();
  const [busca, buscar] = useEstadoListagem("busca", "", true);
  const [consulta, mudar] = useEstadoListagem<TableQuery>("consulta", {
    page: 1,
    pageSize: 20,
  });
  const { criadoEm = "", ...filtros } = consulta.filters ?? {};
  const [inicio, fim] = criadoEm.split(",");
  const acao = usarAcao();
  const resultado = usarDados<Resultado>(
    apiTarefas +
      "notificacoes?" +
      parametrosTarefas({
        ...filtros,
        q: busca,
        inicio,
        fim,
        sort: consulta.sort,
        dir: consulta.dir,
        page: String(consulta.page),
        pageSize: String(consulta.pageSize),
      }),
    versao,
    true,
  );
  const colunas: ColunaDef<Item>[] = [
    {
      id: "titulo",
      header: "Assunto",
      accessorKey: "titulo",
      identificadora: true,
      filtro: { tipo: "texto" },
    },
    {
      id: "mensagem",
      header: "Mensagem",
      accessorKey: "mensagem",
      filtro: { tipo: "texto" },
      cell: ({ row }) => (
        <p className="max-w-96 whitespace-normal">{row.original.mensagem}</p>
      ),
    },
    {
      id: "remetente",
      header: "Remetente",
      accessorKey: "remetente",
      filtro: { tipo: "texto" },
    },
    {
      id: "criadoEm",
      header: "Data",
      accessorKey: "criadoEm",
      filtro: { tipo: "periodo" },
      cell: ({ row }) => dataVisivel(row.original.criadoEm),
    },
    {
      id: "lida",
      header: "Leitura",
      accessorKey: "lidaEm",
      filtro: {
        tipo: "opcoes",
        opcoes: [
          { valor: "sim", rotulo: "Lida" },
          { valor: "nao", rotulo: "Não lida" },
        ],
      },
      cell: ({ row }) => (row.original.lidaEm ? "Lida" : "Não lida"),
    },
    {
      id: "acoes",
      header: "Ações",
      enableSorting: false,
      cell: ({ row: { original: item } }) => (
        <div className="flex flex-wrap gap-1">
          {item.link && (
            <Button
              variant="ghost"
              size="sm"
              disabled={acao.ocupado}
              onClick={() =>
                void acao.executar(async () => {
                  await enviarTarefa("notificacoes/" + item.id, { lida: true });
                  if (item.link) router.push(item.link);
                }, "")
              }
            >
              <ExternalLink aria-hidden /> Abrir
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            disabled={acao.ocupado}
            onClick={() =>
              void acao.executar(async () => {
                await enviarTarefa("notificacoes/" + item.id, {
                  lida: !item.lidaEm,
                });
                atualizar();
              }, "")
            }
          >
            {item.lidaEm ? <Mail aria-hidden /> : <MailOpen aria-hidden />}
            {item.lidaEm ? "Marcar como não lida" : "Marcar como lida"}
          </Button>
        </div>
      ),
    },
  ];
  return (
    <div className="grid gap-3">
      {acao.feedback}
      <ConfigurableTable
        consultaInicial={consulta}
        listKey="notificacoes"
        columns={colunas}
        getRowId={({ id }) => id}
        data={{
          ...consulta,
          itens: resultado.dados?.itens ?? [],
          total: resultado.dados?.total ?? 0,
        }}
        loading={resultado.carregando}
        error={resultado.erro}
        onChange={mudar}
        onRetry={atualizar}
        toolbar={
          <SearchInput
            defaultValue={busca}
            label="Buscar notificações"
            placeholder="Buscar assunto, mensagem ou remetente…"
            onSearch={(valor) => {
              buscar(valor);
              mudar((anterior) => ({ ...anterior, page: 1 }));
            }}
          />
        }
        empty={<EmptyState title="Nenhuma notificação encontrada" />}
      />
    </div>
  );
}
