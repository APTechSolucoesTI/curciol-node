"use client";

import type { listarNotificacoes } from "@curciol/core/notificacoes";
import {
  Button,
  ConfigurableTable,
  EmptyState,
  Input,
  Label,
  type ColunaDef,
  type TableQuery,
} from "@curciol/ui";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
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
  const id = useId();
  const [versao, atualizar] = usarVersao();
  const [filtro, filtrar] = useState({ titulo: "", mensagem: "" });
  const [consulta, mudar] = useState<TableQuery>({ page: 1, pageSize: 10 });
  const acao = usarAcao();
  const resultado = usarDados<Resultado>(
    apiTarefas +
      "notificacoes?" +
      parametrosTarefas({
        ...filtro,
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
      enableSorting: false,
    },
    {
      id: "mensagem",
      header: "Mensagem",
      enableSorting: false,
      cell: ({ row }) => (
        <p className="max-w-96 whitespace-normal">{row.original.mensagem}</p>
      ),
    },
    {
      id: "remetente",
      header: "De",
      accessorKey: "remetente",
      enableSorting: false,
    },
    {
      id: "criadoEm",
      header: "Data",
      enableSorting: false,
      cell: ({ row }) => dataVisivel(row.original.criadoEm),
    },
    {
      id: "lida",
      header: "Leitura",
      enableSorting: false,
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
              Abrir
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
        toolbar={(
          [
            ["titulo", "Assunto"],
            ["mensagem", "Mensagem"],
          ] as const
        ).map(([chave, rotulo]) => (
          <div key={chave} className="grid gap-1">
            <Label htmlFor={id + chave}>{rotulo}</Label>
            <Input
              id={id + chave}
              value={filtro[chave]}
              maxLength={255}
              onChange={(e) => {
                filtrar({ ...filtro, [chave]: e.target.value });
                mudar((anterior) => ({ ...anterior, page: 1 }));
              }}
            />
          </div>
        ))}
        empty={<EmptyState title="Nenhuma notificação encontrada" />}
      />
    </div>
  );
}
