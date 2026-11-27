import { temPermissao } from "@curciol/core/autorizacao";
import { dataISOEmSP } from "@curciol/shared/datas";
import { NoPermissionState, PageContainer, PageHeader } from "@curciol/ui";
import { DashboardTarefas } from "../../../features/tarefas/dashboard";
import { exigirSessaoPagina } from "../../../lib/sessao-pagina";

export async function PaginaDashboardTarefas({
  painel,
}: {
  painel: "agendamento" | "atendimento";
}) {
  const ctx = await exigirSessaoPagina();
  return (
    <PageContainer>
      <PageHeader
        title={
          painel === "agendamento"
            ? "Dashboard de agendamento"
            : "Dashboard de atendimento"
        }
      />
      {temPermissao(ctx, "dashboard-" + painel + ":ver") ? (
        <DashboardTarefas painel={painel} hoje={dataISOEmSP(new Date())} />
      ) : (
        <NoPermissionState />
      )}
    </PageContainer>
  );
}
