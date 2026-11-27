import { temPermissao } from "@curciol/core/autorizacao";
import { NoPermissionState, PageContainer, PageHeader } from "@curciol/ui";
import { notFound } from "next/navigation";
import {
  ConfiguracaoTarefas,
  ListaStatusTarefa,
} from "../../../../../features/tarefas/configuracao";
import { exigirSessaoPagina } from "../../../../../lib/sessao-pagina";

export default async function PaginaConfiguracaoTarefas({
  params,
}: {
  params: Promise<{ recurso: string }>;
}) {
  const { recurso } = await params;
  if (recurso !== "configuracao" && recurso !== "status-de-tarefas") notFound();
  const ctx = await exigirSessaoPagina();
  const tela = "configuracoes-tarefas-" + recurso;
  const pode = (acao: string) => temPermissao(ctx, tela + ":" + acao);
  return (
    <PageContainer>
      <PageHeader
        title={
          recurso === "configuracao"
            ? "Configuração de tarefas"
            : "Status de tarefas"
        }
      />
      {!pode("ver") ? (
        <NoPermissionState />
      ) : recurso === "configuracao" ? (
        <ConfiguracaoTarefas
          editar={pode("editar")}
          masters={pode("gerenciar-masters")}
        />
      ) : (
        <ListaStatusTarefa
          criar={pode("criar")}
          editar={pode("editar")}
          exportar={pode("exportar")}
        />
      )}
    </PageContainer>
  );
}
