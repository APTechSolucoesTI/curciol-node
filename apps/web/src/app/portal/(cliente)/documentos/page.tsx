import { listarDocumentosPortal } from "@curciol/core/portal";
import { listaDocumentosPortalSchema } from "@curciol/shared/portal";
import { PageHeader } from "@curciol/ui";
import {
  consultaPortal,
  type BuscaPortal,
} from "../../../../features/portal/consulta-pagina";
import { DocumentosPortal } from "../../../../features/portal/tabelas";
import { exigirPortalPagina } from "../../../../lib/sessao-portal-pagina";

export default async function DocumentosPaginaPortal({
  searchParams,
}: {
  searchParams: BuscaPortal;
}) {
  const sessao = await exigirPortalPagina();
  const dados = await listarDocumentosPortal(
    sessao,
    await consultaPortal(searchParams, listaDocumentosPortalSchema),
  );
  return (
    <>
      <PageHeader title="Documentos" />
      <DocumentosPortal data={dados} />
    </>
  );
}
