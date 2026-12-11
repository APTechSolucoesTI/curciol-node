"use client";

import { temPermissao } from "@curciol/core/autorizacao";

import {
  AppShell,
  CabecalhoListagemProvider,
  SessaoListagens,
  type NavigationGroup,
} from "@curciol/ui";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { encerrarSessao } from "../../features/acesso/dados";
import { HeaderAcesso } from "../../features/acesso/header-acesso";
import { IconeFontAwesome } from "./icones-menu";
import { menu, menuPorHref, type MenuGrupo } from "./menu";
import { Sino } from "./sino";

function navigation(grupos: MenuGrupo[]): NavigationGroup[] {
  return grupos.map(({ rotulo, icone, itens, grupos: subgrupos }) => ({
    rotulo,
    icone: <IconeFontAwesome icone={icone} />,
    collapsible: true,
    items: itens.map(({ rotulo, href, icone, aposSubgrupos }) => ({
      rotulo,
      href,
      afterGroups: aposSubgrupos,
      icone: <IconeFontAwesome icone={icone} />,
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

function AtalhosDaConta({
  atual,
  onNavigate,
}: {
  atual: string;
  onNavigate?: () => void;
}) {
  const [saindo, setSaindo] = useState(false);
  const [erro, setErro] = useState(false);
  const href = "/perfil/preferencias";
  const item =
    "flex min-h-11 w-full items-center gap-2 rounded-md px-3 py-1.5 text-sm hover:bg-muted lg:min-h-8 lg:text-xs";

  async function sair() {
    setSaindo(true);
    setErro(false);
    try {
      await encerrarSessao();
    } catch {
      setErro(true);
      setSaindo(false);
    }
  }

  return (
    <ul className="grid gap-0.5">
      <li>
        <Link
          href={href}
          onClick={onNavigate}
          aria-current={atual === href ? "page" : undefined}
          className={item}
        >
          <IconeFontAwesome icone="fas:eye-dropper" /> Preferências
        </Link>
      </li>
      <li>
        <button type="button" className={item} onClick={sair} disabled={saindo}>
          <IconeFontAwesome icone="fas:sign-out-alt" />{" "}
          {saindo ? "Saindo…" : "Sair"}
        </button>
        {erro && (
          <p role="alert" className="px-3 text-xs">
            Não foi possível sair. Tente novamente.
          </p>
        )}
      </li>
    </ul>
  );
}

export function WorkspaceShell({
  children,
  acesso,
  preferencias,
  sessaoListagens,
}: {
  children: ReactNode;
  acesso: Acesso;
  preferencias: { zoom: number; menuFixado: boolean };
  sessaoListagens: string;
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
  const caminhoAtual = usePathname();
  const icone = menuPorHref.get(caminhoAtual)?.icone;
  return (
    <SessaoListagens
      escopo={sessaoListagens + ":" + acesso.escritorioId}
      pagina={caminhoAtual}
    >
      <CabecalhoListagemProvider
        icone={icone && <IconeFontAwesome icone={icone} />}
      >
        <AppShell
          zoom={preferencias.zoom}
          menuFixo={preferencias.menuFixado}
          groups={groups}
          currentPath={caminhoAtual}
          linkComponent={Link}
          navigationFooter={(onNavigate) => (
            <AtalhosDaConta atual={caminhoAtual} onNavigate={onNavigate} />
          )}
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
      </CabecalhoListagemProvider>
    </SessaoListagens>
  );
}
