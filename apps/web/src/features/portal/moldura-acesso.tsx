import { ThemeSelector, cn } from "@curciol/ui";
import type { ReactNode } from "react";
import { portalCodigoEscritorio } from "@curciol/shared/portal";

export type BuscaEscritorioPortal = Promise<{ escritorio?: string | string[] }>;

export async function codigoNoLink(busca: BuscaEscritorioPortal) {
  return portalCodigoEscritorio.safeParse((await busca).escritorio).data;
}

export function MolduraAcessoPortal({
  children,
  titulo,
  descricao,
  login = false,
}: {
  children: ReactNode;
  titulo: string;
  descricao?: string;
  login?: boolean;
}) {
  return (
    <main
      className={cn(
        "grid min-h-dvh place-items-center px-4 py-16",
        login &&
          "bg-linear-135 from-brand-dark via-55% via-brand-medium to-brand-accent",
      )}
    >
      <div className="absolute right-4 top-4 rounded-md bg-background">
        <ThemeSelector />
      </div>
      <section className="w-full max-w-md rounded-lg border border-border bg-card p-6 text-card-foreground shadow-card sm:p-8">
        <h1 className="text-[1.875rem] leading-9 font-bold tracking-tight">
          {titulo}
        </h1>
        {descricao && (
          <p className="mt-2 mb-5 text-sm text-muted-foreground">{descricao}</p>
        )}
        <div className={descricao ? undefined : "mt-5"}>{children}</div>
      </section>
    </main>
  );
}
