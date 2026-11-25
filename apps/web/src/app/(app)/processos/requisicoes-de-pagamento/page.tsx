import { temPermissao } from "@curciol/core/autorizacao";
import { idProcessual } from "@curciol/shared/processos";
import { NoPermissionState, PageContainer, PageHeader } from "@curciol/ui";
import { Requisicoes } from "../../../../features/processos/requisicoes";
import { exigirSessaoPagina } from "../../../../lib/sessao-pagina";

export default async function PaginaRequisicoes({
  searchParams,
}: {
  searchParams: Promise<{ processo?: string | string[] }>;
}) {
  const ctx = await exigirSessaoPagina();
  const pode = (permissao: string) => temPermissao(ctx, permissao);
  if (!pode("requisicoes-pagamento:ver"))
    return (
      <PageContainer>
        <PageHeader title="Requisições de pagamento" />
        <NoPermissionState />
      </PageContainer>
    );
  const processo = idProcessual.safeParse((await searchParams).processo);
  return (
    <Requisicoes
      processoInicial={processo.data}
      verProcessos={pode("processos:ver")}
      verLevantamentos={pode("levantamentos:ver")}
      gerarLevantamentos={pode("levantamentos:gerar") && Boolean(ctx.usuario.isAdmin || ctx.usuario.isSocio || ctx.usuario.isFinanceiro)}
      acoes={{
        ver: true,
        criar: pode("requisicoes-pagamento:criar"),
        editar: pode("requisicoes-pagamento:editar"),
        excluir: pode("requisicoes-pagamento:excluir"),
      }}
    />
  );
}
