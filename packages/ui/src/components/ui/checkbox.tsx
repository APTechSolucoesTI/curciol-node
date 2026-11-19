"use client";

import { Checkbox as Primitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";
import { Check, Minus } from "lucide-react";

export function Checkbox({
  className,
  ...props
}: ComponentProps<typeof Primitive.Root>) {
  return (
    <Primitive.Root
      className={cn(
        "inline-flex size-4 shrink-0 items-center justify-center rounded-sm border border-input bg-card data-[state=checked]:border-primary-action data-[state=checked]:bg-primary-action data-[state=indeterminate]:bg-primary-action disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <Primitive.Indicator className="text-primary-foreground">
        {props.checked === "indeterminate" ? (
          <Minus size={12} />
        ) : (
          <Check size={12} />
        )}
      </Primitive.Indicator>
    </Primitive.Root>
  );
}
