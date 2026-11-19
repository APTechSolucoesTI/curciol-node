import type { ReactNode } from "react";

export function StatCard({
  label,
  value,
  detail,
  icon,
}: {
  label: string;
  value: ReactNode;
  detail?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <dl className="rounded-lg border border-border bg-card p-4 text-card-foreground shadow-card">
      <dt className="flex items-center justify-between gap-2 text-sm font-medium text-muted-foreground">
        {label}
        {icon && <span aria-hidden="true">{icon}</span>}
      </dt>
      <dd className="mt-2 text-2xl font-bold tabular-nums">{value}</dd>
      {detail && (
        <dd className="mt-1 text-xs text-muted-foreground">{detail}</dd>
      )}
    </dl>
  );
}
