import { temPermissao } from "@curciol/core/autorizacao";
import { secoesAdmin, type SecaoAdmin } from "@curciol/shared/administracao";
import { NoPermissionState, PageContainer, PageHeader } from "@curciol/ui";
import { exigirSessaoPagina } from "../../lib/sessao-pagina";
import { ListaAdministracao } from "./lista-administracao";

export async function PaginaAdministracao({ secao }: { secao: SecaoAdmin }) {
  const ctx = await exigirSessaoPagina();
  const { programa, titulo } = secoesAdmin[secao];
  if (
    !temPermissao(ctx, programa + ":ver") ||
    (secao === "grupos" && !ctx.usuario.isAdmin)
  )
    return (
      <PageContainer>
        <PageHeader title={titulo} />
        <NoPermissionState />
      </PageContainer>
    );
  return (
    <ListaAdministracao
      secao={secao}
      escritorioId={ctx.escritorioId}
      usuarioId={ctx.usuario.id}
      admin={ctx.usuario.isAdmin}
      permissoes={{
        criar: ctx.usuario.isAdmin && temPermissao(ctx, programa + ":criar"),
        editar: temPermissao(ctx, programa + ":editar"),
      }}
    />
  );
}
