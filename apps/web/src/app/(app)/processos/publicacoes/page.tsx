import { temPermissao } from "@curciol/core/autorizacao";
import { dataISOEmSP, somarDiasEmSP } from "@curciol/shared/datas";
import { NoPermissionState, PageContainer, PageHeader } from "@curciol/ui";
import { Publicacoes } from "../../../../features/processos/publicacoes";
import { idProcessual } from "@curciol/shared/processos";
import { exigirSessaoPagina } from "../../../../lib/sessao-pagina";

export default async function PaginaPublicacoes({
  searchParams,
}: {
  searchParams: Promise<{ publicacao?: string | string[] }>;
}) {
  const ctx = await exigirSessaoPagina();
  const pode = (permissao: string) => temPermissao(ctx, permissao);
  const { publicacao } = await searchParams;
  const inicial = idProcessual.safeParse(publicacao);
  const ate = dataISOEmSP(new Date());
  const de = dataISOEmSP(somarDiasEmSP(ate, -1));
  return (
    <PageContainer>
      <PageHeader title="Publicações" />
      {pode("publicacoes:ver") ? (
        <Publicacoes
          inicial={inicial.data}
          periodo={pode("publicacoes:sincronizar") ? { de, ate } : undefined}
          permissoes={{
            editar: pode("publicacoes:editar"),
            tarefa: pode("tarefas:criar"),
            verTarefa: pode("tarefas:ver"),
            criarProcesso: pode("processos:criar") && pode("processos:ver"),
            editarProcesso: pode("processos:editar"),
            verProcesso: pode("processos:ver"),
          }}
        />
      ) : (
        <NoPermissionState />
      )}
    </PageContainer>
  );
}
