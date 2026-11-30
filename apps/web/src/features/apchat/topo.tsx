"use client";

import type { TopoApchat, TopoApchatDados } from "@curciol/core/apchat/topo";
import {
  Button,
  EmptyState,
  ErrorState,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@curciol/ui";
import { MessageCircle } from "lucide-react";
import { useRef, useState } from "react";
import { requisitar } from "../../lib/api-cliente";
import { apiApchat, enviarApchat, erroApchat } from "./dados";

type Item = {
  id: number;
  nome: string;
  ultima: string;
  naoLidas: number;
  canal?: string;
  fila?: string;
  atendente?: string;
  tipo?: "usuario" | "equipe";
};

export function BalaoApchat({
  topo,
  atualizar,
}: {
  topo: TopoApchat;
  atualizar: () => void;
}) {
  if (topo.situacao === "ok")
    return <BalaoApchatAtivo topo={topo} atualizar={atualizar} />;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={"APChat, " + topo.rotulo.toLowerCase()}
        >
          <MessageCircle aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-[min(22rem,calc(100vw-2rem))] space-y-2"
      >
        <h2 className="text-sm font-semibold">APChat · {topo.rotulo}</h2>
        <p className="text-sm text-muted-foreground">{topo.motivo}</p>
      </PopoverContent>
    </Popover>
  );
}

function BalaoApchatAtivo({
  topo,
  atualizar,
}: {
  topo: TopoApchatDados;
  atualizar: () => void;
}) {
  const url = apiApchat(topo.escritorioId, "topo");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const emCurso = useRef(false);
  async function executar(caminho?: string, abertos?: boolean) {
    if (emCurso.current) return;
    emCurso.current = true;
    setOcupado(true);
    setErro("");
    try {
      if (caminho) {
        const { url: destino } = await requisitar<{ url: string }>(
          url + "/" + caminho,
        );
        if (
          !/^web\+apchat:\/\/(?:inicio|ticket\/\d+|chat\/(?:usuario|equipe)\/\d+)$/u.test(
            destino,
          )
        )
          throw new Error("Link do APChat inválido.");
        window.location.href = destino;
      } else {
        await enviarApchat(
          apiApchat(topo.escritorioId, "preferencias"),
          "PUT",
          { mostrarAbertos: abertos },
        );
      }
    } catch (falha) {
      setErro(erroApchat(falha));
    } finally {
      emCurso.current = false;
      setOcupado(false);
      atualizar();
    }
  }
  function lista(itens: Item[]) {
    if (!itens.length) return <EmptyState title="Nenhuma conversa nesta aba" />;
    return (
      <ul className="max-h-72 divide-y divide-border overflow-y-auto">
        {itens.map((item) => (
          <li key={(item.tipo ?? "ticket") + item.id}>
            <button
              type="button"
              disabled={ocupado}
              className="block min-h-11 w-full rounded-sm px-2 py-2 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label={"Abrir " + item.nome + " no APChat"}
              onClick={() =>
                void executar((item.tipo ?? "ticket") + "/" + item.id)
              }
            >
              <span className="flex items-start justify-between gap-2">
                <span className="break-words text-sm font-semibold">
                  {item.nome}
                </span>
                {item.naoLidas > 0 && (
                  <span
                    className="shrink-0 rounded bg-accent px-1 text-xs font-semibold text-accent-foreground"
                    aria-label={item.naoLidas + " aguardando"}
                  >
                    {item.naoLidas}
                  </span>
                )}
              </span>
              {[item.canal, item.fila, item.atendente].some(Boolean) && (
                <span className="block break-words text-xs text-muted-foreground">
                  {[item.canal, item.fila, item.atendente]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              )}
              <span className="block break-words text-sm text-muted-foreground">
                {item.ultima}
              </span>
            </button>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="relative"
          aria-label={
            topo.total > 0 ? "APChat, " + topo.total + " pendências" : "APChat"
          }
        >
          <MessageCircle aria-hidden="true" />
          {topo.total > 0 && (
            <span
              aria-hidden="true"
              className="absolute -right-1 -top-1 rounded-sm bg-primary-action px-1 text-xs font-semibold text-primary-foreground"
            >
              {topo.total > 99 ? "99+" : topo.total}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(22rem,calc(100vw-2rem))]">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">APChat</h2>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={ocupado}
            onClick={() => void executar("inicio")}
          >
            Abrir no app
          </Button>
        </div>
        {erro && (
          <p role="alert" className="my-2 text-sm text-destructive">
            {erro}
          </p>
        )}
        <Tabs defaultValue="pendentes">
          <TabsList className="h-auto flex-wrap">
            <TabsTrigger value="pendentes">Pendentes</TabsTrigger>
            {topo.mostrarAbertos && (
              <TabsTrigger value="abertos">Abertos</TabsTrigger>
            )}
            <TabsTrigger value="chat">Chat interno</TabsTrigger>
          </TabsList>
          <TabsContent value="pendentes">{lista(topo.pendentes)}</TabsContent>
          {topo.mostrarAbertos && (
            <TabsContent value="abertos">{lista(topo.abertos)}</TabsContent>
          )}
          <TabsContent value="chat">
            {topo.chatIndisponivel ? (
              <ErrorState
                title="Chat interno indisponível"
                onRetry={atualizar}
              />
            ) : (
              lista(topo.chat)
            )}
          </TabsContent>
        </Tabs>
        <label className="mt-2 flex min-h-10 items-center gap-2 border-t text-sm">
          <input
            type="checkbox"
            checked={topo.mostrarAbertos}
            disabled={ocupado}
            onChange={(evento) =>
              void executar(undefined, evento.target.checked)
            }
          />{" "}
          Mostrar atendimentos abertos
        </label>
      </PopoverContent>
    </Popover>
  );
}
