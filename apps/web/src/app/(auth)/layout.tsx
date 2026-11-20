import { ThemeSelector } from "@curciol/ui";
import type { ReactNode } from "react";
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-14">
      <div className="absolute right-4 top-4">
        <ThemeSelector />
      </div>
      <section className="w-full max-w-md rounded-lg border bg-card p-6 shadow-card sm:p-8">
        {children}
      </section>
    </main>
  );
}
