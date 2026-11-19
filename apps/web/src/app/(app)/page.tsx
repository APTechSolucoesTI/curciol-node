import { EmptyState, PageContainer, PageHeader } from "@curciol/ui";

export default function Home() {
  return (
    <PageContainer>
      <PageHeader title="Início" />
      <EmptyState title="Em construção" />
    </PageContainer>
  );
}
