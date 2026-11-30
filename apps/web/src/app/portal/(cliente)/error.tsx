"use client";

import { ErrorState, PageHeader } from "@curciol/ui";

export default function ErroPortal({ reset }: { reset: () => void }) {
  return (
    <>
      <PageHeader title="Portal do cliente" />
      <ErrorState onRetry={reset} />
    </>
  );
}
