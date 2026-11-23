import { temPermissao } from "@curciol/core/autorizacao";
import { dataISOEmSP, somarDiasEmSP } from "@curciol/shared/datas";
import { NoPermissionState, PageContainer, PageHeader } from "@curciol/ui";
import { SincronizacaoPublicacoes } from "../../../../features/publicacoes/sincronizacao";
import { exigirSessaoPagina } from "../../../../lib/sessao-pagina";

export default async function PaginaPublicacoes() {
  const ctx = await exigirSessaoPagina();
  const permite =
    temPermissao(ctx, "publicacoes:ver") &&
    temPermissao(ctx, "publicacoes:sincronizar");
  const ate = dataISOEmSP(new Date());
  const de = dataISOEmSP(somarDiasEmSP(ate, -1));
  return (
    <PageContainer>
      <PageHeader title="Publicações" />
      {permite ? (
        <SincronizacaoPublicacoes valores={{ de, ate }} />
      ) : (
        <NoPermissionState />
      )}
    </PageContainer>
  );
}
