"use client";

import type { listarTarefas } from "@curciol/core/tarefas/leitura";
import type { opcoesTarefa } from "@curciol/core/tarefas/configuracao";
import type { consultarTarefa } from "@curciol/core/tarefas";
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@curciol/ui";
import type { ReactNode } from "react";
import { useState } from "react";
import { requisitar } from "../../lib/api-cliente";
import { usarAcao, type Json } from "../processos/comum";

export const apiTarefas = "/api/tarefas/";
export type ListaTarefas = Json<Awaited<ReturnType<typeof listarTarefas>>>;
export type ItemTarefa = ListaTarefas["itens"][number];
export type OpcoesTarefa = Json<Awaited<ReturnType<typeof opcoesTarefa>>>;
export type FichaTarefa = Json<Awaited<ReturnType<typeof consultarTarefa>>>;
export type StatusTarefa = OpcoesTarefa["colunas"][number];

export function enviarTarefa<T = unknown>(caminho: string, dados?: object) {
  return requisitar<T>(apiTarefas + caminho, {
    method: "POST",
    body: JSON.stringify(dados ?? {}),
  });
}

export function StatusDaTarefa({
  status,
  alerta,
}: {
  status: StatusTarefa;
  alerta?: ItemTarefa["alertaPrazo"];
}) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      <Badge
        variant={
          status.cancelado ? "destructive" : status.fim ? "success" : "default"
        }
        className="gap-1.5"
      >
        <span
          aria-hidden
          className="size-2 rounded-full border border-border"
          style={{ backgroundColor: status.cor }}
        />
        {status.nome}
      </Badge>
      {alerta && (
        <Badge variant={alerta === "expirado" ? "destructive" : "warning"}>
          {alerta === "expirado" ? "Prazo expirado" : "Prazo a expirar"}
        </Badge>
      )}
    </span>
  );
}

export function SelosSubtarefas({ item }: { item: ItemTarefa }) {
  if (item.tarefaPrincipalId)
    return <Badge variant="info">Subtarefa de #{item.tarefaPrincipalId}</Badge>;
  if (item.status.fim || !item.subtarefas.total) return null;
  return (
    <Badge variant={item.subtarefas.pendentes ? "warning" : "success"}>
      {item.subtarefas.pendentes
        ? item.subtarefas.pendentes + " por finalizar"
        : "Subtarefas finalizadas"}
    </Badge>
  );
}

export function SeletorTarefa({
  children,
  ...props
}: React.ComponentProps<"select">) {
  return (
    <select
      {...props}
      className="min-h-11 w-full rounded-md border border-input bg-card px-2 text-sm focus-visible:outline-2 focus-visible:outline-ring lg:min-h-9"
    >
      {children}
    </select>
  );
}

export function DialogoTarefa({
  titulo,
  descricao,
  fechar,
  children,
}: {
  titulo: string;
  descricao: string;
  fechar: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog open onOpenChange={(aberto) => !aberto && fechar()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
          <DialogDescription>{descricao}</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

export function usarMudancaStatus(atualizar: () => void) {
  const [confirmar, confirmarId] = useState<string>();
  async function mover(id: string, statusId: string) {
    const resposta = await enviarTarefa<{
      confirmarEntregaPublicacaoId: string | null;
    }>(id + "/status", { statusId });
    atualizar();
    if (resposta.confirmarEntregaPublicacaoId) confirmarId(id);
  }
  return {
    mover,
    confirmacao: confirmar && (
      <ConfirmarEntrega id={confirmar} fechar={() => confirmarId(undefined)} />
    ),
  };
}

function ConfirmarEntrega({ id, fechar }: { id: string; fechar: () => void }) {
  const acao = usarAcao();
  return (
    <DialogoTarefa
      titulo="Entrega da publicação"
      descricao="Deseja adicionar data de entrega na publicação?"
      fechar={fechar}
    >
      {acao.feedback}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" disabled={acao.ocupado} onClick={fechar}>
          Agora não
        </Button>
        <Button
          disabled={acao.ocupado}
          onClick={() =>
            void acao.executar(async () => {
              await enviarTarefa(id + "/entrega");
              fechar();
            })
          }
        >
          Registrar entrega
        </Button>
      </div>
    </DialogoTarefa>
  );
}
