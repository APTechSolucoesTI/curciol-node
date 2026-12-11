"use client";

import { Maximize2, Minus, PanelTopOpen, Shrink, X } from "lucide-react";
import { Dialog as Primitive } from "radix-ui";
import { useRef, useState, type ComponentProps } from "react";
import { cn } from "../../lib/utils";
import { DialogDescription, DialogHeader, DialogTitle } from "./dialog";

export function Sheet(props: ComponentProps<typeof Primitive.Root>) {
  return <Primitive.Root {...props} modal={false} />;
}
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
  side: _side,
  children,
  onInteractOutside,
  ...props
}: SheetContentProps) {
  const [modo, mudarModo] = useState<"normal" | "minimizada" | "maximizada">(
    "normal",
  );
  const tamanhoAnterior = useRef<{ width: string; height: string }>({
    width: "",
    height: "",
  });
  const janela = useRef<HTMLDivElement>(null);
  function alterarModo(novo: typeof modo) {
    const elemento = janela.current;
    if (elemento && modo === "normal")
      tamanhoAnterior.current = {
        width: elemento.style.width,
        height: elemento.style.height,
      };
    if (elemento) {
      elemento.style.width =
        novo === "normal" ? tamanhoAnterior.current.width : "";
      elemento.style.height =
        novo === "normal" ? tamanhoAnterior.current.height : "";
    }
    mudarModo(novo);
  }
  const minimizada = modo === "minimizada";
  const maximizada = modo === "maximizada";
  const controle =
    "grid size-11 place-items-center rounded-md hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring lg:size-8";
  return (
    <Primitive.Portal>
      <Primitive.Content
        ref={janela}
        className={cn(
          "fixed z-50 box-border overflow-auto rounded-lg border border-border bg-popover text-popover-foreground shadow-lg",
          "data-[modo=normal]:left-1/2 data-[modo=normal]:top-1/2 data-[modo=normal]:max-h-[calc(100dvh-2rem)] data-[modo=normal]:max-w-[calc(100vw-2rem)] data-[modo=normal]:-translate-x-1/2 data-[modo=normal]:-translate-y-1/2 data-[modo=normal]:sm:resize",
          "data-[modo=maximizada]:inset-2 data-[modo=maximizada]:w-auto! data-[modo=maximizada]:max-w-none!",
          "data-[modo=minimizada]:bottom-4 data-[modo=minimizada]:right-4 data-[modo=minimizada]:w-auto! data-[modo=minimizada]:p-0!",
          "w-[min(calc(100vw-2rem),42rem)] pt-4",
          className,
        )}
        {...props}
        data-modo={modo}
        onInteractOutside={(evento) => {
          onInteractOutside?.(evento);
          evento.preventDefault();
        }}
      >
        <div className="sticky top-0 z-10 flex items-center justify-end gap-1 border-b border-border bg-popover px-2 py-1">
          {minimizada && (
            <span className="px-2 text-sm font-medium">Janela minimizada</span>
          )}
          <button
            type="button"
            className={controle}
            aria-label={minimizada ? "Restaurar janela" : "Minimizar janela"}
            onClick={() => alterarModo(minimizada ? "normal" : "minimizada")}
          >
            {minimizada ? (
              <PanelTopOpen size={16} aria-hidden />
            ) : (
              <Minus size={16} aria-hidden />
            )}
          </button>
          {!minimizada && (
            <button
              type="button"
              className={controle}
              aria-label={
                maximizada ? "Restaurar tamanho da janela" : "Maximizar janela"
              }
              onClick={() => alterarModo(maximizada ? "normal" : "maximizada")}
            >
              {maximizada ? (
                <Shrink size={16} aria-hidden />
              ) : (
                <Maximize2 size={16} aria-hidden />
              )}
            </button>
          )}
          <Primitive.Close aria-label="Fechar janela" className={controle}>
            <X aria-hidden size={16} />
          </Primitive.Close>
        </div>
        <div hidden={minimizada} className="p-4 sm:p-6">
          {children}
        </div>
      </Primitive.Content>
    </Primitive.Portal>
  );
}
