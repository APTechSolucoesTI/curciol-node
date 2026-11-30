import {
  listarTimelinePortal,
  obterProcessoPortal,
} from "@curciol/core/portal";
import { ErroNegocio } from "@curciol/shared/erros";
import { idPortalSchema, paginaPortalSchema } from "@curciol/shared/portal";
import { notFound } from "next/navigation";
import {
  consultaPortal,
  type BuscaPortal,
} from "../../../../../features/portal/consulta-pagina";
import { ProcessoPortal } from "../../../../../features/portal/processo";
import { exigirPortalPagina } from "../../../../../lib/sessao-portal-pagina";

export default async function DetalhePortal({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: BuscaPortal;
}) {
  const sessao = await exigirPortalPagina();
  const id = idPortalSchema.safeParse((await params).id);
  if (!id.success) notFound();
  try {
    const pagina = await consultaPortal(searchParams, paginaPortalSchema);
    const [ficha, timeline] = await Promise.all([
      obterProcessoPortal(sessao, id.data),
      listarTimelinePortal(sessao, id.data, pagina),
    ]);
    return <ProcessoPortal ficha={ficha} timeline={timeline} />;
  } catch (falha) {
    if (falha instanceof ErroNegocio && falha.status === 404) notFound();
    throw falha;
  }
}
