"use client";

import { Menu } from "lucide-react";
import { useState, type ComponentProps, type ReactNode } from "react";
import { AppHeader } from "./app-header";
import { AppSidebar, type NavigationGroup } from "./app-sidebar";
import { Button } from "./ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "./ui/sheet";

export function AppShell({
  product = "Curciol",
  groups = [],
  currentPath,
  actions,
  linkComponent,
  children,
  menuFixo = true,
  zoom = 100,
}: {
  product?: string;
  groups?: NavigationGroup[];
  currentPath?: string;
  actions?: ReactNode;
  linkComponent?: ComponentProps<typeof AppSidebar>["linkComponent"];
  children: ReactNode;
  menuFixo?: boolean;
  zoom?: number;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="min-h-dvh" style={zoom === 100 ? undefined : { zoom: zoom + "%" }}>
      <a
        href="#conteudo"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-card focus:px-4 focus:py-2"
      >
        Ir para o conteúdo
      </a>
      <AppHeader
        title={product}
        actions={actions}
        navigation={
          groups.length > 0 && (
            <div className="lg:hidden">
              <Sheet open={open} onOpenChange={setOpen}>
                <SheetTrigger asChild>
                  <Button aria-label="Abrir menu" size="icon" variant="ghost">
                    <Menu aria-hidden="true" />
                  </Button>
                </SheetTrigger>
                <SheetContent side="left">
                  <SheetHeader>
                    <SheetTitle>Menu principal</SheetTitle>
                    <SheetDescription className="sr-only">
                      Navegue pelas áreas do sistema.
                    </SheetDescription>
                  </SheetHeader>
                  <AppSidebar
                    groups={groups}
                    currentPath={currentPath}
                    onNavigate={() => setOpen(false)}
                    linkComponent={linkComponent}
                  />
                </SheetContent>
              </Sheet>
            </div>
          )
        }
      />
      <div
        className={
          groups.length > 0
            ? "lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]"
            : undefined
        }
      >
        {groups.length > 0 && (
          <aside className={"hidden border-r border-border bg-sidebar p-3 text-sidebar-foreground lg:block " +
            (menuFixo ? "sticky top-14 h-[calc(100dvh-3.5rem)] overflow-y-auto" : "")}>
            <AppSidebar
              groups={groups}
              currentPath={currentPath}
              linkComponent={linkComponent}
            />
          </aside>
        )}
        <main id="conteudo" tabIndex={-1} className="min-w-0">
          {children}
        </main>
      </div>
    </div>
  );
}
