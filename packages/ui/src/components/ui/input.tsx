import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";

export const fieldStyle =
  "w-full rounded-md border border-input bg-card px-3 text-sm text-card-foreground placeholder:text-muted-foreground disabled:opacity-50 aria-invalid:border-destructive";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return (
    <input className={cn(fieldStyle, "h-11 lg:h-9", className)} {...props} />
  );
}
