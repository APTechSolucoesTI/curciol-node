"use client";

import { temPermissao } from "@curciol/core/autorizacao";

import {
  AppShell,
  PreferenciasTabelaProvider,
  type NavigationGroup,
} from "@curciol/ui";
import { usePathname } from "next/navigation";
import Link from "next/link";
import type { ReactNode } from "react";
import { HeaderAcesso } from "../../features/acesso/header-acesso";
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

type Acesso = {
  id: number;
  nome: string;
  isAdmin: boolean;
  isSocio: boolean;
  permissoes: string[];
  escritorios: { id: number; nome: string }[];
  escritorioId: number;
};

function filtrar(
  grupos: MenuGrupo[],
  pode: (programa: string) => boolean,
): MenuGrupo[] {
  return grupos.flatMap((grupo) => {
    const itens = grupo.itens.filter((item) => pode(item.programa));
    const subgrupos = filtrar(grupo.grupos ?? [], pode);
    return itens.length || subgrupos.length
      ? [{ ...grupo, itens, grupos: subgrupos }]
      : [];
  });
}

export function WorkspaceShell({
  children,
  acesso,
  preferencias,
}: {
  children: ReactNode;
  acesso: Acesso;
  preferencias: { zoom: number; menuFixado: boolean };
}) {
  const usuario = {
    id: acesso.id,
    nome: acesso.nome,
    isAdmin: acesso.isAdmin,
    isSocio: acesso.isSocio,
  };
  const permissoes = new Set(acesso.permissoes);
  const groups = navigation(
    filtrar(menu, (programa) =>
      temPermissao({ usuario, permissoes }, programa + ":ver"),
    ),
  ).map((grupo, i) => ({ ...grupo, defaultOpen: i === 0 }));
  return (
    <PreferenciasTabelaProvider value={preferenciasTabela}>
      <AppShell
        zoom={preferencias.zoom}
        menuFixo={preferencias.menuFixado}
        groups={groups}
        currentPath={usePathname()}
        linkComponent={Link}
        actions={
          <>
            <HeaderAcesso
              unidades={acesso.escritorios}
              escritorioId={acesso.escritorioId}
              nome={acesso.nome}
            />
            <Sino />
          </>
        }
      >
        {children}
      </AppShell>
    </PreferenciasTabelaProvider>
  );
}
