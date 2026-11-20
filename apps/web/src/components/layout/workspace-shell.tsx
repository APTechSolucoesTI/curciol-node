"use client";

import {
  AppShell,
  PreferenciasTabelaProvider,
  type NavigationGroup,
} from "@curciol/ui";
import { usePathname } from "next/navigation";
import Link from "next/link";
import type { ReactNode } from "react";
import { menu, type MenuGrupo } from "./menu";
import { preferenciasTabela } from "./preferencias-tabela";
import { Sino } from "./sino";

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
    <PreferenciasTabelaProvider value={preferenciasTabela}>
      <AppShell
        groups={groups}
        currentPath={usePathname()}
        linkComponent={Link}
        actions={<Sino />}
      >
        {children}
      </AppShell>
    </PreferenciasTabelaProvider>
  );
}
