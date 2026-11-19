import type { ComponentProps } from "react";
import { Input } from "./input";

type CalendarProps = Omit<ComponentProps<typeof Input>, "type">;

export function Calendar(props: CalendarProps) {
  return <Input type="date" {...props} />;
}
