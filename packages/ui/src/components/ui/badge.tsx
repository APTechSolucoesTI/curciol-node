import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1 whitespace-nowrap rounded-sm border px-2 py-0.5 text-xs font-medium",
  {
    variants: {
      variant: {
        default: "border-border bg-muted text-foreground",
        success: "border-success/40 bg-success-surface text-success-foreground",
        warning: "border-warning/40 bg-warning-surface text-warning-foreground",
        destructive:
          "border-destructive/40 bg-destructive-surface text-destructive-foreground",
        info: "border-info/40 bg-info-surface text-info-foreground",
        progress:
          "border-progress-foreground/25 bg-progress-surface text-progress-foreground",
        active: "border-input bg-secondary text-secondary-foreground",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

export function Badge({
  variant,
  className,
  ...props
}: ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}
