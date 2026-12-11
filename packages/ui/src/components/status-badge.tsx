import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  CircleDot,
  Info,
  XCircle,
} from "lucide-react";
import { Badge } from "./ui/badge";

const icons = {
  default: Circle,
  success: CheckCircle2,
  warning: AlertTriangle,
  destructive: XCircle,
  info: Info,
  active: CircleDot,
  progress: CircleDot,
};

export function StatusBadge({
  label,
  status = "default",
  cor,
}: {
  label: string;
  status?: keyof typeof icons;
  cor?: string | null;
}) {
  const personalizada = cor && /^#[0-9a-f]{6}$/i.test(cor) ? cor : undefined;
  const Icon = icons[status];
  return (
    <Badge
      variant={personalizada ? "default" : status}
      style={
        personalizada
          ? {
              backgroundColor: `color-mix(in srgb, ${personalizada} 20%, var(--card))`,
              borderColor: `color-mix(in srgb, ${personalizada} 65%, var(--border))`,
              color: "var(--foreground)",
            }
          : undefined
      }
    >
      {personalizada ? (
        <span
          aria-hidden
          className="size-2.5 shrink-0 rounded-full border border-foreground/40"
          style={{ backgroundColor: personalizada }}
        />
      ) : (
        <Icon aria-hidden="true" size={12} />
      )}
      {label}
    </Badge>
  );
}
