"use client";

import { Slot } from "radix-ui";
import { createContext, useContext, useId, type ComponentProps } from "react";
import {
  Controller,
  FormProvider,
  useFormContext,
  type ControllerProps,
  type FieldPath,
  type FieldValues,
} from "react-hook-form";
import { cn } from "../../lib/utils";
import { Label } from "./label";

export const Form = FormProvider;
const FieldContext = createContext<string | null>(null);
const ItemContext = createContext<string | null>(null);

export function FormField<T extends FieldValues, N extends FieldPath<T>>(
  props: ControllerProps<T, N>,
) {
  return (
    <FieldContext.Provider value={props.name}>
      <Controller {...props} />
    </FieldContext.Provider>
  );
}

export function FormItem({ className, ...props }: ComponentProps<"div">) {
  return (
    <ItemContext.Provider value={useId()}>
      <div className={cn("grid gap-1.5", className)} {...props} />
    </ItemContext.Provider>
  );
}

function useField() {
  const name = useContext(FieldContext);
  const id = useContext(ItemContext);
  const form = useFormContext();
  if (!name || !id || !form)
    throw new Error("Use os controles dentro de Form, FormField e FormItem.");
  return { id, error: form.getFieldState(name, form.formState).error };
}

export function FormLabel({
  className,
  ...props
}: ComponentProps<typeof Label>) {
  const { id, error } = useField();
  return (
    <Label
      htmlFor={id}
      className={cn(error && "text-destructive-foreground", className)}
      {...props}
    />
  );
}

export function FormControl(props: ComponentProps<typeof Slot.Root>) {
  const { id, error } = useField();
  const describedBy = [props["aria-describedby"], error && id + "-erro"]
    .filter(Boolean)
    .join(" ");
  return (
    <Slot.Root
      {...props}
      id={id}
      aria-invalid={Boolean(error)}
      aria-describedby={describedBy || undefined}
    />
  );
}

export function FormDescription({
  id,
  className,
  ...props
}: ComponentProps<"p">) {
  return (
    <p
      id={id}
      className={cn("text-xs text-muted-foreground", className)}
      {...props}
    />
  );
}

export function FormMessage({
  className,
  children,
  ...props
}: ComponentProps<"p">) {
  const { id, error } = useField();
  const message = error?.message ?? children;
  return message ? (
    <p
      id={id + "-erro"}
      role="alert"
      className={cn("text-xs text-destructive-foreground", className)}
      {...props}
    >
      {message}
    </p>
  ) : null;
}
