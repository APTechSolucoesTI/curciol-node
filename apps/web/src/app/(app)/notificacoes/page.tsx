import { PageContainer, PageHeader } from "@curciol/ui";
import { Notificacoes } from "../../../features/tarefas/notificacoes";
import { exigirSessaoPagina } from "../../../lib/sessao-pagina";

export default async function PaginaNotificacoes() {
  await exigirSessaoPagina();
  return (
    <PageContainer>
      <PageHeader title="Notificações" />
      <Notificacoes />
    </PageContainer>
  );
}
