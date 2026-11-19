import type { ReactNode } from "react";

export function FormSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <fieldset className="min-w-0 rounded-lg border border-border bg-card p-4">
      <legend className="px-2 text-base font-semibold">{title}</legend>
      {description && (
        <p className="mb-3 text-sm text-muted-foreground">{description}</p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}
