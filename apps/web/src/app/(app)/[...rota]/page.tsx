import { EmptyState, PageContainer, PageHeader } from "@curciol/ui";
import { notFound } from "next/navigation";
import { menuPorHref } from "../../../components/layout/menu";

export default async function Placeholder({
  params,
}: {
  params: Promise<{ rota: string[] }>;
}) {
  const { rota } = await params;
  const item = menuPorHref.get("/" + rota.join("/"));
  if (!item) notFound();

  return (
    <PageContainer>
      <PageHeader title={item.rotulo} />
      <EmptyState title="Em construção" />
    </PageContainer>
  );
}
