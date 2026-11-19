import { AppShell, EmptyState, PageContainer, PageHeader } from "@curciol/ui";

export default function Home() {
  return (
    <AppShell>
      <PageContainer>
        <PageHeader title="Início" />
        <EmptyState title="Em construção" />
      </PageContainer>
    </AppShell>
  );
}
