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
    <header className="sticky top-0 z-30 flex min-h-14 items-center justify-between gap-1 border-b border-border bg-card px-2 sm:gap-2 sm:px-4">
      <div className="flex min-w-0 items-center gap-1 sm:gap-2">
        {navigation}
        <span className="truncate font-semibold">{title}</span>
      </div>
      <div className="flex shrink-0 items-center gap-1 sm:gap-2">
        {actions}
        <ThemeSelector />
      </div>
    </header>
  );
}
