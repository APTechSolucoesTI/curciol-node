import { CircleAlert, Inbox, LockKeyhole, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "./ui/button";
import { Skeleton } from "./ui/skeleton";

type DataStateProps = {
  title?: string;
  description?: string;
  action?: ReactNode;
};

function DataState({
  title,
  description,
  action,
  Icon,
  role,
}: DataStateProps & { Icon: LucideIcon; role?: "alert" }) {
  return (
    <div
      role={role}
      className="grid min-h-36 justify-items-center gap-2 px-4 py-6 text-center"
    >
      <Icon aria-hidden="true" className="text-muted-foreground" size={20} />
      <h3 className="text-sm font-semibold">{title}</h3>
      {description && (
        <p className="max-w-md text-sm text-muted-foreground">{description}</p>
      )}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function EmptyState({
  title = "Nenhum registro",
  ...props
}: DataStateProps) {
  return <DataState title={title} Icon={Inbox} {...props} />;
}

export function ErrorState({
  title = "Não foi possível carregar os dados",
  onRetry,
  ...props
}: DataStateProps & { onRetry?: () => void }) {
  return (
    <DataState
      title={title}
      Icon={CircleAlert}
      role="alert"
      action={
        onRetry && (
          <Button variant="outline" size="sm" onClick={onRetry}>
            Tentar novamente
          </Button>
        )
      }
      {...props}
    />
  );
}

export function NoPermissionState({
  title = "Acesso restrito",
  description = "Você não tem permissão para acessar esta área.",
  ...props
}: DataStateProps) {
  return (
    <DataState
      title={title}
      description={description}
      Icon={LockKeyhole}
      {...props}
    />
  );
}

export function LoadingState({
  label = "Carregando dados",
}: {
  label?: string;
}) {
  return (
    <div role="status" className="grid gap-3 p-4">
      <span className="text-xs text-muted-foreground">{label}</span>
      <Skeleton className="h-6 w-full" />
      <Skeleton className="h-6 w-full" />
      <Skeleton className="h-6 w-4/5" />
    </div>
  );
}
