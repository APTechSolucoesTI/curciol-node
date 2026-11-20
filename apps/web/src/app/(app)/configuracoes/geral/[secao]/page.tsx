import { temPermissao } from "@curciol/core/autorizacao";
import {
  cadastrosGerais,
  programaCadastro,
  secaoCadastro,
} from "@curciol/shared/cadastros-gerais";
import { NoPermissionState, PageContainer, PageHeader } from "@curciol/ui";
import PaginaProvisoria from "../../../[...rota]/page";
import { ListaCadastrosGerais } from "../../../../../features/cadastros-gerais/lista";
import { exigirSessaoPagina } from "../../../../../lib/sessao-pagina";

export default async function CatalogoPagina({
  params,
}: {
  params: Promise<{ secao: string }>;
}) {
  const { secao } = await params;
  if (!secaoCadastro(secao))
    return (
      <PaginaProvisoria
        params={Promise.resolve({ rota: ["configuracoes", "geral", secao] })}
      />
    );
  const sessao = await exigirSessaoPagina();
  if (!temPermissao(sessao, programaCadastro(secao) + ":ver"))
    return (
      <PageContainer>
        <PageHeader title={cadastrosGerais[secao].titulo} />
        <NoPermissionState />
      </PageContainer>
    );
  return <ListaCadastrosGerais key={secao} secao={secao} />;
}
