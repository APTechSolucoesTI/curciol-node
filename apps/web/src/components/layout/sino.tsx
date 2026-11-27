"use client";

import type { TopoDados } from "@curciol/core/notificacoes";
import type { TopoApchatDados } from "@curciol/core/apchat/topo";
import {
  Button,
  EmptyState,
  ErrorState,
  LoadingState,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@curciol/ui";
import { Bell, Check } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { cabecalhoCsrf } from "../../lib/csrf-cliente";
import { BalaoApchat } from "../../features/apchat/topo";
import { EnvelopeApmailTopo } from "../../features/email/apmail";
import type { EnvelopeApmail } from "@curciol/core/apmail/consultas";

const intervalo = 5_000;
type DadosTopo = TopoDados & { apchat?: TopoApchatDados; apmail?: EnvelopeApmail & { escritorioId: number } };

export function Sino() {
  const router = useRouter();
  const [topo, setTopo] = useState<DadosTopo | null>(null);
  const [oculto, setOculto] = useState(false);
  const [falha, setFalha] = useState(false);
  const [falhaAoMarcar, setFalhaAoMarcar] = useState(false);
  const [marcando, setMarcando] = useState(false);
  const bloqueio = useRef(false);
  const atualizar = useRef<() => void>(undefined);

  useEffect(() => {
    let etag: string | null = null;
    let semSessao = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let requisicao: AbortController | undefined;

    function parar() {
      clearTimeout(timer);
      requisicao?.abort();
    }

    async function consultar() {
      parar();
      if (document.visibilityState !== "visible" || semSessao) return;
      const atual = new AbortController();
      requisicao = atual;

      try {
        const resposta = await fetch("/api/topo", {
          cache: "no-store",
          signal: atual.signal,
          headers: etag ? { "If-None-Match": etag } : {},
        });
        if (atual.signal.aborted) return;
        if (resposta.status === 401 || resposta.status === 403) {
          semSessao = true;
          setOculto(true);
          setTopo(null);
          return;
        }
        if (resposta.status !== 304) {
          if (!resposta.ok) throw new Error("Falha ao consultar notificações");
          const dados: DadosTopo = await resposta.json();
          if (atual.signal.aborted) return;
          etag = resposta.headers.get("etag");
          setTopo(dados);
        }
        setFalha(false);
      } catch {
        if (!atual.signal.aborted) setFalha(true);
      } finally {
        if (!atual.signal.aborted && !semSessao)
          timer = setTimeout(consultar, intervalo);
      }
    }

    atualizar.current = () => {
      void consultar();
    };
    document.addEventListener("visibilitychange", consultar);
    void consultar();
    return () => {
      atualizar.current = undefined;
      parar();
      document.removeEventListener("visibilitychange", consultar);
    };
  }, []);

  async function executar(item: TopoDados["notificacoes"]["itens"][number]) {
    if (bloqueio.current) return;
    bloqueio.current = true;
    setMarcando(true);
    setFalhaAoMarcar(false);
    try {
      if (!item.lidaEm) {
        const resposta = await fetch(
          "/api/topo/notificacoes/" + encodeURIComponent(item.id),
          {
            method: "PATCH",
            headers: cabecalhoCsrf(),
          },
        );
        if (!resposta.ok) throw new Error("Falha ao marcar notificação");
        atualizar.current?.();
      }
      if (item.link) router.push(item.link);
    } catch {
      setFalhaAoMarcar(true);
    } finally {
      bloqueio.current = false;
      setMarcando(false);
    }
  }

  if (oculto) return null;

  const naoLidas = topo?.notificacoes.naoLidas ?? 0;
  const nome = naoLidas
    ? "Notificações, " +
      naoLidas +
      (naoLidas === 1 ? " não lida" : " não lidas")
    : "Notificações";

  return (
    <>
      <Popover>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={nome}
            className="relative"
          >
            <Bell aria-hidden="true" />
            {naoLidas > 0 && (
              <span
                aria-hidden="true"
                className="absolute -right-1 -top-1 rounded-sm bg-primary-action px-1 text-xs font-semibold text-primary-foreground"
              >
                {naoLidas > 99 ? "99+" : naoLidas}
              </span>
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-80">
          <h2 className="mb-2 text-sm font-semibold">Notificações</h2>
          {falha && (
            <ErrorState
              title="Não foi possível atualizar as notificações"
              onRetry={() => atualizar.current?.()}
            />
          )}
          {falhaAoMarcar && (
            <p
              role="alert"
              className="mb-2 text-sm text-destructive-foreground"
            >
              Não foi possível marcar a notificação como lida.
            </p>
          )}
          {!topo && !falha && <LoadingState label="Carregando notificações" />}
          {topo?.notificacoes.itens.length === 0 && (
            <EmptyState title="Nenhuma notificação" />
          )}
          {topo && (
            <ul className="max-h-80 divide-y divide-border overflow-y-auto">
              {topo.notificacoes.itens.map((item) => (
                <li key={item.id} className="flex items-start gap-2 py-2">
                  <div className="min-w-0 flex-1 break-words">
                    <p className="text-sm font-medium">{item.titulo}</p>
                    {item.mensagem && (
                      <p className="text-xs text-muted-foreground">
                        {item.mensagem}
                      </p>
                    )}
                    {item.link && (
                      <Button
                        variant="link"
                        size="sm"
                        disabled={marcando}
                        onClick={() => void executar(item)}
                      >
                        Abrir
                      </Button>
                    )}
                  </div>
                  {!item.lidaEm && (
                    <Button
                      variant="ghost"
                      size="icon"
                      disabled={marcando}
                      aria-label={"Marcar " + item.titulo + " como lida"}
                      onClick={() => void executar({ ...item, link: null })}
                    >
                      <Check aria-hidden="true" />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
          <Button asChild variant="link" size="sm" className="mt-2">
            <Link href="/notificacoes">Ver todas as notificações</Link>
          </Button>
        </PopoverContent>
      </Popover>
      {topo?.apchat && (
        <BalaoApchat
          topo={topo.apchat}
          atualizar={() => atualizar.current?.()}
        />
      )}
      {topo?.apmail && <EnvelopeApmailTopo topo={topo.apmail} atualizar={() => atualizar.current?.()} />}
    </>
  );
}
