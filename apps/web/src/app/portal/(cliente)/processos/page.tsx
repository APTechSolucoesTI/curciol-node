import { listarProcessosPortal } from "@curciol/core/portal";
import { listaProcessosPortalSchema } from "@curciol/shared/portal";
import { PageHeader } from "@curciol/ui";
import {
  consultaPortal,
  type BuscaPortal,
} from "../../../../features/portal/consulta-pagina";
import { ProcessosPortal } from "../../../../features/portal/tabelas";
import { exigirPortalPagina } from "../../../../lib/sessao-portal-pagina";

export default async function ProcessosPaginaPortal({
  searchParams,
}: {
  searchParams: BuscaPortal;
}) {
  const sessao = await exigirPortalPagina();
  const dados = await listarProcessosPortal(
    sessao,
    await consultaPortal(searchParams, listaProcessosPortalSchema),
  );
  return (
    <>
      <PageHeader title="Processos" />
      <ProcessosPortal data={dados} />
    </>
  );
}
