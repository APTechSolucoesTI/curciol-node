import { listarAgendamentosPortal } from "@curciol/core/portal";
import { listaAgendamentosPortalSchema } from "@curciol/shared/portal";
import { PageHeader } from "@curciol/ui";
import {
  consultaPortal,
  type BuscaPortal,
} from "../../../../features/portal/consulta-pagina";
import { AgendamentosPortal } from "../../../../features/portal/tabelas";
import { exigirPortalPagina } from "../../../../lib/sessao-portal-pagina";

export default async function AgendamentosPaginaPortal({
  searchParams,
}: {
  searchParams: BuscaPortal;
}) {
  const sessao = await exigirPortalPagina();
  const dados = await listarAgendamentosPortal(
    sessao,
    await consultaPortal(searchParams, listaAgendamentosPortalSchema),
  );
  return (
    <>
      <PageHeader title="Agendamentos" />
      <AgendamentosPortal data={dados} />
    </>
  );
}
