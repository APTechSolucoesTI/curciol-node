"use client";

import type { ReactNode } from "react";
import { cn } from "../lib/utils";
import { useCabecalhoListagem } from "./cabecalho-listagem";

export function PageHeader({
  title,
  description,
  actions,
  icon,
  filtros,
  variante = "padrao",
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  icon?: ReactNode;
  filtros?: ReactNode;
  variante?: "padrao" | "listagem";
}) {
  const cabecalho = useCabecalhoListagem();
  const listagem =
    variante === "listagem" || cabecalho?.listagem || Boolean(filtros);
  const icone = listagem ? (cabecalho?.icone ?? icon) : icon;
  return (
    <header
      className={cn(
        "grid min-w-0 gap-3",
        listagem &&
          "min-h-[76px] items-center rounded-xl border border-border bg-card p-4 shadow-card",
      )}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <div className="min-w-min max-w-full flex-1">
          <h1
            className={cn(
              "flex items-center gap-2",
              "text-[30px] font-bold leading-9",
            )}
          >
            {icone && (
              <span className="shrink-0 text-primary-action [&_svg]:size-5">
                {icone}
              </span>
            )}
            {title}
          </h1>
          {description && (
            <p
              className={cn(
                "mt-1 text-muted-foreground [overflow-wrap:anywhere]",
                listagem ? "text-xs" : "text-base font-medium",
              )}
            >
              {description}
            </p>
          )}
        </div>
        <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2 empty:hidden">
          <div
            ref={cabecalho?.definirBarra}
            className="flex min-w-0 flex-wrap items-center justify-end gap-2 empty:hidden"
          />
          {actions}
        </div>
      </div>
      {filtros}
    </header>
  );
}
