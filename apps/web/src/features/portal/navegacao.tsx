"use client";

import { Button, cn, limparSessaoListagens, ThemeSelector } from "@curciol/ui";
import {
  CalendarDays,
  FileText,
  FolderOpen,
  House,
  LogOut,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { CABECALHO_CSRF } from "../../lib/api/csrf-nomes";

const secoesPortal = [
  { href: "/portal/inicio", nome: "Início", Icon: House },
  { href: "/portal/processos", nome: "Processos", Icon: FolderOpen },
  { href: "/portal/agendamentos", nome: "Agendamentos", Icon: CalendarDays },
  { href: "/portal/documentos", nome: "Documentos", Icon: FileText },
] as const;

export function NavegacaoPortal({ csrfToken }: { csrfToken: string }) {
  const path = usePathname();
  const router = useRouter();
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const trava = useRef(false);

  async function sair() {
    if (trava.current) return;
    trava.current = true;
    setOcupado(true);
    setErro("");
    try {
      const resposta = await fetch("/api/portal/acesso/logout", {
        method: "POST",
        headers: { [CABECALHO_CSRF]: csrfToken },
      });
      if (!resposta.ok && resposta.status !== 401) throw new Error();
      limparSessaoListagens("portal");
      router.replace("/portal/login");
      router.refresh();
    } catch {
      setErro("Não foi possível sair. Tente novamente.");
    } finally {
      trava.current = false;
      setOcupado(false);
    }
  }

  return (
    <header className="border-b border-border bg-card">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-6">
        <Link
          href="/portal/inicio"
          className="flex min-h-11 items-center text-lg font-semibold tracking-tight"
        >
          Portal do cliente
        </Link>
        <div className="flex items-center gap-2">
          <ThemeSelector />
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={sair}
            disabled={ocupado}
          >
            <LogOut aria-hidden="true" /> {ocupado ? "Saindo…" : "Sair"}
          </Button>
        </div>
        <nav
          aria-label="Navegação do portal"
          className="flex w-full flex-wrap gap-1"
        >
          {secoesPortal.map(({ href, nome, Icon }) => {
            const atual = path === href || path.startsWith(href + "/");
            return (
              <Link
                key={href}
                href={href}
                aria-current={atual ? "page" : undefined}
                className={cn(
                  "flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-medium hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring",
                  atual && "bg-secondary text-secondary-foreground",
                )}
              >
                <Icon size={16} aria-hidden="true" />
                {nome}
              </Link>
            );
          })}
        </nav>
        {erro && (
          <p role="alert" className="text-sm text-destructive-foreground">
            {erro}
          </p>
        )}
      </div>
    </header>
  );
}

export function AtalhosPortal() {
  const descricoes = [
    "Acompanhe etapas e movimentações.",
    "Consulte datas, horários e situação.",
    "Baixe os PDFs disponíveis.",
  ];
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      {secoesPortal.slice(1).map(({ href, nome, Icon }, indice) => (
        <Link
          key={href}
          href={href}
          className="grid gap-2 rounded-lg border border-border bg-card p-4 shadow-card hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Icon
            size={20}
            aria-hidden="true"
            className="text-secondary-foreground"
          />
          <h2 className="text-lg font-semibold tracking-tight">{nome}</h2>
          <p className="text-sm text-muted-foreground">{descricoes[indice]}</p>
        </Link>
      ))}
    </div>
  );
}
