"use client";

import { AppShell, type NavigationGroup } from "@curciol/ui";
import { usePathname } from "next/navigation";
import Link from "next/link";
import type { ReactNode } from "react";
import { menu, type MenuGrupo } from "./menu";

function navigation(grupos: MenuGrupo[]): NavigationGroup[] {
  return grupos.map(({ rotulo, itens, grupos: subgrupos }) => ({
    rotulo,
    collapsible: true,
    items: itens.map(({ rotulo, href, icone: Icon }) => ({
      rotulo,
      href,
      icone: <Icon />,
    })),
    groups: subgrupos && navigation(subgrupos),
  }));
}

const groups = navigation(menu).map((group, index) => ({
  ...group,
  defaultOpen: index === 0,
}));

export function WorkspaceShell({ children }: { children: ReactNode }) {
  return (
    <AppShell groups={groups} currentPath={usePathname()} linkComponent={Link}>
      {children}
    </AppShell>
  );
}
