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
}: {
  label: string;
  status?: keyof typeof icons;
}) {
  const Icon = icons[status];
  return (
    <Badge variant={status}>
      <Icon aria-hidden="true" size={12} />
      {label}
    </Badge>
  );
}
