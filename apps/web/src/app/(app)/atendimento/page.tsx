import { temPermissao } from "@curciol/core/autorizacao";
import { idAgenda } from "@curciol/shared/agenda";
import { NoPermissionState, PageContainer, PageHeader } from "@curciol/ui";
import { PaginaAtendimento } from "../../../features/atendimento/pagina";
import { exigirSessaoPagina } from "../../../lib/sessao-pagina";

export default async function AtendimentoPagina({
  searchParams,
}: {
  searchParams: Promise<{ modo?: string; ficha?: string; clienteId?: string }>;
}) {
  const ctx = await exigirSessaoPagina();
  const pode = (acao: string) => temPermissao(ctx, "atendimento:" + acao);
  if (!pode("ver"))
    return (
      <PageContainer>
        <PageHeader title="Atendimento" />
        <NoPermissionState />
      </PageContainer>
    );
  const filtros = await searchParams;
  return (
    <PaginaAtendimento
      escritorioId={ctx.escritorioId}
      modoInicial={filtros.modo === "proximos" ? "proximos" : "todos"}
      fichaInicial={idAgenda.safeParse(filtros.ficha).data}
      clienteInicial={idAgenda.safeParse(filtros.clienteId).data}
      acoes={{
        criar: pode("criar"),
        editar: pode("editar"),
        excluir: pode("excluir"),
        exportar: pode("exportar"),
        reabrir:
          (ctx.usuario.isAdmin || ctx.usuario.isSocio) && pode("reabrir"),
        verCliente: temPermissao(ctx, "pessoas.clientes:ver"),
        invalidarDocumento: ctx.usuario.isAdmin,
      }}
    />
  );
}
