import type { ReactNode } from "react";
import { cn } from "../lib/utils";

export function PageHeader({
  title,
  description,
  actions,
  icon,
  variante = "padrao",
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  icon?: ReactNode;
  variante?: "padrao" | "listagem";
}) {
  const compacta = variante === "listagem";
  return (
    <header
      className={cn(
        "flex flex-wrap items-start justify-between gap-4",
        compacta &&
          "min-h-[76px] items-center rounded-xl border border-border bg-card p-4 shadow-card",
      )}
    >
      <div className="min-w-0">
        <h1
          className={cn(
            "flex items-center gap-2",
            compacta
              ? "text-base font-semibold leading-5"
              : "text-[30px] font-bold leading-9",
          )}
        >
          {icon && (
            <span className="shrink-0 text-primary-action [&_svg]:size-5">
              {icon}
            </span>
          )}
          {title}
        </h1>
        {description && (
          <p
            className={cn(
              "mt-1 text-muted-foreground",
              compacta ? "text-xs" : "text-base font-medium",
            )}
          >
            {description}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      )}
    </header>
  );
}
