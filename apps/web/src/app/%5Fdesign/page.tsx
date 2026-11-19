import { DesignShowcase } from "@curciol/ui/components/design-showcase";
import { notFound } from "next/navigation";

export default function DesignPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <DesignShowcase />;
}
