import {
  EmptyState,
  NoPermissionState,
  PageContainer,
  PageHeader,
} from "@curciol/ui";
import { temPermissao } from "@curciol/core/autorizacao";
import { notFound } from "next/navigation";
import { menuPorHref } from "../../../components/layout/menu";
import { exigirSessaoPagina } from "../../../lib/sessao-pagina";

export default async function Placeholder({
  params,
}: {
  params: Promise<{ rota: string[] }>;
}) {
  const { rota } = await params;
  const item = menuPorHref.get("/" + rota.join("/"));
  if (!item) notFound();
  const ctx = await exigirSessaoPagina();

  return (
    <PageContainer>
      <PageHeader title={item.rotulo} />
      {temPermissao(ctx, item.programa + ":ver") ? (
        <EmptyState title="Em construção" />
      ) : (
        <NoPermissionState />
      )}
    </PageContainer>
  );
}
