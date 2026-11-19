import type { ReactNode } from "react";
import { cn } from "../lib/utils";

export type NavigationItem = {
  rotulo: string;
  href: string;
  icone?: ReactNode;
};
export type NavigationGroup = { rotulo: string; items: NavigationItem[] };

export function AppSidebar({
  groups,
  currentPath,
  onNavigate,
}: {
  groups: NavigationGroup[];
  currentPath?: string;
  onNavigate?: () => void;
}) {
  return (
    <nav aria-label="Menu principal" className="grid gap-4">
      {groups.map((group) => (
        <section key={group.rotulo} aria-label={group.rotulo}>
          <h2 className="mb-1 px-3 text-xs font-semibold">{group.rotulo}</h2>
          <ul className="grid gap-0.5">
            {group.items.map((item) => {
              const active = item.href === currentPath;
              return (
                <li key={item.href}>
                  <a
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    onClick={onNavigate}
                    className={cn(
                      "flex min-h-11 items-center gap-2 rounded-md px-3 text-sm lg:min-h-8",
                      active
                        ? "bg-accent font-semibold text-accent-foreground"
                        : "hover:bg-muted hover:text-foreground",
                    )}
                  >
                    <span aria-hidden="true" className="[&_svg]:size-4">
                      {item.icone}
                    </span>
                    {item.rotulo}
                  </a>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </nav>
  );
}
