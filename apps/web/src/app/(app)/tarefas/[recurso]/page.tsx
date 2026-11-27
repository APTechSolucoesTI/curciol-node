import { temPermissao } from "@curciol/core/autorizacao";
import { dataISOEmSP } from "@curciol/shared/datas";
import { idTarefa } from "@curciol/shared/tarefas";
import { NoPermissionState, PageContainer, PageHeader } from "@curciol/ui";
import { notFound } from "next/navigation";
import { DetalheTarefa } from "../../../../features/tarefas/detalhe";
import { NovaTarefaPagina } from "../../../../features/tarefas/nova";
import { TarefasLista } from "../../../../features/tarefas/lista";
import {
  TarefasGantt,
  TarefasKanban,
} from "../../../../features/tarefas/quadros";
import { exigirSessaoPagina } from "../../../../lib/sessao-pagina";

export default async function PaginaTarefas({
  params,
  searchParams,
}: {
  params: Promise<{ recurso: string }>;
  searchParams: Promise<{
    andamento?: string;
    processo?: string;
    cliente?: string;
  }>;
}) {
  const [{ recurso }, ctx] = await Promise.all([params, exigirSessaoPagina()]);
  const pode = (codigo: string) => temPermissao(ctx, codigo);
  const usuario = String(ctx.usuario.id);
  const criar = pode("tarefas:criar");
  let titulo: string;
  let conteudo;
  if (recurso === "lista") {
    titulo = "Tarefas";
    const clienteId = idTarefa.safeParse((await searchParams).cliente).data;
    conteudo = pode("tarefas:ver") ? (
      <TarefasLista
        usuario={usuario}
        criar={criar}
        imprimir={pode("tarefas:exportar")}
        kanban={pode("tarefas-kanban:ver")}
        vinculo={clienteId ? { clienteId, arquivadas: "todas" } : undefined}
      />
    ) : (
      <NoPermissionState />
    );
  } else if (recurso === "kanban") {
    titulo = "Kanban de tarefas";
    conteudo = pode("tarefas-kanban:ver") ? (
      <TarefasKanban
        usuario={usuario}
        podeMover={pode("tarefas:ver")}
        lista={pode("tarefas:ver")}
      />
    ) : (
      <NoPermissionState />
    );
  } else if (recurso === "gantt") {
    titulo = "Gantt de tarefas";
    conteudo = pode("tarefas-gantt:ver") ? (
      <TarefasGantt inicio={dataISOEmSP(new Date())} />
    ) : (
      <NoPermissionState />
    );
  } else if (recurso === "nova") {
    titulo = "Cadastrar tarefa";
    const { andamento, processo } = await searchParams;
    conteudo =
      criar && pode("tarefas:ver") ? (
        <NovaTarefaPagina
          andamentoId={idTarefa.safeParse(andamento).data}
          processoId={idTarefa.safeParse(processo).data}
        />
      ) : (
        <NoPermissionState />
      );
  } else {
    titulo = "Detalhes da tarefa";
    if (!idTarefa.safeParse(recurso).success) notFound();
    conteudo = pode("tarefas:ver") ? (
      <DetalheTarefa id={recurso} criar={criar} />
    ) : (
      <NoPermissionState />
    );
  }
  return (
    <PageContainer>
      <PageHeader title={titulo} />
      {conteudo}
    </PageContainer>
  );
}
