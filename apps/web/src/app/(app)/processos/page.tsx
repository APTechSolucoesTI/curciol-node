import { temPermissao } from "@curciol/core/autorizacao";
import { idProcessual } from "@curciol/shared/processos";
import { NoPermissionState, PageContainer, PageHeader } from "@curciol/ui";
import { RegistroProcessual } from "../../../features/processos/registro";
import { exigirSessaoPagina } from "../../../lib/sessao-pagina";

export default async function PaginaProcessos({
  searchParams,
}: {
  searchParams: Promise<{ processo?: string | string[] }>;
}) {
  const ctx = await exigirSessaoPagina();
  const pode = (permissao: string) => temPermissao(ctx, permissao);
  if (!pode("processos:ver"))
    return (
      <PageContainer>
        <PageHeader title="Processos" />
        <NoPermissionState />
      </PageContainer>
    );
  const inicial = idProcessual.safeParse((await searchParams).processo);
  return (
    <RegistroProcessual
      inicial={inicial.data}
      acoes={{
        ver: true,
        criar: pode("processos:criar"),
        editar: pode("processos:editar"),
        excluir: pode("processos:excluir"),
        publicacoes: pode("publicacoes:ver"),
        requisicoes: pode("requisicoes-pagamento:ver"),
        contratos: pode("contratos:ver"),
        editarContratos: pode("contratos:ver") && pode("contratos:editar"),
        verTarefas: pode("tarefas:ver"),
        criarTarefa: pode("tarefas:ver") && pode("tarefas:criar"),
      }}
    />
  );
}
