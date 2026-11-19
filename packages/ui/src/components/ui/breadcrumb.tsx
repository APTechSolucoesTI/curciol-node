import { ChevronRight } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";

export function Breadcrumb(props: ComponentProps<"nav">) {
  return <nav aria-label="Caminho da página" {...props} />;
}

export function BreadcrumbList({ className, ...props }: ComponentProps<"ol">) {
  return (
    <ol
      className={cn(
        "flex flex-wrap items-center gap-2 text-xs text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
}

export function BreadcrumbItem(props: ComponentProps<"li">) {
  return <li {...props} />;
}

export function BreadcrumbLink({ className, ...props }: ComponentProps<"a">) {
  return (
    <a
      className={cn(
        "rounded-sm hover:text-foreground hover:underline",
        className,
      )}
      {...props}
    />
  );
}

export function BreadcrumbPage(props: ComponentProps<"span">) {
  return (
    <span
      aria-current="page"
      className="font-medium text-foreground"
      {...props}
    />
  );
}

export function BreadcrumbSeparator() {
  return (
    <li aria-hidden="true">
      <ChevronRight size={12} />
    </li>
  );
}
