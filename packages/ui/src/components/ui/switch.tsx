"use client";

import { Switch as Primitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";

export function Switch({
  className,
  ...props
}: ComponentProps<typeof Primitive.Root>) {
  return (
    <Primitive.Root
      className={cn(
        "inline-flex h-6 w-10 items-center rounded-full border border-input bg-muted p-0.5 data-[state=checked]:bg-primary-action disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <Primitive.Thumb className="block size-4 rounded-full bg-card shadow motion-safe:transition-transform data-[state=checked]:translate-x-4" />
    </Primitive.Root>
  );
}
