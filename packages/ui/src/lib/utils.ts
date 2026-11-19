import { cx, type CxOptions } from "class-variance-authority";

export function cn(...values: CxOptions): string {
  return cx(...values);
}
