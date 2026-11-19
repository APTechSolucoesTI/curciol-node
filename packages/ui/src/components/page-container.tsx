import type { ComponentProps } from "react";
import { cn } from "../lib/utils";

export function PageContainer({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "mx-auto w-full max-w-screen-2xl space-y-6 p-4 lg:p-6",
        className,
      )}
      {...props}
    />
  );
}
