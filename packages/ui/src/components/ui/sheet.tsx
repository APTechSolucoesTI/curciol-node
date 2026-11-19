"use client";

import { X } from "lucide-react";
import { Dialog as Primitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";
import {
  DialogDescription,
  DialogHeader,
  DialogOverlay,
  DialogTitle,
} from "./dialog";

export const Sheet = Primitive.Root;
export const SheetTrigger = Primitive.Trigger;
export const SheetClose = Primitive.Close;
export const SheetHeader = DialogHeader;
export const SheetTitle = DialogTitle;
export const SheetDescription = DialogDescription;

type SheetContentProps = ComponentProps<typeof Primitive.Content> & {
  side?: "left" | "right";
};

export function SheetContent({
  className,
  side = "right",
  children,
  ...props
}: SheetContentProps) {
  return (
    <Primitive.Portal>
      <DialogOverlay />
      <Primitive.Content
        className={cn(
          "fixed inset-y-0 z-50 w-[min(100vw,28rem)] overflow-y-auto border-border bg-popover p-6 text-popover-foreground shadow-lg",
          side === "right" ? "right-0 border-l" : "left-0 border-r",
          className,
        )}
        {...props}
      >
        <Primitive.Close
          aria-label="Fechar painel"
          className="absolute right-2 top-2 grid size-11 place-items-center rounded-md hover:bg-muted lg:size-8"
        >
          <X aria-hidden="true" size={16} />
        </Primitive.Close>
        {children}
      </Primitive.Content>
    </Primitive.Portal>
  );
}
