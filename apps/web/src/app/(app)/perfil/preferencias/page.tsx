import { PageContainer, PageHeader } from "@curciol/ui";
import { PreferenciasSistema } from "../../../../features/tarefas/configuracao";
import { exigirSessaoPagina } from "../../../../lib/sessao-pagina";

export default async function PaginaPreferenciasSistema() {
  await exigirSessaoPagina();
  return (
    <PageContainer>
      <PageHeader title="Preferências do sistema" />
      <PreferenciasSistema />
    </PageContainer>
  );
}
