import type { ReactNode } from "react";
import { ThemeSelector } from "./theme-selector";

export function AppHeader({
  title,
  navigation,
  actions,
}: {
  title: string;
  navigation?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="sticky top-0 z-30 flex min-h-14 items-center justify-between gap-2 border-b border-border bg-card px-4">
      <div className="flex min-w-0 items-center gap-2">
        {navigation}
        <span className="font-semibold">{title}</span>
      </div>
      <div className="flex items-center gap-2">
        {actions}
        <ThemeSelector />
      </div>
    </header>
  );
}
