import {
  EmptyState,
  NoPermissionState,
  PageContainer,
  PageHeader,
} from "@curciol/ui";
import { temPermissao } from "@curciol/core/autorizacao";
import { recursoFinanceiro } from "@curciol/shared/financeiro";
import { notFound } from "next/navigation";
import { menuPorHref } from "../../../components/layout/menu";
import { exigirSessaoPagina } from "../../../lib/sessao-pagina";
import { ListaFinanceira } from "../../../features/financeiro/lista";
import {
  PaginaConfiguracaoFinanceira,
  VisaoFinanceira,
} from "../../../features/financeiro/visoes";

export default async function Placeholder({
  params,
  searchParams,
}: {
  params: Promise<{ rota: string[] }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { rota } = await params;
  const item = menuPorHref.get("/" + rota.join("/"));
  if (!item) notFound();
  const ctx = await exigirSessaoPagina();
  const secao =
    rota[0] === "dashboard"
      ? "dashboard-" + rota[1]
      : rota[0] === "financeiro" ||
          (rota[0] === "configuracoes" && rota[1] === "financeiro")
        ? rota.at(-1)
        : undefined;

  if (recursoFinanceiro(secao) && temPermissao(ctx, item.programa + ":ver")) {
    if (secao === "configuracao")
      return <PaginaConfiguracaoFinanceira titulo={item.rotulo} />;
    if (secao === "fluxo-de-caixa" || secao.startsWith("dashboard-")) {
      return <VisaoFinanceira recurso={secao} titulo={item.rotulo} />;
    }
    const caixaId = (await searchParams)?.caixaId;
    return (
      <ListaFinanceira
        recurso={secao}
        titulo={item.rotulo}
        caixaInicial={
          secao === "extrato" && typeof caixaId === "string"
            ? caixaId
            : undefined
        }
      />
    );
  }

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
